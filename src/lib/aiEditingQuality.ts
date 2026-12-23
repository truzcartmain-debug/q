import type { AiEditStyle, CaptionBeat, ClipCandidate, HookType, VideoMode } from '../types.ts';

export interface ClipEditingQualityInput {
  clip: ClipCandidate;
  sourceDuration: number;
  videoMode?: VideoMode;
  autoApplyAiEdits?: boolean;
  autoEditStyle?: AiEditStyle;
  presetForcesFx?: boolean;
  targetMinDuration?: number;
  targetMaxDuration?: number;
}

export interface ClipEditingQualityResult {
  clip: ClipCandidate;
  qualityReport: NonNullable<ClipCandidate['qualityReport']>;
}

const HIGH_ENERGY_KEYWORDS =
  /\b(clutch|insane|crazy|rage|scream|explode|boom|shot|kill|win|victory|epic|shock|wtf|no way|omg|fail|busted|caught|knockout|slam|drop|chase|escape|twist|reveal|panic|wild|intense|hype)\b/i;

const COMEDIC_FAIL_KEYWORDS =
  /\b(busted|caught|fail|karma|roasted|instant regret|oops|awkward|embarrass|exposed|rickroll|prank|troll|wrecked)\b/i;

const CALM_STORY_KEYWORDS =
  /\b(explain|story|lesson|advice|tutorial|tip|guide|review|calm|podcast|interview|conversation|reflect|mindset|honest|thought|framework|history|summary)\b/i;

const CLICKBAIT_TITLE_PATTERNS = [
  /\byou won'?t believe\b/gi,
  /\bthis will blow your mind\b/gi,
  /\bwatch till the end!*\b/gi,
  /\bshocking truth about\b/gi,
  /\b100%\s+real\b/gi,
  /\bnot clickbait\b/gi,
  /\bdoctors hate\b/gi,
];

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function detectClipEnergyProfile(params: {
  title?: string;
  hook?: string;
  reason?: string;
  category?: string;
  hookType?: HookType | string;
  hookScore?: number;
  transcriptText?: string;
  videoMode?: VideoMode;
}): {
  energy: 'calm' | 'moderate' | 'high';
  isComedicFail: boolean;
  reasons: string[];
} {
  const combined = [
    params.title || '',
    params.hook || '',
    params.reason || '',
    params.category || '',
    params.transcriptText || '',
  ]
    .join(' ')
    .trim();

  const reasons: string[] = [];
  const hasHighEnergyWords = HIGH_ENERGY_KEYWORDS.test(combined);
  const hasCalmWords = CALM_STORY_KEYWORDS.test(combined);
  const isComedicFail = COMEDIC_FAIL_KEYWORDS.test(combined);
  const hookScore = Number(params.hookScore ?? 0);
  const highHookType =
    params.hookType === 'Shocking Statement' ||
    params.hookType === 'Unexpected Moment' ||
    params.hookType === 'Strong Emotion';

  if (hasHighEnergyWords) reasons.push('high-energy dialogue or event cues detected');
  if (highHookType && hookScore >= 82) reasons.push(`strong opening hook (${params.hookType})`);
  if (isComedicFail) reasons.push('comedic fail or caught-in-the-act moment detected');
  if (hasCalmWords) reasons.push('conversational or informational pacing detected');

  if (hasHighEnergyWords || (highHookType && hookScore >= 85)) {
    return { energy: 'high', isComedicFail, reasons };
  }
  if (hasCalmWords && !hasHighEnergyWords) {
    return { energy: 'calm', isComedicFail: false, reasons };
  }
  return {
    energy: params.videoMode === 'streamer' && hookScore >= 80 ? 'high' : 'moderate',
    isComedicFail,
    reasons,
  };
}

/**
 * Validates clip timing, captions, aspect/layout compatibility, and effect restraint.
 * Replaces gratuitous random/excessive effects with content-driven editing decisions.
 */
