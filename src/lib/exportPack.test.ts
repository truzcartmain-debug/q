import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClipSubtitleCues,
  buildExportFolderName,
  formatClipboardPostCopy,
  formatPostCopyText,
  formatSrt,
  formatSubtitleTimestamp,
  formatVtt,
  sanitizeArchiveSlug,
} from './exportPack.ts';
import type { ClipCandidate, ExportRecord } from '../types.ts';

function makeClip(overrides: Partial<ClipCandidate> = {}): ClipCandidate {
  return {
    id: 'clip-1',
    title: 'Clutch Ace Moment',
    hook: 'Wait until the final second',
    viralityScore: 91,
    scoreBreakdown: { hook: 90, flow: 90, value: 90, trend: 90 },
    category: 'Gaming',
    startTime: 10,
    endTime: 22,
    reason: 'High tension clutch play',
    focusX: 0.5,
    aspectRatio: '9:16',
    cropMode: 'fill',
    captionStyle: 'hormozi',
    captionPosition: 'bottom',
    captionSize: 'md',
    subtitleLanguage: 'hi',
    socialCaption: 'Best clutch of the night! #valorant #shorts',
    onScreenTexts: [
      { id: 't1', start: 10, end: 13, text: 'POV: 1v5 clutch' },
    ],
    captions: [
      { id: 'b1', start: 10.5, end: 13.0, text: 'Watch this angle' },
      { id: 'b2', start: 13.0, end: 16.5, text: 'Wait for it' },
    ],
    ...overrides,
  };
}

function makeExport(overrides: Partial<ExportRecord> = {}): ExportRecord {
  return {
    id: 'exp-1',
    projectId: 'proj-1',
    projectTitle: 'Ranked Stream.mp4',
    clipId: 'clip-1',
    clipTitle: 'Clutch Ace Moment',
    filename: 'clutch_ace_1080p.mp4',
    downloadUrl: '/api/exports/clutch_ace_1080p.mp4?download=1',
    previewUrl: '/api/exports/clutch_ace_1080p.mp4',
    aspectRatio: '9:16',
    cropMode: 'fill',
    captionStyle: 'hormozi',
    quality: '1080p',
    duration: 12,
    sizeBytes: 15_000_000,
    createdAt: '2026-12-18T10:00:00.000Z',
    ...overrides,
  };
}

test('sanitizeArchiveSlug removes traversal and reserved characters', () => {
  assert.equal(sanitizeArchiveSlug('../../etc/passwd'), 'etc-passwd');
  assert.equal(sanitizeArchiveSlug('POV: 1v5? *Clutch*!'), 'pov-1v5-clutch');
  assert.equal(sanitizeArchiveSlug('CON'), 'clip');
  assert.equal(sanitizeArchiveSlug('!!!'), 'clip');
});

test('buildExportFolderName pads index and appends quality', () => {
  const folder = buildExportFolderName(makeExport({ clipTitle: 'Epic Fail / Funny!' }), 0);
  assert.equal(folder, '01-epic-fail-funny-1080p');
});

test('formatSubtitleTimestamp formats SRT and VTT separators accurately', () => {
  assert.equal(formatSubtitleTimestamp(0, ','), '00:00:00,000');
  assert.equal(formatSubtitleTimestamp(3661.25, ','), '01:01:01,250');
  assert.equal(formatSubtitleTimestamp(65.4, '.'), '00:01:05.400');
});

test('buildClipSubtitleCues shifts timestamps to zero-based clip time and applies captionOffset', () => {
  const clip = makeClip({ captionOffset: 0.5 });
  const cues = buildClipSubtitleCues(clip, [], 12);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].start, 1);
  assert.equal(cues[0].end, 3.5);
  assert.equal(cues[1].start, 3.5);
  assert.equal(cues[1].end, 7);

  // Overlapping cues get trimmed cleanly before the next cue starts
  const overlapClip = makeClip({
    captionOffset: 0,
    captions: [
      { id: 'b1', start: 10.5, end: 13.8, text: 'First' },
      { id: 'b2', start: 13.5, end: 16.0, text: 'Second' },
    ],
  });
  const overlapCues = buildClipSubtitleCues(overlapClip, [], 12);
  assert.equal(overlapCues[0].end, 3.48);
  assert.equal(overlapCues[1].start, 3.5);
});

test('buildClipSubtitleCues falls back to overlapping project transcript lines and preserves UTF-8', () => {
  const clip = makeClip({ captions: [] });
  const cues = buildClipSubtitleCues(
    clip,
    [
      { id: 'l1', start: 2, end: 8, text: 'Before clip' },
      { id: 'l2', start: 11, end: 14, text: 'कमाल का क्लच था! C’est incroyable' },
      { id: 'l3', start: 25, end: 30, text: 'After clip' },
    ],
    12
  );
  assert.equal(cues.length, 1);
  assert.equal(cues[0].start, 1);
  assert.equal(cues[0].end, 4);
  assert.equal(cues[0].text, 'कमाल का क्लच था! C’est incroyable');
});

test('formatSrt and formatVtt output valid subtitle blocks', () => {
  const cues = [{ start: 0.5, end: 2.25, text: 'Überraschung\nline 2' }];
  const srt = formatSrt(cues);
  assert.match(srt, /^1\n00:00:00,500 --> 00:00:02,250\nÜberraschung\nline 2\n$/);
  const vtt = formatVtt(cues);
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.500 --> 00:00:02\.250\nÜberraschung\nline 2\n$/);
});

test('formatPostCopyText and formatClipboardPostCopy include title, hook, description, and on-screen text', () => {
  const text = formatPostCopyText(makeExport(), makeClip());
  assert.match(text, /TITLE: Clutch Ace Moment/);
  assert.match(text, /LANGUAGE: Hindi/);
  assert.match(text, /HOOK:\nWait until the final second/);
  assert.match(text, /POST DESCRIPTION & HASHTAGS:\nBest clutch of the night! #valorant #shorts/);
  assert.match(text, /ON-SCREEN TEXT:\n- POV: 1v5 clutch/);

  const clipboard = formatClipboardPostCopy(makeExport(), makeClip());
  assert.equal(clipboard, 'Clutch Ace Moment\n\nBest clutch of the night! #valorant #shorts');
});
