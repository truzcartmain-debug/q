import React, { useEffect, useState } from 'react';
import { Check, Copy, FileText, Loader2, Sparkles } from 'lucide-react';
import type {
  AiRewriteOption,
  AiRewritePlatform,
  AiRewriteTone,
  ClipCandidate,
  SubtitleLanguage,
} from '../types';
import { buildNormalizedSocialContent } from '../lib/aiEditingQuality';
import { formatSocialCaptionWithHashtags } from '../lib/captionPhrase';

async function copyTextSafely(value: string): Promise<boolean> {
  if (!value) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall back to execCommand below when iframe blocks clipboard API
  }
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export interface InlineTitleDescriptionBoxProps {
  clip: ClipCandidate;
  projectId?: string;
  language: SubtitleLanguage;
  tone?: AiRewriteTone;
  customFocus?: string;
  idPrefix: string;
  isExternalGenerating?: boolean;
  externalOptions?: AiRewriteOption[];
  externalError?: string | null;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  onGenerateTitleAndDescription: (
    clip: ClipCandidate,
    tone: AiRewriteTone,
    options?: {
      platform?: AiRewritePlatform;
      language?: SubtitleLanguage;
      includeHashtags?: boolean;
      customFocus?: string;
      projectId?: string;
    }
  ) => Promise<AiRewriteOption[]>;
  buttonLabel?: string;
  compact?: boolean;
}

