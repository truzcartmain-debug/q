import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNormalizedSocialContent,
  cleanNaturalCopy,
  detectClipEnergyProfile,
  normalizeHashtags,
  validateAndRefineClipEdit,
} from './aiEditingQuality.ts';
import type { ClipCandidate } from '../types.ts';

function makeBaseClip(overrides: Partial<ClipCandidate> = {}): ClipCandidate {
  return {
    id: 'clip_1',
    title: 'How to structure your morning routine',
    hook: 'Most people miss this calm habit in the first hour.',
    viralityScore: 84,
    scoreBreakdown: { hook: 82, flow: 85, value: 88, trend: 80 },
    category: 'Podcast',
    startTime: 2,
    endTime: 24,
    reason: 'Clear calm advice explaining a practical framework.',
    focusX: 0.5,
    aspectRatio: '9:16',
    cropMode: 'fill',
    colorGrade: 'viral-hdr',
    sharpness: 85,
    beatPulse: true,
    impactShake: true,
    impactFlash: true,
    endingEffect: 'busted',
    endingEmoji: '😂',
    captionStyle: 'hormozi',
    captionAnimation: 'blur-slam',
    captionPosition: 'bottom',
    captionMode: 'phrase',
    captionSize: 'md',
    captions: [
      { id: 'c1', start: 0.5, end: 5, text: 'Here is a simple framework for focus.' },
      { id: 'c2', start: 5, end: 28, text: 'Start with clarity before checking notifications.' },
    ],
    ...overrides,
  };
}

test('validateAndRefineClipEdit removes gratuitous shake/flash/busted FX on calm clips and clamps captions', () => {
  const { clip, qualityReport } = validateAndRefineClipEdit({
    clip: makeBaseClip(),
    sourceDuration: 40,
    videoMode: 'standard',
    autoApplyAiEdits: true,
  });

  assert.equal(clip.beatPulse, false);
  assert.equal(clip.impactShake, false);
  assert.equal(clip.impactFlash, false);
  assert.equal(clip.endingEffect, 'none');
  assert.equal(clip.endingEmoji, '');
  assert.equal(clip.captionAnimation, 'word-pop');
  assert.equal(clip.sharpness, 60);
  assert.equal(clip.captions[0].start, 2);
  assert.equal(clip.captions[1].end, 24);
  assert.ok(qualityReport.refinementsApplied.length >= 3);
  assert.ok(qualityReport.passed);
  assert.ok(qualityReport.score >= 80);
});

test('validateAndRefineClipEdit keeps high-energy FX on genuine high-energy clips without unrelated busted ending', () => {
  const profile = detectClipEnergyProfile({
    title: 'Insane 1v4 clutch win in final round',
    hook: 'No way he pulled off that shot!',
    hookType: 'Unexpected Moment',
    hookScore: 91,
    videoMode: 'streamer',
  });
  assert.equal(profile.energy, 'high');
  assert.equal(profile.isComedicFail, false);

  const { clip } = validateAndRefineClipEdit({
    clip: makeBaseClip({
      title: 'Insane 1v4 clutch win in final round',
      hook: 'No way he pulled off that shot!',
      reason: 'Wild clutch play with crowd screaming.',
      hookType: 'Unexpected Moment',
      hookScore: 91,
    }),
    sourceDuration: 40,
    videoMode: 'streamer',
    autoApplyAiEdits: true,
  });

  assert.equal(clip.impactShake, true);
  assert.equal(clip.impactFlash, true);
  assert.equal(clip.endingEffect, 'none');
});

test('validateAndRefineClipEdit keeps comedic busted ending when moment is an actual fail/caught clip', () => {
  const { clip } = validateAndRefineClipEdit({
    clip: makeBaseClip({
      title: 'Caught red-handed trying to sneak past',
      hook: 'Instant regret the moment he turned around',
      reason: 'Funny busted fail reaction.',
      hookType: 'Unexpected Moment',
      hookScore: 88,
    }),
    sourceDuration: 40,
    videoMode: 'streamer',
    autoApplyAiEdits: true,
  });

  assert.equal(clip.endingEffect, 'busted');
});

test('validateAndRefineClipEdit strips FX for gaming-hook mode and flags empty captions', () => {
  const { clip, qualityReport } = validateAndRefineClipEdit({
    clip: makeBaseClip({ captions: [] }),
    sourceDuration: 30,
    videoMode: 'gaming-hook',
    autoApplyAiEdits: true,
  });

  assert.equal(clip.beatPulse, false);
  assert.equal(clip.colorGrade, 'none');
  assert.equal(clip.captionAnimation, 'none');
  assert.equal(qualityReport.passed, false);
  assert.ok(qualityReport.issues.some((i) => i.includes('No captions')));
});

test('social copy helpers separate title/description/caption, clean clickbait, and deduplicate hashtags', () => {
  assert.equal(
    cleanNaturalCopy("You won't believe how calm this workflow actually is"),
    'how calm this workflow actually is'
  );
  assert.deepEqual(normalizeHashtags(['#Focus', 'focus', 'Morning Routine', 'a', '#Productivity']), [
    '#Focus',
    '#MorningRoutine',
    '#Productivity',
  ]);

  const social = buildNormalizedSocialContent({
    title: 'How a 10-minute reset changes deep work',
    description: 'A quick breakdown of clearing visual clutter before opening your inbox.',
    socialCaption: 'Ten quiet minutes before checking email makes the whole morning feel lighter.',
    hashtags: ['#DeepWork', 'FocusTips', '#deepwork'],
    platform: 'youtube',
    modelUsed: 'gemini-2.5-flash',
  });

  assert.equal(social.videoTitle, 'How a 10-minute reset changes deep work');
  assert.notEqual(social.videoDescription, social.socialCaption);
  assert.deepEqual(social.hashtags, ['#DeepWork', '#FocusTips']);
  assert.equal(social.platform, 'youtube');
});
