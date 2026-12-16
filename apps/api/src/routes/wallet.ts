import { desc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  APP_CONFIG,
  cashoutSchema,
  ERROR_CODES,
  validateCashoutAmount,
  WALLET_TX_TYPES,
} from '@solve/shared';
import { auditLogs, notifications, users, walletTransactions } from '../db/schema.js';
import { generateId } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { requireVerifiedEmail } from '../middleware/security.js';
import { AUDIT_ACTIONS, recordAuditLog } from '../services/audit.js';
import type { AppEnv } from '../types.js';

export const walletRoutes = new Hono<AppEnv>();

function computeAvailableBalanceCents(
  transactions: { amountCents: number; availableAt: string | null }[],
  nowIso: string,
): number {
  let available = 0;
  for (const tx of transactions) {
    if (tx.amountCents < 0) {
      available += tx.amountCents;
    } else if (!tx.availableAt || tx.availableAt <= nowIso) {
      available += tx.amountCents;
    }
  }
  return Math.max(0, available);
}

walletRoutes.get('/wallet', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const nowIso = new Date().toISOString();

  const transactions = await db
    .select()
    .from(walletTransactions)
    .where(eq(walletTransactions.userId, user.id))
    .orderBy(desc(walletTransactions.createdAt));

  const availableBalanceCents = computeAvailableBalanceCents(transactions, nowIso);
  const pendingClearanceCents = Math.max(0, user.virtualBalanceCents - availableBalanceCents);

  return c.json({
    virtualBalanceCents: user.virtualBalanceCents,
    availableBalanceCents,
    pendingClearanceCents,
    integerBalanceDollars: Math.floor(availableBalanceCents / 100),
    currency: APP_CONFIG.DEFAULT_CURRENCY,
    transactions,
  });
});

walletRoutes.post('/wallet/cashout', requireAuth, requireVerifiedEmail, async (c) => {
  const body = await c.req.json();
  const parsed = cashoutSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid cashout input' } },
      400,
    );
  }

  const user = c.get('user')!;
  const db = c.get('db');
  const payment = c.get('payment');
  const nowIso = new Date().toISOString();

  const transactions = await db
    .select({ amountCents: walletTransactions.amountCents, availableAt: walletTransactions.availableAt })
    .from(walletTransactions)
    .where(eq(walletTransactions.userId, user.id));

  const availableBalanceCents = computeAvailableBalanceCents(transactions, nowIso);
  const check = validateCashoutAmount(parsed.data.amountDollars, availableBalanceCents);
  if (!check.valid || !check.amountCents) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: check.reason ?? 'Invalid cashout amount' } },
      400,
    );
  }

  const payout = await payment.payout({
    amountCents: check.amountCents,
    currency: APP_CONFIG.DEFAULT_CURRENCY,
    destinationLabel: parsed.data.destinationLabel,
    userId: user.id,
  });

  const now = new Date().toISOString();

  await db
    .update(users)
    .set({
      virtualBalanceCents: sql`${users.virtualBalanceCents} - ${check.amountCents}`,
    })
    .where(eq(users.id, user.id));

  await db.insert(walletTransactions).values({
    id: generateId(),
    userId: user.id,
    projectId: null,
    type: WALLET_TX_TYPES.CASHOUT_DEBIT,
    amountCents: -check.amountCents,
    description: `Cashout to ${parsed.data.destinationLabel}`,
    providerRef: payout.payoutRef,
    createdAt: now,
  });

  const updatedUserRows = await db
    .select({ virtualBalanceCents: users.virtualBalanceCents })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  await recordAuditLog(db, {
    actorId: user.id,
    action: AUDIT_ACTIONS.WALLET_CASHOUT,
    entityType: 'wallet',
    entityId: user.id,
    metadata: { amountCents: check.amountCents, payoutRef: payout.payoutRef },
  });

  return c.json({
    payoutRef: payout.payoutRef,
    amountCents: check.amountCents,
    virtualBalanceCents: updatedUserRows[0]?.virtualBalanceCents ?? 0,
  });
});

walletRoutes.get('/audit-logs/mine', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const logs = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.actorId, user.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);
  return c.json({ logs });
});

walletRoutes.get('/notifications', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  const items = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(50);

  return c.json({ notifications: items });
});

walletRoutes.post('/notifications/:id/read', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');
  const id = c.req.param('id');

  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.id, id));

  const items = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(50);

  return c.json({ notifications: items });
});
