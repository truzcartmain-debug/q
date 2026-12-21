import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KLIPCUT_PRESET_FILE_FORMAT,
  buildPresetExportBundle,
  makePresetExportFilename,
  parseImportedPresets,
  mergeImportedPresets,
  sanitizeImportedPresetSettings,
  buildBrandingPresetExportBundle,
  parseImportedBrandingPresets,
} from './presets';
import type { SavedClipPreset } from '../types';

const SAMPLE_PRESET: SavedClipPreset = {
  id: 'preset_speed_viral_01',
  name: 'Speed Facecam Setup',
  createdAt: '2026-12-12T10:00:00.000Z',
  settings: {
    videoMode: 'streamer',
    aspectRatio: '9:16',
    cropMode: 'split',
    focusX: 0.5,
    focusY: 0.5,
    videoZoom: 1,
    splitSource: 'self',
    splitDirection: 'top-bottom',
    splitRatio: 0.44,
    splitSpacing: 8,
    splitDivider: true,
    splitTopCrop: { x: 0.5, y: 0.25, zoom: 1.4, width: 0.24, height: 0.3 },
    splitBottomCrop: { x: 0.5, y: 0.72, zoom: 1.0 },
    facecamSize: 0.9,
    facecamBorderWidth: 2,
    facecamBorderColor: '#ffffff',
    facecamCornerRadius: 12,
    colorGrade: 'ultra-4k',
    sharpness: 55,
    sharpnessEdge: 70,
    captionStyle: 'speed-viral',
    captionAnimation: 'word-pop',
    captionMode: 'phrase',
    captionMaxWords: 3,
    captionPosition: 'bottom',
    captionX: 50,
    captionY: 52,
    captionSize: 'lg',
    onScreenTextEnabled: true,
    onScreenTextStyle: 'white-box',
    watermark: {
      enabled: true,
      type: 'image',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      position: 'bottom-right',
      x: 92,
      y: 92,
      opacity: 0.85,
      scale: 1.2,
    },
    skullConfig: {
      variant: 'classic-phonk',
      customImageDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      scale: 1.1,
    },
  },
};

test('buildPresetExportBundle round-trips cleanly through parseImportedPresets', () => {
  const bundle = buildPresetExportBundle([SAMPLE_PRESET]);
  assert.equal(bundle.format, KLIPCUT_PRESET_FILE_FORMAT);
  assert.equal(bundle.version, 1);
  assert.equal(bundle.presets.length, 1);

  const json = JSON.stringify(bundle);
  const imported = parseImportedPresets(json);
  assert.equal(imported.error, undefined);
  assert.equal(imported.presets.length, 1);
  assert.equal(imported.presets[0].name, 'Speed Facecam Setup');
  assert.equal(imported.presets[0].settings.cropMode, 'split');
  assert.equal(imported.presets[0].settings.splitDirection, 'top-bottom');
  assert.equal(imported.presets[0].settings.splitSpacing, 8);
  assert.equal(imported.presets[0].settings.facecamSize, 0.9);
  assert.equal(imported.presets[0].settings.facecamBorderWidth, 2);
  assert.equal(imported.presets[0].settings.facecamCornerRadius, 12);
  assert.equal(imported.presets[0].settings.captionMaxWords, 3);
  assert.equal(imported.presets[0].settings.colorGrade, 'ultra-4k');
  assert.equal(imported.presets[0].settings.sharpness, 55);
  assert.equal(imported.presets[0].settings.sharpnessEdge, 70);
  assert.equal(imported.presets[0].settings.splitTopCrop?.zoom, 1.4);
  assert.equal(imported.presets[0].settings.splitTopCrop?.width, 0.24);
  assert.ok(imported.presets[0].settings.watermark?.imageDataUrl?.startsWith('data:image/png;base64,'));
  assert.ok(imported.presets[0].settings.skullConfig?.customImageDataUrl?.startsWith('data:image/webp;base64,'));
});

test('parseImportedPresets accepts raw single SavedClipPreset, array, and raw ClipPresetSettings', () => {
  const fromSingle = parseImportedPresets(JSON.stringify(SAMPLE_PRESET));
  assert.equal(fromSingle.presets.length, 1);
  assert.equal(fromSingle.presets[0].id, SAMPLE_PRESET.id);

  const fromArray = parseImportedPresets(JSON.stringify([SAMPLE_PRESET]));
  assert.equal(fromArray.presets.length, 1);

  const fromRawSettings = parseImportedPresets(
    JSON.stringify({
      aspectRatio: '16:9',
      cropMode: 'fit',
      captionStyle: 'hormozi',
      captionPosition: 'middle',
      captionSize: 'lg',
      captionMaxWords: 12,
    }),
    'custom-raw.klipcut-preset.json'
  );
  assert.equal(fromRawSettings.presets.length, 1);
  assert.equal(fromRawSettings.presets[0].name, 'custom-raw');
  assert.equal(fromRawSettings.presets[0].settings.aspectRatio, '16:9');
  assert.equal(fromRawSettings.presets[0].settings.captionMaxWords, 8);
});

test('parseImportedPresets rejects invalid JSON, empty text, and unrelated JSON objects', () => {
  assert.ok(parseImportedPresets('').error);
  assert.ok(parseImportedPresets('{not-valid-json').error);
  const unrelated = parseImportedPresets(JSON.stringify({ hello: 'world', count: 42 }));
  assert.equal(unrelated.presets.length, 0);
  assert.ok(unrelated.error);
});

