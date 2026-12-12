import type { EndingEffect } from '../types.ts';
import { getSkullEndingTiming } from './skullEnding.ts';

export const MUSIC_TRACK_MAX_SEC = 179.5;
export const MUSIC_PRE_HIT_MULTIPLIER = 0.52;
export const MUSIC_DROP_PEAK_MULTIPLIER = 1.95;
export const MUSIC_DROP_RAMP_SEC = 0.12;

export interface BackgroundMusicTrackMeta {
  id: 'joyful-chess';
  label: string;
  artist: string;
  url: string;
  filePath: string;
  defaultStartBoundSec: number; // 0:46
  defaultEndSec: number; // 1:53
  buildupStartSec: number; // 1:29 (89.0s — calm melodic buildup after 1:28 drums)
  buildupLoopEndSec: number; // 1:47.6 (107.6s — clean loop end before 1:49 silence)
  detectedDropSec: number; // 1:50.22 (110.22s — detected +16.6dB 808 drop into 1:50-1:53)
  dropOffsetBeforeEndSec: number;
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
    buildupStartSec: 89.0,
    buildupLoopEndSec: 107.6,
    detectedDropSec: 110.22,
    dropOffsetBeforeEndSec: 2.78,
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
  hitClipSec: number;
  hitTrackSec: number;
  effectiveStartSec: number; // Track timestamp where clip t=0 begins
  effectiveEndSec: number; // Track timestamp where clip ends (plays through 1:50-1:53 drop)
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
 * Computes a hit-aligned music plan synchronized to the audio-analyzed track drop:
 * - When `hitClipSec` is provided (Skull reveal timestamp `revealStartSec`, ~2.36s before clip end):
 *   Uses the detected calm buildup [1:29.0 .. 1:47.6] -> pre-drop pause [1:48.8 .. 1:50.2] ->
 *   EXACT 808 drop hit at `110.22s` (`1:50.22`) aligned directly to `hitClipSec`, then plays
 *   through the heavy `1:50-1:53+` drop section until clip end!
 *   This guarantees zero mid-video beat drops on any clip length (short or long).
 * - For non-skull clips (`hitClipSec` omitted), aligns `endBound` (`1:53`) to clip end.
 */
export function computeBackgroundMusicPlan(
  clipDurationSec: number,
  trackId: string = 'joyful-chess',
  startBoundSec = 46,
  endSec = 113,
  hitClipSec?: number
): BackgroundMusicPlan | null {
  if (trackId === 'none') return null;
  const track = BACKGROUND_MUSIC_TRACKS['joyful-chess'];
  const dur = Math.max(0.2, Number(clipDurationSec) || 0.2);
  const { startBound, endBound } = clampMusicBounds(startBoundSec, endSec);

  const hasHitAlign = typeof hitClipSec === 'number' && Number.isFinite(hitClipSec);
  const isDefaultEndBound = Math.abs(endBound - track.defaultEndSec) < 0.05;
  const isDefaultStartBound = startBound <= track.defaultStartBoundSec + 0.05;

  // For skull endings using default track bounds, lock to the detected buildup (1:29) -> drop (1:50.22 -> 1:53)
  const effectiveHitTrackSec =
    hasHitAlign && isDefaultEndBound ? track.detectedDropSec : endBound;
  const effectiveBuildupStart =
    hasHitAlign && isDefaultStartBound
      ? Math.min(track.buildupStartSec, effectiveHitTrackSec - 6)
      : Math.min(startBound, effectiveHitTrackSec - 5);

  const span = Math.max(5, effectiveHitTrackSec - effectiveBuildupStart);
  const safeHitClip = hasHitAlign
    ? Math.max(0.05, Math.min(dur, hitClipSec))
    : dur;
  const preHitDur = safeHitClip;
  const rawPostDur = Math.max(0, dur - safeHitClip);
  const maxPostDur = Math.max(0, MUSIC_TRACK_MAX_SEC - effectiveHitTrackSec);
  const postDur = Math.min(rawPostDur, maxPostDur);

  if (preHitDur <= span + 0.001) {
    const startSec = Number(
      Math.max(effectiveBuildupStart, effectiveHitTrackSec - preHitDur).toFixed(3)
    );
    const segDur = Number(
      Math.min(MUSIC_TRACK_MAX_SEC - startSec, preHitDur + postDur).toFixed(3)
    );
    const effEnd = Number(Math.min(MUSIC_TRACK_MAX_SEC, startSec + segDur).toFixed(3));
    return {
      track,
      startBoundSec: effectiveBuildupStart,
      endSec: effectiveHitTrackSec,
      clipDurationSec: dur,
      hitClipSec: Number(safeHitClip.toFixed(3)),
      hitTrackSec: Number(effectiveHitTrackSec.toFixed(3)),
      effectiveStartSec: startSec,
      effectiveEndSec: effEnd,
      segments: [
        {
          clipOffsetSec: 0,
          trackStartSec: startSec,
          durationSec: segDur,
        },
      ],
    };
  }

  // Long clip where pre-hit > calm buildup span: loop ONLY calm melodic buildup [1:29 -> 1:47.6)
  // so no bass drop ever hits in the middle of the video before the ending skull drop.
  const loopMax = hasHitAlign
    ? Math.min(track.buildupLoopEndSec, effectiveHitTrackSec - 2.6)
    : Math.min(effectiveBuildupStart + 40, effectiveHitTrackSec - 10);
  const loopLen = Math.max(8, loopMax - effectiveBuildupStart);
  let remainingPrefix = preHitDur - span;
  let cursor = 0;
  const segments: BackgroundMusicSegment[] = [];

  while (remainingPrefix > 0.02) {
    const chunk = Math.min(loopLen, remainingPrefix);
    segments.push({
      clipOffsetSec: Number(cursor.toFixed(3)),
      trackStartSec: Number(effectiveBuildupStart.toFixed(3)),
      durationSec: Number(chunk.toFixed(3)),
    });
    cursor += chunk;
    remainingPrefix -= chunk;
  }

  const finalSegDur = Number(
    Math.min(MUSIC_TRACK_MAX_SEC - effectiveBuildupStart, span + postDur).toFixed(3)
  );
  segments.push({
    clipOffsetSec: Number(cursor.toFixed(3)),
    trackStartSec: Number(effectiveBuildupStart.toFixed(3)),
    durationSec: finalSegDur,
  });

  return {
    track,
    startBoundSec: effectiveBuildupStart,
    endSec: effectiveHitTrackSec,
    clipDurationSec: dur,
    hitClipSec: Number(safeHitClip.toFixed(3)),
    hitTrackSec: Number(effectiveHitTrackSec.toFixed(3)),
    effectiveStartSec: Number(effectiveBuildupStart.toFixed(3)),
    effectiveEndSec: Number(
      Math.min(MUSIC_TRACK_MAX_SEC, effectiveHitTrackSec + postDur).toFixed(3)
    ),
    segments,
  };
}

export function getBackgroundMusicTimeAtClipRel(
  relSec: number,
  clipDurationSec: number,
  startBoundSec = 46,
  endSec = 113,
  hitClipSec?: number
): number {
  const plan = computeBackgroundMusicPlan(
    clipDurationSec,
    'joyful-chess',
    startBoundSec,
    endSec,
    hitClipSec
  );
  if (!plan) return startBoundSec;
  const maxTrackTime = Math.max(plan.endSec, plan.effectiveEndSec);
  const clampedRel = Math.max(0, Math.min(plan.clipDurationSec, relSec));
  for (let i = plan.segments.length - 1; i >= 0; i--) {
    const seg = plan.segments[i];
    if (clampedRel >= seg.clipOffsetSec - 0.001) {
      const inside = Math.min(seg.durationSec, Math.max(0, clampedRel - seg.clipOffsetSec));
      return Math.min(maxTrackTime, Number((seg.trackStartSec + inside).toFixed(3)));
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
  if (!endingEffect || endingEffect === 'none' || clipDur < 0.8) return 0;
  if (endingEffect === 'skull') {
    const baseTarget =
      typeof customFreezeSec === 'number' && customFreezeSec > 0.2
        ? Math.min(4.0, Math.max(0.9, customFreezeSec))
        : 2.6;
    if (clipDur >= 4.5) {
      return Number(Math.min(clipDur - 0.5, baseTarget).toFixed(2));
    }
    return Number(Math.min(baseTarget, Math.max(0.75, clipDur * 0.46)).toFixed(2));
  }
  return clipDur < 2.2 ? 0 : 1.8;
}

/**
 * Computes background music volume multiplier so dialogue stays clear before the 1:50-1:53 hit
 * and slams noticeably louder right when the skull reveals on the beat drop.
 */
export function getPhonkDropVolumeMultiplier(
  relSec: number,
  clipDurationSec: number,
  endingEffect: EndingEffect | string | undefined,
  dropBoost = true,
  customFreezeSec?: number
): number {
  if (!dropBoost || endingEffect !== 'skull') return 1;
  const timing = getSkullEndingTiming(clipDurationSec, customFreezeSec);
  if (!timing.active) return 1;
  const hitSec = timing.revealStartSec;
  const rampStart = Math.max(0, hitSec - MUSIC_DROP_RAMP_SEC);
  if (relSec <= rampStart) return MUSIC_PRE_HIT_MULTIPLIER;
  if (relSec < hitSec) {
    const t = (relSec - rampStart) / Math.max(0.01, hitSec - rampStart);
    return MUSIC_PRE_HIT_MULTIPLIER + t * (MUSIC_DROP_PEAK_MULTIPLIER - MUSIC_PRE_HIT_MULTIPLIER);
  }
  return MUSIC_DROP_PEAK_MULTIPLIER;
}
