import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  APP_CONFIG,
  BID_STATUSES,
  calculateRewardSplit,
  computeAutoConfirmIso,
  computeBidderAlias,
  computeClearanceIso,
  computeDefaultDeadlineIso,
  createBidSchema,
  createCommentSchema,
  createProjectSchema,
  detectIdentityLeak,
  ERROR_CODES,
  formatCurrencyCents,
  getProjectClassInfo,
  NOTIFICATION_TYPES,
  nullAcceptanceTipSchema,
  PAYMENT_INTENT_STATUSES,
  PAYMENT_INTENT_TYPES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  publishProjectSchema,
  submitDeliverableSchema,
  updateBidSchema,
  updateDeadlineSchema,
  updateProjectSchema,
  WALLET_TX_TYPES,
} from '@solve/shared';
import {
  bids,
  deliverables,
  disputes,
  paymentIntents,
  projectComments,
  projects,
  users,
  walletTransactions,
} from '../db/schema.js';
import { generateId } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { requireVerifiedEmail } from '../middleware/security.js';
import { AUDIT_ACTIONS, recordAuditLog } from '../services/audit.js';
import { createNotification } from '../services/notifications.js';
import { finalizeProjectAcceptance } from '../services/settlement.js';
import { getProcurerStats } from '../services/stats.js';
import type { AppEnv } from '../types.js';

export const projectRoutes = new Hono<AppEnv>();

projectRoutes.get('/projects', async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const query = (c.req.query('q') ?? '').trim().toLowerCase();
  const classFilter = c.req.query('projectClass') ?? 'all';
  const categoryFilter = c.req.query('category') ?? 'all';

  const conditions = [eq(projects.status, PROJECT_STATUSES.OPEN)];
  if (!user) {
    conditions.push(eq(projects.visibility, PROJECT_VISIBILITIES.PUBLIC));
  }
  if (categoryFilter !== 'all') {
    conditions.push(eq(projects.category, categoryFilter));
  }

  const rows = await db
    .select()
    .from(projects)
    .where(and(...conditions))
    .orderBy(desc(projects.publishedAt));

  const bidCounts = await db
    .select({
      projectId: bids.projectId,
      total: sql<number>`count(*)`,
    })
    .from(bids)
    .groupBy(bids.projectId);

  const countMap = new Map(bidCounts.map((b) => [b.projectId, Number(b.total)]));

  const filtered = rows
    .map((p) => {
      const classInfo = getProjectClassInfo(p.rewardAmountCents);
      return {
        id: p.id,
        title: p.title,
        description: p.description,
        rewardAmountCents: p.rewardAmountCents,
        currency: p.currency,
        status: p.status,
        visibility: p.visibility,
        category: p.category,
        projectClass: classInfo.projectClass,
        classEmoji: classInfo.emoji,
        classLabel: classInfo.label,
        hasEvalScript: p.hasEvalScript,
        submissionDeadline: p.submissionDeadline,
        publishedAt: p.publishedAt,
        createdAt: p.createdAt,
        bidCount: countMap.get(p.id) ?? 0,
      };
    })
    .filter((p) => {
      if (classFilter !== 'all' && p.projectClass !== classFilter) {
        return false;
      }
      if (!query) return true;
      return (
        p.title.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query)
      );
    });

  return c.json({ projects: filtered });
});

projectRoutes.get('/projects/mine/procurer', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const statusFilter = c.req.query('status');

  const conditions = [eq(projects.procurerId, user.id)];
  if (statusFilter && statusFilter !== 'all') {
    conditions.push(eq(projects.status, statusFilter));
  }

  const rows = await db
    .select()
    .from(projects)
    .where(and(...conditions))
    .orderBy(desc(projects.updatedAt));

  const bidCounts = await db
    .select({
      projectId: bids.projectId,
      total: sql<number>`count(*)`,
    })
    .from(bids)
    .groupBy(bids.projectId);
  const countMap = new Map(bidCounts.map((b) => [b.projectId, Number(b.total)]));

  return c.json({
    projects: rows.map((p) => ({
      ...p,
      attachments: JSON.parse(p.attachmentsJson),
      bidCount: countMap.get(p.id) ?? 0,
    })),
  });
});

