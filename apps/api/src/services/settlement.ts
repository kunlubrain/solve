import { and, eq, lte, sql } from 'drizzle-orm';
import {
  calculateRewardSplit,
  computeClearanceIso,
  formatCurrencyCents,
  NOTIFICATION_TYPES,
  PROJECT_STATUSES,
  WALLET_TX_TYPES,
} from '@solve/shared';
import type { AppDatabase } from '../db/client.js';
import {
  bids,
  deliverables,
  projects,
  users,
  walletTransactions,
} from '../db/schema.js';
import { generateId } from '../lib/crypto.js';
import { AUDIT_ACTIONS, recordAuditLog } from './audit.js';
import { createNotification, type NotificationEmailContext } from './notifications.js';

/**
 * Finalizes a project into 'Accepted' status, confirms the deliverable,
 * credits 85% reward to the winning bidder's virtual balance [p10][p11],
 * and notifies the bidder.
 */
export async function finalizeProjectAcceptance(
  db: AppDatabase,
  projectId: string,
  options: { isAutoConfirm?: boolean; emailCtx?: NotificationEmailContext } = {},
): Promise<{ bidderId: string; rewardCents: number }> {
  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  const project = projectRows[0];
  if (!project) {
    throw new Error('Project not found');
  }
  if (!project.winningBidId) {
    throw new Error('Project has no winning bid');
  }

  const bidRows = await db
    .select()
    .from(bids)
    .where(eq(bids.id, project.winningBidId))
    .limit(1);
  const winningBid = bidRows[0];
  if (!winningBid) {
    throw new Error('Winning bid not found');
  }

  const now = new Date().toISOString();
  const split = calculateRewardSplit(project.rewardAmountCents);

  await db
    .update(projects)
    .set({
      status: PROJECT_STATUSES.ACCEPTED,
      acceptedAt: now,
      updatedAt: now,
    })
    .where(eq(projects.id, project.id));

  await db
    .update(deliverables)
    .set({ confirmedAt: now })
    .where(eq(deliverables.projectId, project.id));

  await db
    .update(users)
    .set({
      virtualBalanceCents: sql`${users.virtualBalanceCents} + ${split.bidderRewardCents}`,
    })
    .where(eq(users.id, winningBid.bidderId));

  await db.insert(walletTransactions).values({
    id: generateId(),
    userId: winningBid.bidderId,
    projectId: project.id,
    type: WALLET_TX_TYPES.REWARD_CREDIT,
    amountCents: split.bidderRewardCents,
    description: `85% reward for project "${project.title}" (5-day clearance)`,
    providerRef: null,
    availableAt: computeClearanceIso(new Date(now)),
    createdAt: now,
  });

  await createNotification(
    db,
    {
      userId: winningBid.bidderId,
      type: options.isAutoConfirm
        ? NOTIFICATION_TYPES.PROJECT_AUTO_CONFIRMED
        : NOTIFICATION_TYPES.REWARD_CREDITED,
      title: options.isAutoConfirm ? 'Deliverable Auto-Confirmed (48h)' : 'Deliverable Accepted & Reward Paid',
      body: `${formatCurrencyCents(split.bidderRewardCents, project.currency)} has been added to your virtual balance for "${project.title}".`,
      linkPath: `/projects/${project.id}`,
    },
    options.emailCtx,
  );

  await recordAuditLog(db, {
    actorId: options.isAutoConfirm ? null : project.procurerId,
    action: options.isAutoConfirm
      ? AUDIT_ACTIONS.PROJECT_AUTO_CONFIRMED
      : AUDIT_ACTIONS.DELIVERABLE_CONFIRMED,
    entityType: 'project',
    entityId: project.id,
    metadata: { bidderId: winningBid.bidderId, rewardCents: split.bidderRewardCents },
  });

  return {
    bidderId: winningBid.bidderId,
    rewardCents: split.bidderRewardCents,
  };
}

/**
 * Runs on schedule (or on-demand) to auto-confirm any delivered projects
 * whose 48h autoConfirmAt window has elapsed [d2].
 */
export async function processDueAutoConfirmations(
  db: AppDatabase,
  nowIso: string = new Date().toISOString(),
  emailCtx?: NotificationEmailContext,
): Promise<number> {
  const dueProjects = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.status, PROJECT_STATUSES.DELIVERED),
        lte(projects.autoConfirmAt, nowIso),
      ),
    );

  let confirmedCount = 0;
  for (const item of dueProjects) {
    await finalizeProjectAcceptance(db, item.id, { isAutoConfirm: true, emailCtx });
    confirmedCount += 1;
  }
  return confirmedCount;
}
