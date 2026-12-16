import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  APP_CONFIG,
  ERROR_CODES,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '@solve/shared';
import { sessions, users } from '../db/schema.js';
import {
  generateId,
  generateRandomToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import { getBidderStats, getProcurerStats } from '../services/stats.js';
import type { AppEnv } from '../types.js';

export const authRoutes = new Hono<AppEnv>();

authRoutes.post('/register', async (c) => {
  const body = await c.req.json();
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid input' } },
      400,
    );
  }

  const db = c.get('db');
  const normalizedEmail = parsed.data.email.trim().toLowerCase();

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    return c.json(
      { error: { code: ERROR_CODES.CONFLICT, message: 'Email is already registered' } },
      409,
    );
  }

  const userId = generateId();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(parsed.data.password);
  const rawVerifyToken = generateRandomToken(24);
  const verifyTokenHash = await sha256Hex(rawVerifyToken);
  const config = c.get('config');
  const emailSvc = c.get('email');

  await db.insert(users).values({
    id: userId,
    email: normalizedEmail,
    emailVerified: false,
    emailVerificationTokenHash: verifyTokenHash,
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
    passwordHash,
    displayName: parsed.data.displayName.trim(),
    role: parsed.data.role,
    bio: parsed.data.bio ?? null,
    skillsJson: '[]',
    virtualBalanceCents: 0,
    disputesCount: 0,
    createdAt: now,
  });

  await emailSvc.send({
    to: normalizedEmail,
    subject: `[${APP_CONFIG.APP_NAME}] Verify your email address`,
    text: `Welcome to ${APP_CONFIG.APP_NAME}! Verify your email by visiting: ${config.appOrigin}/verify-email?token=${rawVerifyToken}`,
  });

  const rawToken = generateRandomToken();
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + APP_CONFIG.SESSION_TTL_HOURS * 3600 * 1000).toISOString();

  await db.insert(sessions).values({
    id: generateId(),
    userId,
    tokenHash,
    expiresAt,
    createdAt: now,
  });

  return c.json(
    {
      token: rawToken,
      user: {
        id: userId,
        email: normalizedEmail,
        emailVerified: false,
        displayName: parsed.data.displayName.trim(),
        role: parsed.data.role,
        bio: parsed.data.bio ?? null,
        skills: [],
        virtualBalanceCents: 0,
        disputesCount: 0,
        createdAt: now,
      },
    },
    201,
  );
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json();
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Valid email and password required' } },
      400,
    );
  }

  const db = c.get('db');
  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  const user = rows[0];

  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return c.json(
      { error: { code: ERROR_CODES.UNAUTHORIZED, message: 'Invalid email or password' } },
      401,
    );
  }

  const rawToken = generateRandomToken();
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + APP_CONFIG.SESSION_TTL_HOURS * 3600 * 1000).toISOString();

  await db.insert(sessions).values({
    id: generateId(),
    userId: user.id,
    tokenHash,
    expiresAt,
    createdAt: now,
  });

  return c.json({
    token: rawToken,
    user: {
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      displayName: user.displayName,
      role: user.role,
      bio: user.bio,
      skills: JSON.parse(user.skillsJson || '[]'),
      virtualBalanceCents: user.virtualBalanceCents,
      disputesCount: user.disputesCount,
      createdAt: user.createdAt,
    },
  });
});

authRoutes.post('/verify-email', async (c) => {
  const body = await c.req.json();
  const parsed = verifyEmailSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Valid verification token required' } },
      400,
    );
  }

  const db = c.get('db');
  const tokenHash = await sha256Hex(parsed.data.token);
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.emailVerificationTokenHash, tokenHash))
    .limit(1);

  const user = rows[0];
  if (!user) {
    return c.json(
      { error: { code: ERROR_CODES.NOT_FOUND, message: 'Invalid or expired verification token' } },
      404,
    );
  }

  await db
    .update(users)
    .set({ emailVerified: true, emailVerificationTokenHash: null })
    .where(eq(users.id, user.id));

  return c.json({ verified: true });
});

authRoutes.post('/resend-verification', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (user.emailVerified) {
    return c.json({ verified: true });
  }
  const db = c.get('db');
  const config = c.get('config');
  const emailSvc = c.get('email');

  const rawVerifyToken = generateRandomToken(24);
  const verifyTokenHash = await sha256Hex(rawVerifyToken);

  await db
    .update(users)
    .set({ emailVerificationTokenHash: verifyTokenHash })
    .where(eq(users.id, user.id));

  await emailSvc.send({
    to: user.email,
    subject: `[${APP_CONFIG.APP_NAME}] Verify your email address`,
    text: `Verify your email by visiting: ${config.appOrigin}/verify-email?token=${rawVerifyToken}`,
  });

  return c.json({ sent: true });
});

