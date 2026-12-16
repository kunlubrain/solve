import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  emailVerificationTokenHash: text('email_verification_token_hash'),
  passwordResetTokenHash: text('password_reset_token_hash'),
  passwordResetExpiresAt: text('password_reset_expires_at'),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull(),
  bio: text('bio'),
  skillsJson: text('skills_json').notNull().default('[]'),
  virtualBalanceCents: integer('virtual_balance_cents').notNull().default(0),
  disputesCount: integer('disputes_count').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  procurerId: text('procurer_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  acceptanceCriteria: text('acceptance_criteria').notNull(),
  rewardAmountCents: integer('reward_amount_cents').notNull(),
  currency: text('currency').notNull(),
  status: text('status').notNull(),
  visibility: text('visibility').notNull().default('members_only'),
  category: text('category').notNull().default('Full-Stack Web'),
  submissionDeadline: text('submission_deadline'),
  evalDescription: text('eval_description'),
  hasEvalScript: integer('has_eval_script', { mode: 'boolean' }).notNull().default(false),
  targetGitRepo: text('target_git_repo'),
  attachmentsJson: text('attachments_json').notNull().default('[]'),
  winningBidId: text('winning_bid_id'),
  publishedAt: text('published_at'),
  acceptedAt: text('accepted_at'),
  autoConfirmAt: text('auto_confirm_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const bids = sqliteTable('bids', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  bidderId: text('bidder_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  demoType: text('demo_type').notNull(),
  liveUrl: text('live_url'),
  screenshotsJson: text('screenshots_json').notNull().default('[]'),
  summary: text('summary').notNull(),
  status: text('status').notNull(),
  tipAmountCents: integer('tip_amount_cents').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const projectComments = sqliteTable('project_comments', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  authorId: text('author_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  createdAt: text('created_at').notNull(),
});

export const deliverables = sqliteTable('deliverables', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  bidId: text('bid_id')
    .notNull()
    .references(() => bids.id, { onDelete: 'cascade' }),
  bidderId: text('bidder_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  deliveryMethod: text('delivery_method').notNull(),
  packageKey: text('package_key'),
  packageFilename: text('package_filename'),
  gitRepoUrl: text('git_repo_url'),
  gitCommitRef: text('git_commit_ref'),
  notes: text('notes'),
  submittedAt: text('submitted_at').notNull(),
  confirmedAt: text('confirmed_at'),
});

export const disputes = sqliteTable('disputes', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: 'cascade' }),
  procurerId: text('procurer_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  bidderId: text('bidder_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').notNull(),
  reason: text('reason').notNull(),
  expertAccessTokenHash: text('expert_access_token_hash'),
  escalatedAt: text('escalated_at'),
  expertVerdict: text('expert_verdict'),
  expertComment: text('expert_comment'),
  resolvedAt: text('resolved_at'),
  createdAt: text('created_at').notNull(),
});

export const disputeMessages = sqliteTable('dispute_messages', {
  id: text('id').primaryKey(),
  disputeId: text('dispute_id')
    .notNull()
    .references(() => disputes.id, { onDelete: 'cascade' }),
  senderId: text('sender_id').references(() => users.id, { onDelete: 'set null' }),
  senderRole: text('sender_role').notNull(),
  body: text('body').notNull(),
  createdAt: text('created_at').notNull(),
});

export const paymentIntents = sqliteTable('payment_intents', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  payerId: text('payer_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull(),
  provider: text('provider').notNull(),
  providerRef: text('provider_ref').notNull(),
  status: text('status').notNull(),
  createdAt: text('created_at').notNull(),
  refundedAt: text('refunded_at'),
});

export const walletTransactions = sqliteTable('wallet_transactions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
  type: text('type').notNull(),
  amountCents: integer('amount_cents').notNull(),
  description: text('description').notNull(),
  providerRef: text('provider_ref'),
  availableAt: text('available_at'),
  createdAt: text('created_at').notNull(),
});

export const notifications = sqliteTable('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  linkPath: text('link_path'),
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const storedObjects = sqliteTable('stored_objects', {
  key: text('key').primaryKey(),
  contentType: text('content_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  createdAt: text('created_at').notNull(),
});

export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
});
