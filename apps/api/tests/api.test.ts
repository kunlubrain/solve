import { eq } from 'drizzle-orm';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { PROJECT_STATUSES } from '@solve/shared';
import { createApp } from '../src/app.js';
import type { AppDatabase } from '../src/db/client.js';
import * as schema from '../src/db/schema.js';
import { OutboxEmailService } from '../src/services/email.js';
import { MockPaymentProvider } from '../src/services/payment.js';
import { processDueAutoConfirmations } from '../src/services/settlement.js';

function createTestDb(): AppDatabase {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      email_verified INTEGER NOT NULL DEFAULT 0,
      email_verification_token_hash TEXT,
      password_reset_token_hash TEXT,
      password_reset_expires_at TEXT,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      bio TEXT,
      skills_json TEXT NOT NULL DEFAULT '[]',
      virtual_balance_cents INTEGER NOT NULL DEFAULT 0,
      disputes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      procurer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      acceptance_criteria TEXT NOT NULL,
      reward_amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'members_only',
      category TEXT NOT NULL DEFAULT 'Full-Stack Web',
      submission_deadline TEXT,
      eval_description TEXT,
      has_eval_script INTEGER NOT NULL DEFAULT 0,
      target_git_repo TEXT,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      winning_bid_id TEXT,
      published_at TEXT,
      accepted_at TEXT,
      auto_confirm_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE bids (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      bidder_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      demo_type TEXT NOT NULL,
      live_url TEXT,
      screenshots_json TEXT NOT NULL DEFAULT '[]',
      summary TEXT NOT NULL,
      status TEXT NOT NULL,
      tip_amount_cents INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE project_comments (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE deliverables (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      bid_id TEXT NOT NULL REFERENCES bids(id) ON DELETE CASCADE,
      bidder_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delivery_method TEXT NOT NULL,
      package_key TEXT,
      package_filename TEXT,
      git_repo_url TEXT,
      git_commit_ref TEXT,
      notes TEXT,
      submitted_at TEXT NOT NULL,
      confirmed_at TEXT
    );
    CREATE TABLE disputes (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
      procurer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      bidder_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      reason TEXT NOT NULL,
      expert_access_token_hash TEXT,
      escalated_at TEXT,
      expert_verdict TEXT,
      expert_comment TEXT,
      resolved_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE dispute_messages (
      id TEXT PRIMARY KEY,
      dispute_id TEXT NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
      sender_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      sender_role TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE payment_intents (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      payer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_ref TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      refunded_at TEXT
    );
    CREATE TABLE wallet_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      description TEXT NOT NULL,
      provider_ref TEXT,
      available_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_path TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE stored_objects (
      key TEXT PRIMARY KEY,
      content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      data_base64 TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);
  return drizzle(sqlite, { schema }) as unknown as AppDatabase;
}

async function registerUser(
  app: ReturnType<typeof createApp>,
  outbox: OutboxEmailService,
  email: string,
  displayName: string,
) {
  const res = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'Password123!',
      displayName,
      role: 'both',
    }),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as { token: string; user: { id: string; displayName: string } };

  // Extract verification token from outbox and verify email
  const lastEmail = outbox.sent[outbox.sent.length - 1];
  const match = lastEmail?.text.match(/token=([a-f0-9]+)/);
  if (match?.[1]) {
    const verifyRes = await app.request('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: match[1] }),
    });
    expect(verifyRes.status).toBe(200);
  }
  return data;
}

describe('SolveMarket full-stack API flows', () => {
  let db: AppDatabase;
  let outbox: OutboxEmailService;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createTestDb();
    outbox = new OutboxEmailService();
    app = createApp({
      db,
      email: outbox,
      payment: new MockPaymentProvider(),
      config: {
        expertEmail: 'hi@shugic.com',
        appOrigin: 'http://localhost:5173',
        airwallexClientId: null,
        airwallexApiKey: null,
        airwallexEnv: 'demo',
        turnstileSecretKey: null,
        resendApiKey: null,
        emailFrom: 'test@solvemarket.app',
      },
    });
  });

  it('completes happy path: Draft -> Publish -> Blind Bids -> Accept & Escrow -> Zip Deliverable -> Confirm -> 85% Reward & Cashout', async () => {
    const procurer = await registerUser(app, outbox, 'procurer@test.com', 'RealProcurerName');
    const bidder1 = await registerUser(app, outbox, 'bidder1@test.com', 'SecretBidderOne');
    const bidder2 = await registerUser(app, outbox, 'bidder2@test.com', 'SecretBidderTwo');

    // 1. Price <= 1000 USD must be rejected
    const tooCheapRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'Too Cheap Project',
        description: 'Should fail validation because price <= 1000 USD.',
        acceptanceCriteria: 'Fails',
        rewardAmountDollars: 1000,
      }),
    });
    expect(tooCheapRes.status).toBe(400);

    // Create Draft (> 1000 USD -> class1 🍪)
    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'Build ML Anomaly Detector',
        description: 'Full specification with dataset and eval script.',
        acceptanceCriteria: 'F1 score >= 0.92 on held-out test set.',
        rewardAmountDollars: 2000,
        hasEvalScript: true,
        evalDescription: 'Run python eval.py',
      }),
    });
    expect(createRes.status).toBe(201);
    const { project } = (await createRes.json()) as { project: { id: string; status: string } };
    expect(project.status).toBe(PROJECT_STATUSES.DRAFT);

    // Draft is hidden from bidders
    const hiddenRes = await app.request(`/api/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${bidder1.token}` },
    });
    expect(hiddenRes.status).toBe(404);

    // 2. Publish CFB
    const pubRes = await app.request(`/api/projects/${project.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });
    expect(pubRes.status).toBe(200);

    // 3. Submit 2 bids & verify chronological oldest-first + anonymization
    const b1Res = await app.request(`/api/projects/${project.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder1.token}`,
      },
      body: JSON.stringify({
        demoType: 'live_url',
        liveUrl: 'https://demo1.vercel.app',
        summary: 'First solution deployed on Vercel.',
      }),
    });
    expect(b1Res.status).toBe(201);
    const b1Data = (await b1Res.json()) as { bid: { id: string; bidderAlias: string } };

    const b2Res = await app.request(`/api/projects/${project.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder2.token}`,
      },
      body: JSON.stringify({
        demoType: 'live_url',
        liveUrl: 'https://demo2.railway.app',
        summary: 'Second solution deployed on Railway.',
      }),
    });
    expect(b2Res.status).toBe(201);

    // Add comment and verify real name is never exposed
    await app.request(`/api/projects/${project.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder1.token}`,
      },
      body: JSON.stringify({ body: 'Is GPU inference required?' }),
    });

    const detailRes = await app.request(`/api/projects/${project.id}`, {
      headers: { Authorization: `Bearer ${procurer.token}` },
    });
    const detailText = await detailRes.text();
    expect(detailText).not.toContain('SecretBidderOne');
    expect(detailText).not.toContain('SecretBidderTwo');
    const detailJson = JSON.parse(detailText) as {
      bids: { id: string; bidderAlias: string }[];
      comments: { authorLabel: string }[];
    };
    expect(detailJson.bids).toHaveLength(2);
    expect(detailJson.bids[0]?.id).toBe(b1Data.bid.id);
    expect(detailJson.comments[0]?.authorLabel).toMatch(/^Bidder-[0-9A-F]{4}$/);

    // 4. Procurer accepts Bid 1 -> Escrow payment
    const acceptRes = await app.request(`/api/projects/${project.id}/accept-bid/${b1Data.bid.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });
    expect(acceptRes.status).toBe(200);

    // 5. Winning bidder delivers zip package
    const delivRes = await app.request(`/api/projects/${project.id}/deliverable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder1.token}`,
      },
      body: JSON.stringify({
        deliveryMethod: 'zip_upload',
        packageKey: 'uploads/solution.zip',
        packageFilename: 'solution.zip',
        notes: 'Run docker compose up',
      }),
    });
    expect(delivRes.status).toBe(200);

    // 6. Procurer confirms deliverable -> 85% ($1,700) credited to bidder1 virtual balance
    const confirmRes = await app.request(`/api/projects/${project.id}/confirm-deliverable`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });
    expect(confirmRes.status).toBe(200);
    const confirmData = (await confirmRes.json()) as { rewardCents: number };
    expect(confirmData.rewardCents).toBe(170000);

    // 7. Bidder1 checks wallet & 5-day clearance buffer
    const pendingWalletRes = await app.request('/api/wallet', {
      headers: { Authorization: `Bearer ${bidder1.token}` },
    });
    const pendingWalletData = (await pendingWalletRes.json()) as {
      virtualBalanceCents: number;
      availableBalanceCents: number;
      pendingClearanceCents: number;
    };
    expect(pendingWalletData.virtualBalanceCents).toBe(170000);
    expect(pendingWalletData.availableBalanceCents).toBe(0);
    expect(pendingWalletData.pendingClearanceCents).toBe(170000);

    // Cashout blocked during 5-day clearance window
    const blockedCashout = await app.request('/api/wallet/cashout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder1.token}`,
      },
      body: JSON.stringify({ amountDollars: 100, destinationLabel: 'Bank ****1111' }),
    });
    expect(blockedCashout.status).toBe(400);

    // Fast-forward 5-day clearance window in DB
    await db
      .update(schema.walletTransactions)
      .set({ availableAt: new Date(Date.now() - 1000).toISOString() })
      .where(eq(schema.walletTransactions.userId, bidder1.user.id));

    const walletRes = await app.request('/api/wallet', {
      headers: { Authorization: `Bearer ${bidder1.token}` },
    });
    const walletData = (await walletRes.json()) as {
      virtualBalanceCents: number;
      availableBalanceCents: number;
      integerBalanceDollars: number;
    };
    expect(walletData.virtualBalanceCents).toBe(170000);
    expect(walletData.availableBalanceCents).toBe(170000);
    expect(walletData.integerBalanceDollars).toBe(1700);

    // Cashout == 1700 must fail (must be strictly less than integer(balance))
    const badCashout = await app.request('/api/wallet/cashout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder1.token}`,
      },
      body: JSON.stringify({ amountDollars: 1700, destinationLabel: 'Bank ****1111' }),
    });
    expect(badCashout.status).toBe(400);

    // Cashout 1699 succeeds
    const goodCashout = await app.request('/api/wallet/cashout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder1.token}`,
      },
      body: JSON.stringify({ amountDollars: 1699, destinationLabel: 'Bank ****1111' }),
    });
    expect(goodCashout.status).toBe(200);
    const cashoutData = (await goodCashout.json()) as { virtualBalanceCents: number };
    expect(cashoutData.virtualBalanceCents).toBe(100);

    // Verify Bidder stats & Procurer stats
    const bidderSummaryRes = await app.request('/api/auth/profile/summary', {
      headers: { Authorization: `Bearer ${bidder1.token}` },
    });
    const bidderSummary = (await bidderSummaryRes.json()) as {
      bidderStats: { projectsParticipated: number; projectsWon: number; totalPrizeWonCents: number };
    };
    expect(bidderSummary.bidderStats.projectsParticipated).toBe(1);
    expect(bidderSummary.bidderStats.projectsWon).toBe(1);
    expect(bidderSummary.bidderStats.totalPrizeWonCents).toBe(170000);

    // Verify audit logs recorded
    const auditRes = await app.request('/api/audit-logs/mine', {
      headers: { Authorization: `Bearer ${procurer.token}` },
    });
    expect(auditRes.status).toBe(200);
    const auditData = (await auditRes.json()) as { logs: { action: string }[] };
    expect(auditData.logs.map((l) => l.action)).toContain('project.published');
    expect(auditData.logs.map((l) => l.action)).toContain('bid.accepted');
    expect(auditData.logs.map((l) => l.action)).toContain('deliverable.confirmed');
  });

  it('supports null acceptance with structured tips [p2][p2.1]', async () => {
    const procurer = await registerUser(app, outbox, 'p2@test.com', 'Procurer2');
    const bidder1 = await registerUser(app, outbox, 'b2@test.com', 'Bidder2');

    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'Landing Page Redesign',
        description: 'Modern SaaS landing page with responsive layout.',
        acceptanceCriteria: 'Lighthouse score > 95',
        rewardAmountDollars: 1500,
      }),
    });
    const { project } = (await createRes.json()) as { project: { id: string } };
    await app.request(`/api/projects/${project.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });

    const bidRes = await app.request(`/api/projects/${project.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder1.token}`,
      },
      body: JSON.stringify({
        demoType: 'live_url',
        liveUrl: 'https://landing.vercel.app',
        summary: 'Clean design',
      }),
    });
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    // Null acceptance with $100 tip -> 85% ($85) to bidder1
    const nullRes = await app.request(`/api/projects/${project.id}/null-acceptance`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({ tips: [{ bidId: bid.id, amountDollars: 100 }] }),
    });
    expect(nullRes.status).toBe(200);

    const walletRes = await app.request('/api/wallet', {
      headers: { Authorization: `Bearer ${bidder1.token}` },
    });
    const walletData = (await walletRes.json()) as { virtualBalanceCents: number };
    expect(walletData.virtualBalanceCents).toBe(8500);
  });

  it('handles [DIS1] dispute escalation to hi@shugic.com, expert isolation, and procurer_win refund [p30]', async () => {
    const procurer = await registerUser(app, outbox, 'p3@test.com', 'Procurer3');
    const bidder = await registerUser(app, outbox, 'b3@test.com', 'Bidder3');
    const outsider = await registerUser(app, outbox, 'outsider@test.com', 'Outsider');

    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'API Integration Service',
        description: 'Connect webhook pipeline cleanly.',
        acceptanceCriteria: 'Passes end-to-end suite.',
        rewardAmountDollars: 2000,
      }),
    });
    const { project } = (await createRes.json()) as { project: { id: string } };
    await app.request(`/api/projects/${project.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });

    const bidRes = await app.request(`/api/projects/${project.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({
        demoType: 'live_url',
        liveUrl: 'https://api-demo.render.com',
        summary: 'Working demo',
      }),
    });
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    await app.request(`/api/projects/${project.id}/accept-bid/${bid.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });

    await app.request(`/api/projects/${project.id}/deliverable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({
        deliveryMethod: 'zip_upload',
        packageKey: 'uploads/broken.zip',
        packageFilename: 'broken.zip',
      }),
    });

    // Procurer opens dispute
    const disputeRes = await app.request(`/api/projects/${project.id}/dispute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({ reason: 'Delivered repo crashes on startup unlike live demo.' }),
    });
    expect(disputeRes.status).toBe(201);
    const { disputeId } = (await disputeRes.json()) as { disputeId: string };

    // Outsider cannot see dispute page
    const outsiderRes = await app.request(`/api/disputes/${disputeId}`, {
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    expect(outsiderRes.status).toBe(403);

    // Private message between Procurer and Bidder
    await app.request(`/api/disputes/${disputeId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({ body: 'Private debug message' }),
    });

    // Escalate to Tech Expert (hi@shugic.com)
    const sentBeforeEscalate = outbox.sent.length;
    const escRes = await app.request(`/api/disputes/${disputeId}/escalate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });
    expect(escRes.status).toBe(200);
    const escData = (await escRes.json()) as { expertReviewPath: string };
    expect(outbox.sent.length).toBe(sentBeforeEscalate + 1);
    const escEmail = outbox.sent[outbox.sent.length - 1];
    expect(escEmail?.to).toBe('hi@shugic.com');
    expect(escEmail?.text).toContain(project.id);

    const expertToken = escData.expertReviewPath.split('/').pop()!;
    const expertViewRes = await app.request(`/api/expert/disputes/${expertToken}`);
    const expertViewText = await expertViewRes.text();
    // Expert must NOT have access to private Dispute chat messages
    expect(expertViewText).not.toContain('Private debug message');

    // Expert rules procurer_win -> Refund + Bidder disputesCount +1
    const verdictRes = await app.request(`/api/expert/disputes/${expertToken}/verdict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verdict: 'procurer_win',
        comment: 'Confirmed missing core module in delivered git repo.',
      }),
    });
    expect(verdictRes.status).toBe(200);

    const bidderMe = await app.request('/api/auth/me', {
      headers: { Authorization: `Bearer ${bidder.token}` },
    });
    const bidderMeData = (await bidderMe.json()) as { user: { disputesCount: number } };
    expect(bidderMeData.user.disputesCount).toBe(1);
  });

  it('auto-confirms delivered projects after 48 hours [d2]', async () => {
    const procurer = await registerUser(app, outbox, 'p4@test.com', 'Procurer4');
    const bidder = await registerUser(app, outbox, 'b4@test.com', 'Bidder4');

    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'Data Pipeline',
        description: 'ETL pipeline with Parquet output.',
        acceptanceCriteria: 'Schema matches spec.',
        rewardAmountDollars: 12000,
      }),
    });
    const { project } = (await createRes.json()) as { project: { id: string } };
    await app.request(`/api/projects/${project.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });

    const bidRes = await app.request(`/api/projects/${project.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({
        demoType: 'live_url',
        liveUrl: 'https://etl-demo.vercel.app',
        summary: 'Ready',
      }),
    });
    const { bid } = (await bidRes.json()) as { bid: { id: string } };
    await app.request(`/api/projects/${project.id}/accept-bid/${bid.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });
    await app.request(`/api/projects/${project.id}/deliverable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({
        deliveryMethod: 'zip_upload',
        packageKey: 'uploads/etl.zip',
        packageFilename: 'etl.zip',
      }),
    });

    // Simulate 49 hours later
    const futureIso = new Date(Date.now() + 49 * 3600 * 1000).toISOString();
    const confirmed = await processDueAutoConfirmations(db, futureIso);
    expect(confirmed).toBe(1);

    const walletRes = await app.request('/api/wallet', {
      headers: { Authorization: `Bearer ${bidder.token}` },
    });
    const walletData = (await walletRes.json()) as { virtualBalanceCents: number };
    expect(walletData.virtualBalanceCents).toBe(1020000); // 85% of $12,000 = $10,200
  });

  it('enforces members_only vs public visibility and serves SEO sitemap & metadata for public projects', async () => {
    const procurer = await registerUser(app, outbox, 'p5@test.com', 'Procurer5');

    // Members-only project (default)
    const privRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'Private Members CFB',
        description: 'Only registered members should see this.',
        acceptanceCriteria: 'Complete test suite.',
        rewardAmountDollars: 15000,
      }),
    });
    const privProj = ((await privRes.json()) as { project: { id: string } }).project;
    await app.request(`/api/projects/${privProj.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });

    // Public SEO project
    const pubRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'Public Diamond CFB',
        description: 'Visible to everyone on the internet for maximum reach.',
        acceptanceCriteria: 'Production ready deployment.',
        rewardAmountDollars: 120000,
        visibility: 'public',
      }),
    });
    const pubProj = ((await pubRes.json()) as { project: { id: string } }).project;
    await app.request(`/api/projects/${pubProj.id}/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({ visibility: 'public' }),
    });

    // Anonymous user only sees public project in /api/projects
    const anonListRes = await app.request('/api/projects');
    const anonList = (await anonListRes.json()) as {
      projects: { id: string; projectClass: string; classEmoji: string }[];
    };
    expect(anonList.projects).toHaveLength(1);
    expect(anonList.projects[0]?.id).toBe(pubProj.id);
    expect(anonList.projects[0]?.projectClass).toBe('class4');
    expect(anonList.projects[0]?.classEmoji).toBe('💎');

    // Anonymous user cannot access members-only detail
    const anonPrivRes = await app.request(`/api/projects/${privProj.id}`);
    expect(anonPrivRes.status).toBe(401);

    // Sitemap & SEO endpoint include public project and exclude members_only
    const sitemapRes = await app.request('/sitemap.xml');
    expect(sitemapRes.status).toBe(200);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).toContain(pubProj.id);
    expect(sitemapText).not.toContain(privProj.id);

    const seoRes = await app.request(`/seo/projects/${pubProj.id}`);
    expect(seoRes.status).toBe(200);
    const seoHtml = await seoRes.text();
    expect(seoHtml).toContain('application/ld+json');
    expect(seoHtml).toContain('Public Diamond CFB');

    // Edge crawler routing on /projects/:id
    const botPublicRes = await app.request(`/projects/${pubProj.id}`, {
      headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
    });
    expect(botPublicRes.status).toBe(200);
    expect(await botPublicRes.text()).toContain('Public Diamond CFB');

    const botPrivRes = await app.request(`/projects/${privProj.id}`, {
      headers: { 'User-Agent': 'Googlebot/2.1' },
    });
    expect(botPrivRes.status).toBe(404);
    expect(await botPrivRes.text()).toContain('noindex');
  });

  it('enforces 1 active bid per bidder, edit/withdraw, zip magic bytes, and password reset', async () => {
    const procurer = await registerUser(app, outbox, 'p6@test.com', 'Procurer6');
    const bidder = await registerUser(app, outbox, 'b6@test.com', 'Bidder6');

    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${procurer.token}`,
      },
      body: JSON.stringify({
        title: 'Guardrail Test CFB',
        description: 'Testing 1-bid limit and zip magic bytes.',
        acceptanceCriteria: 'Clean test pass.',
        rewardAmountDollars: 3000,
      }),
    });
    const { project } = (await createRes.json()) as { project: { id: string } };
    await app.request(`/api/projects/${project.id}/publish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${procurer.token}` },
    });

    // First bid succeeds
    const b1 = await app.request(`/api/projects/${project.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({
        demoType: 'live_url',
        liveUrl: 'https://v1.vercel.app',
        summary: 'Initial bid',
      }),
    });
    expect(b1.status).toBe(201);
    const { bid } = (await b1.json()) as { bid: { id: string } };

    // Second bid by same bidder is rejected (409)
    const b2 = await app.request(`/api/projects/${project.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({
        demoType: 'live_url',
        liveUrl: 'https://v2.vercel.app',
        summary: 'Duplicate bid',
      }),
    });
    expect(b2.status).toBe(409);

    // Edit bid succeeds
    const editRes = await app.request(`/api/projects/${project.id}/bids/${bid.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bidder.token}`,
      },
      body: JSON.stringify({ summary: 'Updated bid summary' }),
    });
    expect(editRes.status).toBe(200);

    // Withdraw bid succeeds
    const delRes = await app.request(`/api/projects/${project.id}/bids/${bid.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bidder.token}` },
    });
    expect(delRes.status).toBe(200);

    // Invalid .zip magic bytes rejected on upload
    const badForm = new FormData();
    badForm.append('purpose', 'deliverable_zip');
    badForm.append('file', new File(['not a zip'], 'fake.zip', { type: 'application/zip' }));
    const badUpload = await app.request('/api/storage/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${bidder.token}` },
      body: badForm,
    });
    expect(badUpload.status).toBe(400);

    // Valid empty .zip (22-byte EOCD PK\x05\x06) accepted
    const emptyZip = new Uint8Array(22);
    emptyZip.set([0x50, 0x4b, 0x05, 0x06], 0);
    const goodForm = new FormData();
    goodForm.append('purpose', 'deliverable_zip');
    goodForm.append(
      'file',
      new File([emptyZip], 'real.zip', {
        type: 'application/zip',
      }),
    );
    const goodUpload = await app.request('/api/storage/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${bidder.token}` },
      body: goodForm,
    });
    expect(goodUpload.status).toBe(201);

    // Forgot password + reset password flow
    await app.request('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'b6@test.com' }),
    });
    const resetEmail = outbox.sent[outbox.sent.length - 1];
    const resetMatch = resetEmail?.text.match(/token=([a-f0-9]+)/);
    expect(resetMatch?.[1]).toBeTruthy();

    const resetRes = await app.request('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetMatch![1], newPassword: 'NewPassword456!' }),
    });
    expect(resetRes.status).toBe(200);
  });
});
