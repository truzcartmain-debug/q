import React, { useState } from 'react';
import {
  X,
  Sparkles,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Film,
  Layers,
  Zap,
  ShieldCheck,
} from 'lucide-react';
import type {
  AiEditStyle,
  AiExecutionMode,
  AspectRatio,
  SavedClipPreset,
  VideoProject,
} from '../types';
import { HOPE_CLIPS_BUILT_IN_TEMPLATES, type BuiltInHopeTemplate } from '../lib/builtInTemplates';

export interface AiEditRunOptions {
  projectId: string;
  clipCount: number;
  minDurationSec: number;
  maxDurationSec: number;
  aspectRatio: AspectRatio;
  editStyle: AiEditStyle;
  templateId: string;
  templateName: string;
  aiMode: AiExecutionMode;
  generateTitleDescriptionOnce: boolean;
  includeCaptions: boolean;
  includeSmartZoom: boolean;
  includeSfx: boolean;
  customPrompt: string;
}

interface AiEditDrawerProps {
  isOpen: boolean;
  project: VideoProject | null;
  savedPresets: SavedClipPreset[];
  defaultAiMode: AiExecutionMode;
  isProcessing?: boolean;
  onClose: () => void;
  onRunAiEdit: (options: AiEditRunOptions) => Promise<void> | void;
  onOpenTemplates?: () => void;
}

const EDIT_STYLE_OPTIONS: Array<{ value: AiEditStyle; label: string; hint: string }> = [
  { value: 'viral-podcast', label: 'Viral Talking Head / Podcast', hint: 'Clean framing, bold captions, crisp pacing' },
  { value: 'streamer-reaction', label: 'Streamer Reaction', hint: 'Facecam + main screen balance with reaction punches' },
  { value: 'gaming-highlights', label: 'Gaming Highlights', hint: 'High-energy moments with sharp hook framing' },
  { value: 'phonk-skull', label: 'Cinematic Impact', hint: 'Dark impact flash, smooth damped shake & bold grade' },
];

