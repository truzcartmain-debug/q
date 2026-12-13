import type { CaptionBeat, CaptionWord } from '../types.ts';

export interface AcousticEnvelope {
  speechWindows: Array<{ start: number; end: number }>;
  vocalOnsets: number[];
  noiseFloorDb: number;
  threshDb: number;
  rmsDbs: number[];
  hasClearPauses: boolean;
}

export interface AlignedRawWord {
  word: string;
  relStart: number;
  relEnd: number;
  beatGroup: number;
  emphasisLower?: string;
}

export interface RawAlignedBeatInput {
  start?: number;
  end?: number;
  text?: string;
  emphasisWord?: string;
  words?: Array<{ word?: string; start?: number; end?: number }>;
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Calibrates adaptive speech windows & vocal onsets from 10ms PCM RMS dB frames.
 * Resistant to loud constant BGM (upper threshold clamp -4 dB instead of -21 dB).
 */
export function buildAcousticEnvelopeFromRms(
  rmsDbs: number[],
  totalDur: number,
  frameMs = 10
): AcousticEnvelope {
  const frameCount = rmsDbs.length;
  const activeDbs = rmsDbs.filter((v) => v > -90).sort((a, b) => a - b);
  const noiseFloorDb =
    activeDbs.length > 10 ? activeDbs[Math.floor(activeDbs.length * 0.15)] : -45;
  const bodyDb =
    activeDbs.length > 10 ? activeDbs[Math.floor(activeDbs.length * 0.78)] : -20;
  const p88Db =
    activeDbs.length > 10 ? activeDbs[Math.floor(activeDbs.length * 0.88)] : -16;
  const dynamicRange = Math.max(0, p88Db - noiseFloorDb);

  const calibratedFloor =
    noiseFloorDb + Math.max(4.5, Math.min(10.0, dynamicRange * 0.38));
  const bodyRel = bodyDb - 14.0;
  const threshDb =
    dynamicRange < 8
      ? clampVal(noiseFloorDb + 4.0, -52, -4)
      : clampVal(Math.min(bodyDb - 2.5, Math.max(calibratedFloor, bodyRel)), -50, -4);

  const rawActive = rmsDbs.map((db) => db >= threshDb);
  const smoothed = [...rawActive];
  let silenceRun = 0;
  for (let f = 0; f < frameCount; f++) {
    if (!smoothed[f]) {
      silenceRun++;
    } else {
      if (silenceRun > 0 && silenceRun <= 4 && f - silenceRun > 0) {
        for (let k = f - silenceRun; k < f; k++) smoothed[k] = true;
      }
      silenceRun = 0;
    }
  }

  const speechWindows: Array<{ start: number; end: number }> = [];
  let inSpeech = false;
  let winStartFrame = 0;
  for (let f = 0; f < frameCount; f++) {
    if (smoothed[f] && !inSpeech) {
      inSpeech = true;
      winStartFrame = f;
    } else if (!smoothed[f] && inSpeech) {
      inSpeech = false;
      const startSec = Number(((winStartFrame * frameMs) / 1000).toFixed(3));
      const endSec = Number(Math.min(totalDur, (f * frameMs) / 1000).toFixed(3));
      if (endSec - startSec >= 0.04) {
        speechWindows.push({ start: startSec, end: endSec });
      }
    }
  }
  if (inSpeech) {
    const startSec = Number(((winStartFrame * frameMs) / 1000).toFixed(3));
    const endSec = Number(totalDur.toFixed(3));
    if (endSec - startSec >= 0.04) {
      speechWindows.push({ start: startSec, end: endSec });
    }
  }

  const vocalOnsets: number[] = [];
  for (let f = 3; f < frameCount - 1; f++) {
    const prevMean = (rmsDbs[f - 3] + rmsDbs[f - 2] + rmsDbs[f - 1]) / 3;
    const curLevel = Math.max(rmsDbs[f], rmsDbs[f + 1]);
    if (curLevel >= threshDb + 1.0 && curLevel - prevMean >= 5.0) {
      const tSec = Number(((f * frameMs) / 1000).toFixed(3));
      if (vocalOnsets.length === 0 || tSec - vocalOnsets[vocalOnsets.length - 1] >= 0.08) {
        vocalOnsets.push(tSec);
      }
    }
  }

  const activeSpeechDur = speechWindows.reduce((acc, w) => acc + (w.end - w.start), 0);
  const speechCoverage = activeSpeechDur / Math.max(0.2, totalDur);
  const hasClearPauses =
    dynamicRange >= 8.0 &&
    speechCoverage >= 0.06 &&
    speechCoverage <= 0.92 &&
    speechWindows.length >= 1;

  return { speechWindows, vocalOnsets, noiseFloorDb, threshDb, rmsDbs, hasClearPauses };
}

export function snapTimestampToSpeechWindow(
  t: number,
  edge: 'start' | 'end',
  speechWindows: Array<{ start: number; end: number }>,
  vocalOnsets: number[] = [],
  maxSnapDist = 0.14,
  rmsDbs?: number[],
  threshDb?: number
): number {
  if (speechWindows.length === 0) return t;

  if (edge === 'start' && rmsDbs && rmsDbs.length > 5 && typeof threshDb === 'number') {
    const idx = clampVal(Math.round(t * 100), 0, rmsDbs.length - 1);
    const localPeak = Math.max(
      rmsDbs[idx],
      rmsDbs[Math.min(rmsDbs.length - 1, idx + 1)]
    );
    // If caption start sits in pre-speech silence/low-energy tail, advance cleanly to voice entry
    if (localPeak < threshDb - 0.5) {
      const maxSearchIdx = Math.min(rmsDbs.length - 1, idx + Math.round(maxSnapDist * 100));
      for (let f = idx + 1; f <= maxSearchIdx; f++) {
        if (rmsDbs[f] >= threshDb) {
          const activeT = Number((f * 0.01).toFixed(3));
          // Snap slightly forward onto crisp vocal onset burst if within 120ms of speech crossing
          const nearOnset = vocalOnsets.find(
            (on) => on >= activeT - 0.02 && on <= activeT + 0.12
          );
          return nearOnset !== undefined ? nearOnset : activeT;
        }
      }
    }
  }

  const inside = speechWindows.find((w) => t >= w.start - 0.01 && t <= w.end + 0.01);
  if (inside) {
    if (edge === 'start' && vocalOnsets.length > 0) {
      // Allow at most -30ms backward adjustment, or up to +160ms forward to lock onto real vocal attack
      let bestOnset = t;
      let bestScore = Infinity;
      for (const onset of vocalOnsets) {
        if (onset < inside.start - 0.01 || onset > inside.end) continue;
        const delta = onset - t;
        if (delta < -0.03 || delta > 0.16) continue;
        const distPenalty = delta < 0 ? Math.abs(delta) * 2.2 : delta;
        if (distPenalty < bestScore) {
          bestScore = distPenalty;
          bestOnset = onset;
        }
      }
      return bestOnset;
    }
    return t;
  }

  // t sits inside a silence gap: snap forward for start edges, back for end edges
  let bestDist = maxSnapDist;
  let snapped = t;
  for (const w of speechWindows) {
    if (edge === 'start') {
      const dForward = w.start - t;
      if (dForward > 0 && dForward <= bestDist) {
        bestDist = dForward;
        snapped = w.start;
      }
    } else {
      const dBack = t - w.end;
      if (dBack > 0 && dBack <= bestDist) {
        bestDist = dBack;
        snapped = w.end;
      }
    }
  }

  if (edge === 'start' && vocalOnsets.length > 0 && snapped > t) {
    const nearWinOnset = vocalOnsets.find((on) => on >= snapped - 0.02 && on <= snapped + 0.14);
    if (nearWinOnset !== undefined) {
      return nearWinOnset;
    }
  }
  return snapped;
}

export function hasLongSilenceBetween(
  tA: number,
  tB: number,
  speechWindows: Array<{ start: number; end: number }>,
  minGapSec = 0.25
): boolean {
  if (tB - tA < minGapSec) return false;
  for (let i = 0; i < speechWindows.length - 1; i++) {
    const gapStart = speechWindows[i].end;
    const gapEnd = speechWindows[i + 1].start;
    if (gapEnd <= tA || gapStart >= tB) continue;
    const overlap = Math.min(tB, gapEnd) - Math.max(tA, gapStart);
    if (overlap >= minGapSec) return true;
  }
  return false;
}

export function detectAndRemoveTimestampOffset(
  rawBeats: RawAlignedBeatInput[],
  offsetCandidate: number,
  dur: number
): RawAlignedBeatInput[] {
  const sampleTimes: number[] = [];
  for (const b of rawBeats) {
    if (Array.isArray(b.words)) {
      for (const w of b.words) {
        if (Number.isFinite(Number(w.start))) sampleTimes.push(Number(w.start));
        if (Number.isFinite(Number(w.end))) sampleTimes.push(Number(w.end));
      }
    }
    if (Number.isFinite(Number(b.start))) sampleTimes.push(Number(b.start));
    if (Number.isFinite(Number(b.end))) sampleTimes.push(Number(b.end));
  }
  if (sampleTimes.length === 0) return rawBeats;

  const maxTime = Math.max(...sampleTimes);
  const minTime = Math.min(...sampleTimes);
  const scaleFactor = maxTime > Math.max(45, dur * 12) ? 0.001 : 1;
  const scaledMin = minTime * scaleFactor;
  const scaledMax = maxTime * scaleFactor;
  const subOffset =
    offsetCandidate > 1.2 &&
    scaledMin >= offsetCandidate - 0.5 &&
    scaledMax <= offsetCandidate + dur + 1.0 &&
    scaledMax > dur + 0.5
      ? offsetCandidate
      : 0;

  if (scaleFactor === 1 && subOffset === 0) return rawBeats;

  return rawBeats.map((b) => ({
    ...b,
    start: Number.isFinite(Number(b.start)) ? Number(b.start) * scaleFactor - subOffset : b.start,
    end: Number.isFinite(Number(b.end)) ? Number(b.end) * scaleFactor - subOffset : b.end,
    words: Array.isArray(b.words)
      ? b.words.map((w) => ({
          ...w,
          start: Number.isFinite(Number(w.start)) ? Number(w.start) * scaleFactor - subOffset : w.start,
          end: Number.isFinite(Number(w.end)) ? Number(w.end) * scaleFactor - subOffset : w.end,
        }))
      : b.words,
  }));
}

/**
 * Optimizes global timing offset of word spans against measured 10ms RMS envelope.
 * Explicitly penalizes shifting captions earlier into pre-speech silence (earlyLead).
 */
export function optimizeWordsToAcousticEnvelope(
  words: AlignedRawWord[],
  envelope: AcousticEnvelope | undefined,
  dur: number
): AlignedRawWord[] {
  if (!envelope || !envelope.hasClearPauses || envelope.rmsDbs.length < 25 || words.length === 0) {
    return words;
  }
  const { rmsDbs, threshDb, vocalOnsets } = envelope;
  const frameCount = rmsDbs.length;

  // Center scoring at threshDb so ambient noise/BGM below threshold scores negatively
  const frameScores = rmsDbs.map((db) => clampVal((db - threshDb) / 8, -0.85, 1.0));

  const evaluateShift = (delta: number): { score: number; earlyLeads: number } => {
    let scoreSum = 0;
    let totalFrames = 0;
    let onsetHits = 0;
    let earlyLeads = 0;

    for (const w of words) {
      const s = clampVal(w.relStart + delta, 0, dur);
      const e = clampVal(w.relEnd + delta, 0, dur);
      if (e - s < 0.03) {
        scoreSum -= 0.45;
        totalFrames += 1;
        continue;
      }
      const fStart = clampVal(Math.floor(s * 100), 0, frameCount - 1);
      const fEnd = clampVal(Math.ceil(e * 100), fStart + 1, frameCount);
      for (let f = fStart; f < fEnd; f++) {
        scoreSum += frameScores[f];
        totalFrames++;
      }

      // Check whether word start anticipates active voice (caption lands in silence before vocal spike)
      const startPeak = Math.max(
        rmsDbs[fStart],
        rmsDbs[Math.min(frameCount - 1, fStart + 1)]
      );
      if (startPeak < threshDb - 0.5) {
        let jumpsToVoiceSoon = false;
        const lookAheadEnd = Math.min(frameCount - 1, fStart + 20);
        for (let f = fStart + 2; f <= lookAheadEnd; f++) {
          if (rmsDbs[f] >= threshDb + 1.0) {
            jumpsToVoiceSoon = true;
            break;
          }
        }
        if (jumpsToVoiceSoon) {
          earlyLeads++;
        }
      }

      if (vocalOnsets.some((on) => Math.abs(on - s) <= 0.045)) {
        onsetHits++;
      }
    }

    if (totalFrames === 0) return { score: -1, earlyLeads: words.length };
    const earlyPenalty = 0.24 * (earlyLeads / words.length);
    const shiftReg = delta < 0 ? 0.08 * Math.abs(delta) : 0.03 * Math.abs(delta);
    const score =
      scoreSum / totalFrames + 0.1 * (onsetHits / words.length) - earlyPenalty - shiftReg;
    return { score, earlyLeads };
  };

  const zeroEval = evaluateShift(0);
  let bestDelta = 0;
  let bestScore = zeroEval.score;

  // Bounded negative range (-0.44s) vs full positive forward-sync range (+0.90s)
  for (let d = -0.44; d <= 0.901; d += 0.02) {
    const ev = evaluateShift(d);
    // Never shift earlier if it increases early-lead anticipation
    if (d < -0.02 && ev.earlyLeads > zeroEval.earlyLeads) {
      continue;
    }
    if (ev.score > bestScore) {
      bestScore = ev.score;
      bestDelta = d;
    }
  }

  if (Math.abs(bestDelta) >= 0.04 && bestScore > zeroEval.score + 0.035) {
    return words.map((w) => {
      const ns = clampVal(w.relStart + bestDelta, 0, Math.max(0, dur - 0.05));
      const ne = clampVal(w.relEnd + bestDelta, ns + 0.05, dur);
      return {
        ...w,
        relStart: Number(ns.toFixed(3)),
        relEnd: Number(ne.toFixed(3)),
      };
    });
  }
  return words;
}

/**
 * Anchors LLM-segmented beats (with emphasisWords/punctuation/grouping) onto measured
 * Whisper verbose_json word timestamps when word sequences match reliably.
 */
export function applyWhisperWordAnchors(
  rawBeats: RawAlignedBeatInput[],
  whisperWords: Array<{ word: string; start: number; end: number }>
): RawAlignedBeatInput[] {
  if (!Array.isArray(rawBeats) || rawBeats.length === 0 || !Array.isArray(whisperWords) || whisperWords.length === 0) {
    return rawBeats;
  }

  const normalizeTok = (s: string) => s.toLowerCase().replace(/[^a-z0-9']/gi, '');
  const flatAiTokens: string[] = [];
  for (const b of rawBeats) {
    const toks = String(b.text || '').trim().split(/\s+/).filter(Boolean);
    for (const t of toks) flatAiTokens.push(t);
  }
  if (flatAiTokens.length === 0) return rawBeats;

  // Check compatibility ratio between AI tokens and Whisper words
  const ratio = flatAiTokens.length / whisperWords.length;
  if (ratio < 0.72 || ratio > 1.38) {
    return rawBeats;
  }

  let exactMatches = 0;
  const minLen = Math.min(flatAiTokens.length, whisperWords.length);
  if (flatAiTokens.length === whisperWords.length) {
    for (let i = 0; i < minLen; i++) {
      if (normalizeTok(flatAiTokens[i]) === normalizeTok(whisperWords[i].word)) {
        exactMatches++;
      }
    }
  }

  // Direct 1:1 anchoring when counts match or fuzzy monotonic alignment when token punctuation differs
  const anchoredPerBeat: RawAlignedBeatInput[] = [];
  if (flatAiTokens.length === whisperWords.length && exactMatches >= Math.floor(minLen * 0.65)) {
    let cursor = 0;
    for (const b of rawBeats) {
      const toks = String(b.text || '').trim().split(/\s+/).filter(Boolean);
      if (toks.length === 0) continue;
      const mappedWords = toks.map((tok) => {
        const ww = whisperWords[cursor++];
        return {
          word: tok,
          start: ww.start,
          end: Math.max(ww.start + 0.05, ww.end),
        };
      });
      anchoredPerBeat.push({
        ...b,
        start: mappedWords[0].start,
        end: mappedWords[mappedWords.length - 1].end,
        words: mappedWords,
      });
    }
    return anchoredPerBeat;
  }

  // Greedy lookahead match within +/-3 tokens so hyphenated/split words align cleanly without drift
  let wCursor = 0;
  for (const b of rawBeats) {
    const toks = String(b.text || '').trim().split(/\s+/).filter(Boolean);
    if (toks.length === 0) continue;
    const mappedWords: Array<{ word: string; start: number; end: number }> = [];
    for (let tIdx = 0; tIdx < toks.length; tIdx++) {
      const norm = normalizeTok(toks[tIdx]);
      let matchedIdx = -1;
      for (let probe = wCursor; probe < Math.min(whisperWords.length, wCursor + 4); probe++) {
        const wNorm = normalizeTok(whisperWords[probe].word);
        if (norm && wNorm && (norm === wNorm || wNorm.includes(norm) || norm.includes(wNorm))) {
          matchedIdx = probe;
          break;
        }
      }
      if (matchedIdx >= 0) {
        const ww = whisperWords[matchedIdx];
        mappedWords.push({
          word: toks[tIdx],
          start: ww.start,
          end: Math.max(ww.start + 0.05, ww.end),
        });
        wCursor = matchedIdx + 1;
      } else if (Array.isArray(b.words) && b.words[tIdx] && Number.isFinite(Number(b.words[tIdx].start))) {
        const s = Number(b.words[tIdx].start);
        const e = Math.max(s + 0.05, Number(b.words[tIdx].end) || s + 0.15);
        mappedWords.push({ word: toks[tIdx], start: s, end: e });
      }
    }
    if (mappedWords.length === toks.length) {
      anchoredPerBeat.push({
        ...b,
        start: mappedWords[0].start,
        end: mappedWords[mappedWords.length - 1].end,
        words: mappedWords,
      });
    } else {
      anchoredPerBeat.push(b);
    }
  }
  return anchoredPerBeat;
}

export function normalizeAlignedBeats(
  rawBeatsInput: RawAlignedBeatInput[],
  speechWindows: Array<{ start: number; end: number }>,
  vocalOnsets: number[],
  clipStartTime: number,
  dur: number,
  envelope?: AcousticEnvelope
): CaptionBeat[] {
  const rawBeats = detectAndRemoveTimestampOffset(rawBeatsInput, clipStartTime, dur);
  const canSnapSilence = envelope ? envelope.hasClearPauses : speechWindows.length > 1;

  const rawWordsFlat: AlignedRawWord[] = [];
  let parseCursor = 0;

  for (let bIdx = 0; bIdx < rawBeats.length; bIdx++) {
    const b = rawBeats[bIdx];
    const textStr = String(b.text || '').trim();
    const rawTextTokens = textStr.split(/\s+/).filter(Boolean);
    const rawWords = Array.isArray(b.words)
      ? b.words
          .map((w) => ({
            word: String(w.word || '').trim(),
            start: Number(w.start),
            end: Number(w.end),
          }))
          .filter((w) => w.word.length > 0 && Number.isFinite(w.start) && Number.isFinite(w.end))
      : [];

    if (rawWords.length === 0 && rawTextTokens.length === 0) continue;

    let wordEntries: Array<{ word: string; start: number; end: number }>;
    if (rawWords.length > 0) {
      if (rawWords.length === rawTextTokens.length && rawTextTokens.length > 0) {
        wordEntries = rawWords.map((rw, idx) => ({
          word: rawTextTokens[idx],
          start: rw.start,
          end: rw.end,
        }));
      } else {
        wordEntries = rawWords;
      }
    } else {
      const bRelStart = clampVal(Number(b.start) || parseCursor, 0, Math.max(0, dur - 0.1));
      const bRelEnd = clampVal(Number(b.end) || bRelStart + 1.0, bRelStart + 0.1, dur);
      const span = bRelEnd - bRelStart;
      const weights = rawTextTokens.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, '').length) + 1.5);
      const totalWeight = Math.max(1, weights.reduce((s, v) => s + v, 0));
      let c = bRelStart;
      wordEntries = rawTextTokens.map((token, idx) => {
        const wDur = idx === rawTextTokens.length - 1 ? bRelEnd - c : (weights[idx] / totalWeight) * span;
        const wEnd = Math.min(dur, Math.max(c + 0.05, c + wDur));
        const item = { word: token, start: c, end: wEnd };
        c = wEnd;
        return item;
      });
    }

    const emphLower = b.emphasisWord ? String(b.emphasisWord).trim().toLowerCase() : undefined;
    for (const entry of wordEntries) {
      const s = clampVal(entry.start, 0, Math.max(0, dur - 0.05));
      const e = clampVal(entry.end, s + 0.05, dur);
      rawWordsFlat.push({
        word: entry.word,
        relStart: s,
        relEnd: e,
        beatGroup: bIdx,
        emphasisLower: emphLower,
      });
      parseCursor = Math.max(parseCursor, e);
    }
  }

