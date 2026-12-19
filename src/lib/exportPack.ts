import type { ClipCandidate, ExportRecord, TranscriptLine, VideoProject } from '../types';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface ExportPackOptions {
  includeMp4: boolean;
  includeSrt: boolean;
  includeVtt: boolean;
  includeCopy: boolean;
  includeManifest: boolean;
}

export interface ExportPackClipPayload {
  exportId: string;
  folderName: string;
  srt?: string;
  vtt?: string;
  postCopy?: string;
  metadata: {
    clipTitle: string;
    projectTitle: string;
    quality: string;
    aspectRatio: string;
    durationSec: number;
    sizeBytes: number;
    language?: string;
    viralityScore?: number;
    hook?: string;
    hasSubtitles: boolean;
    sourceClipFound: boolean;
  };
}

export const DEFAULT_EXPORT_PACK_OPTIONS: ExportPackOptions = {
  includeMp4: true,
  includeSrt: true,
  includeVtt: false,
  includeCopy: true,
  includeManifest: true,
};

const LANGUAGE_LABELS: Record<string, string> = {
  auto: 'Auto',
  en: 'English',
  hinglish: 'Hinglish',
  hi: 'Hindi',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
};

/**
 * Produces a filesystem- and ZIP-safe slug with no traversal characters.
 */
