import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLOR_GRADE_PRESETS,
  HIGH_QUALITY_CC_PATCH,
  resolveColorCorrectionMath,
} from './colorCorrection.ts';

test('resolveColorCorrectionMath returns neutral defaults for original grade', () => {
  const res = resolveColorCorrectionMath({});
  assert.equal(res.colorGrade, 'none');
  assert.equal(res.hasRgbStage, false);
  assert.equal(res.casStrength, 0);
  assert.equal(res.edgeUnsharpLuma5x5, 0);
  assert.equal(res.unsharpLuma3x3, 0);
  assert.equal(res.previewFilterCss, '');
});

test('ultra-4k and studio-hd high quality CC presets enable clean contrast, saturation, and CAS edge sharpening', () => {
  const ultra = resolveColorCorrectionMath({ colorGrade: 'ultra-4k' });
  assert.equal(ultra.colorGrade, 'ultra-4k');
  assert.equal(ultra.hasRgbStage, true);
  assert.equal(ultra.isHighQualityMode, true);
  assert.ok(ultra.combinedContrast > 1.2);
  assert.ok(ultra.combinedSaturate > 1.2);
  assert.ok(ultra.casStrength >= 0.3);
  assert.ok(ultra.previewFilterCss.includes('contrast(1.22)'));

  const studio = resolveColorCorrectionMath({ colorGrade: 'studio-hd' });
  assert.equal(studio.colorGrade, 'studio-hd');
  assert.equal(studio.isHighQualityMode, true);
  assert.ok(studio.casStrength >= 0.2);
});

test('sharpnessEdge scales edge unsharp, CAS strength, and preview filter CSS while clamping bounds', () => {
  const mid = resolveColorCorrectionMath({ sharpnessEdge: 60 });
  assert.equal(mid.safeSharpnessEdge, 60);
  assert.equal(mid.hasRgbStage, true);
  assert.equal(mid.isHighQualityMode, true);
  assert.ok(mid.edgeUnsharpLuma5x5 > 0.6);
  assert.ok(mid.casStrength > 0.35);
  assert.ok(mid.previewFilterCss.includes('contrast('));

  const over = resolveColorCorrectionMath({ sharpnessEdge: 240, sharpness: -15 });
  assert.equal(over.safeSharpnessEdge, 100);
  assert.equal(over.safeSharpness, 0);
  assert.ok(over.casStrength <= 0.92);
});

test('HIGH_QUALITY_CC_PATCH produces crisp combined HQ CC settings', () => {
  const hq = resolveColorCorrectionMath(HIGH_QUALITY_CC_PATCH);
  assert.equal(hq.colorGrade, 'ultra-4k');
  assert.equal(hq.safeSharpness, 55);
  assert.equal(hq.safeSharpnessEdge, 65);
  assert.equal(hq.isHighQualityMode, true);
  assert.ok(hq.casStrength >= 0.75);
  assert.ok(hq.edgeUnsharpLuma5x5 > 0.7);
  assert.ok(hq.unsharpLuma3x3 > 0.4);
  assert.ok(COLOR_GRADE_PRESETS.some((p) => p.id === 'ultra-4k'));
});
