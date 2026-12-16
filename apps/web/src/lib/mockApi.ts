import {
  APP_CONFIG,
  BID_DEMO_TYPES,
  BID_STATUSES,
  calculateRewardSplit,
  computeAutoConfirmIso,
  computeBidderAlias,
  computeClearanceIso,
  computeDefaultDeadlineIso,
  DELIVERY_METHODS,
  DISPUTE_STATUSES,
  EXPERT_VERDICTS,
  formatCurrencyCents,
  getProjectClassInfo,
  NOTIFICATION_TYPES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  validateCashoutAmount,
  WALLET_TX_TYPES,
} from '@solve/shared';

const STORE_KEY = 'solve_mock_store_v1';

interface MockUser {
  id: string;
  email: string;
  password: string;
  emailVerified: boolean;
  displayName: string;
  role: string;
  bio: string | null;
  skills?: string[];
  virtualBalanceCents: number;
  disputesCount: number;
  createdAt: string;
}

interface MockAttachment {
  key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}

interface MockProject {
  id: string;
  procurerId: string;
  title: string;
  description: string;
  acceptanceCriteria: string;
  rewardAmountCents: number;
  currency: string;
  status: string;
  visibility: string;
  category?: string;
  submissionDeadline: string | null;
  evalDescription: string | null;
  hasEvalScript: boolean;
  targetGitRepo: string | null;
  attachments: MockAttachment[];
  winningBidId: string | null;
  publishedAt: string | null;
  acceptedAt: string | null;
  autoConfirmAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MockBid {
  id: string;
  projectId: string;
  bidderId: string;
  demoType: string;
  liveUrl: string | null;
  screenshots: MockAttachment[];
  summary: string;
  status: string;
  tipAmountCents: number;
  createdAt: string;
}

interface MockComment {
  id: string;
  projectId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

interface MockDeliverable {
  id: string;
  projectId: string;
  bidId: string;
  bidderId: string;
  deliveryMethod: string;
  packageKey: string | null;
  packageFilename: string | null;
  gitRepoUrl: string | null;
  gitCommitRef: string | null;
  notes: string | null;
  submittedAt: string;
  confirmedAt: string | null;
}

interface MockDispute {
  id: string;
  projectId: string;
  procurerId: string;
  bidderId: string;
  status: string;
  reason: string;
  expertToken: string | null;
  escalatedAt: string | null;
  expertVerdict: string | null;
  expertComment: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

interface MockDisputeMessage {
  id: string;
  disputeId: string;
  senderId: string | null;
  senderRole: 'procurer' | 'bidder' | 'expert';
  body: string;
  createdAt: string;
}

interface MockWalletTx {
  id: string;
  userId: string;
  projectId: string | null;
  type: string;
  amountCents: number;
  description: string;
  providerRef: string | null;
  availableAt: string | null;
  createdAt: string;
}

interface MockNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

interface MockStore {
  users: MockUser[];
  sessions: Record<string, string>; // token -> userId
  projects: MockProject[];
  bids: MockBid[];
  comments: MockComment[];
  deliverables: MockDeliverable[];
  disputes: MockDispute[];
  disputeMessages: MockDisputeMessage[];
  walletTransactions: MockWalletTx[];
  notifications: MockNotification[];
  files: Record<string, { filename: string; dataUrl: string }>;
}

export const DEMO_ACCOUNTS = [
  {
    label: 'Procurer (Alice)',
    email: 'procurer@solve.test',
    password: 'Password123!',
    role: 'procurer',
  },
  {
    label: 'Bidder 1 (Bob)',
    email: 'bidder1@solve.test',
    password: 'Password123!',
    role: 'bidder',
  },
  {
    label: 'Bidder 2 (Carlos)',
    email: 'bidder2@solve.test',
    password: 'Password123!',
    role: 'bidder',
  },
] as const;

function createSeedStore(): MockStore {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const procurerId = 'user-procurer-1';
  const bidder1Id = 'user-bidder-1';
  const bidder2Id = 'user-bidder-2';

  const p1Id = 'proj-open-class1';
  const p2Id = 'proj-open-class2';
  const p3Id = 'proj-open-class3';
  const p4Id = 'proj-pending-delivery-class4';
  const p5Id = 'proj-delivered-review';

  return {
    users: [
      {
        id: procurerId,
        email: 'procurer@solve.test',
        password: 'Password123!',
        emailVerified: true,
        displayName: 'Alice Chen (Procurer)',
        role: 'both',
        bio: 'VP of Engineering posting AI & full-stack Calls for Bid.',
        virtualBalanceCents: 0,
        disputesCount: 0,
        createdAt: iso(-30 * 86400_000),
      },
      {
        id: bidder1Id,
        email: 'bidder1@solve.test',
        password: 'Password123!',
        emailVerified: true,
        displayName: 'Bob Zhang',
        role: 'both',
        bio: 'Full-stack & ML systems engineer.',
        virtualBalanceCents: 205000, // $1,200 cleared + $850 pending 5-day clearance
        disputesCount: 0,
        createdAt: iso(-25 * 86400_000),
      },
      {
        id: bidder2Id,
        email: 'bidder2@solve.test',
        password: 'Password123!',
        emailVerified: true,
        displayName: 'Carlos Rivera',
        role: 'bidder',
        bio: 'Cloudflare Workers & React specialist.',
        virtualBalanceCents: 0,
        disputesCount: 0,
        createdAt: iso(-20 * 86400_000),
      },
    ],
    sessions: {},
    projects: [
      {
        id: p1Id,
        procurerId,
        title: 'Real-Time IoT Telemetry Anomaly Dashboard',
        description:
          'Build a responsive telemetry anomaly dashboard that ingests MQTT/JSON streams, highlights spikes with z-score thresholds, and exports CSV reports.',
        acceptanceCriteria:
          '1. Live demo URL handles 1,000 events/sec smoothly.\n2. CSV export matches schema.\n3. Clean mobile & desktop UI.',
        rewardAmountCents: 250000, // $2,500 -> class1 🍪
        currency: 'USD',
        status: PROJECT_STATUSES.OPEN,
        visibility: PROJECT_VISIBILITIES.PUBLIC,
        submissionDeadline: iso(7 * 86400_000),
        evalDescription: null,
        hasEvalScript: false,
        targetGitRepo: null,
        attachments: [],
        winningBidId: null,
        publishedAt: iso(-3 * 86400_000),
        acceptedAt: null,
        autoConfirmAt: null,
        createdAt: iso(-3 * 86400_000),
        updatedAt: iso(-3 * 86400_000),
      },
      {
        id: p2Id,
        procurerId,
        title: 'ML Invoice OCR & Line-Item Extraction Pipeline',
        description:
          'Extract vendor, invoice date, tax, and line items from multi-page PDFs with >= 95% field accuracy using the attached evaluation harness.',
        acceptanceCriteria: 'Runs via Docker and achieves F1 >= 0.95 on the hidden test set.',
        rewardAmountCents: 1800000, // $18,000 -> class2 🥈
        currency: 'USD',
        status: PROJECT_STATUSES.OPEN,
        visibility: PROJECT_VISIBILITIES.MEMBERS_ONLY,
        submissionDeadline: iso(14 * 86400_000),
        evalDescription: 'Includes eval.py scoring script for precision/recall.',
        hasEvalScript: true,
        targetGitRepo: null,
        attachments: [],
        winningBidId: null,
        publishedAt: iso(-2 * 86400_000),
        acceptedAt: null,
        autoConfirmAt: null,
        createdAt: iso(-2 * 86400_000),
        updatedAt: iso(-2 * 86400_000),
      },
      {
        id: p3Id,
        procurerId,
        title: 'Distributed SQL Query Optimizer Engine in Rust',
        description:
          'Implement cost-based join reordering and predicate pushdown for our analytical query planner.',
        acceptanceCriteria: 'Passes TPC-H Q1–Q22 benchmark suite within 2x reference latency.',
        rewardAmountCents: 6500000, // $65,000 -> class3 🥇
        currency: 'USD',
        status: PROJECT_STATUSES.OPEN,
        visibility: PROJECT_VISIBILITIES.PUBLIC,
        submissionDeadline: null,
        evalDescription: null,
        hasEvalScript: false,
        targetGitRepo: null,
        attachments: [],
        winningBidId: null,
        publishedAt: iso(-1 * 86400_000),
        acceptedAt: null,
        autoConfirmAt: null,
        createdAt: iso(-1 * 86400_000),
        updatedAt: iso(-1 * 86400_000),
      },
      {
        id: p4Id,
        procurerId,
        title: 'Enterprise Multi-Region Data Mesh Control Plane',
        description:
          'End-to-end data governance, lineage graph, and RBAC policy engine deployed across 3 regions.',
        acceptanceCriteria: 'Zero-downtime failover + full Terraform & source .zip delivery.',
        rewardAmountCents: 12000000, // $120,000 -> class4 💎
        currency: 'USD',
        status: PROJECT_STATUSES.PENDING_DELIVERY,
        visibility: PROJECT_VISIBILITIES.PUBLIC,
        submissionDeadline: null,
        evalDescription: null,
        hasEvalScript: false,
        targetGitRepo: null,
        attachments: [],
        winningBidId: 'bid-won-p4',
        publishedAt: iso(-10 * 86400_000),
        acceptedAt: null,
        autoConfirmAt: null,
        createdAt: iso(-10 * 86400_000),
        updatedAt: iso(-1 * 86400_000),
      },
      {
        id: p5Id,
        procurerId,
        title: 'Customer Support RAG Copilot Widget',
        description: 'Embeddable React chat widget with citation links and Zendesk handoff.',
        acceptanceCriteria: 'Matches live demo behavior on uploaded .zip bundle.',
        rewardAmountCents: 400000, // $4,000 -> class1 🍪
        currency: 'USD',
        status: PROJECT_STATUSES.DELIVERED,
        visibility: PROJECT_VISIBILITIES.MEMBERS_ONLY,
        submissionDeadline: null,
        evalDescription: null,
        hasEvalScript: false,
        targetGitRepo: null,
        attachments: [],
        winningBidId: 'bid-won-p5',
        publishedAt: iso(-8 * 86400_000),
        acceptedAt: null,
        autoConfirmAt: iso(40 * 3600_000),
        createdAt: iso(-8 * 86400_000),
        updatedAt: iso(-8 * 3600_000),
      },
    ],
    bids: [
      {
        id: 'bid-p1-1',
        projectId: p1Id,
        bidderId: bidder1Id,
        demoType: BID_DEMO_TYPES.LIVE_URL,
        liveUrl: 'https://telemetry-demo.vercel.app',
        screenshots: [],
        summary: 'Implemented WebSocket stream ingestion, z-score anomaly highlighting, and CSV export.',
        status: BID_STATUSES.SUBMITTED,
        tipAmountCents: 0,
        createdAt: iso(-2 * 86400_000),
      },
      {
        id: 'bid-p1-2',
        projectId: p1Id,
        bidderId: bidder2Id,
        demoType: BID_DEMO_TYPES.LIVE_URL,
        liveUrl: 'https://iot-spike-watch.onrender.com',
        screenshots: [],
        summary: 'Built with Canvas-accelerated charts handling 2,000 events/sec.',
        status: BID_STATUSES.SUBMITTED,
        tipAmountCents: 0,
        createdAt: iso(-1 * 86400_000),
      },
      {
        id: 'bid-won-p4',
        projectId: p4Id,
        bidderId: bidder1Id,
        demoType: BID_DEMO_TYPES.LIVE_URL,
        liveUrl: 'https://datamesh-preview.vercel.app',
        screenshots: [],
        summary: 'Full multi-region control plane live preview.',
        status: BID_STATUSES.WON,
        tipAmountCents: 0,
        createdAt: iso(-6 * 86400_000),
      },
      {
        id: 'bid-won-p5',
        projectId: p5Id,
        bidderId: bidder2Id,
        demoType: BID_DEMO_TYPES.LIVE_URL,
        liveUrl: 'https://rag-copilot.vercel.app',
        screenshots: [],
        summary: 'Embeddable widget with citation drawer.',
        status: BID_STATUSES.WON,
        tipAmountCents: 0,
        createdAt: iso(-5 * 86400_000),
      },
    ],
    comments: [
      {
        id: 'cmt-1',
        projectId: p1Id,
        authorId: bidder1Id,
        body: 'Should the CSV export include raw timestamps in UTC ISO-8601?',
        createdAt: iso(-2 * 86400_000),
      },
      {
        id: 'cmt-2',
        projectId: p1Id,
        authorId: procurerId,
        body: 'Yes, UTC ISO-8601 timestamps are preferred.',
        createdAt: iso(-1.8 * 86400_000),
      },
    ],
    deliverables: [
      {
        id: 'deliv-p5',
        projectId: p5Id,
        bidId: 'bid-won-p5',
        bidderId: bidder2Id,
        deliveryMethod: DELIVERY_METHODS.ZIP_UPLOAD,
        packageKey: 'mock/rag-copilot.zip',
        packageFilename: 'rag-copilot.zip',
        gitRepoUrl: null,
        gitCommitRef: null,
        notes: 'Run npm install && npm run dev inside the extracted folder.',
        submittedAt: iso(-8 * 3600_000),
        confirmedAt: null,
      },
    ],
    disputes: [],
    disputeMessages: [],
    walletTransactions: [
      {
        id: 'tx-seed-cleared',
        userId: bidder1Id,
        projectId: null,
        type: WALLET_TX_TYPES.REWARD_CREDIT,
        amountCents: 120000, // $1,200 cleared
        description: '85% reward for completed project (Cleared)',
        providerRef: null,
        availableAt: iso(-2 * 86400_000),
        createdAt: iso(-7 * 86400_000),
      },
      {
        id: 'tx-seed-pending',
        userId: bidder1Id,
        projectId: null,
        type: WALLET_TX_TYPES.REWARD_CREDIT,
        amountCents: 85000, // $850 pending 5-day clearance
        description: '85% reward for recent project (5-day clearance)',
        providerRef: null,
        availableAt: iso(4 * 86400_000),
        createdAt: iso(-1 * 86400_000),
      },
    ],
    notifications: [
      {
        id: 'notif-1',
        userId: bidder1Id,
        type: NOTIFICATION_TYPES.BID_WON,
        title: 'Your Bid Was Selected!',
        body: 'You won "Enterprise Multi-Region Data Mesh Control Plane". Upload your .zip package.',
        linkPath: `/projects/${p4Id}`,
        isRead: false,
        createdAt: iso(-1 * 86400_000),
      },
      {
        id: 'notif-2',
        userId: procurerId,
        type: NOTIFICATION_TYPES.DELIVERABLE_SUBMITTED,
        title: 'Final Deliverable Received',
        body: 'Review "Customer Support RAG Copilot Widget" within 48 hours.',
        linkPath: `/projects/${p5Id}`,
        isRead: false,
        createdAt: iso(-8 * 3600_000),
      },
    ],
    files: {},
  };
}

function loadStore(): MockStore {
  const raw = localStorage.getItem(STORE_KEY);
  if (!raw) {
    const seed = createSeedStore();
    saveStore(seed);
    return seed;
  }
  return JSON.parse(raw) as MockStore;
}

function saveStore(store: MockStore): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(store));
}

export function resetMockStore(): void {
  const seed = createSeedStore();
  saveStore(seed);
}

function sanitizeUser(u: MockUser) {
  return {
    id: u.id,
    email: u.email,
    emailVerified: u.emailVerified,
    displayName: u.displayName,
    role: u.role,
    bio: u.bio,
    skills: u.skills ?? [],
    virtualBalanceCents: u.virtualBalanceCents,
    disputesCount: u.disputesCount,
    createdAt: u.createdAt,
  };
}

function getCurrentUser(store: MockStore, token: string | null): MockUser | null {
  if (!token) return null;
  const userId = store.sessions[token];
  if (!userId) return null;
  return store.users.find((u) => u.id === userId) ?? null;
}

function computeProcurerStats(store: MockStore, procurerId: string) {
  const projs = store.projects.filter((p) => p.procurerId === procurerId);
  const accepted = projs.filter((p) => p.status === PROJECT_STATUSES.ACCEPTED);
  const lost = store.disputes.filter(
    (d) => d.procurerId === procurerId && d.status === DISPUTE_STATUSES.RESOLVED_BIDDER_WIN,
  );
  return {
    totalProjects: projs.length,
    openProjects: projs.filter((p) => p.status === PROJECT_STATUSES.OPEN).length,
    acceptedProjects: accepted.length,
    totalPrizePaidCents: accepted.reduce((s, p) => s + p.rewardAmountCents, 0),
    disputesLostCount: lost.length,
  };
}

function computeBidderStats(store: MockStore, bidderId: string) {
  const user = store.users.find((u) => u.id === bidderId);
  const myBids = store.bids.filter((b) => b.bidderId === bidderId);
  const distinctProjects = new Set(myBids.map((b) => b.projectId));
  const wonTx = store.walletTransactions.filter(
    (t) =>
      t.userId === bidderId &&
      (t.type === WALLET_TX_TYPES.REWARD_CREDIT || t.type === WALLET_TX_TYPES.TIP_CREDIT),
  );
  return {
    projectsParticipated: distinctProjects.size,
    projectsWon: myBids.filter((b) => b.status === BID_STATUSES.WON).length,
    totalPrizeWonCents: wonTx.reduce((s, t) => s + t.amountCents, 0),
    tippedCount: myBids.filter((b) => b.status === BID_STATUSES.TIPPED).length,
    disputesCount: user?.disputesCount ?? 0,
    virtualBalanceCents: user?.virtualBalanceCents ?? 0,
  };
}

function computeAvailableBalanceCents(store: MockStore, userId: string): number {
  const nowIso = new Date().toISOString();
  let available = 0;
  for (const tx of store.walletTransactions) {
    if (tx.userId !== userId) continue;
    if (tx.amountCents < 0) {
      available += tx.amountCents;
    } else if (!tx.availableAt || tx.availableAt <= nowIso) {
      available += tx.amountCents;
    }
  }
  return Math.max(0, available);
}

export async function mockUploadFile(file: File, purpose?: string) {
  if (purpose === 'deliverable_zip') {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      throw new Error('Deliverable package must be a .zip file');
    }
    const buf = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const validZip =
      buf.length >= 4 &&
      buf[0] === 0x50 &&
      buf[1] === 0x4b &&
      ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06));
    if (!validZip) {
      throw new Error('Invalid .zip archive (bad magic bytes)');
    }
  }

  const store = loadStore();
  const key = `mock/${crypto.randomUUID().slice(0, 8)}-${file.name}`;
  const dataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
  store.files[key] = { filename: file.name, dataUrl };
  saveStore(store);

  return {
    key,
    filename: file.name,
    contentType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
  };
}

