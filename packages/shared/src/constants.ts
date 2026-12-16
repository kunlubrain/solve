export const APP_CONFIG = {
  APP_NAME: 'SolveMarket',
  DEFAULT_CURRENCY: 'USD',
  BIDDER_REWARD_BPS: 8500, // 85% to bidder [p10]
  PLATFORM_FEE_BPS: 1500, // 15% platform fee
  BASIS_POINTS_DIVISOR: 10000,
  AUTO_CONFIRM_HOURS: 48, // [d2] 48h auto-confirm
  DEFAULT_DEADLINE_MONTHS: 3, // Default CFB submission deadline if not specified
  SETTLEMENT_CLEARANCE_DAYS: 5, // 5-day escrow/clearance buffer before cashout
  PASSWORD_RESET_TTL_MINUTES: 60,
  BIDDER_ALIAS_PREFIX: 'Bidder-',
  PROCURER_DISPLAY_LABEL: 'Procurer',
  EXPERT_DISPLAY_LABEL: 'Tech Expert',
  SESSION_TTL_HOURS: 168, // 7 days
  MAX_ATTACHMENT_BYTES: 25 * 1024 * 1024, // 25MB
  MAX_DELIVERABLE_ZIP_BYTES: 100 * 1024 * 1024, // 100MB
  MAX_ZIP_UNCOMPRESSED_BYTES: 500 * 1024 * 1024, // 500MB anti-zip-bomb limit
  MAX_ZIP_ENTRIES: 10_000,
  MAX_ZIP_COMPRESSION_RATIO: 100,
  MIN_PROJECT_REWARD_DOLLARS: 1000, // Strictly > 1000 USD
} as const;

export const BLOCKED_ZIP_EXTENSIONS = [
  '.exe',
  '.bat',
  '.cmd',
  '.scr',
  '.msi',
  '.dll',
  '.vbs',
  '.ps1',
  '.com',
] as const;

export const IDENTITY_LEAK_RULES: { label: string; pattern: RegExp }[] = [
  {
    label: 'email address',
    pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/,
  },
  {
    label: 'phone number',
    pattern: /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/,
  },
  {
    label: 'external social or chat link',
    pattern: /(?:t\.me\/|wa\.me\/|discord\.gg\/|linkedin\.com\/in\/|github\.com\/[a-zA-Z0-9_-]+)/i,
  },
];

export const SKILL_CATEGORIES = [
  'AI / ML',
  'Full-Stack Web',
  'Data Engineering',
  'Data Labeling',
  'Systems / Rust / C++',
  'DevOps / Cloud',
  'Mobile',
  'UI / UX Design',
  'Security / Audits',
] as const;

export const DEFAULT_PROJECT_CATEGORY = 'Full-Stack Web';

export const PROJECT_VISIBILITIES = {
  MEMBERS_ONLY: 'members_only',
  PUBLIC: 'public',
} as const;

export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[keyof typeof PROJECT_VISIBILITIES];

export const PROJECT_CLASSES = {
  CLASS_1: 'class1',
  CLASS_2: 'class2',
  CLASS_3: 'class3',
  CLASS_4: 'class4',
} as const;

export type ProjectClass = (typeof PROJECT_CLASSES)[keyof typeof PROJECT_CLASSES];

export const PROJECT_CLASS_EMOJI: Record<ProjectClass, string> = {
  [PROJECT_CLASSES.CLASS_1]: '🍪',
  [PROJECT_CLASSES.CLASS_2]: '🥈',
  [PROJECT_CLASSES.CLASS_3]: '🥇',
  [PROJECT_CLASSES.CLASS_4]: '💎',
};

export const PROJECT_CLASS_THRESHOLDS = [
  { projectClass: PROJECT_CLASSES.CLASS_1, minDollars: 1000, maxDollars: 10000, label: 'Class 1 ($1k–$10k)' },
  { projectClass: PROJECT_CLASSES.CLASS_2, minDollars: 10000, maxDollars: 50000, label: 'Class 2 ($10k–$50k)' },
  { projectClass: PROJECT_CLASSES.CLASS_3, minDollars: 50000, maxDollars: 100000, label: 'Class 3 ($50k–$100k)' },
  { projectClass: PROJECT_CLASSES.CLASS_4, minDollars: 100000, maxDollars: Infinity, label: 'Class 4 (>$100k)' },
] as const;