projectRoutes.get('/projects/mine/bidder', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  const myBids = await db
    .select()
    .from(bids)
    .where(eq(bids.bidderId, user.id))
    .orderBy(desc(bids.createdAt));

  if (myBids.length === 0) {
    return c.json({ projects: [] });
  }

  const projectIds = Array.from(new Set(myBids.map((b) => b.projectId)));
  const projectRows = await db
    .select()
    .from(projects)
    .where(inArray(projects.id, projectIds));

  const projectMap = new Map(projectRows.map((p) => [p.id, p]));

  const items = myBids
    .map((bid) => {
      const project = projectMap.get(bid.projectId);
      if (!project || project.status === PROJECT_STATUSES.TERMINATED) {
        return null;
      }
      const wonAward =
        project.winningBidId === bid.id &&
        (project.status === PROJECT_STATUSES.ACCEPTED ||
          project.status === PROJECT_STATUSES.PENDING_DELIVERY ||
          project.status === PROJECT_STATUSES.DELIVERED ||
          project.status === PROJECT_STATUSES.DISPUTE);

      return {
        projectId: project.id,
        title: project.title,
        rewardAmountCents: project.rewardAmountCents,
        currency: project.currency,
        projectStatus: project.status,
        bidId: bid.id,
        bidStatus: bid.status,
        tipAmountCents: bid.tipAmountCents,
        wonAward,
        isFullyAccepted: project.winningBidId === bid.id && project.status === PROJECT_STATUSES.ACCEPTED,
        bidSubmittedAt: bid.createdAt,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return c.json({ projects: items });
});

projectRoutes.post('/projects', requireAuth, requireVerifiedEmail, async (c) => {
  const body = await c.req.json();
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid project data' } },
      400,
    );
  }

  const user = c.get('user')!;
  const db = c.get('db');
  const id = generateId();
  const now = new Date().toISOString();

  await db.insert(projects).values({
    id,
    procurerId: user.id,
    title: parsed.data.title.trim(),
    description: parsed.data.description,
    acceptanceCriteria: parsed.data.acceptanceCriteria,
    rewardAmountCents: Math.round(parsed.data.rewardAmountDollars * 100),
    currency: APP_CONFIG.DEFAULT_CURRENCY,
    status: PROJECT_STATUSES.DRAFT,
    visibility: parsed.data.visibility ?? PROJECT_VISIBILITIES.MEMBERS_ONLY,
    category: parsed.data.category,
    submissionDeadline: parsed.data.submissionDeadline ?? computeDefaultDeadlineIso(),
    evalDescription: parsed.data.evalDescription ?? null,
    hasEvalScript: parsed.data.hasEvalScript ?? false,
    targetGitRepo: parsed.data.targetGitRepo ?? null,
    attachmentsJson: JSON.stringify(parsed.data.attachments ?? []),
    winningBidId: null,
    publishedAt: null,
    acceptedAt: null,
    autoConfirmAt: null,
    createdAt: now,
    updatedAt: now,
  });

  const created = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  return c.json({ project: created[0] }, 201);
});

