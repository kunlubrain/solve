import { z } from 'zod';
import {
  APP_CONFIG,
  BID_DEMO_TYPES,
  DEFAULT_PROJECT_CATEGORY,
  DELIVERY_METHODS,
  EXPERT_VERDICTS,
  PROJECT_VISIBILITIES,
  USER_ROLES,
} from './constants.js';

export const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(80),
  role: z.enum([USER_ROLES.PROCURER, USER_ROLES.BIDDER, USER_ROLES.BOTH]).default(USER_ROLES.BOTH),
  bio: z.string().max(1000).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(10),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

export const attachmentInputSchema = z.object({
  key: z.string().min(1),
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(128),
  sizeBytes: z.number().int().nonnegative(),
});

export const createProjectSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().min(10).max(20000),
  acceptanceCriteria: z.string().min(5).max(10000),
  rewardAmountDollars: z
    .number()
    .gt(APP_CONFIG.MIN_PROJECT_REWARD_DOLLARS, {
      message: `Project price must be greater than $${APP_CONFIG.MIN_PROJECT_REWARD_DOLLARS} USD`,
    })
    .max(10000000),
  visibility: z
    .enum([PROJECT_VISIBILITIES.MEMBERS_ONLY, PROJECT_VISIBILITIES.PUBLIC])
    .optional()
    .default(PROJECT_VISIBILITIES.MEMBERS_ONLY),
  category: z.string().min(2).max(80).optional().default(DEFAULT_PROJECT_CATEGORY),
  submissionDeadline: z.string().datetime().optional().nullable(),
  evalDescription: z.string().max(5000).optional().nullable(),
  hasEvalScript: z.boolean().optional().default(false),
  targetGitRepo: z.string().max(500).optional().nullable(),
  attachments: z.array(attachmentInputSchema).optional().default([]),
});

export const updateProjectSchema = createProjectSchema.partial();

export const publishProjectSchema = z
  .object({
    visibility: z
      .enum([PROJECT_VISIBILITIES.MEMBERS_ONLY, PROJECT_VISIBILITIES.PUBLIC])
      .optional(),
  })
  .optional();

export const updateDeadlineSchema = z.object({
  submissionDeadline: z.string().datetime(),
});

export const createBidSchema = z
  .object({
    demoType: z.enum([BID_DEMO_TYPES.LIVE_URL, BID_DEMO_TYPES.SCREENSHOTS, BID_DEMO_TYPES.BOTH]),
    liveUrl: z.string().url().max(1000).optional().nullable(),
    screenshots: z.array(attachmentInputSchema).optional().default([]),
    summary: z.string().min(5).max(5000),
  })
  .refine(
    (data) => {
      if (data.demoType === BID_DEMO_TYPES.LIVE_URL) {
        return Boolean(data.liveUrl);
      }
      if (data.demoType === BID_DEMO_TYPES.SCREENSHOTS) {
        return data.screenshots.length > 0;
      }
      return Boolean(data.liveUrl) && data.screenshots.length > 0;
    },
    { message: 'Provide liveUrl and/or screenshots matching demoType' },
  );

export const updateBidSchema = z.object({
  demoType: z.enum([BID_DEMO_TYPES.LIVE_URL, BID_DEMO_TYPES.SCREENSHOTS, BID_DEMO_TYPES.BOTH]).optional(),
  liveUrl: z.string().url().max(1000).optional().nullable(),
  screenshots: z.array(attachmentInputSchema).optional(),
  summary: z.string().min(5).max(5000).optional(),
});

export const createCommentSchema = z.object({
  body: z.string().min(1).max(4000),
});

export const submitDeliverableSchema = z.object({
  deliveryMethod: z.literal(DELIVERY_METHODS.ZIP_UPLOAD),
  packageKey: z.string().min(1),
  packageFilename: z.string().min(1).max(255),
  notes: z.string().max(3000).optional().nullable(),
});

export const nullAcceptanceTipSchema = z.object({
  tips: z
    .array(
      z.object({
        bidId: z.string().min(1),
        amountDollars: z.number().positive().max(1000000),
      }),
    )
    .default([]),
});

export const createDisputeSchema = z.object({
  reason: z.string().min(10).max(5000),
});

export const disputeMessageSchema = z.object({
  body: z.string().min(1).max(4000),
});

export const expertVerdictSchema = z.object({
  verdict: z.enum([EXPERT_VERDICTS.PROCURER_WIN, EXPERT_VERDICTS.BIDDER_WIN]),
  comment: z.string().min(5).max(5000),
});

export const cashoutSchema = z.object({
  amountDollars: z.number().positive(),
  destinationLabel: z.string().min(3).max(120),
});

export const updateProfileSchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  bio: z.string().max(1000).optional().nullable(),
  skills: z.array(z.string().min(1).max(60)).max(15).optional(),
});