export const USER_ROLES = {
  PROCURER: 'procurer',
  BIDDER: 'bidder',
  BOTH: 'both',
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

export const PROJECT_STATUSES = {
  DRAFT: 'draft',
  OPEN: 'open',
  PENDING_DELIVERY: 'pending_delivery',
  DELIVERED: 'delivered',
  ACCEPTED: 'accepted',
  DISPUTE: 'dispute',
  TERMINATED: 'terminated',
  CLOSED_NO_WINNER: 'closed_no_winner',
  REFUNDED: 'refunded',
} as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[keyof typeof PROJECT_STATUSES];

export const BID_DEMO_TYPES = {
  LIVE_URL: 'live_url',
  SCREENSHOTS: 'screenshots',
  BOTH: 'both',
} as const;

export type BidDemoType = (typeof BID_DEMO_TYPES)[keyof typeof BID_DEMO_TYPES];

export const BID_STATUSES = {
  SUBMITTED: 'submitted',
  WON: 'won',
  TIPPED: 'tipped',
  NOT_SELECTED: 'not_selected',
} as const;

export type BidStatus = (typeof BID_STATUSES)[keyof typeof BID_STATUSES];

export const DELIVERY_METHODS = {
  ZIP_UPLOAD: 'zip_upload',
} as const;

export type DeliveryMethod = (typeof DELIVERY_METHODS)[keyof typeof DELIVERY_METHODS];

export const DISPUTE_STATUSES = {
  OPEN: 'open',
  ESCALATED_TO_EXPERT: 'escalated_to_expert',
  RESOLVED_PROCURER_WIN: 'resolved_procurer_win',
  RESOLVED_BIDDER_WIN: 'resolved_bidder_win',
} as const;

export type DisputeStatus = (typeof DISPUTE_STATUSES)[keyof typeof DISPUTE_STATUSES];

export const EXPERT_VERDICTS = {
  PROCURER_WIN: 'procurer_win',
  BIDDER_WIN: 'bidder_win',
} as const;

export type ExpertVerdict = (typeof EXPERT_VERDICTS)[keyof typeof EXPERT_VERDICTS];

export const WALLET_TX_TYPES = {
  REWARD_CREDIT: 'reward_credit',
  TIP_CREDIT: 'tip_credit',
  CASHOUT_DEBIT: 'cashout_debit',
} as const;

export type WalletTxType = (typeof WALLET_TX_TYPES)[keyof typeof WALLET_TX_TYPES];

export const PAYMENT_INTENT_TYPES = {
  ACCEPTANCE_ESCROW: 'acceptance_escrow',
  NULL_ACCEPTANCE_TIPS: 'null_acceptance_tips',
} as const;

export type PaymentIntentType = (typeof PAYMENT_INTENT_TYPES)[keyof typeof PAYMENT_INTENT_TYPES];

export const PAYMENT_INTENT_STATUSES = {
  SUCCEEDED: 'succeeded',
  REFUNDED: 'refunded',
} as const;

export type PaymentIntentStatus = (typeof PAYMENT_INTENT_STATUSES)[keyof typeof PAYMENT_INTENT_STATUSES];

export const NOTIFICATION_TYPES = {
  BID_WON: 'bid_won',
  DELIVERABLE_SUBMITTED: 'deliverable_submitted',
  REWARD_CREDITED: 'reward_credited',
  TIP_CREDITED: 'tip_credited',
  DISPUTE_OPENED: 'dispute_opened',
  DISPUTE_ESCALATED: 'dispute_escalated',
  DISPUTE_RESOLVED: 'dispute_resolved',
  PROJECT_AUTO_CONFIRMED: 'project_auto_confirmed',
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

export const ERROR_CODES = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_STATE_TRANSITION: 'INVALID_STATE_TRANSITION',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  CONFLICT: 'CONFLICT',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  DEADLINE_PASSED: 'DEADLINE_PASSED',
  RATE_LIMITED: 'RATE_LIMITED',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
