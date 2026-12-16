import type { NotificationType } from '@solve/shared';
import type { AppDatabase } from '../db/client.js';
import { notifications } from '../db/schema.js';
import { generateId } from '../lib/crypto.js';

export async function createNotification(
  db: AppDatabase,
  params: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    linkPath?: string;
  },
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
}
