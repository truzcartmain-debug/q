import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAspectSafeCropRect,
  computeSplitLayoutGeometry,
  interpolateFacecamKeyframe,
  normalizedBoxFromRegion,
  regionFromNormalizedBox,
} from './facecamSplit.ts';

test('regionFromNormalizedBox encompasses facecam without distortion or stretching', () => {
  // 16:9 1920x1080 video, user draws facecam rectangle in bottom-left corner
  const paneAR = (9 / 16) / 0.38; // ~1.48 vertical top pane
  const box = { x: 0.04, y: 0.68, width: 0.22, height: 0.26 };
  const region = regionFromNormalizedBox(box, 1920, 1080, paneAR);

  assert.equal(Number(region.x.toFixed(2)), 0.15);
  assert.equal(Number(region.y.toFixed(2)), 0.81);
  assert.ok(region.zoom >= 1 && region.zoom <= 6);

  // Verify resulting crop rectangle actually keeps paneAR and covers the drawn box
  const rect = computeAspectSafeCropRect(1920, 1080, paneAR, region);
  const actualAR = rect.cropW / rect.cropH;
  assert.ok(Math.abs(actualAR - paneAR) < 0.02, `expected AR ${paneAR}, got ${actualAR}`);
  assert.ok(rect.cropW >= box.width * 1920 - 1);
  assert.ok(rect.cropH >= box.height * 1080 - 1);
});

test('computeSplitLayoutGeometry computes vertical and horizontal split directions with spacing and facecamSize', () => {
  const topBottom = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'top-bottom',
    splitRatio: 0.4,
    splitSpacing: 16,
    facecamSize: 0.85,
  });
  assert.equal(topBottom.isHorizontal, false);
  assert.equal(topBottom.facecamFirst, true);
  assert.equal(topBottom.facecamSlot.y, 0);
  assert.equal(topBottom.gameplaySlot.y, topBottom.facecamSlot.h + 16);
  assert.equal(topBottom.facecamSlot.h + 16 + topBottom.gameplaySlot.h, 1920);
  assert.ok(topBottom.facecamContent.w < topBottom.facecamSlot.w);
  assert.ok(topBottom.facecamContent.h < topBottom.facecamSlot.h);

  const bottomTop = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'bottom-top',
    splitRatio: 0.4,
    splitSpacing: 0,
  });
  assert.equal(bottomTop.facecamFirst, false);
  assert.ok(bottomTop.gameplaySlot.y < bottomTop.facecamSlot.y);

  const leftRight = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'left-right',
    splitRatio: 0.35,
    splitSpacing: 12,
  });
  assert.equal(leftRight.isHorizontal, true);
  assert.equal(leftRight.facecamSlot.x, 0);
  assert.equal(leftRight.gameplaySlot.x, leftRight.facecamSlot.w + 12);
  assert.equal(leftRight.facecamSlot.w + 12 + leftRight.gameplaySlot.w, 1080);

  const rightLeft = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'right-left',
    splitRatio: 0.35,
  });
  assert.equal(rightLeft.isHorizontal, true);
  assert.equal(rightLeft.facecamFirst, false);
  assert.ok(rightLeft.gameplaySlot.x < rightLeft.facecamSlot.x);
});

test('interpolateFacecamKeyframe smoothly tracks small drift and snaps cleanly across overlay teleports', () => {
  const kf = [
    { time: 2, x: 0.15, y: 0.25, zoom: 2.2 },
    { time: 6, x: 0.19, y: 0.27, zoom: 2.4 },
    { time: 10, x: 0.85, y: 0.8, zoom: 2.5 }, // moved corner
  ];
  const fallback = { x: 0.5, y: 0.25, zoom: 1 };

  const midSmall = interpolateFacecamKeyframe(kf, 4, fallback);
  assert.equal(Number(midSmall.x.toFixed(2)), 0.17);
  assert.equal(Number(midSmall.y.toFixed(2)), 0.26);

  // Teleport between t=6 and t=10 should snap rather than dragging across the middle of gameplay
  const beforeSnap = interpolateFacecamKeyframe(kf, 7.5, fallback);
  assert.equal(Number(beforeSnap.x.toFixed(2)), 0.19);
  const afterSnap = interpolateFacecamKeyframe(kf, 8.5, fallback);
  assert.equal(Number(afterSnap.x.toFixed(2)), 0.85);
});

