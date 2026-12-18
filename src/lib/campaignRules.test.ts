import test from 'node:test';
import assert from 'node:assert/strict';
import type { CampaignProfile, ClipCandidate, VideoProject } from '../types';
import {
  buildCampaignFixPatch,
  computeCampaignCheckInputHash,
  createBlankCampaignProfile,
  duplicateCampaignProfile,
  evaluateCampaignCompliance,
  normalizeHashtag,
  normalizeMention,
  sanitizeCampaignProfile,
} from './campaignRules';

function makeSampleProject(overrides: Partial<VideoProject> = {}): VideoProject {
  return {
    id: 'proj_1',
    originalName: 'CreatorPodcast_Episode42.mp4',
    sizeBytes: 12_000_000,
    duration: 120,
    width: 1920,
    height: 1080,
    fps: 30,
    hasAudio: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    sourceUrl: '/api/videos/proj_1/source',
    thumbnailCount: 3,
    transcript: [
      { id: 't1', start: 0, end: 5, text: 'Welcome back everyone to CreatorPodcast.' },
      { id: 't2', start: 5, end: 12, text: 'Here is how to grow fast with short clips.' },
      { id: 't3', start: 12, end: 22, text: 'Never skip the opening three second hook.' },
    ],
    clips: [],
    ...overrides,
  };
}

function makeSampleClip(overrides: Partial<ClipCandidate> = {}): ClipCandidate {
  return {
    id: 'clip_1',
    title: 'How to Grow Fast with Short Clips',
    hook: 'Never skip the opening hook',
    viralityScore: 90,
    scoreBreakdown: { hook: 92, flow: 88, value: 90, trend: 86 },
    category: 'Creator',
    startTime: 2,
    endTime: 20, // 18s
    reason: 'Strong opening hook',
    focusX: 0.5,
    focusY: 0.5,
    aspectRatio: '9:16',
    cropMode: 'fill',
    captionStyle: 'hormozi',
    captionPosition: 'bottom',
    captionSize: 'md',
    onScreenTextEnabled: true,
    onScreenTexts: [{ id: 'os1', text: 'WATCH TIL END', start: 2, end: 5 }],
    captions: [
      { id: 'c1', start: 2.2, end: 5.5, text: 'Here is how to grow fast' },
      { id: 'c2', start: 5.5, end: 9.0, text: 'Never skip the opening hook' },
    ],
    socialCaption: 'Grow faster with this tip #CreatorBounty @brandpartner',
    backgroundMusicEnabled: false,
    sfxEnabled: false,
    ...overrides,
  };
}

function makeCampaignProfile(overrides: Partial<CampaignProfile> = {}): CampaignProfile {
  return {
    ...createBlankCampaignProfile('Brand Bounty Q4'),
    id: 'cmp_q4',
    allowedSources: ['CreatorPodcast'],
    allowedPlatforms: ['tiktok', 'instagram'],
    requiredAspectRatio: '9:16',
    minDurationSec: 15,
    maxDurationSec: 30,
    requiredHashtags: ['#CreatorBounty', '#Shorts'],
    requiredMentions: ['@brandpartner'],
    requiredOnScreenText: ['WATCH TIL END'],
    requiredIntroText: 'WATCH TIL END',
    requiredOutroText: 'Follow @brandpartner',
    prohibitedContent: ['gambling', 'crypto scam'],
    copyrightMusicRule: 'no-bgm',
    minQuality: '1080p',
    customInstructions: [
      { id: 'cust_1', text: 'Speaker face must remain centered', required: true },
      { id: 'cust_2', text: 'Avoid fast strobe transitions', required: false },
    ],
    ...overrides,
  };
}

test('sanitizes hashtags, mentions, and duplicates profiles cleanly', () => {
  assert.equal(normalizeHashtag('viral '), '#viral');
  assert.equal(normalizeMention('creator'), '@creator');

  const sanitized = sanitizeCampaignProfile({
    name: 'Test Campaign',
    requiredHashtags: ['bounty', '#Bounty', 'clips'],
    requiredMentions: ['brand', '@Brand'],
    allowedPlatforms: ['tiktok', 'invalid-platform'],
    minDurationSec: 25,
    maxDurationSec: 15,
    customInstructions: [{ text: 'Keep branding visible', required: true }],
  });

  assert.ok(sanitized);
  assert.deepEqual(sanitized.requiredHashtags, ['#bounty', '#clips']);
  assert.deepEqual(sanitized.requiredMentions, ['@brand']);
  assert.deepEqual(sanitized.allowedPlatforms, ['tiktok']);
  // maxDurationSec clamps >= minDurationSec when both set
  assert.equal(sanitized.maxDurationSec, 25);

  const copy = duplicateCampaignProfile(sanitized);
  assert.notEqual(copy.id, sanitized.id);
  assert.equal(copy.name, 'Test Campaign (Copy)');
});

