import type { CaptionBeat, ClipCandidate } from '../types.ts';
import { applyMaxWordsToCaptionBeats } from '../lib/captionPhrase.ts';

export function normalizeUnitMixRatio(raw: unknown, fallback = 0): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return Math.max(0, Math.min(1, fallback));
  }
  const scaled = raw > 1 ? raw / 100 : raw;
  return Math.max(0, Math.min(1, scaled));
}

export function computeAssCaptionBoxStyle(opts: {
  style: string;
  captionBgEnabled?: boolean;
  captionBgOpacity?: number;
  scaleFactor: number;
}): {
  outlineColor: string;
  backColor: string;
  borderStyle: number;
  outline: number;
  shadow: number;
} | null {
  if (!opts.captionBgEnabled) return null;
  if (opts.style === 'clean' || opts.style === 'serif' || opts.style === 'none') return null;
  const opacity = Math.max(0.15, Math.min(1, normalizeUnitMixRatio(opts.captionBgOpacity, 0.72)));
  const alphaHex = Math.round((1 - opacity) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  const scale = Number.isFinite(opts.scaleFactor) && opts.scaleFactor > 0 ? opts.scaleFactor : 1;
  return {
    // rgba(9, 13, 17, opacity) -> ASS &HAA110D09 (BGR)
    outlineColor: `&H${alphaHex}110D09`,
    backColor: '&H00000000',
    borderStyle: 3,
    outline: Math.max(8, Math.round(14 * scale)),
    shadow: 0,
  };
}

export function formatTimecode(seconds: number, showTenths = false): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  const base = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return showTenths ? `${base}.${tenths}` : base;
}

export function formatDurationLabel(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function formatRelativeTimeLabel(
  isoOrMs?: string | number | null,
  nowMs = Date.now()
): string {
  if (isoOrMs === undefined || isoOrMs === null || isoOrMs === '') return 'Saved';
  const ts = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ts)) return 'Saved';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMonth = Math.floor(diffDay / 30);
  return `${diffMonth}mo ago`;
}

