import type { ClipCandidate, HookAnalysis, HookType } from '../types.ts';

export const HOOK_PRIORITY_THRESHOLD = 80;

export const CANONICAL_HOOK_TYPES: HookType[] = [
  'Shocking Statement',
  'Curiosity',
  'Strong Emotion',
  'Question',
  'Unexpected Moment',
  'Bold Claim',
  'Visual Contrast',
];

export function normalizeHookType(raw: unknown): HookType {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (!s) return 'Curiosity';
  if (s.includes('shock') || s.includes('unbeliev') || s.includes('crazy') || s.includes('wild')) {
    return 'Shocking Statement';
  }
  if (s.includes('question') || s.includes('ask') || s.includes('why') || s.includes('how') || s.includes('what if')) {
    return 'Question';
  }
  if (
    s.includes('emot') ||
    s.includes('rage') ||
    s.includes('scream') ||
    s.includes('laugh') ||
    s.includes('cry') ||
    s.includes('hype') ||
    s.includes('fear') ||
    s.includes('panic')
  ) {
    return 'Strong Emotion';
  }
  if (s.includes('unexpect') || s.includes('twist') || s.includes('surprise') || s.includes('sudden') || s.includes('jump')) {
    return 'Unexpected Moment';
  }
  if (s.includes('visual') || s.includes('contrast') || s.includes('action') || s.includes('motion')) {
    return 'Visual Contrast';
  }
  if (s.includes('bold') || s.includes('claim') || s.includes('contrarian') || s.includes('hot take')) {
    return 'Bold Claim';
  }
  if (s.includes('curios') || s.includes('secret') || s.includes('mystery') || s.includes('teaser')) {
    return 'Curiosity';
  }
  const exact = CANONICAL_HOOK_TYPES.find((t) => t.toLowerCase() === s);
  return exact || 'Curiosity';
}

export function clampHookWindow(
  clipStart: number,
  clipEnd: number,
  rawHookStart?: number,
  rawHookEnd?: number
): { hookTimestampStart: number; hookTimestampEnd: number } {
  const safeStart = Math.max(0, Number.isFinite(clipStart) ? clipStart : 0);
  const safeEnd = Math.max(safeStart + 0.5, Number.isFinite(clipEnd) ? clipEnd : safeStart + 2);
  const clipDur = safeEnd - safeStart;

  const maxStartOffset = Math.min(1.3, Math.max(0, clipDur - 0.6));
  const rawStartNum =
    typeof rawHookStart === 'number' && Number.isFinite(rawHookStart)
      ? rawHookStart
      : safeStart;
  // Support both clip-relative small offsets (only when rawHookStart < safeStart and safeStart > 2) and absolute timeline seconds
  const absStartCandidate =
    rawStartNum >= safeStart - 0.05
      ? rawStartNum
      : safeStart + Math.max(0, rawStartNum);

  const clampedStart = Math.max(
    safeStart,
    Math.min(safeStart + maxStartOffset, absStartCandidate)
  );

  const defaultEnd = Math.min(safeEnd, clampedStart + Math.min(2.0, clipDur));
  const rawEndNum =
    typeof rawHookEnd === 'number' && Number.isFinite(rawHookEnd)
      ? rawHookEnd
      : defaultEnd;
  const absEndCandidate =
    rawEndNum >= safeStart - 0.05 ? rawEndNum : safeStart + Math.max(0.6, rawEndNum);

  const minEnd = Math.min(safeEnd, clampedStart + Math.min(0.6, clipDur));
  const maxEnd = Math.min(safeEnd, clampedStart + 2.2);
  const clampedEnd = Math.max(minEnd, Math.min(maxEnd, absEndCandidate));

  return {
    hookTimestampStart: Number(clampedStart.toFixed(2)),
    hookTimestampEnd: Number(Math.max(minEnd, clampedEnd).toFixed(2)),
  };
}

export interface HookRankableClip {
  id: string;
  startTime: number;
  endTime: number;
  viralityScore: number;
  scoreBreakdown?: { hook?: number; flow?: number; value?: number; trend?: number };
  hookScore?: number;
  hookType?: HookType;
  hookTimestampStart?: number;
  hookTimestampEnd?: number;
  hookAnalysis?: HookAnalysis;
}

export function getEffectiveHookScore(
  clip: Pick<HookRankableClip, 'hookScore' | 'scoreBreakdown' | 'viralityScore' | 'hookAnalysis'>
): number {
  if (typeof clip.hookScore === 'number' && Number.isFinite(clip.hookScore)) {
    return Math.round(Math.max(0, Math.min(100, clip.hookScore)));
  }
  if (
    typeof clip.hookAnalysis?.hookScore === 'number' &&
    Number.isFinite(clip.hookAnalysis.hookScore)
  ) {
    return Math.round(Math.max(0, Math.min(100, clip.hookAnalysis.hookScore)));
  }
  if (typeof clip.scoreBreakdown?.hook === 'number' && Number.isFinite(clip.scoreBreakdown.hook)) {
    return Math.round(Math.max(0, Math.min(100, clip.scoreBreakdown.hook)));
  }
  return Math.round(Math.max(0, Math.min(100, clip.viralityScore || 0)));
}

