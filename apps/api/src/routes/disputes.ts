import { and, asc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  APP_CONFIG,
  computeBidderAlias,
  createDisputeSchema,
  DISPUTE_STATUSES,
  disputeMessageSchema,
  ERROR_CODES,
  EXPERT_VERDICTS,
  expertVerdictSchema,
  NOTIFICATION_TYPES,
  PAYMENT_INTENT_STATUSES,
  PAYMENT_INTENT_TYPES,
  PROJECT_STATUSES,
} from '@solve/shared';
import {
  bids,
  deliverables,
  disputeMessages,
  disputes,
  paymentIntents,
  projects,
  users,
} from '../db/schema.js';
import { generateId, generateRandomToken, sha256Hex } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { AUDIT_ACTIONS, recordAuditLog } from '../services/audit.js';
import { createNotification } from '../services/notifications.js';
import { finalizeProjectAcceptance } from '../services/settlement.js';
import type { AppEnv } from '../types.js';

export const disputeRoutes = new Hono<AppEnv>();

disputeRoutes.post('/projects/:id/dispute', requireAuth, async (c) => {
  const projectId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const projectRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  const project = projectRows[0];
  if (!project) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Project not found' } }, 404);
  }
  if (project.procurerId !== user.id) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can open a dispute' } }, 403);
  }
  if (project.status !== PROJECT_STATUSES.DELIVERED || !project.winningBidId) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Disputes can only be opened on delivered projects' } },
      400,
    );
  }

  const body = await c.req.json();
  const parsed = createDisputeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Reason required' } },
      400,
    );
  }

  const bidRows = await db.select().from(bids).where(eq(bids.id, project.winningBidId)).limit(1);
  const winningBid = bidRows[0];
  if (!winningBid) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Winning bid not found' } }, 404);
  }

  const disputeId = generateId();
  const now = new Date().toISOString();

  await db.insert(disputes).values({
    id: disputeId,
    projectId: project.id,
    procurerId: project.procurerId,
    bidderId: winningBid.bidderId,
    status: DISPUTE_STATUSES.OPEN,
    reason: parsed.data.reason.trim(),
    expertAccessTokenHash: null,
    escalatedAt: null,
    expertVerdict: null,
    expertComment: null,
    resolvedAt: null,
    createdAt: now,
  });

  await db
    .update(projects)
    .set({
      status: PROJECT_STATUSES.DISPUTE,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));

  await createNotification(
    db,
    {
      userId: winningBid.bidderId,
      type: NOTIFICATION_TYPES.DISPUTE_OPENED,
      title: 'Dispute Opened on Deliverable',
      body: `Procurer opened a dispute for "${project.title}". Please join the dispute thread to resolve any technical issues.`,
      linkPath: `/disputes/${disputeId}`,
    },
    { email: c.get('email'), appOrigin: c.get('config').appOrigin },
  );

  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.DISPUTE_OPENED,
    entityType: 'dispute',
    entityId: disputeId,
    metadata: { projectId: project.id },
  });

  return c.json({ disputeId }, 201);
});

disputeRoutes.get('/disputes/:id', requireAuth, async (c) => {
  const disputeId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
  const dispute = rows[0];
  if (!dispute) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Dispute not found' } }, 404);
  }

  // [DIS1] ONLY the Procurer and the winning Bidder can see this dispute page
  if (user.id !== dispute.procurerId && user.id !== dispute.bidderId) {
    return c.json(
      { error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer and winning Bidder can access this dispute' } },
      403,
    );
  }

  const projectRows = await db.select().from(projects).where(eq(projects.id, dispute.projectId)).limit(1);
  const project = projectRows[0];

  const delivRows = await db
    .select()
    .from(deliverables)
    .where(eq(deliverables.projectId, dispute.projectId))
    .limit(1);

  const msgs = await db
    .select()
    .from(disputeMessages)
    .where(eq(disputeMessages.disputeId, dispute.id))
    .orderBy(asc(disputeMessages.createdAt));

  return c.json({
    dispute,
    project: project
      ? {
          id: project.id,
          title: project.title,
          status: project.status,
          rewardAmountCents: project.rewardAmountCents,
          currency: project.currency,
        }
      : null,
    deliverable: delivRows[0] ?? null,
    viewerRole: user.id === dispute.procurerId ? 'procurer' : 'bidder',
    messages: msgs.map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      senderLabel:
        m.senderRole === 'procurer'
          ? APP_CONFIG.PROCURER_DISPLAY_LABEL
          : m.senderRole === 'expert'
            ? APP_CONFIG.EXPERT_DISPLAY_LABEL
            : computeBidderAlias(dispute.projectId, dispute.bidderId),
      body: m.body,
      createdAt: m.createdAt,
    })),
  });
});

