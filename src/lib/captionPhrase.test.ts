import test from 'node:test';
import assert from 'node:assert/strict';
import type { CaptionBeat } from '../types.ts';
import {
  applyMaxWordsToCaptionBeats,
  buildLocalTitleAndCaptionOptions,
  clampCaptionMaxWords,
  formatSocialCaptionWithHashtags,
  pickFullOnScreenText,
  resolveEffectiveMaxWords,
  resolveWordSpansForBeat,
} from './captionPhrase.ts';

test('clampCaptionMaxWords enforces 1..8 bounds and handles non-finite values', () => {
  assert.equal(clampCaptionMaxWords(undefined), 4);
  assert.equal(clampCaptionMaxWords(NaN, 3), 3);
  assert.equal(clampCaptionMaxWords(0), 1);
  assert.equal(clampCaptionMaxWords(-5), 1);
  assert.equal(clampCaptionMaxWords(2.6), 3);
  assert.equal(clampCaptionMaxWords(99), 8);
});

test('resolveEffectiveMaxWords prioritizes single-word mode over slider value', () => {
  assert.equal(resolveEffectiveMaxWords('single-word', 5), 1);
  assert.equal(resolveEffectiveMaxWords('phrase', 5), 5);
  assert.equal(resolveEffectiveMaxWords('phrase', undefined), 4);
});

test('applyMaxWordsToCaptionBeats splits a 6-word beat into <= 2-word chunks preserving word timestamps & emphasis', () => {
  const beats: CaptionBeat[] = [
    {
      id: 'b1',
      start: 1.0,
      end: 4.0,
      text: 'BRO THAT WAS ACTUALLY SO CRAZY',
      emphasisWord: 'CRAZY',
      words: [
        { word: 'BRO', start: 1.0, end: 1.4 },
        { word: 'THAT', start: 1.4, end: 1.9 },
        { word: 'WAS', start: 1.9, end: 2.3 },
        { word: 'ACTUALLY', start: 2.3, end: 2.9 },
        { word: 'SO', start: 2.9, end: 3.3 },
        { word: 'CRAZY', start: 3.3, end: 4.0 },
      ],
    },
  ];

  const grouped = applyMaxWordsToCaptionBeats(beats, {
    captionMode: 'phrase',
    captionMaxWords: 2,
  });

  assert.equal(grouped.length, 3);
  assert.deepEqual(
    grouped.map((g) => g.text),
    ['BRO THAT', 'WAS ACTUALLY', 'SO CRAZY']
  );
  assert.equal(grouped[0].start, 1.0);
  assert.equal(grouped[0].end, 1.9);
  assert.equal(grouped[0].emphasisWord, undefined);
  assert.equal(grouped[2].start, 2.9);
  assert.equal(grouped[2].end, 4.0);
  assert.equal(grouped[2].emphasisWord, 'CRAZY');
  assert.equal(grouped[1].words?.length, 2);
});

test('applyMaxWordsToCaptionBeats splits beat without pre-existing words[] cleanly using weighted timing', () => {
  const beats: CaptionBeat[] = [
    {
      id: 'b_nowords',
      start: 2.0,
      end: 5.0,
      text: 'Look at how fast this moves right now',
    },
  ];

  const grouped = applyMaxWordsToCaptionBeats(beats, {
    captionMode: 'phrase',
    captionMaxWords: 3,
  });

  assert.equal(grouped.length, 3);
  for (let i = 0; i < grouped.length; i++) {
    const wordCount = grouped[i].text.split(/\s+/).length;
    assert.ok(wordCount <= 3, `chunk ${i} had ${wordCount} words`);
    assert.ok(grouped[i].end > grouped[i].start);
    if (i > 0) {
      assert.ok(grouped[i].start >= grouped[i - 1].end - 0.001);
    }
  }
  assert.equal(grouped.map((g) => g.text).join(' '), beats[0].text);
});

