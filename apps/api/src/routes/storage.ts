import { Hono } from 'hono';
import { APP_CONFIG, ERROR_CODES } from '@solve/shared';
import { generateId } from '../lib/crypto.js';
import { inspectZipArchive } from '../lib/zipInspect.js';
import { requireAuth } from '../middleware/auth.js';
import type { AppEnv } from '../types.js';

export const storageRoutes = new Hono<AppEnv>();

function hasZipMagicBytes(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) return false;
  // PK\x03\x04 (standard zip) or PK\x05\x06 (empty zip)
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

storageRoutes.post('/storage/upload', requireAuth, async (c) => {
  const formData = await c.req.formData();
  const fileEntry = formData.get('file');
  const purpose = formData.get('purpose');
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

  const buffer = await file.arrayBuffer();
  const isZipUpload =
    purpose === 'deliverable_zip' || file.name.toLowerCase().endsWith('.zip');
  if (purpose === 'deliverable_zip' && !file.name.toLowerCase().endsWith('.zip')) {
    return c.json(
      { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Deliverable package must be a .zip file' } },
      400,
    );
  }
  if (isZipUpload) {
    if (!hasZipMagicBytes(buffer)) {
      return c.json(
        { error: { code: ERROR_CODES.VALIDATION_ERROR, message: 'Invalid .zip archive (bad magic bytes)' } },
        400,
      );
    }
    const inspection = inspectZipArchive(buffer);
    if (!inspection.valid) {
      return c.json(
        { error: { code: ERROR_CODES.VALIDATION_ERROR, message: inspection.reason ?? 'Unsafe .zip archive' } },
        400,
      );
    }
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = `uploads/${generateId()}-${safeName}`;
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