export const InlineTitleDescriptionBox: React.FC<InlineTitleDescriptionBoxProps> = ({
  clip,
  projectId,
  language,
  tone = 'relatable',
  customFocus = '',
  idPrefix,
  isExternalGenerating = false,
  externalOptions,
  externalError,
  onUpdateClip,
  onGenerateTitleAndDescription,
  buttonLabel = 'Generate Title, Description & Caption',
  compact = false,
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [optionsByClip, setOptionsByClip] = useState<Record<string, AiRewriteOption[]>>({});
  const [selectedIdxByClip, setSelectedIdxByClip] = useState<Record<string, number>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setStatusNote(null);
  }, [clip.id]);

  useEffect(() => {
    if (externalOptions && externalOptions.length > 0) {
      setOptionsByClip((prev) => ({ ...prev, [clip.id]: externalOptions }));
      setSelectedIdxByClip((prev) => ({ ...prev, [clip.id]: 0 }));
      setStatusNote('Generated title, description & caption.');
    }
  }, [clip.id, externalOptions]);

  const busy = isGenerating || isExternalGenerating;
  const options = optionsByClip[clip.id] || [];
  const selectedIdx = selectedIdxByClip[clip.id] ?? 0;
  const activeDescription = clip.socialContent?.videoDescription ?? '';
  const activeCaption = clip.socialCaption || clip.socialContent?.socialCaption || '';
  const visibleError = errorMsg || externalError || null;

  const markCopied = async (key: string, text: string) => {
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    }
  };

  const applyOption = (opt: AiRewriteOption, idx: number) => {
    const socialContent = buildNormalizedSocialContent({
      title: opt.title || clip.title,
      description: opt.description,
      socialCaption: opt.socialCaption || opt.caption,
      hashtags: opt.hashtags,
      hook: opt.hook || clip.hook,
      reason: clip.reason,
      platform: clip.socialContent?.platform || 'youtube',
    });
    const formattedCaption = formatSocialCaptionWithHashtags(
      socialContent.socialCaption,
      socialContent.hashtags,
      true
    );
    setSelectedIdxByClip((prev) => ({ ...prev, [clip.id]: idx }));
    onUpdateClip(clip.id, {
      title: socialContent.videoTitle,
      hook: opt.hook || clip.hook,
      socialCaption: formattedCaption,
      socialContent: {
        ...socialContent,
        socialCaption: formattedCaption,
      },
    });
    setStatusNote(`Applied Option ${idx + 1}.`);
  };

  const handleGenerate = async () => {
    if (busy) return;
    setIsGenerating(true);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const generated = await onGenerateTitleAndDescription(clip, tone, {
        platform: 'all',
        language,
        includeHashtags: true,
        customFocus: customFocus.trim(),
        projectId,
      });
      if (!generated || generated.length === 0) {
        setErrorMsg('Could not generate title, description & caption right now. Try again.');
        return;
      }
      setOptionsByClip((prev) => ({ ...prev, [clip.id]: generated }));
      applyOption(generated[0], 0);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to generate title, description & caption.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUpdateDescription = (val: string) => {
    const baseContent =
      clip.socialContent ||
      buildNormalizedSocialContent({
        title: clip.title,
        description: val,
        socialCaption: activeCaption,
        hook: clip.hook,
        reason: clip.reason,
      });
    onUpdateClip(clip.id, {
      socialContent: {
        ...baseContent,
        videoTitle: clip.title || baseContent.videoTitle,
        videoDescription: val,
      },
    });
  };

  const handleUpdateCaption = (val: string) => {
    const patch: Partial<ClipCandidate> = { socialCaption: val };
    if (clip.socialContent) {
      patch.socialContent = {
        ...clip.socialContent,
        socialCaption: val,
      };
    }
    onUpdateClip(clip.id, patch);
  };

  const handleCopyAll = () => {
    const sections = [
      clip.title.trim(),
      activeDescription.trim(),
      activeCaption.trim(),
    ].filter(Boolean);
    void markCopied('all', sections.join('\n\n'));
  };

  return (
    <div className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <FileText className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-semibold text-[#172033] truncate">
            Title, Description &amp; Caption
          </span>
        </div>
        {(clip.title.trim() || activeDescription.trim() || activeCaption.trim()) && (
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#334155] hover:text-[#172033] cursor-pointer shrink-0"
            title="Copy title, description, and caption together"
          >
            {copiedKey === 'all' ? (
              <>
                <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                <span>Copy All</span>
              </>
            )}
          </button>
        )}
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => void handleGenerate()}
        className="w-full py-1.5 px-2.5 rounded-lg border border-sky-500/45 bg-sky-500/12 hover:bg-sky-500/22 text-[11px] font-semibold text-[#1599D6] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
      >
        {busy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1599D6]" aria-hidden="true" />
        ) : (
          <Sparkles className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
        )}
        <span>{busy ? 'Generating Title, Description & Caption...' : buttonLabel}</span>
      </button>

      {visibleError && (
        <p className="text-[10px] text-amber-700 leading-snug">{visibleError}</p>
      )}

      {options.length > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          {options.map((opt, idx) => (
            <button
              key={`${idx}-${opt.title.slice(0, 12)}`}
              type="button"
              onClick={() => applyOption(opt, idx)}
              className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                selectedIdx === idx
                  ? 'bg-sky-600 border-sky-400 text-white font-semibold'
                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:border-sky-400/50'
              }`}
              title={opt.angle || `Option ${idx + 1}`}
            >
              Option {idx + 1}
            </button>
          ))}
        </div>
      )}

      {statusNote && !visibleError && (
        <p className="text-[10px] text-emerald-700 font-medium">{statusNote}</p>
      )}

      {/* Title */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <label
            htmlFor={`${idPrefix}-video-title`}
            className="font-semibold text-[#334155]"
          >
            Title
          </label>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[#718096] tabular-nums">
              {clip.title.length} chars
            </span>
            {clip.title.trim() && (
              <button
                type="button"
                onClick={() => void markCopied('title', clip.title)}
                className="inline-flex items-center gap-0.5 font-semibold text-[#718096] hover:text-[#172033] cursor-pointer"
              >
                {copiedKey === 'title' ? (
                  <>
                    <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        <input
          id={`${idPrefix}-video-title`}
          type="text"
          value={clip.title}
          onChange={(e) => {
            const val = e.target.value;
            const patch: Partial<ClipCandidate> = { title: val };
            if (clip.socialContent) {
              patch.socialContent = { ...clip.socialContent, videoTitle: val };
            }
            onUpdateClip(clip.id, patch);
          }}
          placeholder="Video title..."
          className="w-full rounded-md border border-[#E3EAF1] bg-[#FFFFFF] px-2 py-1.5 text-xs font-medium text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-sky-400"
        />
      </div>

      {/* Description */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <label
            htmlFor={`${idPrefix}-video-desc`}
            className="font-semibold text-[#334155]"
          >
            Description
          </label>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[#718096] tabular-nums">
              {activeDescription.length} chars
            </span>
            {activeDescription.trim() && (
              <button
                type="button"
                onClick={() => void markCopied('desc', activeDescription)}
                className="inline-flex items-center gap-0.5 font-semibold text-[#718096] hover:text-[#172033] cursor-pointer"
              >
                {copiedKey === 'desc' ? (
                  <>
                    <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        <textarea
          id={`${idPrefix}-video-desc`}
          rows={compact ? 2 : 3}
          value={activeDescription}
          onChange={(e) => handleUpdateDescription(e.target.value)}
          placeholder="Generated video description..."
          className="w-full rounded-md border border-[#E3EAF1] bg-[#FFFFFF] px-2 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-sky-400 resize-y"
        />
      </div>

      {/* Caption & Hashtags */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <label
            htmlFor={`${idPrefix}-video-caption`}
            className="font-semibold text-[#334155]"
          >
            Caption &amp; Hashtags
          </label>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[#718096] tabular-nums">
              {activeCaption.length} chars
            </span>
            {activeCaption.trim() && (
              <button
                type="button"
                onClick={() => void markCopied('caption', activeCaption)}
                className="inline-flex items-center gap-0.5 font-semibold text-[#718096] hover:text-[#172033] cursor-pointer"
              >
                {copiedKey === 'caption' ? (
                  <>
                    <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        <textarea
          id={`${idPrefix}-video-caption`}
          rows={compact ? 2 : 3}
          value={activeCaption}
          onChange={(e) => handleUpdateCaption(e.target.value)}
          placeholder="Ready-to-post caption & hashtags..."
          className="w-full rounded-md border border-[#E3EAF1] bg-[#FFFFFF] px-2 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-sky-400 resize-y"
        />
      </div>
    </div>
  );
};