projectRoutes.get('/projects/:id', async (c) => {
  const id = c.req.param('id');
  const db = c.get('db');
  const user = c.get('user');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }

  const isProcurer = user?.id === project.procurerId;

  if (
    (project.status === PROJECT_STATUSES.DRAFT || project.status === PROJECT_STATUSES.TERMINATED) &&
    !isProcurer
  ) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }

  if (project.visibility === PROJECT_VISIBILITIES.MEMBERS_ONLY && !user) {
    return c.json(
      { error: { code: ERROR_CODES.UNAUTHORIZED, message: 'Sign in required to view members-only project' } },
      401,
    );
  }

  const bidRows = await db
    .select()
    .from(bids)
    .where(eq(bids.projectId, project.id))
    .orderBy(asc(bids.createdAt));

  const winningBid = bidRows.find((b) => b.id === project.winningBidId);
  const isWinningBidder = Boolean(user && winningBid && winningBid.bidderId === user.id);

  // Anonymize all bidders as Bidder-XXXX [Communication & Blind Bidding]
  const publicBids = bidRows.map((bid) => ({
    id: bid.id,
    projectId: bid.projectId,
    bidderAlias: computeBidderAlias(project.id, bid.bidderId),
    isMine: user?.id === bid.bidderId,
    demoType: bid.demoType,
    liveUrl: bid.liveUrl,
    screenshots: JSON.parse(bid.screenshotsJson),
    summary: bid.summary,
    status: bid.status,
    tipAmountCents: bid.tipAmountCents,
    createdAt: bid.createdAt,
  }));

  const commentRows = await db
    .select()
    .from(projectComments)
    .where(eq(projectComments.projectId, project.id))
    .orderBy(asc(projectComments.createdAt));

  const publicComments = commentRows.map((comment) => ({
    id: comment.id,
    projectId: comment.projectId,
    authorLabel:
      comment.authorId === project.procurerId
        ? APP_CONFIG.PROCURER_DISPLAY_LABEL
        : computeBidderAlias(project.id, comment.authorId),
    isProcurer: comment.authorId === project.procurerId,
    body: comment.body,
    createdAt: comment.createdAt,
  }));

  let deliverable = null;
  if (isProcurer || isWinningBidder) {
    const delivRows = await db
      .select()
      .from(deliverables)
      .where(eq(deliverables.projectId, project.id))
      .limit(1);
    deliverable = delivRows[0] ?? null;
  }

  let disputeLink: { id: string; status: string } | null = null;
  if (isProcurer || isWinningBidder) {
    const disputeRows = await db
      .select({ id: disputes.id, status: disputes.status })
      .from(disputes)
      .where(eq(disputes.projectId, project.id))
      .limit(1);
    disputeLink = disputeRows[0] ?? null;
  }

  const [procurerStats] = await Promise.all([
    getProcurerStats(db, project.procurerId),
  ]);
  const classInfo = getProjectClassInfo(project.rewardAmountCents);

  return c.json({
    project: {
      ...project,
      projectClass: classInfo.projectClass,
      classEmoji: classInfo.emoji,
      classLabel: classInfo.label,
      attachments: JSON.parse(project.attachmentsJson),
      isProcurer,
      isWinningBidder,
    },
    procurerStats,
    bids: publicBids,
    comments: publicComments,
    deliverable,
    disputeLink,
  });
});

projectRoutes.patch('/projects/:id', requireAuth, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can edit this project' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.DRAFT) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Only Draft projects can be edited' } },
      400,
    );
  }

  const body = await c.req.json();
  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid project data' } },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(projects)
    .set({
      title: parsed.data.title?.trim() ?? project.title,
      description: parsed.data.description ?? project.description,
      acceptanceCriteria: parsed.data.acceptanceCriteria ?? project.acceptanceCriteria,
      rewardAmountCents:
        parsed.data.rewardAmountDollars !== undefined
          ? Math.round(parsed.data.rewardAmountDollars * 100)
          : project.rewardAmountCents,
      visibility:
        parsed.data.visibility !== undefined ? parsed.data.visibility : project.visibility,
      category:
        parsed.data.category !== undefined ? parsed.data.category : project.category,
      submissionDeadline:
        parsed.data.submissionDeadline !== undefined
          ? parsed.data.submissionDeadline
          : project.submissionDeadline,
      evalDescription:
        parsed.data.evalDescription !== undefined ? parsed.data.evalDescription : project.evalDescription,
      hasEvalScript:
        parsed.data.hasEvalScript !== undefined ? parsed.data.hasEvalScript : project.hasEvalScript,
      targetGitRepo:
        parsed.data.targetGitRepo !== undefined ? parsed.data.targetGitRepo : project.targetGitRepo,
      attachmentsJson:
        parsed.data.attachments !== undefined
          ? JSON.stringify(parsed.data.attachments)
          : project.attachmentsJson,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));

  const updated = await db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  return c.json({ project: updated[0] });
});

projectRoutes.delete('/projects/:id', requireAuth, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can delete this project' } }, 403);
  }
  if (
    project.status === PROJECT_STATUSES.PENDING_DELIVERY ||
    project.status === PROJECT_STATUSES.DELIVERED ||
    project.status === PROJECT_STATUSES.DISPUTE
  ) {
    return c.json(
      {
        error: {
          code: ERROR_CODES.INVALID_STATE_TRANSITION,
          message: 'Cannot delete a project with active escrow or open dispute',
        },
      },
      400,
    );
  }

  // Permanent wipe from database
  await db.delete(projects).where(eq(projects.id, project.id));
  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.PROJECT_DELETED,
    entityType: 'project',
    entityId: project.id,
  });
  return c.json({ deleted: true });
});

