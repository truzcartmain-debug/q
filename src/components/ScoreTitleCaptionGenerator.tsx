import React, { useState } from 'react';
import { Check, Copy, Gamepad2, Hash, Sparkles, Type } from 'lucide-react';
import {
  AiRewriteOption,
  AiRewritePlatform,
  AiRewriteTone,
  ClipCandidate,
} from '../types';
import { formatSocialCaptionWithHashtags } from '../lib/captionPhrase';
import {
  formatHookLinesFromText,
  resolveGamingHookBannerConfig,
} from '../lib/gamingHookBanner';

interface ScoreTitleCaptionGeneratorProps {
  clip: ClipCandidate;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  onGenerateTitleAndCaption: (
    clip: ClipCandidate,
    tone: AiRewriteTone,
    options?: {
      platform?: AiRewritePlatform;
      includeHashtags?: boolean;
      customFocus?: string;
    }
  ) => Promise<AiRewriteOption[]>;
  onOpenHookBar?: () => void;
}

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

export const ScoreTitleCaptionGenerator: React.FC<ScoreTitleCaptionGeneratorProps> = ({
  clip,
  onUpdateClip,
  onGenerateTitleAndCaption,
  onOpenHookBar,
}) => {
  const [tone, setTone] = useState<AiRewriteTone>('viral');
  const [platform, setPlatform] = useState<AiRewritePlatform>('all');
  const [includeHashtags, setIncludeHashtags] = useState(true);
  const [customFocus, setCustomFocus] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [optionsByClip, setOptionsByClip] = useState<Record<string, AiRewriteOption[]>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [appliedNote, setAppliedNote] = useState<string | null>(null);

  const generatedOptions = optionsByClip[clip.id] || [];

  const sendTextToHookBar = (
    rawText: string,
    extraPatch?: Partial<ClipCandidate>,
    note?: string
  ) => {
    const cleaned = String(rawText || '').trim();
    if (!cleaned) return;
    const currentBanner = resolveGamingHookBannerConfig(clip.gamingHookBanner);
    onUpdateClip({
      ...(extraPatch || {}),
      gamingHookBanner: {
        ...currentBanner,
        enabled: true,
        text: formatHookLinesFromText(cleaned),
      },
    });
    if (note) setAppliedNote(note);
  };

  const markCopied = async (key: string, text: string) => {
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    }
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setAppliedNote(null);
    try {
      const opts = await onGenerateTitleAndCaption(clip, tone, {
        platform,
        includeHashtags,
        customFocus: customFocus.trim(),
      });
      setOptionsByClip((prev) => ({ ...prev, [clip.id]: opts }));
    } finally {
      setIsGenerating(false);
    }
  };

  const formatOptionCaption = (opt: AiRewriteOption): string =>
    formatSocialCaptionWithHashtags(
      opt.caption || opt.hook || '',
      opt.hashtags,
      includeHashtags
    );

  const activeSocialCaption = clip.socialCaption || '';

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-zinc-950 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-zinc-900" aria-hidden="true" />
            <span>Title &amp; Caption Generator</span>
          </h3>
          <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
            Generate viral video titles, post captions &amp; hashtags for this clip.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIncludeHashtags((v) => !v)}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer shrink-0 transition-colors ${
            includeHashtags
              ? 'bg-zinc-950 text-white border-zinc-950'
              : 'bg-white text-zinc-600 border-zinc-300'
          }`}
        >
          <Hash className="w-2.5 h-2.5" aria-hidden="true" />
          <span>{includeHashtags ? 'Tags ON' : 'Tags OFF'}</span>
        </button>
      </div>

      {/* Current Clip Title + Social Post Caption */}
      <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label htmlFor="score-clip-title-input" className="font-semibold text-zinc-800">
              Clip Title
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                {clip.title.length} chars
              </span>
              {clip.title.trim() && (
                <button
                  type="button"
                  onClick={() =>
                    sendTextToHookBar(clip.title, undefined, 'Clip title put into Hook Bar.')
                  }
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-700 hover:text-zinc-950 cursor-pointer"
                  title="Put clip title into Top Hook Bar"
                >
                  <Gamepad2 className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Hook Bar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => markCopied('active-title', clip.title)}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-600 hover:text-zinc-950 cursor-pointer"
              >
                {copiedKey === 'active-title' ? (
                  <>
                    <Check className="w-2.5 h-2.5 text-emerald-600" aria-hidden="true" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
          <input
            id="score-clip-title-input"
            type="text"
            value={clip.title}
            onChange={(e) => onUpdateClip({ title: e.target.value })}
            placeholder="Enter a scroll-stopping clip title..."
            className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label htmlFor="score-social-caption-input" className="font-semibold text-zinc-800">
              Post Caption &amp; Hashtags
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                {activeSocialCaption.length} chars
              </span>
              {activeSocialCaption.trim() && (
                <button
                  type="button"
                  onClick={() => markCopied('active-caption', activeSocialCaption)}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-600 hover:text-zinc-950 cursor-pointer"
                >
                  {copiedKey === 'active-caption' ? (
                    <>
                      <Check className="w-2.5 h-2.5 text-emerald-600" aria-hidden="true" />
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
            id="score-social-caption-input"
            rows={3}
            value={activeSocialCaption}
            onChange={(e) => onUpdateClip({ socialCaption: e.target.value })}
            placeholder="Generate or write your post caption + hashtags for Shorts, Reels, or TikTok..."
            className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 resize-y"
          />
        </div>
      </div>

      {/* Platform + Tone + Focus Controls */}
      <div className="space-y-2">
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'all', label: 'All Apps' },
              { id: 'shorts', label: 'Shorts' },
              { id: 'reels', label: 'Reels' },
              { id: 'tiktok', label: 'TikTok' },
            ] as Array<{ id: AiRewritePlatform; label: string }>
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlatform(p.id)}
              className={`py-1 px-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border ${
                platform === p.id
                  ? 'bg-zinc-950 text-white border-zinc-950 font-semibold'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:text-zinc-950'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'viral', label: 'Viral' },
              { id: 'curiosity', label: 'Curiosity' },
              { id: 'bold', label: 'Bold' },
              { id: 'educational', label: 'How-To' },
            ] as Array<{ id: AiRewriteTone; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTone(t.id)}
              className={`py-1.5 px-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border ${
                tone === t.id
                  ? 'bg-zinc-950 text-white border-zinc-950 font-semibold'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:text-zinc-950'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          aria-label="Optional angle or keyword focus"
          value={customFocus}
          onChange={(e) => setCustomFocus(e.target.value)}
          placeholder="Optional focus (e.g. twist ending, funny reaction, tutorial)..."
          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:bg-white"
        />

        <button
          type="button"
          disabled={isGenerating}
          onClick={handleGenerate}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] sm:min-h-0 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isGenerating ? 'Generating Titles & Captions...' : 'Generate Title & Caption'}</span>
        </button>

        {appliedNote && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 font-medium">
            <span>{appliedNote}</span>
            {onOpenHookBar && (
              <button
                type="button"
                onClick={onOpenHookBar}
                className="underline font-semibold text-zinc-900 hover:text-zinc-950 shrink-0 cursor-pointer"
              >
                Open Hook Bar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Generated Variations */}
      {generatedOptions.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {generatedOptions.map((opt, idx) => {
            const fullCaption = formatOptionCaption(opt);
            return (
              <div
                key={idx}
                className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-500">
                  <span className="font-semibold text-zinc-700 truncate">{opt.angle}</span>
                  <span>Option {idx + 1}</span>
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Title
                    </span>
                    <button
                      type="button"
                      onClick={() => markCopied(`opt-title-${idx}`, opt.title)}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
                    >
                      {copiedKey === `opt-title-${idx}` ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-600" aria-hidden="true" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                          <span>Copy Title</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs font-semibold text-zinc-950 leading-snug">{opt.title}</p>
                </div>

                {fullCaption && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                        Post Caption
                      </span>
                      <button
                        type="button"
                        onClick={() => markCopied(`opt-cap-${idx}`, fullCaption)}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
                      >
                        {copiedKey === `opt-cap-${idx}` ? (
                          <>
                            <Check className="w-2.5 h-2.5 text-emerald-600" aria-hidden="true" />
                            <span className="text-emerald-700">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>Copy Caption</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-700 leading-relaxed whitespace-pre-line bg-white border border-zinc-200 rounded px-2 py-1.5">
                      {fullCaption}
                    </p>
                  </div>
                )}

                <div className="space-y-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateClip({
                        title: opt.title,
                        hook: opt.hook || clip.hook,
                        socialCaption: fullCaption,
                      });
                      setAppliedNote(`Applied Option ${idx + 1} title & caption.`);
                    }}
                    className="w-full py-1.5 px-2 rounded bg-zinc-950 hover:bg-zinc-800 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Apply Title &amp; Caption
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateClip({
                          title: opt.title,
                          hook: opt.hook || clip.hook,
                          socialCaption: fullCaption,
                          onScreenTextEnabled: true,
                          onScreenTexts: [
                            {
                              id: `ost_rw_${Date.now().toString(36)}`,
                              text: opt.onScreenBanner,
                              start: clip.startTime,
                              end: Number(Math.min(clip.endTime, clip.startTime + 4.5).toFixed(2)),
                            },
                          ],
                        });
                        setAppliedNote(`Applied Option ${idx + 1} to On-Screen Text.`);
                      }}
                      className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-white border border-zinc-200 hover:bg-zinc-100 text-[11px] font-semibold text-zinc-900 cursor-pointer"
                    >
                      <Type className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>+ On-Screen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sendTextToHookBar(
                          opt.onScreenBanner || opt.hook || opt.title,
                          {
                            title: opt.title,
                            hook: opt.hook || clip.hook,
                            socialCaption: fullCaption,
                          },
                          `Applied Option ${idx + 1} into Hook Bar.`
                        )
                      }
                      className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-white border border-zinc-200 hover:bg-zinc-100 text-[11px] font-semibold text-zinc-900 cursor-pointer"
                    >
                      <Gamepad2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>+ Hook Bar</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