test('sanitizeImportedPresetSettings strips unsafe data URLs while keeping valid image data URLs', () => {
  const sanitized = sanitizeImportedPresetSettings({
    aspectRatio: '9:16',
    cropMode: 'fill',
    captionStyle: 'hormozi',
    watermark: {
      enabled: true,
      type: 'image',
      imageDataUrl: 'javascript:alert(1)',
      position: 'top-left',
      opacity: 0.7,
      scale: 1,
    },
    skullConfig: {
      customImageDataUrl: 'data:text/html;base64,PHNjcmlwdD4=',
      scale: 1,
    },
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.watermark?.imageDataUrl, undefined);
  assert.equal(sanitized?.skullConfig?.customImageDataUrl, undefined);
});

test('mergeImportedPresets deduplicates by id and places newly imported presets first', () => {
  const existing: SavedClipPreset[] = [
    { ...SAMPLE_PRESET, id: 'preset_a', name: 'Old Name A' },
    { ...SAMPLE_PRESET, id: 'preset_b', name: 'Preset B' },
  ];
  const imported: SavedClipPreset[] = [
    { ...SAMPLE_PRESET, id: 'preset_a', name: 'Updated A' },
    { ...SAMPLE_PRESET, id: 'preset_c', name: 'Preset C' },
  ];
  const merged = mergeImportedPresets(existing, imported);
  assert.deepEqual(
    merged.map((p) => `${p.id}:${p.name}`),
    ['preset_a:Updated A', 'preset_c:Preset C', 'preset_b:Preset B']
  );
});

test('makePresetExportFilename builds clean slugs for single and multi-preset bundles', () => {
  assert.equal(makePresetExportFilename('My Speed GTA Setup!!'), 'my-speed-gta-setup.klipcut-preset.json');
  assert.match(makePresetExportFilename(3), /^klipcut-presets-3-\d{4}-\d{2}-\d{2}\.klipcut-preset\.json$/);
});

test('branding presets export and parse cleanly', () => {
  const bundle = buildBrandingPresetExportBundle([
    {
      id: 'brand_1',
      name: 'Main Show',
      createdAt: '2026-12-12T10:00:00.000Z',
      watermark: {
        enabled: true,
        podcastName: 'Pod',
        watermarkText: '@pod',
        socialHandle: '@pod',
        color: '#FFFFFF',
        size: 1.2,
        opacity: 0.9,
        position: 'bottom-center',
      },
    },
  ]);
  const parsed = parseImportedBrandingPresets(JSON.stringify(bundle));
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.presets.length, 1);
  assert.equal(parsed.presets[0].watermark.podcastName, 'Pod');
});

test('saved presets preserve circle facecam, main screen size/fit/Y, 16px border, and dual flash modes', async () => {
  const {
    extractPresetSettingsFromClip,
    applyPresetSettingsToClip,
    describePresetSettings,
  } = await import('./presets');
  const sourceClip = {
    id: 'clip_circle_1',
    title: 'Circle Gameplay',
    startTime: 0,
    endTime: 10,
    duration: 10,
    viralScore: 90,
    aspectRatio: '9:16',
    cropMode: 'split',
    focusX: 0.5,
    splitDirection: 'circle',
    facecamCircleX: 24,
    facecamCircleY: 16,
    facecamCircleSize: 42,
    mainScreenSize: 0.65,
    mainScreenFit: 'contain',
    mainScreenY: 62,
    facecamBorderWidth: 16,
    facecamBorderColor: '#facc15',
    impactFlash: true,
    impactFlashMode: 'yellow-green',
    captionStyle: 'hormozi',
    captionPosition: 'bottom',
    captionSize: 'md',
    captions: [],
    onScreenTexts: [],
  } as unknown as import('../types').ClipCandidate;

  const extracted = extractPresetSettingsFromClip(sourceClip, 'streamer');
  assert.equal(extracted.splitDirection, 'circle');
  assert.equal(extracted.facecamCircleX, 24);
  assert.equal(extracted.facecamCircleY, 16);
  assert.equal(extracted.facecamCircleSize, 42);
  assert.equal(extracted.mainScreenSize, 0.65);
  assert.equal(extracted.mainScreenFit, 'contain');
  assert.equal(extracted.mainScreenY, 62);
  assert.equal(extracted.facecamBorderWidth, 16);
  assert.equal(extracted.impactFlashMode, 'yellow-green');
  assert.match(describePresetSettings(extracted), /Circle Facecam/);

  const imported = parseImportedPresets(
    JSON.stringify({
      name: 'Circle Setup',
      settings: extracted,
    })
  );
  assert.equal(imported.error, undefined);
  const s = imported.presets[0].settings;
  assert.equal(s.splitDirection, 'circle');
  assert.equal(s.facecamCircleX, 24);
  assert.equal(s.facecamCircleY, 16);
  assert.equal(s.facecamCircleSize, 42);
  assert.equal(s.mainScreenSize, 0.65);
  assert.equal(s.mainScreenFit, 'contain');
  assert.equal(s.mainScreenY, 62);
  assert.equal(s.facecamBorderWidth, 16);
  assert.equal(s.impactFlashMode, 'yellow-green');

  const applied = applyPresetSettingsToClip(
    { ...sourceClip, id: 'clip_target', splitDirection: 'top-bottom', facecamCircleX: 50, mainScreenSize: 1, mainScreenFit: 'cover', impactFlashMode: 'white' },
    s
  );
  assert.equal(applied.splitDirection, 'circle');
  assert.equal(applied.facecamCircleX, 24);
  assert.equal(applied.facecamCircleY, 16);
  assert.equal(applied.facecamCircleSize, 42);
  assert.equal(applied.mainScreenSize, 0.65);
  assert.equal(applied.mainScreenFit, 'contain');
  assert.equal(applied.mainScreenY, 62);
  assert.equal(applied.facecamBorderWidth, 16);
  assert.equal(applied.impactFlashMode, 'yellow-green');
});

