import type {
  PodcastAudioSfxCue,
  PodcastBrollItem,
  PodcastDialogueTurn,
  PodcastShotSegment,
} from '../types.ts';

export interface SpeechKeepSegment {
  start: number; // relative to clip start (0..clipDur)
  end: number;
  outStart: number; // cumulative start in trimmed output timeline
  outEnd: number;
}

export interface SilenceDetectionPlan {
  keepSegments: SpeechKeepSegment[];
  removedGaps: Array<{ start: number; end: number }>;
  originalDuration: number;
  trimmedDuration: number;
  savedSec: number;
}

/**
 * Parses FFmpeg `silencedetect` stderr output over a clip of duration `clipDur`
 * and returns padded speech-keep segments plus exact output offsets.
 */
export function parseFfmpegSilenceDetect(
  stderr: string,
  clipDur: number,
  opts?: {
    padBeforeSec?: number;
    padAfterSec?: number;
    minKeepSegmentSec?: number;
    minSavedSec?: number;
  }
): SilenceDetectionPlan {
  const safeDur = Math.max(0.2, Number(clipDur) || 0.2);
  const padBefore = Math.max(0.02, Math.min(0.35, opts?.padBeforeSec ?? 0.14));
  const padAfter = Math.max(0.02, Math.min(0.35, opts?.padAfterSec ?? 0.14));
  const minKeep = Math.max(0.15, opts?.minKeepSegmentSec ?? 0.28);
  const minSaved = Math.max(0, opts?.minSavedSec ?? 0.22);

  const rawSilences: Array<{ start: number; end: number }> = [];
  const startRegex = /silence_start:\s*([0-9]+(?:\.[0-9]+)?)/g;
  const endRegex = /silence_end:\s*([0-9]+(?:\.[0-9]+)?)/g;

  const lines = String(stderr || '').split(/\r?\n/);
  let pendingStart: number | null = null;
  for (const line of lines) {
    startRegex.lastIndex = 0;
    endRegex.lastIndex = 0;
    const sm = startRegex.exec(line);
    if (sm) {
      pendingStart = Math.max(0, Math.min(safeDur, Number(sm[1])));
    }
    const em = endRegex.exec(line);
    if (em) {
      const endVal = Math.max(0, Math.min(safeDur, Number(em[1])));
      const startVal = pendingStart !== null ? pendingStart : 0;
      pendingStart = null;
      if (endVal > startVal + 0.05) {
        rawSilences.push({ start: startVal, end: endVal });
      }
    }
  }
  if (pendingStart !== null && pendingStart < safeDur - 0.1) {
    rawSilences.push({ start: pendingStart, end: safeDur });
  }

  // Trim internal portions of silence gaps while preserving natural padding on speech edges
  const trimmedGaps: Array<{ start: number; end: number }> = [];
  for (const gap of rawSilences) {
    const cutStart = Math.min(safeDur, gap.start + padAfter);
    const cutEnd = Math.max(0, gap.end - padBefore);
    if (cutEnd - cutStart >= 0.18) {
      const prev = trimmedGaps[trimmedGaps.length - 1];
      if (prev && cutStart <= prev.end + 0.08) {
        prev.end = Math.max(prev.end, cutEnd);
      } else {
        trimmedGaps.push({
          start: Number(cutStart.toFixed(3)),
          end: Number(cutEnd.toFixed(3)),
        });
      }
    }
  }

  const totalRemoved = trimmedGaps.reduce((s, g) => s + (g.end - g.start), 0);
  if (trimmedGaps.length === 0 || totalRemoved < minSaved) {
    return {
      keepSegments: [
        {
          start: 0,
          end: Number(safeDur.toFixed(3)),
          outStart: 0,
          outEnd: Number(safeDur.toFixed(3)),
        },
      ],
      removedGaps: [],
      originalDuration: Number(safeDur.toFixed(3)),
      trimmedDuration: Number(safeDur.toFixed(3)),
      savedSec: 0,
    };
  }

  const rawKeep: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const gap of trimmedGaps) {
    if (gap.start - cursor >= minKeep) {
      rawKeep.push({ start: cursor, end: gap.start });
    }
    cursor = Math.max(cursor, gap.end);
  }
  if (safeDur - cursor >= minKeep) {
    rawKeep.push({ start: cursor, end: safeDur });
  }

  if (rawKeep.length === 0) {
    return {
      keepSegments: [
        {
          start: 0,
          end: Number(safeDur.toFixed(3)),
          outStart: 0,
          outEnd: Number(safeDur.toFixed(3)),
        },
      ],
      removedGaps: [],
      originalDuration: Number(safeDur.toFixed(3)),
      trimmedDuration: Number(safeDur.toFixed(3)),
      savedSec: 0,
    };
  }

  let outCursor = 0;
  const keepSegments: SpeechKeepSegment[] = rawKeep.map((seg) => {
    const dur = Math.max(0.05, seg.end - seg.start);
    const entry: SpeechKeepSegment = {
      start: Number(seg.start.toFixed(3)),
      end: Number(seg.end.toFixed(3)),
      outStart: Number(outCursor.toFixed(3)),
      outEnd: Number((outCursor + dur).toFixed(3)),
    };
    outCursor += dur;
    return entry;
  });

  const trimmedDuration = Number(outCursor.toFixed(3));
  return {
    keepSegments,
    removedGaps: trimmedGaps,
    originalDuration: Number(safeDur.toFixed(3)),
    trimmedDuration,
    savedSec: Number(Math.max(0, safeDur - trimmedDuration).toFixed(3)),
  };
}

