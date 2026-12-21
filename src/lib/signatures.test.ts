import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SIGNATURE_CONFIG,
  isSignatureVisibleAt,
  mergeSignatureLists,
  resolveSignatureCoordsPct,
  sanitizeSignatureConfig,
} from './signatures.ts';

test('resolveSignatureCoordsPct maps presets and custom coordinates safely', () => {
  assert.deepEqual(resolveSignatureCoordsPct({ position: 'top-left' }), { xPct: 6, yPct: 6 });
  assert.deepEqual(resolveSignatureCoordsPct({ position: 'bottom-right' }), { xPct: 94, yPct: 92 });
  assert.deepEqual(resolveSignatureCoordsPct({ position: 'custom', x: 42, y: 78 }), {
    xPct: 42,
    yPct: 78,
  });
  assert.deepEqual(resolveSignatureCoordsPct({ position: 'custom', x: 150, y: -10 }), {
    xPct: 98,
    yPct: 2,
  });
});

test('isSignatureVisibleAt enforces payload presence and start/duration windows', () => {
  const textSig = {
    ...DEFAULT_SIGNATURE_CONFIG,
    enabled: true,
    type: 'text' as const,
    text: '@creator',
    startTime: 2,
    duration: 4,
  };
  assert.equal(isSignatureVisibleAt(textSig, 1.5, 10), false);
  assert.equal(isSignatureVisibleAt(textSig, 2.5, 10), true);
  assert.equal(isSignatureVisibleAt(textSig, 6.5, 10), false);
  assert.equal(isSignatureVisibleAt({ ...textSig, text: '   ' }, 3, 10), false);
  assert.equal(isSignatureVisibleAt({ ...textSig, enabled: false }, 3, 10), false);
  assert.equal(
    isSignatureVisibleAt({ ...textSig, type: 'image', imageDataUrl: undefined }, 3, 10),
    false
  );
});

test('sanitizeSignatureConfig rejects unsafe image URLs and preserves valid PNG data URLs', () => {
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const good = sanitizeSignatureConfig({
    enabled: true,
    type: 'image',
    imageDataUrl: validPng,
    opacity: 2,
    scale: 0.05,
    fontStyle: 'mono',
  });
  assert.ok(good);
  assert.equal(good.imageDataUrl, validPng);
  assert.equal(good.opacity, 1);
  assert.equal(good.scale, 0.2);
  assert.equal(good.fontStyle, 'mono');

  const bad = sanitizeSignatureConfig({
    enabled: true,
    type: 'image',
    imageDataUrl: 'javascript:alert(1)',
  });
  assert.ok(bad);
  assert.equal(bad.imageDataUrl, undefined);
});

test('mergeSignatureLists deduplicates saved signatures by id', () => {
  const merged = mergeSignatureLists(
    [{ id: 'a', name: 'One', type: 'text', createdAt: '2026-01-01' }],
    [
      { id: 'a', name: 'Dup', type: 'text', createdAt: '2026-01-02' },
      { id: 'b', name: 'Two', type: 'text', createdAt: '2026-01-03' },
    ]
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].name, 'One');
  assert.equal(merged[1].id, 'b');
});
