import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Film,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { PRIMARY_AI_MODES, normalizePrimaryAiMode } from '../lib/aiMode';
import type {
  AiEditStyle,
  AiExecutionMode,
  AspectRatio,
  ClipCandidate,
  SavedClipPreset,
  VideoProject,
} from '../types';
import type { AiEditRunOptions } from './AiEditDrawer';
import type { AiEditStage } from '../lib/aiEditRouting';
import { HOPE_CLIPS_BUILT_IN_TEMPLATES } from '../lib/builtInTemplates';
import { apiUrl } from '../lib/api';
import { formatDurationLabel } from '../utils/format';

export interface AiEditWorkspaceProps {
  stage: AiEditStage;
  project: VideoProject | null;
  projects: VideoProject[];
  savedPresets: SavedClipPreset[];
  defaultAiMode: AiExecutionMode;
  savedOptions: Omit<AiEditRunOptions, 'projectId'>;
  onOptionsChange: (next: Omit<AiEditRunOptions, 'projectId'>) => void;
  backLabel: string;
  onBack: () => void;
  onChangeStage: (stage: AiEditStage) => void;
  onSelectProject: (project: VideoProject, targetStage?: AiEditStage) => void;
  onUploadFile: (file: File, opts: Omit<AiEditRunOptions, 'projectId'>) => Promise<void> | void;
  onRunAiEdit: (options: AiEditRunOptions) => Promise<void> | void;
  onOpenInStudio: (project: VideoProject, clipId?: string | null) => void;
  onOpenInQuickEdit: (project: VideoProject, clipId?: string | null) => void;
  onOpenTemplates: () => void;
  onAiModeChange: (mode: AiExecutionMode) => void;
  uploadProgress: {
    active: boolean;
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    fileName: string;
    speedBps?: number;
  } | null;
  analyzingStage: string | null;
  errorMessage: string | null;
  onDismissError: () => void;
  onRetryAi?: () => void;
  onLoadSample?: () => Promise<void> | void;
  sampleLoading?: boolean;
}

const EDIT_STYLE_OPTIONS: Array<{ value: AiEditStyle; label: string; hint: string }> = [
  {
    value: 'viral-podcast',
    label: 'Viral Talking Head / Podcast',
    hint: 'Clean framing, bold captions, crisp pacing',
  },
  {
    value: 'streamer-reaction',
    label: 'Streamer Reaction',
    hint: 'Facecam + main screen balance with reaction punches',
  },
  {
    value: 'gaming-highlights',
    label: 'Gaming Highlights',
    hint: 'High-energy moments with sharp hook framing',
  },
  {
    value: 'phonk-skull',
    label: 'Cinematic Impact',
    hint: 'Dark impact flash, smooth damped shake & bold grade',
  },
];

const AI_MODE_CHOICES = PRIMARY_AI_MODES;

