import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  ClipCandidate,
  GamingHookBannerAlign,
  GamingHookBannerAnimation,
  GamingHookBannerConfig,
  GamingHookBannerFont,
  GamingHookBannerWeight,
} from '../types';
import {
  DEFAULT_GAMING_HOOK_BANNER,
  formatHookLinesFromText,
  getGamingHookBannerWindow,
  resolveGamingHookBannerConfig,
} from '../lib/gamingHookBanner';
import { CompactNumberInput } from './CompactNumberInput';

interface GamingHookBannerControlsProps {
  clip: ClipCandidate;
  onUpdate: (patch: GamingHookBannerConfig) => void;
}

const FONT_OPTIONS: Array<{ id: GamingHookBannerFont; label: string }> = [
  { id: 'Barlow Condensed', label: 'Barlow Condensed (Ref)' },
  { id: 'Bebas Neue', label: 'Bebas Neue' },
  { id: 'Poppins', label: 'Poppins' },
  { id: 'Noto Sans', label: 'Noto Sans' },
  { id: 'Liberation Sans', label: 'Liberation Sans' },
];

const WEIGHT_OPTIONS: Array<{ id: GamingHookBannerWeight; label: string }> = [
  { id: 'semibold', label: 'SemiBold' },
  { id: 'bold', label: 'Bold' },
  { id: 'extrabold', label: 'ExtraBold' },
];

const ALIGN_OPTIONS: Array<{
  id: GamingHookBannerAlign;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'left', label: 'Left', Icon: AlignLeft },
  { id: 'center', label: 'Center', Icon: AlignCenter },
  { id: 'right', label: 'Right', Icon: AlignRight },
];

const ANIMATION_OPTIONS: Array<{ id: GamingHookBannerAnimation; label: string }> = [
  { id: 'slide-down', label: 'Slide Down' },
  { id: 'pop-slam', label: 'Pop Slam' },
  { id: 'wipe-reveal', label: 'Wipe' },
  { id: 'fade-rise', label: 'Fade Rise' },
  { id: 'kinetic-pulse', label: 'Pulse Hook' },
  { id: 'none', label: 'Static' },
];

