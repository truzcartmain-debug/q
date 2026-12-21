import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeOverlayMetrics,
  resolveWatermarkAnchorPct,
} from './overlayMetrics.ts';
import { evaluateAutoEditFrame } from './autoEditTimeline.ts';
import type { ClipCandidate } from '../types.ts';

test('overlayMetrics scales text proportionally across preview and export resolutions', () => {
  const preview916 = computeOverlayMetrics({
    width: 222,
    height: 395,
    captionSize: 'md',
    onScreenTextSize: 1.2,
    watermarkScale: 1.5,
  });
  const export1080 = computeOverlayMetrics({
    width: 1080,
    height: 1920,
    captionSize: 'md',
    onScreenTextSize: 1.2,
    watermarkScale: 1.5,
  });

  // Relative heights must match identically regardless of preview window size
  assert.ok(
    Math.abs(preview916.captionFontPx / 395 - export1080.captionFontPx / 1920) < 1e-4
  );
  assert.ok(
    Math.abs(preview916.onScreenFontPx / 395 - export1080.onScreenFontPx / 1920) < 1e-4
  );
  assert.ok(
    Math.abs(preview916.watermarkFontPx / 395 - export1080.watermarkFontPx / 1920) < 1e-4
  );
  assert.ok(
    Math.abs(preview916.pinnedTagFontPx / 395 - export1080.pinnedTagFontPx / 1920) < 1e-4
  );
});

test('overlayMetrics keeps 1:1 and 16:9 ratios consistent', () => {
  const p11 = computeOverlayMetrics({ width: 360, height: 360, captionSize: 'lg' });
  const e11 = computeOverlayMetrics({ width: 1080, height: 1080, captionSize: 'lg' });
  assert.ok(Math.abs(p11.captionFontPx / 360 - e11.captionFontPx / 1080) < 1e-4);

  const p169 = computeOverlayMetrics({ width: 600, height: 337.5, captionSize: 'sm' });
  const e169 = computeOverlayMetrics({ width: 1920, height: 1080, captionSize: 'sm' });
  assert.ok(Math.abs(p169.captionFontPx / 337.5 - e169.captionFontPx / 1080) < 1e-4);
});

test('resolveWatermarkAnchorPct resolves presets and custom coordinates identically', () => {
  assert.deepEqual(resolveWatermarkAnchorPct({ position: 'top-left' }), { xPct: 0, yPct: 0 });
  assert.deepEqual(resolveWatermarkAnchorPct({ position: 'top-right' }), { xPct: 100, yPct: 0 });
  assert.deepEqual(resolveWatermarkAnchorPct({ position: 'bottom-left' }), { xPct: 0, yPct: 100 });
  assert.deepEqual(resolveWatermarkAnchorPct({ position: 'center' }), { xPct: 50, yPct: 50 });
  assert.deepEqual(resolveWatermarkAnchorPct({ position: 'bottom-right' }), { xPct: 100, yPct: 100 });
  assert.deepEqual(resolveWatermarkAnchorPct({ position: 'custom', x: 24.5, y: 78.2 }), {
    xPct: 24.5,
    yPct: 78.2,
  });
  assert.deepEqual(resolveWatermarkAnchorPct({ position: 'custom', x: -10, y: 120 }), {
    xPct: 0,
    yPct: 100,
  });
});

test('autoEditTimeline preserves colored flashes and matches server.ts phonk-skull colors', () => {
  const baseClip = {
    id: 'c1',
    startTime: 0,
    endTime: 10,
    cropMode: 'fill',
    splitRatio: 0.5,
    aiEditEnabled: true,
    aiEditStyle: 'phonk-skull',
    aiEditDecisions: [
      {
        id: 't1',
        type: 'transition',
        transitionType: 'flash-cut',
        flashColor: 'auto',
        startTime: 1,
        endTime: 1.5,
        label: 'Auto Flash',
        enabled: true,
      },
      {
        id: 't2',
        type: 'transition',
        transitionType: 'flash-cut',
        flashColor: 'red-blue',
        startTime: 3,
        endTime: 3.6,
        label: 'Red Blue Flash',
        enabled: true,
      },
      {
        id: 't3',
        type: 'transition',
        transitionType: 'glitch',
        startTime: 5,
        endTime: 5.5,
        label: 'Glitch',
        enabled: true,
      },
    ],
  } as unknown as ClipCandidate;

  const autoFrame = evaluateAutoEditFrame(baseClip, 1.05);
  assert.equal(autoFrame.transitionFlashColor, 'yellow-green');

  const rbFrame = evaluateAutoEditFrame(baseClip, 3.05);
  assert.equal(rbFrame.transitionFlashColor, 'red-blue');

  const glitchFrame = evaluateAutoEditFrame(baseClip, 5.05);
  assert.equal(glitchFrame.transitionFlashColor, 'red-blue');
});
