import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  Brain,
  Captions,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Cpu,
  Crown,
  Download,
  Film,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Home,
  Layers,
  Mic,
  MoreVertical,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  X,
  Zap,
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
import {
  formatBytes,
  formatDurationLabel,
  formatRelativeTimeLabel,
} from '../utils/format';
import { apiUrl } from '../lib/api';
import {
  buildPresetExportBundle,
  describePresetSettings,
  downloadPresetJsonFile,
  makePresetExportFilename,
} from '../lib/presets';
import {
  detectPresetRequirements,
  listAllAvailablePresets,
  resolveUnifiedPresetById,
} from '../lib/presetWorkflow';
import { CompactNumberInput } from './CompactNumberInput';
import { AI_EDIT_STYLES } from '../lib/autoEditTimeline';
import {
  type CachedLocalVideoMeta,
  dedupeUniqueSourceProjects,
  findMatchingVaultEntry,
  getClearableVaultEntries,
} from '../lib/videoReuse';
import type { LocalVaultStorageStatus } from '../lib/localVideoVault';
import { CollapsibleToolGroup } from './StudioToolSystem';
import type { WorkspaceTab } from './TopBar';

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
  onSendToQuickEdit?: (project: VideoProject) => void;
  onOpenAiEdit?: (project: VideoProject) => void;
  quickEditProject?: VideoProject | null;
  onReuseProject?: (
    project: VideoProject,
    action: 'studio' | 'new-clips' | 'podcast'
  ) => void;
  onDeleteProject: (projectId: string) => void;
  localVaultEntries?: CachedLocalVideoMeta[];
  localVaultStatus?: LocalVaultStorageStatus | null;
  restorableVaultEntries?: CachedLocalVideoMeta[];
  onRestoreVaultEntry?: (
    entry: CachedLocalVideoMeta,
    action: 'studio' | 'new-clips' | 'podcast'
  ) => void;
  onRemoveVaultEntry?: (cacheKey: string) => void;
  onTogglePinVaultEntry?: (cacheKey: string, pinned: boolean) => void;
  onProtectVaultStorage?: () => void;
  onClearUnusedVaultEntries?: () => void;
  vaultNotice?: { tone: 'success' | 'warning' | 'info'; text: string } | null;
  onDismissVaultNotice?: () => void;
  vaultSaveProgress?: { fileName: string; percent: number } | null;
  reuseNotice?: { text: string; projectId: string } | null;
  onDismissReuseNotice?: () => void;
  uploadProgress: {
    active: boolean;
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    fileName: string;
    speedBps?: number;
  } | null;
  analyzingStage: string | null;
  sampleLoading: boolean;
  errorMessage: string | null;
  errorAttempts?: Array<{ model: string; provider: string; ok: boolean; status?: number; errorKind?: string; error?: string }>;
  onRetryAi?: () => void;
  onOpenManualStudio?: () => void;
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
  onNavigateTab?: (tab: WorkspaceTab) => void;
}

