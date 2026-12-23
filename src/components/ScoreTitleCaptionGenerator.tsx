import React, { useEffect, useState } from 'react';
import { Check, Copy, Gamepad2, Globe, Hash, Sparkles, Type } from 'lucide-react';
import {
  AiRewriteOption,
  AiRewritePlatform,
  AiRewriteTone,
  ClipCandidate,
  SubtitleLanguage,
} from '../types';
import { formatSocialCaptionWithHashtags, pickFullOnScreenText } from '../lib/captionPhrase';
import {
  formatHookLinesFromText,
  resolveGamingHookBannerConfig,
} from '../lib/gamingHookBanner';

const CONTENT_LANGUAGE_OPTIONS: Array<{ id: SubtitleLanguage; label: string }> = [
  { id: 'auto', label: 'Auto (Match Video)' },
  { id: 'en', label: 'English' },
  { id: 'hinglish', label: 'Hinglish (Roman Hindi)' },
  { id: 'hi', label: 'Hindi (हिन्दी)' },
  { id: 'es', label: 'Spanish (Español)' },
  { id: 'fr', label: 'French (Français)' },
  { id: 'de', label: 'German (Deutsch)' },
];

interface ScoreTitleCaptionGeneratorProps {
  clip: ClipCandidate;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  onGenerateTitleAndCaption: (
    clip: ClipCandidate,
    tone: AiRewriteTone,
    options?: {
      platform?: AiRewritePlatform;
      language?: SubtitleLanguage;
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
  const [outputLanguage, setOutputLanguage] = useState<SubtitleLanguage>(
    clip.subtitleLanguage || 'auto'
  );
  useEffect(() => {
    setOutputLanguage(clip.subtitleLanguage || 'auto');
  }, [clip.id, clip.subtitleLanguage]);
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
        language: outputLanguage,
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
    <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-50 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
            <span>Title &amp; Caption Generator</span>
          </h3>
          <p className="text-[11px] text-[#718096] mt-0.5 leading-snug">
            Generate viral video titles, post captions &amp; hashtags for this clip.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIncludeHashtags((v) => !v)}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer shrink-0 transition-all ${
            includeHashtags
              ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
              : 'bg-[#F0F5FA] text-[#718096] border-[#E3EAF1] hover:text-[#172033]'
          }`}
        >
          <Hash className="w-2.5 h-2.5" aria-hidden="true" />
          <span>{includeHashtags ? 'Tags ON' : 'Tags OFF'}</span>
        </button>
      </div>

      {/* Current Clip Title + Social Post Caption */}
      <div className="space-y-2 rounded-lg border border-[#E3EAF1] bg-[#F0F5FA]/75 p-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label htmlFor="score-clip-title-input" className="font-semibold text-[#172033]">
              Clip Title
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-[#718096] tabular-nums">
                {clip.title.length} chars
              </span>
              {clip.title.trim() && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateClip({
                        onScreenTextEnabled: true,
                        onScreenTexts: [
                          {
                            id: `ost_title_${Date.now().toString(36)}`,
                            text: clip.title.trim(),
                            start: clip.startTime,
                            end: Number(clip.endTime.toFixed(2)),
                          },
                        ],
                      });
                      setAppliedNote('Clip title pushed to On-Screen Text.');
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                    title="Push clip title to On-Screen Text overlay"
                  >
                    <Type className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>On-Screen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendTextToHookBar(clip.title, undefined, 'Clip title put into Hook Bar.')
                    }
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#1599D6] hover:text-[#1184BA] cursor-pointer"
                    title="Put clip title into Top Hook Bar"
                  >
                    <Gamepad2 className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Hook Bar</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => markCopied('active-title', clip.title)}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#718096] hover:text-[#172033] cursor-pointer"
              >
                {copiedKey === 'active-title' ? (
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
            </div>
          </div>
          <input
            id="score-clip-title-input"
            type="text"
            value={clip.title}
            onChange={(e) => onUpdateClip({ title: e.target.value })}
            placeholder="Enter a scroll-stopping clip title..."
            className="w-full rounded-md border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs font-medium text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label htmlFor="score-social-caption-input" className="font-semibold text-[#172033]">
              Post Caption &amp; Hashtags
            </label>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-[#718096] tabular-nums">
                {activeSocialCaption.length} chars
              </span>
              {activeSocialCaption.trim() && (
                <button
                  type="button"
                  onClick={() => markCopied('active-caption', activeSocialCaption)}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#718096] hover:text-[#172033] cursor-pointer"
                >
                  {copiedKey === 'active-caption' ? (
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
            id="score-social-caption-input"
            rows={3}
            value={activeSocialCaption}
            onChange={(e) => onUpdateClip({ socialCaption: e.target.value })}
            placeholder="Generate or write your post caption + hashtags for Shorts, Reels, or TikTok..."
            className="w-full rounded-md border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6] resize-y"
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
              className={`py-1 px-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border transition-all ${
                platform === p.id
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold shadow-xs shadow-slate-200/60'
                  : 'bg-[#F0F5FA] text-[#718096] border-[#E3EAF1] hover:text-[#172033] hover:border-[#1599D6]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
          {(
            [
              { id: 'viral', label: 'Viral' },
              { id: 'curiosity', label: 'Curiosity' },
              { id: 'bold', label: 'Bold' },
              { id: 'educational', label: 'How-To' },
              { id: 'relatable', label: 'Relatable' },
            ] as Array<{ id: AiRewriteTone; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTone(t.id)}
              className={`py-1.5 px-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border transition-all ${
                tone === t.id
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold shadow-xs shadow-slate-200/60'
                  : 'bg-[#F0F5FA] text-[#718096] border-[#E3EAF1] hover:text-[#172033] hover:border-[#1599D6]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-[#E3EAF1] bg-[#F0F5FA] px-2.5 py-1.5">
          <Globe className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
          <label
            htmlFor="score-title-language-select"
            className="text-[11px] font-medium text-[#334155] shrink-0"
          >
            Language
          </label>
          <select
            id="score-title-language-select"
            value={outputLanguage}
            onChange={(e) => setOutputLanguage(e.target.value as SubtitleLanguage)}
            className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[#172033] focus:outline-none cursor-pointer"
          >
            {CONTENT_LANGUAGE_OPTIONS.map((lang) => (
              <option
                key={lang.id}
                value={lang.id}
                className="bg-[#FFFFFF] text-[#172033]"
              >
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          aria-label="Optional angle or keyword focus"
          value={customFocus}
          onChange={(e) => setCustomFocus(e.target.value)}
          placeholder="Optional focus (e.g. twist ending, funny reaction, tutorial)..."
          className="w-full rounded-lg border border-[#E3EAF1] bg-[#F0F5FA] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6] focus:bg-[#F0F5FA]"
        />

        <button
          type="button"
          disabled={isGenerating}
          onClick={handleGenerate}
          className="ui-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isGenerating ? 'Generating Titles & Captions...' : 'Generate Title & Caption'}</span>
        </button>

        {appliedNote && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 font-medium animate-ui-list">
            <span>{appliedNote}</span>
            {onOpenHookBar && (
              <button
                type="button"
                onClick={onOpenHookBar}
                className="underline font-semibold text-[#1599D6] hover:text-[#1184BA] shrink-0 cursor-pointer"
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
            const effectiveOnScreen = pickFullOnScreenText(
              opt.onScreenBanner,
              opt.title,
              opt.hook
            );
            return (
              <div
                key={idx}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="rounded-lg border border-[#E3EAF1] bg-[#F0F5FA]/85 p-2.5 space-y-2 ui-card-hover animate-ui-list"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#718096]">
                  <span className="font-semibold text-[#1599D6] truncate">{opt.angle}</span>
                  <span>Option {idx + 1}</span>
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                      Title
                    </span>
                    <button
                      type="button"
                      onClick={() => markCopied(`opt-title-${idx}`, opt.title)}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#718096] hover:text-[#172033] cursor-pointer"
                    >
                      {copiedKey === `opt-title-${idx}` ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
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
                  <p className="text-xs font-semibold text-[#172033] leading-snug">{opt.title}</p>
                </div>

                {opt.description && opt.description.trim() !== (opt.socialCaption || opt.caption || '').trim() && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                        Description
                      </span>
                      <button
                        type="button"
                        onClick={() => markCopied(`opt-desc-${idx}`, opt.description || '')}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-[#718096] hover:text-[#172033] cursor-pointer"
                      >
                        {copiedKey === `opt-desc-${idx}` ? (
                          <>
                            <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
                            <span className="text-emerald-700">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>Copy Description</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-[#334155] leading-relaxed bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1.5">
                      {opt.description}
                    </p>
                  </div>
                )}

                {fullCaption && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                        Post Caption
                      </span>
                      <button
                        type="button"
                        onClick={() => markCopied(`opt-cap-${idx}`, fullCaption)}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-[#718096] hover:text-[#172033] cursor-pointer"
                      >
                        {copiedKey === `opt-cap-${idx}` ? (
                          <>
                            <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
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
                    <p className="text-[11px] text-[#334155] leading-relaxed whitespace-pre-line bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1.5">
                      {fullCaption}
                    </p>
                  </div>
                )}

                <div className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                      On-Screen Text
                    </span>
                    <button
                      type="button"
                      onClick={() => markCopied(`opt-os-${idx}`, effectiveOnScreen)}
                      className="inline-flex items-center gap-1 text-[10px] font-medium text-[#718096] hover:text-[#172033] cursor-pointer"
                    >
                      {copiedKey === `opt-os-${idx}` ? (
                        <>
                          <Check className="w-2.5 h-2.5 text-emerald-700" aria-hidden="true" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                          <span>Copy Text</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs font-semibold text-[#172033] leading-snug bg-[#F5F8FC] border border-[#E3EAF1] rounded px-2 py-1.5">
                    {effectiveOnScreen}
                  </p>
                </div>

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
                    className="ui-btn-primary w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer"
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
                          ...(typeof clip.onScreenTextSize === 'number'
                            ? {}
                            : { onScreenTextSize: 1.15 }),
                          onScreenTexts: [
                            {
                              id: `ost_rw_${Date.now().toString(36)}`,
                              text: effectiveOnScreen,
                              start: clip.startTime,
                              end: Number(clip.endTime.toFixed(2)),
                            },
                          ],
                        });
                        setAppliedNote(`Applied Option ${idx + 1} to On-Screen Text.`);
                      }}
                      className="ui-btn-secondary inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer"
                    >
                      <Type className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>+ On-Screen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sendTextToHookBar(
                          effectiveOnScreen,
                          {
                            title: opt.title,
                            hook: opt.hook || clip.hook,
                            socialCaption: fullCaption,
                          },
                          `Applied Option ${idx + 1} into Hook Bar.`
                        )
                      }
                      className="ui-btn-secondary inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer"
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
