import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertValidBinaryBuffer } from './download.ts';

describe('assertValidBinaryBuffer', () => {
  it('rejects empty buffers', () => {
    assert.throws(() => assertValidBinaryBuffer(new ArrayBuffer(0), 'video/mp4'), /empty/i);
  });

  it('rejects HTML security/proxy interstitials masquerading as MP4', () => {
    const html = new TextEncoder().encode(
      '<!doctype html><html><script>verifyCanSetCookies()</script></html>'
    );
    assert.throws(
      () => assertValidBinaryBuffer(html.buffer, 'video/mp4'),
      /HTML security page/i
    );
  });

  it('rejects non-MP4 payloads when video/mp4 is expected', () => {
    const garbage = new TextEncoder().encode('{"error":"not a video"}');
    assert.throws(
      () => assertValidBinaryBuffer(garbage.buffer, 'video/mp4'),
      /not a valid MP4/i
    );
  });

  it('accepts valid ISO BMFF ftyp MP4 headers', () => {
    const mp4 = new Uint8Array([
      0x00, 0x00, 0x00, 0x18,
      0x66, 0x74, 0x79, 0x70, // 'ftyp'
      0x69, 0x73, 0x6f, 0x6d, // 'isom'
      0x00, 0x00, 0x02, 0x00,
    ]);
    assert.doesNotThrow(() => assertValidBinaryBuffer(mp4.buffer, 'video/mp4'));
  });
});
