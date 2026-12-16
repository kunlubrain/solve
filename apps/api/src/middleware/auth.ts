import { and, eq, gt } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import { ERROR_CODES } from '@solve/shared';
import { sessions, users } from '../db/schema.js';
import { sha256Hex } from '../lib/crypto.js';
import type { AppEnv } from '../types.js';

export const authMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    c.set('user', null);
    await next();
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    c.set('user', null);
    await next();
    return;
  }

  const db = c.get('db');
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const rows = await db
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
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, nowIso)))
    .limit(1);

  const row = rows[0];
  c.set(
    'user',
    row
      ? {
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
        }
      : null,
  );
  await next();
};

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    return c.json(
      { error: { code: ERROR_CODES.UNAUTHORIZED, message: 'Authentication required' } },
      401,
    );
  }
  await next();
};