projectRoutes.post('/projects/:id/publish', requireAuth, requireVerifiedEmail, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can publish' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.DRAFT) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Only Draft projects can be published' } },
      400,
    );
  }

  const rawBody = await c.req.json().catch(() => ({}));
  const parsedPub = publishProjectSchema.safeParse(rawBody);
  const visibility =
    parsedPub.success && parsedPub.data?.visibility
      ? parsedPub.data.visibility
      : project.visibility;

  const now = new Date().toISOString();
  await db
    .update(projects)
    .set({
      status: PROJECT_STATUSES.OPEN,
      visibility,
      submissionDeadline: project.submissionDeadline ?? computeDefaultDeadlineIso(),
      publishedAt: now,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));

  const updated = await db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.PROJECT_PUBLISHED,
    entityType: 'project',
    entityId: project.id,
    metadata: { visibility },
  });
  return c.json({ project: updated[0] });
});

projectRoutes.patch('/projects/:id/deadline', requireAuth, requireVerifiedEmail, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can update deadline' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.DRAFT && project.status !== PROJECT_STATUSES.OPEN) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Can only update deadline on Draft or Open projects' } },
      400,
    );
  }

  const body = await c.req.json();
  const parsed = updateDeadlineSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Valid ISO datetime required' } },
      400,
    );
  }

  const now = new Date().toISOString();
  if (parsed.data.submissionDeadline <= now) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Deadline must be a future date and time' } },
      400,
    );
  }

  await db
    .update(projects)
    .set({
      submissionDeadline: parsed.data.submissionDeadline,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));

  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.PROJECT_DEADLINE_UPDATED,
    entityType: 'project',
    entityId: project.id,
    metadata: { submissionDeadline: parsed.data.submissionDeadline },
  });

  return c.json({ submissionDeadline: parsed.data.submissionDeadline });
});

projectRoutes.post('/projects/:id/terminate', requireAuth, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can terminate' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.OPEN && project.status !== PROJECT_STATUSES.DRAFT) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Only Draft or Open projects can be terminated' } },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(projects)
    .set({ status: PROJECT_STATUSES.TERMINATED, updatedAt: now })
    .where(eq(projects.id, project.id));

  const updated = await db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.PROJECT_TERMINATED,
    entityType: 'project',
    entityId: project.id,
  });
  return c.json({ project: updated[0] });
});

projectRoutes.post('/projects/:id/comments', requireAuth, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project || project.status === PROJECT_STATUSES.DRAFT || project.status === PROJECT_STATUSES.TERMINATED) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not available for comments' } }, 404);
  }

  const body = await c.req.json();
  const parsed = createCommentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid comment' } },
      400,
    );
  }

  const leak = detectIdentityLeak(parsed.data.body);
  if (leak.hasLeak) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: leak.reason ?? 'Identity leak detected' } },
      400,
    );
  }

  const commentId = generateId();
  const now = new Date().toISOString();
  await db.insert(projectComments).values({
    id: commentId,
    projectId: project.id,
    authorId: user.id,
    body: parsed.data.body.trim(),
    createdAt: now,
  });

  return c.json(
    {
      comment: {
        id: commentId,
        projectId: project.id,
        authorLabel:
          user.id === project.procurerId
            ? APP_CONFIG.PROCURER_DISPLAY_LABEL
            : computeBidderAlias(project.id, user.id),
        isProcurer: user.id === project.procurerId,
        body: parsed.data.body.trim(),
        createdAt: now,
      },
    },
    201,
  );
});

