import test from 'node:test';
import assert from 'node:assert/strict';
import { getColorGradeCssFilter, validateTemplateSettings } from './templateValidation.ts';

test('validateTemplateSettings clamps out-of-range values and sanitizes colors', () => {
  const res = validateTemplateSettings({
    name: 'Fast Neon Gaming',
    category: 'gaming',
    aspectRatio: '9:16',
    videoMode: 'streamer',
    settings: {
      captionStyle: 'bold-impact',
      captionAnimation: 'pop',
      captionHighlightColor: 'not-a-color',
      captionFontSizePct: 500,
      captionYPct: 2,
      zoomIntensity: 9,
      flashEnabled: true,
      flashIntensity: 2,
      flashDurationMs: 5000,
      shakeEnabled: true,
      shakeIntensity: -3,
      backgroundMusicVolume: 4,
      colorGrade: 'cinematic-moody',
      sfxIntensity: 'high',
    },
  });

  assert.equal(res.template.name, 'Fast Neon Gaming');
  assert.equal(res.template.settings.captionHighlightColor, '#facc15');
  assert.equal(res.template.settings.captionFontSizePct, 160);
  assert.equal(res.template.settings.captionYPct, 12);
  assert.equal(res.template.settings.zoomIntensity, 1.35);
  assert.equal(res.template.settings.flashIntensity, 0.75);
  assert.equal(res.template.settings.flashDurationMs, 600);
  assert.equal(res.template.settings.shakeIntensity, 0.05);
  assert.equal(res.template.settings.backgroundMusicVolume, 0.85);
  assert.equal(res.template.settings.colorGrade, 'cinematic-moody');
  assert.ok(getColorGradeCssFilter('cinematic-moody').includes('contrast'));
});

test('validateTemplateSettings disables flash/shake for gaming-hook layout compatibility', () => {
  const res = validateTemplateSettings({
    name: 'Clean Gaming Hook',
    videoMode: 'gaming-hook',
    aspectRatio: '99:1',
    settings: {
      captionStyle: 'unknown-style',
      flashEnabled: true,
      shakeEnabled: true,
    },
  });

  assert.equal(res.template.aspectRatio, '9:16');
  assert.equal(res.template.settings.captionStyle, 'hormozi-pop');
  assert.equal(res.template.settings.flashEnabled, false);
  assert.equal(res.template.settings.shakeEnabled, false);
  assert.equal(res.valid, false);
  assert.ok(res.warnings.length >= 2);
});