test('never marks unchecked platform, prohibited content, or custom instructions as passed', () => {
  const project = makeSampleProject();
  const clip = makeSampleClip({
    targetPlatform: undefined,
    campaignAiCheck: undefined,
  });
  const profile = makeCampaignProfile();

  const report = evaluateCampaignCompliance({
    profile,
    project,
    clip,
    exportQuality: '1080p',
  });

  const platformRule = report.rules.find((r) => r.id === 'allowed-platforms');
  const prohibitedRule = report.rules.find((r) => r.id === 'prohibited-content');
  const customRule1 = report.rules.find((r) => r.id === 'custom:cust_1');

  assert.equal(platformRule?.status, 'not_checked');
  assert.equal(prohibitedRule?.status, 'not_checked');
  assert.equal(customRule1?.status, 'not_checked');
  assert.ok(report.counts.notChecked >= 3);
});

test('automatically checks aspect ratio, duration, quality, hashtags, mentions, and required text', () => {
  const project = makeSampleProject();
  const clip = makeSampleClip({
    aspectRatio: '16:9',
    startTime: 0,
    endTime: 45, // 45s > max 30s
    targetPlatform: 'youtube', // disallowed (only tiktok, instagram)
    socialCaption: 'Only caption without required tags',
    backgroundMusicEnabled: true,
    backgroundMusicTrack: 'joyful-chess',
  });
  const profile = makeCampaignProfile();

  const report = evaluateCampaignCompliance({
    profile,
    project,
    clip,
    exportQuality: '720p',
  });

  const byId = Object.fromEntries(report.rules.map((r) => [r.id, r]));
  assert.equal(byId['source-allowed'].status, 'passed');
  assert.equal(byId['required-text'].status, 'passed');
  assert.equal(byId['required-intro'].status, 'passed');
  assert.equal(byId['aspect-ratio'].status, 'failed');
  assert.equal(byId['clip-duration'].status, 'failed');
  assert.equal(byId['min-quality'].status, 'failed');
  assert.equal(byId['allowed-platforms'].status, 'failed');
  assert.equal(byId['required-hashtags'].status, 'failed');
  assert.equal(byId['required-mentions'].status, 'failed');
  assert.equal(byId['copyright-music'].status, 'failed');
  assert.equal(byId['required-outro'].status, 'failed');
  assert.ok(report.counts.failedMandatory >= 6);
});

test('rule-based suggested fixes generate real non-destructive patches', () => {
  const project = makeSampleProject();
  const outroAsset = makeSampleProject({ id: 'outro_asset_1', originalName: 'Brand_Outro.mp4' });
  const profile = makeCampaignProfile({
    requiredOutroAssetProjectId: 'outro_asset_1',
  });
  const clip = makeSampleClip({
    aspectRatio: '16:9',
    startTime: 2,
    endTime: 40, // 38s
    socialCaption: 'Initial caption',
    backgroundMusicEnabled: true,
    backgroundMusicTrack: 'joyful-chess',
  });

  const arFix = buildCampaignFixPatch({
    fixKind: 'set-aspect-ratio',
    profile,
    project,
    clip,
  });
  assert.equal(arFix.clipPatch?.aspectRatio, '9:16');

  const trimFix = buildCampaignFixPatch({
    fixKind: 'trim-to-max',
    profile,
    project,
    clip,
  });
  assert.equal(trimFix.clipPatch?.endTime, 32);

  const hashFix = buildCampaignFixPatch({
    fixKind: 'add-hashtags',
    profile,
    project,
    clip,
  });
  assert.ok(hashFix.clipPatch?.socialCaption?.includes('#CreatorBounty'));
  assert.ok(hashFix.clipPatch?.socialCaption?.includes('#Shorts'));

  const outroFix = buildCampaignFixPatch({
    fixKind: 'insert-outro',
    profile,
    project,
    clip,
    allProjects: [project, outroAsset],
  });
  assert.equal(outroFix.clipPatch?.splitSecondaryProjectId, 'outro_asset_1');
  assert.equal(outroFix.clipPatch?.cropMode, 'split');

  const musicFix = buildCampaignFixPatch({
    fixKind: 'mute-bgm-sfx',
    profile,
    project,
    clip,
  });
  assert.equal(musicFix.clipPatch?.backgroundMusicEnabled, false);
});