projectRoutes.post('/projects/:id/bids', requireAuth, requireVerifiedEmail, async (c) => {
  const id = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  const project = rows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId === user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Procurer cannot bid on own project' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.OPEN) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Project is not open for bids' } },
      400,
    );
  }
  if (project.submissionDeadline && project.submissionDeadline < new Date().toISOString()) {
    return c.json(
      { error: { code: ERROR_CODES.DEADLINE_PASSED, message: 'Submission deadline has passed' } },
      400,
    );
  }

  // Enforce 1 active bid per bidder per project
  const existingBid = await db
    .select({ id: bids.id })
    .from(bids)
    .where(and(eq(bids.projectId, project.id), eq(bids.bidderId, user.id)))
    .limit(1);
  if (existingBid.length > 0) {
    return c.json(
      { error: { code: ERROR_CODES.CONFLICT, message: 'You already have an active bid on this project. Edit or withdraw it instead.' } },
      409,
    );
  }

  const body = await c.req.json();
  const parsed = createBidSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid bid data' } },
      400,
    );
  }

  const leak = detectIdentityLeak(parsed.data.summary);
  if (leak.hasLeak) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: leak.reason ?? 'Identity leak detected' } },
      400,
    );
  }

  const bidId = generateId();
  const now = new Date().toISOString();
  await db.insert(bids).values({
    id: bidId,
    projectId: project.id,
    bidderId: user.id,
    demoType: parsed.data.demoType,
    liveUrl: parsed.data.liveUrl ?? null,
    screenshotsJson: JSON.stringify(parsed.data.screenshots ?? []),
    summary: parsed.data.summary.trim(),
    status: BID_STATUSES.SUBMITTED,
    tipAmountCents: 0,
    createdAt: now,
  });

  return c.json(
    {
      bid: {
        id: bidId,
        projectId: project.id,
        bidderAlias: computeBidderAlias(project.id, user.id),
        isMine: true,
        demoType: parsed.data.demoType,
        liveUrl: parsed.data.liveUrl ?? null,
        screenshots: parsed.data.screenshots ?? [],
        summary: parsed.data.summary.trim(),
        status: BID_STATUSES.SUBMITTED,
        tipAmountCents: 0,
        createdAt: now,
      },
    },
    201,
  );
});

projectRoutes.patch('/projects/:id/bids/:bidId', requireAuth, requireVerifiedEmail, async (c) => {
  const projectId = c.req.param('id');
  const bidId = c.req.param('bidId');
  const user = c.get('user')!;
  const db = c.get('db');

  const projectRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const project = projectRows[0];
  if (!project || project.status !== PROJECT_STATUSES.OPEN) {
    return c.json({ error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Project is not open' } }, 400);
  }
  if (project.submissionDeadline && project.submissionDeadline < new Date().toISOString()) {
    return c.json({ error: { code: ERROR_CODES.DEADLINE_PASSED, message: 'Submission deadline has passed' } }, 400);
  }

  const bidRows = await db
    .select()
    .from(bids)
    .where(and(eq(bids.id, bidId), eq(bids.projectId, projectId)))
    .limit(1);
  const bid = bidRows[0];
  if (!bid) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Bid not found' } }, 404);
  }
  if (bid.bidderId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the bidder can edit this bid' } }, 403);
  }

  const body = await c.req.json();
  const parsed = updateBidSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid bid update' } },
      400,
    );
  }

  if (parsed.data.summary) {
    const leak = detectIdentityLeak(parsed.data.summary);
    if (leak.hasLeak) {
      return c.json(
        { error: { code: ERROR_CODES.VALIDATION_ERROR, message: leak.reason ?? 'Identity leak detected' } },
        400,
      );
    }
  }

  await db
    .update(bids)
    .set({
      demoType: parsed.data.demoType ?? bid.demoType,
      liveUrl: parsed.data.liveUrl !== undefined ? parsed.data.liveUrl : bid.liveUrl,
      screenshotsJson:
        parsed.data.screenshots !== undefined
          ? JSON.stringify(parsed.data.screenshots)
          : bid.screenshotsJson,
      summary: parsed.data.summary ? parsed.data.summary.trim() : bid.summary,
    })
    .where(eq(bids.id, bid.id));

  return c.json({ updated: true });
});

