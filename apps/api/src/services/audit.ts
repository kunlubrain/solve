import type { AppDatabase } from '../db/client.js';
import { auditLogs } from '../db/schema.js';
import { generateId } from '../lib/crypto.js';

export const AUDIT_ACTIONS = {
  PROJECT_PUBLISHED: 'project.published',
  PROJECT_TERMINATED: 'project.terminated',
  PROJECT_DELETED: 'project.deleted',
  PROJECT_DEADLINE_UPDATED: 'project.deadline_updated',
  BID_ACCEPTED: 'bid.accepted',
  PROJECT_NULL_ACCEPTANCE: 'project.null_acceptance',
  DELIVERABLE_SUBMITTED: 'deliverable.submitted',
  DELIVERABLE_CONFIRMED: 'deliverable.confirmed',
  PROJECT_AUTO_CONFIRMED: 'project.auto_confirmed',
  DISPUTE_OPENED: 'dispute.opened',
  DISPUTE_ESCALATED: 'dispute.escalated',
  DISPUTE_RESOLVED: 'dispute.resolved',
  WALLET_CASHOUT: 'wallet.cashout',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export async function recordAuditLog(
  db: AppDatabase,
  params: {
    actorId: string | null;
    action: AuditAction;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await db.insert(auditLogs).values({
    id: generateId(),
    actorId: params.actorId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    metadataJson: JSON.stringify(params.metadata ?? {}),
    createdAt: now,
  });
}
