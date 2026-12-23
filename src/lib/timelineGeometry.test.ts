import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TIMELINE_TRACK_ORDER,
  TIMELINE_Z_LAYERS,
  clampTimelineSpan,
  computeTimelineTrackLayout,
  hasTrackOverlap,
  spanToClampedPct,
} from './timelineGeometry.ts';

describe('Timeline geometry regression suite', () => {
  it('computes 7 strictly non-overlapping track rows with clean gaps', () => {
    const layout = computeTimelineTrackLayout(TIMELINE_TRACK_ORDER);
    assert.equal(layout.tracks.length, 7);
    assert.equal(hasTrackOverlap(layout.tracks), false);
    assert.ok(layout.tracks[0].topPx === layout.rulerHeightPx);
    assert.ok(layout.totalHeightPx > layout.rulerHeightPx);
  });

  it('maintains strict z-index ordering so playhead and selection never sit under lane backgrounds', () => {
    assert.ok(TIMELINE_Z_LAYERS.laneBackground < TIMELINE_Z_LAYERS.itemDefault);
    assert.ok(TIMELINE_Z_LAYERS.itemDefault < TIMELINE_Z_LAYERS.itemActive);
    assert.ok(TIMELINE_Z_LAYERS.itemActive < TIMELINE_Z_LAYERS.itemSelected);
    assert.ok(TIMELINE_Z_LAYERS.itemSelected < TIMELINE_Z_LAYERS.trimHandle);
    assert.ok(TIMELINE_Z_LAYERS.trimHandle < TIMELINE_Z_LAYERS.playhead);
  });

  it('clamps out-of-range spans and percentage geometry within [0, 100]', () => {
    const clamped = clampTimelineSpan(-5, 999, 60);
    assert.equal(clamped.start, 0);
    assert.equal(clamped.end, 60);

    const pct = spanToClampedPct(55, 65, 60, 1.0);
    assert.ok(pct.leftPct >= 0 && pct.leftPct <= 100);
    assert.ok(pct.leftPct + pct.widthPct <= 100.001);
  });
});
