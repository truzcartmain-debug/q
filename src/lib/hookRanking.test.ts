import test from "node:test";
import assert from "node:assert/strict";
import type { ClipCandidate } from "../types.ts";
import {
  buildHookAnalysisSummary,
  clampHookWindow,
  getClipQualityBadge,
  getEffectiveHookScore,
  isPriorityHook,
  normalizeHookType,
  rankClipsByHookPriority,
} from "./hookRanking.ts";

function makeClip(overrides: Partial<ClipCandidate>): ClipCandidate {
  return {
    id: overrides.id || "c1",
    title: overrides.title || "Test Clip",
    hook: overrides.hook || "Wait until you hear this",
    viralityScore: overrides.viralityScore ?? 80,
    scoreBreakdown: overrides.scoreBreakdown ?? { hook: 75, flow: 80, value: 80, trend: 75 },
    category: overrides.category || "Highlight",
    startTime: overrides.startTime ?? 10,
    endTime: overrides.endTime ?? 30,
    reason: overrides.reason || "Test reason",
    focusX: 0.5,
    aspectRatio: "9:16",
    cropMode: "fill",
    captionStyle: "hormozi",
    captionPosition: "bottom",
    captionSize: "md",
    captions: [],
    ...overrides,
  };
}

test("prioritizes clips with Hook Score strictly above 80 first, ranked strongest-to-weakest", () => {
  const c80 = makeClip({ id: "boundary_80", hookScore: 80, viralityScore: 98, startTime: 2 });
  const c81 = makeClip({ id: "priority_81", hookScore: 81, viralityScore: 72, startTime: 25 });
  const c95 = makeClip({ id: "priority_95", hookScore: 95, viralityScore: 88, startTime: 40 });
  const c62 = makeClip({ id: "weak_62", hookScore: 62, viralityScore: 90, startTime: 5 });

  const ranked = rankClipsByHookPriority([c62, c80, c81, c95]);
  assert.deepEqual(
    ranked.map((c) => c.id),
    ["priority_95", "priority_81", "boundary_80", "weak_62"]
  );
  assert.equal(isPriorityHook(c95), true);
  assert.equal(isPriorityHook(c81), true);
  assert.equal(isPriorityHook(c80), false);
  assert.equal(isPriorityHook(c62), false);
});

test("falls back cleanly to scoreBreakdown.hook when hookScore is not yet set", () => {
  const unscannedStrong = makeClip({
    id: "u1",
    scoreBreakdown: { hook: 86, flow: 75, value: 75, trend: 75 },
    viralityScore: 78,
  });
  const unscannedWeak = makeClip({
    id: "u2",
    scoreBreakdown: { hook: 64, flow: 90, value: 90, trend: 90 },
    viralityScore: 89,
  });

  assert.equal(getEffectiveHookScore(unscannedStrong), 86);
  assert.equal(isPriorityHook(unscannedStrong), true);
  assert.equal(rankClipsByHookPriority([unscannedWeak, unscannedStrong])[0].id, "u1");
});

test("normalizes multimodal hook types into canonical categories", () => {
  assert.equal(normalizeHookType("Shocking opening confession"), "Shocking Statement");
  assert.equal(normalizeHookType("Direct question to viewer"), "Question");
  assert.equal(normalizeHookType("Curiosity gap teaser"), "Curiosity");
  assert.equal(normalizeHookType("Intense rage / panic reaction"), "Strong Emotion");
  assert.equal(normalizeHookType("Sudden unexpected plot twist"), "Unexpected Moment");
  assert.equal(normalizeHookType("Bold contrarian claim"), "Bold Claim");
  assert.equal(normalizeHookType("Rapid visual motion contrast"), "Visual Contrast");
});

test("clamps 2-second hook window strictly inside the clip opening", () => {
  const win = clampHookWindow(14.0, 28.0, 14.2, 16.0);
  assert.equal(win.hookTimestampStart, 14.2);
  assert.equal(win.hookTimestampEnd, 16.0);

  const clampedLate = clampHookWindow(10.0, 11.4, 20.0, 25.0);
  assert.ok(clampedLate.hookTimestampStart >= 10.0);
  assert.ok(clampedLate.hookTimestampEnd <= 11.4);
  assert.ok(clampedLate.hookTimestampEnd > clampedLate.hookTimestampStart);
});

test("buildHookAnalysisSummary marks >80 hooks as priority and preserves signals", () => {
  const summary = buildHookAnalysisSummary({
    clipStart: 12.0,
    clipEnd: 27.5,
    hookScore: 91,
    hookType: "Question",
    hookTimestampStart: 12.1,
    hookTimestampEnd: 13.8,
    openingTranscript: "Wait, why did nobody check the vault?",
    audioSignal: "Sharp vocal spike at +0.12s",
    visualSignal: "Sudden wide-eyed zoom in opening frames",
    reason: "Immediate question + vocal shock eliminates scroll-past latency.",
  });

  assert.equal(summary.hookScore, 91);
  assert.equal(summary.hookType, "Question");
  assert.equal(summary.isPriority, true);
  assert.equal(summary.hookTimestampStart, 12.1);
  assert.equal(summary.hookTimestampEnd, 13.8);
});

test("getClipQualityBadge assigns Best for top-ranked or high-score clips and Good otherwise", () => {
  const topClip = makeClip({ id: "t1", hookScore: 76, viralityScore: 81 });
  const prioClip = makeClip({ id: "t2", hookScore: 85, viralityScore: 79 });
  const goodClip = makeClip({ id: "t3", hookScore: 74, viralityScore: 78 });

  assert.equal(getClipQualityBadge(topClip, true), "Best");
  assert.equal(getClipQualityBadge(prioClip, false), "Best");
  assert.equal(getClipQualityBadge(goodClip, false), "Good");
});
