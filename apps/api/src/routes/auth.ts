import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  APP_CONFIG,
  ERROR_CODES,
  loginSchema,
  registerSchema,
  updateProfileSchema,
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

  await db.insert(users).values({
    id: userId,
    email: normalizedEmail,
    passwordHash,
    displayName: parsed.data.displayName.trim(),
    role: parsed.data.role,
    bio: parsed.data.bio ?? null,
    virtualBalanceCents: 0,
    disputesCount: 0,
    createdAt: now,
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
        displayName: parsed.data.displayName.trim(),
        role: parsed.data.role,
        bio: parsed.data.bio ?? null,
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
      displayName: user.displayName,
      role: user.role,
      bio: user.bio,
      virtualBalanceCents: user.virtualBalanceCents,
      disputesCount: user.disputesCount,
      createdAt: user.createdAt,
    },
  });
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
    })
    .where(eq(users.id, user.id));

  const updated = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      bio: users.bio,
      virtualBalanceCents: users.virtualBalanceCents,
      disputesCount: users.disputesCount,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  return c.json({ user: updated[0] });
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
