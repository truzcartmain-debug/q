import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEffectLayersFfmpegFilters,
  createEffectLayer,
  evaluateEffectLayersAtTime,
  isEffectLayerActiveAt,
  sanitizeEffectLayers,
} from './effectLayers.ts';

test('multiple effect layers stack independently without overwriting one another', () => {
  const warm = createEffectLayer('warm-cinematic', { startTime: 0, duration: 0, intensity: 60 });
  const vignette = createEffectLayer('vignette', { startTime: 0, duration: 0, intensity: 50 });
  const glow = createEffectLayer('glow-pulse', { startTime: 2, duration: 4, intensity: 70 });
  const zoom = createEffectLayer('zoom-punch', {
    startTime: 2,
    duration: 4,
    intensity: 80,
    params: { zoomScale: 1.2 },
  });
  const shake = createEffectLayer('camera-shake', { startTime: 2, duration: 4, intensity: 60 });

  const stackAtStart = evaluateEffectLayersAtTime([warm, vignette, glow, zoom, shake], 0.5, 10);
  assert.equal(stackAtStart.activeCount, 2);
  assert.equal(stackAtStart.overlays.length, 2);
  assert.equal(stackAtStart.zoomScale, 1);

  const stackAtMid = evaluateEffectLayersAtTime([warm, vignette, glow, zoom, shake], 4.0, 10);
  assert.equal(stackAtMid.activeCount, 5);
  assert.equal(stackAtMid.overlays.length, 3);
  assert.ok(stackAtMid.zoomScale > 1.05);
  assert.ok(stackAtMid.filterCss.includes('contrast'));
  assert.ok(stackAtMid.filterCss.includes('sepia'));
});

test('isEffectLayerActiveAt respects disabled state, zero intensity, and timing windows', () => {
  const layer = createEffectLayer('impact-flash', {
    startTime: 3,
    duration: 1.5,
    intensity: 75,
  });
  assert.equal(isEffectLayerActiveAt(layer, 2.5, 10), false);
  assert.equal(isEffectLayerActiveAt(layer, 3.5, 10), true);
  assert.equal(isEffectLayerActiveAt(layer, 5.0, 10), false);
  assert.equal(isEffectLayerActiveAt({ ...layer, enabled: false }, 3.5, 10), false);
  assert.equal(isEffectLayerActiveAt({ ...layer, intensity: 0 }, 3.5, 10), false);
});

test('buildEffectLayersFfmpegFilters emits ordered filter expressions for active layers', () => {
  const filters = buildEffectLayersFfmpegFilters(
    [
      createEffectLayer('color-grade', { intensity: 50, startTime: 0, duration: 0 }),
      createEffectLayer('vignette', { intensity: 60, startTime: 1, duration: 5 }),
      createEffectLayer('sharpen', { intensity: 40, enabled: false }),
      createEffectLayer('blur-focus', { intensity: 50, startTime: 2, duration: 2 }),
    ],
    10
  );
  assert.equal(filters.length, 3);
  assert.ok(filters[0].startsWith('eq=contrast='));
  assert.ok(filters[1].startsWith('vignette=angle='));
  assert.ok(filters[1].includes("between(t\\,1.00\\,6.00)"));
  assert.ok(filters[2].startsWith('gblur=sigma='));
});

test('sanitizeEffectLayers drops invalid types and clamps bounds', () => {
  const clean = sanitizeEffectLayers([
    { type: 'not-real', intensity: 50 },
    { type: 'vignette', intensity: 999, startTime: -5, duration: 0, position: 'top' },
  ]);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].type, 'vignette');
  assert.equal(clean[0].intensity, 100);
  assert.equal(clean[0].startTime, 0);
  assert.equal(clean[0].position, 'top');
});

test('buildEffectLayersFfmpegFilters emits zoompan expression for zoom-punch and camera-shake layers', () => {
  const filters = buildEffectLayersFfmpegFilters(
    [
      createEffectLayer('zoom-punch', {
        startTime: 0.5,
        duration: 1.5,
        intensity: 80,
        params: { zoomScale: 1.2 },
      }),
      createEffectLayer('camera-shake', {
        startTime: 0.5,
        duration: 1.0,
        intensity: 60,
      }),
    ],
    4,
    { outW: 720, outH: 1280, fps: 30 }
  );
  assert.equal(filters.length, 1);
  assert.match(filters[0], /^fps=30,zoompan=z='min\(2\.5\\,max\(1\.0360\\,/);
  assert.match(filters[0], /:s=720x1280:fps=30,setpts=PTS-STARTPTS$/);
  assert.match(filters[0], /sin\(it\*42/);
  assert.match(filters[0], /cos\(it\*37/);
});
