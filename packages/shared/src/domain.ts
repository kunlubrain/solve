import {
  APP_CONFIG,
  IDENTITY_LEAK_RULES,
  PROJECT_CLASS_EMOJI,
  PROJECT_CLASS_THRESHOLDS,
  PROJECT_CLASSES,
  type ProjectClass,
} from './constants.js';

export interface RewardSplit {
  grossCents: number;
  bidderRewardCents: number;
  platformFeeCents: number;
}

/**
 * Calculates the 85% / 15% reward split per [p10].
 */
export function calculateRewardSplit(grossCents: number): RewardSplit {
  if (!Number.isInteger(grossCents) || grossCents < 0) {
    throw new Error('grossCents must be a non-negative integer');
  }
  const bidderRewardCents = Math.floor(
    (grossCents * APP_CONFIG.BIDDER_REWARD_BPS) / APP_CONFIG.BASIS_POINTS_DIVISOR,
  );
  const platformFeeCents = grossCents - bidderRewardCents;
  return {
    grossCents,
    bidderRewardCents,
    platformFeeCents,
  };
}

/**
 * Validates cashout per [p13]:
 * Must specify a positive amount strictly less than integer(current balance).
 * Both amountDollars and currentBalanceCents are checked cleanly.
 */
export function validateCashoutAmount(
  amountDollars: number,
  currentBalanceCents: number,
): { valid: boolean; reason?: string; amountCents?: number } {
  if (!Number.isFinite(amountDollars) || amountDollars <= 0) {
    return { valid: false, reason: 'Cashout amount must be a positive number' };
  }
  const integerBalanceDollars = Math.floor(currentBalanceCents / 100);
  if (integerBalanceDollars <= 1) {
    return {
      valid: false,
      reason: 'Integer balance must be greater than $1 to cash out an amount strictly less than it',
    };
  }
  if (!(amountDollars < integerBalanceDollars)) {
    return {
      valid: false,
      reason: `Cashout amount must be strictly less than integer balance ($${integerBalanceDollars})`,
    };
  }
  const amountCents = Math.round(amountDollars * 100);
  if (amountCents <= 0) {
    return { valid: false, reason: 'Cashout amount must be at least $0.01' };
  }
  return { valid: true, amountCents };
}

/**
 * Deterministic anonymized bidder alias per project (e.g. Bidder-7A3F)
 * so Procurer never sees the bidder's real identity in bids or comments.
 */
export function computeBidderAlias(projectId: string, bidderId: string): string {
  const input = `${projectId}:${bidderId}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(4, '0').slice(0, 4);
  return `${APP_CONFIG.BIDDER_ALIAS_PREFIX}${hex}`;
}

export function computeAutoConfirmIso(fromDate: Date = new Date()): string {
  const target = new Date(fromDate.getTime() + APP_CONFIG.AUTO_CONFIRM_HOURS * 60 * 60 * 1000);
  return target.toISOString();
}

export function computeClearanceIso(fromDate: Date = new Date()): string {
  const target = new Date(
    fromDate.getTime() + APP_CONFIG.SETTLEMENT_CLEARANCE_DAYS * 24 * 60 * 60 * 1000,
  );
  return target.toISOString();
}

export function computeDefaultDeadlineIso(fromDate: Date = new Date()): string {
  const target = new Date(fromDate.getTime());
  target.setMonth(target.getMonth() + APP_CONFIG.DEFAULT_DEADLINE_MONTHS);
  return target.toISOString();
}

export function formatCurrencyCents(cents: number, currency: string = APP_CONFIG.DEFAULT_CURRENCY): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/**
 * Classifies a project by its reward amount in cents:
 * 1000-10000 -> class1 (🍪), 10000-50000 -> class2 (🥈), 50000-100000 -> class3 (🥇), >100000 -> class4 (💎)
 */
export function getProjectClassInfo(rewardAmountCents: number): {
  projectClass: ProjectClass;
  emoji: string;
  label: string;
} {
  const dollars = rewardAmountCents / 100;
  for (const tier of PROJECT_CLASS_THRESHOLDS) {
    if (dollars <= tier.maxDollars) {
      return {
        projectClass: tier.projectClass,
        emoji: PROJECT_CLASS_EMOJI[tier.projectClass],
        label: tier.label,
      };
    }
  }
  return {
    projectClass: PROJECT_CLASSES.CLASS_4,
    emoji: PROJECT_CLASS_EMOJI[PROJECT_CLASSES.CLASS_4],
    label: 'Class 4 (>$100k)',
  };
}

/**
 * Checks bid summaries and Q&A comments for personal contact info or social links
 * to preserve blind Bidder-XXXX anonymity.
 */
export function detectIdentityLeak(text: string): { hasLeak: boolean; reason?: string } {
  for (const rule of IDENTITY_LEAK_RULES) {
    if (rule.pattern.test(text)) {
      return {
        hasLeak: true,
        reason: `Blind-bidding policy: do not include a ${rule.label} in public comments or bid summaries.`,
      };
    }
  }
  return { hasLeak: false };
}