type VideoSortOrder = 'newest' | 'most-clips' | 'longest';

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
  onSendToQuickEdit,
  onOpenAiEdit,
  quickEditProject = null,
  onReuseProject,
  onDeleteProject,
  localVaultEntries = [],
  localVaultStatus = null,
  restorableVaultEntries = [],
  onRestoreVaultEntry,
  onRemoveVaultEntry,
  onTogglePinVaultEntry,
  onProtectVaultStorage,
  onClearUnusedVaultEntries,
  vaultNotice = null,
  onDismissVaultNotice,
  vaultSaveProgress = null,
  reuseNotice = null,
  onDismissReuseNotice,
  uploadProgress,
  analyzingStage,
  sampleLoading,
  errorMessage,
  errorAttempts,
  onRetryAi,
  onOpenManualStudio,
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
  onNavigateTab,
}: UploadWorkspaceProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);
  const preferencesSectionRef = useRef<HTMLDivElement | null>(null);

  const [presetNotice, setPresetNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryModeFilter, setLibraryModeFilter] = useState<'all' | VideoMode>('all');
  const [librarySort, setLibrarySort] = useState<VideoSortOrder>('newest');
  const [showAllVideos, setShowAllVideos] = useState(false);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [openMenuProjectId, setOpenMenuProjectId] = useState<string | null>(null);

  const uniqueProjects = useMemo(() => dedupeUniqueSourceProjects(projects), [projects]);

  const filteredProjects = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    const list = projects.filter((proj) => {
      if (libraryModeFilter !== 'all' && (proj.videoMode || 'standard') !== libraryModeFilter) {
        return false;
      }
      if (!q) return true;
      return proj.originalName.toLowerCase().includes(q);
    });

    const sorted = [...list];
    if (librarySort === 'most-clips') {
      sorted.sort((a, b) => (b.clips?.length || 0) - (a.clips?.length || 0));
    } else if (librarySort === 'longest') {
      sorted.sort((a, b) => (b.duration || 0) - (a.duration || 0));
    } else {
      sorted.sort((a, b) => {
        const ta = Date.parse(a.analyzedAt || a.createdAt || '') || 0;
        const tb = Date.parse(b.analyzedAt || b.createdAt || '') || 0;
        return tb - ta;
      });
    }
    return sorted;
  }, [projects, libraryQuery, libraryModeFilter, librarySort]);

  const visibleVideoCards = useMemo(() => {
    const isFiltering = Boolean(libraryQuery.trim()) || libraryModeFilter !== 'all';
    if (showAllVideos || isFiltering) return filteredProjects;
    return filteredProjects.slice(0, 4);
  }, [filteredProjects, showAllVideos, libraryQuery, libraryModeFilter]);

  const recentProjectsSorted = useMemo(() => {
    const sorted = [...projects].sort((a, b) => {
      const ta = Date.parse(a.analyzedAt || a.createdAt || '') || 0;
      const tb = Date.parse(b.analyzedAt || b.createdAt || '') || 0;
      return tb - ta;
    });
    return showAllRecent ? sorted : sorted.slice(0, 3);
  }, [projects, showAllRecent]);

  const totalClipsCount = useMemo(
    () => projects.reduce((sum, p) => sum + (p.clips?.length || 0), 0),
    [projects]
  );

  const activeStudioProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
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

  const openPreferencesPanel = () => {
    setPreferencesOpen(true);
    window.setTimeout(() => {
      preferencesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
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

  const activeModeLabel =
    (settings.videoMode || 'standard') === 'streamer'
      ? 'Streamer / Reaction'
      : (settings.videoMode || 'standard') === 'gaming-hook'
      ? 'Gaming Hook'
      : 'Voiceover / Reels';

  const activeAiModeLabel =
    aiMode === 'offline'
      ? 'Offline'
      : aiMode === 'ai_hunt'
      ? 'AI Hunt'
      : aiMode === 'free_only'
      ? 'Free Only'
      : aiMode === 'pro'
      ? 'Pro'
      : aiMode === 'resilient'
      ? 'Smart Hybrid'
      : 'Normal';

  return (
    <div className="min-h-[calc(100vh-56px)] flex bg-[#F5F8FC]">
      {/* Hidden native file input stays mounted at all times */}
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

      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className="hidden md:flex md:w-[206px] lg:w-[222px] shrink-0 flex-col justify-between border-r border-[#E3EAF1] bg-[#F5F8FC] p-3.5"
      >
        <div className="space-y-5">
          <nav className="space-y-1">
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('home')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#334155] hover:text-[#172033] hover:bg-[#FFFFFF] transition-colors cursor-pointer"
              >
                <Home className="w-4 h-4 text-[#718096]" aria-hidden="true" />
                <span>Home</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-current="page"
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-gradient-to-r from-[#1599D6] to-[#1184BA] text-white shadow-md shadow-slate-200/60 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" aria-hidden="true" />
              <span>Library</span>
            </button>

            {onNavigateTab && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateTab('quick-edit')}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#334155] hover:text-[#172033] hover:bg-[#FFFFFF] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    <Sparkles className="w-4 h-4 text-[#1599D6]" aria-hidden="true" />
                    <span>Quick Edit</span>
                  </span>
                  {quickEditProject && (
                    <span className="text-[10px] font-mono text-[#1599D6] bg-[#E5F4FC] px-1.5 py-0.5 rounded-md tabular-nums">
                      {quickEditProject.clips.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!activeStudioProject}
                  onClick={() => {
                    if (!activeStudioProject) return;
                    if (onReuseProject) {
                      onReuseProject(activeStudioProject, 'studio');
                    } else {
                      onNavigateTab('studio');
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#334155] hover:text-[#172033] hover:bg-[#FFFFFF] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    <Scissors className="w-4 h-4 text-[#718096]" aria-hidden="true" />
                    <span>Studio</span>
                  </span>
                </button>
              </>
            )}

            {onOpenAiUsageDashboard && (
              <button
                type="button"
                onClick={onOpenAiUsageDashboard}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium text-[#334155] hover:text-[#172033] hover:bg-[#FFFFFF] transition-colors cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 text-[#718096]" aria-hidden="true" />
                <span>Analytics</span>
              </button>
            )}

            <button
              type="button"
              onClick={openPreferencesPanel}
              aria-expanded={preferencesOpen}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-colors cursor-pointer ${
                preferencesOpen
                  ? 'bg-[#FFFFFF] text-[#1599D6] border border-[#B9E0F4]'
                  : 'text-[#334155] hover:text-[#172033] hover:bg-[#FFFFFF]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Settings className="w-4 h-4 text-[#718096]" aria-hidden="true" />
                <span>Settings</span>
              </span>
              {preferencesOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[#718096]" aria-hidden="true" />
              )}
            </button>
          </nav>

          {/* Additional Workspace Destinations */}
          {onNavigateTab && (
            <div className="pt-3 border-t border-[#E3EAF1] space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                Workspaces
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('podcast')}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#334155] hover:text-[#172033] hover:bg-[#FFFFFF] transition-colors cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                <span>Podcast Studio</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('exports')}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-[#334155] hover:text-[#172033] hover:bg-[#FFFFFF] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                <span>Exports</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Workspace / Account Card */}
        <div className="rounded-xl border border-[#E3EAF1] bg-gradient-to-b from-[#FFFFFF] to-[#F5F8FC] p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#E5F4FC] border border-[#B9E0F4] text-[#1599D6] flex items-center justify-center shrink-0">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#172033] truncate">
                {authUser ? authUser.name : 'Save Presets'}
              </p>
              <p className="text-[10px] text-[#718096] leading-tight">
                {authUser ? 'Settings & presets synced' : 'Keep presets & defaults'}
              </p>
            </div>
          </div>
          {authUser ? (
            <button
              type="button"
              onClick={openPreferencesPanel}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[11px] font-semibold text-[#172033] cursor-pointer transition-colors"
            >
              <span>Manage Presets</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          ) : (
            onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full ui-btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
              >
                <span>Sign In / Sync</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            )
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-7">
        <div className="max-w-[1320px] mx-auto space-y-7">
          {/* Error Alert */}
          {errorMessage && (
            <div
              role="alert"
              className="animate-ui-enter flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="min-w-0 break-words">{errorMessage}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onRetryAi && (
                    <button
                      type="button"
                      disabled={Boolean(analyzingStage)}
                      onClick={onRetryAi}
                      className="px-2.5 py-1 rounded-md bg-red-500/35 hover:bg-red-500/50 border border-red-200 text-xs font-semibold text-[#172033] whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      Retry AI
                    </button>
                  )}
                  {onOpenManualStudio && (
                    <button
                      type="button"
                      onClick={onOpenManualStudio}
                      className="px-2.5 py-1 rounded-md border border-red-200 bg-red-50 hover:bg-red-900/60 text-xs font-semibold text-red-700 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Edit Manually in Studio
                    </button>
                  )}
                  {onAiModeChange && aiMode !== 'free_only' && (
                    <button
                      type="button"
                      onClick={() => onAiModeChange('free_only')}
                      className="px-2.5 py-1 rounded-md border border-emerald-500/45 bg-emerald-50 hover:bg-emerald-900/50 text-xs font-semibold text-emerald-700 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Free Models Only
                    </button>
                  )}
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
                      className="px-2.5 py-1 rounded-md border border-red-200 bg-red-50 hover:bg-red-900/60 text-xs font-semibold text-red-700 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Offline Mode (No AI)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="text-xs font-medium text-red-700 hover:text-red-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
              {errorAttempts && errorAttempts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-red-200">
                  {errorAttempts.map((a, idx) => (
                    <span
                      key={`${a.provider}-${a.model}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] text-red-700"
                    >
                      <strong className="uppercase">{a.provider}</strong>
                      <span className="text-red-700">{a.model}</span>
                      <span>— {a.error || `HTTP ${a.status || 'error'}`}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {reuseNotice && (
            <div
              role="status"
              className="animate-ui-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
            >
              <span className="font-medium">{reuseNotice.text}</span>
              {onDismissReuseNotice && (
                <button
                  type="button"
                  onClick={onDismissReuseNotice}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {/* Hero Dropzone Banner */}
          <section
            onDragEnter={handleDragEnter}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            aria-label="Upload video hero"
            className={`relative rounded-2xl border transition-all overflow-hidden p-5 sm:p-7 lg:px-9 lg:py-8 ${
              isDragging
                ? 'border-[#1599D6] bg-[#E5F4FC] ring-2 ring-[#1599D6]/35'
                : 'border-[#E3EAF1] bg-gradient-to-br from-[#FFFFFF] via-[#F5F8FC] to-[#F5F8FC]'
            }`}
          >
            {/* Subtle ambient right sky-blue radial accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 w-96 h-96 rounded-full bg-[#E5F4FC] blur-3xl"
            />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex-1 space-y-3.5 max-w-2xl">
                <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#172033] leading-[1.12] [text-wrap:balance]">
                  Turn long videos into{' '}
                  <span className="text-[#1599D6]">viral clips.</span>
                </h1>
                <p className="text-sm sm:text-[15px] text-[#718096] max-w-xl leading-relaxed">
                  Upload, edit and export ready-to-share clips in minutes with AI. Supports MP4,
                  MOV, WebM, and MKV.
                </p>

                {uploadProgress?.active ? (
                  <div className="pt-2 max-w-md space-y-2.5 rounded-xl border border-[#B9E0F4] bg-[#F5F8FC]/90 p-4">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-medium text-[#172033] truncate max-w-[260px]">
                        Uploading {uploadProgress.fileName}
                      </span>
                      <span className="font-mono text-xs text-[#1599D6] font-semibold tabular-nums">
                        {uploadProgress.percent}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F0F5FA] overflow-hidden">
                      <div
                        className="h-full bg-[#1599D6] transition-all duration-150"
                        style={{ width: `${uploadProgress.percent}%` }}
                      />
                    </div>
                    <p className="text-xs font-mono text-[#718096] tabular-nums">
                      {formatBytes(uploadProgress.loadedBytes)} /{' '}
                      {formatBytes(uploadProgress.totalBytes)}
                      {uploadProgress.speedBps && uploadProgress.speedBps > 0
                        ? ` · ${(uploadProgress.speedBps / (1024 * 1024)).toFixed(1)} MB/s`
                        : ''}
                    </p>
                  </div>
                ) : analyzingStage ? (
                  <div className="pt-2 max-w-md space-y-2.5 rounded-xl border border-[#B9E0F4] bg-[#F5F8FC]/90 p-4">
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="w-4 h-4 text-[#1599D6] animate-pulse shrink-0" />
                      <span className="text-sm font-semibold text-[#172033]">{analyzingStage}</span>
                    </div>
                    <p className="text-xs text-[#718096]">
                      Analyzing speech cadence, hooks, framing, and beat-by-beat captions
                    </p>
                    <div className="h-1.5 w-full rounded-full bg-[#F0F5FA] overflow-hidden">
                      <div className="h-full w-2/3 bg-[#1599D6] rounded-full animate-pulse" />
                    </div>
                  </div>
                ) : (
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => fileInputRef.current?.click()}
                      className="ui-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>Upload Video</span>
                    </button>

                    {onNavigateTab && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onNavigateTab('ai-edit')}
                        className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#B9E0F4] bg-[#E5F4FC] text-[#1599D6] hover:bg-[#D4ECFA] text-sm font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>AI Edit</span>
                      </button>
                    )}

                    <span className="hidden sm:inline-block h-5 w-px bg-[#E3EAF1]" aria-hidden="true" />
                    <span className="text-xs font-medium text-[#334155]">
                      {isDragging ? 'Drop video file to upload' : 'or drag and drop'}
                    </span>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onLoadSample}
                      className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                      <span>{sampleLoading ? 'Creating Sample...' : 'Try Sample Video'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Right visual accent badges */}
              <div className="hidden lg:flex items-center gap-4 shrink-0">
                <div className="w-32 h-24 rounded-2xl bg-[#1599D6] border border-[#1599D6] flex flex-col items-center justify-center gap-1.5 shadow-md -rotate-3">
                  <Clapperboard className="w-8 h-8 text-white" aria-hidden="true" />
                  <span className="text-[10px] font-semibold tracking-wide text-white uppercase">
                    {activeModeLabel}
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF]/90 text-xs font-medium text-[#172033]">
                    <Zap className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                    <span>Auto Edit</span>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF]/90 text-xs font-medium text-[#172033]">
                    <Captions className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                    <span>Captions</span>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF]/90 text-xs font-medium text-[#172033]">
                    <Sparkles className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                    <span>Export Fast</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Instant Reuse Strip when already uploaded videos exist */}
            {(uniqueProjects.length > 0 || restorableVaultEntries.length > 0) && !isBusy && (
              <div className="relative z-10 mt-5 pt-4 border-t border-[#E3EAF1] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#172033]">
                    Use Already Uploaded Video (No Re-upload)
                  </span>
                  <a
                    href="#uploaded-library"
                    className="text-[11px] font-medium text-[#1599D6] hover:text-[#1184BA] underline underline-offset-2"
                  >
                    View all ({projects.length + restorableVaultEntries.length})
                  </a>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {uniqueProjects.slice(0, 4).map((proj) => (
                    <div
                      key={`quick_${proj.id}`}
                      className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC]/90 px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#172033] truncate">
                          {proj.originalName}
                        </p>
                        <p className="text-[10px] font-mono text-[#718096] tabular-nums">
                          {formatDurationLabel(proj.duration)} · {proj.clips.length}{' '}
                          {proj.clips.length === 1 ? 'clip' : 'clips'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectProject(proj)}
                          className="ui-btn-primary px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                        >
                          Use
                        </button>
                        {onReuseProject && (
                          <button
                            type="button"
                            title="Create fresh clips using your current Workflow & Settings without re-uploading"
                            onClick={() => onReuseProject(proj, 'new-clips')}
                            className="ui-btn-secondary px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
                          >
                            New Clips
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {uniqueProjects.length < 4 &&
                    restorableVaultEntries.slice(0, 4 - uniqueProjects.length).map((entry) => (
                      <div
                        key={`quick_vault_${entry.cacheKey}`}
                        className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC]/90 px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#172033] truncate">
                            {entry.originalName}
                          </p>
                          <p className="text-[10px] font-mono text-[#718096] tabular-nums">
                            Saved in browser · {formatBytes(entry.sizeBytes)}
                          </p>
                        </div>
                        {onRestoreVaultEntry && (
                          <button
                            type="button"
                            onClick={() => onRestoreVaultEntry(entry, 'studio')}
                            className="ui-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            Recover from This Device
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}
          </section>

          {/* Compact Preferences Summary Bar + Full Expandable Clipping Workbench */}
          <section
            id="library-preferences"
            ref={preferencesSectionRef}
            className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] overflow-hidden"
          >
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172033]">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                  <span>Workflow:</span>
                </span>
                <div className="inline-flex flex-wrap items-center rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'standard', label: 'Voiceover / Reels', icon: Mic },
                      { id: 'streamer', label: 'Streamer', icon: Tv },
                      { id: 'gaming-hook', label: 'Gaming Hook', icon: Gamepad2 },
                    ] as Array<{ id: VideoMode; label: string; icon: typeof Mic }>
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
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-all ${
                          active
                            ? 'bg-[#1599D6] text-white font-semibold'
                            : 'text-[#718096] hover:text-[#172033]'
                        }`}
                      >
                        <Icon className="w-3 h-3" aria-hidden="true" />
                        <span>{modeOpt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Aspect Pills */}
                <div className="hidden sm:inline-flex items-center rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-0.5 gap-0.5">
                  {(['9:16', '1:1', '16:9'] as AspectRatio[]).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onSettingsChange({ ...settings, aspectRatio: ratio })}
                      className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold cursor-pointer transition-all ${
                        settings.aspectRatio === ratio
                          ? 'bg-[#E5F4FC] text-[#1599D6] border border-[#B9E0F4]'
                          : 'text-[#718096] hover:text-[#172033]'
                      }`}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>

                <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-mono text-[#718096]">
                  <span>
                    {settings.minClips}–{settings.maxClips} clips
                  </span>
                  <span>·</span>
                  <span>AI: {activeAiModeLabel}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setPreferencesOpen((v) => !v)}
                aria-expanded={preferencesOpen}
                className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                <span>{preferencesOpen ? 'Hide Clipping Settings' : 'Clipping & AI Settings'}</span>
                {preferencesOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Full Preserved Preferences Workbench */}
            {preferencesOpen && (
              <div className="border-t border-[#E3EAF1] p-4 sm:p-5 bg-[#F5F8FC] grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left Workbench: Workflow + Auto-Edit Style + Skull Style Pack */}
                <div className="lg:col-span-6 space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#172033]">
                        1. Choose Workflow
                      </span>
                      <span className="text-[11px] text-[#718096]">Tailors Studio tools</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                                  modeOpt.id === 'gaming-hook'
                                    ? undefined
                                    : settings.autoEditStyle,
                              })
                            }
                            className={`ui-card-hover text-left rounded-xl border p-3 transition-all cursor-pointer flex items-start gap-2.5 ${
                              active
                                ? 'bg-[#E5F4FC] border-[#1599D6] text-slate-50'
                                : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#172033] hover:border-[#1599D6]'
                            }`}
                          >
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                active
                                  ? 'bg-[#1599D6] text-white'
                                  : 'bg-[#F0F5FA] text-[#334155] border border-[#E3EAF1]'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold leading-tight text-[#172033]">
                                {modeOpt.title}
                              </p>
                              <p className="text-[11px] mt-1 leading-snug text-[#718096]">
                                {modeOpt.desc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* AI Auto-Edit Style Preset */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#172033]">
                        2. AI Auto-Edit Style
                      </span>
                      <span className="text-[11px] text-[#718096]">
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
                                ? settings.videoMode === 'streamer' ||
                                  settings.skullFraming === 'split'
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
                                ? 'bg-[#E5F4FC] border-[#1599D6] text-slate-50'
                                : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#172033] hover:border-[#1599D6]'
                            }`}
                          >
                            <p className="text-xs font-semibold leading-tight text-[#172033]">
                              {styleOpt.label}
                            </p>
                            <p className="text-[10px] mt-1 leading-snug text-[#718096]">
                              {styleOpt.highlights.slice(0, 3).join(' · ')}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {settings.autoEditStyle === 'phonk-skull' && (
                      <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#172033]">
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
                                ? 'bg-[#1599D6] text-white border-[#1599D6]'
                                : 'bg-[#F0F5FA] text-[#718096] border-[#E3EAF1] hover:text-[#172033]'
                            }`}
                          >
                            {(settings.censorProfanity ?? true)
                              ? 'Bleep Censor ON'
                              : 'Bleep Censor OFF'}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <span className="block text-[10px] font-medium text-[#718096]">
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
                                        videoMode:
                                          fr.id === 'split' ? 'streamer' : settings.videoMode,
                                      })
                                    }
                                    className={`py-1 px-1.5 rounded-md text-[10px] font-semibold border cursor-pointer whitespace-nowrap transition-all ${
                                      cur === fr.id
                                        ? 'bg-[#1599D6] text-white border-[#1599D6]'
                                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                                    }`}
                                  >
                                    {fr.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <span className="block text-[10px] font-medium text-[#718096]">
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
                                        ? 'bg-[#1599D6] text-white border-[#1599D6]'
                                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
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

                {/* Right Workbench: Clip Timing & Format + AI Mode + Studio Presets */}
                <div className="lg:col-span-6 space-y-3">
                  <CollapsibleToolGroup
                    title="Clip Timing & Format"
                    summary={`${settings.aspectRatio} · ${settings.minClips}–${settings.maxClips} clips`}
                    subtitle="Length bounds, aspect ratio, clip count, and focus keywords"
                    tooltip="Configure target duration, min/max clip length, default aspect ratio, and focus keywords"
                    icon={Clock}
                    defaultOpen={true}
                  >
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#334155]">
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
                                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-medium text-[#334155]">Minimum Clip Length</label>
                        <span className="font-mono text-[#1599D6] font-semibold tabular-nums">
                          {settings.minDuration === 0
                            ? 'Auto'
                            : `${settings.minDuration}s min${
                                ![0, 5, 7, 10, 15, 20, 30].includes(settings.minDuration)
                                  ? ' (Custom)'
                                  : ''
                              }`}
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
                                const nextMax =
                                  curMax > 0 && opt.value > curMax ? opt.value : curMax;
                                onSettingsChange({
                                  ...settings,
                                  minDuration: opt.value,
                                  maxDuration: nextMax,
                                });
                              }}
                              className={`px-2 py-1.5 rounded-lg text-xs font-mono text-center transition-all cursor-pointer tabular-nums border ${
                                active
                                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <label
                          htmlFor="custom-min-duration-input"
                          className="text-[11px] text-[#718096] shrink-0"
                        >
                          Custom min:
                        </label>
                        <div className="relative flex-1 max-w-[140px]">
                          <input
                            id="custom-min-duration-input"
                            type="number"
                            min={0}
                            max={300}
                            step={1}
                            value={settings.minDuration === 0 ? '' : settings.minDuration}
                            placeholder="0 (Auto)"
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed =
                                raw === '' ? 0 : Math.max(0, Math.min(300, Math.round(Number(raw) || 0)));
                              const curMax = settings.maxDuration || 0;
                              const nextMax =
                                curMax > 0 && parsed > curMax ? parsed : curMax;
                              onSettingsChange({
                                ...settings,
                                minDuration: parsed,
                                maxDuration: nextMax,
                              });
                            }}
                            className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] pl-2.5 pr-7 py-1 text-xs font-mono text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6] tabular-nums"
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#718096]">
                            s
                          </span>
                        </div>
                        <span className="text-[10px] text-[#718096]">0–300 sec (0 = Auto)</span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-medium text-[#334155]">Maximum Clip Length</label>
                        <span className="font-mono text-[#1599D6] font-semibold tabular-nums">
                          {(settings.maxDuration || 0) === 0
                            ? 'Auto'
                            : `${settings.maxDuration}s max${
                                ![0, 17, 25, 30, 45, 60, 90].includes(settings.maxDuration || 0)
                                  ? ' (Custom)'
                                  : ''
                              }`}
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
                              className={`px-2 py-1.5 rounded-lg text-xs font-mono text-center transition-all cursor-pointer tabular-nums border ${
                                active
                                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <label
                          htmlFor="custom-max-duration-input"
                          className="text-[11px] text-[#718096] shrink-0"
                        >
                          Custom max:
                        </label>
                        <div className="relative flex-1 max-w-[140px]">
                          <input
                            id="custom-max-duration-input"
                            type="number"
                            min={0}
                            max={600}
                            step={1}
                            value={(settings.maxDuration || 0) === 0 ? '' : settings.maxDuration}
                            placeholder="0 (Auto)"
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed =
                                raw === '' ? 0 : Math.max(0, Math.min(600, Math.round(Number(raw) || 0)));
                              const nextMin =
                                parsed > 0 && settings.minDuration > parsed
                                  ? parsed
                                  : settings.minDuration;
                              onSettingsChange({
                                ...settings,
                                minDuration: nextMin,
                                maxDuration: parsed,
                              });
                            }}
                            className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] pl-2.5 pr-7 py-1 text-xs font-mono text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6] tabular-nums"
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#718096]">
                            s
                          </span>
                        </div>
                        <span className="text-[10px] text-[#718096]">0–600 sec (0 = Auto)</span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#334155]">
                        Default Aspect Ratio
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {aspectOptions.map((opt) => {
                          const active = settings.aspectRatio === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                onSettingsChange({ ...settings, aspectRatio: opt.id })
                              }
                              className={`px-2.5 py-2 rounded-lg text-xs font-medium text-center transition-all cursor-pointer whitespace-nowrap truncate border ${
                                active
                                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 pt-1">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label htmlFor="min-clips-range" className="font-medium text-[#334155]">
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
                          className="w-full accent-[#1599D6] cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label htmlFor="max-clips-range" className="font-medium text-[#334155]">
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
                          className="w-full accent-[#1599D6] cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="focus-topic" className="block text-xs font-medium text-[#334155]">
                        Focus Keywords (optional)
                      </label>
                      <input
                        id="focus-topic"
                        type="text"
                        value={settings.focusTopic}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, focusTopic: e.target.value })
                        }
                        placeholder="e.g. pricing mistakes, product demo, funny stories"
                        className="w-full rounded-lg border border-[#E3EAF1] bg-[#F0F5FA] px-3 py-2 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
                      />
                    </div>
                  </CollapsibleToolGroup>

                  {(onAiModeChange || onAiModelChange) && (
                    <CollapsibleToolGroup
                      title="AI Mode & Model Routing"
                      summary={activeAiModeLabel}
                      subtitle="Intelligent hybrid routing across Gemini, Groq & OpenAI"
                      tooltip="Configure AI execution mode, model selection, quota probing, and usage dashboard"
                      icon={Cpu}
                      defaultOpen={true}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#334155]">Execution Mode</span>
                        {aiMode === 'offline' ? (
                          <span className="text-[11px] font-mono text-[#718096]">
                            Offline · Zero AI Calls
                          </span>
                        ) : (
                          aiProviderStatus && (
                            <span className="text-[11px] font-mono text-[#718096]">
                              {aiProviderStatus.hasGeminiKey ||
                              aiProviderStatus.hasOpenAiKey ||
                              aiProviderStatus.hasGroqKey ||
                              aiProviderStatus.hasOpenRouterKey
                                ? `${[
                                    aiProviderStatus.hasGeminiKey ? 'Gemini' : null,
                                    aiProviderStatus.hasOpenAiKey ? 'OpenAI' : null,
                                    aiProviderStatus.hasGroqKey ? 'Groq' : null,
                                    aiProviderStatus.hasOpenRouterKey ? 'OpenRouter' : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' + ')} Ready`
                                : 'No Key Configured'}
                            </span>
                          )
                        )}
                      </div>

                      {onAiModeChange && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {(
                            [
                              {
                                id: 'normal',
                                title: 'AUTO – Best',
                                desc: 'Best healthy compatible model',
                                icon: Cpu,
                              },
                              {
                                id: 'ai_hunt',
                                title: 'AI Hunt',
                                desc: 'Researches & ranks best model',
                                icon: Brain,
                              },
                              {
                                id: 'free_only',
                                title: 'Free Only',
                                desc: 'Verified $0 OpenRouter models',
                                icon: ShieldCheck,
                              },
                              {
                                id: 'pro',
                                title: 'Pro Mode',
                                desc: 'Flagship models & deep frames',
                                icon: Crown,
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
                                    ? 'bg-[#E5F4FC] border-[#1599D6] text-slate-50'
                                    : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#172033] hover:border-[#1599D6]'
                                }`}
                              >
                                <div className="flex items-center gap-1.5">
                                  <ModeIcon
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      active ? 'text-[#1599D6]' : 'text-[#718096]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span className="text-[11px] font-semibold leading-none">
                                    {opt.title}
                                  </span>
                                </div>
                                <p className="text-[10px] mt-1 leading-tight text-[#718096]">
                                  {opt.desc}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {aiMode === 'offline' ? (
                        <div className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2.5 text-[11px] text-[#334155] leading-relaxed">
                          <span className="font-semibold text-[#172033]">
                            Offline Editing Active:
                          </span>{' '}
                          No AI API models will be called. Videos are segmented locally via FFmpeg
                          speech intervals, and you can trim, reframe, add captions/hook text/SFX,
                          and export MP4s completely offline.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5">
                            <div className="min-w-0 text-[11px]">
                              <span className="text-[#718096]">
                                {aiMode === 'ai_hunt'
                                  ? 'AI Hunt pick: '
                                  : aiMode === 'pro'
                                  ? 'Pro target: '
                                  : aiMode === 'resilient'
                                  ? 'Hybrid target: '
                                  : 'Best non-limited: '}
                              </span>
                              <span className="font-mono font-semibold text-[#172033] truncate">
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
                                  className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  <Activity className="w-3 h-3 text-[#1599D6]" aria-hidden="true" />
                                  <span>Usage</span>
                                </button>
                              )}
                              {onProbeModels && (
                                <button
                                  type="button"
                                  disabled={probingModels}
                                  onClick={onProbeModels}
                                  className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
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
                                      ? 'text-emerald-700'
                                      : status === 'limit_hit'
                                      ? 'text-red-700'
                                      : status === 'overloaded'
                                      ? 'text-amber-700'
                                      : 'text-[#718096]';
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
                                      className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-[#E3EAF1] bg-[#F5F8FC]"
                                    >
                                      <span className="truncate text-[#172033]">{m.label}</span>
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
                              className="w-full rounded-lg border border-[#E3EAF1] bg-[#F0F5FA] px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6] cursor-pointer"
                            >
                              <option value="auto">
                                {aiMode === 'ai_hunt'
                                  ? 'Auto (AI Hunt — Researched & Learned Best Models)'
                                  : aiMode === 'pro' || aiMode === 'best_quality'
                                  ? 'Auto (Best Quality Compatible Models First)'
                                  : aiMode === 'free_only'
                                  ? 'Auto (Free Models Only — Rate Limits Apply)'
                                  : aiMode === 'cheapest'
                                  ? 'Auto (Cheapest Compatible Model)'
                                  : aiMode === 'fastest'
                                  ? 'Auto (Fastest Compatible Model)'
                                  : aiMode === 'resilient'
                                  ? 'Auto (Smart Hybrid — Cross-Provider + Spike Shield)'
                                  : 'AUTO – Best Model'}
                              </option>
                              {(['gemini', 'openai', 'groq', 'openrouter'] as const).map((providerKey) => {
                                const providerModels = aiModels.filter(
                                  (m) => m.provider === providerKey
                                );
                                if (providerModels.length === 0) return null;
                                const groupLabel =
                                  providerKey === 'gemini'
                                    ? 'Gemini API'
                                    : providerKey === 'openai'
                                    ? 'OpenAI'
                                    : providerKey === 'openrouter'
                                    ? 'OpenRouter'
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
                      resolveUnifiedPresetById(selectedPresetId, savedPresets)?.name ||
                      (autoAnalyze ? 'Auto-Analyze ON' : 'Manual Clip')
                    }
                    subtitle="Built-in & JSON presets, auto-subtitles, hook text & AI SFX toggles"
                    tooltip="Apply a portable Studio preset and configure automatic clip detection, captions, and SFX"
                    icon={Layers}
                    defaultOpen={true}
                  >
                    <div className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="upload-saved-preset"
                          className="block text-xs font-semibold text-[#172033]"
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
                                {selectedPresetId &&
                                savedPresets.some((p) => p.id === selectedPresetId)
                                  ? 'Export'
                                  : `Export All (${savedPresets.length})`}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {onSelectPresetId && (() => {
                        const allPresets = listAllAvailablePresets(savedPresets);
                        const builtIns = allPresets.filter((p) => p.isBuiltIn);
                        const customs = allPresets.filter((p) => !p.isBuiltIn);
                        return (
                          <select
                            id="upload-saved-preset"
                            value={selectedPresetId}
                            onChange={(e) => onSelectPresetId(e.target.value)}
                            className="w-full rounded-lg border border-[#E3EAF1] bg-[#F0F5FA] px-3 py-2 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6] cursor-pointer"
                          >
                            <option value="">Default — No preset override</option>
                            {builtIns.length > 0 && (
                              <optgroup label="Built-In Presets">
                                {builtIns.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({p.tags.join(' · ')})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {customs.length > 0 && (
                              <optgroup label="Saved Custom Presets">
                                {customs.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({describePresetSettings(p.settings)})
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        );
                      })()}

                      {(() => {
                        const activeUnified = resolveUnifiedPresetById(selectedPresetId, savedPresets);
                        if (!activeUnified) return null;
                        const reqs = detectPresetRequirements(activeUnified);
                        return (
                          <div className="flex flex-wrap gap-1 pt-0.5 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-[#E5F4FC] text-[#1599D6] font-medium">
                              {activeUnified.settings.aspectRatio}
                            </span>
                            {reqs.requiresSplitScreen && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E5F4FC] text-[#1599D6] font-medium">
                                Split-Screen
                              </span>
                            )}
                            {reqs.requiresFacecamDetection && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E5F4FC] text-[#1599D6] font-medium">
                                Auto Facecam Detect
                              </span>
                            )}
                            {reqs.requiresContinuousOnScreenText && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                                Continuous Text
                              </span>
                            )}
                            {reqs.hasEffects && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E5F4FC] text-[#1599D6] font-medium">
                                Effects
                              </span>
                            )}
                            {reqs.hasSfx && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-medium">
                                SFX
                              </span>
                            )}
                            {reqs.hasSignature && (
                              <span className="px-1.5 py-0.5 rounded bg-pink-500/20 text-pink-200 font-medium">
                                Signature
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {presetNotice && (
                        <p
                          role={presetNotice.type === 'error' ? 'alert' : 'status'}
                          className={`text-[11px] font-medium ${
                            presetNotice.type === 'error' ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {presetNotice.text}
                        </p>
                      )}

                      <p className="text-[11px] text-[#718096]">
                        {resolveUnifiedPresetById(selectedPresetId, savedPresets)
                          ? 'AI clip detection and generated clips will automatically follow this preset configuration.'
                          : 'Upload an exported .klipcut-preset.json file to apply your Studio setup on any device.'}
                      </p>
                    </div>

                    <div className="divide-y divide-[#E3EAF1] border border-[#E3EAF1] rounded-lg bg-[#F5F8FC]">
                      <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
                        <div>
                          <span className="block text-xs font-medium text-[#172033]">
                            {aiMode === 'offline'
                              ? 'Auto-segment clips locally (Offline)'
                              : 'Auto-detect viral clips with AI'}
                          </span>
                          <span className="block text-[11px] text-[#718096]">
                            {aiMode === 'offline'
                              ? 'Splits video using local audio speech peaks without AI calls'
                              : 'Turn off for instant upload & manual clipping'}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={autoAnalyze}
                          onChange={(e) => onAutoAnalyzeChange(e.target.checked)}
                          className="h-4 w-4 accent-[#1599D6] rounded cursor-pointer"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
                        <div>
                          <span className="block text-xs font-medium text-[#172033]">
                            Auto-add Subtitles, Hook Text &amp; Color
                          </span>
                          <span className="block text-[11px] text-[#718096]">
                            Clips arrive styled and toggleable in Studio
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={settings.autoApplyAiEdits !== false}
                          onChange={(e) =>
                            onSettingsChange({
                              ...settings,
                              autoApplyAiEdits: e.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-[#1599D6] rounded cursor-pointer"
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
                          <span className="block text-xs font-medium text-[#172033]">
                            Auto-place AI SFX on clips
                          </span>
                          <span className="block text-[11px] text-[#718096]">
                            Adds impact &amp; meme SFX at key punchlines
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          disabled={settings.autoApplyAiEdits === false}
                          checked={
                            settings.autoApplyAiEdits !== false && settings.autoSfx !== false
                          }
                          onChange={(e) =>
                            onSettingsChange({ ...settings, autoSfx: e.target.checked })
                          }
                          className="h-4 w-4 accent-[#1599D6] rounded cursor-pointer disabled:cursor-not-allowed"
                        />
                      </label>
                    </div>
                  </CollapsibleToolGroup>
                </div>
              </div>
            )}
          </section>

          {/* SECTION: YOUR VIDEOS */}
          <section id="uploaded-library" className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#E5F4FC] border border-[#B9E0F4] text-[#1599D6] flex items-center justify-center shrink-0">
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                </span>
                <h2 className="text-lg font-bold tracking-tight text-[#172033]">Your Videos</h2>
                <span className="text-xs font-mono text-[#718096] tabular-nums">
                  ({projects.length} {projects.length === 1 ? 'video' : 'videos'} · {totalClipsCount}{' '}
                  {totalClipsCount === 1 ? 'clip' : 'clips'})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {projects.length > 0 && (
                  <>
                    <div className="relative flex-1 sm:w-48 sm:flex-initial">
                      <Search
                        className="w-3.5 h-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={libraryQuery}
                        onChange={(e) => setLibraryQuery(e.target.value)}
                        placeholder="Search videos..."
                        aria-label="Search uploaded videos"
                        className="w-full h-8 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] pl-8 pr-7 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
                      />
                      {libraryQuery && (
                        <button
                          type="button"
                          onClick={() => setLibraryQuery('')}
                          title="Clear search"
                          aria-label="Clear video search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#718096] hover:text-[#172033] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="inline-flex rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-0.5">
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
                              ? 'bg-[#1599D6] text-white'
                              : 'text-[#718096] hover:text-[#172033]'
                          }`}
                        >
                          {modeOpt.label}
                        </button>
                      ))}
                    </div>

                    <select
                      aria-label="Sort videos"
                      value={librarySort}
                      onChange={(e) => setLibrarySort(e.target.value as VideoSortOrder)}
                      className="h-8 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6] cursor-pointer"
                    >
                      <option value="newest">Newest</option>
                      <option value="most-clips">Most Clips</option>
                      <option value="longest">Longest</option>
                    </select>
                  </>
                )}

                {filteredProjects.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllVideos((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1599D6] hover:text-[#1184BA] cursor-pointer whitespace-nowrap px-2 py-1"
                  >
                    <span>
                      {showAllVideos ? 'Show Top 4' : `View All (${filteredProjects.length})`}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* On-Device Local Video Vault Storage Bar */}
            {localVaultStatus && (() => {
              const clearableEntries = getClearableVaultEntries(localVaultEntries);
              const clearableBytes = clearableEntries.reduce(
                (sum, e) => sum + Math.max(0, e.sizeBytes || 0),
                0
              );
              const budgetBytes = Math.max(1, localVaultStatus.softBudgetBytes);
              const usedPct = Math.min(
                100,
                Math.round((localVaultStatus.vaultBytesUsed / budgetBytes) * 100)
              );
              const browserFreeBytes =
                localVaultStatus.browserQuotaBytes > 0
                  ? Math.max(
                      0,
                      localVaultStatus.browserQuotaBytes - localVaultStatus.browserUsageBytes
                    )
                  : 0;
              return (
                <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] px-4 py-3 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#E5F4FC] border border-[#B9E0F4] flex items-center justify-center shrink-0">
                        <HardDrive className="w-4 h-4 text-[#1599D6]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-xs font-semibold text-[#172033]">
                            On-Device Video Vault
                          </h3>
                          <span className="px-1.5 py-0.5 rounded bg-[#F0F5FA] border border-[#E3EAF1] text-[10px] font-medium text-[#1599D6]">
                            {localVaultStatus.opfsAvailable ? 'OPFS Streaming' : 'Browser DB'}
                          </span>
                          {localVaultStatus.persisted ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700">
                              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                              <span>Protected</span>
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-medium text-amber-700">
                              Standard Mode
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-[#718096] tabular-nums mt-0.5">
                          {formatBytes(localVaultStatus.vaultBytesUsed)} /{' '}
                          {formatBytes(localVaultStatus.softBudgetBytes)} target
                          {` · ${localVaultStatus.entryCount} saved`}
                          {localVaultStatus.pinnedCount > 0
                            ? ` (${localVaultStatus.pinnedCount} pinned)`
                            : ''}
                          {browserFreeBytes > 0
                            ? ` · ${formatBytes(browserFreeBytes)} disk free`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!localVaultStatus.persisted && onProtectVaultStorage && (
                        <button
                          type="button"
                          onClick={onProtectVaultStorage}
                          className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold text-emerald-700 hover:text-[#172033] cursor-pointer"
                          title="Ask browser to keep saved videos permanently without auto-cleanup"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                          <span>Protect Storage</span>
                        </button>
                      )}
                      {clearableEntries.length > 0 && onClearUnusedVaultEntries && (
                        <button
                          type="button"
                          onClick={onClearUnusedVaultEntries}
                          className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold text-[#334155] hover:text-red-800 cursor-pointer"
                          title={`Delete ${clearableEntries.length} unpinned cached video(s) to free ${formatBytes(clearableBytes)}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            Clear Unpinned ({formatBytes(clearableBytes)})
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-[#F5F8FC] overflow-hidden border border-[#E3EAF1]">
                    <div
                      className={`h-full transition-all duration-300 ${
                        usedPct >= 90
                          ? 'bg-amber-500'
                          : 'bg-gradient-to-r from-[#1599D6] to-sky-400'
                      }`}
                      style={{ width: `${Math.max(localVaultStatus.vaultBytesUsed > 0 ? 2 : 0, usedPct)}%` }}
                    />
                  </div>

                  {vaultSaveProgress && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#1599D6]">
                      <span className="truncate">
                        Saving "{vaultSaveProgress.fileName}" locally...
                      </span>
                      <span className="font-mono font-semibold tabular-nums shrink-0">
                        {vaultSaveProgress.percent}%
                      </span>
                    </div>
                  )}

                  {vaultNotice && (
                    <div
                      className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] ${
                        vaultNotice.tone === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : vaultNotice.tone === 'warning'
                          ? 'border-amber-200 bg-amber-50 text-amber-700'
                          : 'border-[#E3EAF1] bg-[#FFFFFF] text-[#172033]'
                      }`}
                    >
                      <span>{vaultNotice.text}</span>
                      {onDismissVaultNotice && (
                        <button
                          type="button"
                          onClick={onDismissVaultNotice}
                          aria-label="Dismiss storage notice"
                          className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {projects.length === 0 && restorableVaultEntries.length === 0 ? (
              <div className="rounded-2xl border border-[#E3EAF1] bg-[#FFFFFF] px-6 py-10 text-center space-y-2.5">
                <Film className="w-8 h-8 text-[#1599D6] mx-auto" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#172033]">No videos uploaded yet</p>
                <p className="text-xs text-[#718096] max-w-md mx-auto">
                  Upload a video above or click Try Sample Video to detect viral clips and open Studio.
                </p>
              </div>
            ) : projects.length > 0 && filteredProjects.length === 0 ? (
              <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] px-6 py-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#172033]">No matching videos found</p>
                <p className="text-xs text-[#718096]">
                  Clear your search query or workflow filter to view all {projects.length} videos.
                </p>
              </div>
            ) : (
              projects.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {visibleVideoCards.map((proj) => {
                    const isSelected = proj.id === activeProjectId;
                    const vaultMatch = findMatchingVaultEntry(proj, localVaultEntries);
                    const cachedLocally = Boolean(vaultMatch);
                    const menuOpen = openMenuProjectId === proj.id;
                    const modeText =
                      proj.videoMode === 'streamer'
                        ? 'Streamer'
                        : proj.videoMode === 'gaming-hook'
                        ? 'Hook'
                        : 'Voiceover';

                    return (
                      <div
                        key={proj.id}
                        className={`ui-card-hover group relative rounded-xl border bg-[#FFFFFF] overflow-hidden flex flex-col transition-all ${
                          isSelected
                            ? 'border-[#1599D6] ring-1 ring-[#1599D6]/35'
                            : 'border-[#E3EAF1] hover:border-[#1599D6]'
                        }`}
                      >
                        {/* Thumbnail */}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onSelectProject(proj)}
                          className="relative aspect-video w-full bg-[#F5F8FC] overflow-hidden cursor-pointer disabled:cursor-not-allowed block"
                        >
                          <div className="absolute inset-0 flex items-center justify-center">
                            <Film className="w-7 h-7 text-[#1599D6]" aria-hidden="true" />
                          </div>
                          <img
                            src={apiUrl(`/api/videos/${proj.id}/thumbnail/1`)}
                            alt={`Thumbnail for ${proj.originalName}`}
                            referrerPolicy="no-referrer"
                            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 opacity-80" />

                          {cachedLocally && vaultMatch && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700">
                              {vaultMatch.pinned && <Pin className="w-2.5 h-2.5" aria-hidden="true" />}
                              <span>
                                {vaultMatch.pinned
                                  ? 'Pinned'
                                  : vaultMatch.storageBackend === 'opfs'
                                  ? 'OPFS Saved'
                                  : 'Cached'}
                              </span>
                            </span>
                          )}

                          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono font-semibold text-slate-100 tabular-nums">
                            {formatDurationLabel(proj.duration)}
                          </span>

                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <span className="w-10 h-10 rounded-full bg-[#1599D6] text-white flex items-center justify-center shadow-lg">
                              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                            </span>
                          </div>
                        </button>

                        {/* Body */}
                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p
                                title={proj.originalName}
                                className="text-sm font-semibold text-slate-50 truncate leading-snug"
                              >
                                {proj.originalName}
                              </p>
                              <p className="text-[11px] text-[#718096] mt-1 flex items-center gap-1.5 tabular-nums truncate">
                                <span className="font-semibold text-[#1599D6]">
                                  {proj.clips.length} {proj.clips.length === 1 ? 'clip' : 'clips'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  {proj.width}×{proj.height}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{modeText}</span>
                              </p>
                            </div>

                            <div className="relative shrink-0">
                              <button
                                type="button"
                                aria-label={`Actions for ${proj.originalName}`}
                                onClick={() =>
                                  setOpenMenuProjectId((cur) => (cur === proj.id ? null : proj.id))
                                }
                                className="p-1 rounded-md text-[#718096] hover:text-[#172033] hover:bg-[#F0F5FA] cursor-pointer transition-colors"
                              >
                                <MoreVertical className="w-4 h-4" aria-hidden="true" />
                              </button>

                              {menuOpen && (
                                <div className="absolute right-0 top-7 z-30 w-44 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] shadow-xl py-1 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuProjectId(null);
                                      if (onReuseProject) {
                                        onReuseProject(proj, 'studio');
                                      } else {
                                        onSelectProject(proj);
                                      }
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-[#172033] hover:bg-[#D4ECFA] flex items-center gap-2 cursor-pointer"
                                  >
                                    <Play className="w-3.5 h-3.5 text-[#1599D6]" />
                                    <span>Open Studio</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuProjectId(null);
                                      if (onSendToQuickEdit) {
                                        onSendToQuickEdit(proj);
                                      } else {
                                        onSelectProject(proj);
                                      }
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-[#172033] hover:bg-[#D4ECFA] flex items-center gap-2 cursor-pointer"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-[#1599D6]" />
                                    <span>Send to Quick Edit</span>
                                  </button>
                                  {onReuseProject && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuProjectId(null);
                                          onReuseProject(proj, 'new-clips');
                                        }}
                                        className="w-full px-3 py-1.5 text-left text-[#172033] hover:bg-[#D4ECFA] flex items-center gap-2 cursor-pointer"
                                      >
                                        <RefreshCw className="w-3.5 h-3.5 text-[#1599D6]" />
                                        <span>New Clips</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuProjectId(null);
                                          onReuseProject(proj, 'podcast');
                                        }}
                                        className="w-full px-3 py-1.5 text-left text-[#172033] hover:bg-[#D4ECFA] flex items-center gap-2 cursor-pointer"
                                      >
                                        <Mic className="w-3.5 h-3.5 text-[#1599D6]" />
                                        <span>Podcast Studio</span>
                                      </button>
                                    </>
                                  )}
                                  {vaultMatch && onTogglePinVaultEntry && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuProjectId(null);
                                        onTogglePinVaultEntry(
                                          vaultMatch.cacheKey,
                                          !vaultMatch.pinned
                                        );
                                      }}
                                      className="w-full px-3 py-1.5 text-left text-emerald-700 hover:bg-emerald-500/15 flex items-center gap-2 cursor-pointer"
                                    >
                                      {vaultMatch.pinned ? (
                                        <>
                                          <PinOff className="w-3.5 h-3.5 text-emerald-700" />
                                          <span>Unpin Local Copy</span>
                                        </>
                                      ) : (
                                        <>
                                          <Pin className="w-3.5 h-3.5 text-emerald-700" />
                                          <span>Pin Local Copy</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuProjectId(null);
                                      onDeleteProject(proj.id);
                                    }}
                                    className="w-full px-3 py-1.5 text-left text-red-700 hover:bg-red-500/15 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete Video</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Card Action Rows */}
                          <div className="pt-2 border-t border-[#E3EAF1] space-y-1.5">
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onSelectProject(proj)}
                                className="ui-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                Open in Studio
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                title="Open this video in Quick Edit"
                                onClick={() =>
                                  onSendToQuickEdit ? onSendToQuickEdit(proj) : onSelectProject(proj)
                                }
                                className="ui-btn-secondary px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                Quick Edit
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {onOpenAiEdit && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  title="Configure and run AI clipping for this video"
                                  onClick={() => onOpenAiEdit(proj)}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#B9E0F4] bg-[#E5F4FC] px-2 py-1 text-[11px] font-semibold text-[#1599D6] hover:bg-sky-500/25 cursor-pointer whitespace-nowrap disabled:opacity-50"
                                >
                                  <Sparkles className="h-3 w-3" />
                                  AI Edit
                                </button>
                              )}
                              {onReuseProject && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  title="Generate new clips without re-uploading"
                                  onClick={() => onReuseProject(proj, 'new-clips')}
                                  className="ui-btn-secondary flex-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-50"
                                >
                                  New Clips
                                </button>
                              )}
                              {onReuseProject && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  title="Open in Podcast Studio"
                                  aria-label={`Open ${proj.originalName} in Podcast Studio`}
                                  onClick={() => onReuseProject(proj, 'podcast')}
                                  className="ui-btn-secondary p-1.5 rounded-lg border cursor-pointer disabled:opacity-50"
                                >
                                  <Mic className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                title={`Delete ${proj.originalName}`}
                                aria-label={`Delete ${proj.originalName}`}
                                onClick={() => onDeleteProject(proj.id)}
                                className="p-1.5 rounded-lg text-[#718096] hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer ml-auto"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </section>

          {/* SECTION: RECENT PROJECTS */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#E5F4FC] border border-[#B9E0F4] text-[#1599D6] flex items-center justify-center shrink-0">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <h2 className="text-lg font-bold tracking-tight text-[#172033]">Recent Projects</h2>
              </div>

              {projects.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllRecent((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1599D6] hover:text-[#1184BA] cursor-pointer whitespace-nowrap"
                >
                  <span>{showAllRecent ? 'Show Recent 3' : `View All (${projects.length})`}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* New Project Dashed Card */}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[198px] rounded-xl border-2 border-dashed border-[#E3EAF1] hover:border-[#1599D6] bg-[#F5F8FC]/80 hover:bg-[#D4ECFA] p-5 flex flex-col items-center justify-center text-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                <span className="w-11 h-11 rounded-xl bg-[#E5F4FC] border border-[#B9E0F4] text-[#1599D6] flex items-center justify-center">
                  <Clapperboard className="w-5 h-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-semibold text-[#172033]">New Project</p>
                <p className="text-xs text-[#718096]">Start editing now</p>
              </button>

              {recentProjectsSorted.map((proj) => {
                const isSelected = proj.id === activeProjectId;
                return (
                  <div
                    key={`recent_${proj.id}`}
                    className={`ui-card-hover group rounded-xl border bg-[#FFFFFF] overflow-hidden flex flex-col transition-all ${
                      isSelected
                        ? 'border-[#1599D6] ring-1 ring-[#1599D6]/35'
                        : 'border-[#E3EAF1] hover:border-[#1599D6]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSelectProject(proj)}
                      className="relative aspect-video w-full bg-[#F5F8FC] overflow-hidden cursor-pointer disabled:cursor-not-allowed block"
                    >
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Film className="w-6 h-6 text-[#1599D6]" aria-hidden="true" />
                      </div>
                      <img
                        src={apiUrl(`/api/videos/${proj.id}/thumbnail/1`)}
                        alt={`Thumbnail for ${proj.originalName}`}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[11px] font-mono font-semibold text-slate-100 tabular-nums">
                        {formatDurationLabel(proj.duration)}
                      </span>
                    </button>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          title={proj.originalName}
                          className="text-sm font-semibold text-slate-50 truncate"
                        >
                          {proj.originalName}
                        </p>
                        <p className="text-[11px] text-[#718096] mt-1 flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-[#718096] shrink-0" aria-hidden="true" />
                          <span>{formatRelativeTimeLabel(proj.analyzedAt || proj.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(proj.sizeBytes)}</span>
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E3EAF1]">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onSelectProject(proj)}
                          className="text-xs font-semibold text-[#1599D6] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <span>Continue Editing</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </button>
                        {onReuseProject && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onReuseProject(proj, 'new-clips')}
                            className="text-[11px] font-medium text-[#718096] hover:text-[#1184BA] cursor-pointer disabled:opacity-50"
                          >
                            New Clips
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Restorable Local Browser Cache Vault */}
            {restorableVaultEntries.length > 0 && (
              <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] overflow-hidden">
                <div className="px-5 py-3 bg-[#F5F8FC] border-b border-[#E3EAF1] flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#172033]">
                      Recoverable from This Device (Server Copy Missing)
                    </h3>
                    <p className="text-[11px] text-[#718096]">
                      Only shown when the server copy is missing and a local device backup exists. Click Recover from This Device to continue editing.
                    </p>
                  </div>
                  <HardDrive className="w-4 h-4 text-[#1599D6] shrink-0" aria-hidden="true" />
                </div>
                <div className="divide-y divide-[#E3EAF1]">
                  {restorableVaultEntries.map((entry) => (
                    <div
                      key={entry.cacheKey}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#172033] truncate">
                            {entry.originalName}
                          </p>
                          <span className="px-1.5 py-0.5 rounded bg-[#F0F5FA] border border-[#E3EAF1] text-[10px] font-medium text-[#1599D6]">
                            {entry.storageBackend === 'opfs' ? 'OPFS' : 'Local'}
                          </span>
                          {entry.pinned && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700">
                              <Pin className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>Pinned</span>
                            </span>
                          )}
                          {typeof entry.savedClipCount === 'number' && entry.savedClipCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#E5F4FC] border border-[#B9E0F4] text-[10px] font-medium text-[#1599D6]">
                              {entry.savedClipCount} clip{entry.savedClipCount === 1 ? '' : 's'} saved
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-[#718096] tabular-nums">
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
                              {entry.savedClipCount ? 'Recover from This Device & Clips' : 'Recover from This Device'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onRestoreVaultEntry(entry, 'new-clips')}
                              className="ui-btn-secondary px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Recover &amp; New Clips
                            </button>
                          </>
                        )}
                        {onTogglePinVaultEntry && (
                          <button
                            type="button"
                            title={
                              entry.pinned
                                ? `Unpin ${entry.originalName}`
                                : `Pin ${entry.originalName} locally`
                            }
                            aria-label={
                              entry.pinned
                                ? `Unpin ${entry.originalName}`
                                : `Pin ${entry.originalName}`
                            }
                            onClick={() => onTogglePinVaultEntry(entry.cacheKey, !entry.pinned)}
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${
                              entry.pinned
                                ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-500/25'
                                : 'text-[#718096] hover:text-emerald-300 hover:bg-emerald-500/10'
                            }`}
                          >
                            {entry.pinned ? (
                              <PinOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Pin className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        {onRemoveVaultEntry && (
                          <button
                            type="button"
                            title={`Remove cached ${entry.originalName}`}
                            aria-label={`Remove cached ${entry.originalName}`}
                            onClick={() => onRemoveVaultEntry(entry.cacheKey)}
                            className="p-2 rounded-lg text-[#718096] hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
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
          </section>
        </div>
      </main>
    </div>
  );
}