projectRoutes.delete('/projects/:id/bids/:bidId', requireAuth, requireVerifiedEmail, async (c) => {
  const projectId = c.req.param('id');
  const bidId = c.req.param('bidId');
  const user = c.get('user')!;
  const db = c.get('db');

  const projectRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const project = projectRows[0];
  if (!project || project.status !== PROJECT_STATUSES.OPEN) {
    return c.json({ error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Can only withdraw while project is open' } }, 400);
  }

  const bidRows = await db
    .select()
    .from(bids)
    .where(and(eq(bids.id, bidId), eq(bids.projectId, projectId)))
    .limit(1);
  const bid = bidRows[0];
  if (!bid) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Bid not found' } }, 404);
  }
  if (bid.bidderId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the bidder can withdraw this bid' } }, 403);
  }

  await db.delete(bids).where(eq(bids.id, bid.id));
  return c.json({ withdrawn: true });
});

projectRoutes.post('/projects/:id/accept-bid/:bidId', requireAuth, requireVerifiedEmail, async (c) => {
  const projectId = c.req.param('id');
  const bidId = c.req.param('bidId');
  const user = c.get('user')!;
  const db = c.get('db');
  const payment = c.get('payment');

  const projectRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const project = projectRows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can accept a bid' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.OPEN) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Project must be Open to accept a bid' } },
      400,
    );
  }

  const bidRows = await db
    .select()
    .from(bids)
    .where(and(eq(bids.id, bidId), eq(bids.projectId, project.id)))
    .limit(1);
  const winningBid = bidRows[0];
  if (!winningBid) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Bid not found' } }, 404);
  }

  // [p1] Charge exact CFB amount into escrow
  const charge = await payment.charge({
    amountCents: project.rewardAmountCents,
    currency: project.currency,
    description: `CFB Escrow Payment for "${project.title}"`,
    metadata: { projectId: project.id, bidId: winningBid.id },
  });

  const now = new Date().toISOString();

  await db.insert(paymentIntents).values({
    id: generateId(),
    projectId: project.id,
    payerId: user.id,
    type: PAYMENT_INTENT_TYPES.ACCEPTANCE_ESCROW,
    amountCents: project.rewardAmountCents,
    currency: project.currency,
    provider: charge.provider,
    providerRef: charge.providerRef,
    status: PAYMENT_INTENT_STATUSES.SUCCEEDED,
    createdAt: now,
    refundedAt: null,
  });

  await db
    .update(bids)
    .set({ status: BID_STATUSES.NOT_SELECTED })
    .where(eq(bids.projectId, project.id));

  await db
    .update(bids)
    .set({ status: BID_STATUSES.WON })
    .where(eq(bids.id, winningBid.id));

  await db
    .update(projects)
    .set({
      status: PROJECT_STATUSES.PENDING_DELIVERY,
      winningBidId: winningBid.id,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));

  await createNotification(
    db,
    {
      userId: winningBid.bidderId,
      type: NOTIFICATION_TYPES.BID_WON,
      title: 'Your Bid Was Selected!',
      body: `You won "${project.title}". Please deliver the full .zip work package.`,
      linkPath: `/projects/${project.id}`,
    },
    { email: c.get('email'), appOrigin: c.get('config').appOrigin },
  );

  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.BID_ACCEPTED,
    entityType: 'project',
    entityId: project.id,
    metadata: { bidId: winningBid.id, amountCents: project.rewardAmountCents },
  });

  return c.json({
    status: PROJECT_STATUSES.PENDING_DELIVERY,
    paymentRef: charge.providerRef,
  });
});

projectRoutes.post('/projects/:id/null-acceptance', requireAuth, requireVerifiedEmail, async (c) => {
  const projectId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');
  const payment = c.get('payment');

  const projectRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const project = projectRows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can close this project' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.OPEN) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Project must be Open' } },
      400,
    );
  }

  const body = await c.req.json();
  const parsed = nullAcceptanceTipSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid tip data' } },
      400,
    );
  }

  const projectBids = await db.select().from(bids).where(eq(bids.projectId, project.id));
  const bidMap = new Map(projectBids.map((b) => [b.id, b]));

  // [p2] If 0 bids, no payment needed at all
  if (projectBids.length === 0 && parsed.data.tips.length > 0) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Cannot tip when there are no bids' } },
      400,
    );
  }

  const now = new Date().toISOString();
  const validTips = parsed.data.tips
    .map((t) => ({
      bid: bidMap.get(t.bidId),
      grossCents: Math.round(t.amountDollars * 100),
    }))
    .filter((t): t is { bid: NonNullable<typeof t.bid>; grossCents: number } => Boolean(t.bid) && t.grossCents > 0);

  const totalTipCents = validTips.reduce((sum, t) => sum + t.grossCents, 0);

  if (totalTipCents > 0) {
    const charge = await payment.charge({
      amountCents: totalTipCents,
      currency: project.currency,
      description: `Optional Bidder Tips for "${project.title}"`,
      metadata: { projectId: project.id },
    });

    await db.insert(paymentIntents).values({
      id: generateId(),
      projectId: project.id,
      payerId: user.id,
      type: PAYMENT_INTENT_TYPES.NULL_ACCEPTANCE_TIPS,
      amountCents: totalTipCents,
      currency: project.currency,
      provider: charge.provider,
      providerRef: charge.providerRef,
      status: PAYMENT_INTENT_STATUSES.SUCCEEDED,
      createdAt: now,
      refundedAt: null,
    });

    for (const tip of validTips) {
      // [p2.1] Apply 85% reward split to each tip
      const split = calculateRewardSplit(tip.grossCents);
      await db
        .update(bids)
        .set({
          status: BID_STATUSES.TIPPED,
          tipAmountCents: tip.grossCents,
        })
        .where(eq(bids.id, tip.bid.id));

      await db
        .update(users)
        .set({
          virtualBalanceCents: sql`${users.virtualBalanceCents} + ${split.bidderRewardCents}`,
        })
        .where(eq(users.id, tip.bid.bidderId));

      await db.insert(walletTransactions).values({
        id: generateId(),
        userId: tip.bid.bidderId,
        projectId: project.id,
        type: WALLET_TX_TYPES.TIP_CREDIT,
        amountCents: split.bidderRewardCents,
        description: `85% tip reward from "${project.title}" (5-day clearance)`,
        providerRef: charge.providerRef,
        availableAt: computeClearanceIso(new Date(now)),
        createdAt: now,
      });

      await createNotification(
        db,
        {
          userId: tip.bid.bidderId,
          type: NOTIFICATION_TYPES.TIP_CREDITED,
          title: 'You Received a Tip!',
          body: `Procurer closed "${project.title}" with a tip. ${formatCurrencyCents(split.bidderRewardCents, project.currency)} was added to your virtual balance.`,
          linkPath: `/projects/${project.id}`,
        },
        { email: c.get('email'), appOrigin: c.get('config').appOrigin },
      );
    }
  }

  await db
    .update(projects)
    .set({
      status: PROJECT_STATUSES.CLOSED_NO_WINNER,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));

  return c.json({
    status: PROJECT_STATUSES.CLOSED_NO_WINNER,
    totalTipCents,
  });
});

