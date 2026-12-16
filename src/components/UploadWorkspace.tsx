import React, { useMemo, useRef, useState } from 'react';
import {
  Film,
  FolderOpen,
  Play,
  Sparkles,
  Trash2,
  Upload,
  AlertCircle,
  Clock,
  SlidersHorizontal,
  Mic,
  Tv,
  RefreshCw,
  Crown,
  Cpu,
  HardDrive,
  ShieldCheck,
  Gamepad2,
  Download,
  Activity,
  Search,
  X,
  Layers,
} from 'lucide-react';
import {
  AiExecutionMode,
  AiModelOption,
  AiProviderStatus,
  AnalysisSettings,
  AspectRatio,
  AuthUser,
  SavedClipPreset,
  SkullFramingMode,
  SkullVariant,
  TargetDuration,
  VideoMode,
  VideoProject,
} from '../types';
import { formatBytes, formatDurationLabel } from '../utils/format';
import { apiUrl } from '../lib/api';
import {
  buildPresetExportBundle,
  describePresetSettings,
  downloadPresetJsonFile,
  makePresetExportFilename,
} from '../lib/presets';
import { CompactNumberInput } from './CompactNumberInput';
import { AI_EDIT_STYLES } from '../lib/autoEditTimeline';
import {
  type CachedLocalVideoMeta,
  dedupeUniqueSourceProjects,
  isProjectCachedInVault,
} from '../lib/videoReuse';
import { CollapsibleToolGroup } from './StudioToolSystem';

interface UploadWorkspaceProps {
  projects: VideoProject[];
  activeProjectId: string | null;
  settings: AnalysisSettings;
  onSettingsChange: (next: AnalysisSettings) => void;
  autoAnalyze: boolean;
  onAutoAnalyzeChange: (next: boolean) => void;
  savedPresets?: SavedClipPreset[];
  selectedPresetId?: string;
  onSelectPresetId?: (presetId: string) => void;
  onImportPresets?: (
    rawPayload: unknown,
    fallbackName?: string,
    opts?: { selectFirstForUpload?: boolean }
  ) => Promise<{ imported: SavedClipPreset[]; error?: string }>;
  authUser?: AuthUser | null;
  onOpenAuth?: () => void;
  onUploadFile: (file: File) => void;
  onLoadSample: () => void;
  onSelectProject: (project: VideoProject) => void;
  onReuseProject?: (
    project: VideoProject,
    action: 'studio' | 'new-clips' | 'podcast'
  ) => void;
  onDeleteProject: (projectId: string) => void;
  localVaultEntries?: CachedLocalVideoMeta[];
  restorableVaultEntries?: CachedLocalVideoMeta[];
  onRestoreVaultEntry?: (
    entry: CachedLocalVideoMeta,
    action: 'studio' | 'new-clips' | 'podcast'
  ) => void;
  onRemoveVaultEntry?: (cacheKey: string) => void;
  reuseNotice?: { text: string; projectId: string } | null;
  onDismissReuseNotice?: () => void;
  uploadProgress: { active: boolean; percent: number; loadedBytes: number; totalBytes: number; fileName: string; speedBps?: number } | null;
  analyzingStage: string | null;
  sampleLoading: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  aiModels?: AiModelOption[];
  aiModel?: string;
  onAiModelChange?: (modelId: string) => void;
  aiMode?: AiExecutionMode;
  onAiModeChange?: (mode: AiExecutionMode) => void;
  onProbeModels?: () => void;
  probingModels?: boolean;
  aiProviderStatus?: AiProviderStatus;
  onOpenAiUsageDashboard?: () => void;
}