disputeRoutes.post('/disputes/:id/messages', requireAuth, async (c) => {
  const disputeId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
  const dispute = rows[0];
  if (!dispute) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Dispute not found' } }, 404);
  }
  if (user.id !== dispute.procurerId && user.id !== dispute.bidderId) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Access denied' } }, 403);
  }
  if (
    dispute.status === DISPUTE_STATUSES.RESOLVED_PROCURER_WIN ||
    dispute.status === DISPUTE_STATUSES.RESOLVED_BIDDER_WIN
  ) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Dispute is already resolved' } },
      400,
    );
  }

  const body = await c.req.json();
  const parsed = disputeMessageSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Message required' } },
      400,
    );
  }

  const senderRole = user.id === dispute.procurerId ? 'procurer' : 'bidder';
  const msgId = generateId();
  const now = new Date().toISOString();

  await db.insert(disputeMessages).values({
    id: msgId,
    disputeId: dispute.id,
    senderId: user.id,
    senderRole,
    body: parsed.data.body.trim(),
    createdAt: now,
  });

  return c.json(
    {
      message: {
        id: msgId,
        senderRole,
        senderLabel:
          senderRole === 'procurer'
            ? APP_CONFIG.PROCURER_DISPLAY_LABEL
            : computeBidderAlias(dispute.projectId, dispute.bidderId),
        body: parsed.data.body.trim(),
        createdAt: now,
      },
    },
    201,
  );
});

disputeRoutes.post('/disputes/:id/resolve-by-procurer', requireAuth, async (c) => {
  const disputeId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');

  const rows = await db.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
  const dispute = rows[0];
  if (!dispute) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Dispute not found' } }, 404);
  }
  if (user.id !== dispute.procurerId) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Only the Procurer can resolve by confirming' } }, 403);
  }
  if (
    dispute.status === DISPUTE_STATUSES.RESOLVED_PROCURER_WIN ||
    dispute.status === DISPUTE_STATUSES.RESOLVED_BIDDER_WIN
  ) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Dispute already resolved' } },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(disputes)
    .set({
      status: DISPUTE_STATUSES.RESOLVED_BIDDER_WIN,
      resolvedAt: now,
    })
    .where(eq(disputes.id, dispute.id));

  await finalizeProjectAcceptance(db, dispute.projectId, {
    emailCtx: { email: c.get('email'), appOrigin: c.get('config').appOrigin },
  });
  return c.json({ status: DISPUTE_STATUSES.RESOLVED_BIDDER_WIN });
});

