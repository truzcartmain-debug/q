import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeCinematicGlowHammerWindows } from "./mediaPipeline.ts";

describe("computeCinematicGlowHammerWindows", () => {
  it("aligns hammer beat windows with captionMaxWords chunking and mix-all beat order", () => {
    const sampleCaptions = [
      {
        id: "c1",
        start: 0.2,
        end: 3.4,
        text: "NEVER GIVE UP NOW BRO",
        words: [
          { word: "NEVER", start: 0.2, end: 0.8 },
          { word: "GIVE", start: 0.8, end: 1.4 },
          { word: "UP", start: 1.4, end: 2.0 },
          { word: "NOW", start: 2.0, end: 2.7 },
          { word: "BRO", start: 2.7, end: 3.4 },
        ],
      },
    ];

    const singleWordWindows = computeCinematicGlowHammerWindows({
      captions: sampleCaptions,
      outW: 720,
      outH: 1280,
      safeStart: 0,
      safeEnd: 5,
      captionMode: "phrase",
      captionMaxWords: 1,
      captionPosition: "bottom",
      captionSize: "md",
      cinematicGlowConfig: { presetId: "mix-all" },
      censorProfanity: false,
    });
    assert.equal(singleWordWindows.length, 2);
    assert.ok(singleWordWindows[0].fadeInStart < 0.3 && singleWordWindows[1].fadeInStart >= 1.9);

    const twoWordWindows = computeCinematicGlowHammerWindows({
      captions: sampleCaptions,
      outW: 720,
      outH: 1280,
      safeStart: 0,
      safeEnd: 5,
      captionMode: "phrase",
      captionMaxWords: 2,
      captionPosition: "bottom",
      captionSize: "md",
      cinematicGlowConfig: { presetId: "mix-all" },
      censorProfanity: false,
    });
    assert.equal(twoWordWindows.length, 1);
    assert.ok(twoWordWindows[0].fadeInStart >= 0.7 && twoWordWindows[0].fadeOutEnd <= 1.5);
    assert.ok(twoWordWindows[0].sizePx >= 16 && twoWordWindows[0].sizePx % 2 === 0);

    const fiveWordWindows = computeCinematicGlowHammerWindows({
      captions: sampleCaptions,
      outW: 720,
      outH: 1280,
      safeStart: 0,
      safeEnd: 5,
      captionMode: "phrase",
      captionMaxWords: 5,
      captionPosition: "bottom",
      captionSize: "md",
      cinematicGlowConfig: { presetId: "mix-all" },
      censorProfanity: false,
    });
    assert.equal(fiveWordWindows.length, 1);
    assert.ok(fiveWordWindows[0].fadeInStart >= 1.9 && fiveWordWindows[0].fadeOutEnd <= 3.5);
  });
});
