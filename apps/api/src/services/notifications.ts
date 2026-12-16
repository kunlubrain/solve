import { eq } from 'drizzle-orm';
import { APP_CONFIG, type NotificationType } from '@solve/shared';
import type { AppDatabase } from '../db/client.js';
import { notifications, users } from '../db/schema.js';
import { generateId } from '../lib/crypto.js';
import type { EmailService } from './email.js';

export interface NotificationEmailContext {
  email: EmailService;
  appOrigin: string;
}

export async function createNotification(
  db: AppDatabase,
  params: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    linkPath?: string;
  },
  emailCtx?: NotificationEmailContext,
): Promise<void> {
  await db.insert(notifications).values({
    id: generateId(),
    userId: params.userId,
    type: params.type,
    title: params.title,
    body: params.body,
    linkPath: params.linkPath ?? null,
    isRead: false,
    createdAt: new Date().toISOString(),
  });

  if (emailCtx) {
    const userRows = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);
    const recipient = userRows[0]?.email;
    if (recipient) {
      const linkLine = params.linkPath ? `\n\nView details: ${emailCtx.appOrigin}${params.linkPath}` : '';
      await emailCtx.email.send({
        to: recipient,
        subject: `[${APP_CONFIG.APP_NAME}] ${params.title}`,
        text: `${params.body}${linkLine}`,
      });
    }
  }
}
