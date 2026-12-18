import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRelativeTimeLabel,
  mapRawCuesToClipTimeline,
  parseRawSubtitleCues,
  parseUploadedSubtitleFile,
  snapTimeToStep,
} from './format.ts';

test('parseRawSubtitleCues parses both double-newline and single-newline separated SRT cues', () => {
  const singleNewlineSrt = [
    '1',
    '00:00:00,500 --> 00:00:02,000',
    'First line here',
    '2',
    '00:00:02,200 --> 00:00:04,500',
    'Second line here',
    'with continuation',
  ].join('\n');

  const cues = parseRawSubtitleCues(singleNewlineSrt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'First line here');
  assert.equal(cues[0].start, 0.5);
  assert.equal(cues[0].end, 2.0);
  assert.equal(cues[1].text, 'Second line here with continuation');
  assert.equal(cues[1].start, 2.2);
  assert.equal(cues[1].end, 4.5);
});

test('parseUploadedSubtitleFile auto-detects clip-relative SRT even when slightly longer than clip', () => {
  const clipRelativeSrt = `1
00:00:00,200 --> 00:00:05,000
Opening hook caption

2
00:00:05,200 --> 00:00:22,500
Closing punchline`;

  // Clip is 40s..60s (dur=20s); SRT runs 0.2s..22.5s
  const { captions, detectedMode } = parseUploadedSubtitleFile(clipRelativeSrt, 40, 60, 'auto');
  assert.equal(detectedMode, 'clip');
  assert.ok(captions.length >= 2);
  assert.equal(captions[0].start, 40.2);
  assert.equal(captions[captions.length - 1].end, 60);
});

test('parseUploadedSubtitleFile slices video-time SRT cues within [clipStart, clipEnd]', () => {
  const fullVideoSrt = `1
00:00:02,000 --> 00:00:08,000
Outside before clip

2
00:00:42,000 --> 00:00:46,000
Inside clip beat

3
00:01:15,000 --> 00:01:20,000
Outside after clip`;

  const { captions, detectedMode } = parseUploadedSubtitleFile(fullVideoSrt, 40, 60, 'auto');
  assert.equal(detectedMode, 'video');
  assert.equal(captions.length, 1);
  assert.equal(captions[0].text, 'Inside clip beat');
  assert.equal(captions[0].start, 42);
  assert.equal(captions[0].end, 46);
});

test('mapRawCuesToClipTimeline fit mode and auto fallback scale SRT onto clip timeline cleanly', () => {
  const cues = [
    { start: 0, end: 15, text: 'First half' },
    { start: 15, end: 30, text: 'Second half' },
  ];
  const explicitFit = mapRawCuesToClipTimeline(cues, 80, 100, 'fit');
  assert.equal(explicitFit.detectedMode, 'fit');
  assert.equal(explicitFit.captions.length, 2);
  assert.equal(explicitFit.captions[0].start, 80);
  assert.equal(explicitFit.captions[0].end, 90);
  assert.equal(explicitFit.captions[1].start, 90);
  assert.equal(explicitFit.captions[1].end, 100);

  const farCues = [
    { start: 200, end: 215, text: 'Later half 1' },
    { start: 215, end: 230, text: 'Later half 2' },
  ];
  const autoFit = mapRawCuesToClipTimeline(farCues, 80, 100, 'auto');
  assert.equal(autoFit.detectedMode, 'fit');
  assert.equal(autoFit.captions.length, 2);
  assert.equal(autoFit.captions[0].start, 80);
  assert.equal(autoFit.captions[1].end, 100);
});

test('parseUploadedSubtitleFile defaults to placing a 2:02 SRT directly from timeline start (0s)', () => {
  const twoMinTwoSecSrt = `1
00:00:01,500 --> 00:00:04,500
Intro line

2
00:01:02,000 --> 00:01:06,000
Middle line

3
00:02:00,000 --> 00:02:02,000
Closing line`;

  // Full 2:02 video (0..122)
  const fullVid = parseUploadedSubtitleFile(twoMinTwoSecSrt, 0, 122);
  assert.equal(fullVid.detectedMode, 'clip');
  assert.equal(fullVid.captions.length, 3);
  assert.equal(fullVid.captions[0].start, 1.5);
  assert.equal(fullVid.captions[0].end, 4.5);
  assert.equal(fullVid.captions[1].start, 62);
  assert.equal(fullVid.captions[2].start, 120);
  assert.equal(fullVid.captions[2].end, 122);

  // 2:02 sub-clip starting at 30s (30..152) still starts SRT at timeline 0s (30 + cue.start)
  const subClip = parseUploadedSubtitleFile(twoMinTwoSecSrt, 30, 152);
  assert.equal(subClip.detectedMode, 'clip');
  assert.equal(subClip.captions.length, 3);
  assert.equal(subClip.captions[0].start, 31.5);
  assert.equal(subClip.captions[1].start, 92);
  assert.equal(subClip.captions[2].end, 152);
});

test('formatRelativeTimeLabel and snapTimeToStep format and quantize timestamps cleanly', () => {
  const now = Date.UTC(2026, 5, 10, 12, 0, 0);
  assert.equal(formatRelativeTimeLabel(now - 20_000, now), 'Just now');
  assert.equal(formatRelativeTimeLabel(now - 18 * 60_000, now), '18m ago');
  assert.equal(formatRelativeTimeLabel(now - 2 * 3600_000, now), '2h ago');
  assert.equal(formatRelativeTimeLabel(now - 3 * 86400_000, now), '3d ago');
  assert.equal(formatRelativeTimeLabel(undefined, now), 'Saved');

  assert.equal(snapTimeToStep(12.37, 0.25, 0, 30), 12.25);
  assert.equal(snapTimeToStep(12.42, 0.25, 0, 30), 12.5);
  assert.equal(snapTimeToStep(-2, 0.25, 0, 30), 0);
  assert.equal(snapTimeToStep(35, 0.25, 0, 30), 30);
});

import { computeAssCaptionBoxStyle, normalizeUnitMixRatio } from './format.ts';

test('normalizeUnitMixRatio clamps 0..1 values and converts legacy 0..100 values cleanly', () => {
  assert.equal(normalizeUnitMixRatio(undefined, 0.65), 0.65);
  assert.equal(normalizeUnitMixRatio(0.45, 0), 0.45);
  assert.equal(normalizeUnitMixRatio(65, 0.65), 0.65);
  assert.equal(normalizeUnitMixRatio(140, 0), 1);
  assert.equal(normalizeUnitMixRatio(-0.3, 0.5), 0);
});

test('computeAssCaptionBoxStyle builds opaque box ASS style only when enabled on eligible styles', () => {
  assert.equal(
    computeAssCaptionBoxStyle({ style: 'hormozi', captionBgEnabled: false, scaleFactor: 1 }),
    null
  );
  assert.equal(
    computeAssCaptionBoxStyle({ style: 'clean', captionBgEnabled: true, captionBgOpacity: 0.8, scaleFactor: 1 }),
    null
  );
  const box = computeAssCaptionBoxStyle({
    style: 'hormozi',
    captionBgEnabled: true,
    captionBgOpacity: 0.72,
    scaleFactor: 1.5,
  });
  assert.ok(box);
  assert.equal(box.borderStyle, 3);
  assert.equal(box.outlineColor, '&H47110D09');
  assert.equal(box.outline, 21);
});