  if (rawWordsFlat.length === 0) return [];

  const shiftedWords = optimizeWordsToAcousticEnvelope(rawWordsFlat, envelope, dur);

  const flatWords: AlignedRawWord[] = [];
  let globalRelCursor = 0;

  for (let i = 0; i < shiftedWords.length; i++) {
    const entry = shiftedWords[i];
    let rawStart = clampVal(entry.relStart, 0, Math.max(0, dur - 0.05));
    let rawEnd = clampVal(entry.relEnd, rawStart + 0.05, dur);

    if (canSnapSilence) {
      rawStart = clampVal(
        snapTimestampToSpeechWindow(
          rawStart,
          'start',
          speechWindows,
          vocalOnsets,
          0.42,
          envelope?.rmsDbs,
          envelope?.threshDb
        ),
        0,
        Math.max(0, dur - 0.05)
      );
      rawEnd = clampVal(
        snapTimestampToSpeechWindow(rawEnd, 'end', speechWindows, vocalOnsets, 0.28),
        rawStart + 0.05,
        dur
      );

      if (hasLongSilenceBetween(rawStart, rawEnd, speechWindows, 0.28)) {
        const hostWin = speechWindows.find((w) => rawStart >= w.start - 0.05 && rawStart <= w.end + 0.05);
        if (hostWin && hostWin.end >= rawStart + 0.06) {
          rawEnd = Math.min(rawEnd, hostWin.end);
        }
      }
    }

    if (rawStart < globalRelCursor && flatWords.length > 0) {
      const prevWord = flatWords[flatWords.length - 1];
      if (rawStart > prevWord.relStart + 0.05) {
        const splitPoint = clampVal((prevWord.relEnd + rawStart) / 2, prevWord.relStart + 0.05, rawStart + 0.04);
        if (splitPoint < prevWord.relEnd) {
          prevWord.relEnd = Number(splitPoint.toFixed(3));
          globalRelCursor = prevWord.relEnd;
        }
      }
    }

    const relStart = Number(Math.max(globalRelCursor, rawStart).toFixed(3));
    const relEnd = Number(Math.min(dur, Math.max(relStart + 0.05, rawEnd)).toFixed(3));
    if (relEnd - relStart < 0.04) continue;

    flatWords.push({
      word: entry.word,
      relStart,
      relEnd,
      beatGroup: entry.beatGroup,
      emphasisLower: entry.emphasisLower,
    });
    globalRelCursor = relEnd;
  }

