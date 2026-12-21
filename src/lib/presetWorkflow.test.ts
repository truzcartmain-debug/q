import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyUnifiedPresetToClip,
  computePresetUserOverrides,
  detectPresetRequirements,
  listAllAvailablePresets,
  resolveUnifiedPresetById,
} from './presetWorkflow.ts';
import {
  RELATABLE_ON_SCREEN_TEXT_PRESET_ID,
  SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID,
} from './quickEditPresets.ts';
import type { ClipCandidate, SavedClipPreset } from '../types.ts';

const baseClip: ClipCandidate = {
  id: 'c1',
  title: 'Test Streamer Reaction',
  viralityScore: 90,
  scoreBreakdown: { hook: 90, flow: 88, value: 85, trend: 90 },
  hook: 'No way that happened',
  category: 'Gaming',
  startTime: 0,
  endTime: 18,
  reason: 'Funny reaction moment',
  focusX: 0.5,
  focusY: 0.5,
  videoZoom: 1,
  aspectRatio: '9:16',
  cropMode: 'fill',
  captionStyle: 'hormozi',
  captionPosition: 'bottom',
  captionSize: 'md',
  captions: [{ id: 'b1', text: 'Bro what was that', start: 1, end: 3.5 }],
};

const customSaved: SavedClipPreset = {
  id: 'custom_1',
  name: 'My Neon Preset',
  createdAt: '2026-01-01T00:00:00.000Z',
  settings: {
    aspectRatio: '9:16',
    cropMode: 'fill',
    focusX: 0.5,
    videoZoom: 1.05,
    colorGrade: 'cool-neon',
    captionStyle: 'neon',
    captionPosition: 'middle',
    captionSize: 'lg',
    sfxEnabled: true,
    onScreenTextEnabled: true,
    signature: {
      enabled: true,
      type: 'text',
      text: '@mybrand',
      fontStyle: 'script',
      position: 'bottom-right',
      opacity: 0.9,
      scale: 1,
    },
  },
};

test('listAllAvailablePresets merges built-in and saved presets seamlessly', () => {
  const all = listAllAvailablePresets([customSaved]);
  assert.equal(all.length, 3);
  assert.equal(all[0].isBuiltIn, true);
  assert.equal(all[1].isBuiltIn, true);
  assert.equal(all[2].isBuiltIn, false);
  assert.equal(all[2].id, 'custom_1');
});

test('detectPresetRequirements flags split-screen facecam, continuous text, effects, SFX, and signature', () => {
  const split = resolveUnifiedPresetById(SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID, [customSaved]);
  const splitReqs = detectPresetRequirements(split);
  assert.equal(splitReqs.requiresSplitScreen, true);
  assert.equal(splitReqs.requiresFacecamDetection, true);
  assert.equal(splitReqs.recommendedVideoMode, 'streamer');

  const relatable = resolveUnifiedPresetById(RELATABLE_ON_SCREEN_TEXT_PRESET_ID, [customSaved]);
  const relatableReqs = detectPresetRequirements(relatable);
  assert.equal(relatableReqs.requiresContinuousOnScreenText, true);

  const custom = resolveUnifiedPresetById('custom_1', [customSaved]);
  const customReqs = detectPresetRequirements(custom);
  assert.equal(customReqs.hasEffects, true);
  assert.equal(customReqs.hasSfx, true);
  assert.equal(customReqs.hasSignature, true);
});

test('applyUnifiedPresetToClip records presetOrigin and computePresetUserOverrides tracks user edits', () => {
  const desc = resolveUnifiedPresetById(RELATABLE_ON_SCREEN_TEXT_PRESET_ID, [])!;
  const applied = applyUnifiedPresetToClip(baseClip, desc);
  assert.equal(applied.presetOrigin?.presetId, RELATABLE_ON_SCREEN_TEXT_PRESET_ID);
  assert.deepEqual(applied.userOverrides, []);
  // Continuous relatable text should cover the clip from start to end with zero blank gaps
  assert.ok((applied.onScreenTexts?.length || 0) >= 2);
  assert.equal(applied.onScreenTexts![0].start, baseClip.startTime);
  assert.equal(applied.onScreenTexts![applied.onScreenTexts!.length - 1].end, baseClip.endTime);

  const edited: ClipCandidate = { ...applied, captionSize: 'lg', clipVolume: 0.7 };
  const overrides = computePresetUserOverrides(edited);
  assert.ok(overrides.includes('captionSize'));
  assert.ok(overrides.includes('clipVolume'));
});
