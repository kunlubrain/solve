import type { MiddlewareHandler } from 'hono';
import { ERROR_CODES } from '@solve/shared';
import type { AppEnv } from '../types.js';

interface RateBucket {
  count: number;
  resetAtMs: number;
}

const rateBuckets = new Map<string, RateBucket>();

export function rateLimitMiddleware(options: {
  keyPrefix: string;
  maxRequests: number;
  windowMs: number;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const ip =
      c.req.header('CF-Connecting-IP') ??
      c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ??
      'local';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);

    if (!existing || now >= existing.resetAtMs) {
      rateBuckets.set(key, { count: 1, resetAtMs: now + options.windowMs });
      await next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      return c.json(
        {
          error: {
            code: ERROR_CODES.RATE_LIMITED,
            message: 'Too many requests. Please wait a moment and try again.',
          },
        },
        429,
      );
    }

    existing.count += 1;
    await next();
  };
}

export const turnstileMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const config = c.get('config');
  if (!config.turnstileSecretKey) {
    await next();
    return;
  }

  const token = c.req.header('cf-turnstile-response');
  if (!token) {
    return c.json(
      {
        error: {
          code: ERROR_CODES.FORBIDDEN,
          message: 'Bot verification (Turnstile) token is required',
        },
      },
      403,
    );
  }

  const form = new URLSearchParams({
    secret: config.turnstileSecretKey,
    response: token,
  });
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });
  const outcome = (await res.json()) as { success: boolean };
  if (!outcome.success) {
    return c.json(
      {
        error: {
          code: ERROR_CODES.FORBIDDEN,
          message: 'Turnstile verification failed',
        },
      },
      403,
    );
  }

  await next();
};

export const requireVerifiedEmail: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get('user');
  if (!user) {
    return c.json(
      { error: { code: ERROR_CODES.UNAUTHORIZED, message: 'Authentication required' } },
      401,
    );
  }
  if (!user.emailVerified) {
    return c.json(
      {
        error: {
          code: ERROR_CODES.EMAIL_NOT_VERIFIED,
          message: 'Please verify your email address before performing this action.',
        },
      },
      403,
    );
  }
  await next();
};