disputeRoutes.post('/disputes/:id/escalate', requireAuth, async (c) => {
  const disputeId = c.req.param('id');
  const user = c.get('user')!;
  const db = c.get('db');
  const email = c.get('email');
  const config = c.get('config');

  const rows = await db.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
  const dispute = rows[0];
  if (!dispute) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Dispute not found' } }, 404);
  }
  if (user.id !== dispute.procurerId && user.id !== dispute.bidderId) {
    return c.json({ error: { code: ERROR_CODES.FORBIDDEN, message: 'Access denied' } }, 403);
  }
  if (dispute.status !== DISPUTE_STATUSES.OPEN) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Dispute is already escalated or resolved' } },
      400,
    );
  }

  const projectRows = await db.select().from(projects).where(eq(projects.id, dispute.projectId)).limit(1);
  const project = projectRows[0];
  const delivRows = await db
    .select()
    .from(deliverables)
    .where(eq(deliverables.projectId, dispute.projectId))
    .limit(1);
  const deliverable = delivRows[0];

  const expertToken = generateRandomToken(24);
  const expertTokenHash = await sha256Hex(expertToken);
  const now = new Date().toISOString();

  await db
    .update(disputes)
    .set({
      status: DISPUTE_STATUSES.ESCALATED_TO_EXPERT,
      expertAccessTokenHash: expertTokenHash,
      escalatedAt: now,
    })
    .where(eq(disputes.id, dispute.id));

  const projectLink = `${config.appOrigin}/projects/${dispute.projectId}`;
  const expertReviewLink = `${config.appOrigin}/expert/review/${expertToken}`;
  const deliverableSummary = deliverable
    ? deliverable.deliveryMethod === 'zip_upload'
      ? `Package Key: ${deliverable.packageKey} (${deliverable.packageFilename})`
      : `Git Repo: ${deliverable.gitRepoUrl} (Ref: ${deliverable.gitCommitRef ?? 'main'})`
    : 'No deliverable record found';

  await email.send({
    to: config.expertEmail,
    subject: `[SolveMarket Dispute] Tech Expert Review Required for Project ${dispute.projectId}`,
    text: [
      `A dispute has been escalated for independent technical verification.`,
      `Project ID: ${dispute.projectId}`,
      `Project Title: ${project?.title ?? 'Unknown'}`,
      `Project Link: ${projectLink}`,
      `Deliverable: ${deliverableSummary}`,
      `Dispute Reason: ${dispute.reason}`,
      ``,
      `Submit your finding (Procurer win / Bidder win) via the isolated Expert Review link:`,
      expertReviewLink,
    ].join('\n'),
  });

  await createNotification(db, {
    userId: dispute.procurerId,
    type: NOTIFICATION_TYPES.DISPUTE_ESCALATED,
    title: 'Dispute Escalated to Tech Expert',
    body: `Tech Expert (${config.expertEmail}) has been notified to investigate Project ${dispute.projectId}.`,
    linkPath: `/disputes/${dispute.id}`,
  });
  await createNotification(db, {
    userId: dispute.bidderId,
    type: NOTIFICATION_TYPES.DISPUTE_ESCALATED,
    title: 'Dispute Escalated to Tech Expert',
    body: `Tech Expert (${config.expertEmail}) has been notified to investigate Project ${dispute.projectId}.`,
    linkPath: `/disputes/${dispute.id}`,
  });

  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.DISPUTE_ESCALATED,
    entityType: 'dispute',
    entityId: dispute.id,
    metadata: { expertEmail: config.expertEmail },
  });

  return c.json({
    status: DISPUTE_STATUSES.ESCALATED_TO_EXPERT,
    expertNotifiedEmail: config.expertEmail,
    expertReviewPath: `/expert/review/${expertToken}`,
  });
});

// Isolated Expert endpoint: NO access to private Procurer-Bidder dispute messages [DIS1]
disputeRoutes.get('/expert/disputes/:token', async (c) => {
  const token = c.req.param('token');
  const db = c.get('db');
  const tokenHash = await sha256Hex(token);

  const rows = await db
    .select()
    .from(disputes)
    .where(eq(disputes.expertAccessTokenHash, tokenHash))
    .limit(1);
  const dispute = rows[0];
  if (!dispute) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Invalid or expired expert review token' } }, 404);
  }

  const projectRows = await db.select().from(projects).where(eq(projects.id, dispute.projectId)).limit(1);
  const project = projectRows[0];
  const delivRows = await db
    .select()
    .from(deliverables)
    .where(eq(deliverables.projectId, dispute.projectId))
    .limit(1);
  const winningBidRows = project?.winningBidId
    ? await db.select().from(bids).where(eq(bids.id, project.winningBidId)).limit(1)
    : [];

  return c.json({
    dispute: {
      id: dispute.id,
      projectId: dispute.projectId,
      status: dispute.status,
      reason: dispute.reason,
      expertVerdict: dispute.expertVerdict,
      expertComment: dispute.expertComment,
      escalatedAt: dispute.escalatedAt,
      resolvedAt: dispute.resolvedAt,
    },
    project: project
      ? {
          id: project.id,
          title: project.title,
          description: project.description,
          acceptanceCriteria: project.acceptanceCriteria,
          evalDescription: project.evalDescription,
          hasEvalScript: project.hasEvalScript,
          attachments: JSON.parse(project.attachmentsJson),
        }
      : null,
    winningBidDemo: winningBidRows[0]
      ? {
          demoType: winningBidRows[0].demoType,
          liveUrl: winningBidRows[0].liveUrl,
          screenshots: JSON.parse(winningBidRows[0].screenshotsJson),
          summary: winningBidRows[0].summary,
        }
      : null,
    deliverable: delivRows[0] ?? null,
  });
});

