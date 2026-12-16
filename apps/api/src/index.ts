import { createApp } from './app.js';
import type { EnvBindings } from './config/env.js';
import { createD1Database } from './db/client.js';
import { processDueAutoConfirmations } from './services/settlement.js';

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: EnvBindings, ctx: ExecutionContext) {
    const db = createD1Database(env.DB);
    ctx.waitUntil(processDueAutoConfirmations(db));
  },
};