export function isPriorityHook(
  clip: Pick<HookRankableClip, 'hookScore' | 'scoreBreakdown' | 'viralityScore' | 'hookAnalysis'>
): boolean {
  return getEffectiveHookScore(clip) > HOOK_PRIORITY_THRESHOLD;
}

export function getEffectiveHookWindow(
  clip: Pick<
    HookRankableClip,
    'startTime' | 'endTime' | 'hookTimestampStart' | 'hookTimestampEnd' | 'hookAnalysis'
  >
): { hookTimestampStart: number; hookTimestampEnd: number } {
  const start =
    clip.hookTimestampStart ?? clip.hookAnalysis?.hookTimestampStart ?? clip.startTime;
  const end =
    clip.hookTimestampEnd ??
    clip.hookAnalysis?.hookTimestampEnd ??
    Math.min(clip.endTime, clip.startTime + 2.0);
  return clampHookWindow(clip.startTime, clip.endTime, start, end);
}

export function rankClipsByHookPriority<T extends HookRankableClip>(clips: T[]): T[] {
  return [...clips].sort((a, b) => {
    const scoreA = getEffectiveHookScore(a);
    const scoreB = getEffectiveHookScore(b);
    const prioA = scoreA > HOOK_PRIORITY_THRESHOLD ? 1 : 0;
    const prioB = scoreB > HOOK_PRIORITY_THRESHOLD ? 1 : 0;
    if (prioA !== prioB) return prioB - prioA;
    if (scoreA !== scoreB) return scoreB - scoreA;
    const virA = Number.isFinite(a.viralityScore) ? a.viralityScore : 0;
    const virB = Number.isFinite(b.viralityScore) ? b.viralityScore : 0;
    if (virA !== virB) return virB - virA;
    return a.startTime - b.startTime;
  });
}

export function buildHookAnalysisSummary(input: {
  clipStart: number;
  clipEnd: number;
  hookScore: number;
  hookType: unknown;
  hookTimestampStart?: number;
  hookTimestampEnd?: number;
  openingTranscript?: string;
  audioSignal?: string;
  visualSignal?: string;
  reason?: string;
  analysisMode?: 'multimodal-ai' | 'local-acoustic';
  analyzedAt?: string;
}): HookAnalysis {
  const safeScore = Math.round(Math.max(0, Math.min(100, Number(input.hookScore) || 0)));
  const hookType = normalizeHookType(input.hookType);
  const { hookTimestampStart, hookTimestampEnd } = clampHookWindow(
    input.clipStart,
    input.clipEnd,
    input.hookTimestampStart,
    input.hookTimestampEnd
  );
  return {
    hookScore: safeScore,
    hookType,
    hookTimestampStart,
    hookTimestampEnd,
    isPriority: safeScore > HOOK_PRIORITY_THRESHOLD,
    openingTranscript: input.openingTranscript?.trim() || undefined,
    audioSignal: input.audioSignal?.trim() || undefined,
    visualSignal: input.visualSignal?.trim() || undefined,
    reason:
      input.reason?.trim() ||
      `Opens with a ${hookType.toLowerCase()} in the first ${(
        hookTimestampEnd - input.clipStart
      ).toFixed(1)}s.`,
    analysisMode: input.analysisMode || 'multimodal-ai',
    analyzedAt: input.analyzedAt || new Date().toISOString(),
  };
}

export function getClipQualityBadge(
  clip: Pick<HookRankableClip, 'hookScore' | 'scoreBreakdown' | 'viralityScore' | 'hookAnalysis'>,
  isTopRanked = false
): 'Best' | 'Good' {
  if (isTopRanked) return 'Best';
  const hookScore = getEffectiveHookScore(clip);
  if (hookScore > HOOK_PRIORITY_THRESHOLD || (clip.viralityScore || 0) >= 88) {
    return 'Best';
  }
  return 'Good';
}

export function getHookScoreTone(hookScore: number): {
  isPriority: boolean;
  label: string;
  textClass: string;
  barClass: string;
} {
  if (hookScore > HOOK_PRIORITY_THRESHOLD) {
    return {
      isPriority: true,
      label: 'Priority Hook',
      textClass: 'text-emerald-300',
      barClass: 'bg-emerald-400',
    };
  }
  if (hookScore >= 65) {
    return {
      isPriority: false,
      label: 'Strong Hook',
      textClass: 'text-violet-300',
      barClass: 'bg-violet-500',
    };
  }
  return {
    isPriority: false,
    label: 'Standard Hook',
    textClass: 'text-amber-300',
    barClass: 'bg-amber-400',
  };
}