export function sanitizeArchiveSlug(input: string, fallback = 'clip', maxLen = 56): string {
  const cleaned = String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[/\\:*?"<>|\x00-\x1f]+/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');

  const lower = cleaned.toLowerCase();
  if (!lower) return fallback;
  const sliced = lower.slice(0, maxLen).replace(/[-.]+$/g, '');
  if (!sliced || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(sliced)) {
    return fallback;
  }
  return sliced;
}

export function buildExportFolderName(rec: ExportRecord, index: number): string {
  const prefix = String(index + 1).padStart(2, '0');
  const titleSlug = sanitizeArchiveSlug(rec.clipTitle || rec.filename.replace(/\.mp4$/i, ''), 'clip', 44);
  const qualitySlug = sanitizeArchiveSlug(rec.quality || 'mp4', 'mp4', 12);
  return `${prefix}-${titleSlug}-${qualitySlug}`;
}

export function formatSubtitleTimestamp(seconds: number, separator: ',' | '.'): string {
  const safeSec = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const totalMs = Math.round(safeSec * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(secs).padStart(2, '0')}${separator}` +
    `${String(ms).padStart(3, '0')}`
  );
}

function normalizeCueText(raw: string): string {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Extracts zero-based subtitle cues relative to the exported clip start.
 * Prefers the clip's edited CaptionBeat entries and falls back to overlapping project transcript lines.
 */
export function buildClipSubtitleCues(
  clip: ClipCandidate | null | undefined,
  transcript?: TranscriptLine[] | null,
  overrideDurationSec?: number
): SubtitleCue[] {
  if (!clip) return [];

  const clipStart = Number.isFinite(clip.startTime) ? clip.startTime : 0;
  const rawClipDuration = Number.isFinite(overrideDurationSec) && (overrideDurationSec as number) > 0
    ? (overrideDurationSec as number)
    : Math.max(0.5, (clip.endTime || 0) - clipStart);
  const offset = Number.isFinite(clip.captionOffset) ? (clip.captionOffset as number) : 0;

  const captionBeats = Array.isArray(clip.captions) ? clip.captions : [];
  const sourceItems =
    captionBeats.length > 0
      ? captionBeats.map((b) => ({
          start: b.start + offset,
          end: b.end + offset,
          text: b.line1 && b.line2 ? `${b.line1}\n${b.line2}` : b.text,
        }))
      : (Array.isArray(transcript) ? transcript : [])
          .filter((line) => line.end > clipStart && line.start < clipStart + rawClipDuration)
          .map((line) => ({
            start: line.start,
            end: line.end,
            text: line.text,
          }));

  const cues: SubtitleCue[] = [];
  for (const item of sourceItems) {
    const text = normalizeCueText(item.text);
    if (!text) continue;
    const relStart = Math.max(0, Number(item.start) - clipStart);
    const relEnd = Math.min(rawClipDuration, Number(item.end) - clipStart);
    if (!Number.isFinite(relStart) || !Number.isFinite(relEnd) || relEnd <= relStart + 0.05) {
      continue;
    }
    cues.push({
      start: Number(relStart.toFixed(3)),
      end: Number(relEnd.toFixed(3)),
      text,
    });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);

  // Avoid micro-overlaps between consecutive cues so players render cleanly.
  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i].end > cues[i + 1].start) {
      const clampedEnd = Math.max(cues[i].start + 0.1, cues[i + 1].start - 0.02);
      cues[i].end = Number(clampedEnd.toFixed(3));
    }
  }
  return cues;
}

export function formatSrt(cues: SubtitleCue[]): string {
  if (!cues.length) return '';
  return (
    cues
      .map((cue, idx) => {
        const start = formatSubtitleTimestamp(cue.start, ',');
        const end = formatSubtitleTimestamp(Math.max(cue.start + 0.1, cue.end), ',');
        return `${idx + 1}\n${start} --> ${end}\n${cue.text}`;
      })
      .join('\n\n') + '\n'
  );
}

export function formatVtt(cues: SubtitleCue[]): string {
  if (!cues.length) return '';
  const body = cues
    .map((cue) => {
      const start = formatSubtitleTimestamp(cue.start, '.');
      const end = formatSubtitleTimestamp(Math.max(cue.start + 0.1, cue.end), '.');
      return `${start} --> ${end}\n${cue.text}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

export function formatPostCopyText(
  rec: ExportRecord,
  clip: ClipCandidate | null | undefined
): string {
  const lines: string[] = [];
  const title = (clip?.title || rec.clipTitle || rec.filename).trim();
  const langKey = clip?.subtitleLanguage || 'auto';
  const langLabel = LANGUAGE_LABELS[langKey] || langKey;

  lines.push(`TITLE: ${title}`);
  if (rec.projectTitle) {
    lines.push(`PROJECT: ${rec.projectTitle}`);
  }
  lines.push(`SPECS: ${rec.quality} | ${rec.aspectRatio} | ${Math.round(rec.duration || 0)}s`);
  if (clip) {
    lines.push(`LANGUAGE: ${langLabel}`);
    if (Number.isFinite(clip.viralityScore)) {
      lines.push(`SCORE: ${Math.round(clip.viralityScore)}/100`);
    }
  }

  if (clip?.hook?.trim()) {
    lines.push('', 'HOOK:', clip.hook.trim());
  }

  const bannerText = clip?.gamingHookBanner?.text?.trim();
  if (bannerText) {
    lines.push('', 'HOOK BANNER:', bannerText);
  }

  if (clip?.socialCaption?.trim()) {
    lines.push('', 'POST DESCRIPTION & HASHTAGS:', clip.socialCaption.trim());
  } else if (clip?.reason?.trim()) {
    lines.push('', 'CLIP NOTES:', clip.reason.trim());
  }

  const onScreenItems = (clip?.onScreenTexts || [])
    .map((item) => item.text?.trim())
    .filter((t): t is string => Boolean(t));
  if (onScreenItems.length > 0) {
    lines.push('', 'ON-SCREEN TEXT:');
    for (const text of onScreenItems) {
      lines.push(`- ${text}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Compact clipboard-ready post copy (title + description/hashtags, or hook fallback).
 */
export function formatClipboardPostCopy(
  rec: ExportRecord,
  clip: ClipCandidate | null | undefined
): string {
  const title = (clip?.title || rec.clipTitle || rec.filename).trim();
  const desc = clip?.socialCaption?.trim() || clip?.hook?.trim() || '';
  if (!desc) return title;
  if (desc.toLowerCase().startsWith(title.toLowerCase())) return desc;
  return `${title}\n\n${desc}`;
}

export function findClipSourceForExport(
  rec: ExportRecord,
  projects: VideoProject[]
): { project: VideoProject | null; clip: ClipCandidate | null } {
  const project = projects.find((p) => p.id === rec.projectId) || null;
  if (project) {
    const clip = project.clips.find((c) => c.id === rec.clipId) || null;
    if (clip) return { project, clip };
  }
  for (const candidateProject of projects) {
    const clip = candidateProject.clips.find((c) => c.id === rec.clipId);
    if (clip) return { project: candidateProject, clip };
  }
  return { project, clip: null };
}

export function buildExportPackItemPayload(
  rec: ExportRecord,
  projects: VideoProject[],
  index: number,
  options: ExportPackOptions
): ExportPackClipPayload {
  const { project, clip } = findClipSourceForExport(rec, projects);
  const cues = buildClipSubtitleCues(clip, project?.transcript, rec.duration);
  const srt = options.includeSrt && cues.length > 0 ? formatSrt(cues) : undefined;
  const vtt = options.includeVtt && cues.length > 0 ? formatVtt(cues) : undefined;
  const postCopy = options.includeCopy ? formatPostCopyText(rec, clip) : undefined;

  return {
    exportId: rec.id,
    folderName: buildExportFolderName(rec, index),
    srt,
    vtt,
    postCopy,
    metadata: {
      clipTitle: rec.clipTitle || rec.filename,
      projectTitle: rec.projectTitle || project?.originalName || '',
      quality: rec.quality,
      aspectRatio: rec.aspectRatio,
      durationSec: Number((rec.duration || 0).toFixed(2)),
      sizeBytes: rec.sizeBytes || 0,
      language: clip?.subtitleLanguage,
      viralityScore: clip ? Math.round(clip.viralityScore || 0) : undefined,
      hook: clip?.hook?.trim() || undefined,
      hasSubtitles: cues.length > 0,
      sourceClipFound: Boolean(clip),
    },
  };
}

export function buildPackReadmeText(items: ExportPackClipPayload[]): string {
  const lines = [
    'EXPORT PACK CONTENTS',
    '====================',
    `Total clips: ${items.length}`,
    '',
    'Each numbered folder contains the selected assets for one rendered clip:',
    '- video.mp4       Rendered vertical/horizontal video file',
    '- subtitles.srt   Zero-based SRT captions (when included and available)',
    '- subtitles.vtt   Zero-based WebVTT captions (when included and available)',
    '- post-copy.txt   Title, hook, description/hashtags, and on-screen text lines',
    '',
    'CLIPS INCLUDED:',
  ];
  for (const item of items) {
    lines.push(
      `- ${item.folderName} (${item.metadata.quality}, ${item.metadata.aspectRatio}, ${Math.round(item.metadata.durationSec)}s)`
    );
  }
  return `${lines.join('\n')}\n`;
}

export function buildPackZipFilename(selectedCount: number): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `export-pack-${selectedCount}-clips-${dateStamp}.zip`;
}