export function UploadWorkspace({
  projects,
  activeProjectId,
  settings,
  onSettingsChange,
  autoAnalyze,
  onAutoAnalyzeChange,
  savedPresets = [],
  selectedPresetId = '',
  onSelectPresetId,
  onImportPresets,
  authUser = null,
  onOpenAuth,
  onUploadFile,
  onLoadSample,
  onSelectProject,
  onReuseProject,
  onDeleteProject,
  localVaultEntries = [],
  restorableVaultEntries = [],
  onRestoreVaultEntry,
  onRemoveVaultEntry,
  reuseNotice = null,
  onDismissReuseNotice,
  uploadProgress,
  analyzingStage,
  sampleLoading,
  errorMessage,
  onDismissError,
  fileInputRef,
  aiModels = [],
  aiModel = 'auto',
  onAiModelChange,
  aiMode = 'normal',
  onAiModeChange,
  onProbeModels,
  probingModels = false,
  aiProviderStatus,
  onOpenAiUsageDashboard,
}: UploadWorkspaceProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);
  const [presetNotice, setPresetNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryModeFilter, setLibraryModeFilter] = useState<'all' | VideoMode>('all');

  const filteredProjects = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return projects.filter((proj) => {
      if (libraryModeFilter !== 'all' && (proj.videoMode || 'standard') !== libraryModeFilter) {
        return false;
      }
      if (!q) return true;
      return proj.originalName.toLowerCase().includes(q);
    });
  }, [projects, libraryQuery, libraryModeFilter]);

  const totalClipsCount = useMemo(
    () => projects.reduce((sum, p) => sum + (p.clips?.length || 0), 0),
    [projects]
  );

  const handlePresetFileUpload = async (file: File) => {
    if (!onImportPresets) return;
    try {
      const text = await file.text();
      const result = await onImportPresets(text, file.name, { selectFirstForUpload: true });
      if (result.error || result.imported.length === 0) {
        setPresetNotice({
          type: 'error',
          text: result.error || 'Could not import preset file.',
        });
        return;
      }
      const label =
        result.imported.length === 1
          ? `Uploaded "${result.imported[0].name}" and selected for your next video.`
          : `Uploaded ${result.imported.length} presets. "${result.imported[0].name}" is selected.`;
      setPresetNotice({ type: 'success', text: label });
      window.setTimeout(() => setPresetNotice(null), 5000);
    } catch {
      setPresetNotice({ type: 'error', text: 'Failed to read the selected preset file.' });
    }
  };

  const isBusy = Boolean(uploadProgress?.active || analyzingStage || sampleLoading);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    if (isBusy) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  const durationOptions: Array<{ id: TargetDuration; label: string }> = [
    { id: 'auto', label: 'Auto (15–55s)' },
    { id: '7-17s', label: '7s – 17s (Shorts)' },
    { id: 'short', label: 'Short (<30s)' },
    { id: 'medium', label: 'Medium (30–60s)' },
    { id: 'long', label: 'Long (60–90s)' },
  ];

  const aspectOptions: Array<{ id: AspectRatio; label: string }> = [
    { id: '9:16', label: '9:16 Vertical' },
    { id: '1:1', label: '1:1 Square' },
    { id: '16:9', label: '16:9 Landscape' },
  ];

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-6 sm:py-9 space-y-8 sm:space-y-10">
      {/* Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="animate-ui-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/15 px-4 py-3 text-sm text-red-200"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onAiModeChange && aiMode !== 'resilient' && (
              <button
                type="button"
                onClick={() => {
                  onAiModeChange('resilient');
                  onDismissError();
                }}
                className="ui-btn-primary px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Use Smart Hybrid Mode
              </button>
            )}
            {onAiModeChange && aiMode !== 'offline' && (
              <button
                type="button"
                onClick={() => {
                  onAiModeChange('offline');
                  onDismissError();
                }}
                className="px-2.5 py-1 rounded-md border border-red-400/40 bg-red-950/60 hover:bg-red-900/60 text-xs font-semibold text-red-100 whitespace-nowrap cursor-pointer transition-colors"
              >
                Offline Mode (No AI)
              </button>
            )}
            <button
              type="button"
              onClick={onDismissError}
              className="text-xs font-medium text-red-300 hover:text-red-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {reuseNotice && (
        <div
          role="status"
          className="animate-ui-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-200"
        >
          <span className="font-medium">{reuseNotice.text}</span>
          {onDismissReuseNotice && (
            <button
              type="button"
              onClick={onDismissReuseNotice}
              className="text-xs font-semibold text-emerald-300 hover:text-emerald-100 cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Hero Split: Dropzone + Clean Clipping Preferences */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        <div className="lg:col-span-7 flex flex-col space-y-5 sm:space-y-6">
          <div className="space-y-2.5 sm:space-y-3">
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-50 leading-[1.12] [text-wrap:balance] max-w-xl">
              Turn long videos into ready-to-post viral clips.
            </h1>
            <p className="text-sm sm:text-base text-slate-400 max-w-xl leading-relaxed">
              Upload an MP4, MOV, or WebM from your device. KlipCut finds high-retention hooks,
              reframes subjects, generates synced captions, and exports crisp MP4 reels.
            </p>
          </div>

          {/* Workflow Mode Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">1. Choose Workflow</span>
              <span className="text-[11px] text-slate-400">Tailors Studio tools</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'standard',
                    title: 'Voiceover / Reels',
                    desc: 'Auto SFX, synced captions, hook banner & CC grade',
                    icon: Mic,
                  },
                  {
                    id: 'streamer',
                    title: 'Streamer / Reaction',
                    desc: 'Facecam split-screen, templates, ending stamps & SFX',
                    icon: Tv,
                  },
                  {
                    id: 'gaming-hook',
                    title: 'Gaming Hook',
                    desc: 'Animated top white hook bar, normal footage, zero zoom or FX',
                    icon: Gamepad2,
                  },
                ] as Array<{ id: VideoMode; title: string; desc: string; icon: typeof Mic }>
              ).map((modeOpt) => {
                const active = (settings.videoMode || 'standard') === modeOpt.id;
                const Icon = modeOpt.icon;
                return (
                  <button
                    key={modeOpt.id}
                    type="button"
                    onClick={() =>
                      onSettingsChange({
                        ...settings,
                        videoMode: modeOpt.id,
                        autoEditStyle:
                          modeOpt.id === 'gaming-hook' ? undefined : settings.autoEditStyle,
                      })
                    }
                    className={`ui-card-hover text-left rounded-xl border p-3.5 transition-all cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'bg-violet-600/15 border-violet-500 text-slate-50 shadow-sm shadow-violet-950/50'
                        : 'bg-[#141226] border-[#262344] text-slate-200 hover:border-violet-400/50'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        active
                          ? 'bg-violet-600 text-white shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border border-[#312C56]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-semibold leading-tight ${
                          active ? 'text-white' : 'text-slate-100'
                        }`}
                      >
                        {modeOpt.title}
                      </p>
                      <p
                        className={`text-[11px] mt-1 leading-snug ${
                          active ? 'text-violet-200/85' : 'text-slate-400'
                        }`}
                      >
                        {modeOpt.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Optional AI Auto-Edit Style Preset */}
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  2. AI Auto-Edit Style
                </span>
                <span className="text-[11px] text-slate-400">
                  {settings.autoEditStyle
                    ? 'Builds full edit timeline'
                    : (settings.videoMode || 'standard') === 'gaming-hook'
                    ? 'Keep unselected for zero zoom'
                    : 'Optional'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {AI_EDIT_STYLES.map((styleOpt) => {
                  const active = settings.autoEditStyle === styleOpt.id;
                  return (
                    <button
                      key={styleOpt.id}
                      type="button"
                      onClick={() => {
                        const nextActive = !active;
                        const nextVideoMode: VideoMode = !nextActive
                          ? settings.videoMode || 'standard'
                          : styleOpt.id === 'phonk-skull'
                          ? settings.videoMode === 'streamer' || settings.skullFraming === 'split'
                            ? 'streamer'
                            : settings.videoMode === 'gaming-hook'
                            ? 'streamer'
                            : settings.videoMode || 'streamer'
                          : styleOpt.recommendedVideoMode;
                        onSettingsChange({
                          ...settings,
                          autoEditStyle: nextActive ? styleOpt.id : undefined,
                          videoMode: nextVideoMode,
                          ...(nextActive && styleOpt.id === 'phonk-skull'
                            ? {
                                skullFraming: settings.skullFraming || 'auto',
                                skullVariant: settings.skullVariant || 'classic-phonk',
                                censorProfanity: settings.censorProfanity ?? true,
                              }
                            : {}),
                        });
                      }}
                      className={`ui-card-hover text-left rounded-xl border p-2.5 transition-all cursor-pointer ${
                        active
                          ? 'bg-violet-600/15 border-violet-500 text-slate-50 shadow-sm shadow-violet-950/50'
                          : 'bg-[#141226] border-[#262344] text-slate-200 hover:border-violet-400/50'
                      }`}
                    >
                      <p
                        className={`text-xs font-semibold leading-tight ${
                          active ? 'text-white' : 'text-slate-100'
                        }`}
                      >
                        {styleOpt.label}
                      </p>
                      <p
                        className={`text-[10px] mt-1 leading-snug ${
                          active ? 'text-violet-200/85' : 'text-slate-400'
                        }`}
                      >
                        {styleOpt.highlights.slice(0, 3).join(' · ')}
                      </p>
                    </button>
                  );
                })}
              </div>

              {settings.autoEditStyle === 'phonk-skull' && (
                <div className="animate-ui-enter rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">
                      Skull Style Pack Options
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          censorProfanity: !(settings.censorProfanity ?? true),
                        })
                      }
                      className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-all ${
                        settings.censorProfanity ?? true
                          ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-400 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {(settings.censorProfanity ?? true) ? 'Bleep Censor ON' : 'Bleep Censor OFF'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <span className="block text-[10px] font-medium text-slate-400">
                        Skull Framing
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'auto', label: 'Auto' },
                            { id: 'split', label: 'Split Screen' },
                            { id: 'fill', label: 'Full Screen' },
                          ] as Array<{ id: SkullFramingMode; label: string }>
                        ).map((fr) => {
                          const cur = settings.skullFraming || 'auto';
                          return (
                            <button
                              key={fr.id}
                              type="button"
                              onClick={() =>
                                onSettingsChange({
                                  ...settings,
                                  skullFraming: fr.id,
                                  videoMode: fr.id === 'split' ? 'streamer' : settings.videoMode,
                                })
                              }
                              className={`py-1 px-1.5 rounded-md text-[10px] font-semibold border cursor-pointer whitespace-nowrap transition-all ${
                                cur === fr.id
                                  ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                  : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50'
                              }`}
                            >
                              {fr.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[10px] font-medium text-slate-400">
                        Skull Variant
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            { id: 'classic-phonk', label: 'Classic Phonk' },
                            { id: 'gta-police', label: 'GTA Police' },
                            { id: 'crimson-rage', label: 'Crimson Rage' },
                            { id: 'manga-contrast', label: 'Manga Ink' },
                          ] as Array<{ id: SkullVariant; label: string }>
                        ).map((sv) => {
                          const cur = settings.skullVariant || 'classic-phonk';
                          return (
                            <button
                              key={sv.id}
                              type="button"
                              onClick={() =>
                                onSettingsChange({
                                  ...settings,
                                  skullVariant: sv.id,
                                })
                              }
                              className={`py-1 px-1.5 rounded-md text-[10px] font-semibold border cursor-pointer whitespace-nowrap transition-all ${
                                cur === sv.id
                                  ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                  : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50'
                              }`}
                            >
                              {sv.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Drag & Drop Upload Box */}
          <div
            onDragEnter={handleDragEnter}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`group relative rounded-xl border-2 border-dashed p-6 sm:p-8 transition-all flex flex-col items-center justify-center text-center min-h-[210px] sm:min-h-[235px] ${
              isDragging
                ? 'border-violet-400 bg-violet-500/10'
                : 'border-[#312C56] bg-[#141226] hover:border-violet-500'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mp4,.mov,.webm,.mkv,.m4v"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onUploadFile(file);
                  e.target.value = '';
                }
              }}
            />

            {uploadProgress?.active ? (
              <div className="w-full max-w-md space-y-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-100 truncate max-w-[260px]">
                    Uploading {uploadProgress.fileName}
                  </span>
                  <span className="font-mono text-xs text-violet-400 font-semibold tabular-nums">
                    {uploadProgress.percent}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#1B1833] overflow-hidden">
                  <div
                    className="h-full bg-violet-500 transition-all duration-150"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
                <p className="text-xs font-mono text-slate-400 tabular-nums">
                  {formatBytes(uploadProgress.loadedBytes)} / {formatBytes(uploadProgress.totalBytes)}
                  {uploadProgress.speedBps && uploadProgress.speedBps > 0
                    ? ` · ${(uploadProgress.speedBps / (1024 * 1024)).toFixed(1)} MB/s`
                    : ''}
                </p>
              </div>
            ) : analyzingStage ? (
              <div className="w-full max-w-md space-y-4">
                <div className="w-10 h-10 mx-auto rounded-lg bg-violet-600 text-white flex items-center justify-center shadow-sm shadow-violet-950/60">
                  <Sparkles className="w-5 h-5 animate-pulse" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-100">{analyzingStage}</p>
                  <p className="text-xs text-slate-400">
                    Analyzing speech cadence, hooks, framing, and beat-by-beat captions
                  </p>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#1B1833] overflow-hidden">
                  <div className="h-full w-2/3 bg-violet-500 rounded-full animate-pulse" />
                </div>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center mb-4 text-violet-400 transition-transform duration-200 group-hover:scale-105">
                  <Upload className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-base font-semibold text-slate-100">
                  Drag and drop your video here
                </p>
                <p className="text-xs text-slate-400 mt-1 mb-5">
                  MP4, MOV, WebM, MKV · Mode:{' '}
                  <span className="font-semibold text-violet-300">
                    {(settings.videoMode || 'standard') === 'streamer'
                      ? 'Streamer / Reaction'
                      : (settings.videoMode || 'standard') === 'gaming-hook'
                      ? 'Gaming Hook'
                      : 'Voiceover / Reels'}
                  </span>
                </p>
                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="ui-btn-primary inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 min-h-[44px] sm:min-h-0 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-4 h-4" aria-hidden="true" />
                    <span>Choose File from Device</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onLoadSample}
                    className="ui-btn-secondary inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 min-h-[44px] sm:min-h-0 rounded-lg border text-sm font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>{sampleLoading ? 'Creating Sample...' : 'Try Sample Video'}</span>
                  </button>
                </div>

                {(projects.length > 0 || restorableVaultEntries.length > 0) && (
                  <div className="w-full mt-5 pt-4 border-t border-[#262344] text-left space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Use Already Uploaded Video (No Re-upload)
                      </span>
                      <a
                        href="#uploaded-library"
                        className="text-[11px] font-medium text-violet-400 hover:text-violet-300 underline underline-offset-2"
                      >
                        View all ({projects.length + restorableVaultEntries.length})
                      </a>
                    </div>
                    {(() => {
                      const uniqueQuickProjects = dedupeUniqueSourceProjects(projects).slice(0, 4);
                      const slotsLeft = Math.max(0, 4 - uniqueQuickProjects.length);
                      return (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {uniqueQuickProjects.map((proj) => (
                            <div
                              key={`quick_${proj.id}`}
                              className="ui-card-hover rounded-lg border border-[#262344] bg-[#0F0E1E] px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-100 truncate">
                                  {proj.originalName}
                                </p>
                                <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                                  {formatDurationLabel(proj.duration)} · {proj.clips.length}{' '}
                                  {proj.clips.length === 1 ? 'clip' : 'clips'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    onReuseProject
                                      ? onReuseProject(proj, 'studio')
                                      : onSelectProject(proj)
                                  }
                                  className="ui-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Use
                                </button>
                                {onReuseProject && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Create fresh clips using your current Workflow & Settings without re-uploading"
                                    onClick={() => onReuseProject(proj, 'new-clips')}
                                    className="ui-btn-secondary px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    New Clips
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                          {slotsLeft > 0 &&
                            restorableVaultEntries.slice(0, slotsLeft).map((entry) => (
                              <div
                                key={`quick_vault_${entry.cacheKey}`}
                                className="ui-card-hover rounded-lg border border-[#262344] bg-[#0F0E1E] px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-100 truncate">
                                    {entry.originalName}
                                  </p>
                                  <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                                    Saved in browser · {formatBytes(entry.sizeBytes)}
                                  </p>
                                </div>
                                {onRestoreVaultEntry && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => onRestoreVaultEntry(entry, 'studio')}
                                    className="ui-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                                  >
                                    Restore
                                  </button>
                                )}
                              </div>
                            ))}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right Column: Clean Hairline Clipping Preferences organized into Collapsible Tool Groups */}
        <div className="lg:col-span-5 rounded-xl border border-[#262344] bg-[#141226] p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#262344] pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-violet-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-50">Clipping Preferences</h2>
              </div>
              <span className="text-xs text-slate-400">Applied on upload</span>
            </div>

            <CollapsibleToolGroup
              title="Clip Timing & Format"
              summary={`${settings.aspectRatio} · ${settings.minClips}–${settings.maxClips} clips`}
              subtitle="Length bounds, aspect ratio, clip count, and focus keywords"
              tooltip="Configure target duration, min/max clip length, default aspect ratio, and focus keywords"
              icon={Clock}
              defaultOpen={true}
            >
              {/* Target Clip Length */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Target Clip Length
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {durationOptions.map((opt) => {
                    const active = settings.targetDuration === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (opt.id === '7-17s') {
                            onSettingsChange({
                              ...settings,
                              targetDuration: '7-17s',
                              minDuration: 7,
                              maxDuration: 17,
                            });
                          } else if (
                            settings.targetDuration === '7-17s' &&
                            settings.minDuration === 7 &&
                            settings.maxDuration === 17
                          ) {
                            onSettingsChange({
                              ...settings,
                              targetDuration: opt.id,
                              minDuration: 0,
                              maxDuration: 0,
                            });
                          } else {
                            onSettingsChange({ ...settings, targetDuration: opt.id });
                          }
                        }}
                        className={`px-3 py-2 rounded-lg text-xs font-medium text-left transition-all cursor-pointer whitespace-nowrap border ${
                          active
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Minimum Clip Length */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-medium text-slate-300">Minimum Clip Length</label>
                  <span className="font-mono text-violet-300 font-semibold tabular-nums">
                    {settings.minDuration === 0 ? 'Auto' : `${settings.minDuration}s min`}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                  {[
                    { value: 0, label: 'Auto' },
                    { value: 5, label: '5s' },
                    { value: 7, label: '7s' },
                    { value: 10, label: '10s' },
                    { value: 15, label: '15s' },
                    { value: 20, label: '20s' },
                    { value: 30, label: '30s' },
                  ].map((opt) => {
                    const active = settings.minDuration === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          const curMax = settings.maxDuration || 0;
                          const nextMax = curMax > 0 && opt.value > curMax ? opt.value : curMax;
                          onSettingsChange({
                            ...settings,
                            minDuration: opt.value,
                            maxDuration: nextMax,
                          });
                        }}
                        className={`px-2 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded-lg text-xs font-mono text-center transition-all cursor-pointer whitespace-nowrap tabular-nums border ${
                          active
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Maximum Clip Length */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-medium text-slate-300">Maximum Clip Length</label>
                  <span className="font-mono text-violet-300 font-semibold tabular-nums">
                    {(settings.maxDuration || 0) === 0 ? 'Auto' : `${settings.maxDuration}s max`}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                  {[
                    { value: 0, label: 'Auto' },
                    { value: 17, label: '17s' },
                    { value: 25, label: '25s' },
                    { value: 30, label: '30s' },
                    { value: 45, label: '45s' },
                    { value: 60, label: '60s' },
                    { value: 90, label: '90s' },
                  ].map((opt) => {
                    const active = (settings.maxDuration || 0) === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          const nextMin =
                            opt.value > 0 && settings.minDuration > opt.value
                              ? opt.value
                              : settings.minDuration;
                          onSettingsChange({
                            ...settings,
                            minDuration: nextMin,
                            maxDuration: opt.value,
                          });
                        }}
                        className={`px-2 py-2 sm:py-1.5 min-h-[38px] sm:min-h-0 rounded-lg text-xs font-mono text-center transition-all cursor-pointer whitespace-nowrap tabular-nums border ${
                          active
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Default Aspect Ratio */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Default Aspect Ratio
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {aspectOptions.map((opt) => {
                    const active = settings.aspectRatio === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, aspectRatio: opt.id })}
                        className={`px-2 sm:px-3 py-2 min-h-[40px] sm:min-h-0 rounded-lg text-[11px] sm:text-xs font-medium text-center transition-all cursor-pointer whitespace-nowrap truncate border ${
                          active
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Min / Max Viral Clips */}
              <div className="grid grid-cols-2 gap-4 pt-1">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="min-clips-range" className="font-medium text-slate-300">
                      Min Clips
                    </label>
                    <CompactNumberInput
                      ariaLabel="Minimum clips count"
                      value={settings.minClips}
                      min={1}
                      max={8}
                      step={1}
                      decimals={0}
                      onChange={(v) => {
                        const nextMin = Math.round(v);
                        onSettingsChange({
                          ...settings,
                          minClips: nextMin,
                          maxClips: Math.max(settings.maxClips, nextMin),
                        });
                      }}
                    />
                  </div>
                  <input
                    id="min-clips-range"
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={settings.minClips}
                    onChange={(e) => {
                      const nextMin = Number(e.target.value);
                      onSettingsChange({
                        ...settings,
                        minClips: nextMin,
                        maxClips: Math.max(settings.maxClips, nextMin),
                      });
                    }}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="max-clips-range" className="font-medium text-slate-300">
                      Max Clips
                    </label>
                    <CompactNumberInput
                      ariaLabel="Maximum clips count"
                      value={settings.maxClips}
                      min={1}
                      max={10}
                      step={1}
                      decimals={0}
                      onChange={(v) => {
                        const nextMax = Math.round(v);
                        onSettingsChange({
                          ...settings,
                          maxClips: nextMax,
                          minClips: Math.min(settings.minClips, nextMax),
                        });
                      }}
                    />
                  </div>
                  <input
                    id="max-clips-range"
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={settings.maxClips}
                    onChange={(e) => {
                      const nextMax = Number(e.target.value);
                      onSettingsChange({
                        ...settings,
                        maxClips: nextMax,
                        minClips: Math.min(settings.minClips, nextMax),
                      });
                    }}
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Topic Focus */}
              <div className="space-y-1.5">
                <label htmlFor="focus-topic" className="block text-xs font-medium text-slate-300">
                  Focus Keywords (optional)
                </label>
                <input
                  id="focus-topic"
                  type="text"
                  value={settings.focusTopic}
                  onChange={(e) => onSettingsChange({ ...settings, focusTopic: e.target.value })}
                  placeholder="e.g. pricing mistakes, product demo, funny stories"
                  className="w-full rounded-lg border border-[#312C56] bg-[#1B1833] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 focus:bg-[#0F0E1E] transition-colors"
                />
              </div>
            </CollapsibleToolGroup>

            {/* AI Execution Mode & Model Selection */}
            {(onAiModeChange || onAiModelChange) && (
              <CollapsibleToolGroup
                title="AI Mode & Model Routing"
                summary={
                  aiMode === 'offline'
                    ? 'Offline'
                    : aiMode === 'pro'
                      ? 'Pro'
                      : aiMode === 'resilient'
                        ? 'Smart Hybrid'
                        : 'Normal'
                }
                subtitle="Intelligent hybrid routing across Gemini, Groq & OpenAI"
                tooltip="Configure AI execution mode, model selection, quota probing, and usage dashboard"
                icon={Cpu}
                defaultOpen={false}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">Execution Mode</span>
                  {aiMode === 'offline' ? (
                    <span className="text-[11px] font-mono text-slate-400">
                      Offline · Zero AI Calls
                    </span>
                  ) : (
                    aiProviderStatus && (
                      <span className="text-[11px] font-mono text-slate-400">
                        {aiProviderStatus.hasGeminiKey ||
                        aiProviderStatus.hasOpenAiKey ||
                        aiProviderStatus.hasGroqKey
                          ? `${[
                              aiProviderStatus.hasGeminiKey ? 'Gemini' : null,
                              aiProviderStatus.hasOpenAiKey ? 'OpenAI' : null,
                              aiProviderStatus.hasGroqKey ? 'Groq' : null,
                            ]
                              .filter(Boolean)
                              .join(' + ')} Ready`
                          : 'No Key Configured'}
                      </span>
                    )
                  )}
                </div>

                {onAiModeChange && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        {
                          id: 'normal',
                          title: 'Normal',
                          desc: 'Auto healthy non-limited model',
                          icon: Cpu,
                        },
                        {
                          id: 'pro',
                          title: 'Pro Mode',
                          desc: 'Flagship models & deep frames',
                          icon: Crown,
                        },
                        {
                          id: 'resilient',
                          title: 'Smart Hybrid',
                          desc: 'AI + auto local spike fallback',
                          icon: ShieldCheck,
                        },
                        {
                          id: 'offline',
                          title: 'Offline',
                          desc: 'Local edit without AI models',
                          icon: HardDrive,
                        },
                      ] as Array<{
                        id: AiExecutionMode;
                        title: string;
                        desc: string;
                        icon: typeof Cpu;
                      }>
                    ).map((opt) => {
                      const active = aiMode === opt.id;
                      const ModeIcon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onAiModeChange(opt.id)}
                          className={`text-left rounded-lg border p-2 transition-all cursor-pointer ${
                            active
                              ? 'bg-violet-600/20 border-violet-500 text-slate-50 shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] border-[#312C56] text-slate-200 hover:border-violet-400/50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <ModeIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                active ? 'text-violet-300' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="text-[11px] font-semibold leading-none">
                              {opt.title}
                            </span>
                          </div>
                          <p
                            className={`text-[10px] mt-1 leading-tight ${
                              active ? 'text-violet-200/85' : 'text-slate-400'
                            }`}
                          >
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {aiMode === 'offline' ? (
                  <div className="rounded-lg border border-[#262344] bg-[#0F0E1E] px-3 py-2.5 text-[11px] text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-100">Offline Editing Active:</span>{' '}
                    No AI API models will be called. Videos are segmented locally via FFmpeg
                    speech intervals, and you can trim, reframe, add captions/hook text/SFX, and
                    export MP4s completely offline.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {aiMode === 'resilient' && (
                      <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-2 text-[11px] text-violet-100 leading-snug">
                        <span className="font-semibold text-white">Smart Hybrid Active:</span>{' '}
                        Tries healthy AI across Gemini/OpenAI/Groq first and automatically falls
                        back to local speech processing if AI providers hit a demand spike.
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#262344] bg-[#0F0E1E] px-2.5 py-1.5">
                      <div className="min-w-0 text-[11px]">
                        <span className="text-slate-400">
                          {aiMode === 'pro'
                            ? 'Pro target: '
                            : aiMode === 'resilient'
                              ? 'Hybrid target: '
                              : 'Best non-limited: '}
                        </span>
                        <span className="font-mono font-semibold text-slate-100 truncate">
                          {aiModel !== 'auto'
                            ? aiModels.find((m) => m.id === aiModel)?.label || aiModel
                            : aiProviderStatus?.activeBestModel
                              ? aiModels.find((m) => m.id === aiProviderStatus.activeBestModel)
                                  ?.label || aiProviderStatus.activeBestModel
                              : 'Auto-selecting healthy model'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onOpenAiUsageDashboard && (
                          <button
                            type="button"
                            onClick={onOpenAiUsageDashboard}
                            className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Activity className="w-3 h-3 text-violet-400" aria-hidden="true" />
                            <span>Usage</span>
                          </button>
                        )}
                        {onProbeModels && (
                          <button
                            type="button"
                            disabled={probingModels}
                            onClick={onProbeModels}
                            className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${probingModels ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>{probingModels ? 'Checking...' : 'Check Limits'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {aiModels.filter((m) => m.id !== 'auto').length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] font-mono">
                        {aiModels
                          .filter((m) => m.id !== 'auto')
                          .slice(0, 6)
                          .map((m) => {
                            const status = m.status || 'untested';
                            const statusTextColor =
                              status === 'available'
                                ? 'text-emerald-400'
                                : status === 'limit_hit'
                                  ? 'text-red-400'
                                  : status === 'overloaded'
                                    ? 'text-amber-400'
                                    : 'text-slate-400';
                            const statusText =
                              status === 'available'
                                ? 'OK'
                                : status === 'limit_hit'
                                  ? `Limit${m.cooldownRemainingSec ? ` ${m.cooldownRemainingSec}s` : ''}`
                                  : status === 'overloaded'
                                    ? `Busy${m.cooldownRemainingSec ? ` ${m.cooldownRemainingSec}s` : ''}`
                                    : 'Ready';
                            return (
                              <div
                                key={m.id}
                                title={m.description}
                                className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-[#262344] bg-[#0F0E1E]"
                              >
                                <span className="truncate text-slate-200">{m.label}</span>
                                <span className={`font-semibold shrink-0 ${statusTextColor}`}>
                                  {statusText}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {onAiModelChange && (
                      <select
                        id="ai-model-select"
                        aria-label="AI Model"
                        value={aiModels.some((m) => m.id === aiModel) ? aiModel : 'auto'}
                        onChange={(e) => onAiModelChange(e.target.value)}
                        className="w-full rounded-lg border border-[#312C56] bg-[#1B1833] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-violet-500 cursor-pointer"
                      >
                        <option value="auto">
                          {aiMode === 'pro'
                            ? 'Auto (Pro — Best Flagship Models First)'
                            : aiMode === 'resilient'
                              ? 'Auto (Smart Hybrid — Cross-Provider + Spike Shield)'
                              : 'Auto (Normal — Best Available Non-Limited Model)'}
                        </option>
                        {(['gemini', 'openai', 'groq'] as const).map((providerKey) => {
                          const providerModels = aiModels.filter((m) => m.provider === providerKey);
                          if (providerModels.length === 0) return null;
                          const groupLabel =
                            providerKey === 'gemini'
                              ? 'Gemini API'
                              : providerKey === 'openai'
                                ? 'OpenAI'
                                : 'Groq';
                          return (
                            <optgroup key={providerKey} label={groupLabel}>
                              {providerModels.map((m) => {
                                const suffix =
                                  m.status === 'limit_hit'
                                    ? ' [Limit Hit]'
                                    : m.status === 'overloaded'
                                      ? ' [Busy]'
                                      : m.status === 'available'
                                        ? ' [Available]'
                                        : '';
                                return (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                    {suffix}
                                  </option>
                                );
                              })}
                            </optgroup>
                          );
                        })}
                      </select>
                    )}
                  </div>
                )}
              </CollapsibleToolGroup>
            )}

            <CollapsibleToolGroup
              title="Studio Preset & Auto-Layers"
              summary={
                selectedPresetId && savedPresets.some((p) => p.id === selectedPresetId)
                  ? savedPresets.find((p) => p.id === selectedPresetId)?.name
                  : autoAnalyze
                    ? 'Auto-Analyze ON'
                    : 'Manual Clip'
              }
              subtitle="Reusable JSON presets, auto-subtitles, hook text & AI SFX toggles"
              tooltip="Apply a portable Studio preset and configure automatic clip detection, captions, and SFX"
              icon={Layers}
              defaultOpen={false}
            >
            <div className="rounded-lg border border-[#262344] bg-[#0F0E1E] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="upload-saved-preset"
                  className="block text-xs font-semibold text-slate-200"
                >
                  Studio Preset (Use Anywhere)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={presetFileInputRef}
                    type="file"
                    accept=".json,.klipcut-preset.json,application/json"
                    className="hidden"
                    aria-label="Upload Studio Preset JSON file"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handlePresetFileUpload(file);
                        e.target.value = '';
                      }
                    }}
                  />
                  {onImportPresets && (
                    <button
                      type="button"
                      onClick={() => presetFileInputRef.current?.click()}
                      className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3 h-3" aria-hidden="true" />
                      <span>Upload Preset</span>
                    </button>
                  )}
                  {savedPresets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const selected = savedPresets.find((p) => p.id === selectedPresetId);
                        const targets = selected ? [selected] : savedPresets;
                        const bundle = buildPresetExportBundle(targets);
                        const filename = selected
                          ? makePresetExportFilename(selected.name)
                          : makePresetExportFilename(targets.length);
                        downloadPresetJsonFile(bundle, filename);
                        setPresetNotice({
                          type: 'success',
                          text: selected
                            ? `Exported "${selected.name}" preset file.`
                            : `Exported ${targets.length} presets as a portable bundle.`,
                        });
                        window.setTimeout(() => setPresetNotice(null), 4000);
                      }}
                      className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {selectedPresetId && savedPresets.some((p) => p.id === selectedPresetId)
                          ? 'Export'
                          : `Export All (${savedPresets.length})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {onSelectPresetId && (
                <select
                  id="upload-saved-preset"
                  value={selectedPresetId}
                  onChange={(e) => onSelectPresetId(e.target.value)}
                  className="w-full rounded-lg border border-[#312C56] bg-[#1B1833] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-violet-500 cursor-pointer"
                >
                  <option value="">Default — No preset override</option>
                  {savedPresets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name} ({describePresetSettings(preset.settings)})
                    </option>
                  ))}
                </select>
              )}

              {presetNotice && (
                <p
                  role={presetNotice.type === 'error' ? 'alert' : 'status'}
                  className={`text-[11px] font-medium ${
                    presetNotice.type === 'error' ? 'text-red-400' : 'text-emerald-400'
                  }`}
                >
                  {presetNotice.text}
                </p>
              )}

              <p className="text-[11px] text-slate-400">
                {selectedPresetId && savedPresets.some((p) => p.id === selectedPresetId)
                  ? 'New clips created from this video will automatically use this preset.'
                  : 'Upload an exported .klipcut-preset.json file to apply your Studio setup on any device.'}
              </p>
            </div>

            {/* Clean Hairline Toggles */}
            <div className="divide-y divide-[#262344] border border-[#262344] rounded-lg bg-[#0F0E1E]">
              <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
                <div>
                  <span className="block text-xs font-medium text-slate-100">
                    {aiMode === 'offline'
                      ? 'Auto-segment clips locally (Offline)'
                      : 'Auto-detect viral clips with AI'}
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    {aiMode === 'offline'
                      ? 'Splits video using local audio speech peaks without AI calls'
                      : 'Turn off for instant upload & manual clipping'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={autoAnalyze}
                  onChange={(e) => onAutoAnalyzeChange(e.target.checked)}
                  className="h-4 w-4 accent-violet-500 rounded cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
                <div>
                  <span className="block text-xs font-medium text-slate-100">
                    Auto-add Subtitles, Hook Text &amp; Color
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    Clips arrive styled and toggleable in Studio
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoApplyAiEdits !== false}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, autoApplyAiEdits: e.target.checked })
                  }
                  className="h-4 w-4 accent-violet-500 rounded cursor-pointer"
                />
              </label>

              <label
                className={`flex items-center justify-between gap-3 px-3 py-2.5 ${
                  settings.autoApplyAiEdits === false
                    ? 'opacity-50 cursor-not-allowed'
                    : 'cursor-pointer'
                }`}
              >
                <div>
                  <span className="block text-xs font-medium text-slate-100">
                    Auto-place AI SFX on clips
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    Adds impact &amp; meme SFX at key punchlines
                  </span>
                </div>
                <input
                  type="checkbox"
                  disabled={settings.autoApplyAiEdits === false}
                  checked={settings.autoApplyAiEdits !== false && settings.autoSfx !== false}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, autoSfx: e.target.checked })
                  }
                  className="h-4 w-4 accent-violet-500 rounded cursor-pointer disabled:cursor-not-allowed"
                />
              </label>
            </div>
            </CollapsibleToolGroup>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 border-t border-[#262344] pt-3">
            <span>
              Fine-tune trim points, framing, captions, and on-screen text for any clip in Studio.
            </span>
            {authUser ? (
              <span className="font-medium text-emerald-400">
                Signed in as {authUser.name} · Settings saved
              </span>
            ) : (
              onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="font-semibold text-violet-400 underline underline-offset-2 hover:text-violet-300 cursor-pointer"
                >
                  Sign in to save your presets &amp; defaults
                </button>
              )
            )}
          </div>
        </div>
      </section>

      {/* Uploaded Video Library */}
      <section id="uploaded-library" className="space-y-4">
        <div className="rounded-xl border border-[#262344] bg-[#141226] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-slate-50">Your Uploaded Videos</h2>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                · {projects.length} {projects.length === 1 ? 'video' : 'videos'} · {totalClipsCount}{' '}
                {totalClipsCount === 1 ? 'clip' : 'clips'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Upload once and reuse anytime across Studio, New Clips, and Podcast Studio without re-uploading.
            </p>
          </div>

          {projects.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative flex-1 sm:w-52 sm:flex-initial">
                <Search
                  className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={libraryQuery}
                  onChange={(e) => setLibraryQuery(e.target.value)}
                  placeholder="Search videos..."
                  aria-label="Search uploaded videos"
                  className="w-full h-8 rounded-lg border border-[#312C56] bg-[#1B1833] pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 focus:bg-[#0F0E1E] transition-colors"
                />
                {libraryQuery && (
                  <button
                    type="button"
                    onClick={() => setLibraryQuery('')}
                    title="Clear search"
                    aria-label="Clear video search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="inline-flex rounded-lg border border-[#262344] bg-[#0F0E1E] p-0.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'standard', label: 'Voiceover' },
                    { id: 'streamer', label: 'Streamer' },
                    { id: 'gaming-hook', label: 'Hook' },
                  ] as Array<{ id: 'all' | VideoMode; label: string }>
                ).map((modeOpt) => (
                  <button
                    key={modeOpt.id}
                    type="button"
                    onClick={() => setLibraryModeFilter(modeOpt.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                      libraryModeFilter === modeOpt.id
                        ? 'bg-violet-600 text-white shadow-xs shadow-violet-950/60'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {modeOpt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {projects.length === 0 && restorableVaultEntries.length === 0 ? (
          <div className="rounded-xl border border-[#262344] bg-[#141226] px-6 py-10 text-center space-y-2">
            <Film className="w-7 h-7 text-violet-400/60 mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-100">No videos uploaded yet</p>
            <p className="text-xs text-slate-400">
              Choose a video from your device above or try the sample video to start clipping.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {projects.length > 0 && filteredProjects.length === 0 ? (
              <div className="rounded-xl border border-[#262344] bg-[#141226] px-6 py-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-100">No matching videos found</p>
                <p className="text-xs text-slate-400">
                  Clear your search query or workflow filter to view all {projects.length} videos.
                </p>
              </div>
            ) : (
              projects.length > 0 && (
              <div className="divide-y divide-[#262344] rounded-xl border border-[#262344] bg-[#141226] overflow-hidden">
                {filteredProjects.map((proj) => {
                  const isSelected = proj.id === activeProjectId;
                  const cachedLocally = isProjectCachedInVault(proj, localVaultEntries);
                  return (
                    <div
                      key={proj.id}
                      className={`animate-ui-list flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#1B1833]/75 ${
                        isSelected ? 'bg-violet-600/10' : ''
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="relative w-28 h-16 rounded-lg overflow-hidden bg-[#090812] border border-[#262344] shrink-0 flex items-center justify-center">
                          <Film className="w-5 h-5 text-violet-400/40" aria-hidden="true" />
                          <img
                            src={apiUrl(`/api/videos/${proj.id}/thumbnail/1`)}
                            alt={`Thumbnail for ${proj.originalName}`}
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-semibold text-slate-50 truncate">
                            {proj.originalName}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Clock className="w-3 h-3 text-slate-500" aria-hidden="true" />
                              {formatDurationLabel(proj.duration)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {proj.width}×{proj.height}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{formatBytes(proj.sizeBytes)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-200 font-medium">
                              {proj.videoMode === 'streamer'
                                ? 'Streamer'
                                : proj.videoMode === 'gaming-hook'
                                ? 'Gaming Hook'
                                : 'Voiceover'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-violet-300 font-semibold">
                              {proj.clips.length} {proj.clips.length === 1 ? 'clip' : 'clips'}
                            </span>
                            {cachedLocally && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-400 font-medium">
                                  Saved on device
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onSelectProject(proj)}
                          className="ui-btn-primary flex-1 sm:flex-initial px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          Open in Studio
                        </button>
                        {onReuseProject && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onReuseProject(proj, 'new-clips')}
                            className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                            <span>New Clips</span>
                          </button>
                        )}
                        {onReuseProject && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onReuseProject(proj, 'podcast')}
                            className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <Mic className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                            <span>Podcast</span>
                          </button>
                        )}
                        <button
                          type="button"
                          title={`Delete ${proj.originalName}`}
                          aria-label={`Delete ${proj.originalName}`}
                          onClick={() => onDeleteProject(proj.id)}
                          className="min-h-[42px] min-w-[42px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              )
            )}

            {restorableVaultEntries.length > 0 && (
              <div className="rounded-xl border border-[#262344] bg-[#141226] overflow-hidden">
                <div className="px-5 py-3 bg-[#0F0E1E] border-b border-[#262344] flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-100">
                      Saved in This Browser (Auto-Restorable)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Server workspace was reset, so your uploaded videos are safely cached here. Click Restore to use without picking the file again.
                    </p>
                  </div>
                  <HardDrive className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
                </div>
                <div className="divide-y divide-[#262344]">
                  {restorableVaultEntries.map((entry) => (
                    <div
                      key={entry.cacheKey}
                      className="animate-ui-list flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-slate-100 truncate">
                          {entry.originalName}
                        </p>
                        <p className="text-xs font-mono text-slate-400 tabular-nums">
                          {entry.duration ? `${formatDurationLabel(entry.duration)} · ` : ''}
                          {entry.width && entry.height ? `${entry.width}×${entry.height} · ` : ''}
                          {formatBytes(entry.sizeBytes)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {onRestoreVaultEntry && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onRestoreVaultEntry(entry, 'studio')}
                              className="ui-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Restore &amp; Open
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onRestoreVaultEntry(entry, 'new-clips')}
                              className="ui-btn-secondary px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Restore &amp; New Clips
                            </button>
                          </>
                        )}
                        {onRemoveVaultEntry && (
                          <button
                            type="button"
                            title={`Remove cached ${entry.originalName}`}
                            aria-label={`Remove cached ${entry.originalName}`}
                            onClick={() => onRemoveVaultEntry(entry.cacheKey)}
                            className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