/**
 * Maps a clip-relative timestamp `relSec` (0..clipDur) into the compacted timeline
 * after silence removal. Points inside a removed gap snap cleanly to the cut boundary.
 */
export function remapRelativeTimeAfterSilenceRemoval(
  relSec: number,
  keepSegments: SpeechKeepSegment[]
): number {
  if (!keepSegments || keepSegments.length === 0) return Math.max(0, relSec);
  if (relSec <= keepSegments[0].start) return keepSegments[0].outStart;

  for (let i = 0; i < keepSegments.length; i++) {
    const seg = keepSegments[i];
    if (relSec >= seg.start && relSec <= seg.end) {
      return Number((seg.outStart + (relSec - seg.start)).toFixed(3));
    }
    if (relSec < seg.start) {
      return seg.outStart;
    }
  }
  return keepSegments[keepSegments.length - 1].outEnd;
}

export function remapTimelineForRemovedSilence(opts: {
  clipStart: number;
  clipEnd: number;
  dialogue: PodcastDialogueTurn[];
  shots: PodcastShotSegment[];
  broll: PodcastBrollItem[];
  sfxCues?: PodcastAudioSfxCue[];
  keepSegments: SpeechKeepSegment[];
}): {
  newClipStart: number;
  newClipEnd: number;
  dialogue: PodcastDialogueTurn[];
  shots: PodcastShotSegment[];
  broll: PodcastBrollItem[];
  sfxCues: PodcastAudioSfxCue[];
} {
  const { clipStart, dialogue, shots, broll, sfxCues = [], keepSegments } = opts;
  const totalOutDur =
    keepSegments.length > 0 ? keepSegments[keepSegments.length - 1].outEnd : Math.max(0.2, opts.clipEnd - clipStart);
  const newClipStart = clipStart;
  const newClipEnd = Number((clipStart + totalOutDur).toFixed(3));

  const mapAbs = (absSec: number) =>
    Number((newClipStart + remapRelativeTimeAfterSilenceRemoval(absSec - clipStart, keepSegments)).toFixed(3));

  const remappedDialogue: PodcastDialogueTurn[] = dialogue
    .map((turn) => {
      const start = mapAbs(turn.start);
      const end = Math.max(start + 0.08, mapAbs(turn.end));
      const words = Array.isArray(turn.words)
        ? turn.words
            .map((w) => {
              const ws = mapAbs(w.start);
              const we = Math.max(ws + 0.05, mapAbs(w.end));
              return { ...w, start: ws, end: we };
            })
            .filter((w) => w.end > w.start + 0.01)
        : [];
      return {
        ...turn,
        start,
        end: Math.min(newClipEnd, end),
        words,
      };
    })
    .filter((t) => t.end > t.start + 0.05 && t.start < newClipEnd - 0.02);

  const remappedShots: PodcastShotSegment[] = [];
  for (const shot of shots) {
    const start = mapAbs(shot.start);
    const end = Math.min(newClipEnd, mapAbs(shot.end));
    if (end - start < 0.08) continue;
    const last = remappedShots[remappedShots.length - 1];
    if (last) {
      last.end = start;
    }
    remappedShots.push({
      ...shot,
      start,
      end,
    });
  }
  if (remappedShots.length > 0) {
    remappedShots[0].start = newClipStart;
    remappedShots[remappedShots.length - 1].end = newClipEnd;
  }

  const remappedBroll: PodcastBrollItem[] = broll
    .map((item) => {
      const start = mapAbs(item.start);
      const end = Math.min(newClipEnd, mapAbs(item.end));
      if (end - start < 0.18) return null;
      return { ...item, start, end };
    })
    .filter((x): x is PodcastBrollItem => Boolean(x));

  const remappedSfx: PodcastAudioSfxCue[] = sfxCues
    .map((cue) => {
      const start = mapAbs(cue.start);
      if (start < newClipStart - 0.1 || start > newClipEnd - 0.05) return null;
      return { ...cue, start };
    })
    .filter((x): x is PodcastAudioSfxCue => Boolean(x));

  return {
    newClipStart,
    newClipEnd,
    dialogue: remappedDialogue,
    shots: remappedShots,
    broll: remappedBroll,
    sfxCues: remappedSfx,
  };
}
