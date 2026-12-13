import test from "node:test";
import assert from "node:assert/strict";
import {
  parseFfmpegSilenceDetect,
  remapRelativeTimeAfterSilenceRemoval,
  remapTimelineForRemovedSilence,
} from "./silenceRemoval.ts";
import type {
  PodcastAudioSfxCue,
  PodcastBrollItem,
  PodcastDialogueTurn,
  PodcastShotSegment,
} from "../types.ts";

test("parseFfmpegSilenceDetect parses silence spans, preserves speech padding, and compacts duration", () => {
  const stderr = [
    "[silencedetect @ 0x1] silence_start: 2.000",
    "[silencedetect @ 0x1] silence_end: 4.500 | silence_duration: 2.500",
    "[silencedetect @ 0x1] silence_start: 7.000",
    "[silencedetect @ 0x1] silence_end: 8.600 | silence_duration: 1.600",
  ].join("\n");

  const plan = parseFfmpegSilenceDetect(stderr, 10.0);
  assert.equal(plan.originalDuration, 10);
  assert.equal(plan.keepSegments.length, 3);
  assert.ok(plan.savedSec > 3.0 && plan.savedSec < 4.1);
  assert.equal(plan.keepSegments[0].start, 0);
  assert.ok(plan.keepSegments[0].end > 2.0, "Should retain after-speech pad before gap cut");
  assert.equal(
    plan.keepSegments[plan.keepSegments.length - 1].outEnd,
    plan.trimmedDuration
  );
});

test("parseFfmpegSilenceDetect returns single full segment when no meaningful silence is present", () => {
  const plan = parseFfmpegSilenceDetect("", 12.4);
  assert.equal(plan.keepSegments.length, 1);
  assert.equal(plan.savedSec, 0);
  assert.equal(plan.trimmedDuration, 12.4);
});

test("remapRelativeTimeAfterSilenceRemoval + remapTimelineForRemovedSilence keep words, shots, B-roll, and SFX synchronized", () => {
  const keepSegments = [
    { start: 0, end: 2.14, outStart: 0, outEnd: 2.14 },
    { start: 4.36, end: 10.0, outStart: 2.14, outEnd: 7.78 },
  ];

  assert.equal(remapRelativeTimeAfterSilenceRemoval(1.0, keepSegments), 1.0);
  assert.equal(remapRelativeTimeAfterSilenceRemoval(3.2, keepSegments), 2.14);
  assert.equal(remapRelativeTimeAfterSilenceRemoval(6.36, keepSegments), 4.14);

  const dialogue: PodcastDialogueTurn[] = [
    {
      id: "t1",
      speakerId: "spk_1",
      start: 10.2,
      end: 12.0,
      text: "First point",
      words: [
        { word: "First", start: 10.2, end: 10.9 },
        { word: "point", start: 10.9, end: 12.0 },
      ],
    },
    {
      id: "t2",
      speakerId: "spk_2",
      start: 15.0,
      end: 18.0,
      text: "Second response",
      words: [
        { word: "Second", start: 15.0, end: 16.4 },
        { word: "response", start: 16.4, end: 18.0 },
      ],
    },
  ];
  const shots: PodcastShotSegment[] = [
    {
      id: "s1",
      start: 10,
      end: 14.36,
      shotType: "single-closeup",
      primarySpeakerId: "spk_1",
      transition: "cut",
      transitionDuration: 0.12,
    },
    {
      id: "s2",
      start: 14.36,
      end: 20,
      shotType: "single-closeup",
      primarySpeakerId: "spk_2",
      transition: "zoom-in",
      transitionDuration: 0.16,
    },
  ];
  const broll: PodcastBrollItem[] = [
    {
      id: "b1",
      start: 15.36,
      end: 17.36,
      topic: "Chart",
      query: "chart",
      reason: "Support",
      sourceType: "suggested",
      transitionDuration: 0.2,
      enabled: true,
    },
  ];
  const sfxCues: PodcastAudioSfxCue[] = [
    { id: "c1", sfxId: "ding", name: "Ding", start: 16.36, volume: 0.9 },
  ];

  const remapped = remapTimelineForRemovedSilence({
    clipStart: 10,
    clipEnd: 20,
    dialogue,
    shots,
    broll,
    sfxCues,
    keepSegments,
  });

  assert.equal(remapped.newClipStart, 10);
  assert.equal(remapped.newClipEnd, 17.78);
  assert.equal(remapped.dialogue[1].start, 12.78);
  assert.equal(remapped.dialogue[1].end, 15.78);
  assert.equal(remapped.broll[0].start, 13.14);
  assert.equal(remapped.broll[0].end, 15.14);
  assert.equal(remapped.sfxCues[0].start, 14.14);
  assert.equal(remapped.shots[remapped.shots.length - 1].end, 17.78);
});