export const AiEditWorkspace: React.FC<AiEditWorkspaceProps> = ({
  stage,
  project,
  projects,
  savedPresets,
  defaultAiMode,
  savedOptions,
  onOptionsChange,
  backLabel,
  onBack,
  onChangeStage,
  onSelectProject,
  onUploadFile,
  onRunAiEdit,
  onOpenInStudio,
  onOpenInQuickEdit,
  onOpenTemplates,
  onAiModeChange,
  uploadProgress,
  analyzingStage,
  errorMessage,
  onDismissError,
  onRetryAi,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const selectedTemplateKey = useMemo(() => {
    if (!savedOptions.templateId) return '';
    if (HOPE_CLIPS_BUILT_IN_TEMPLATES.some((t) => t.id === savedOptions.templateId)) {
      return `builtin:${savedOptions.templateId}`;
    }
    if (savedPresets.some((p) => p.id === savedOptions.templateId)) {
      return `preset:${savedOptions.templateId}`;
    }
    return '';
  }, [savedOptions.templateId, savedPresets]);

  const effectiveAiMode: AiExecutionMode = normalizePrimaryAiMode(savedOptions.aiMode || defaultAiMode);
  const isUploading = Boolean(uploadProgress?.active);
  const isAnalyzing = Boolean(analyzingStage);

  const updateOptions = (patch: Partial<Omit<AiEditRunOptions, 'projectId'>>) => {
    onOptionsChange({ ...savedOptions, ...patch });
  };

  const handleTemplateSelect = (key: string) => {
    if (!key) {
      updateOptions({ templateId: '', templateName: '' });
      return;
    }
    if (key.startsWith('builtin:')) {
      const id = key.slice('builtin:'.length);
      const found = HOPE_CLIPS_BUILT_IN_TEMPLATES.find((t) => t.id === id);
      updateOptions({
        templateId: found?.id || '',
        templateName: found?.name || '',
        ...(found?.aspectRatio ? { aspectRatio: found.aspectRatio } : {}),
      });
      return;
    }
    if (key.startsWith('preset:')) {
      const id = key.slice('preset:'.length);
      const found = savedPresets.find((p) => p.id === id);
      updateOptions({
        templateId: found?.id || '',
        templateName: found?.name || '',
      });
    }
  };

  const handlePickedFile = async (file: File | undefined) => {
    if (!file || isUploading || isAnalyzing) return;
    await onUploadFile(file, { ...savedOptions, aiMode: effectiveAiMode });
  };

  const handleRunForProject = async () => {
    if (!project || isAnalyzing) return;
    const safeMin = Math.min(savedOptions.minDurationSec, savedOptions.maxDurationSec - 3);
    const safeMax = Math.max(savedOptions.maxDurationSec, safeMin + 3);
    await onRunAiEdit({
      ...savedOptions,
      aiMode: effectiveAiMode,
      projectId: project.id,
      minDurationSec: Math.max(5, safeMin),
      maxDurationSec: Math.min(180, safeMax),
      customPrompt: savedOptions.customPrompt.trim(),
    });
  };

  const stepIndex = stage === 'results' ? 2 : stage === 'analyzing' ? 1 : 0;

  return (
    <div className="min-h-[calc(100vh-62px)] bg-[#F5F8FC] text-[#172033]">
      {/* Sticky AI Edit Sub-Header with Back Button & Step Indicator */}
      <div className="border-b border-[#E3EAF1] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label={backLabel}
              className="ui-btn-secondary inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3EAF1] bg-white px-3 py-1.5 text-xs font-semibold text-[#172033] transition-colors hover:border-[#1599D6] hover:text-[#1599D6]"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{backLabel}</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[#1599D6]">
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-bold uppercase tracking-wider">AI Edit</span>
              </div>
              {project ? (
                <p
                  className="truncate text-sm font-semibold text-[#172033]"
                  title={project.originalName}
                >
                  {project.originalName}
                </p>
              ) : (
                <p className="truncate text-sm font-semibold text-[#172033]">
                  Upload or choose a video
                </p>
              )}
            </div>
          </div>

          {/* 3-Step Breadcrumb */}
          <ol
            aria-label="AI Edit steps"
            className="flex items-center gap-1.5 text-xs font-semibold"
          >
            {[
              { id: 'configure' as const, label: '1. Video & Settings' },
              { id: 'analyzing' as const, label: '2. AI Analysis' },
              { id: 'results' as const, label: '3. Results' },
            ].map((step, idx) => {
              const active = idx === stepIndex;
              const done = idx < stepIndex;
              const canJump =
                (idx === 0) ||
                (idx === 2 && Boolean(project && project.clips.length > 0));
              return (
                <li key={step.id} className="flex items-center gap-1.5">
                  {idx > 0 && <span className="text-[#CBD5E1]" aria-hidden="true">/</span>}
                  <button
                    type="button"
                    disabled={!canJump}
                    onClick={() => {
                      if (idx === 0) {
                        onChangeStage(project ? 'configure' : 'upload');
                      } else if (idx === 2 && project) {
                        onChangeStage('results');
                      }
                    }}
                    className={`rounded-full px-2.5 py-1 transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#E5F4FC] text-[#1599D6] ring-1 ring-inset ring-[#B9E0F4]'
                        : done
                        ? 'text-emerald-700 hover:bg-emerald-50 cursor-pointer'
                        : canJump
                        ? 'text-[#718096] hover:bg-[#F5F8FC] hover:text-[#172033] cursor-pointer'
                        : 'text-[#94A3B8] cursor-default'
                    }`}
                  >
                    {step.label}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Stage 1A: Upload or pick a video inside AI Edit */}
        {stage === 'upload' && (
          <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <section className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#172033]">
                  AI Edit — Automatic Clip Generation
                </h1>
                <p className="text-sm text-[#718096]">
                  Upload a video here to stay inside AI Edit. Analysis starts automatically with your chosen settings, and you can step back anytime without re-uploading.
                </p>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  void handlePickedFile(file);
                }}
                className={`rounded-2xl border-2 border-dashed bg-white p-8 text-center transition-colors ${
                  isDragging
                    ? 'border-[#1599D6] bg-[#E5F4FC]/60'
                    : 'border-[#CBD5E1] hover:border-[#1599D6]/70'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,.mp4,.mov,.mkv,.webm,.avi,.m4v"
                  className="hidden"
                  data-testid="ai-edit-file-input"
                  aria-label="Upload video for AI Edit"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handlePickedFile(file);
                    e.target.value = '';
                  }}
                />

                {isUploading && uploadProgress ? (
                  <div className="mx-auto max-w-md space-y-3">
                    <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#1599D6]" />
                    <div className="space-y-1">
                      <p className="truncate text-sm font-semibold text-[#172033]">
                        Uploading {uploadProgress.fileName}…
                      </p>
                      <p className="text-xs text-[#718096]">
                        {uploadProgress.percent}% complete — AI analysis will start automatically next
                      </p>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5F4FC]">
                      <div
                        className="h-full rounded-full bg-[#1599D6] transition-all"
                        style={{ width: `${Math.max(4, uploadProgress.percent)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E5F4FC] text-[#1599D6]">
                      <Upload className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-base font-bold text-[#172033]">
                        Drop a video to start AI Edit
                      </h2>
                      <p className="text-xs text-[#718096]">
                        MP4, MOV, MKV, or WebM · Stays inside AI Edit and auto-analyzes
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="ui-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                      >
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        <span>Upload Video for AI Edit</span>
                      </button>
                      {project && (
                        <button
                          type="button"
                          onClick={() => onChangeStage(project.clips.length > 0 ? 'results' : 'configure')}
                          className="ui-btn-secondary inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#E3EAF1] bg-white px-4 py-2.5 text-sm font-semibold text-[#172033]"
                        >
                          <Film className="h-4 w-4 text-[#1599D6]" aria-hidden="true" />
                          <span>Continue {project.originalName}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Error banner if upload failed */}
              {errorMessage && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
                >
                  <span className="min-w-0 flex-1">{errorMessage}</span>
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="cursor-pointer font-semibold text-red-700 hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Existing Library Videos (no re-upload needed) */}
              {projects.length > 0 && (
                <div className="space-y-3 rounded-2xl border border-[#E3EAF1] bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-[#172033]">
                      Or select a video from your Library
                    </h2>
                    <span className="text-xs text-[#718096]">No re-upload needed</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {projects.slice(0, 8).map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => onSelectProject(proj, proj.clips.length > 0 ? 'results' : 'configure')}
                        className="group flex cursor-pointer items-center gap-3 rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-2.5 text-left transition-colors hover:border-[#1599D6] hover:bg-[#E5F4FC]/50"
                      >
                        <div className="h-14 w-20 shrink-0 overflow-hidden rounded-lg bg-[#111827]">
                          <img
                            src={apiUrl(`/api/videos/${proj.id}/thumbnail/1`)}
                            alt=""
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#172033] group-hover:text-[#1599D6]">
                            {proj.originalName}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#718096]">
                            {formatDurationLabel(proj.duration)} · {proj.clips.length}{' '}
                            {proj.clips.length === 1 ? 'clip' : 'clips'}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Right: Pre-Upload AI Edit Settings Card */}
            <aside className="h-fit rounded-2xl border border-[#E3EAF1] bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-[#E3EAF1] pb-3">
                <SlidersHorizontal className="h-4 w-4 text-[#1599D6]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#172033]">AI Edit Settings</h2>
              </div>
              <SettingsFields
                options={savedOptions}
                effectiveAiMode={effectiveAiMode}
                selectedTemplateKey={selectedTemplateKey}
                savedPresets={savedPresets}
                showAdvanced={showAdvanced}
                onToggleAdvanced={() => setShowAdvanced((v) => !v)}
                onUpdate={updateOptions}
                onSelectTemplate={handleTemplateSelect}
                onAiModeSelect={(mode) => {
                  updateOptions({ aiMode: mode });
                  onAiModeChange(mode);
                }}
                onOpenTemplates={onOpenTemplates}
              />
            </aside>
          </div>
        )}

        {/* Stage 1B: Configure AI Edit for a preserved video */}
        {stage === 'configure' && project && (
          <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
            <section className="space-y-4">
              <div className="overflow-hidden rounded-2xl border border-[#E3EAF1] bg-white">
                <div className="relative aspect-video w-full bg-[#111827]">
                  <img
                    src={apiUrl(`/api/videos/${project.id}/thumbnail/1`)}
                    alt={project.originalName}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                  <span className="absolute bottom-2.5 right-2.5 rounded-md bg-slate-950/75 px-2 py-0.5 text-[11px] font-semibold text-white">
                    {formatDurationLabel(project.duration)}
                  </span>
                </div>
                <div className="space-y-3 p-4">
                  <div>
                    <h1 className="truncate text-base font-bold text-[#172033]">
                      {project.originalName}
                    </h1>
                    <p className="mt-0.5 text-xs text-[#718096]">
                      {project.width}×{project.height} · {project.clips.length} existing{' '}
                      {project.clips.length === 1 ? 'clip' : 'clips'} · Ready for AI Edit
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {project.clips.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChangeStage('results')}
                        className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#B9E0F4] bg-[#E5F4FC] px-3 py-1.5 text-xs font-semibold text-[#1599D6]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Generated Results ({project.clips.length})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onChangeStage('upload')}
                      className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E3EAF1] bg-white px-3 py-1.5 text-xs font-semibold text-[#172033]"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#718096]" aria-hidden="true" />
                      <span>Use Another Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(project, project.clips[0]?.id || null)}
                      className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E3EAF1] bg-white px-3 py-1.5 text-xs font-semibold text-[#172033]"
                    >
                      <Play className="h-3.5 w-3.5 text-[#1599D6]" aria-hidden="true" />
                      <span>Open Studio</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-[#B9E0F4] bg-[#E5F4FC]/70 px-3.5 py-3 text-xs text-[#172033]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1599D6]" aria-hidden="true" />
                <span>
                  Your uploaded video stays preserved across navigation. Adjust settings here and generate clips again anytime without re-uploading.
                </span>
              </div>
            </section>

            <section className="rounded-2xl border border-[#E3EAF1] bg-white p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-[#E3EAF1] pb-3">
                <div>
                  <h2 className="text-base font-bold text-[#172033]">Configure AI Edit</h2>
                  <p className="text-xs text-[#718096]">
                    Results appear directly inside AI Edit when analysis finishes.
                  </p>
                </div>
              </div>

              <SettingsFields
                options={savedOptions}
                effectiveAiMode={effectiveAiMode}
                selectedTemplateKey={selectedTemplateKey}
                savedPresets={savedPresets}
                showAdvanced={showAdvanced}
                onToggleAdvanced={() => setShowAdvanced((v) => !v)}
                onUpdate={updateOptions}
                onSelectTemplate={handleTemplateSelect}
                onAiModeSelect={(mode) => {
                  updateOptions({ aiMode: mode });
                  onAiModeChange(mode);
                }}
                onOpenTemplates={onOpenTemplates}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3EAF1] pt-4">
                <button
                  type="button"
                  onClick={onBack}
                  className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3EAF1] bg-white px-4 py-2.5 text-sm font-semibold text-[#172033]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>{backLabel}</span>
                </button>
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => void handleRunForProject()}
                  className="ui-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Analyzing…</span>
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4" aria-hidden="true" />
                      <span>Generate Clips</span>
                    </>
                  )}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* Stage 2: Analyzing inside AI Edit (never redirects to empty Studio) */}
        {stage === 'analyzing' && (
          <div className="mx-auto max-w-2xl rounded-2xl border border-[#E3EAF1] bg-white p-8 text-center shadow-xs space-y-5">
            {errorMessage && !isAnalyzing ? (
              <>
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                  <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-bold text-[#172033]">AI analysis paused</h1>
                  <p className="text-sm text-[#718096]">{errorMessage}</p>
                  {project && (
                    <p className="text-xs text-[#718096]">
                      Your video <strong className="text-[#172033]">{project.originalName}</strong> is saved — you do not need to upload it again.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {onRetryAi && (
                    <button
                      type="button"
                      onClick={onRetryAi}
                      className="ui-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Retry AI Analysis</span>
                    </button>
                  )}
                  {effectiveAiMode !== 'offline' && (
                    <button
                      type="button"
                      onClick={() => {
                        onAiModeChange('offline');
                        updateOptions({ aiMode: 'offline' });
                        if (project) {
                          void onRunAiEdit({
                            ...savedOptions,
                            aiMode: 'offline',
                            projectId: project.id,
                          });
                        }
                      }}
                      className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#B9E0F4] bg-[#E5F4FC] px-4 py-2 text-xs font-semibold text-[#1599D6]"
                    >
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Use Offline Mode (No AI)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onChangeStage(project ? 'configure' : 'upload')}
                    className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3EAF1] bg-white px-4 py-2 text-xs font-semibold text-[#172033]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Back to Settings</span>
                  </button>
                  {project && (
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(project, project.clips[0]?.id || null)}
                      className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3EAF1] bg-white px-4 py-2 text-xs font-semibold text-[#718096]"
                    >
                      <span>Open Studio Manually</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E5F4FC] text-[#1599D6]">
                  <Sparkles className="h-7 w-7 animate-pulse" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="font-display text-xl font-bold text-[#172033]">
                    Analyzing {project?.originalName || 'your video'}…
                  </h1>
                  <p className="text-sm font-medium text-[#1599D6]">
                    {analyzingStage || 'Preparing AI clip detection…'}
                  </p>
                  <p className="text-xs text-[#718096]">
                    Mode: <strong className="uppercase text-[#172033]">{effectiveAiMode}</strong> ·{' '}
                    {savedOptions.aspectRatio} · Up to {savedOptions.clipCount} clips
                  </p>
                </div>
                <div className="mx-auto h-2 w-full max-w-md overflow-hidden rounded-full bg-[#E5F4FC]">
                  <div className="h-full w-2/3 animate-pulse rounded-full bg-[#1599D6]" />
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onBack}
                    className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3EAF1] bg-white px-4 py-2 text-xs font-semibold text-[#718096] hover:text-[#172033]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{backLabel}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Stage 3: Generated Results inside AI Edit */}
        {stage === 'results' && project && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E3EAF1] bg-white p-5">
              <div className="min-w-0 space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>AI Edit Complete</span>
                </div>
                <h1 className="truncate text-lg font-bold text-[#172033]">
                  {project.clips.length} {project.clips.length === 1 ? 'clip' : 'clips'} ready for{' '}
                  {project.originalName}
                </h1>
                <p className="text-xs text-[#718096]">
                  Duration {formatDurationLabel(project.duration)} · Your video and results stay saved when you go back.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onChangeStage('configure')}
                  className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3EAF1] bg-white px-3.5 py-2 text-xs font-semibold text-[#172033]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#1599D6]" aria-hidden="true" />
                  <span>Adjust Settings &amp; Re-run</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInStudio(project, project.clips[0]?.id || null)}
                  className="ui-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open in Studio</span>
                </button>
              </div>
            </div>

            {project.clips.length === 0 ? (
              <div className="rounded-2xl border border-[#E3EAF1] bg-white p-10 text-center space-y-4">
                <Film className="mx-auto h-10 w-10 text-[#1599D6]" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-[#172033]">No clips were generated yet</h2>
                  <p className="text-xs text-[#718096]">
                    Try adjusting the clip length or switching AI mode — your video is still loaded.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onChangeStage('configure')}
                    className="ui-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Adjust Settings &amp; Try Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInStudio(project, null)}
                    className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3EAF1] bg-white px-4 py-2 text-xs font-semibold text-[#172033]"
                  >
                    <span>Open Studio Manually</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {project.clips.map((clip: ClipCandidate, idx: number) => {
                  const durationSec = Math.max(0, clip.endTime - clip.startTime);
                  return (
                    <article
                      key={clip.id}
                      className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#E3EAF1] bg-white shadow-xs transition-colors hover:border-[#B9E0F4]"
                    >
                      <div>
                        <div className="relative aspect-video w-full bg-[#111827]">
                          <img
                            src={apiUrl(`/api/videos/${project.id}/thumbnail/1`)}
                            alt=""
                            className="h-full w-full object-cover opacity-90"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                          <span className="absolute left-2.5 top-2.5 rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-bold text-[#172033]">
                            Clip {idx + 1}
                          </span>
                          {typeof clip.viralityScore === 'number' && (
                            <span className="absolute right-2.5 top-2.5 rounded-md bg-[#1599D6] px-2 py-0.5 text-[11px] font-bold text-white">
                              Score {Math.round(clip.viralityScore)}
                            </span>
                          )}
                          <span className="absolute bottom-2 right-2.5 inline-flex items-center gap-1 rounded-md bg-slate-950/80 px-2 py-0.5 text-[11px] font-medium text-white">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {formatDurationLabel(durationSec)}
                          </span>
                        </div>
                        <div className="space-y-1.5 p-4">
                          <h2 className="line-clamp-2 text-sm font-bold text-[#172033]">
                            {clip.title || `Clip ${idx + 1}`}
                          </h2>
                          {clip.hook && (
                            <p className="line-clamp-2 text-xs text-[#718096]">{clip.hook}</p>
                          )}
                          <p className="text-[11px] font-mono text-[#718096]">
                            {formatDurationLabel(clip.startTime)} → {formatDurationLabel(clip.endTime)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 border-t border-[#E3EAF1] bg-[#F5F8FC] p-3">
                        <button
                          type="button"
                          onClick={() => onOpenInStudio(project, clip.id)}
                          className="ui-btn-primary flex-1 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold"
                        >
                          Edit in Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInQuickEdit(project, clip.id)}
                          className="ui-btn-secondary cursor-pointer rounded-lg border border-[#E3EAF1] bg-white px-3 py-1.5 text-xs font-semibold text-[#172033]"
                        >
                          Quick Edit
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

interface SettingsFieldsProps {
  options: Omit<AiEditRunOptions, 'projectId'>;
  effectiveAiMode: AiExecutionMode;
  selectedTemplateKey: string;
  savedPresets: SavedClipPreset[];
  showAdvanced: boolean;
  onToggleAdvanced: () => void;
  onUpdate: (patch: Partial<Omit<AiEditRunOptions, 'projectId'>>) => void;
  onSelectTemplate: (key: string) => void;
  onAiModeSelect: (mode: AiExecutionMode) => void;
  onOpenTemplates: () => void;
}

const SettingsFields: React.FC<SettingsFieldsProps> = ({
  options,
  effectiveAiMode,
  selectedTemplateKey,
  savedPresets,
  showAdvanced,
  onToggleAdvanced,
  onUpdate,
  onSelectTemplate,
  onAiModeSelect,
  onOpenTemplates,
}) => {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="ai-edit-ws-count" className="font-semibold text-[#172033]">
            Number of Clips
          </label>
          <span className="font-mono font-bold text-[#1599D6]">{options.clipCount}</span>
        </div>
        <input
          id="ai-edit-ws-count"
          type="range"
          min={1}
          max={10}
          value={options.clipCount}
          onChange={(e) => onUpdate({ clipCount: Number(e.target.value) })}
          className="w-full accent-[#1599D6]"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <label htmlFor="ai-edit-ws-min" className="font-semibold text-[#172033]">
              Min length
            </label>
            <span className="font-mono font-bold text-[#172033]">{options.minDurationSec}s</span>
          </div>
          <input
            id="ai-edit-ws-min"
            type="range"
            min={5}
            max={90}
            value={options.minDurationSec}
            onChange={(e) => {
              const val = Number(e.target.value);
              onUpdate({
                minDurationSec: val,
                ...(val >= options.maxDurationSec - 2
                  ? { maxDurationSec: Math.min(180, val + 10) }
                  : {}),
              });
            }}
            className="mt-1.5 w-full accent-[#1599D6]"
          />
        </div>
        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <label htmlFor="ai-edit-ws-max" className="font-semibold text-[#172033]">
              Max length
            </label>
            <span className="font-mono font-bold text-[#172033]">{options.maxDurationSec}s</span>
          </div>
          <input
            id="ai-edit-ws-max"
            type="range"
            min={10}
            max={180}
            value={options.maxDurationSec}
            onChange={(e) => {
              const val = Number(e.target.value);
              onUpdate({
                maxDurationSec: val,
                ...(val <= options.minDurationSec + 2
                  ? { minDurationSec: Math.max(5, val - 10) }
                  : {}),
              });
            }}
            className="mt-1.5 w-full accent-[#1599D6]"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-semibold text-[#172033]">Aspect Ratio</span>
        <div className="grid grid-cols-3 gap-2">
          {(['9:16', '1:1', '16:9'] as AspectRatio[]).map((ratio) => {
            const active = options.aspectRatio === ratio;
            return (
              <button
                key={ratio}
                type="button"
                onClick={() => onUpdate({ aspectRatio: ratio })}
                className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#1599D6] bg-[#E5F4FC] text-[#1599D6]'
                    : 'border-[#E3EAF1] bg-white text-[#172033] hover:bg-[#F5F8FC]'
                }`}
              >
                {ratio}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="ai-edit-ws-style" className="block text-xs font-semibold text-[#172033]">
          Editing Style
        </label>
        <select
          id="ai-edit-ws-style"
          value={options.editStyle}
          onChange={(e) => onUpdate({ editStyle: e.target.value as AiEditStyle })}
          className="w-full rounded-lg border border-[#E3EAF1] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#1599D6] focus:outline-none"
        >
          {EDIT_STYLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label} — {opt.hint}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="ai-edit-ws-template" className="text-xs font-semibold text-[#172033]">
            Optional Template
          </label>
          <button
            type="button"
            onClick={onOpenTemplates}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#1599D6] hover:underline"
          >
            <Layers className="h-3 w-3" aria-hidden="true" />
            Browse
          </button>
        </div>
        <select
          id="ai-edit-ws-template"
          value={selectedTemplateKey}
          onChange={(e) => onSelectTemplate(e.target.value)}
          className="w-full rounded-lg border border-[#E3EAF1] bg-white px-3 py-2 text-xs text-[#172033] focus:border-[#1599D6] focus:outline-none"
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

      <div className="space-y-1.5">
        <span className="block text-xs font-semibold text-[#172033]">AI Execution Mode</span>
        <div className="grid grid-cols-2 gap-1.5">
          {AI_MODE_CHOICES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onAiModeSelect(m.id)}
              title={m.desc}
              className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                effectiveAiMode === m.id
                  ? 'border-[#1599D6] bg-[#1599D6] text-white'
                  : 'border-[#E3EAF1] bg-[#F5F8FC] text-[#172033] hover:border-[#B9E0F4]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-[#718096]">
          {AI_MODE_CHOICES.find((m) => m.id === effectiveAiMode)?.desc}
        </p>
      </div>

      <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC]">
        <button
          type="button"
          onClick={onToggleAdvanced}
          className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-xs font-semibold text-[#172033]"
        >
          <span>Advanced Settings</span>
          {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        {showAdvanced && (
          <div className="space-y-2.5 border-t border-[#E3EAF1] px-3 py-2.5 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[#172033]">
              <span>Auto kinetic captions</span>
              <input
                type="checkbox"
                checked={options.includeCaptions}
                onChange={(e) => onUpdate({ includeCaptions: e.target.checked })}
                className="h-4 w-4 accent-[#1599D6]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[#172033]">
              <span>Smart zoom pops on emphasis</span>
              <input
                type="checkbox"
                checked={options.includeSmartZoom}
                onChange={(e) => onUpdate({ includeSmartZoom: e.target.checked })}
                className="h-4 w-4 accent-[#1599D6]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[#172033]">
              <span>Subtle punchline SFX</span>
              <input
                type="checkbox"
                checked={options.includeSfx}
                onChange={(e) => onUpdate({ includeSfx: e.target.checked })}
                className="h-4 w-4 accent-[#1599D6]"
              />
            </label>
            <div className="space-y-1">
              <label htmlFor="ai-edit-ws-prompt" className="font-medium text-[#172033]">
                Optional guidance
              </label>
              <textarea
                id="ai-edit-ws-prompt"
                rows={2}
                value={options.customPrompt}
                onChange={(e) => onUpdate({ customPrompt: e.target.value })}
                placeholder="e.g., Focus on funny reactions and keep text crisp."
                className="w-full rounded-lg border border-[#E3EAF1] bg-white px-2.5 py-1.5 text-xs text-[#172033] focus:border-[#1599D6] focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