test('AI check results apply only when hash matches and invalidate when clip text changes', () => {
  const project = makeSampleProject();
  const profile = makeCampaignProfile();
  const clip = makeSampleClip({ targetPlatform: 'tiktok' });
  const hash = computeCampaignCheckInputHash(profile, project, clip);

  const checkedClip: ClipCandidate = {
    ...clip,
    campaignAiCheck: {
      checkedAt: '2026-12-16T12:00:00.000Z',
      campaignId: profile.id,
      inputHash: hash,
      modelLabel: 'Gemini 4 Flash',
      isOfflineHeuristic: false,
      prohibitedVerdict: { status: 'passed', explanation: 'No prohibited topics found.' },
      customRuleVerdicts: {
        cust_1: { status: 'warning', explanation: 'Verify framing on second half.' },
      },
    },
  };

  const reportFresh = evaluateCampaignCompliance({
    profile,
    project,
    clip: checkedClip,
    exportQuality: '1080p',
  });
  assert.equal(
    reportFresh.rules.find((r) => r.id === 'prohibited-content')?.status,
    'passed'
  );
  assert.equal(
    reportFresh.rules.find((r) => r.id === 'prohibited-content')?.aiAssisted,
    true
  );
  assert.equal(
    reportFresh.rules.find((r) => r.id === 'custom:cust_1')?.status,
    'warning'
  );

  // Edit clip text -> stale AI check must revert to not_checked
  const editedClip: ClipCandidate = {
    ...checkedClip,
    title: 'Edited New Title',
  };
  const reportStale = evaluateCampaignCompliance({
    profile,
    project,
    clip: editedClip,
    exportQuality: '1080p',
  });
  assert.equal(
    reportStale.rules.find((r) => r.id === 'prohibited-content')?.status,
    'not_checked'
  );
  assert.equal(
    reportStale.rules.find((r) => r.id === 'custom:cust_1')?.status,
    'not_checked'
  );
});

import { CAMPAIGN_GROUP_ORDER, syncProfileFromExtractedRules } from './campaignRules';

test('CAMPAIGN_GROUP_ORDER uses the 7 required review groups and syncs extractedRules honestly', () => {
  assert.deepEqual(CAMPAIGN_GROUP_ORDER, [
    'video',
    'content',
    'platform',
    'hashtags',
    'restrictions',
    'submission',
    'other',
  ]);

  const base = createBlankCampaignProfile('Whop Streamer Bounty');
  const withExtracted: CampaignProfile = {
    ...base,
    originalInstructionsRaw:
      'Post vertical 9:16 clips 15-45s at 1080p on TikTok & Reels with #StreamBounty @host. Must be from Twitch VODs. No copyrighted BGM. Do good edits (maybe bonus?). Submit link in Discord.',
    extractedRules: [
      {
        id: 'ex_1',
        group: 'video',
        aspectKey: 'aspect_ratio',
        name: 'Aspect Ratio',
        requirement: 'Vertical 9:16 format required',
        required: true,
        confidence: 'high',
        sourceText: 'vertical 9:16 clips',
        structuredValue: { aspectRatio: '9:16' },
      },
      {
        id: 'ex_2',
        group: 'video',
        aspectKey: 'clip_duration',
        name: 'Duration',
        requirement: '15–45 seconds',
        required: true,
        confidence: 'high',
        structuredValue: { minDurationSec: 15, maxDurationSec: 45 },
      },
      {
        id: 'ex_3',
        group: 'hashtags',
        aspectKey: 'required_hashtags',
        name: 'Hashtags',
        requirement: 'Include #StreamBounty',
        required: true,
        confidence: 'high',
        structuredValue: { hashtags: ['#StreamBounty'] },
      },
      {
        id: 'ex_4',
        group: 'submission',
        aspectKey: 'submission_requirements',
        name: 'Submission Portal',
        requirement: 'Submit clip link inside campaign Discord',
        required: true,
        confidence: 'high',
      },
      {
        id: 'ex_5',
        group: 'other',
        aspectKey: 'additional_instructions',
        name: 'Bonus Quality Criteria',
        requirement: 'Unclear what qualifies as "good edits" for bonus payout',
        required: false,
        confidence: 'unclear',
        isUnclear: true,
        sourceText: 'Do good edits (maybe bonus?)',
      },
    ],
  };

  const synced = syncProfileFromExtractedRules(withExtracted);
  assert.equal(synced.requiredAspectRatio, '9:16');
  assert.equal(synced.minDurationSec, 15);
  assert.equal(synced.maxDurationSec, 45);
  assert.deepEqual(synced.requiredHashtags, ['#StreamBounty']);
  assert.deepEqual(synced.submissionRequirements, ['Submit clip link inside campaign Discord']);

  const report = evaluateCampaignCompliance({
    profile: synced,
    project: makeSampleProject(),
    clip: makeSampleClip({ socialCaption: 'Check this out #StreamBounty' }),
    exportQuality: '1080p',
  });

  const unclearRule = report.rules.find((r) => r.id === 'custom:ex_5');
  assert.equal(unclearRule?.status, 'unclear');
  assert.equal(report.counts.unclear, 1);
  assert.equal(report.rules.find((r) => r.id === 'submission:0')?.group, 'submission');
});

