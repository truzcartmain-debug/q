import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWhisperWordAnchors,
  buildAcousticEnvelopeFromRms,
  optimizeWordsToAcousticEnvelope,
  snapTimestampToSpeechWindow,
} from './acousticAlignment.ts';

describe('acousticAlignment anti-early-caption guarantees', () => {
  it('calibrates threshDb above -21 dB on loud BGM clips so pre-speech music is not marked as speech', () => {
    // 3.0s clip at 10ms per frame (300 frames):
    // 0.00s - 0.90s: loud BGM (~ -21 dB)
    // 0.90s - 2.40s: active voice (~ -10 dB)
    // 2.40s - 3.00s: BGM tail (~ -21 dB)
    const rmsDbs: number[] = [];
    for (let f = 0; f < 300; f++) {
      if (f >= 90 && f < 240) {
        rmsDbs.push(-10.0);
      } else {
        rmsDbs.push(-21.0);
      }
    }

    const env = buildAcousticEnvelopeFromRms(rmsDbs, 3.0, 10);
    assert.ok(env.threshDb > -21.0, `expected threshDb > -21.0, got ${env.threshDb}`);
    assert.ok(env.speechWindows.length >= 1);
    assert.ok(
      env.speechWindows[0].start >= 0.85,
      `expected first speech window >= 0.85s, got ${env.speechWindows[0].start}`
    );
    assert.equal(env.hasClearPauses, true);
  });

  it('pushes early-biased captions forward onto voice rather than shifting earlier into silence', () => {
    // 3.0s audio: silence/BGM (-28 dB) until 1.00s, speech (-10 dB) from 1.00s to 2.60s
    const rmsDbs: number[] = [];
    for (let f = 0; f < 300; f++) {
      rmsDbs.push(f >= 100 && f < 260 ? -10.0 : -28.0);
    }
    const env = buildAcousticEnvelopeFromRms(rmsDbs, 3.0, 10);

    // Captions generated ~0.40s too early (0.60s..2.20s instead of 1.00s..2.60s)
    const earlyWords = [
      { word: 'HELLO', relStart: 0.6, relEnd: 1.0, beatGroup: 0 },
      { word: 'WORLD', relStart: 1.0, relEnd: 1.5, beatGroup: 0 },
      { word: 'NOW', relStart: 1.5, relEnd: 2.2, beatGroup: 0 },
    ];

    const optimized = optimizeWordsToAcousticEnvelope(earlyWords, env, 3.0);
    assert.ok(
      optimized[0].relStart >= 0.9,
      `expected optimized first word >= 0.90s, got ${optimized[0].relStart}`
    );
  });

  it('advances a word start sitting in pre-speech silence onto active speech / vocal onset', () => {
    const rmsDbs = new Array(200).fill(-30);
    for (let f = 50; f < 140; f++) rmsDbs[f] = -10;
    const env = buildAcousticEnvelopeFromRms(rmsDbs, 2.0, 10);

    // Start timestamp sits at 0.40s (100ms before speech starts at 0.50s)
    const snapped = snapTimestampToSpeechWindow(
      0.4,
      'start',
      env.speechWindows,
      env.vocalOnsets,
      0.3,
      env.rmsDbs,
      env.threshDb
    );
    assert.ok(snapped >= 0.48, `expected snapped start >= 0.48s, got ${snapped}`);
  });

  it('anchors LLM beats cleanly onto measured Whisper word timestamps', () => {
    const aiBeats = [
      {
        start: 0.1,
        end: 1.0,
        text: 'LOOK AT THIS',
        emphasisWord: 'THIS',
        words: [
          { word: 'LOOK', start: 0.1, end: 0.3 },
          { word: 'AT', start: 0.3, end: 0.5 },
          { word: 'THIS', start: 0.5, end: 1.0 },
        ],
      },
    ];
    const whisperWords = [
      { word: 'Look', start: 0.62, end: 0.88 },
      { word: 'at', start: 0.9, end: 1.04 },
      { word: 'this', start: 1.08, end: 1.45 },
    ];

    const anchored = applyWhisperWordAnchors(aiBeats, whisperWords);
    assert.equal(anchored.length, 1);
    assert.equal(anchored[0].start, 0.62);
    assert.equal(anchored[0].end, 1.45);
    assert.equal(anchored[0].words?.[0].start, 0.62);
    assert.equal(anchored[0].words?.[2].start, 1.08);
  });
});
