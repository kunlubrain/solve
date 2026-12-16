export interface EnvBindings {
  DB: D1Database;
  STORAGE?: R2Bucket;
  EXPERT_EMAIL?: string;
  APP_ORIGIN?: string;
  STRIPE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
}

export const ENV_DEFAULTS = {
  EXPERT_EMAIL: 'hi@shugic.com',
  APP_ORIGIN: 'http://localhost:5173',
  EMAIL_FROM: 'notifications@solvemarket.app',
} as const;

export function getRuntimeConfig(env: Partial<EnvBindings>) {
  return {
    expertEmail: env.EXPERT_EMAIL || ENV_DEFAULTS.EXPERT_EMAIL,
    appOrigin: env.APP_ORIGIN || ENV_DEFAULTS.APP_ORIGIN,
    stripeSecretKey: env.STRIPE_SECRET_KEY || null,
    resendApiKey: env.RESEND_API_KEY || null,
    emailFrom: env.EMAIL_FROM || ENV_DEFAULTS.EMAIL_FROM,
  };
}
