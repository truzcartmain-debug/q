import type { EndingEffect } from '../types.ts';

export interface BackgroundMusicTrackMeta {
  id: 'joyful-chess';
  label: string;
  artist: string;
  url: string;
  filePath: string;
  defaultStartBoundSec: number; // 0:46
  defaultEndSec: number; // 1:53
  dropOffsetBeforeEndSec: number; // 1:50 drop is 3s before 1:53
}

export const BACKGROUND_MUSIC_TRACKS: Record<'joyful-chess', BackgroundMusicTrackMeta> = {
  'joyful-chess': {
    id: 'joyful-chess',
    label: 'Chess (Super Slowed)',
    artist: 'joyful',
    url: '/assets/aistudio/joyful_-_chess__super_slowed__5a50979f.mp3',
    filePath: 'public/assets/aistudio/joyful_-_chess__super_slowed__5a50979f.mp3',
    defaultStartBoundSec: 46,
    defaultEndSec: 113,
    dropOffsetBeforeEndSec: 3.0,
  },
};

export interface BackgroundMusicSegment {
  clipOffsetSec: number;
  trackStartSec: number;
  durationSec: number;
}

export interface BackgroundMusicPlan {
  track: BackgroundMusicTrackMeta;
  startBoundSec: number;
  endSec: number;
  clipDurationSec: number;
  effectiveStartSec: number; // Track timestamp where clip t=0 begins
  effectiveEndSec: number; // Track timestamp where clip ends (always <= endSec, aligned to endSec)
  segments: BackgroundMusicSegment[];
}

export function clampMusicBounds(
  startBoundSec?: number,
  endSec?: number
): { startBound: number; endBound: number } {
  const safeEnd = Number.isFinite(endSec)
    ? Math.max(52, Math.min(180, Number(endSec)))
    : 113;
  const safeStart = Number.isFinite(startBoundSec)
    ? Math.max(0, Math.min(safeEnd - 5, Number(startBoundSec)))
    : 46;
  return { startBound: safeStart, endBound: safeEnd };
}

/**
 * Computes an end-aligned music plan between [startBoundSec (46s), endSec (113s = 1:53)].
 * - For clips <= 67s (the 0:46..1:53 span), starts at `max(46, 113 - clipDur)` so the last ~5s
 *   always covers `1:48..1:53` and finishes cleanly at `1:53` without ever playing past `1:53`.
 * - For clips > 67s, begins at 0:46, cleanly loops the steady groove [46s, 86s) for the prefix,
 *   then plays the full continuous [46s -> 113s] finale so the ending still lands at exact `1:53`.
 */
export function computeBackgroundMusicPlan(
  clipDurationSec: number,
  trackId: string = 'joyful-chess',
  startBoundSec = 46,
  endSec = 113
): BackgroundMusicPlan | null {
  if (trackId === 'none') return null;
  const track = BACKGROUND_MUSIC_TRACKS['joyful-chess'];
  const dur = Math.max(0.2, Number(clipDurationSec) || 0.2);
  const { startBound, endBound } = clampMusicBounds(startBoundSec, endSec);
  const span = Math.max(5, endBound - startBound);

  if (dur <= span + 0.001) {
    const startSec = Number(Math.max(startBound, endBound - dur).toFixed(3));
    return {
      track,
      startBoundSec: startBound,
      endSec: endBound,
      clipDurationSec: dur,
      effectiveStartSec: startSec,
      effectiveEndSec: Number(endBound.toFixed(3)),
      segments: [
        {
          clipOffsetSec: 0,
          trackStartSec: startSec,
          durationSec: Number(dur.toFixed(3)),
        },
      ],
    };
  }

  // Long clip > 67s: start at startBound (0:46) and end right at endBound (1:53)
  const loopMax = Math.min(startBound + 40, endBound - 10);
  const loopLen = Math.max(8, loopMax - startBound);
  let remainingPrefix = dur - span;
  let cursor = 0;
  const segments: BackgroundMusicSegment[] = [];

  while (remainingPrefix > 0.02) {
    const chunk = Math.min(loopLen, remainingPrefix);
    segments.push({
      clipOffsetSec: Number(cursor.toFixed(3)),
      trackStartSec: Number(startBound.toFixed(3)),
      durationSec: Number(chunk.toFixed(3)),
    });
    cursor += chunk;
    remainingPrefix -= chunk;
  }

  segments.push({
    clipOffsetSec: Number(cursor.toFixed(3)),
    trackStartSec: Number(startBound.toFixed(3)),
    durationSec: Number(span.toFixed(3)),
  });

  return {
    track,
    startBoundSec: startBound,
    endSec: endBound,
    clipDurationSec: dur,
    effectiveStartSec: Number(startBound.toFixed(3)),
    effectiveEndSec: Number(endBound.toFixed(3)),
    segments,
  };
}

export function getBackgroundMusicTimeAtClipRel(
  relSec: number,
  clipDurationSec: number,
  startBoundSec = 46,
  endSec = 113
): number {
  const plan = computeBackgroundMusicPlan(clipDurationSec, 'joyful-chess', startBoundSec, endSec);
  if (!plan) return startBoundSec;
  const clampedRel = Math.max(0, Math.min(plan.clipDurationSec, relSec));
  for (let i = plan.segments.length - 1; i >= 0; i--) {
    const seg = plan.segments[i];
    if (clampedRel >= seg.clipOffsetSec - 0.001) {
      const inside = Math.min(seg.durationSec, Math.max(0, clampedRel - seg.clipOffsetSec));
      return Math.min(plan.endSec, Number((seg.trackStartSec + inside).toFixed(3)));
    }
  }
  return plan.effectiveStartSec;
}

export function formatMusicClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function getEndingFreezeDurationSec(
  endingEffect: EndingEffect | string | undefined,
  clipDur: number,
  customFreezeSec?: number
): number {
  if (!endingEffect || endingEffect === 'none' || clipDur < 2.2) return 0;
  if (endingEffect === 'skull') {
    if (typeof customFreezeSec === 'number' && customFreezeSec > 0.2) {
      return Number(Math.min(clipDur * 0.5, Math.max(0.8, customFreezeSec)).toFixed(2));
    }
    if (clipDur >= 4.0) return 2.6;
    return Number(Math.min(1.8, Math.max(0.8, clipDur * 0.42)).toFixed(2));
  }
  return 1.8;
}

/**
 * Computes background music volume multiplier so dialogue stays crisp before the drop
 * and the Phonk bass drop swells on the Skull freeze-frame hit.
 */
export function getPhonkDropVolumeMultiplier(
  relSec: number,
  clipDurationSec: number,
  endingEffect: EndingEffect | string | undefined,
  dropBoost = true,
  customFreezeSec?: number
): number {
  if (!dropBoost || endingEffect !== 'skull' || clipDurationSec < 2.2) return 1;
  const freezeDur = getEndingFreezeDurationSec(endingEffect, clipDurationSec, customFreezeSec);
  if (freezeDur <= 0) return 1;
  const freezeStart = Math.max(0.2, clipDurationSec - freezeDur);
  if (relSec < freezeStart - 0.15) return 0.82;
  if (relSec < freezeStart) {
    const t = (relSec - (freezeStart - 0.15)) / 0.15;
    return 0.82 + t * (1.38 - 0.82);
  }
  return 1.38;
}
