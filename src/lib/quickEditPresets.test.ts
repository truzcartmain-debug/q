import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_QUICK_CONTROLS_SCHEMA,
  QUICK_EDIT_PRESETS,
  RELATABLE_ON_SCREEN_TEXT_PRESET_ID,
  SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID,
  applyQuickEditPresetToClip,
  createBaselineOriginalClip,
  getQuickEditPresetById,
  hasManualEditsSincePreset,
  scaleClipEffectIntensity,
} from './quickEditPresets.ts';
import { isGenericClickbaitText } from './relatableOnScreenText.ts';
import type { ClipCandidate } from '../types.ts';

function makeClip(overrides: Partial<ClipCandidate> = {}): ClipCandidate {
  return {
    id: 'clip_1',
    title: 'Insane Clutch Moment',
    viralityScore: 92,
    scoreBreakdown: { hook: 92, flow: 90, value: 88, trend: 90 },
    hook: 'WAIT FOR THE ENDING',
    category: 'Gaming',
    startTime: 10,
    endTime: 26,
    reason: 'High action reaction',
    focusX: 0.5,
    focusY: 0.5,
    videoZoom: 1,
    aspectRatio: '9:16',
    cropMode: 'fill',
    captionStyle: 'hormozi',
    captionPosition: 'bottom',
    captionSize: 'md',
    captions: [{ id: 'b1', text: 'NO WAY THAT JUST HAPPENED', start: 10.5, end: 13.0 }],
    ...overrides,
  };
}

test('keeps old 10 generic presets removed and exposes Split Screen Streamer Reaction and Relatable On-Screen Text', () => {
  const removedNames = [
    'Clean Captions',
    'Dynamic Captions',
    'Gaming Highlights',
    'Podcast Style',
    'Viral Hook',
    'Cinematic',
    'Meme Style',
    'Minimal',
    'High Energy',
    'Professional',
  ];

  const names = QUICK_EDIT_PRESETS.map((p) => p.name);
  for (const oldName of removedNames) {
    assert.equal(names.includes(oldName), false, `Expected old preset "${oldName}" to be removed`);
  }

  assert.equal(QUICK_EDIT_PRESETS.length, 2);
  assert.equal(QUICK_EDIT_PRESETS[0].id, SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID);
  assert.equal(QUICK_EDIT_PRESETS[0].name, 'Split Screen Streamer Reaction');
  assert.equal(QUICK_EDIT_PRESETS[1].id, RELATABLE_ON_SCREEN_TEXT_PRESET_ID);
  assert.equal(QUICK_EDIT_PRESETS[1].name, 'Relatable On-Screen Text');
});

test('Relatable On-Screen Text preset applies readable POV card styling and strips clickbait overlays', () => {
  const preset = getQuickEditPresetById(RELATABLE_ON_SCREEN_TEXT_PRESET_ID)!;
  assert.ok(preset);
  assert.equal(preset.settings.onScreenTextEnabled, true);
  assert.equal(preset.settings.onScreenTextStyle, 'white-box');
  assert.equal(preset.settings.onScreenTextPosition, 'upper-middle');
  assert.equal(preset.settings.captionPosition, 'bottom');

  const clipWithClickbait = makeClip({
    onScreenTextEnabled: true,
    onScreenTexts: [{ id: 'cb1', text: 'WAIT FOR THE ENDING', start: 10, end: 14 }],
  });
  const applied = applyQuickEditPresetToClip(clipWithClickbait, preset);
  assert.equal(applied.quickEditPresetId, RELATABLE_ON_SCREEN_TEXT_PRESET_ID);
  assert.equal(applied.onScreenTextEnabled, true);
  assert.ok((applied.onScreenTexts?.length || 0) >= 1);
  for (const item of applied.onScreenTexts || []) {
    assert.equal(isGenericClickbaitText(item.text), false, `Expected non-clickbait text, got "${item.text}"`);
    assert.ok(item.start >= clipWithClickbait.startTime && item.end <= clipWithClickbait.endTime);
  }
});

test('Split Screen Streamer Reaction applies 9:16 split-screen with non-distorted defaults and preserves manual facecam override', () => {
  const preset = getQuickEditPresetById(SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID)!;
  assert.ok(preset);
  assert.equal(preset.settings.aspectRatio, '9:16');
  assert.equal(preset.settings.cropMode, 'split');
  assert.equal(preset.settings.splitDirection, 'top-bottom');

  const applied = applyQuickEditPresetToClip(makeClip(), preset);
  assert.equal(applied.cropMode, 'split');
  assert.equal(applied.aspectRatio, '9:16');
  assert.equal(applied.splitDirection, 'top-bottom');
  assert.equal(applied.facecamSize, 1);
  assert.equal(applied.facecamBorderWidth, 2);
  assert.equal(applied.facecamCornerRadius, 12);
  assert.equal(applied.quickEditPresetId, SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID);

  // If the user already drew/selected a manual facecam box, applying preset preserves it
  const manualClip = makeClip({
    facecamManualOverride: true,
    splitTopCrop: { x: 0.18, y: 0.78, zoom: 2.3, width: 0.2, height: 0.22 },
  });
  const reapplied = applyQuickEditPresetToClip(manualClip, preset);
  assert.deepEqual(reapplied.splitTopCrop, manualClip.splitTopCrop);
});

test('DEFAULT_QUICK_CONTROLS_SCHEMA retains full editing controls without built-in presets', () => {
  assert.ok(DEFAULT_QUICK_CONTROLS_SCHEMA.captions.includes('captionStyle'));
  assert.ok(DEFAULT_QUICK_CONTROLS_SCHEMA.video.includes('splitDirection'));
  assert.ok(DEFAULT_QUICK_CONTROLS_SCHEMA.video.includes('facecamSelect'));
  assert.ok(DEFAULT_QUICK_CONTROLS_SCHEMA.audio.includes('clipVolume'));
  assert.ok(DEFAULT_QUICK_CONTROLS_SCHEMA.effects.includes('effectIntensity'));
});

test('Before/After baseline, intensity scaling, and manual edit detection remain functional', () => {
  const preset = getQuickEditPresetById(SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID)!;
  const applied = applyQuickEditPresetToClip(makeClip(), preset);

  assert.equal(hasManualEditsSincePreset(applied, preset), false);
  assert.equal(hasManualEditsSincePreset({ ...applied, captionSize: 'sm' }, preset), true);

  const baseline = createBaselineOriginalClip(applied);
  assert.equal(baseline.captionStyle, 'none');
  assert.equal(baseline.cropMode, 'fit');

  const scaledZero = scaleClipEffectIntensity(applied, 0, preset);
  assert.equal(scaledZero.sharpness, 0);
  assert.equal(scaledZero.colorGrade, 'none');
});
