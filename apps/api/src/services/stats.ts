import { and, eq, inArray } from 'drizzle-orm';
import {
  BID_STATUSES,
  DISPUTE_STATUSES,
  PROJECT_STATUSES,
  WALLET_TX_TYPES,
} from '@solve/shared';
import type { AppDatabase } from '../db/client.js';
import { bids, disputes, projects, users, walletTransactions } from '../db/schema.js';

export interface ProcurerStats {
  totalProjects: number;
  openProjects: number;
  acceptedProjects: number;
  totalPrizePaidCents: number;
  disputesLostCount: number;
}

export interface BidderStats {
  projectsParticipated: number;
  projectsWon: number;
  totalPrizeWonCents: number;
  tippedCount: number;
  disputesCount: number;
  virtualBalanceCents: number;
}

export async function getProcurerStats(
  db: AppDatabase,
  procurerId: string,
): Promise<ProcurerStats> {
  const projectRows = await db
    .select({
      status: projects.status,
      rewardAmountCents: projects.rewardAmountCents,
    })
    .from(projects)
    .where(eq(projects.procurerId, procurerId));

  const lostDisputeRows = await db
    .select({ id: disputes.id })
    .from(disputes)
    .where(
      and(
        eq(disputes.procurerId, procurerId),
        eq(disputes.status, DISPUTE_STATUSES.RESOLVED_BIDDER_WIN),
      ),
    );

  const accepted = projectRows.filter((p) => p.status === PROJECT_STATUSES.ACCEPTED);

  return {
    totalProjects: projectRows.length,
    openProjects: projectRows.filter((p) => p.status === PROJECT_STATUSES.OPEN).length,
    acceptedProjects: accepted.length,
    totalPrizePaidCents: accepted.reduce((sum, p) => sum + p.rewardAmountCents, 0),
    disputesLostCount: lostDisputeRows.length,
  };
}

export async function getBidderStats(
  db: AppDatabase,
  bidderId: string,
): Promise<BidderStats> {
  const userRows = await db
    .select({
      disputesCount: users.disputesCount,
      virtualBalanceCents: users.virtualBalanceCents,
    })
    .from(users)
    .where(eq(users.id, bidderId))
    .limit(1);

  const bidderBids = await db
    .select({
      projectId: bids.projectId,
      status: bids.status,
    })
    .from(bids)
    .where(eq(bids.bidderId, bidderId));

  const distinctProjectIds = new Set(bidderBids.map((b) => b.projectId));

  const wonTxRows = await db
    .select({ amountCents: walletTransactions.amountCents })
    .from(walletTransactions)
    .where(
      and(
        eq(walletTransactions.userId, bidderId),
        inArray(walletTransactions.type, [
          WALLET_TX_TYPES.REWARD_CREDIT,
          WALLET_TX_TYPES.TIP_CREDIT,
        ]),
      ),
    );

  return {
    projectsParticipated: distinctProjectIds.size,
    projectsWon: bidderBids.filter((b) => b.status === BID_STATUSES.WON).length,
    totalPrizeWonCents: wonTxRows.reduce((sum, tx) => sum + tx.amountCents, 0),
    tippedCount: bidderBids.filter((b) => b.status === BID_STATUSES.TIPPED).length,
    disputesCount: userRows[0]?.disputesCount ?? 0,
    virtualBalanceCents: userRows[0]?.virtualBalanceCents ?? 0,
  };
}