projectRoutes.post('/projects/:id/deliverable', requireAuth, async (c) => {
  const projectId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const projectRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const project = projectRows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.status !== PROJECT_STATUSES.PENDING_DELIVERY || !project.winningBidId) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Project is not awaiting delivery' } },
      400,
    );
  }

  const bidRows = await db.select().from(bids).where(eq(bids.id, project.winningBidId)).limit(1);
  const winningBid = bidRows[0];
  if (!winningBid || winningBid.bidderId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the winning bidder can submit deliverable' } }, 403);
  }

  const body = await c.req.json();
  const parsed = submitDeliverableSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid deliverable' } },
      400,
    );
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const autoConfirmAt = computeAutoConfirmIso(nowDate);
  const deliverableId = generateId();

  await db.insert(deliverables).values({
    id: deliverableId,
    projectId: project.id,
    bidId: winningBid.id,
    bidderId: user.id,
    deliveryMethod: parsed.data.deliveryMethod,
    packageKey: parsed.data.packageKey,
    packageFilename: parsed.data.packageFilename,
    gitRepoUrl: null,
    gitCommitRef: null,
    notes: parsed.data.notes ?? null,
    submittedAt: nowIso,
    confirmedAt: null,
  });

  await db
    .update(projects)
    .set({
      status: PROJECT_STATUSES.DELIVERED,
      autoConfirmAt,
      updatedAt: nowIso,
    })
    .where(eq(projects.id, project.id));

  await createNotification(
    db,
    {
      userId: project.procurerId,
      type: NOTIFICATION_TYPES.DELIVERABLE_SUBMITTED,
      title: 'Final Deliverable Received',
      body: `The winning bidder submitted the full deliverable for "${project.title}". Confirm within 48 hours or raise a dispute if it does not match the demo.`,
      linkPath: `/projects/${project.id}`,
    },
    { email: c.get('email'), appOrigin: c.get('config').appOrigin },
  );

  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.DELIVERABLE_SUBMITTED,
    entityType: 'project',
    entityId: project.id,
    metadata: { deliverableId, packageFilename: parsed.data.packageFilename },
  });

  return c.json({
    status: PROJECT_STATUSES.DELIVERED,
    autoConfirmAt,
    deliverableId,
  });
});

projectRoutes.post('/projects/:id/confirm-deliverable', requireAuth, async (c) => {
  const projectId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const projectRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const project = projectRows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can confirm' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.DELIVERED) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Project deliverable is not pending confirmation' } },
      400,
    );
  }

  const result = await finalizeProjectAcceptance(db, project.id, {
    emailCtx: { email: c.get('email'), appOrigin: c.get('config').appOrigin },
  });
  return c.json({
    status: PROJECT_STATUSES.ACCEPTED,
    rewardCents: result.rewardCents,
  });
});
