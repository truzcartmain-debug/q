import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Film,
  Gamepad2,
  Mic,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Tv,
  Upload,
  Wand2,
} from 'lucide-react';
import { PRIMARY_AI_MODES, normalizePrimaryAiMode, formatPrimaryAiModeLabel } from '../lib/aiMode';
import type {
  AiEditStyle,
  AnalysisSettings,
  AspectRatio,
  SavedClipPreset,
  SkullFramingMode,
  SkullVariant,
  TargetDuration,
  VideoMode,
  VideoProject,
} from '../types';
import { formatDurationLabel } from '../utils/format';
import { AI_EDIT_STYLES } from '../lib/autoEditTimeline';
import { CompactNumberInput } from './CompactNumberInput';

interface FindViralClipsWorkspaceProps {
  projects: VideoProject[];
  activeProjectId: string | null;
  settings: AnalysisSettings;
  onSettingsChange: (next: AnalysisSettings) => void;
  autoAnalyze: boolean;
  onAutoAnalyzeChange: (next: boolean) => void;
  savedPresets: SavedClipPreset[];
  selectedPresetId: string;
  onSelectPresetId: (presetId: string) => void;
  onSelectProject: (projectId: string) => void;
  onStartAnalysis: (projectId: string, overrideSettings: AnalysisSettings) => Promise<void> | void;
  onUploadFile: (file: File) => void;
  onBackToLibrary: () => void;
  analyzingStage: string | null;
}

const WORKFLOW_OPTIONS: Array<{
  id: VideoMode;
  label: string;
  desc: string;
  icon: typeof Mic;
}> = [
  { id: 'standard', label: 'Voiceover / Reels', desc: 'Clean standalone hooks & spoken payoffs', icon: Mic },
  { id: 'streamer', label: 'Streamer Split', desc: 'Dual-cam facecam + gameplay reactions', icon: Tv },
  { id: 'gaming-hook', label: 'Gaming Hook', desc: 'Top hook bar with unedited gameplay footage', icon: Gamepad2 },
];

const DURATION_OPTIONS: Array<{ id: TargetDuration; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto', hint: 'Best complete thought' },
  { id: '7-17s', label: '7–17s', hint: 'Ultra-fast Shorts' },
  { id: 'short', label: '10–28s', hint: 'Punchy Reels' },
  { id: 'medium', label: '28–58s', hint: 'Balanced stories' },
  { id: 'long', label: '55–90s', hint: 'Deep breakdowns' },
];

const ASPECT_OPTIONS: Array<{ id: AspectRatio; label: string }> = [
  { id: '9:16', label: '9:16 Vertical' },
  { id: '1:1', label: '1:1 Square' },
  { id: '16:9', label: '16:9 Landscape' },
];

const AI_MODE_OPTIONS = PRIMARY_AI_MODES;

const SKULL_VARIANTS: Array<{ id: SkullVariant; label: string }> = [
  { id: 'classic-phonk', label: 'Classic Phonk' },
  { id: 'gta-police', label: 'Blue / Red' },
  { id: 'crimson-rage', label: 'Crimson' },
  { id: 'manga-contrast', label: 'Manga' },
];

