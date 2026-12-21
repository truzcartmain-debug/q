import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildVideoLayerFfmpegFilters,
  buildVideoLayerTransformCssParts,
  hasCenteredVideoTransform,
  normalizeVideoOpacity,
  normalizeVideoRotationDeg,
} from './videoTransform.ts';
import {
  applyPresetSettingsToClip,
  describePresetSettings,
  extractPresetSettingsFromClip,
  sanitizeImportedPresetSettings,
} from './presets.ts';
import { buildSharedColorCorrectionFilters } from '../../server/mediaPipeline.ts';
import type { ClipCandidate } from '../types.ts';

function makeSampleClip(overrides: Partial<ClipCandidate> = {}): ClipCandidate {
  return {
    id: 'clip_1',
    title: 'Sample',
    hook: 'Hook',
    viralityScore: 90,
    scoreBreakdown: { hook: 90, flow: 85, value: 80, trend: 88 },
    category: 'Gaming',
    startTime: 0,
    endTime: 10,
    reason: 'Test',
    focusX: 0.5,
    aspectRatio: '9:16',
    cropMode: 'fill',
    captionStyle: 'hormozi',
    captionPosition: 'bottom',
    captionSize: 'md',
    captions: [],
    ...overrides,
  };
}

test('videoTransform neutral inputs emit no CSS or FFmpeg filters', () => {
  assert.deepEqual(buildVideoLayerTransformCssParts({}), []);
  assert.equal(hasCenteredVideoTransform({}), false);
  assert.deepEqual(
    buildVideoLayerFfmpegFilters({ outW: 1080, outH: 1920 }),
    []
  );
  assert.equal(normalizeVideoOpacity(undefined), 1);
  assert.equal(normalizeVideoOpacity(Number.NaN), 1);
  assert.equal(normalizeVideoRotationDeg(Number.NaN), 0);
});

test('videoTransform orders CSS right-to-left to match FFmpeg hflip,vflip,rotate', () => {
  const css = buildVideoLayerTransformCssParts({
    videoFlipH: true,
    videoFlipV: true,
    videoRotation: 90,
  });
  assert.deepEqual(css, ['rotate(90.0deg)', 'scaleX(-1)', 'scaleY(-1)']);
  assert.equal(hasCenteredVideoTransform({ videoFlipH: true }), true);

  const ff = buildVideoLayerFfmpegFilters({
    videoFlipH: true,
    videoFlipV: true,
    videoRotation: 90,
    videoOpacity: 0.5,
    outW: 720,
    outH: 1280,
  });
  assert.equal(ff[0], 'hflip');
  assert.equal(ff[1], 'vflip');
  assert.match(ff[2], /^rotate=1\.570796:ow=720:oh=1280:fillcolor=black:bilinear=1$/);
  assert.match(ff[3], /colorchannelmixer=rr=0\.5000:gg=0\.5000:bb=0\.5000/);
  assert.match(ff[3], /out_color_matrix=bt709:out_range=tv/);
});

test('videoTransform clamps out-of-range rotation and opacity', () => {
  assert.equal(normalizeVideoRotationDeg(420), 180);
  assert.equal(normalizeVideoRotationDeg(-300), -180);
  assert.equal(normalizeVideoOpacity(-2), 0.05);
  assert.equal(normalizeVideoOpacity(2.5), 1);
});

test('presets round-trip ccTemperature, ccTint, videoOpacity, videoRotation, videoFlipH, videoFlipV', () => {
  const source = makeSampleClip({
    ccTemperature: 28,
    ccTint: -16,
    videoOpacity: 0.75,
    videoRotation: 90,
    videoFlipH: true,
    videoFlipV: false,
  });
  const extracted = extractPresetSettingsFromClip(source, 'standard');
  assert.equal(extracted.ccTemperature, 28);
  assert.equal(extracted.ccTint, -16);
  assert.equal(extracted.videoOpacity, 0.75);
  assert.equal(extracted.videoRotation, 90);
  assert.equal(extracted.videoFlipH, true);
  assert.equal(extracted.videoFlipV, false);

  const sanitized = sanitizeImportedPresetSettings(extracted);
  assert.ok(sanitized);
  assert.equal(sanitized.ccTemperature, 28);
  assert.equal(sanitized.ccTint, -16);
  assert.equal(sanitized.videoOpacity, 0.75);
  assert.equal(sanitized.videoRotation, 90);
  assert.equal(sanitized.videoFlipH, true);
  assert.equal(sanitized.videoFlipV, false);

  const applied = applyPresetSettingsToClip(makeSampleClip(), sanitized);
  assert.equal(applied.ccTemperature, 28);
  assert.equal(applied.ccTint, -16);
  assert.equal(applied.videoOpacity, 0.75);
  assert.equal(applied.videoRotation, 90);
  assert.equal(applied.videoFlipH, true);
  assert.equal(applied.videoFlipV, false);

  const summary = describePresetSettings(sanitized);
  assert.match(summary, /Flip H/);
  assert.match(summary, /90°/);
});

test('buildSharedColorCorrectionFilters applies ccTemperature and ccTint', () => {
  const filters = buildSharedColorCorrectionFilters({
    ccTemperature: 30,
    ccTint: -20,
  });
  assert.ok(filters.length >= 3);
  assert.ok(filters.some((f) => f.includes('colorchannelmixer=')));
});