  if (flatWords.length === 0) return [];

  const groups: Array<typeof flatWords> = [];
  let currentGroup: typeof flatWords = [flatWords[0]];
  for (let i = 1; i < flatWords.length; i++) {
    const prev = flatWords[i - 1];
    const curr = flatWords[i];
    const acousticPause =
      curr.relStart - prev.relEnd >= 0.26 ||
      (canSnapSilence && hasLongSilenceBetween(prev.relEnd, curr.relStart, speechWindows, 0.24));
    const beatCharLen =
      currentGroup.map((w) => w.word).join(' ').length + 1 + curr.word.length;

    if (
      curr.beatGroup !== prev.beatGroup ||
      acousticPause ||
      (currentGroup.length >= 4 && beatCharLen > 24)
    ) {
      groups.push(currentGroup);
      currentGroup = [curr];
    } else {
      currentGroup.push(curr);
    }
  }
  if (currentGroup.length > 0) groups.push(currentGroup);

  const baseId = Date.now();
  return groups.map((grp, idx) => {
    const words: CaptionWord[] = grp.map((g) => ({
      word: g.word,
      start: Number((clipStartTime + g.relStart).toFixed(3)),
      end: Number((clipStartTime + g.relEnd).toFixed(3)),
    }));
    const rawEmph = grp.find((g) => g.emphasisLower)?.emphasisLower;
    const matchedEmph = rawEmph
      ? grp.find((g) => {
          const cw = g.word.replace(/[^a-z0-9']/gi, '').toLowerCase();
          return cw === rawEmph || g.word.toLowerCase().includes(rawEmph);
        })?.word
      : undefined;

    return {
      id: `cap_${baseId}_${idx}`,
      start: words[0].start,
      end: words[words.length - 1].end,
      text: grp.map((g) => g.word).join(' '),
      emphasisWord: matchedEmph ? matchedEmph.replace(/[.,!?;:]+$/, '') : undefined,
      words,
    };
  });
}
