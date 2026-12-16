import { createApp } from './app.js';
import { getRuntimeConfig, type EnvBindings } from './config/env.js';
import { createD1Database } from './db/client.js';
import { createEmailService } from './services/email.js';
import { processDueAutoConfirmations } from './services/settlement.js';

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: EnvBindings, ctx: ExecutionContext) {
    const db = createD1Database(env.DB);
    const config = getRuntimeConfig(env);
    const email = createEmailService(config.resendApiKey, config.emailFrom);
    ctx.waitUntil(
      processDueAutoConfirmations(db, new Date().toISOString(), {
        email,
        appOrigin: config.appOrigin,
      }),
    );
  },
};