export function snapTimeToStep(
  rawSec: number,
  stepSec = 0.25,
  minSec = 0,
  maxSec = Number.POSITIVE_INFINITY
): number {
  const safeStep = stepSec > 0 ? stepSec : 0.25;
  const snapped = Math.round(rawSec / safeStep) * safeStep;
  const clamped = Math.max(minSec, Math.min(maxSec, snapped));
  return Number(clamped.toFixed(2));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function getScoreLabel(score: number): { label: string; textClass: string; barClass: string } {
  if (score >= 88) {
    return { label: 'High Viral', textClass: 'text-emerald-400', barClass: 'bg-emerald-500' };
  }
  if (score >= 75) {
    return { label: 'Strong', textClass: 'text-violet-300', barClass: 'bg-violet-500' };
  }
  return { label: 'Solid', textClass: 'text-slate-400', barClass: 'bg-slate-500' };
}

export function getHookScoreTone(score: number): {
  label: string;
  isPriority: boolean;
  textClass: string;
  barClass: string;
} {
  if (score > 80) {
    return {
      label: 'Priority 80+',
      isPriority: true,
      textClass: 'text-emerald-400',
      barClass: 'bg-emerald-500',
    };
  }
  if (score >= 65) {
    return {
      label: 'Moderate',
      isPriority: false,
      textClass: 'text-violet-300',
      barClass: 'bg-violet-500',
    };
  }
  return {
    label: 'Weak Hook',
    isPriority: false,
    textClass: 'text-amber-400',
    barClass: 'bg-amber-500',
  };
}

function formatSrtTime(sec: number): string {
  const s = Math.max(0, sec);
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtString(captions: CaptionBeat[], clipStart: number, clipEnd: number): string {
  const valid = captions.filter((c) => c.end > clipStart && c.start < clipEnd && c.text.trim().length > 0);
  return valid
    .map((beat, idx) => {
      const start = Math.max(0, beat.start - clipStart);
      const end = Math.min(clipEnd - clipStart, beat.end - clipStart);
      return `${idx + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(Math.max(start + 0.1, end))}\n${beat.text.trim()}\n`;
    })
    .join('\n');
}

export function downloadSrtFile(clip: ClipCandidate) {
  const effectiveCaptions = applyMaxWordsToCaptionBeats(clip.captions, {
    captionMode: clip.captionMode,
    captionMaxWords: clip.captionMaxWords,
    splitSingleWordBeats: true,
  });
  const srt = buildSrtString(effectiveCaptions, clip.startTime, clip.endTime);
  const blob = new Blob([srt || '1\n00:00:00,000 --> 00:00:02,000\nNo captions\n'], {
    type: 'text/plain;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug =
    clip.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'clip';
  a.href = url;
  a.download = `${slug}.srt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseSubtitleTimestamp(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(s)) {
      return h * 3600 + m * 60 + s;
    }
  } else if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if (Number.isFinite(m) && Number.isFinite(s)) {
      return m * 60 + s;
    }
  } else if (parts.length === 1) {
    const s = Number(parts[0]);
    if (Number.isFinite(s)) return s;
  }
  return null;
}

function buildWeightedWordTimings(text: string, start: number, end: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const dur = Math.max(0.08, end - start);
  const weights = words.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, '').length) + 1.5);
  const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));
  let cursor = start;
  return words.map((word, i) => {
    const span = i === words.length - 1 ? Math.max(0.04, end - cursor) : (weights[i] / totalWeight) * dur;
    const wEnd = Math.min(end, Math.max(cursor + 0.04, cursor + span));
    const item = {
      word,
      start: Number(cursor.toFixed(3)),
      end: Number(wEnd.toFixed(3)),
    };
    cursor = wEnd;
    return item;
  });
}

export type SubtitleUploadTimingMode = 'auto' | 'clip' | 'video' | 'fit';

export interface RawSubtitleCue {
  start: number;
  end: number;
  text: string;
}

export function parseRawSubtitleCues(content: string, fallbackDurationSec = 30): RawSubtitleCue[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    throw new Error('Subtitle file is empty.');
  }

  const rawCues: RawSubtitleCue[] = [];

  // 1. Check ASS/SSA Dialogue lines
  const assLines = normalized.split('\n').filter((l) => /^Dialogue:/i.test(l.trim()));
  if (assLines.length > 0) {
    for (const line of assLines) {
      const body = line.replace(/^Dialogue:\s*/i, '');
      const cols = body.split(',');
      if (cols.length < 10) continue;
      const st = parseSubtitleTimestamp(cols[1]);
      const en = parseSubtitleTimestamp(cols[2]);
      const txt = cols
        .slice(9)
        .join(',')
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N|\\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (st !== null && en !== null && en > st && txt) {
        rawCues.push({ start: st, end: en, text: txt });
      }
    }
  } else {
    // 2. SRT / VTT line-scanner (works with both double-newline and single-newline separated cues)
    const lines = normalized
      .replace(/^WEBVTT[^\n]*\n*/i, '')
      .split('\n');

    const arrowRe =
      /((?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?|\d{1,2}:\d{2})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?|\d{1,2}:\d{2})/;

    let i = 0;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      const match = trimmed.match(arrowRe);
      if (!match) {
        i += 1;
        continue;
      }
      const st = parseSubtitleTimestamp(match[1]);
      const en = parseSubtitleTimestamp(match[2]);
      const textParts: string[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const cur = lines[j].trim();
        if (!cur) {
          j += 1;
          break;
        }
        if (arrowRe.test(cur)) {
          break;
        }
        // If current line is purely a cue index number followed immediately by a timestamp arrow line, stop before it
        if (/^\d+$/.test(cur) && j + 1 < lines.length && arrowRe.test(lines[j + 1].trim())) {
          break;
        }
        textParts.push(cur);
        j += 1;
      }
      const txt = textParts
        .join(' ')
        .replace(/\{\\[^}]+\}/g, '')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (st !== null && en !== null && en > st && txt) {
        rawCues.push({ start: st, end: en, text: txt });
      }
      i = j;
    }

    // 3. Inline timestamped text lines like "[00:12.5] Hello world" or "00:12 - 00:15 Hello world"
    if (rawCues.length === 0) {
      const clipDur = Math.max(1, fallbackDurationSec);
      const nonEmptyLines = normalized
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

      const stamped: Array<{ start: number; end?: number; text: string }> = [];
      for (const line of nonEmptyLines) {
        const rangeMatch = line.match(
          /^\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\]?\s*[-–>to]+\s*\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\]?[:\s-]+(.+)$/i
        );
        if (rangeMatch) {
          const st = parseSubtitleTimestamp(rangeMatch[1]);
          const en = parseSubtitleTimestamp(rangeMatch[2]);
          if (st !== null && en !== null && en > st && rangeMatch[3].trim()) {
            stamped.push({ start: st, end: en, text: rangeMatch[3].trim() });
            continue;
          }
        }
        const singleMatch = line.match(/^\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\]?[:\s-]+(.+)$/);
        if (singleMatch) {
          const st = parseSubtitleTimestamp(singleMatch[1]);
          if (st !== null && singleMatch[2].trim()) {
            stamped.push({ start: st, text: singleMatch[2].trim() });
          }
        }
      }

      if (stamped.length > 0) {
        for (let k = 0; k < stamped.length; k++) {
          const cur = stamped[k];
          const next = stamped[k + 1];
          const en = cur.end ?? (next ? Math.max(cur.start + 0.3, next.start) : cur.start + 2.4);
          rawCues.push({ start: cur.start, end: en, text: cur.text });
        }
      } else if (nonEmptyLines.length > 0) {
        // Plain text lines distributed cleanly across clip
        const step = clipDur / nonEmptyLines.length;
        nonEmptyLines.forEach((line, idx) => {
          const st = Number((idx * step).toFixed(2));
          const en = Number(((idx + 1) * step).toFixed(2));
          rawCues.push({ start: st, end: en, text: line });
        });
      }
    }
  }

  if (rawCues.length === 0) {
    throw new Error('Could not find valid subtitles in this file. Supported: .srt, .vtt, .ass, or .txt');
  }

  return rawCues.sort((a, b) => a.start - b.start);
}

export function mapRawCuesToClipTimeline(
  rawCues: RawSubtitleCue[],
  clipStart: number,
  clipEnd: number,
  timingMode: SubtitleUploadTimingMode = 'clip'
): { captions: CaptionBeat[]; detectedMode: 'clip' | 'video' | 'fit' } {
  if (!rawCues || rawCues.length === 0) {
    throw new Error('No subtitle cues available.');
  }

  const clipDur = Math.max(0.5, clipEnd - clipStart);
  const minCueStart = Math.min(...rawCues.map((c) => c.start));
  const maxCueEnd = Math.max(...rawCues.map((c) => c.end));
  const cueSpan = Math.max(0.2, maxCueEnd - minCueStart);
  const overlapsClip = rawCues.some((c) => c.end > clipStart + 0.1 && c.start < clipEnd - 0.1);

  let resolvedMode: 'clip' | 'video' | 'fit';
  if (timingMode === 'clip' || timingMode === 'video' || timingMode === 'fit') {
    resolvedMode = timingMode;
  } else {
    const looksClipRelative =
      clipStart > 1.0 &&
      minCueStart < Math.max(8.0, clipStart * 0.45) &&
      maxCueEnd <= clipDur * 1.4 + 2.5;
    if (looksClipRelative) {
      resolvedMode = 'clip';
    } else if (overlapsClip) {
      resolvedMode = 'video';
    } else if (maxCueEnd <= clipDur * 1.4 + 2.5) {
      resolvedMode = 'clip';
    } else {
      // No cues overlapped the clip window in video time; fit cleanly onto the clip timeline so user can adjust
      resolvedMode = 'fit';
    }
  }

  const baseId = Date.now();
  const mapped: CaptionBeat[] = [];
  const fitOrigin = minCueStart <= 1.5 ? 0 : minCueStart;
  const fitSpan = Math.max(0.2, maxCueEnd - fitOrigin);

  for (let i = 0; i < rawCues.length; i++) {
    const cue = rawCues[i];
    let absStart: number;
    let absEnd: number;
    if (resolvedMode === 'fit') {
      absStart = clipStart + ((cue.start - fitOrigin) / fitSpan) * clipDur;
      absEnd = clipStart + ((cue.end - fitOrigin) / fitSpan) * clipDur;
    } else if (resolvedMode === 'clip') {
      absStart = clipStart + cue.start;
      absEnd = clipStart + cue.end;
    } else {
      absStart = cue.start;
      absEnd = cue.end;
    }

    if (absEnd <= clipStart + 0.02 || absStart >= clipEnd - 0.02) continue;
    const clampedStart = Number(Math.max(clipStart, absStart).toFixed(3));
    const clampedEnd = Number(Math.min(clipEnd, Math.max(clampedStart + 0.1, absEnd)).toFixed(3));
    if (clampedEnd - clampedStart < 0.06) continue;

    // Split long SRT lines into crisp 2-5 word kinetic chunks if > 6 words
    const words = cue.text.split(/\s+/).filter(Boolean);
    if (words.length > 6) {
      const wordSpans = buildWeightedWordTimings(cue.text, clampedStart, clampedEnd);
      for (let k = 0; k < wordSpans.length; k += 4) {
        const grp = wordSpans.slice(k, k + 4);
        mapped.push({
          id: `cap_upl_${baseId}_${i}_${k}`,
          start: grp[0].start,
          end: grp[grp.length - 1].end,
          text: grp.map((g) => g.word).join(' '),
          words: grp,
        });
      }
    } else {
      mapped.push({
        id: `cap_upl_${baseId}_${i}`,
        start: clampedStart,
        end: clampedEnd,
        text: cue.text,
        words: buildWeightedWordTimings(cue.text, clampedStart, clampedEnd),
      });
    }
  }

  // Last-resort fallback if no cues landed in [clipStart, clipEnd] (e.g. a partial late-video SRT uploaded onto an early clip)
  if (mapped.length === 0 && rawCues.length > 0 && cueSpan > 0) {
    if (resolvedMode === 'clip' && overlapsClip) {
      return mapRawCuesToClipTimeline(rawCues, clipStart, clipEnd, 'video');
    }
    if (timingMode === 'auto' || timingMode === 'clip') {
      return mapRawCuesToClipTimeline(rawCues, clipStart, clipEnd, 'fit');
    }
  }

  if (mapped.length === 0) {
    throw new Error(
      resolvedMode === 'video'
        ? 'Uploaded subtitles had no cues within this clip time range. Try "Start (0s)" or "Fit Clip" mode.'
        : 'Uploaded subtitles produced no valid cues in this clip.'
    );
  }

  return { captions: mapped, detectedMode: resolvedMode };
}

export function parseUploadedSubtitleFile(
  content: string,
  clipStart: number,
  clipEnd: number,
  timingMode: SubtitleUploadTimingMode = 'clip'
): { captions: CaptionBeat[]; detectedMode: 'clip' | 'video' | 'fit'; rawCues: RawSubtitleCue[] } {
  const rawCues = parseRawSubtitleCues(content, Math.max(1, clipEnd - clipStart));
  const { captions, detectedMode } = mapRawCuesToClipTimeline(rawCues, clipStart, clipEnd, timingMode);
  return { captions, detectedMode, rawCues };
}