test('normalizedBoxFromRegion stays inside 0..1 boundaries', () => {
  const box = normalizedBoxFromRegion({ x: 0.95, y: 0.95, zoom: 2.5 }, 1920, 1080, 1.4);
  assert.ok(box.x >= 0 && box.x + box.width <= 1.0001);
  assert.ok(box.y >= 0 && box.y + box.height <= 1.0001);
});

test('computeSplitLayoutGeometry computes clamped circular facecam overlay over full-bleed gameplay', () => {
  const centered = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'circle',
    facecamCircleX: 50,
    facecamCircleY: 18,
    facecamCircleSize: 38,
  });
  assert.equal(centered.isCircle, true);
  assert.equal(centered.divider, null);
  assert.equal(centered.gap, 0);
  assert.deepEqual(centered.gameplaySlot, { x: 0, y: 0, w: 1080, h: 1920 });
  assert.equal(centered.facecamSlot.w, centered.facecamSlot.h);
  assert.equal(centered.facecamSlot.w % 2, 0);
  assert.ok(centered.facecamSlot.x >= 0 && centered.facecamSlot.x + centered.facecamSlot.w <= 1080);
  assert.ok(centered.facecamSlot.y >= 0 && centered.facecamSlot.y + centered.facecamSlot.h <= 1920);
  assert.deepEqual(centered.facecamContent, centered.facecamSlot);

  // Extreme X/Y values clamp cleanly inside the canvas boundaries
  const cornerClamped = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'circle',
    facecamCircleX: 100,
    facecamCircleY: 0,
    facecamCircleSize: 55,
  });
  assert.ok(cornerClamped.facecamSlot.x >= 0);
  assert.ok(cornerClamped.facecamSlot.y >= 0);
  assert.ok(cornerClamped.facecamSlot.x + cornerClamped.facecamSlot.w <= 1080);
  assert.ok(cornerClamped.facecamSlot.y + cornerClamped.facecamSlot.h <= 1920);
  assert.deepEqual(cornerClamped.gameplayContent, cornerClamped.gameplaySlot);
});

test('computeSplitLayoutGeometry scales and fits main gameplay screen without side cropping', () => {
  // 16:9 source in 9:16 canvas at 70% size keeps full 1080px width and reduces height to un-crop sides
  const wideReveal = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'circle',
    mainScreenSize: 0.7,
    mainScreenFit: 'cover',
    sourceAR: 16 / 9,
    mainScreenY: 75,
  });
  assert.equal(wideReveal.gameplayContent.w, 1080);
  assert.equal(wideReveal.gameplayContent.h, 1344);
  assert.equal(wideReveal.gameplayContent.x, 0);
  assert.ok(wideReveal.gameplayContent.y > (1920 - wideReveal.gameplayContent.h) / 2);

  // Below natural 16:9 fit height (30% = 576px < 608px), preserves full uncropped 16:9 aspect ratio
  const smallUncropped = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'circle',
    mainScreenSize: 0.3,
    mainScreenFit: 'cover',
    sourceAR: 16 / 9,
    mainScreenY: 50,
  });
  assert.equal(smallUncropped.gameplayContent.h, 576);
  assert.ok(Math.abs(smallUncropped.gameplayContent.w / smallUncropped.gameplayContent.h - 16 / 9) < 0.02);

  const contained = computeSplitLayoutGeometry({
    stageW: 1080,
    stageH: 1920,
    splitDirection: 'circle',
    mainScreenSize: 1,
    mainScreenFit: 'contain',
    sourceAR: 16 / 9,
    mainScreenY: 60,
  });
  assert.equal(contained.gameplayContent.w, 1080);
  assert.ok(Math.abs(contained.gameplayContent.h - 608) <= 2);
  assert.ok(contained.gameplayContent.y > 0 && contained.gameplayContent.y + contained.gameplayContent.h <= 1920);
});