export const FindViralClipsWorkspace: React.FC<FindViralClipsWorkspaceProps> = ({
  projects,
  activeProjectId,
  settings,
  onSettingsChange,
  autoAnalyze,
  onAutoAnalyzeChange,
  savedPresets,
  selectedPresetId,
  onSelectPresetId,
  onSelectProject,
  onStartAnalysis,
  onUploadFile,
  onBackToLibrary,
  analyzingStage,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [starting, setStarting] = useState(false);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  const activeWorkflow = settings.videoMode || 'standard';
  const activeMode = normalizePrimaryAiMode(settings.aiMode);
  const isBusy = Boolean(analyzingStage) || starting;

  const update = (patch: Partial<AnalysisSettings>) => {
    onSettingsChange({ ...settings, ...patch });
  };

  const handleConfirmStart = async () => {
    if (!selectedProject || isBusy) return;
    setStarting(true);
    try {
      const safeMax = Math.max(1, Math.min(10, Number(settings.maxClips) || 5));
      const safeMin = Math.max(1, Math.min(safeMax, Number(settings.minClips) || 2));
      const finalSettings: AnalysisSettings = {
        ...settings,
        videoMode: activeWorkflow,
        aiMode: activeMode,
        minClips: safeMin,
        maxClips: safeMax,
        presetId: selectedPresetId || undefined,
      };
      onSettingsChange(finalSettings);
      await onStartAnalysis(selectedProject.id, finalSettings);
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="min-h-full bg-[#F5F8FC] text-[#172033]">
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3EAF1] bg-white px-3 py-2 text-xs font-semibold text-[#172033] hover:border-[#1599D6] hover:text-[#1599D6] transition cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Library
            </button>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-[#172033]">
                Find Viral Clips
              </h1>
              <p className="text-xs text-[#718096]">
                Review and confirm your clipping preferences before analysis starts.
              </p>
            </div>
          </div>
        </div>

        {/* Step 1: Source Video Selection */}
        <section className="rounded-xl border border-[#E3EAF1] bg-white p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-[#1599D6]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#172033]">1. Source Video</h2>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-1.5 text-xs font-semibold text-[#172033] hover:border-[#1599D6]">
              <Upload className="h-3.5 w-3.5 text-[#1599D6]" aria-hidden="true" />
              Upload New Video
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadFile(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {projects.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F5F8FC] p-5 text-center text-xs text-[#718096]">
              No videos in your Library yet. Upload a video above to begin clipping.
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <select
                aria-label="Choose source video"
                value={selectedProject?.id || ''}
                onChange={(e) => onSelectProject(e.target.value)}
                className="flex-1 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2 text-xs font-medium text-[#172033] focus:border-[#1599D6] focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.originalName} · {formatDurationLabel(p.duration)} · {p.clips.length}{' '}
                    {p.clips.length === 1 ? 'clip' : 'clips'}
                  </option>
                ))}
              </select>
              {selectedProject && (
                <span className="text-[11px] font-mono text-[#718096] shrink-0">
                  {selectedProject.width}×{selectedProject.height} · {formatDurationLabel(selectedProject.duration)}
                </span>
              )}
            </div>
          )}
        </section>

        {/* Step 2: Workflow & Editing Style */}
        <section className="rounded-xl border border-[#E3EAF1] bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Scissors className="h-4 w-4 text-[#1599D6]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#172033]">2. Workflow &amp; Style</h2>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {WORKFLOW_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = activeWorkflow === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    update({
                      videoMode: opt.id,
                      autoEditStyle: opt.id === 'gaming-hook' ? undefined : settings.autoEditStyle,
                    })
                  }
                  className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                    active
                      ? 'border-[#1599D6] bg-[#E5F4FC]/60 ring-1 ring-[#1599D6]/30'
                      : 'border-[#E3EAF1] bg-[#F5F8FC]/60 hover:border-[#B9E0F4]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 ${active ? 'text-[#1599D6]' : 'text-[#718096]'}`} aria-hidden="true" />
                    <span className="text-xs font-bold text-[#172033]">{opt.label}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#718096] leading-snug">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          {activeWorkflow !== 'gaming-hook' && (
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#172033]">AI Auto-Edit Style</span>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {AI_EDIT_STYLES.map((style) => {
                  const active = settings.autoEditStyle === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() =>
                        update({ autoEditStyle: active ? undefined : (style.id as AiEditStyle) })
                      }
                      className={`rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                        active
                          ? 'border-[#1599D6] bg-[#E5F4FC] text-[#172033]'
                          : 'border-[#E3EAF1] bg-white text-[#475569] hover:border-[#B9E0F4]'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{style.label}</span>
                      <span className="block text-[10px] text-[#718096] mt-0.5 line-clamp-1">
                        {style.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {settings.autoEditStyle === 'phonk-skull' && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-3 text-xs">
                  <label className="flex items-center gap-1.5">
                    <span className="text-[#718096] font-medium">Skull Variant:</span>
                    <select
                      value={settings.skullVariant || 'classic-phonk'}
                      onChange={(e) => update({ skullVariant: e.target.value as SkullVariant })}
                      className="rounded border border-[#E3EAF1] bg-white px-2 py-1 text-xs"
                    >
                      {SKULL_VARIANTS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-[#718096] font-medium">Framing:</span>
                    <select
                      value={settings.skullFraming || 'auto'}
                      onChange={(e) => update({ skullFraming: e.target.value as SkullFramingMode })}
                      className="rounded border border-[#E3EAF1] bg-white px-2 py-1 text-xs"
                    >
                      <option value="auto">Auto</option>
                      <option value="split">Split</option>
                      <option value="fill">Full Frame</option>
                    </select>
                  </label>
                </div>
              )}
            </div>
          )}

          {savedPresets.length > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="fvc-preset" className="block text-xs font-semibold text-[#172033]">
                Optional Saved Preset
              </label>
              <select
                id="fvc-preset"
                value={selectedPresetId}
                onChange={(e) => onSelectPresetId(e.target.value)}
                className="w-full sm:w-80 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2 text-xs text-[#172033] focus:border-[#1599D6] focus:outline-none"
              >
                <option value="">None (use settings below)</option>
                {savedPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        {/* Step 3: Timing, Format & AI Mode */}
        <section className="rounded-xl border border-[#E3EAF1] bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#1599D6]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#172033]">3. Clip Timing, Format &amp; AI Mode</h2>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#172033]">Target Clip Duration</span>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_OPTIONS.map((opt) => {
                const active = (settings.targetDuration || 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update({ targetDuration: opt.id })}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'border-[#1599D6] bg-[#1599D6] text-white'
                        : 'border-[#E3EAF1] bg-[#F5F8FC] text-[#475569] hover:border-[#B9E0F4]'
                    }`}
                    title={opt.hint}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <span className="block text-[11px] font-medium text-[#718096] mb-1">Aspect Ratio</span>
              <select
                aria-label="Aspect ratio"
                value={settings.aspectRatio || '9:16'}
                onChange={(e) => update({ aspectRatio: e.target.value as AspectRatio })}
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033]"
              >
                {ASPECT_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#718096] mb-1">Min Clips</span>
              <CompactNumberInput
                value={settings.minClips || 2}
                min={1}
                max={10}
                onChange={(v) => update({ minClips: Math.max(1, Math.min(settings.maxClips || 5, v)) })}
                ariaLabel="Minimum clips"
              />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#718096] mb-1">Max Clips</span>
              <CompactNumberInput
                value={settings.maxClips || 5}
                min={1}
                max={10}
                onChange={(v) => update({ maxClips: Math.max(settings.minClips || 1, Math.min(10, v)) })}
                ariaLabel="Maximum clips"
              />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#718096] mb-1">Custom Min (s)</span>
              <CompactNumberInput
                value={settings.minDuration || 0}
                min={0}
                max={180}
                onChange={(v) => update({ minDuration: Math.max(0, v) })}
                ariaLabel="Custom minimum duration seconds"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fvc-focus" className="block text-[11px] font-medium text-[#718096] mb-1">
                Focus Keywords / Moments (optional)
              </label>
              <input
                id="fvc-focus"
                type="text"
                value={settings.focusTopic || ''}
                onChange={(e) => update({ focusTopic: e.target.value })}
                placeholder="e.g., clutch play, funniest reaction, key lesson..."
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2 text-xs text-[#172033] focus:border-[#1599D6] focus:outline-none"
              />
            </div>
            <div>
              <span className="block text-[11px] font-medium text-[#718096] mb-1">
                Custom Max Duration (s, 0 = auto)
              </span>
              <CompactNumberInput
                value={settings.maxDuration || 0}
                min={0}
                max={300}
                onChange={(v) => update({ maxDuration: Math.max(0, v) })}
                ariaLabel="Custom maximum duration seconds"
              />
            </div>
          </div>

          {/* AI Mode */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#1599D6]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#172033]">AI Routing Mode</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {AI_MODE_OPTIONS.map((m) => {
                const active = activeMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => update({ aiMode: m.id })}
                    className={`rounded-lg border p-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-[#1599D6] bg-[#E5F4FC]/70 ring-1 ring-[#1599D6]/30'
                        : 'border-[#E3EAF1] bg-[#F5F8FC]/60 hover:border-[#B9E0F4]'
                    }`}
                  >
                    <span className="block text-xs font-bold text-[#172033]">{m.label}</span>
                    <span className="block text-[10px] text-[#718096] mt-0.5 leading-snug">
                      {m.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Progressive Disclosure: Advanced Options */}
          <div className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC]/70 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[#172033] cursor-pointer"
            >
              <span>Advanced Options</span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4 text-[#718096]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#718096]" />
              )}
            </button>
            {showAdvanced && (
              <div className="border-t border-[#E3EAF1] bg-white divide-y divide-[#E3EAF1]">
                <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
                  <div>
                    <span className="block text-xs font-medium text-[#172033]">
                      Auto-apply AI editing decisions
                    </span>
                    <span className="block text-[11px] text-[#718096]">
                      Applies restrained captions, framing, and grade matched to clip energy
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoApplyAiEdits !== false}
                    onChange={(e) => update({ autoApplyAiEdits: e.target.checked })}
                    className="h-4 w-4 accent-[#1599D6] cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
                  <div>
                    <span className="block text-xs font-medium text-[#172033]">
                      Auto-place AI SFX on clips
                    </span>
                    <span className="block text-[11px] text-[#718096]">
                      Adds subtle impact SFX only where moments call for emphasis
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    disabled={settings.autoApplyAiEdits === false}
                    checked={settings.autoApplyAiEdits !== false && settings.autoSfx !== false}
                    onChange={(e) => update({ autoSfx: e.target.checked })}
                    className="h-4 w-4 accent-[#1599D6] cursor-pointer disabled:cursor-not-allowed"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer">
                  <div>
                    <span className="block text-xs font-medium text-[#172033]">
                      Auto-analyze on Library upload
                    </span>
                    <span className="block text-[11px] text-[#718096]">
                      When off, uploading to Library waits for you to confirm settings here
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoAnalyze}
                    onChange={(e) => onAutoAnalyzeChange(e.target.checked)}
                    className="h-4 w-4 accent-[#1599D6] cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>
        </section>

        {/* Explicit Confirmation Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3EAF1] bg-white px-5 py-4">
          <div className="text-xs text-[#718096]">
            {analyzingStage ? (
              <span className="font-medium text-[#1599D6]">{analyzingStage}</span>
            ) : selectedProject ? (
              <span>
                Ready to clip <strong className="text-[#172033]">{selectedProject.originalName}</strong>{' '}
                · {settings.aspectRatio || '9:16'} · {settings.minClips || 2}–{settings.maxClips || 5} clips ·{' '}
                <strong className="text-[#1599D6]">{formatPrimaryAiModeLabel(activeMode)}</strong> mode
              </span>
            ) : (
              <span>Select or upload a video above to continue.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-4 py-2 text-xs font-semibold text-[#475569] hover:text-[#172033] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedProject || isBusy}
              onClick={() => void handleConfirmStart()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1599D6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1184BA] transition disabled:opacity-50 cursor-pointer"
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              {isBusy ? 'Analyzing...' : 'Start Find Viral Clips'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