export function mockGetStorageUrl(key: string): string {
  const store = loadStore();
  return store.files[key]?.dataUrl || `#mock-file-${key}`;
}

export async function mockApiRequest<T>(
  path: string,
  options: RequestInit = {},
  token: string | null,
): Promise<T> {
  const store = loadStore();
  const method = (options.method ?? 'GET').toUpperCase();
  const body =
    typeof options.body === 'string' && options.body ? JSON.parse(options.body) : {};
  const user = getCurrentUser(store, token);
  const [pathname, queryStr] = path.split('?');
  const searchParams = new URLSearchParams(queryStr ?? '');

  // Auth routes
  if (pathname === '/auth/login' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const found = store.users.find((u) => u.email === email && u.password === body.password);
    if (!found) throw new Error('Invalid email or password');
    const newToken = `mock_tok_${crypto.randomUUID()}`;
    store.sessions[newToken] = found.id;
    saveStore(store);
    return { token: newToken, user: sanitizeUser(found) } as T;
  }

  if (pathname === '/auth/register' && method === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase();
    if (store.users.some((u) => u.email === email)) {
      throw new Error('Email is already registered');
    }
    const newUser: MockUser = {
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      email,
      password: String(body.password ?? ''),
      emailVerified: true, // Auto-verified in standalone mock mode for immediate testing
      displayName: String(body.displayName ?? 'New User'),
      role: String(body.role ?? 'both'),
      bio: body.bio ?? null,
      virtualBalanceCents: 0,
      disputesCount: 0,
      createdAt: new Date().toISOString(),
    };
    store.users.push(newUser);
    const newToken = `mock_tok_${crypto.randomUUID()}`;
    store.sessions[newToken] = newUser.id;
    saveStore(store);
    return { token: newToken, user: sanitizeUser(newUser) } as T;
  }

  if (pathname === '/auth/logout' && method === 'POST') {
    if (token) {
      delete store.sessions[token];
      saveStore(store);
    }
    return { ok: true } as T;
  }

  if (pathname === '/auth/me' && method === 'GET') {
    if (!user) throw new Error('Authentication required');
    return { user: sanitizeUser(user) } as T;
  }

  if (pathname === '/auth/verify-email' && method === 'POST') {
    return { verified: true } as T;
  }

  if (pathname === '/auth/resend-verification' && method === 'POST') {
    if (user) {
      user.emailVerified = true;
      saveStore(store);
    }
    return { sent: true } as T;
  }

  if (pathname === '/auth/forgot-password' && method === 'POST') {
    return { ok: true } as T;
  }

  if (pathname === '/auth/reset-password' && method === 'POST') {
    return { reset: true } as T;
  }

  if (pathname === '/auth/profile' && method === 'PATCH') {
    if (!user) throw new Error('Authentication required');
    if (body.displayName) user.displayName = String(body.displayName).trim();
    if (body.bio !== undefined) user.bio = body.bio;
    if (body.skills !== undefined) user.skills = body.skills;
    saveStore(store);
    return { user: sanitizeUser(user) } as T;
  }

  if (pathname === '/auth/profile/summary' && method === 'GET') {
    if (!user) throw new Error('Authentication required');
    return {
      user: sanitizeUser(user),
      procurerStats: computeProcurerStats(store, user.id),
      bidderStats: computeBidderStats(store, user.id),
    } as T;
  }

  // Notifications
  if (pathname === '/notifications' && method === 'GET') {
    if (!user) throw new Error('Authentication required');
    const items = store.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { notifications: items } as T;
  }

  const notifReadMatch = pathname?.match(/^\/notifications\/([^/]+)\/read$/);
  if (notifReadMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const target = store.notifications.find((n) => n.id === notifReadMatch[1]);
    if (target) target.isRead = true;
    saveStore(store);
    return {
      notifications: store.notifications.filter((n) => n.userId === user.id),
    } as T;
  }

  // Wallet
  if (pathname === '/wallet' && method === 'GET') {
    if (!user) throw new Error('Authentication required');
    const txs = store.walletTransactions
      .filter((t) => t.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const availableBalanceCents = computeAvailableBalanceCents(store, user.id);
    return {
      virtualBalanceCents: user.virtualBalanceCents,
      availableBalanceCents,
      pendingClearanceCents: Math.max(0, user.virtualBalanceCents - availableBalanceCents),
      integerBalanceDollars: Math.floor(availableBalanceCents / 100),
      currency: APP_CONFIG.DEFAULT_CURRENCY,
      transactions: txs,
    } as T;
  }

  if (pathname === '/wallet/cashout' && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const available = computeAvailableBalanceCents(store, user.id);
    const check = validateCashoutAmount(Number(body.amountDollars), available);
    if (!check.valid || !check.amountCents) {
      throw new Error(check.reason ?? 'Invalid cashout amount');
    }
    const payoutRef = `mock_awx_po_${crypto.randomUUID().slice(0, 12)}`;
    user.virtualBalanceCents -= check.amountCents;
    store.walletTransactions.push({
      id: `tx-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      projectId: null,
      type: WALLET_TX_TYPES.CASHOUT_DEBIT,
      amountCents: -check.amountCents,
      description: `Cashout to ${body.destinationLabel}`,
      providerRef: payoutRef,
      availableAt: null,
      createdAt: new Date().toISOString(),
    });
    saveStore(store);
    return {
      payoutRef,
      amountCents: check.amountCents,
      virtualBalanceCents: user.virtualBalanceCents,
    } as T;
  }

  // Projects list
  if (pathname === '/projects' && method === 'GET') {
    const q = (searchParams.get('q') ?? '').trim().toLowerCase();
    const classFilter = searchParams.get('projectClass') ?? 'all';
    const categoryFilter = searchParams.get('category') ?? 'all';
    const items = store.projects
      .filter((p) => p.status === PROJECT_STATUSES.OPEN)
      .filter((p) => (user ? true : p.visibility === PROJECT_VISIBILITIES.PUBLIC))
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
          category: p.category ?? 'Full-Stack Web',
          projectClass: classInfo.projectClass,
          classEmoji: classInfo.emoji,
          classLabel: classInfo.label,
          hasEvalScript: p.hasEvalScript,
          submissionDeadline: p.submissionDeadline,
          publishedAt: p.publishedAt,
          createdAt: p.createdAt,
          bidCount: store.bids.filter((b) => b.projectId === p.id).length,
        };
      })
      .filter((p) => (classFilter === 'all' ? true : p.projectClass === classFilter))
      .filter((p) => (categoryFilter === 'all' ? true : p.category === categoryFilter))
      .filter((p) =>
        !q ? true : p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q),
      );
    return { projects: items } as T;
  }

  if (pathname === '/projects/mine/procurer' && method === 'GET') {
    if (!user) throw new Error('Authentication required');
    const statusFilter = searchParams.get('status') ?? 'all';
    const items = store.projects
      .filter((p) => p.procurerId === user.id)
      .filter((p) => (statusFilter === 'all' ? true : p.status === statusFilter))
      .map((p) => ({
        ...p,
        bidCount: store.bids.filter((b) => b.projectId === p.id).length,
      }));
    return { projects: items } as T;
  }

  if (pathname === '/projects/mine/bidder' && method === 'GET') {
    if (!user) throw new Error('Authentication required');
    const myBids = store.bids.filter((b) => b.bidderId === user.id);
    const items = myBids
      .map((bid) => {
        const project = store.projects.find((p) => p.id === bid.projectId);
        if (!project || project.status === PROJECT_STATUSES.TERMINATED) return null;
        return {
          projectId: project.id,
          title: project.title,
          rewardAmountCents: project.rewardAmountCents,
          currency: project.currency,
          projectStatus: project.status,
          bidId: bid.id,
          bidStatus: bid.status,
          tipAmountCents: bid.tipAmountCents,
          wonAward: project.winningBidId === bid.id,
          isFullyAccepted:
            project.winningBidId === bid.id && project.status === PROJECT_STATUSES.ACCEPTED,
          bidSubmittedAt: bid.createdAt,
        };
      })
      .filter(Boolean);
    return { projects: items } as T;
  }

  if (pathname === '/projects' && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    if (Number(body.rewardAmountDollars) <= APP_CONFIG.MIN_PROJECT_REWARD_DOLLARS) {
      throw new Error(`Project price must be greater than $${APP_CONFIG.MIN_PROJECT_REWARD_DOLLARS} USD`);
    }
    const nowIso = new Date().toISOString();
    const project: MockProject = {
      id: `proj-${crypto.randomUUID().slice(0, 8)}`,
      procurerId: user.id,
      title: String(body.title).trim(),
      description: String(body.description),
      acceptanceCriteria: String(body.acceptanceCriteria),
      rewardAmountCents: Math.round(Number(body.rewardAmountDollars) * 100),
      currency: APP_CONFIG.DEFAULT_CURRENCY,
      status: PROJECT_STATUSES.DRAFT,
      visibility: body.visibility ?? PROJECT_VISIBILITIES.MEMBERS_ONLY,
      category: body.category ?? 'Full-Stack Web',
      submissionDeadline: body.submissionDeadline ?? computeDefaultDeadlineIso(),
      evalDescription: body.evalDescription ?? null,
      hasEvalScript: Boolean(body.hasEvalScript),
      targetGitRepo: body.targetGitRepo ?? null,
      attachments: body.attachments ?? [],
      winningBidId: null,
      publishedAt: null,
      acceptedAt: null,
      autoConfirmAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.projects.unshift(project);
    saveStore(store);
    return { project } as T;
  }

  // Single project routes
  const projMatch = pathname?.match(/^\/projects\/([^/]+)$/);
  if (projMatch) {
    const project = store.projects.find((p) => p.id === projMatch[1]);
    if (!project) throw new Error('Project not found');
    const isProcurer = user?.id === project.procurerId;

    if (method === 'GET') {
      if (
        (project.status === PROJECT_STATUSES.DRAFT || project.status === PROJECT_STATUSES.TERMINATED) &&
        !isProcurer
      ) {
        throw new Error('Project not found');
      }
      if (project.visibility === PROJECT_VISIBILITIES.MEMBERS_ONLY && !user) {
        throw new Error('Sign in required to view members-only project');
      }
      const projBids = store.bids
        .filter((b) => b.projectId === project.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const winningBid = projBids.find((b) => b.id === project.winningBidId);
      const isWinningBidder = Boolean(user && winningBid && winningBid.bidderId === user.id);
      const classInfo = getProjectClassInfo(project.rewardAmountCents);

      return {
        project: {
          ...project,
          projectClass: classInfo.projectClass,
          classEmoji: classInfo.emoji,
          classLabel: classInfo.label,
          isProcurer,
          isWinningBidder,
        },
        procurerStats: computeProcurerStats(store, project.procurerId),
        bids: projBids.map((b) => ({
          id: b.id,
          projectId: b.projectId,
          bidderAlias: computeBidderAlias(project.id, b.bidderId),
          isMine: user?.id === b.bidderId,
          demoType: b.demoType,
          liveUrl: b.liveUrl,
          screenshots: b.screenshots,
          summary: b.summary,
          status: b.status,
          tipAmountCents: b.tipAmountCents,
          createdAt: b.createdAt,
        })),
        comments: store.comments
          .filter((c) => c.projectId === project.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map((c) => ({
            id: c.id,
            projectId: c.projectId,
            authorLabel:
              c.authorId === project.procurerId
                ? APP_CONFIG.PROCURER_DISPLAY_LABEL
                : computeBidderAlias(project.id, c.authorId),
            isProcurer: c.authorId === project.procurerId,
            body: c.body,
            createdAt: c.createdAt,
          })),
        deliverable:
          isProcurer || isWinningBidder
            ? store.deliverables.find((d) => d.projectId === project.id) ?? null
            : null,
        disputeLink:
          isProcurer || isWinningBidder
            ? (() => {
                const d = store.disputes.find((item) => item.projectId === project.id);
                return d ? { id: d.id, status: d.status } : null;
              })()
            : null,
      } as T;
    }

    if (method === 'PATCH') {
      if (!isProcurer) throw new Error('Only the Procurer can edit this project');
      Object.assign(project, {
        title: body.title ?? project.title,
        description: body.description ?? project.description,
        acceptanceCriteria: body.acceptanceCriteria ?? project.acceptanceCriteria,
        rewardAmountCents:
          body.rewardAmountDollars !== undefined
            ? Math.round(Number(body.rewardAmountDollars) * 100)
            : project.rewardAmountCents,
        visibility: body.visibility ?? project.visibility,
        submissionDeadline:
          body.submissionDeadline !== undefined ? body.submissionDeadline : project.submissionDeadline,
        evalDescription: body.evalDescription !== undefined ? body.evalDescription : project.evalDescription,
        hasEvalScript: body.hasEvalScript !== undefined ? body.hasEvalScript : project.hasEvalScript,
        attachments: body.attachments ?? project.attachments,
        updatedAt: new Date().toISOString(),
      });
      saveStore(store);
      return { project } as T;
    }

    if (method === 'DELETE') {
      if (!isProcurer) throw new Error('Only the Procurer can delete');
      store.projects = store.projects.filter((p) => p.id !== project.id);
      saveStore(store);
      return { deleted: true } as T;
    }
  }

  // Publish / Terminate
  const pubMatch = pathname?.match(/^\/projects\/([^/]+)\/publish$/);
  if (pubMatch && method === 'POST') {
    const project = store.projects.find((p) => p.id === pubMatch[1]);
    if (!project || project.procurerId !== user?.id) throw new Error('Forbidden');
    project.status = PROJECT_STATUSES.OPEN;
    project.visibility = body.visibility ?? project.visibility;
    project.submissionDeadline = project.submissionDeadline ?? computeDefaultDeadlineIso();
    project.publishedAt = new Date().toISOString();
    project.updatedAt = project.publishedAt;
    saveStore(store);
    return { project } as T;
  }

  const deadlineMatch = pathname?.match(/^\/projects\/([^/]+)\/deadline$/);
  if (deadlineMatch && method === 'PATCH') {
    const project = store.projects.find((p) => p.id === deadlineMatch[1]);
    if (!project || project.procurerId !== user?.id) throw new Error('Forbidden');
    if (String(body.submissionDeadline) <= new Date().toISOString()) {
      throw new Error('Deadline must be a future date and time');
    }
    project.submissionDeadline = String(body.submissionDeadline);
    project.updatedAt = new Date().toISOString();
    saveStore(store);
    return { submissionDeadline: project.submissionDeadline } as T;
  }

  const termMatch = pathname?.match(/^\/projects\/([^/]+)\/terminate$/);
  if (termMatch && method === 'POST') {
    const project = store.projects.find((p) => p.id === termMatch[1]);
    if (!project || project.procurerId !== user?.id) throw new Error('Forbidden');
    project.status = PROJECT_STATUSES.TERMINATED;
    project.updatedAt = new Date().toISOString();
    saveStore(store);
    return { project } as T;
  }

  // Comments
  const cmtMatch = pathname?.match(/^\/projects\/([^/]+)\/comments$/);
  if (cmtMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const project = store.projects.find((p) => p.id === cmtMatch[1]);
    if (!project) throw new Error('Project not found');
    const cmt: MockComment = {
      id: `cmt-${crypto.randomUUID().slice(0, 8)}`,
      projectId: project.id,
      authorId: user.id,
      body: String(body.body).trim(),
      createdAt: new Date().toISOString(),
    };
    store.comments.push(cmt);
    saveStore(store);
    return { comment: cmt } as T;
  }

  // Bids: Submit, Edit, Withdraw
  const bidListMatch = pathname?.match(/^\/projects\/([^/]+)\/bids$/);
  if (bidListMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const project = store.projects.find((p) => p.id === bidListMatch[1]);
    if (!project || project.status !== PROJECT_STATUSES.OPEN) throw new Error('Project not open');
    if (project.submissionDeadline && project.submissionDeadline < new Date().toISOString()) {
      throw new Error('Submission deadline has passed');
    }
    if (store.bids.some((b) => b.projectId === project.id && b.bidderId === user.id)) {
      throw new Error('You already have an active bid on this project. Edit or withdraw it instead.');
    }
    const bid: MockBid = {
      id: `bid-${crypto.randomUUID().slice(0, 8)}`,
      projectId: project.id,
      bidderId: user.id,
      demoType: body.demoType,
      liveUrl: body.liveUrl ?? null,
      screenshots: body.screenshots ?? [],
      summary: String(body.summary).trim(),
      status: BID_STATUSES.SUBMITTED,
      tipAmountCents: 0,
      createdAt: new Date().toISOString(),
    };
    store.bids.push(bid);
    saveStore(store);
    return { bid } as T;
  }

  const bidItemMatch = pathname?.match(/^\/projects\/([^/]+)\/bids\/([^/]+)$/);
  if (bidItemMatch) {
    if (!user) throw new Error('Authentication required');
    const bid = store.bids.find((b) => b.id === bidItemMatch[2] && b.projectId === bidItemMatch[1]);
    if (!bid || bid.bidderId !== user.id) throw new Error('Bid not found');
    if (method === 'PATCH') {
      if (body.liveUrl !== undefined) bid.liveUrl = body.liveUrl;
      if (body.summary) bid.summary = String(body.summary).trim();
      saveStore(store);
      return { updated: true } as T;
    }
    if (method === 'DELETE') {
      store.bids = store.bids.filter((b) => b.id !== bid.id);
      saveStore(store);
      return { withdrawn: true } as T;
    }
  }

  // Accept Bid
  const acceptMatch = pathname?.match(/^\/projects\/([^/]+)\/accept-bid\/([^/]+)$/);
  if (acceptMatch && method === 'POST') {
    const project = store.projects.find((p) => p.id === acceptMatch[1]);
    if (!project || project.procurerId !== user?.id) throw new Error('Forbidden');
    const winningBid = store.bids.find((b) => b.id === acceptMatch[2] && b.projectId === project.id);
    if (!winningBid) throw new Error('Bid not found');
    for (const b of store.bids.filter((x) => x.projectId === project.id)) {
      b.status = b.id === winningBid.id ? BID_STATUSES.WON : BID_STATUSES.NOT_SELECTED;
    }
    project.status = PROJECT_STATUSES.PENDING_DELIVERY;
    project.winningBidId = winningBid.id;
    project.updatedAt = new Date().toISOString();
    store.notifications.push({
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      userId: winningBid.bidderId,
      type: NOTIFICATION_TYPES.BID_WON,
      title: 'Your Bid Was Selected!',
      body: `You won "${project.title}". Upload your .zip deliverable package.`,
      linkPath: `/projects/${project.id}`,
      isRead: false,
      createdAt: project.updatedAt,
    });
    saveStore(store);
    return { status: project.status, paymentRef: `mock_awx_pi_${crypto.randomUUID().slice(0, 8)}` } as T;
  }

  // Null Acceptance
  const nullMatch = pathname?.match(/^\/projects\/([^/]+)\/null-acceptance$/);
  if (nullMatch && method === 'POST') {
    const project = store.projects.find((p) => p.id === nullMatch[1]);
    if (!project || project.procurerId !== user?.id) throw new Error('Forbidden');
    const nowIso = new Date().toISOString();
    let totalTipCents = 0;
    for (const tip of (body.tips ?? []) as { bidId: string; amountDollars: number }[]) {
      const bid = store.bids.find((b) => b.id === tip.bidId && b.projectId === project.id);
      const grossCents = Math.round(tip.amountDollars * 100);
      if (!bid || grossCents <= 0) continue;
      totalTipCents += grossCents;
      const split = calculateRewardSplit(grossCents);
      bid.status = BID_STATUSES.TIPPED;
      bid.tipAmountCents = grossCents;
      const bidder = store.users.find((u) => u.id === bid.bidderId);
      if (bidder) {
        bidder.virtualBalanceCents += split.bidderRewardCents;
        store.walletTransactions.push({
          id: `tx-${crypto.randomUUID().slice(0, 8)}`,
          userId: bidder.id,
          projectId: project.id,
          type: WALLET_TX_TYPES.TIP_CREDIT,
          amountCents: split.bidderRewardCents,
          description: `85% tip reward from "${project.title}" (5-day clearance)`,
          providerRef: 'mock_awx_tip',
          availableAt: computeClearanceIso(new Date(nowIso)),
          createdAt: nowIso,
        });
      }
    }
    project.status = PROJECT_STATUSES.CLOSED_NO_WINNER;
    project.updatedAt = nowIso;
    saveStore(store);
    return { status: project.status, totalTipCents } as T;
  }

  // Deliverable & Confirm
  const delivMatch = pathname?.match(/^\/projects\/([^/]+)\/deliverable$/);
  if (delivMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const project = store.projects.find((p) => p.id === delivMatch[1]);
    if (!project || !project.winningBidId) throw new Error('Project not awaiting delivery');
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const autoConfirmAt = computeAutoConfirmIso(nowDate);
    const deliverable: MockDeliverable = {
      id: `deliv-${crypto.randomUUID().slice(0, 8)}`,
      projectId: project.id,
      bidId: project.winningBidId,
      bidderId: user.id,
      deliveryMethod: DELIVERY_METHODS.ZIP_UPLOAD,
      packageKey: body.packageKey,
      packageFilename: body.packageFilename,
      gitRepoUrl: null,
      gitCommitRef: null,
      notes: body.notes ?? null,
      submittedAt: nowIso,
      confirmedAt: null,
    };
    store.deliverables.push(deliverable);
    project.status = PROJECT_STATUSES.DELIVERED;
    project.autoConfirmAt = autoConfirmAt;
    project.updatedAt = nowIso;
    saveStore(store);
    return { status: project.status, autoConfirmAt, deliverableId: deliverable.id } as T;
  }

  const confirmMatch = pathname?.match(/^\/projects\/([^/]+)\/confirm-deliverable$/);
  if (confirmMatch && method === 'POST') {
    const project = store.projects.find((p) => p.id === confirmMatch[1]);
    if (!project || project.procurerId !== user?.id) throw new Error('Forbidden');
    const winningBid = store.bids.find((b) => b.id === project.winningBidId);
    if (!winningBid) throw new Error('Winning bid not found');
    const nowIso = new Date().toISOString();
    const split = calculateRewardSplit(project.rewardAmountCents);
    project.status = PROJECT_STATUSES.ACCEPTED;
    project.acceptedAt = nowIso;
    project.updatedAt = nowIso;
    const bidder = store.users.find((u) => u.id === winningBid.bidderId);
    if (bidder) {
      bidder.virtualBalanceCents += split.bidderRewardCents;
      store.walletTransactions.push({
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        userId: bidder.id,
        projectId: project.id,
        type: WALLET_TX_TYPES.REWARD_CREDIT,
        amountCents: split.bidderRewardCents,
        description: `85% reward for "${project.title}" (5-day clearance)`,
        providerRef: null,
        availableAt: computeClearanceIso(new Date(nowIso)),
        createdAt: nowIso,
      });
      store.notifications.push({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: bidder.id,
        type: NOTIFICATION_TYPES.REWARD_CREDITED,
        title: 'Deliverable Accepted & Reward Credited',
        body: `${formatCurrencyCents(split.bidderRewardCents)} added (5-day clearance).`,
        linkPath: `/projects/${project.id}`,
        isRead: false,
        createdAt: nowIso,
      });
    }
    saveStore(store);
    return { status: project.status, rewardCents: split.bidderRewardCents } as T;
  }

  // Disputes
  const openDisputeMatch = pathname?.match(/^\/projects\/([^/]+)\/dispute$/);
  if (openDisputeMatch && method === 'POST') {
    const project = store.projects.find((p) => p.id === openDisputeMatch[1]);
    if (!project || project.procurerId !== user?.id) throw new Error('Forbidden');
    const winningBid = store.bids.find((b) => b.id === project.winningBidId);
    if (!winningBid) throw new Error('Winning bid not found');
    const dispute: MockDispute = {
      id: `disp-${crypto.randomUUID().slice(0, 8)}`,
      projectId: project.id,
      procurerId: project.procurerId,
      bidderId: winningBid.bidderId,
      status: DISPUTE_STATUSES.OPEN,
      reason: String(body.reason).trim(),
      expertToken: null,
      escalatedAt: null,
      expertVerdict: null,
      expertComment: null,
      resolvedAt: null,
      createdAt: new Date().toISOString(),
    };
    store.disputes.push(dispute);
    project.status = PROJECT_STATUSES.DISPUTE;
    saveStore(store);
    return { disputeId: dispute.id } as T;
  }

  const dispGetMatch = pathname?.match(/^\/disputes\/([^/]+)$/);
  if (dispGetMatch && method === 'GET') {
    const dispute = store.disputes.find((d) => d.id === dispGetMatch[1]);
    if (!dispute) throw new Error('Dispute not found');
    if (user?.id !== dispute.procurerId && user?.id !== dispute.bidderId) {
      throw new Error('Only Procurer and Winning Bidder can view this dispute');
    }
    const project = store.projects.find((p) => p.id === dispute.projectId) ?? null;
    const msgs = store.disputeMessages
      .filter((m) => m.disputeId === dispute.id)
      .map((m) => ({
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
      }));
    return {
      dispute,
      project,
      viewerRole: user.id === dispute.procurerId ? 'procurer' : 'bidder',
      messages: msgs,
    } as T;
  }

  const dispMsgMatch = pathname?.match(/^\/disputes\/([^/]+)\/messages$/);
  if (dispMsgMatch && method === 'POST') {
    if (!user) throw new Error('Authentication required');
    const dispute = store.disputes.find((d) => d.id === dispMsgMatch[1]);
    if (!dispute) throw new Error('Dispute not found');
    const senderRole = user.id === dispute.procurerId ? 'procurer' : 'bidder';
    store.disputeMessages.push({
      id: `dmsg-${crypto.randomUUID().slice(0, 8)}`,
      disputeId: dispute.id,
      senderId: user.id,
      senderRole,
      body: String(body.body).trim(),
      createdAt: new Date().toISOString(),
    });
    saveStore(store);
    return { ok: true } as T;
  }

  const dispResolveMatch = pathname?.match(/^\/disputes\/([^/]+)\/resolve-by-procurer$/);
  if (dispResolveMatch && method === 'POST') {
    const dispute = store.disputes.find((d) => d.id === dispResolveMatch[1]);
    if (!dispute || dispute.procurerId !== user?.id) throw new Error('Forbidden');
    dispute.status = DISPUTE_STATUSES.RESOLVED_BIDDER_WIN;
    dispute.resolvedAt = new Date().toISOString();
    const project = store.projects.find((p) => p.id === dispute.projectId);
    if (project) project.status = PROJECT_STATUSES.ACCEPTED;
    saveStore(store);
    return { status: dispute.status } as T;
  }

  const dispEscMatch = pathname?.match(/^\/disputes\/([^/]+)\/escalate$/);
  if (dispEscMatch && method === 'POST') {
    const dispute = store.disputes.find((d) => d.id === dispEscMatch[1]);
    if (!dispute) throw new Error('Dispute not found');
    dispute.status = DISPUTE_STATUSES.ESCALATED_TO_EXPERT;
    dispute.expertToken = `mock_exp_${crypto.randomUUID().slice(0, 12)}`;
    dispute.escalatedAt = new Date().toISOString();
    saveStore(store);
    return {
      status: dispute.status,
      expertNotifiedEmail: 'hi@shugic.com',
      expertReviewPath: `/expert/review/${dispute.expertToken}`,
    } as T;
  }

  const expGetMatch = pathname?.match(/^\/expert\/disputes\/([^/]+)$/);
  if (expGetMatch && method === 'GET') {
    const dispute = store.disputes.find((d) => d.expertToken === expGetMatch[1]);
    if (!dispute) throw new Error('Invalid expert review token');
    const project = store.projects.find((p) => p.id === dispute.projectId) ?? null;
    const bid = store.bids.find((b) => b.id === project?.winningBidId) ?? null;
    const deliverable = store.deliverables.find((d) => d.projectId === dispute.projectId) ?? null;
    return {
      dispute,
      project,
      winningBidDemo: bid,
      deliverable,
    } as T;
  }

  const expVerdictMatch = pathname?.match(/^\/expert\/disputes\/([^/]+)\/verdict$/);
  if (expVerdictMatch && method === 'POST') {
    const dispute = store.disputes.find((d) => d.expertToken === expVerdictMatch[1]);
    if (!dispute) throw new Error('Invalid expert review token');
    const project = store.projects.find((p) => p.id === dispute.projectId);
    const nowIso = new Date().toISOString();
    dispute.expertVerdict = body.verdict;
    dispute.expertComment = body.comment;
    dispute.resolvedAt = nowIso;
    if (body.verdict === EXPERT_VERDICTS.PROCURER_WIN) {
      dispute.status = DISPUTE_STATUSES.RESOLVED_PROCURER_WIN;
      if (project) project.status = PROJECT_STATUSES.REFUNDED;
      const bidder = store.users.find((u) => u.id === dispute.bidderId);
      if (bidder) bidder.disputesCount += 1;
    } else {
      dispute.status = DISPUTE_STATUSES.RESOLVED_BIDDER_WIN;
      if (project) project.status = PROJECT_STATUSES.ACCEPTED;
    }
    store.disputeMessages.push({
      id: `dmsg-${crypto.randomUUID().slice(0, 8)}`,
      disputeId: dispute.id,
      senderId: null,
      senderRole: 'expert',
      body: `[Expert Verdict: ${body.verdict}] ${body.comment}`,
      createdAt: nowIso,
    });
    saveStore(store);
    return { verdict: body.verdict, projectStatus: project?.status } as T;
  }

  throw new Error(`Mock endpoint not implemented: ${method} ${path}`);
}