export const AiEditDrawer: React.FC<AiEditDrawerProps> = ({
  isOpen,
  project,
  savedPresets,
  defaultAiMode,
  isProcessing = false,
  onClose,
  onRunAiEdit,
  onOpenTemplates,
}) => {
  const [clipCount, setClipCount] = useState(4);
  const [minDurationSec, setMinDurationSec] = useState(18);
  const [maxDurationSec, setMaxDurationSec] = useState(55);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [editStyle, setEditStyle] = useState<AiEditStyle>('viral-podcast');
  const [templateKey, setTemplateKey] = useState<string>('');
  const [aiMode, setAiMode] = useState<AiExecutionMode>(
    defaultAiMode === 'free_only' ||
      defaultAiMode === 'pro' ||
      defaultAiMode === 'ai_hunt' ||
      defaultAiMode === 'hybrid' ||
      defaultAiMode === 'resilient' ||
      defaultAiMode === 'offline'
      ? defaultAiMode
      : 'normal'
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [includeCaptions, setIncludeCaptions] = useState(true);
  const [includeSmartZoom, setIncludeSmartZoom] = useState(true);
  const [includeSfx, setIncludeSfx] = useState(true);
  const [customPrompt, setCustomPrompt] = useState('');

  if (!isOpen || !project) return null;

  const selectedBuiltIn: BuiltInHopeTemplate | undefined = templateKey.startsWith('builtin:')
    ? HOPE_CLIPS_BUILT_IN_TEMPLATES.find((t) => `builtin:${t.id}` === templateKey)
    : undefined;
  const selectedPreset: SavedClipPreset | undefined = templateKey.startsWith('preset:')
    ? savedPresets.find((p) => `preset:${p.id}` === templateKey)
    : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeMin = Math.min(minDurationSec, maxDurationSec - 3);
    const safeMax = Math.max(maxDurationSec, safeMin + 3);
    await onRunAiEdit({
      projectId: project.id,
      clipCount,
      minDurationSec: Math.max(5, safeMin),
      maxDurationSec: Math.min(180, safeMax),
      aspectRatio,
      editStyle,
      templateId: selectedBuiltIn?.id || selectedPreset?.id || '',
      templateName: selectedBuiltIn?.name || selectedPreset?.name || '',
      aiMode,
      generateTitleDescriptionOnce: true,
      includeCaptions,
      includeSmartZoom,
      includeSfx,
      customPrompt: customPrompt.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end animate-ui-backdrop">
      <div
        className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="AI Edit settings"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white text-slate-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sky-600">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="text-xs font-semibold uppercase tracking-wider">Hope Clips AI Edit</span>
            </div>
            <h2 className="mt-1 truncate text-lg font-bold text-slate-900">
              {project.originalName || 'Selected Video'}
            </h2>
            <p className="text-xs text-slate-500">
              Runs only when you click Generate Clips. Title &amp; Description generate once automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close AI Edit drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Clip Count */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="ai-edit-clip-count" className="font-semibold text-slate-800">
                Number of Clips
              </label>
              <span className="font-mono text-sm font-bold text-sky-600">{clipCount}</span>
            </div>
            <input
              id="ai-edit-clip-count"
              type="range"
              min={1}
              max={10}
              value={clipCount}
              onChange={(e) => setClipCount(Number(e.target.value))}
              className="w-full accent-sky-600"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>1 clip</span>
              <span>10 clips</span>
            </div>
          </div>

          {/* Clip Length Range */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="ai-edit-min-dur" className="font-semibold text-slate-700">
                  Min length
                </label>
                <span className="font-mono font-bold text-slate-900">{minDurationSec}s</span>
              </div>
              <input
                id="ai-edit-min-dur"
                type="range"
                min={5}
                max={90}
                value={minDurationSec}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMinDurationSec(val);
                  if (val >= maxDurationSec - 2) setMaxDurationSec(Math.min(180, val + 10));
                }}
                className="mt-2 w-full accent-sky-600"
              />
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="ai-edit-max-dur" className="font-semibold text-slate-700">
                  Max length
                </label>
                <span className="font-mono font-bold text-slate-900">{maxDurationSec}s</span>
              </div>
              <input
                id="ai-edit-max-dur"
                type="range"
                min={10}
                max={180}
                value={maxDurationSec}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMaxDurationSec(val);
                  if (val <= minDurationSec + 2) setMinDurationSec(Math.max(5, val - 10));
                }}
                className="mt-2 w-full accent-sky-600"
              />
            </div>
          </div>

          {/* Aspect Ratio */}
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold text-slate-800">Aspect Ratio</span>
            <div className="grid grid-cols-3 gap-2">
              {(['9:16', '1:1', '16:9'] as AspectRatio[]).map((ratio) => {
                const active = aspectRatio === ratio;
                return (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-sky-600 bg-sky-50 text-sky-700 ring-1 ring-sky-500/30'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {ratio}
                    <span className="mt-0.5 block text-[10px] font-normal text-slate-500">
                      {ratio === '9:16' ? 'Shorts / Reels' : ratio === '1:1' ? 'Square' : 'Landscape'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editing Style */}
          <div className="space-y-1.5">
            <label htmlFor="ai-edit-style" className="block text-sm font-semibold text-slate-800">
              Editing Style
            </label>
            <select
              id="ai-edit-style"
              value={editStyle}
              onChange={(e) => setEditStyle(e.target.value as AiEditStyle)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            >
              {EDIT_STYLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.hint}
                </option>
              ))}
            </select>
          </div>

          {/* Template / Preset */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="ai-edit-template" className="text-sm font-semibold text-slate-800">
                Optional Template
              </label>
              {onOpenTemplates && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTemplates();
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Browse Templates
                </button>
              )}
            </div>
            <select
              id="ai-edit-template"
              value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            >
              <option value="">Default (use selected editing style)</option>
              <optgroup label="Official Hope Clips Templates">
                {HOPE_CLIPS_BUILT_IN_TEMPLATES.map((t) => (
                  <option key={t.id} value={`builtin:${t.id}`}>
                    {t.name} ({t.aspectRatio})
                  </option>
                ))}
              </optgroup>
              {savedPresets.length > 0 && (
                <optgroup label="My Saved Templates">
                  {savedPresets.map((p) => (
                    <option key={p.id} value={`preset:${p.id}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* AI Mode */}
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold text-slate-800">AI Mode</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'hybrid', label: 'Hybrid AI', hint: 'Smart auto-routing with background AI Hunt' },
                  { id: 'offline', label: 'Offline AI', hint: 'Local tools only — zero cloud calls' },
                ] as const
              ).map((m) => {
                const active = m.id === 'offline' ? aiMode === 'offline' : aiMode !== 'offline';
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setAiMode(m.id)}
                    title={m.hint}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-sky-600 bg-sky-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Advanced Settings Collapsible */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-sky-600" />
                Advanced Settings
              </span>
              {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showAdvanced && (
              <div className="space-y-3 border-t border-slate-200 px-3.5 py-3 text-xs">
                <label className="flex items-center justify-between gap-2 text-slate-700">
                  <span>Auto kinetic captions</span>
                  <input
                    type="checkbox"
                    checked={includeCaptions}
                    onChange={(e) => setIncludeCaptions(e.target.checked)}
                    className="h-4 w-4 rounded accent-sky-600"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-slate-700">
                  <span>Smart zoom pops on emphasis</span>
                  <input
                    type="checkbox"
                    checked={includeSmartZoom}
                    onChange={(e) => setIncludeSmartZoom(e.target.checked)}
                    className="h-4 w-4 rounded accent-sky-600"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-slate-700">
                  <span>Subtle punchline SFX</span>
                  <input
                    type="checkbox"
                    checked={includeSfx}
                    onChange={(e) => setIncludeSfx(e.target.checked)}
                    className="h-4 w-4 rounded accent-sky-600"
                  />
                </label>
                <div className="space-y-1">
                  <label htmlFor="ai-edit-custom-prompt" className="font-medium text-slate-700">
                    Optional guidance
                  </label>
                  <textarea
                    id="ai-edit-custom-prompt"
                    rows={2}
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder="e.g., Focus on funny reactions and keep text crisp."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-[11px] text-sky-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <span>
              Your manual edits and selected template override AI defaults. Video title and description generate once for this run to avoid redundant API calls.
            </span>
          </div>
        </form>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleSubmit}
            className="ui-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold disabled:opacity-60"
          >
            {isProcessing ? (
              <>
                <Film className="h-4 w-4 animate-pulse" />
                Analyzing...
              </>
            ) : (
              <>
                <Zap className="h-4 w-4" />
                Generate Clips
              </>
            )}
          </button>
        </div>
      </aside>
    </div>
  );
};