authRoutes.post('/forgot-password', async (c) => {
  const body = await c.req.json();
  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Valid email required' } },
      400,
    );
  }

  const db = c.get('db');
  const config = c.get('config');
  const emailSvc = c.get('email');
  const normalizedEmail = parsed.data.email.trim().toLowerCase();

  const rows = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  const user = rows[0];
  if (user) {
    const rawResetToken = generateRandomToken(24);
    const resetTokenHash = await sha256Hex(rawResetToken);
    const expiresAt = new Date(
      Date.now() + APP_CONFIG.PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
    ).toISOString();

    await db
      .update(users)
      .set({
        passwordResetTokenHash: resetTokenHash,
        passwordResetExpiresAt: expiresAt,
      })
      .where(eq(users.id, user.id));

    await emailSvc.send({
      to: user.email,
      subject: `[${APP_CONFIG.APP_NAME}] Reset your password`,
      text: `Reset your password within ${APP_CONFIG.PASSWORD_RESET_TTL_MINUTES} minutes: ${config.appOrigin}/reset-password?token=${rawResetToken}`,
    });
  }

  // Always return 200 to avoid email enumeration
  return c.json({ ok: true });
});

authRoutes.post('/reset-password', async (c) => {
  const body = await c.req.json();
  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid input' } },
      400,
    );
  }

  const db = c.get('db');
  const tokenHash = await sha256Hex(parsed.data.token);
  const rows = await db
    .select({
      id: users.id,
      passwordResetExpiresAt: users.passwordResetExpiresAt,
    })
    .from(users)
    .where(eq(users.passwordResetTokenHash, tokenHash))
    .limit(1);

  const user = rows[0];
  if (
    !user ||
    !user.passwordResetExpiresAt ||
    user.passwordResetExpiresAt < new Date().toISOString()
  ) {
    return c.json(
      { error: { code: ERROR_CODES.NOT_FOUND, message: 'Invalid or expired password reset token' } },
      404,
    );
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(users)
    .set({
      passwordHash: newHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    })
    .where(eq(users.id, user.id));

  await db.delete(sessions).where(eq(sessions.userId, user.id));
  return c.json({ reset: true });
});

authRoutes.post('/logout', requireAuth, async (c) => {
  const authHeader = c.req.header('Authorization') ?? '';
  const token = authHeader.slice(7).trim();
  if (token) {
    const db = c.get('db');
    const tokenHash = await sha256Hex(token);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, async (c) => {
  return c.json({ user: c.get('user') });
});

authRoutes.patch('/profile', requireAuth, async (c) => {
  const body = await c.req.json();
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: parsed.error.issues[0]?.message ?? 'Invalid input' } },
      400,
    );
  }

  const user = c.get('user')!;
  const db = c.get('db');

  await db
    .update(users)
    .set({
      displayName: parsed.data.displayName?.trim() ?? user.displayName,
      bio: parsed.data.bio !== undefined ? parsed.data.bio : user.bio,
      skillsJson:
        parsed.data.skills !== undefined ? JSON.stringify(parsed.data.skills) : JSON.stringify(user.skills),
    })
    .where(eq(users.id, user.id));

  const updated = await db
    .select({
      id: users.id,
      email: users.email,
      emailVerified: users.emailVerified,
      displayName: users.displayName,
      role: users.role,
      bio: users.bio,
      skillsJson: users.skillsJson,
      virtualBalanceCents: users.virtualBalanceCents,
      disputesCount: users.disputesCount,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  const row = updated[0]!;
  return c.json({
    user: {
      id: row.id,
      email: row.email,
      emailVerified: row.emailVerified,
      displayName: row.displayName,
      role: row.role,
      bio: row.bio,
      skills: JSON.parse(row.skillsJson || '[]'),
      virtualBalanceCents: row.virtualBalanceCents,
      disputesCount: row.disputesCount,
      createdAt: row.createdAt,
    },
  });
});

authRoutes.get('/profile/summary', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  const [procurerStats, bidderStats] = await Promise.all([
    getProcurerStats(db, user.id),
    getBidderStats(db, user.id),
  ]);

  return c.json({
    user,
    procurerStats,
    bidderStats,
  });
});