export const GamingHookBannerControls: React.FC<GamingHookBannerControlsProps> = ({
  clip,
  onUpdate,
}) => {
  const cfg = resolveGamingHookBannerConfig(clip.gamingHookBanner);
  const clipDur = Math.max(0.5, Number((clip.endTime - clip.startTime).toFixed(2)));
  const windowRange = getGamingHookBannerWindow(cfg, clipDur);
  const displayDuration = Number((windowRange.end - windowRange.start).toFixed(1));
  const isFullClipDuration = cfg.duration <= 0;

  const patchCfg = (partial: Partial<GamingHookBannerConfig>) => {
    onUpdate({
      ...cfg,
      ...partial,
    });
  };

  const toggleEnabled = () => {
    if (!cfg.enabled && !clip.gamingHookBanner) {
      onUpdate({
        ...DEFAULT_GAMING_HOOK_BANNER,
        enabled: true,
      });
      return;
    }
    patchCfg({ enabled: !cfg.enabled });
  };

  return (
    <div className="space-y-3 pt-4 border-t border-[#262344]">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-slate-100 block">
            Top Hook Banner
          </span>
          <span className="text-[10px] text-slate-400 block leading-tight">
            {cfg.animation === 'none'
              ? `Fixed header bar (${Math.round(cfg.widthPct)}% × ${cfg.heightPct.toFixed(1)}%)`
              : `Animated header bar (${Math.round(cfg.widthPct)}% × ${cfg.heightPct.toFixed(1)}%)`}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.enabled}
          aria-label="Toggle Top Hook Banner"
          onClick={toggleEnabled}
          className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
            cfg.enabled ? 'bg-violet-600' : 'bg-[#312C56]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full transition-transform mt-[2px] bg-white shadow-xs ${
              cfg.enabled ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {cfg.enabled && (
        <div className="space-y-3 rounded-lg border border-[#262344] bg-[#1B1833]/75 p-2.5 animate-ui-list">
          {/* Hook Text */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="gaming-hook-banner-text"
                className="text-[11px] font-medium text-slate-300"
              >
                Hook Text (2 lines supported)
              </label>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  type="button"
                  onClick={() =>
                    patchCfg({
                      text: formatHookLinesFromText(clip.hook || clip.title || ''),
                    })
                  }
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                  title="Fill from clip hook"
                >
                  <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Use Clip Hook</span>
                </button>
                {clip.onScreenTexts?.some((t) => t.text.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstOst =
                        clip.onScreenTexts?.find((t) => t.text.trim())?.text || '';
                      if (firstOst.trim()) {
                        patchCfg({ text: formatHookLinesFromText(firstOst) });
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                    title="Fill from active On-Screen Text"
                  >
                    <span>Use On-Screen</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => patchCfg({ uppercase: !cfg.uppercase })}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-all ${
                    cfg.uppercase
                      ? 'bg-violet-600 text-white border-violet-500'
                      : 'bg-[#141226] text-slate-400 border-[#312C56] hover:text-slate-100'
                  }`}
                >
                  AA
                </button>
              </div>
            </div>
            <textarea
              id="gaming-hook-banner-text"
              rows={2}
              maxLength={160}
              value={cfg.text}
              onChange={(e) => patchCfg({ text: e.target.value })}
              placeholder={"POV: WHEN YOU CAN'T CONTROL\nYOUR RAGE"}
              className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 py-1.5 text-xs font-semibold text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 resize-none"
            />
          </div>

          {/* Font & Weight */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label
                htmlFor="gaming-hook-banner-font"
                className="block text-[10px] font-medium text-slate-400"
              >
                Font Family
              </label>
              <select
                id="gaming-hook-banner-font"
                value={cfg.fontFamily}
                onChange={(e) =>
                  patchCfg({ fontFamily: e.target.value as GamingHookBannerFont })
                }
                className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2 py-1.5 text-[11px] font-medium text-slate-100 focus:outline-none focus:border-violet-500"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <span className="block text-[10px] font-medium text-slate-400">
                Weight
              </span>
              <div className="grid grid-cols-3 gap-1">
                {WEIGHT_OPTIONS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => patchCfg({ fontWeight: w.id })}
                    className={`py-1.5 px-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-all ${
                      cfg.fontWeight === w.id
                        ? 'bg-violet-600 text-white border-violet-500'
                        : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
                    }`}
                  >
                    {w.label === 'ExtraBold' ? 'ExBold' : w.label === 'SemiBold' ? 'Semi' : 'Bold'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Text Alignment & Colors */}
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <span className="block text-[10px] font-medium text-slate-400">
                Align
              </span>
              <div className="grid grid-cols-3 gap-1">
                {ALIGN_OPTIONS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    title={`Align ${label}`}
                    aria-label={`Align ${label}`}
                    onClick={() => patchCfg({ textAlign: id })}
                    className={`p-1.5 rounded-md border flex items-center justify-center cursor-pointer transition-all ${
                      cfg.textAlign === id
                        ? 'bg-violet-600 text-white border-violet-500'
                        : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
                    }`}
                  >
                    <Icon className="w-3 h-3" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gaming-hook-text-color"
                className="block text-[10px] font-medium text-slate-400"
              >
                Text Color
              </label>
              <div className="flex items-center gap-1 rounded-md border border-[#312C56] bg-[#0F0E1E] px-1.5 py-1">
                <input
                  id="gaming-hook-text-color"
                  type="color"
                  value={cfg.textColor}
                  onChange={(e) => patchCfg({ textColor: e.target.value })}
                  className="w-5 h-5 rounded border-0 p-0 cursor-pointer bg-transparent shrink-0"
                />
                <span className="text-[10px] font-mono text-slate-200 truncate">
                  {cfg.textColor}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gaming-hook-bg-color"
                className="block text-[10px] font-medium text-slate-400"
              >
                Banner Bg
              </label>
              <div className="flex items-center gap-1 rounded-md border border-[#312C56] bg-[#0F0E1E] px-1.5 py-1">
                <input
                  id="gaming-hook-bg-color"
                  type="color"
                  value={cfg.backgroundColor}
                  onChange={(e) => patchCfg({ backgroundColor: e.target.value })}
                  className="w-5 h-5 rounded border-0 p-0 cursor-pointer bg-transparent shrink-0"
                />
                <span className="text-[10px] font-mono text-slate-200 truncate">
                  {cfg.backgroundColor}
                </span>
              </div>
            </div>
          </div>

          {/* Typography Sliders */}
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-slate-400">Size</span>
                <CompactNumberInput
                  ariaLabel="Banner font size number"
                  value={cfg.fontSize}
                  min={18}
                  max={64}
                  step={1}
                  decimals={0}
                  onChange={(v) => patchCfg({ fontSize: v })}
                />
              </div>
              <input
                type="range"
                aria-label="Banner font size"
                min={18}
                max={64}
                step={1}
                value={cfg.fontSize}
                onChange={(e) => patchCfg({ fontSize: Number(e.target.value) })}
                className="w-full accent-violet-500 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-slate-400">Space</span>
                <CompactNumberInput
                  ariaLabel="Banner letter spacing number"
                  value={cfg.letterSpacing}
                  min={-0.02}
                  max={0.25}
                  step={0.01}
                  decimals={2}
                  onChange={(v) => patchCfg({ letterSpacing: v })}
                />
              </div>
              <input
                type="range"
                aria-label="Banner letter spacing"
                min={-0.02}
                max={0.25}
                step={0.01}
                value={cfg.letterSpacing}
                onChange={(e) => patchCfg({ letterSpacing: Number(e.target.value) })}
                className="w-full accent-violet-500 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-slate-400">Gap</span>
                <CompactNumberInput
                  ariaLabel="Banner line spacing number"
                  value={cfg.lineSpacing}
                  min={0.9}
                  max={1.6}
                  step={0.02}
                  decimals={2}
                  onChange={(v) => patchCfg({ lineSpacing: v })}
                />
              </div>
              <input
                type="range"
                aria-label="Banner line spacing"
                min={0.9}
                max={1.6}
                step={0.02}
                value={cfg.lineSpacing}
                onChange={(e) => patchCfg({ lineSpacing: Number(e.target.value) })}
                className="w-full accent-violet-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Dimensions & X/Y Position */}
          <div className="space-y-2 pt-2 border-t border-[#262344]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-300">
                Banner Width, Height &amp; Position
              </span>
              <button
                type="button"
                onClick={() =>
                  patchCfg({
                    widthPct: DEFAULT_GAMING_HOOK_BANNER.widthPct,
                    heightPct: DEFAULT_GAMING_HOOK_BANNER.heightPct,
                    xPct: 0,
                    yPct: 0,
                  })
                }
                className="inline-flex items-center gap-1 text-[10px] font-medium text-violet-300 hover:text-violet-200 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                <span>Reset Size &amp; Pos</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Width</span>
                  <CompactNumberInput
                    ariaLabel="Banner width percentage number"
                    value={cfg.widthPct}
                    min={1}
                    max={1000}
                    step={1}
                    decimals={0}
                    suffix="%"
                    onChange={(v) => patchCfg({ widthPct: v })}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Banner width percentage"
                  min={1}
                  max={250}
                  step={1}
                  value={Math.min(250, Math.max(1, cfg.widthPct))}
                  onChange={(e) => patchCfg({ widthPct: Number(e.target.value) })}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Height</span>
                  <CompactNumberInput
                    ariaLabel="Banner height percentage number"
                    value={cfg.heightPct}
                    min={1}
                    max={1000}
                    step={0.5}
                    decimals={1}
                    suffix="%"
                    onChange={(v) => patchCfg({ heightPct: v })}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Banner height percentage"
                  min={1}
                  max={150}
                  step={0.5}
                  value={Math.min(150, Math.max(1, cfg.heightPct))}
                  onChange={(e) => patchCfg({ heightPct: Number(e.target.value) })}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">X Offset</span>
                  <CompactNumberInput
                    ariaLabel="Banner X position number"
                    value={cfg.xPct}
                    min={-100}
                    max={100}
                    step={0.5}
                    decimals={1}
                    suffix="%"
                    onChange={(v) => patchCfg({ xPct: v })}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Banner X position"
                  min={-100}
                  max={100}
                  step={0.5}
                  value={Math.min(100, Math.max(-100, cfg.xPct))}
                  onChange={(e) => patchCfg({ xPct: Number(e.target.value) })}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Y Offset</span>
                  <CompactNumberInput
                    ariaLabel="Banner Y position number"
                    value={cfg.yPct}
                    min={-50}
                    max={150}
                    step={0.5}
                    decimals={1}
                    suffix="%"
                    onChange={(v) => patchCfg({ yPct: v })}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Banner Y position"
                  min={0}
                  max={100}
                  step={0.5}
                  value={Math.min(100, Math.max(0, cfg.yPct))}
                  onChange={(e) => patchCfg({ yPct: Number(e.target.value) })}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Banner Animation Style & Speed */}
          <div className="space-y-2 pt-2 border-t border-[#262344]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-300">
                Hook Animation
              </span>
              {cfg.animation !== 'none' && (
                <span className="text-[10px] font-mono tabular-nums text-violet-300">
                  {cfg.animationDuration.toFixed(2)}s
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {ANIMATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchCfg({ animation: opt.id })}
                  className={`py-1.5 px-1.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-all ${
                    cfg.animation === opt.id
                      ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                      : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {cfg.animation !== 'none' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Entrance Duration</span>
                  <CompactNumberInput
                    ariaLabel="Banner animation duration number"
                    value={cfg.animationDuration}
                    min={0.15}
                    max={1.2}
                    step={0.05}
                    decimals={2}
                    suffix="s"
                    onChange={(v) => patchCfg({ animationDuration: v })}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Banner animation duration"
                  min={0.15}
                  max={1.2}
                  step={0.05}
                  value={cfg.animationDuration}
                  onChange={(e) =>
                    patchCfg({ animationDuration: Number(e.target.value) })
                  }
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Timing: Start & Duration */}
          <div className="space-y-1.5 pt-2 border-t border-[#262344]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-300">
                Timing Window
              </span>
              <button
                type="button"
                onClick={() => patchCfg({ startTime: 0, duration: 0 })}
                className={`text-[10px] font-medium cursor-pointer ${
                  cfg.startTime === 0 && isFullClipDuration
                    ? 'text-violet-300 font-semibold underline'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Full Clip ({clipDur.toFixed(1)}s)
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="flex items-center justify-between gap-1.5 bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-slate-400">
                <span>Start (s)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  max={Math.max(0, Number((clipDur - 0.2).toFixed(1)))}
                  value={Number(windowRange.start.toFixed(1))}
                  onChange={(e) =>
                    patchCfg({
                      startTime: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-14 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none"
                />
              </label>
              <label className="flex items-center justify-between gap-1.5 bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-slate-400">
                <span>Dur (s)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.2}
                  max={Number(Math.max(0.2, clipDur - windowRange.start).toFixed(1))}
                  value={displayDuration}
                  onChange={(e) => {
                    const val = Math.max(0.2, Number(e.target.value) || 0.2);
                    patchCfg({
                      duration: val >= clipDur - windowRange.start - 0.05 ? 0 : val,
                    });
                  }}
                  className="w-14 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none"
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
