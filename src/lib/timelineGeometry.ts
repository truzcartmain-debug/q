import type { StudioTimelineTrackId } from '../types';

export interface TimelineTrackGeometrySpec {
  id: StudioTimelineTrackId;
  heightPx: number;
  topPx: number;
  bottomPx: number;
  zIndexBase: number;
}

export const TIMELINE_RULER_HEIGHT_PX = 28;
export const TIMELINE_TRACK_GAP_PX = 2;

export const TIMELINE_TRACK_HEIGHTS_PX: Record<StudioTimelineTrackId, number> = {
  V1: 48,
  V2: 34,
  T1: 34,
  T2: 34,
  A1: 40,
  A2: 30,
  A3: 30,
};

export const TIMELINE_TRACK_ORDER: StudioTimelineTrackId[] = [
  'V1',
  'V2',
  'T1',
  'T2',
  'A1',
  'A2',
  'A3',
];

export const TIMELINE_Z_LAYERS = {
  laneBackground: 1,
  itemDefault: 10,
  itemActive: 15,
  itemSelected: 20,
  trimHandle: 25,
  playhead: 30,
} as const;

/**
 * Deterministic vertical track layout calculator guaranteeing zero row overlap.
 */
export function computeTimelineTrackLayout(
  order: StudioTimelineTrackId[] = TIMELINE_TRACK_ORDER,
  gapPx: number = TIMELINE_TRACK_GAP_PX
): {
  rulerHeightPx: number;
  tracks: TimelineTrackGeometrySpec[];
  totalHeightPx: number;
} {
  let cursorY = TIMELINE_RULER_HEIGHT_PX;
  const tracks: TimelineTrackGeometrySpec[] = [];

  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    const heightPx = TIMELINE_TRACK_HEIGHTS_PX[id] || 32;
    const topPx = cursorY;
    const bottomPx = topPx + heightPx;
    tracks.push({
      id,
      heightPx,
      topPx,
      bottomPx,
      zIndexBase: TIMELINE_Z_LAYERS.itemDefault,
    });
    cursorY = bottomPx + (i < order.length - 1 ? gapPx : 0);
  }

  return {
    rulerHeightPx: TIMELINE_RULER_HEIGHT_PX,
    tracks,
    totalHeightPx: cursorY,
  };
}

/**
 * Check whether any two tracks overlap vertically. Used in regression tests.
 */
export function hasTrackOverlap(tracks: TimelineTrackGeometrySpec[]): boolean {
  for (let i = 0; i < tracks.length; i++) {
    for (let j = i + 1; j < tracks.length; j++) {
      const a = tracks[i];
      const b = tracks[j];
      if (a.topPx < b.bottomPx && b.topPx < a.bottomPx) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Clamp a timeline span cleanly inside [0, projectDuration] with minimum duration.
 */
export function clampTimelineSpan(
  start: number,
  end: number,
  projectDuration: number,
  minSpanSec = 0.25
): { start: number; end: number } {
  const maxDur = Math.max(minSpanSec, projectDuration);
  const safeStart = Number(Math.max(0, Math.min(maxDur - minSpanSec, start)).toFixed(3));
  const safeEnd = Number(Math.max(safeStart + minSpanSec, Math.min(maxDur, end)).toFixed(3));
  return { start: safeStart, end: safeEnd };
}

/**
 * Convert a span to non-overlapping horizontal percentage bounds clamped inside [0, 100].
 */
export function spanToClampedPct(
  start: number,
  end: number,
  projectDuration: number,
  minWidthPct = 0.8
): { leftPct: number; widthPct: number } {
  const dur = Math.max(0.1, projectDuration);
  const rawLeft = (Math.max(0, start) / dur) * 100;
  const rawRight = (Math.min(dur, Math.max(start, end)) / dur) * 100;
  const leftPct = Math.max(0, Math.min(100 - minWidthPct, rawLeft));
  const widthPct = Math.max(minWidthPct, Math.min(100 - leftPct, rawRight - leftPct));
  return {
    leftPct: Number(leftPct.toFixed(3)),
    widthPct: Number(widthPct.toFixed(3)),
  };
}
