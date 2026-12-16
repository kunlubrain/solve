import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { storedObjects } from '../db/schema.js';

export interface StoredFileResult {
  data: ArrayBuffer;
  contentType: string;
}

export interface StorageService {
  put(key: string, data: ArrayBuffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredFileResult | null>;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export class R2StorageService implements StorageService {
  constructor(private readonly bucket: R2Bucket) {}

  async put(key: string, data: ArrayBuffer, contentType: string): Promise<void> {
    await this.bucket.put(key, data, {
      httpMetadata: { contentType },
    });
  }

  async get(key: string): Promise<StoredFileResult | null> {
    const obj = await this.bucket.get(key);
    if (!obj) {
      return null;
    }
    const data = await obj.arrayBuffer();
    return {
      data,
      contentType: obj.httpMetadata?.contentType ?? 'application/octet-stream',
    };
  }
}

export class DatabaseStorageService implements StorageService {
  constructor(private readonly db: AppDatabase) {}

  async put(key: string, data: ArrayBuffer, contentType: string): Promise<void> {
    const dataBase64 = arrayBufferToBase64(data);
    await this.db
      .insert(storedObjects)
      .values({
        key,
        contentType,
        sizeBytes: data.byteLength,
        dataBase64,
        createdAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: storedObjects.key,
        set: {
          contentType,
          sizeBytes: data.byteLength,
          dataBase64,
        },
      });
  }

  async get(key: string): Promise<StoredFileResult | null> {
    const rows = await this.db
      .select()
      .from(storedObjects)
      .where(eq(storedObjects.key, key))
      .limit(1);
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      data: base64ToArrayBuffer(row.dataBase64),
      contentType: row.contentType,
    };
  }
}

export function createStorageService(db: AppDatabase, bucket?: R2Bucket): StorageService {
  if (bucket) {
    return new R2StorageService(bucket);
  }
  return new DatabaseStorageService(db);
}
