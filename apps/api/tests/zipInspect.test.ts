import { describe, expect, it } from 'vitest';
import { inspectZipArchive } from '../src/lib/zipInspect.js';

function buildSyntheticZip(entries: { name: string; compressedSize: number; uncompressedSize: number }[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const cdChunks: Uint8Array[] = [];

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const header = new Uint8Array(46 + nameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint32(20, entry.compressedSize, true);
    view.setUint32(24, entry.uncompressedSize, true);
    view.setUint16(28, nameBytes.length, true);
    header.set(nameBytes, 46);
    cdChunks.push(header);
  }

  const cdSize = cdChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, 4, true); // Central dir starts after 4-byte local header

  const total = new Uint8Array(4 + cdSize + 22);
  total.set([0x50, 0x4b, 0x03, 0x04], 0);
  let offset = 4;
  for (const chunk of cdChunks) {
    total.set(chunk, offset);
    offset += chunk.length;
  }
  total.set(eocd, offset);
  return total.buffer;
}

describe('zipInspect', () => {
  it('accepts a clean zip archive', () => {
    const buf = buildSyntheticZip([{ name: 'src/index.ts', compressedSize: 100, uncompressedSize: 300 }]);
    const res = inspectZipArchive(buf);
    expect(res.valid).toBe(true);
    expect(res.entryCount).toBe(1);
  });

  it('rejects path traversal entries', () => {
    const buf = buildSyntheticZip([{ name: '../../etc/passwd', compressedSize: 50, uncompressedSize: 50 }]);
    const res = inspectZipArchive(buf);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('path traversal');
  });

  it('rejects blocked executable extensions', () => {
    const buf = buildSyntheticZip([{ name: 'payload.exe', compressedSize: 50, uncompressedSize: 50 }]);
    const res = inspectZipArchive(buf);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('Blocked executable');
  });

  it('rejects zip bombs with high compression ratio or >500MB uncompressed size', () => {
    const buf = buildSyntheticZip([
      { name: 'bomb.txt', compressedSize: 100, uncompressedSize: 600 * 1024 * 1024 },
    ]);
    const res = inspectZipArchive(buf);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('zip bomb');
  });
});
