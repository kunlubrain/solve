import { describe, expect, it } from 'vitest';
import {
  calculateRewardSplit,
  computeAutoConfirmIso,
  computeBidderAlias,
  detectIdentityLeak,
  getProjectClassInfo,
  validateCashoutAmount,
} from './domain.js';

describe('shared domain logic', () => {
  it('computes 85% bidder reward and 15% platform fee [p10]', () => {
    const split = calculateRewardSplit(1_000_000); // $10,000.00
    expect(split.bidderRewardCents).toBe(850_000); // $8,500.00
    expect(split.platformFeeCents).toBe(150_000); // $1,500.00
  });

  it('enforces [p13] cashout strictly less than integer(current balance)', () => {
    // Balance is $100.75 -> integer balance is $100
    expect(validateCashoutAmount(100, 10075).valid).toBe(false);
    expect(validateCashoutAmount(100.5, 10075).valid).toBe(false);
    expect(validateCashoutAmount(0, 10075).valid).toBe(false);
    expect(validateCashoutAmount(-5, 10075).valid).toBe(false);

    const ok = validateCashoutAmount(99.99, 10075);
    expect(ok.valid).toBe(true);
    expect(ok.amountCents).toBe(9999);
  });

  it('produces deterministic Bidder-XXXX aliases per project', () => {
    const a1 = computeBidderAlias('proj-1', 'user-a');
    const a2 = computeBidderAlias('proj-1', 'user-a');
    const b1 = computeBidderAlias('proj-1', 'user-b');
    const aOther = computeBidderAlias('proj-2', 'user-a');

    expect(a1).toMatch(/^Bidder-[0-9A-F]{4}$/);
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b1);
    expect(a1).not.toBe(aOther);
  });

  it('computes 48-hour auto-confirm timestamp [d2]', () => {
    const base = new Date('2026-01-01T00:00:00.000Z');
    const target = computeAutoConfirmIso(base);
    expect(target).toBe('2026-01-03T00:00:00.000Z');
  });

  it('classifies project prices into class1..class4 with emoji mapping', () => {
    expect(getProjectClassInfo(2500_00)).toMatchObject({ projectClass: 'class1', emoji: '🍪' });
    expect(getProjectClassInfo(25000_00)).toMatchObject({ projectClass: 'class2', emoji: '🥈' });
    expect(getProjectClassInfo(75000_00)).toMatchObject({ projectClass: 'class3', emoji: '🥇' });
    expect(getProjectClassInfo(150000_00)).toMatchObject({ projectClass: 'class4', emoji: '💎' });
  });

  it('detects identity leaks (emails, phones, social links) in text', () => {
    expect(detectIdentityLeak('Clean technical summary of the solution.').hasLeak).toBe(false);
    expect(detectIdentityLeak('Reach me at bob@gmail.com').hasLeak).toBe(true);
    expect(detectIdentityLeak('Ping me on https://t.me/bobdev').hasLeak).toBe(true);
    expect(detectIdentityLeak('Call 415-555-1234').hasLeak).toBe(true);
  });
});