test('applyMaxWordsToCaptionBeats merges closely adjacent short beats when maxWords is raised', () => {
  const beats: CaptionBeat[] = [
    { id: 'c1', start: 0.5, end: 1.3, text: 'Wait for it' },
    { id: 'c2', start: 1.4, end: 2.2, text: 'right here now' },
    { id: 'c3', start: 4.5, end: 5.4, text: 'far later clip' },
  ];

  const merged = applyMaxWordsToCaptionBeats(beats, {
    captionMode: 'phrase',
    captionMaxWords: 6,
  });

  assert.equal(merged.length, 2);
  assert.equal(merged[0].text, 'Wait for it right here now');
  assert.equal(merged[0].words?.length, 6);
  assert.equal(merged[1].text, 'far later clip');
  assert.equal(merged[1].id, 'c3');
});

test('applyMaxWordsToCaptionBeats stops merge across sentence-ending punctuation and keeps unchanged beats intact', () => {
  const beats: CaptionBeat[] = [
    { id: 's1', start: 0.0, end: 1.0, text: 'Stop right there.' },
    { id: 's2', start: 1.1, end: 2.0, text: 'Listen closely.' },
  ];

  const grouped = applyMaxWordsToCaptionBeats(beats, {
    captionMode: 'phrase',
    captionMaxWords: 6,
  });

  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].id, 's1');
  assert.equal(grouped[1].id, 's2');
});

test('applyMaxWordsToCaptionBeats supports splitSingleWordBeats for dual-line & SRT when maxWords=1', () => {
  const beats: CaptionBeat[] = [
    { id: 'd1', start: 0.0, end: 1.5, text: 'ONE TWO THREE' },
  ];

  const passthrough = applyMaxWordsToCaptionBeats(beats, {
    captionMode: 'single-word',
    captionMaxWords: 1,
    splitSingleWordBeats: false,
  });
  assert.equal(passthrough.length, 1);

  const splitSingle = applyMaxWordsToCaptionBeats(beats, {
    captionMode: 'single-word',
    captionMaxWords: 1,
    splitSingleWordBeats: true,
  });
  assert.deepEqual(
    splitSingle.map((b) => b.text),
    ['ONE', 'TWO', 'THREE']
  );
  assert.equal(resolveWordSpansForBeat(splitSingle[0]).length, 1);
});

test('buildLocalTitleAndCaptionOptions generates titles, captions, and hashtags cleanly', () => {
  const options = buildLocalTitleAndCaptionOptions({
    title: 'GTA 6 Trailer Reaction',
    hook: 'Wait until you see the ending!',
    speech: 'Bro look at the water physics in Vice City',
    tone: 'viral',
    platform: 'shorts',
    includeHashtags: true,
    anglePrefix: 'Smart Hybrid',
  });

  assert.equal(options.length, 3);
  assert.ok(options[0].title.length > 5);
  assert.ok(options[0].caption.length > 10);
  assert.ok(options[0].hashtags.includes('#shorts'));

  const formatted = formatSocialCaptionWithHashtags(options[0].caption, options[0].hashtags, true);
  assert.ok(formatted.includes('#shorts'));
  assert.equal(
    formatSocialCaptionWithHashtags(options[0].caption, options[0].hashtags, false),
    options[0].caption
  );
});

test('pickFullOnScreenText upgrades weak clichés or short filler to full title-grade headlines', () => {
  const fullTitle = 'The Most Confusing Game Intro You Will Ever Watch';
  assert.equal(pickFullOnScreenText('WAIT FOR THE TWIST', fullTitle, 'hook'), fullTitle);
  assert.equal(pickFullOnScreenText('WATCH THIS', fullTitle, 'hook'), fullTitle);
  assert.equal(pickFullOnScreenText('Look closely!', fullTitle, 'hook'), fullTitle);
  assert.equal(pickFullOnScreenText('', fullTitle, 'hook'), fullTitle);

  const strongBanner = 'Why Nobody Saw This Final Moment Coming Right Here';
  assert.equal(pickFullOnScreenText(strongBanner, fullTitle, 'hook'), strongBanner);

  for (const tone of ['viral', 'curiosity', 'bold', 'educational'] as const) {
    const opts = buildLocalTitleAndCaptionOptions({
      title: fullTitle,
      hook: 'Wait until the final reveal',
      speech: 'Bro what game even starts like this',
      tone,
      platform: 'all',
      anglePrefix: 'Offline',
    });
    for (const opt of opts) {
      const words = opt.onScreenBanner.trim().split(/\s+/).filter(Boolean);
      assert.ok(words.length >= 6, `${tone} banner too short: ${opt.onScreenBanner}`);
    }
  }
});
