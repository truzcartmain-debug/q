import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContextAwareRelatableFallback,
  isGenericClickbaitText,
  normalizeRelatableOverlayText,
  pickBestMomentWindows,
  sanitizeRelatableOnScreenTexts,
} from './relatableOnScreenText.ts';
import type { CaptionBeat } from '../types.ts';

const SAMPLE_CAPTIONS: CaptionBeat[] = [
  { id: 'c1', start: 10.2, end: 12.6, text: 'I literally told myself one more game before bed' },
  { id: 'c2', start: 13.0, end: 16.4, text: 'And now my heart rate is 180 in the final lobby' },
  { id: 'c3', start: 17.0, end: 20.8, text: 'Wait why did I actually miss that easy shot' },
  { id: 'c4', start: 21.4, end: 24.5, text: 'Everyone in voice chat went completely silent' },
];

test('isGenericClickbaitText flags generic clickbait and allows natural relatable POV lines', () => {
  assert.equal(isGenericClickbaitText('WAIT FOR THE ENDING'), true);
  assert.equal(isGenericClickbaitText('Watch till the end!'), true);
  assert.equal(isGenericClickbaitText("You won't believe what happened"), true);
  assert.equal(isGenericClickbaitText('SHOCKING MOMENT'), true);
  assert.equal(isGenericClickbaitText('KEY MOMENT'), true);
  assert.equal(isGenericClickbaitText(''), true);

  assert.equal(isGenericClickbaitText('POV: locking in after saying one more game'), false);
  assert.equal(isGenericClickbaitText('Me pretending I meant to do that'), false);
  assert.equal(isGenericClickbaitText('Why is this literally every group chat'), false);
});

test('normalizeRelatableOverlayText converts shouting caps into natural conversational text and caps length', () => {
  assert.equal(
    normalizeRelatableOverlayText('POV: ME LOCKING IN AT 2AM LIKE MY LIFE DEPENDS ON IT'),
    'POV: me locking in at 2AM like my life depends'
  );
  assert.equal(
    normalizeRelatableOverlayText('"Wait for it: why did that just happen???"'),
    'Why did that just happen?'
  );
  assert.equal(
    normalizeRelatableOverlayText('Me pretending everything went smoothly!!!'),
    'Me pretending everything went smoothly!'
  );
});

test('pickBestMomentWindows aligns windows strictly within clip bounds without overlapping', () => {
  const windows = pickBestMomentWindows({
    startTime: 10,
    endTime: 25,
    captions: SAMPLE_CAPTIONS,
    preferredCount: 2,
  });

  assert.equal(windows.length, 2);
  for (let i = 0; i < windows.length; i++) {
    assert.ok(windows[i].start >= 10);
    assert.ok(windows[i].end <= 25);
    assert.ok(windows[i].end - windows[i].start >= 1.5);
    if (i > 0) {
      assert.ok(windows[i].start >= windows[i - 1].end);
    }
  }
});

test('sanitizeRelatableOnScreenTexts removes clickbait, verbatim caption copies, and overlapping bounds', () => {
  const sanitized = sanitizeRelatableOnScreenTexts(
    [
      { text: 'WAIT FOR THE ENDING', start: 0, end: 4 },
      { text: 'Wait why did I actually miss that easy shot', start: 1, end: 5 },
      { text: 'POV: SAYING ONE MORE GAME TWO HOURS AGO', start: 0.4, end: 4.5 },
      { text: 'That silent voice chat moment hit too hard', start: 3.0, end: 9.0 },
    ],
    {
      startTime: 10,
      endTime: 25,
      title: 'Late Night Ranked Panic',
      category: 'Gaming',
      captions: SAMPLE_CAPTIONS,
    },
    { timestampsAreRelativeToZero: true }
  );

  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].text, 'POV: saying one more game two hours ago');
  assert.equal(sanitized[0].start, 10);
  assert.ok(sanitized[0].end <= 25);
});

test('sanitizeRelatableOnScreenTexts falls back to context-aware non-clickbait text when AI returns only clickbait', () => {
  const fallback = sanitizeRelatableOnScreenTexts(
    [
      { text: 'WATCH TILL THE END', start: 0, end: 4 },
      { text: 'SHOCKING ENDING', start: 4, end: 8 },
    ],
    {
      startTime: 10,
      endTime: 25,
      title: 'Ranked Panic',
      category: 'Gaming',
      reason: 'Streamer panics in final lobby after missing a clutch',
      captions: SAMPLE_CAPTIONS,
    },
    { timestampsAreRelativeToZero: true }
  );

  assert.ok(fallback.length >= 1);
  for (const item of fallback) {
    assert.equal(isGenericClickbaitText(item.text), false);
    assert.ok(item.start >= 10 && item.end <= 25);
  }
});

test('buildContextAwareRelatableFallback derives distinct context-relevant lines for coding vs gaming vs empty captions', () => {
  const codingItems = buildContextAwareRelatableFallback({
    startTime: 0,
    endTime: 18,
    title: 'Production Deploy Bug',
    reason: 'Developer finds a subtle deploy bug right before logging off',
    captions: [
      { id: 'd1', start: 1, end: 4, text: 'Let me push one quick five minute fix before dinner' },
      { id: 'd2', start: 9, end: 13, text: 'Wait why did the entire build fail right now' },
    ],
  });
  assert.ok(codingItems.length >= 1);
  assert.ok(codingItems.some((item) => /fix|brain|logging off/i.test(item.text)));
  assert.equal(isGenericClickbaitText(codingItems[0].text), false);

  const emptyCapItems = buildContextAwareRelatableFallback({
    startTime: 5,
    endTime: 15,
    title: 'Morning Coffee Struggle',
    captions: [],
  });
  assert.equal(emptyCapItems.length, 1);
  assert.equal(isGenericClickbaitText(emptyCapItems[0].text), false);
  assert.ok(emptyCapItems[0].start >= 5 && emptyCapItems[0].end <= 15);
});

test('continuous relatable mode covers the entire clip with varied lines and no blank gaps', () => {
  const continuous = buildContextAwareRelatableFallback(
    {
      startTime: 10,
      endTime: 26,
      title: 'Late Night Ranked Panic',
      category: 'Gaming',
      captions: SAMPLE_CAPTIONS,
    },
    { continuous: true }
  );
  assert.ok(continuous.length >= 3);
  assert.equal(continuous[0].start, 10);
  assert.equal(continuous[continuous.length - 1].end, 26);

  const uniqueTexts = new Set(continuous.map((i) => i.text.toLowerCase()));
  assert.equal(uniqueTexts.size, continuous.length);

  for (let i = 1; i < continuous.length; i++) {
    assert.ok(Math.abs(continuous[i].start - continuous[i - 1].end) <= 0.05);
  }
});