disputeRoutes.post('/expert/disputes/:token/verdict', async (c) => {
  const token = c.req.param('token');
  const db = c.get('db');
  const payment = c.get('payment');
  const tokenHash = await sha256Hex(token);

  const rows = await db
    .select()
    .from(disputes)
    .where(eq(disputes.expertAccessTokenHash, tokenHash))
    .limit(1);
  const dispute = rows[0];
  if (!dispute) {
    return c.json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Invalid or expired expert review token' } }, 404);
  }
  if (dispute.status !== DISPUTE_STATUSES.ESCALATED_TO_EXPERT) {
    return c.json(
      { error: { code: ERROR_CODES.INVALID_STATE_TRANSITION, message: 'Dispute already has a final verdict' } },
      400,
    );
  }

  const body = await c.req.json();
  const parsed = expertVerdictSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid verdict' } },
      400,
    );
  }

  const now = new Date().toISOString();

  if (parsed.data.verdict === EXPERT_VERDICTS.PROCURER_WIN) {
    // [DIS1] Deliverable is flawed: Procurer wins, Bidder disputesCount + 1, [p30] Refund Procurer
    const piRows = await db
      .select()
      .from(paymentIntents)
      .where(
        and(
          eq(paymentIntents.projectId, dispute.projectId),
          eq(paymentIntents.type, PAYMENT_INTENT_TYPES.ACCEPTANCE_ESCROW),
          eq(paymentIntents.status, PAYMENT_INTENT_STATUSES.SUCCEEDED),
        ),
      )
      .limit(1);
    const escrowPi = piRows[0];
    if (escrowPi) {
      await payment.refund(escrowPi.providerRef, escrowPi.amountCents);
      await db
        .update(paymentIntents)
        .set({
          status: PAYMENT_INTENT_STATUSES.REFUNDED,
          refundedAt: now,
        })
        .where(eq(paymentIntents.id, escrowPi.id));
    }

    await db
      .update(users)
      .set({
        disputesCount: sql`${users.disputesCount} + 1`,
      })
      .where(eq(users.id, dispute.bidderId));

    await db
      .update(projects)
      .set({
        status: PROJECT_STATUSES.REFUNDED,
        updatedAt: now,
      })
      .where(eq(projects.id, dispute.projectId));

    await db
      .update(disputes)
      .set({
        status: DISPUTE_STATUSES.RESOLVED_PROCURER_WIN,
        expertVerdict: EXPERT_VERDICTS.PROCURER_WIN,
        expertComment: parsed.data.comment.trim(),
        resolvedAt: now,
      })
      .where(eq(disputes.id, dispute.id));

    await db.insert(disputeMessages).values({
      id: generateId(),
      disputeId: dispute.id,
      senderId: null,
      senderRole: 'expert',
      body: `[Expert Verdict: Procurer Win] ${parsed.data.comment.trim()}`,
      createdAt: now,
    });

    await createNotification(db, {
      userId: dispute.procurerId,
      type: NOTIFICATION_TYPES.DISPUTE_RESOLVED,
      title: 'Expert Ruling: Procurer Win (Refund Issued)',
      body: `The Tech Expert confirmed the deliverable was flawed. A full refund has been issued.`,
      linkPath: `/disputes/${dispute.id}`,
    });
    await createNotification(db, {
      userId: dispute.bidderId,
      type: NOTIFICATION_TYPES.DISPUTE_RESOLVED,
      title: 'Expert Ruling: Procurer Win',
      body: `The Tech Expert found the deliverable flawed. Your Disputes count increased by +1.`,
      linkPath: `/disputes/${dispute.id}`,
    });

    return c.json({
      verdict: EXPERT_VERDICTS.PROCURER_WIN,
      projectStatus: PROJECT_STATUSES.REFUNDED,
    });
  }

  // [DIS1] Deliverable is correct: Expert leaves comment in Dispute page, Bidder wins -> auto-confirm [d2]
  await db
    .update(disputes)
    .set({
      status: DISPUTE_STATUSES.RESOLVED_BIDDER_WIN,
      expertVerdict: EXPERT_VERDICTS.BIDDER_WIN,
      expertComment: parsed.data.comment.trim(),
      resolvedAt: now,
    })
    .where(eq(disputes.id, dispute.id));

  await db.insert(disputeMessages).values({
    id: generateId(),
    disputeId: dispute.id,
    senderId: null,
    senderRole: 'expert',
    body: `[Expert Verdict: Bidder Win] ${parsed.data.comment.trim()}`,
    createdAt: now,
  });

  await finalizeProjectAcceptance(db, dispute.projectId, { isAutoConfirm: true });

  await createNotification(db, {
    userId: dispute.procurerId,
    type: NOTIFICATION_TYPES.DISPUTE_RESOLVED,
    title: 'Expert Ruling: Bidder Win',
    body: `The Tech Expert verified the deliverable is correct. The project has been confirmed and settled.`,
    linkPath: `/disputes/${dispute.id}`,
  });

  return c.json({
    verdict: EXPERT_VERDICTS.BIDDER_WIN,
    projectStatus: PROJECT_STATUSES.ACCEPTED,
  });
});