export function validateAndRefineClipEdit(input: ClipEditingQualityInput): ClipEditingQualityResult {
  const { clip, sourceDuration, videoMode, autoApplyAiEdits = true, autoEditStyle, presetForcesFx = false } = input;
  const issues: string[] = [];
  const refinementsApplied: string[] = [];

  const safeSourceDur = Math.max(0.5, Number.isFinite(sourceDuration) ? sourceDuration : clip.endTime || 1);
  let startTime = Number.isFinite(clip.startTime) ? clamp(clip.startTime, 0, safeSourceDur) : 0;
  let endTime = Number.isFinite(clip.endTime) ? clamp(clip.endTime, 0, safeSourceDur) : safeSourceDur;

  if (endTime <= startTime) {
    issues.push('Clip end time was not after start time.');
    startTime = 0;
    endTime = Math.min(safeSourceDur, Math.max(1, safeSourceDur));
    refinementsApplied.push('Reset clip range to valid source boundaries.');
  }

  const duration = Math.max(0.1, endTime - startTime);
  if (input.targetMinDuration && input.targetMinDuration > 0 && duration + 0.5 < Math.min(input.targetMinDuration, safeSourceDur)) {
    issues.push(`Clip duration (${duration.toFixed(1)}s) is shorter than target minimum (${input.targetMinDuration}s).`);
  }
  if (input.targetMaxDuration && input.targetMaxDuration > 0 && duration - 0.5 > input.targetMaxDuration) {
    issues.push(`Clip duration (${duration.toFixed(1)}s) exceeds target maximum (${input.targetMaxDuration}s).`);
  }

  // Validate & repair caption timing boundaries
  const cleanedCaptions: CaptionBeat[] = [];
  for (const b of Array.isArray(clip.captions) ? clip.captions : []) {
    const text = String(b?.text || '').trim();
    if (!text) continue;
    let bStart = Number.isFinite(b.start) ? b.start : startTime;
    let bEnd = Number.isFinite(b.end) ? b.end : bStart + 1.2;
    if (bStart < startTime - 0.05 || bEnd > endTime + 0.05) {
      bStart = clamp(bStart, startTime, Math.max(startTime, endTime - 0.2));
      bEnd = clamp(bEnd, Math.min(endTime, bStart + 0.2), endTime);
      refinementsApplied.push('Clamped caption beat timing inside clip boundaries.');
    }
    if (bEnd <= bStart) continue;
    cleanedCaptions.push({
      ...b,
      start: Number(bStart.toFixed(2)),
      end: Number(bEnd.toFixed(2)),
      text,
    });
  }

  // Content-driven editing restraint
  const transcriptText = cleanedCaptions.map((c) => c.text).join(' ');
  const profile = detectClipEnergyProfile({
    title: clip.title,
    hook: clip.hook,
    reason: clip.reason,
    category: clip.category,
    hookType: clip.hookType,
    hookScore: clip.hookScore,
    transcriptText,
    videoMode: videoMode || clip.aspectRatio ? videoMode : undefined,
  });

  let nextBeatPulse = Boolean(clip.beatPulse);
  let nextImpactShake = Boolean(clip.impactShake);
  let nextImpactFlash = Boolean(clip.impactFlash);
  let nextEndingEffect = clip.endingEffect || 'none';
  let nextEndingEmoji = clip.endingEmoji || '';
  let nextColorGrade = clip.colorGrade || 'none';
  let nextSharpness = Number.isFinite(clip.sharpness) ? clamp(Number(clip.sharpness), 0, 100) : 0;
  let nextCaptionAnim = clip.captionAnimation || 'word-pop';

  if (!autoApplyAiEdits) {
    if (nextBeatPulse || nextImpactShake || nextImpactFlash) {
      nextBeatPulse = false;
      nextImpactShake = false;
      nextImpactFlash = false;
      refinementsApplied.push('Disabled automatic impact FX because auto-apply edits is off.');
    }
  } else if (!presetForcesFx) {
    const wantsHeavyStyle = autoEditStyle === 'phonk-skull' || autoEditStyle === 'gaming-highlights';
    if (profile.energy === 'calm') {
      if (nextBeatPulse || nextImpactShake || nextImpactFlash) {
        nextBeatPulse = false;
        nextImpactShake = false;
        nextImpactFlash = false;
        refinementsApplied.push('Removed intense shake/flash/pulse FX to match calm storytelling pacing.');
      }
      if (nextEndingEffect !== 'none') {
        nextEndingEffect = 'none';
        nextEndingEmoji = '';
        refinementsApplied.push('Removed comedic ending overlay to preserve natural storytelling tone.');
      }
      if (nextCaptionAnim === 'blur-slam') {
        nextCaptionAnim = 'word-pop';
        refinementsApplied.push('Softened caption animation from blur-slam to word-pop for readability.');
      }
    } else if (profile.energy === 'moderate' && !wantsHeavyStyle) {
      if (nextImpactShake && nextImpactFlash) {
        nextImpactFlash = false;
        nextImpactShake = false;
        refinementsApplied.push('Removed simultaneous shake and flash FX to avoid visual clutter.');
      }
      if (nextEndingEffect === 'busted' && !profile.isComedicFail) {
        nextEndingEffect = 'none';
        nextEndingEmoji = '';
        refinementsApplied.push('Removed ending "busted" effect because no comedic fail cue was detected.');
      }
    } else if (profile.energy === 'high' && nextEndingEffect === 'busted' && !profile.isComedicFail) {
      nextEndingEffect = 'none';
      nextEndingEmoji = '';
      refinementsApplied.push('Kept ending clean instead of adding an unrelated "busted" overlay.');
    }
  }

  // Prevent excessive sharpening halos
  if (nextSharpness > 70) {
    nextSharpness = 60;
    refinementsApplied.push('Capped sharpness to 60 to avoid harsh halo artifacts.');
  }

  // Ensure gaming-hook stays clean
  if (videoMode === 'gaming-hook') {
    nextBeatPulse = false;
    nextImpactShake = false;
    nextImpactFlash = false;
    nextEndingEffect = 'none';
    nextEndingEmoji = '';
    nextCaptionAnim = 'none';
    nextColorGrade = 'none';
    nextSharpness = 0;
  }

  // Check on-screen text boundaries
  const cleanedOst = Array.isArray(clip.onScreenTexts)
    ? clip.onScreenTexts
        .map((item) => {
          const text = String(item?.text || '').trim();
          if (!text) return null;
          const s = clamp(Number.isFinite(item.start) ? item.start : startTime, startTime, Math.max(startTime, endTime - 0.3));
          const e = clamp(Number.isFinite(item.end) ? item.end : endTime, Math.min(endTime, s + 0.3), endTime);
          return { ...item, text, start: Number(s.toFixed(2)), end: Number(e.toFixed(2)) };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
    : undefined;

  // Score calculation (penalize genuine structural issues, reward clean restrained edits)
  let score = 92;
  score -= issues.length * 14;
  if (cleanedCaptions.length === 0) {
    score -= 10;
    issues.push('No captions generated for this clip.');
  }
  if (duration < 4 && safeSourceDur >= 6) {
    score -= 8;
    issues.push('Clip is very short and may feel abrupt.');
  }
  if (refinementsApplied.length > 0 && issues.length === 0) {
    score = Math.min(96, score + 2);
  }
  score = Math.round(clamp(score, 20, 99));

  const uniqueRefinements = Array.from(new Set(refinementsApplied)).slice(0, 6);
  const uniqueIssues = Array.from(new Set(issues)).slice(0, 6);

  const qualityReport: NonNullable<ClipCandidate['qualityReport']> = {
    score,
    passed: uniqueIssues.length === 0 && score >= 70,
    issues: uniqueIssues,
    refinementsApplied: uniqueRefinements,
    validatedAt: new Date().toISOString(),
  };

  return {
    clip: {
      ...clip,
      startTime: Number(startTime.toFixed(2)),
      endTime: Number(endTime.toFixed(2)),
      captions: cleanedCaptions,
      beatPulse: nextBeatPulse,
      impactShake: nextImpactShake,
      impactFlash: nextImpactFlash,
      endingEffect: nextEndingEffect,
      endingEmoji: nextEndingEmoji,
      colorGrade: nextColorGrade,
      sharpness: nextSharpness,
      captionAnimation: nextCaptionAnim,
      ...(cleanedOst !== undefined ? { onScreenTexts: cleanedOst } : {}),
      qualityReport,
    },
    qualityReport,
  };
}

export function cleanNaturalCopy(raw: string, fallback = ''): string {
  let text = String(raw || '').trim();
  if (!text) return fallback;
  for (const rx of CLICKBAIT_TITLE_PATTERNS) {
    text = text.replace(rx, '').trim();
  }
  text = text.replace(/\s{2,}/g, ' ').replace(/^[—–\-:,\s]+|[—–\-:,\s]+$/g, '').trim();
  return text || fallback;
}

export function normalizeHashtags(raw: unknown, maxCount = 6): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    const cleaned = String(entry || '')
      .trim()
      .replace(/^#+/, '')
      .replace(/[^\p{L}\p{N}_]/gu, '');
    if (!cleaned || cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`#${cleaned}`);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function buildNormalizedSocialContent(params: {
  title?: string;
  description?: string;
  socialCaption?: string;
  hashtags?: unknown;
  hook?: string;
  reason?: string;
  platform?: 'youtube' | 'instagram' | 'tiktok';
  modelUsed?: string;
  fallbackCategory?: string;
}): NonNullable<ClipCandidate['socialContent']> {
  const platform = params.platform || 'youtube';
  const videoTitle = cleanNaturalCopy(params.title || '', 'Key Highlight').slice(0, 120);
  const rawDesc = cleanNaturalCopy(params.description || '', '');
  const rawCaption = cleanNaturalCopy(params.socialCaption || '', '');
  const fallbackDesc = cleanNaturalCopy(
    params.reason || params.hook || videoTitle,
    videoTitle
  );
  const videoDescription = rawDesc || fallbackDesc;
  const socialCaption =
    rawCaption ||
    cleanNaturalCopy(params.hook || '', '') ||
    videoDescription.split(/(?<=[.!?])\s+/)[0] ||
    videoTitle;

  const baseTags = normalizeHashtags(params.hashtags, 6);
  const fallbackCategoryTag =
    baseTags.length === 0 && params.fallbackCategory
      ? normalizeHashtags([params.fallbackCategory], 1)
      : [];

  return {
    videoTitle,
    videoDescription,
    socialCaption,
    hashtags: baseTags.length > 0 ? baseTags : fallbackCategoryTag,
    platform,
    strongestMoment: cleanNaturalCopy(params.hook || '', '') || undefined,
    emotionalContext: cleanNaturalCopy(params.reason || '', '') || undefined,
    generatedAt: new Date().toISOString(),
    modelUsed: params.modelUsed,
  };
}
