import type { CaptionBeat } from '../types.ts';

const PROFANITY_REGEX =
  /\b(f+u+c+k+(?:ing|ed|er|ers|in|s)?|f+\*+(?:ing|ed|er|in)?|s+h+i+t+(?:ting|ty|s|ted)?|s+h+\*+t+|b+i+t+c+h+(?:es|ing|ed|y)?|m+o+t+h+e+r+f+u+c+k+(?:er|ers|ing)?|a+s+s+h+o+l+e+s?|n+i+g+g+(?:a|as|er|ers)|c+u+n+t+s?|d+i+c+k+(?:s|head)?|p+u+s+s+y|w+h+o+r+e+s?|s+l+u+t+s?|m+f+)\b/gi;

export function containsProfanity(text: string): boolean {
  if (!text) return false;
  PROFANITY_REGEX.lastIndex = 0;
  return PROFANITY_REGEX.test(text);
}

export function maskProfanityWord(word: string): string {
  if (!word) return word;
  PROFANITY_REGEX.lastIndex = 0;
  return word.replace(PROFANITY_REGEX, (match) => {
    if (match.length <= 2) return match[0] + '*';
    return match[0] + '*'.repeat(Math.min(4, match.length - 1));
  });
}

export function maskProfanityText(text: string): string {
  if (!text) return text;
  PROFANITY_REGEX.lastIndex = 0;
  return text.replace(PROFANITY_REGEX, (match) => {
    if (match.length <= 2) return match[0] + '*';
    return match[0] + '*'.repeat(Math.min(4, match.length - 1));
  });
}

export interface ProfanityAudioRange {
  start: number; // clip-relative seconds
  end: number;   // clip-relative seconds
  word: string;
}

/**
 * Finds clip-relative [start, end] time ranges for profanity words using exact word timings
 * or proportional estimation within each CaptionBeat.
 */
export function findProfanityAudioRanges(
  captions: CaptionBeat[] | undefined,
  clipStart: number,
  clipEnd: number
): ProfanityAudioRange[] {
  if (!Array.isArray(captions) || captions.length === 0) return [];
  const clipDur = Math.max(0.2, clipEnd - clipStart);
  const rawRanges: ProfanityAudioRange[] = [];

  for (const beat of captions) {
    if (!beat || !beat.text) continue;
    if (beat.end <= clipStart || beat.start >= clipEnd) continue;

    if (Array.isArray(beat.words) && beat.words.length > 0) {
      for (const w of beat.words) {
        if (!w?.word || !containsProfanity(w.word)) continue;
        const s = Math.max(0, w.start - clipStart - 0.03);
        const e = Math.min(clipDur, Math.max(s + 0.16, w.end - clipStart + 0.04));
        if (e > s + 0.05) {
          rawRanges.push({
            start: Number(s.toFixed(3)),
            end: Number(e.toFixed(3)),
            word: w.word,
          });
        }
      }
      continue;
    }

    const tokens = beat.text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const beatDur = Math.max(0.2, beat.end - beat.start);
    const step = beatDur / tokens.length;

    tokens.forEach((tok, idx) => {
      if (!containsProfanity(tok)) return;
      const absS = beat.start + idx * step;
      const absE = absS + Math.max(0.2, Math.min(0.42, step));
      const s = Math.max(0, absS - clipStart - 0.02);
      const e = Math.min(clipDur, Math.max(s + 0.18, absE - clipStart + 0.03));
      if (e > s + 0.05) {
        rawRanges.push({
          start: Number(s.toFixed(3)),
          end: Number(e.toFixed(3)),
          word: tok,
        });
      }
    });
  }

  if (rawRanges.length <= 1) return rawRanges;
  rawRanges.sort((a, b) => a.start - b.start);
  const merged: ProfanityAudioRange[] = [rawRanges[0]];
  for (let i = 1; i < rawRanges.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = rawRanges[i];
    if (cur.start <= prev.end + 0.06) {
      prev.end = Math.max(prev.end, cur.end);
    } else {
      merged.push(cur);
    }
  }
  return merged.slice(0, 20);
}
