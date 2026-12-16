import { Hono } from 'hono';
import { APP_CONFIG, ERROR_CODES } from '@solve/shared';
import { generateId } from '../lib/crypto.js';
import { requireAuth } from '../middleware/auth.js';
import type { AppEnv } from '../types.js';

export const storageRoutes = new Hono<AppEnv>();

storageRoutes.post('/storage/upload', requireAuth, async (c) => {
  const formData = await c.req.formData();
  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Multipart field "file" is required' } },
      400,
    );
  }

  const file = fileEntry as File;
  if (file.size > APP_CONFIG.MAX_DELIVERABLE_ZIP_BYTES) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'File exceeds maximum allowed size' } },
      400,
    );
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = `uploads/${generateId()}-${safeName}`;
  const buffer = await file.arrayBuffer();
  const contentType = file.type || 'application/octet-stream';

  const storage = c.get('storage');
  await storage.put(key, buffer, contentType);

  return c.json(
    {
      key,
      filename: file.name,
      contentType,
      sizeBytes: file.size,
    },
    201,
  );
});

storageRoutes.get('/storage/:key{.+}', async (c) => {
  const key = c.req.param('key');
  const storage = c.get('storage');
  const obj = await storage.get(key);
  if (!obj) {
    return c.json(
      { error: { code: ERROR_CODES.NOT_FOUND, message: 'File not found' } },
      404,
    );
  }

  return new Response(obj.data, {
    headers: {
      'Content-Type': obj.contentType,
      'Cache-Control': 'private, max-age=3600',
    },
  });
});
