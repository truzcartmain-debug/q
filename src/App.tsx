/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { HomeLandingPage, LandingTemplateSelection } from './components/HomeLandingPage';
import { UploadWorkspace } from './components/UploadWorkspace';
import { QuickEditWorkspace } from './components/QuickEditWorkspace';
import { StudioWorkspace } from './components/StudioWorkspace';
import { PodcastStudioWorkspace } from './components/PodcastStudioWorkspace';
import { TranscriptView } from './components/TranscriptView';
import { ExportsView } from './components/ExportsView';
import { AuthModal } from './components/AuthModal';
import { AccountSettingsModal } from './components/AccountSettingsModal';
import { AiUsageDashboardModal } from './components/AiUsageDashboardModal';
import { AiHuntDashboard } from './components/AiHuntDashboard';
import { AiRankingsPage } from './components/AiRankingsPage';
import { TemplatesHubPage } from './components/TemplatesHubPage';
import { PublishPage } from './components/PublishPage';
import { AiHubPage } from './components/AiHubPage';
import { AiEditDrawer, type AiEditRunOptions } from './components/AiEditDrawer';
import { AiEditWorkspace } from './components/AiEditWorkspace';
import {
  AiEditStyle,
  AiExecutionMode,
  AiModelOption,
  AiProviderStatus,
  AiRewriteOption,
  AiRewriteTone,
  AnalysisSettings,
  AuthUser,
  CampaignProfile,
  ClipCandidate,
  CustomSkullAsset,
  ExportQuality,
  ExportRecord,
  HookAnalysis,
  OnScreenTextAiMode,
  OnScreenTextItem,
  SavedClipPreset,
  SavedSignatureAsset,
  SignatureConfig,
  SfxIntensity,
  SubtitleLanguage,
  UserSavedData,
  VideoMode,
  VideoProject,
  WatermarkConfig,
} from './types';
import {
  apiFetch,
  apiUrl,
  getAuthHeaders,
  safeParseJson,
  setAuthToken,
  setMediaToken,
  setSelectedAiModeHeader,
  setSelectedAiModelHeader,
} from './lib/api';
import {
  computeBackoffDelayMs,
  parseRetryAfterMs,
  shouldRetryUploadChunk,
} from './lib/httpRetry';
import {
  getPostUploadWorkspaceTab,
  resolveExplicitQuickEditProject,
} from './lib/quickEditSelection';
import {
  type AiEditStage,
  type AppHistoryState,
  type UploadSource,
  buildRouteHash,
  formatAiEditBackLabel,
  formatTabLabel,
  parseRouteFromLocation,
  resolveAiEditBackStep,
  resolvePostUploadDestination,
  shouldIgnoreHistoryState,
} from './lib/aiEditRouting';
import {
  applyPresetSettingsToClip,
  extractPresetSettingsFromClip,
  loadLocalPresets,
  loadSelectedUploadPresetId,
  mergeImportedPresets,
  mergePresetLists,
  parseImportedPresets,
  saveLocalPresets,
  saveSelectedUploadPresetId,
} from './lib/presets';
import {
  applyUnifiedPresetToClip,
  computePresetUserOverrides,
  detectPresetRequirements,
  resolveUnifiedPresetById,
} from './lib/presetWorkflow';
import {
  loadLocalSignatures,
  mergeSignatureLists,
  saveLocalSignatures,
} from './lib/signatures';
import {
  loadLocalCampaigns,
  saveLocalCampaigns,
  sanitizeCampaignProfile,
} from './lib/campaignRules';
import { DEFAULT_GAMING_HOOK_BANNER } from './lib/gamingHookBanner';
import {
  loadActiveSkullId,
  loadLocalSkullLibrary,
  mergeSkullLibraries,
  normalizeCustomSkullFile,
  saveActiveSkullId,
  saveLocalSkullLibrary,
} from './lib/skullEnding';
import {
  clearUnpinnedLocalVaultEntries,
  computeBrowserFileSignature,
  getLocalVaultFile,
  getLocalVaultStorageStatus,
  getProjectSnapshotFromVault,
  listLocalVaultEntries,
  type LocalVaultStorageStatus,
  removeLocalVaultEntry,
  removeLocalVaultForProject,
  requestPersistentVaultStorage,
  saveProjectSnapshotToVault,
  saveVideoToLocalVault,
  setLocalVaultEntryPinned,
} from './lib/localVideoVault';
import {
  type CachedLocalVideoMeta,
  findMatchingVaultEntry,
  getRestorableVaultEntries,
} from './lib/videoReuse';

function sendChunkOnce(
  uploadId: string,
  index: number,
  offset: number,
  chunk: Blob,
  onProgress: (loadedBytesInChunk: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      apiUrl(
        `/api/videos/upload/chunk?uploadId=${encodeURIComponent(uploadId)}&index=${index}&offset=${offset}`
      ),
      true
    );
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    const authHdrs = getAuthHeaders();
    for (const [k, v] of Object.entries(authHdrs)) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onProgress(Math.min(chunk.size, evt.loaded));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      let serverMsg = '';
      try {
        const parsed = JSON.parse(xhr.responseText);
        serverMsg = parsed.error || '';
      } catch {
        // non-JSON response
      }
      const err = new Error(
        serverMsg ||
          (xhr.status === 429
            ? `Upload temporarily throttled while sending part ${index + 1} (HTTP 429).`
            : `Chunk ${index + 1} failed (HTTP ${xhr.status}).`)
      ) as Error & {
        status?: number;
        retryAfterMs?: number | null;
      };
      err.status = xhr.status;
      err.retryAfterMs = parseRetryAfterMs(xhr.getResponseHeader('Retry-After'));
      reject(err);
    };

    xhr.onerror = () => {
      const err = new Error('Network error while uploading video chunk.') as Error & {
        status?: number;
        retryAfterMs?: number | null;
      };
      err.status = 0;
      err.retryAfterMs = null;
      reject(err);
    };
    xhr.send(chunk);
  });
}

async function uploadChunkWithXhr(
  uploadId: string,
  index: number,
  offset: number,
  chunk: Blob,
  onProgress: (loadedBytesInChunk: number) => void,
  onRateLimit?: (waitMs: number) => void
): Promise<void> {
  const maxAttempts = 5;
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await sendChunkOnce(uploadId, index, offset, chunk, onProgress);
      return;
    } catch (err) {
      lastErr = err;
      const typedErr = err as { status?: number; retryAfterMs?: number | null };
      const status = typedErr?.status ?? 0;
      if (!shouldRetryUploadChunk(status, attempt, maxAttempts)) {
        throw err;
      }
      const waitMs = computeBackoffDelayMs({
        attempt,
        retryAfterMs: typedErr?.retryAfterMs,
        baseDelayMs: status === 429 ? 1400 : 750,
        maxDelayMs: 15_000,
      });
      if (status === 429) {
        onRateLimit?.(waitMs);
      }
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

export default function App() {
  const initialRoute = useMemo(() => {
    if (typeof window === 'undefined') {
      return { tab: 'home' as WorkspaceTab, projectId: null, aiEditStage: 'upload' as AiEditStage };
    }
    const parsed = parseRouteFromLocation(window.location.hash, window.location.pathname);
    return {
      tab: parsed.tab || 'home',
      projectId: parsed.projectId,
      aiEditStage: parsed.aiEditStage || (parsed.projectId ? 'configure' : 'upload'),
    };
  }, []);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialRoute.tab);
  const [previousTab, setPreviousTab] = useState<WorkspaceTab | null>(null);
  const [aiEditStage, setAiEditStage] = useState<AiEditStage>(initialRoute.aiEditStage);
  const [aiEditProjectId, setAiEditProjectId] = useState<string | null>(initialRoute.projectId);
  const isHandlingPopStateRef = useRef(false);

  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [exportsList, setExportsList] = useState<ExportRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(initialRoute.projectId);
  const [quickEditProjectId, setQuickEditProjectId] = useState<string | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);

  const activeTabRef = useRef<WorkspaceTab>(activeTab);
  activeTabRef.current = activeTab;
  const previousTabRef = useRef<WorkspaceTab | null>(previousTab);
  previousTabRef.current = previousTab;
  const activeProjectIdRef = useRef<string | null>(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  const aiEditProjectIdRef = useRef<string | null>(aiEditProjectId);
  aiEditProjectIdRef.current = aiEditProjectId;
  const aiEditStageRef = useRef<AiEditStage>(aiEditStage);
  aiEditStageRef.current = aiEditStage;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Seed initial history entry so browser Back can always restore initial state cleanly
    const initialState: AppHistoryState = {
      tab: activeTabRef.current,
      projectId: activeProjectIdRef.current,
      aiEditStage: aiEditStageRef.current,
      previousTab: null,
    };
    window.history.replaceState(
      initialState,
      '',
      buildRouteHash(activeTabRef.current, {
        projectId: activeTabRef.current === 'ai-edit' ? aiEditProjectIdRef.current : null,
        aiEditStage: activeTabRef.current === 'ai-edit' ? aiEditStageRef.current : null,
      }) || window.location.pathname
    );

    const applyRouteFromBrowser = (state: unknown) => {
      isHandlingPopStateRef.current = true;
      try {
        if (shouldIgnoreHistoryState(state)) {
          setActiveTab(state.tab);
          setPreviousTab(state.previousTab ?? null);
          if (state.projectId) {
            setActiveProjectId(state.projectId);
            if (state.tab === 'ai-edit') {
              setAiEditProjectId(state.projectId);
            }
          }
          if (state.tab === 'ai-edit') {
            setAiEditStage(state.aiEditStage || (state.projectId ? 'configure' : 'upload'));
          }
          return;
        }
        const parsed = parseRouteFromLocation(window.location.hash, window.location.pathname);
        if (parsed.tab) {
          setActiveTab(parsed.tab);
          if (parsed.projectId) {
            setActiveProjectId(parsed.projectId);
            if (parsed.tab === 'ai-edit') {
              setAiEditProjectId(parsed.projectId);
            }
          }
          if (parsed.tab === 'ai-edit') {
            setAiEditStage(parsed.aiEditStage || (parsed.projectId ? 'configure' : 'upload'));
          }
        }
      } finally {
        window.setTimeout(() => {
          isHandlingPopStateRef.current = false;
        }, 0);
      }
    };

    const onPopState = (event: PopStateEvent) => {
      applyRouteFromBrowser(event.state);
    };
    const onHashChange = () => {
      applyRouteFromBrowser(window.history.state);
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const [settings, setSettings] = useState<AnalysisSettings>(() => {
    let savedModel = 'auto';
    let savedMode: AiExecutionMode = 'normal';
    try {
      const rawSaved = localStorage.getItem('klipcut_ai_model') || 'auto';
      savedModel = rawSaved.startsWith('openrouter:')
        ? 'auto'
        : rawSaved === 'gemini-3.1-flash-lite' || rawSaved === 'gemini-3.8-flash'
          ? 'gemini-3.5-flash-lite'
          : rawSaved;
      const rawMode = localStorage.getItem('klipcut_ai_mode');
      if (rawMode === 'pro' || rawMode === 'offline' || rawMode === 'resilient' || rawMode === 'normal') {
        savedMode = rawMode;
      }
    } catch {
      savedModel = 'auto';
      savedMode = 'normal';
    }
    setSelectedAiModelHeader(savedModel);
    setSelectedAiModeHeader(savedMode);
    return {
      videoMode: 'standard',
      targetDuration: 'auto',
      minDuration: 0,
      maxDuration: 0,
      minClips: 2,
      maxClips: 5,
      aspectRatio: '9:16',
      focusTopic: '',
      aiMode: savedMode,
      aiModel: savedModel,
      autoApplyAiEdits: true,
      autoSfx: true,
    };
  });
  const [aiModels, setAiModels] = useState<AiModelOption[]>([
    {
      id: 'auto',
      label: 'Auto (Best Non-Limited AI)',
      provider: 'auto',
      description: 'Auto-detects models whose limit is not hit and selects the best available one',
      supportsAudio: true,
    },
    {
      id: 'gemini-4-hydrogen',
      label: 'Gemini 4 Flash',
      provider: 'gemini',
      description: 'Fast multimodal video, audio & caption alignment via Gemini API',
      supportsAudio: true,
      tier: 'flagship',
    },
    {
      id: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash Lite',
      provider: 'gemini',
      description: 'Fast high-quota Gemini Flash Lite with multimodal vision, audio & JSON',
      supportsAudio: true,
      tier: 'fast',
    },
  ]);
  const [aiProviderStatus, setAiProviderStatus] = useState<AiProviderStatus>({
    hasGeminiKey: false,
    activeBestModel: null,
  });
  const [probingModels, setProbingModels] = useState(false);
  const [aiUsageModalOpen, setAiUsageModalOpen] = useState(false);
  const [autoAnalyze, setAutoAnalyze] = useState(false);
  const [aiEditProject, setAiEditProject] = useState<VideoProject | null>(null);
  const [aiEditOptions, setAiEditOptions] = useState<Omit<AiEditRunOptions, 'projectId'>>(() => ({
    clipCount: 4,
    minDurationSec: 18,
    maxDurationSec: 55,
    aspectRatio: '9:16',
    editStyle: 'viral-podcast',
    templateId: '',
    templateName: '',
    aiMode: settings.aiMode || 'normal',
    generateTitleDescriptionOnce: true,
    includeCaptions: true,
    includeSmartZoom: true,
    includeSfx: true,
    customPrompt: '',
  }));

  const [uploadProgress, setUploadProgress] = useState<{
    active: boolean;
    percent: number;
    loadedBytes: number;
    totalBytes: number;
    fileName: string;
    speedBps?: number;
  } | null>(null);
  const [analyzingStage, setAnalyzingStage] = useState<string | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedAnalysis, setLastFailedAnalysis] = useState<{
    projectId: string;
    settings: AnalysisSettings;
    attempts: Array<{ model: string; provider: string; ok: boolean; status?: number; errorKind?: string; error?: string }>;
  } | null>(null);
  const [reuseNotice, setReuseNotice] = useState<{ text: string; projectId: string } | null>(null);
  const [localVaultEntries, setLocalVaultEntries] = useState<CachedLocalVideoMeta[]>([]);
  const [localVaultStatus, setLocalVaultStatus] = useState<LocalVaultStorageStatus | null>(null);
  const [vaultNotice, setVaultNotice] = useState<{
    tone: 'success' | 'warning' | 'info';
    text: string;
  } | null>(null);
  const [vaultSaveProgress, setVaultSaveProgress] = useState<{
    fileName: string;
    percent: number;
  } | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);
  const [savedPresets, setSavedPresets] = useState<SavedClipPreset[]>(() => loadLocalPresets());
  const [campaigns, setCampaigns] = useState<CampaignProfile[]>(() => loadLocalCampaigns());
  const [selectedUploadPresetId, setSelectedUploadPresetId] = useState<string>(() =>
    loadSelectedUploadPresetId()
  );
  const [customSkulls, setCustomSkulls] = useState<CustomSkullAsset[]>(() =>
    loadLocalSkullLibrary()
  );
  const [activeCustomSkullId, setActiveCustomSkullId] = useState<string>(() =>
    loadActiveSkullId()
  );
  const [savedSignatures, setSavedSignatures] = useState<SavedSignatureAsset[]>(() =>
    loadLocalSignatures()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captionSyncSeqRef = useRef<number>(0);
  const activeExportRef = useRef<{
    projectId: string;
    jobId: string | null;
    cancelled: boolean;
    abortController: AbortController;
  } | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const userDataSyncTimerRef = useRef<number | null>(null);
  const skipNextUserDataSyncRef = useRef(false);

  const projectsRef = useRef<VideoProject[]>(projects);
  projectsRef.current = projects;

  const [clipHistoryByProject, setClipHistoryByProject] = useState<
    Record<string, { past: ClipCandidate[][]; future: ClipCandidate[][] }>
  >({});
  const lastClipHistoryKeyRef = useRef<{
    projectId: string;
    coalesceKey: string;
    at: number;
  } | null>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const aiEditActiveProject =
    projects.find((p) => p.id === aiEditProjectId) ||
    (activeTab === 'ai-edit' && activeProjectId ? activeProject : null);
  const quickEditProject = useMemo(
    () => resolveExplicitQuickEditProject(projects, quickEditProjectId),
    [projects, quickEditProjectId]
  );

  const navigateTo = useCallback(
    (
      tab: WorkspaceTab,
      opts?: {
        projectId?: string | null;
        aiEditStage?: AiEditStage | null;
        replace?: boolean;
        preservePrevious?: boolean;
      }
    ) => {
      const currentTab = activeTabRef.current;
      const nextProjectId =
        opts?.projectId !== undefined
          ? opts.projectId
          : tab === 'ai-edit'
          ? aiEditProjectIdRef.current
          : activeProjectIdRef.current;
      const nextAiEditStage: AiEditStage =
        opts?.aiEditStage ||
        (tab === 'ai-edit'
          ? nextProjectId
            ? aiEditStageRef.current === 'upload'
              ? 'configure'
              : aiEditStageRef.current
            : 'upload'
          : aiEditStageRef.current);
      const nextPreviousTab = opts?.preservePrevious
        ? previousTabRef.current
        : currentTab !== tab
        ? currentTab
        : previousTabRef.current;

      if (opts?.projectId !== undefined) {
        setActiveProjectId(opts.projectId);
        if (tab === 'ai-edit') {
          setAiEditProjectId(opts.projectId);
        }
      } else if (tab === 'ai-edit' && nextProjectId) {
        setAiEditProjectId(nextProjectId);
      }
      if (tab === 'ai-edit') {
        setAiEditStage(nextAiEditStage);
      }
      if (currentTab !== tab && !opts?.preservePrevious) {
        setPreviousTab(currentTab);
      }
      setActiveTab(tab);

      if (typeof window !== 'undefined' && !isHandlingPopStateRef.current) {
        const nextHash = buildRouteHash(tab, {
          projectId: tab === 'ai-edit' ? nextProjectId : null,
          aiEditStage: tab === 'ai-edit' ? nextAiEditStage : null,
        });
        const nextUrl = nextHash || window.location.pathname;
        const nextState: AppHistoryState = {
          tab,
          projectId: nextProjectId,
          aiEditStage: nextAiEditStage,
          previousTab: nextPreviousTab,
        };
        const currentHash = window.location.hash;
        const currentState = window.history.state as Partial<AppHistoryState> | null;
        const isDuplicate =
          currentHash === nextHash &&
          currentState?.tab === nextState.tab &&
          currentState?.projectId === nextState.projectId &&
          currentState?.aiEditStage === nextState.aiEditStage;

        if (!isDuplicate) {
          if (opts?.replace) {
            window.history.replaceState(nextState, '', nextUrl);
          } else {
            window.history.pushState(nextState, '', nextUrl);
          }
        }
      }
    },
    []
  );

  const handleOpenQuickEdit = useCallback(
    (project: VideoProject, clipId?: string | null) => {
      setQuickEditProjectId(project.id);
      const targetClip =
        (clipId ? project.clips.find((c) => c.id === clipId) : null) ||
        project.clips[0] ||
        null;
      setSelectedClipId(targetClip ? targetClip.id : null);
      setCurrentTime(targetClip ? targetClip.startTime : 0);
      navigateTo('quick-edit', { projectId: project.id });
    },
    [navigateTo]
  );

  const handleOpenAiEditForProject = useCallback(
    (project: VideoProject | null, targetStage?: AiEditStage) => {
      if (project) {
        const stageToOpen: AiEditStage =
          targetStage || (project.clips.length > 0 ? 'results' : 'configure');
        navigateTo('ai-edit', { projectId: project.id, aiEditStage: stageToOpen });
      } else {
        navigateTo('ai-edit', { projectId: null, aiEditStage: 'upload' });
      }
    },
    [navigateTo]
  );

  const handleAiEditBack = useCallback(() => {
    const dest = resolveAiEditBackStep({
      stage: aiEditStageRef.current,
      hasProject: Boolean(aiEditActiveProject),
      previousTab: previousTabRef.current,
    });
    if (dest.target === 'ai-edit-stage') {
      navigateTo('ai-edit', {
        projectId: aiEditProjectIdRef.current,
        aiEditStage: dest.stage,
        preservePrevious: true,
      });
      return;
    }
    navigateTo(dest.tab, { preservePrevious: true });
  }, [aiEditActiveProject, navigateTo]);

  const aiEditBackLabel = useMemo(
    () =>
      formatAiEditBackLabel(
        resolveAiEditBackStep({
          stage: aiEditStage,
          hasProject: Boolean(aiEditActiveProject),
          previousTab,
        })
      ),
    [aiEditStage, aiEditActiveProject, previousTab]
  );

  const handleStudioBack = useCallback(() => {
    if (previousTabRef.current && previousTabRef.current !== 'studio') {
      navigateTo(previousTabRef.current, {
        projectId:
          previousTabRef.current === 'ai-edit'
            ? aiEditProjectIdRef.current || activeProjectIdRef.current
            : activeProjectIdRef.current,
        aiEditStage:
          previousTabRef.current === 'ai-edit' ? aiEditStageRef.current : undefined,
        preservePrevious: true,
      });
      return;
    }
    navigateTo('library', { preservePrevious: true });
  }, [navigateTo]);

  const studioBackLabel = useMemo(() => {
    if (previousTab && previousTab !== 'studio') {
      return `Back to ${formatTabLabel(previousTab)}`;
    }
    return 'Back to Library';
  }, [previousTab]);

  const handleNavigateTab = useCallback(
    (tab: WorkspaceTab) => {
      if (tab === 'quick-edit' && quickEditProject) {
        if (!quickEditProject.clips.some((c) => c.id === selectedClipId)) {
          const first = quickEditProject.clips[0] || null;
          setSelectedClipId(first ? first.id : null);
          setCurrentTime(first ? first.startTime : 0);
        }
        navigateTo('quick-edit', { projectId: quickEditProject.id });
        return;
      }
      if (tab === 'ai-edit') {
        navigateTo('ai-edit', {
          projectId: aiEditProjectIdRef.current,
          aiEditStage: aiEditProjectIdRef.current ? 'configure' : 'upload',
        });
        return;
      }
      navigateTo(tab);
    },
    [navigateTo, quickEditProject, selectedClipId]
  );

  const queueUserDataSync = useCallback(
    (patch: {
      presets?: SavedClipPreset[];
      settings?: AnalysisSettings;
      autoAnalyze?: boolean;
      selectedUploadPresetId?: string;
      customSkulls?: CustomSkullAsset[];
      activeCustomSkullId?: string;
      savedSignatures?: SavedSignatureAsset[];
    }) => {
      if (!authUser) return;
      if (userDataSyncTimerRef.current) {
        window.clearTimeout(userDataSyncTimerRef.current);
      }
      userDataSyncTimerRef.current = window.setTimeout(() => {
        apiFetch('/api/user/data', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }).catch(() => undefined);
      }, 500);
    },
    [authUser]
  );

  const handleSettingsChange = useCallback(
    (next: AnalysisSettings) => {
      setSettings(next);
      if (authUser) {
        queueUserDataSync({ settings: next });
      }
    },
    [authUser, queueUserDataSync]
  );

  const refreshAiModelsCatalog = useCallback(async (modeOverride?: AiExecutionMode) => {
    try {
      const targetMode = modeOverride || settings.aiMode || 'normal';
      const res = await apiFetch(`/api/ai/models?mode=${encodeURIComponent(targetMode)}`);
      const data = await safeParseJson<{
        selectedMode?: AiExecutionMode;
        selectedModel?: string;
        activeBestModel?: string | null;
        hasGeminiKey?: boolean;
        hasOpenAiKey?: boolean;
        hasGroqKey?: boolean;
        hasOpenRouterKey?: boolean;
        models?: AiModelOption[];
      }>(res);
      if (Array.isArray(data.models) && data.models.length > 0) {
        setAiModels(data.models);
      }
      setAiProviderStatus((prev) => ({
        ...prev,
        hasGeminiKey: Boolean(data.hasGeminiKey),
        hasOpenAiKey: Boolean(data.hasOpenAiKey),
        hasGroqKey: Boolean(data.hasGroqKey),
        hasOpenRouterKey: Boolean(data.hasOpenRouterKey),
        activeBestModel: data.activeBestModel ?? null,
      }));
    } catch {
      // ignore catalog refresh failure
    }
  }, [settings.aiMode]);

  const handleProbeModels = useCallback(
    async (force = true) => {
      if (probingModels) return;
      setProbingModels(true);
      try {
        const res = await apiFetch('/api/ai/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: settings.aiMode || 'normal', force }),
        });
        const data = await safeParseJson<{
          probedAt?: string;
          activeBestModel?: string | null;
          hasOpenRouterKey?: boolean;
          models?: AiModelOption[];
        }>(res);
        if (Array.isArray(data.models) && data.models.length > 0) {
          setAiModels(data.models);
        }
        setAiProviderStatus((prev) => ({
          ...prev,
          hasOpenRouterKey: Boolean(data.hasOpenRouterKey ?? prev.hasOpenRouterKey),
          activeBestModel: data.activeBestModel ?? prev.activeBestModel ?? null,
          probedAt: data.probedAt || new Date().toISOString(),
        }));
      } catch {
        // ignore probe error
      } finally {
        setProbingModels(false);
      }
    },
    [probingModels, settings.aiMode]
  );

  const handleAiModeChange = useCallback(
    (nextMode: AiExecutionMode) => {
      const validModes: AiExecutionMode[] = [
        'normal',
        'pro',
        'offline',
        'resilient',
        'free_only',
        'cheapest',
        'fastest',
        'best_quality',
        'ai_hunt',
      ];
      const cleaned: AiExecutionMode = validModes.includes(nextMode) ? nextMode : 'normal';
      setSelectedAiModeHeader(cleaned);
      try {
        localStorage.setItem('klipcut_ai_mode', cleaned);
      } catch {
        // ignore storage errors
      }
      setSettings((prev) => {
        const updated = { ...prev, aiMode: cleaned };
        if (authUser) {
          queueUserDataSync({ settings: updated });
        }
        return updated;
      });
      setErrorMessage(null);
      apiFetch('/api/ai/mode', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: cleaned }),
      })
        .then((r) =>
          safeParseJson<{
            activeBestModel?: string | null;
            hasGeminiKey?: boolean;
            hasOpenAiKey?: boolean;
            hasGroqKey?: boolean;
            hasOpenRouterKey?: boolean;
            models?: AiModelOption[];
          }>(r)
        )
        .then((data) => {
          if (Array.isArray(data.models) && data.models.length > 0) {
            setAiModels(data.models);
          }
          setAiProviderStatus((prev) => ({
            ...prev,
            hasGeminiKey: Boolean(data.hasGeminiKey ?? prev.hasGeminiKey),
            hasOpenAiKey: Boolean(data.hasOpenAiKey ?? prev.hasOpenAiKey),
            hasGroqKey: Boolean(data.hasGroqKey ?? prev.hasGroqKey),
            hasOpenRouterKey: Boolean(data.hasOpenRouterKey ?? prev.hasOpenRouterKey),
            activeBestModel: data.activeBestModel ?? null,
          }));
        })
        .catch(() => undefined);
    },
    [authUser, queueUserDataSync]
  );

  const handleAiModelChange = useCallback(
    (nextModel: string) => {
      const cleaned = (nextModel || 'auto').trim() || 'auto';
      setSelectedAiModelHeader(cleaned);
      try {
        localStorage.setItem('klipcut_ai_model', cleaned);
      } catch {
        // ignore storage errors
      }
      setSettings((prev) => {
        const updated = { ...prev, aiModel: cleaned };
        if (authUser) {
          queueUserDataSync({ settings: updated });
        }
        return updated;
      });
      apiFetch('/api/ai/model', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: cleaned, mode: settings.aiMode || 'normal' }),
      })
        .then(() => refreshAiModelsCatalog(settings.aiMode || 'normal'))
        .catch(() => undefined);
    },
    [authUser, queueUserDataSync, refreshAiModelsCatalog, settings.aiMode]
  );

  const handleAutoAnalyzeChange = useCallback(
    (next: boolean) => {
      setAutoAnalyze(next);
      if (authUser) {
        queueUserDataSync({ autoAnalyze: next });
      }
    },
    [authUser, queueUserDataSync]
  );

  const handleSelectUploadPresetId = useCallback(
    (presetId: string) => {
      setSelectedUploadPresetId(presetId);
      saveSelectedUploadPresetId(presetId, authUser?.id);
      if (authUser) {
        queueUserDataSync({ selectedUploadPresetId: presetId });
      }
    },
    [authUser, queueUserDataSync]
  );

  const refreshWorkspaceVideosAndExports = useCallback(async () => {
    try {
      const [vidRes, expRes] = await Promise.all([
        apiFetch('/api/videos').then((r) => safeParseJson<{ projects?: VideoProject[] }>(r)),
        apiFetch('/api/exports').then((r) => safeParseJson<{ exports?: ExportRecord[] }>(r)),
      ]);
      if (Array.isArray(vidRes.projects)) {
        setProjects(vidRes.projects);
        setActiveProjectId((prevId) => {
          if (prevId && vidRes.projects!.some((p) => p.id === prevId)) return prevId;
          const first = vidRes.projects![0] || null;
          setSelectedClipId(first?.clips?.[0]?.id || null);
          return first ? first.id : null;
        });
      }
      if (Array.isArray(expRes.exports)) {
        setExportsList(expRes.exports);
      }
    } catch {
      // Ignore refresh errors
    }
  }, []);

  const refreshLocalVault = useCallback(async () => {
    const [items, status] = await Promise.all([
      listLocalVaultEntries(),
      getLocalVaultStorageStatus(),
    ]);
    setLocalVaultEntries(items);
    setLocalVaultStatus(status);
  }, []);

  const persistVideoToVaultWithFeedback = useCallback(
    async (file: File | Blob, project: VideoProject, contentSignature?: string) => {
      const displayName =
        (file instanceof File && file.name ? file.name : project.originalName) || 'video';
      const showProgress = file.size >= 80 * 1024 * 1024;
      if (showProgress) {
        setVaultSaveProgress({ fileName: displayName, percent: 0 });
      }
      const res = await saveVideoToLocalVault(file, project, contentSignature, {
        onProgress: showProgress
          ? (loaded, total) => {
              const pct = Math.min(100, Math.round((loaded / Math.max(1, total)) * 100));
              setVaultSaveProgress({ fileName: displayName, percent: pct });
            }
          : undefined,
      });
      if (showProgress) {
        setVaultSaveProgress(null);
      }
      await refreshLocalVault();
      if (res.ok) {
        const sizeLabel =
          file.size >= 1024 * 1024 * 1024
            ? `${(file.size / (1024 * 1024 * 1024)).toFixed(2)} GB`
            : `${Math.max(1, Math.round(file.size / (1024 * 1024)))} MB`;
        const engineLabel = res.backend === 'opfs' ? 'on-device OPFS vault' : 'browser vault';
        setVaultNotice({
          tone: 'success',
          text: `"${displayName}" (${sizeLabel}) saved to ${engineLabel} — reusable anytime without re-uploading.`,
        });
      } else if (res.reason) {
        setVaultNotice({
          tone: 'warning',
          text: `Not saved locally: ${res.reason}`,
        });
      }
    },
    [refreshLocalVault]
  );

  useEffect(() => {
    void refreshLocalVault();
  }, [refreshLocalVault]);

  useEffect(() => {
    const localGuestAtBoot = loadLocalPresets(null);
    const localCampaignsAtBoot = loadLocalCampaigns();
    const mergeCampaignLists = (primary: CampaignProfile[], secondary: CampaignProfile[]) => {
      const seen = new Map<string, CampaignProfile>();
      for (const item of [...primary, ...secondary]) {
        const clean = sanitizeCampaignProfile(item);
        if (!clean) continue;
        if (!seen.has(clean.id)) {
          seen.set(clean.id, clean);
        }
      }
      return Array.from(seen.values()).slice(0, 50);
    };
    Promise.all([
      apiFetch('/api/auth/me')
        .then((r) => safeParseJson<{ user?: AuthUser | null; mediaToken?: string | null }>(r))
        .catch(() => ({ user: null, mediaToken: null })),
      apiFetch('/api/videos').then((r) => safeParseJson<{ projects?: VideoProject[] }>(r)),
      apiFetch('/api/exports').then((r) => safeParseJson<{ exports?: ExportRecord[] }>(r)),
      apiFetch('/api/presets')
        .then((r) => safeParseJson<{ presets?: SavedClipPreset[] }>(r))
        .catch(() => ({ presets: [] as SavedClipPreset[] })),
      apiFetch('/api/campaigns')
        .then((r) => safeParseJson<{ campaigns?: CampaignProfile[] }>(r))
        .catch(() => ({ campaigns: [] as CampaignProfile[] })),
      apiFetch('/api/ai/models')
        .then((r) =>
          safeParseJson<{
            selectedModel?: string;
            hasGeminiKey?: boolean;
            hasOpenAiKey?: boolean;
            hasGroqKey?: boolean;
            models?: AiModelOption[];
          }>(r)
        )
        .catch(() => null),
    ])
      .then(async ([authRes, vidRes, expRes, presetRes, campaignRes, modelRes]) => {
        if (modelRes) {
          const modelData = modelRes as {
            selectedMode?: AiExecutionMode;
            selectedModel?: string;
            activeBestModel?: string | null;
            hasGeminiKey?: boolean;
            hasOpenAiKey?: boolean;
            hasGroqKey?: boolean;
            hasOpenRouterKey?: boolean;
            models?: AiModelOption[];
          };
          if (Array.isArray(modelData.models) && modelData.models.length > 0) {
            setAiModels(modelData.models);
          }
          setAiProviderStatus({
            hasGeminiKey: Boolean(modelData.hasGeminiKey),
            hasOpenAiKey: Boolean(modelData.hasOpenAiKey),
            hasGroqKey: Boolean(modelData.hasGroqKey),
            hasOpenRouterKey: Boolean(modelData.hasOpenRouterKey),
            activeBestModel: modelData.activeBestModel ?? null,
          });
          if (modelData.selectedModel) {
            let localPref: string | null = null;
            let localModePref: AiExecutionMode | null = null;
            try {
              const rawPref = localStorage.getItem('klipcut_ai_model');
              localPref = rawPref ? rawPref.trim() : null;
              const rawMode = localStorage.getItem('klipcut_ai_mode');
              if (
                rawMode === 'pro' ||
                rawMode === 'offline' ||
                rawMode === 'resilient' ||
                rawMode === 'normal' ||
                rawMode === 'free_only' ||
                rawMode === 'cheapest' ||
                rawMode === 'fastest' ||
                rawMode === 'best_quality' ||
                rawMode === 'ai_hunt'
              ) {
                localModePref = rawMode;
              }
            } catch {
              localPref = null;
              localModePref = null;
            }
            const resolved = localPref || modelData.selectedModel;
            const resolvedMode = localModePref || modelData.selectedMode || 'normal';
            setSelectedAiModelHeader(resolved);
            setSelectedAiModeHeader(resolvedMode);
            setSettings((prev) => ({ ...prev, aiModel: resolved, aiMode: resolvedMode }));
          }
        }
        if (authRes && 'mediaToken' in authRes) {
          setMediaToken(authRes.mediaToken || null);
        }
        if (Array.isArray(vidRes.projects)) {
          setProjects(vidRes.projects);
          if (vidRes.projects.length > 0) {
            setActiveProjectId(vidRes.projects[0].id);
            if (vidRes.projects[0].clips?.length > 0) {
              setSelectedClipId(vidRes.projects[0].clips[0].id);
            }
          }
        }
        if (Array.isArray(expRes.exports)) {
          setExportsList(expRes.exports);
        }

        const signedInUser = authRes?.user || null;
        if (signedInUser) {
          setAuthUser(signedInUser);
          skipNextUserDataSyncRef.current = true;
          try {
            const userDataRes = await apiFetch('/api/user/data').then((r) =>
              safeParseJson<{ data?: UserSavedData }>(r)
            );
            const serverUserPresets = Array.isArray(userDataRes.data?.presets)
              ? userDataRes.data!.presets
              : [];
            const localUserPresets = loadLocalPresets(signedInUser.id);
            const mergedUser = mergePresetLists(serverUserPresets, localUserPresets);
            setSavedPresets(mergedUser);
            saveLocalPresets(mergedUser, signedInUser.id);

            const serverUserCampaigns = Array.isArray(userDataRes.data?.campaigns)
              ? userDataRes.data!.campaigns
              : [];
            const mergedUserCampaigns = mergeCampaignLists(
              serverUserCampaigns,
              localCampaignsAtBoot
            );
            setCampaigns(mergedUserCampaigns);
            saveLocalCampaigns(mergedUserCampaigns);

            const serverSkulls = Array.isArray(userDataRes.data?.customSkulls)
              ? userDataRes.data!.customSkulls
              : [];
            const localUserSkulls = loadLocalSkullLibrary(signedInUser.id);
            const mergedSkulls = mergeSkullLibraries(serverSkulls, localUserSkulls);
            setCustomSkulls(mergedSkulls);
            saveLocalSkullLibrary(mergedSkulls, signedInUser.id);
            const nextSkullId =
              typeof userDataRes.data?.activeCustomSkullId === 'string' &&
              userDataRes.data.activeCustomSkullId
                ? userDataRes.data.activeCustomSkullId
                : loadActiveSkullId(signedInUser.id) || mergedSkulls[0]?.id || '';
            setActiveCustomSkullId(nextSkullId);
            saveActiveSkullId(nextSkullId, signedInUser.id);
            if (userDataRes.data?.settings) {
              const rawUserModel = userDataRes.data.settings.aiModel;
              const userModel = rawUserModel && rawUserModel.trim() ? rawUserModel.trim() : 'auto';
              const rawUm = userDataRes.data.settings.aiMode;
              const userMode: AiExecutionMode =
                rawUm === 'pro' ||
                rawUm === 'offline' ||
                rawUm === 'resilient' ||
                rawUm === 'free_only' ||
                rawUm === 'cheapest' ||
                rawUm === 'fastest' ||
                rawUm === 'best_quality' ||
                rawUm === 'ai_hunt'
                  ? rawUm
                  : 'normal';
              setSelectedAiModelHeader(userModel);
              setSelectedAiModeHeader(userMode);
              setSettings({
                ...userDataRes.data.settings,
                aiMode: userMode,
                aiModel: userModel,
                maxDuration: userDataRes.data.settings.maxDuration ?? 0,
              });
            }
            if (typeof userDataRes.data?.autoAnalyze === 'boolean') {
              setAutoAnalyze(userDataRes.data.autoAnalyze);
            }
            if (typeof userDataRes.data?.selectedUploadPresetId === 'string') {
              setSelectedUploadPresetId(userDataRes.data.selectedUploadPresetId);
              saveSelectedUploadPresetId(userDataRes.data.selectedUploadPresetId, signedInUser.id);
            } else {
              setSelectedUploadPresetId(loadSelectedUploadPresetId(signedInUser.id));
            }
            if (Array.isArray(userDataRes.data?.savedSignatures)) {
              const mergedSigs = mergeSignatureLists(
                userDataRes.data.savedSignatures,
                loadLocalSignatures(signedInUser.id)
              );
              setSavedSignatures(mergedSigs);
              saveLocalSignatures(mergedSigs, signedInUser.id);
            }
          } catch {
            const localUserPresets = loadLocalPresets(signedInUser.id);
            setSavedPresets(localUserPresets);
            const localUserSkulls = loadLocalSkullLibrary(signedInUser.id);
            setCustomSkulls(localUserSkulls);
            setActiveCustomSkullId(
              loadActiveSkullId(signedInUser.id) || localUserSkulls[0]?.id || ''
            );
            setSavedSignatures(loadLocalSignatures(signedInUser.id));
          } finally {
            skipNextUserDataSyncRef.current = false;
          }
          return;
        }

        const serverPresets = Array.isArray(presetRes.presets) ? presetRes.presets : [];
        const merged = mergePresetLists(serverPresets, localGuestAtBoot);
        setSavedPresets(merged);
        saveLocalPresets(merged, null);

        const serverCampaigns = Array.isArray(campaignRes.campaigns)
          ? campaignRes.campaigns
          : [];
        const mergedCampaigns = mergeCampaignLists(serverCampaigns, localCampaignsAtBoot);
        setCampaigns(mergedCampaigns);
        saveLocalCampaigns(mergedCampaigns);

        // Re-sync any browser-cached guest presets or campaigns if server storage was reset
        const serverIds = new Set(serverPresets.map((p) => p.id));
        for (const localPreset of localGuestAtBoot) {
          if (!serverIds.has(localPreset.id)) {
            apiFetch('/api/presets', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(localPreset),
            }).catch(() => undefined);
          }
        }
        const serverCampaignIds = new Set(serverCampaigns.map((c) => c.id));
        for (const localCamp of localCampaignsAtBoot) {
          if (!serverCampaignIds.has(localCamp.id)) {
            apiFetch('/api/campaigns', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(localCamp),
            }).catch(() => undefined);
          }
        }
      })
      .catch(() => {
        // Ignore initial fetch errors cleanly
      });
  }, []);

  const handleAuthSuccess = useCallback(
    async (user: AuthUser, token: string, data: UserSavedData, mediaToken?: string) => {
      setAuthToken(token);
      setMediaToken(mediaToken || null);
      setAuthUser(user);

      // Merge any current guest presets and custom skulls into the signed-in account cleanly
      const serverPresets = Array.isArray(data.presets) ? data.presets : [];
      const localUserPresets = loadLocalPresets(user.id);
      const merged = mergePresetLists(serverPresets, [...savedPresets, ...localUserPresets]);
      setSavedPresets(merged);
      saveLocalPresets(merged, user.id);

      const serverSkulls = Array.isArray(data.customSkulls) ? data.customSkulls : [];
      const localUserSkulls = loadLocalSkullLibrary(user.id);
      const mergedSkulls = mergeSkullLibraries(serverSkulls, [...customSkulls, ...localUserSkulls]);
      setCustomSkulls(mergedSkulls);
      saveLocalSkullLibrary(mergedSkulls, user.id);
      const nextActiveSkullId =
        typeof data.activeCustomSkullId === 'string' && data.activeCustomSkullId
          ? data.activeCustomSkullId
          : activeCustomSkullId || loadActiveSkullId(user.id) || mergedSkulls[0]?.id || '';
      setActiveCustomSkullId(nextActiveSkullId);
      saveActiveSkullId(nextActiveSkullId, user.id);

      const nextSettings = data.settings || settings;
      const nextAutoAnalyze =
        typeof data.autoAnalyze === 'boolean' ? data.autoAnalyze : autoAnalyze;
      const nextUploadPresetId =
        typeof data.selectedUploadPresetId === 'string'
          ? data.selectedUploadPresetId
          : selectedUploadPresetId;

      if (data.settings) {
        setSettings({
          ...data.settings,
          maxDuration: data.settings.maxDuration ?? 0,
        });
      }
      if (typeof data.autoAnalyze === 'boolean') setAutoAnalyze(data.autoAnalyze);
      setSelectedUploadPresetId(nextUploadPresetId);
      saveSelectedUploadPresetId(nextUploadPresetId, user.id);

      if (Array.isArray(data.savedSignatures)) {
        const mergedSigs = mergeSignatureLists(
          data.savedSignatures,
          [...savedSignatures, ...loadLocalSignatures(user.id)]
        );
        setSavedSignatures(mergedSigs);
        saveLocalSignatures(mergedSigs, user.id);
      }

      if (
        merged.length > serverPresets.length ||
        mergedSkulls.length > serverSkulls.length ||
        !data.settings
      ) {
        apiFetch('/api/user/data', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            presets: merged,
            settings: nextSettings,
            autoAnalyze: nextAutoAnalyze,
            selectedUploadPresetId: nextUploadPresetId,
            customSkulls: mergedSkulls,
            activeCustomSkullId: nextActiveSkullId,
            savedSignatures: Array.isArray(data.savedSignatures)
              ? mergeSignatureLists(data.savedSignatures, savedSignatures)
              : savedSignatures,
          }),
        }).catch(() => undefined);
      }

      await refreshWorkspaceVideosAndExports();
    },
    [
      savedPresets,
      customSkulls,
      activeCustomSkullId,
      settings,
      autoAnalyze,
      selectedUploadPresetId,
      refreshWorkspaceVideosAndExports,
    ]
  );

  const handleSignOut = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network issues
    }
    setAuthToken(null);
    setMediaToken(null);
    setAuthUser(null);
    const guestPresets = loadLocalPresets(null);
    setSavedPresets(guestPresets);
    setSelectedUploadPresetId(loadSelectedUploadPresetId(null));
    const guestSkulls = loadLocalSkullLibrary(null);
    setCustomSkulls(guestSkulls);
    setActiveCustomSkullId(loadActiveSkullId(null) || guestSkulls[0]?.id || '');
    await refreshWorkspaceVideosAndExports();
  }, [refreshWorkspaceVideosAndExports]);

  const runAnalysis = useCallback(
    async (
      projectId: string,
      customSettings?: AnalysisSettings,
      runOpts?: { source?: UploadSource; ignoreLibraryPresetOverride?: boolean }
    ) => {
      const cfg = customSettings || settings;
      const shouldApplyLibraryPreset = !runOpts?.ignoreLibraryPresetOverride;
      const unifiedPreset = shouldApplyLibraryPreset
        ? resolveUnifiedPresetById(selectedUploadPresetId, savedPresets)
        : null;
      const presetReqs = detectPresetRequirements(unifiedPreset);
      const analysisPayload: AnalysisSettings = unifiedPreset
        ? {
            ...cfg,
            videoMode: presetReqs.recommendedVideoMode || cfg.videoMode,
            aspectRatio: unifiedPreset.settings.aspectRatio || cfg.aspectRatio,
            autoSfx: unifiedPreset.settings.sfxEnabled ?? cfg.autoSfx,
            presetId: unifiedPreset.id,
            presetName: unifiedPreset.name,
            presetConfig: unifiedPreset.settings,
          }
        : cfg;
      if (runOpts?.source === 'ai-edit') {
        navigateTo('ai-edit', { projectId, aiEditStage: 'analyzing', preservePrevious: true });
      }
      setAnalyzingStage(
        unifiedPreset
          ? `Starting AI analysis with "${unifiedPreset.name}" preset...`
          : 'Starting AI viral clip analysis...'
      );
      setErrorMessage(null);
      setLastFailedAnalysis(null);
      let latestAttempts: Array<{ model: string; provider: string; ok: boolean; status?: number; errorKind?: string; error?: string }> = [];
      try {
        const startRes = await apiFetch(`/api/videos/${projectId}/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(analysisPayload),
        });
        const startData = await safeParseJson<{ error?: string; stage?: string }>(startRes);
        if (!startRes.ok) {
          throw new Error(startData.error || 'Video analysis failed to start.');
        }
        if (startData.stage) setAnalyzingStage(startData.stage);

        // Poll status until complete (avoids reverse-proxy 504/429 bursts on long videos)
        let updatedProject: VideoProject | null = null;
        let transientPollErrors = 0;
        while (!updatedProject) {
          await new Promise((r) => setTimeout(r, 1500));
          let statusRes: Response;
          try {
            statusRes = await apiFetch(`/api/videos/${projectId}/analyze/status`);
          } catch (pollErr) {
            transientPollErrors += 1;
            if (transientPollErrors <= 6) {
              await new Promise((r) => setTimeout(r, Math.min(8000, 800 * transientPollErrors)));
              continue;
            }
            throw pollErr instanceof Error
              ? pollErr
              : new Error('Lost connection while checking analysis status.');
          }
          if ((statusRes.status === 429 || (statusRes.status >= 500 && statusRes.status < 600)) && transientPollErrors < 6) {
            transientPollErrors += 1;
            const waitMs = computeBackoffDelayMs({
              attempt: transientPollErrors - 1,
              retryAfterMs: parseRetryAfterMs(statusRes.headers.get('Retry-After')),
              baseDelayMs: statusRes.status === 429 ? 1600 : 900,
              maxDelayMs: 12_000,
            });
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
          transientPollErrors = 0;
          const statusData = await safeParseJson<{
            status: 'running' | 'done' | 'error' | 'idle';
            stage?: string;
            error?: string;
            attempts?: Array<{ model: string; provider: string; ok: boolean; status?: number; errorKind?: string; error?: string }>;
            project?: VideoProject;
          }>(statusRes);

          if (!statusRes.ok) {
            throw new Error(statusData.error || 'Failed to check analysis status.');
          }
          if (statusData.stage) {
            setAnalyzingStage(statusData.stage);
          }
          if (statusData.status === 'error') {
            if (Array.isArray(statusData.attempts)) {
              latestAttempts = statusData.attempts;
            }
            throw new Error(statusData.error || 'AI video analysis failed.');
          }
          if (statusData.status === 'done' && statusData.project) {
            updatedProject = statusData.project;
          }
        }

        if (unifiedPreset && updatedProject.clips.length > 0) {
          let styledClips = updatedProject.clips.map((c) =>
            applyUnifiedPresetToClip(c, unifiedPreset)
          );
          const nextMode: VideoMode = presetReqs.recommendedVideoMode;

          // Auto-detect streamer facecam for split-screen presets (and flag low confidence for manual selection)
          if (presetReqs.requiresFacecamDetection) {
            setAnalyzingStage('Detecting streamer facecam for split-screen...');
            const updatedForFacecam: ClipCandidate[] = [];
            for (const c of styledClips) {
              try {
                const detRes = await apiFetch(
                  `/api/videos/${updatedProject.id}/clips/${c.id}/detect-facecam`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ startTime: c.startTime, endTime: c.endTime }),
                  }
                );
                const detData = await safeParseJson<{
                  detected?: boolean;
                  status?: 'detected' | 'uncertain' | 'failed';
                  confidence?: number;
                  warning?: string;
                  splitTopCrop?: ClipCandidate['splitTopCrop'];
                  candidates?: ClipCandidate['facecamCandidates'];
                }>(detRes);
                if (detRes.ok && detData.detected && detData.splitTopCrop) {
                  const rawConf = detData.confidence ?? 0;
                  const lowConfidence = detData.status === 'uncertain' || rawConf < 0.6;
                  const confTier: ClipCandidate['facecamDetectionConfidence'] =
                    rawConf >= 0.8 ? 'high' : rawConf >= 0.55 ? 'medium' : 'low';
                  updatedForFacecam.push({
                    ...c,
                    splitTopCrop: detData.splitTopCrop,
                    facecamAutoDetected: !lowConfidence,
                    facecamDetectionStatus: lowConfidence ? 'uncertain' : 'detected',
                    facecamDetectionConfidence: confTier,
                    facecamDetectionWarning:
                      detData.warning ||
                      (lowConfidence
                        ? 'Low confidence facecam detection — please verify or draw the facecam box manually.'
                        : undefined),
                    facecamCandidates: detData.candidates,
                  });
                } else {
                  const rawConf = detData.confidence ?? 0;
                  const confTier: ClipCandidate['facecamDetectionConfidence'] =
                    rawConf >= 0.8 ? 'high' : rawConf >= 0.55 ? 'medium' : 'low';
                  updatedForFacecam.push({
                    ...c,
                    facecamAutoDetected: false,
                    facecamDetectionStatus: detData.status || 'failed',
                    facecamDetectionConfidence: confTier,
                    facecamDetectionWarning:
                      detData.warning ||
                      'Could not confidently locate streamer facecam — please select it manually.',
                    facecamCandidates: detData.candidates,
                  });
                }
              } catch {
                updatedForFacecam.push({
                  ...c,
                  facecamAutoDetected: false,
                  facecamDetectionStatus: 'failed',
                  facecamDetectionConfidence: 'low',
                  facecamDetectionWarning: 'Facecam auto-detection unavailable — please select manually.',
                });
              }
            }
            styledClips = updatedForFacecam;
          }

          // Auto-generate a single full-clip relatable on-screen text when preset enables it
          if (presetReqs.requiresContinuousOnScreenText) {
            setAnalyzingStage('Generating relatable on-screen text...');
            const updatedForText: ClipCandidate[] = [];
            for (const c of styledClips) {
              try {
                const ostRes = await apiFetch(
                  `/api/videos/${updatedProject.id}/clips/${c.id}/onscreen-text`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      startTime: c.startTime,
                      endTime: c.endTime,
                      mode: 'relatable',
                      continuous: false,
                      title: c.title,
                      hook: c.hook,
                      reason: c.reason,
                      category: c.category,
                      language: c.subtitleLanguage || 'auto',
                      captions: c.captions,
                    }),
                  }
                );
                const ostData = await safeParseJson<{
                  onScreenTexts?: OnScreenTextItem[];
                }>(ostRes);
                if (ostRes.ok && Array.isArray(ostData.onScreenTexts) && ostData.onScreenTexts.length > 0) {
                  updatedForText.push({
                    ...c,
                    onScreenTextEnabled: true,
                    onScreenTexts: ostData.onScreenTexts,
                  });
                } else {
                  updatedForText.push(c);
                }
              } catch {
                updatedForText.push(c);
              }
            }
            styledClips = updatedForText;
          }

          updatedProject = {
            ...updatedProject,
            videoMode: nextMode,
            clips: styledClips,
          };
          apiFetch(`/api/videos/${updatedProject.id}/clips`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clips: styledClips }),
          }).catch(() => undefined);
          apiFetch(`/api/videos/${updatedProject.id}/mode`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoMode: nextMode }),
          }).catch(() => undefined);
        }

        setProjects((prev) =>
          prev.map((p) => (p.id === updatedProject!.id ? updatedProject! : p))
        );
        void saveProjectSnapshotToVault(updatedProject).then(() => refreshLocalVault());
        setActiveProjectId(updatedProject.id);
        if (updatedProject.clips.length > 0) {
          setSelectedClipId(updatedProject.clips[0].id);
          setCurrentTime(updatedProject.clips[0].startTime);
        }
        if (runOpts?.source === 'ai-edit') {
          navigateTo('ai-edit', {
            projectId: updatedProject.id,
            aiEditStage: 'results',
            preservePrevious: true,
          });
        } else {
          navigateTo(getPostUploadWorkspaceTab(), { projectId: updatedProject.id });
        }
        refreshAiModelsCatalog(cfg.aiMode || 'normal');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to analyze video.';
        setErrorMessage(msg);
        setLastFailedAnalysis({
          projectId,
          settings: analysisPayload,
          attempts: latestAttempts,
        });
        refreshAiModelsCatalog(cfg.aiMode || 'normal');
      } finally {
        setAnalyzingStage(null);
      }
    },
    [settings, savedPresets, selectedUploadPresetId, refreshAiModelsCatalog, navigateTo]
  );

  const handleUploadFile = async (
    file: File,
    opts?: {
      allowAudio?: boolean;
      stayInPodcastStudio?: boolean;
      skipAutoAnalyze?: boolean;
      source?: UploadSource;
      aiEditRunOptions?: Omit<AiEditRunOptions, 'projectId'>;
    }
  ): Promise<VideoProject | null> => {
    setErrorMessage(null);
    setReuseNotice(null);
    if (!file || file.size <= 0) {
      setErrorMessage(
        'Selected file is empty (0 bytes). If it is stored in iCloud or Drive, download it locally first.'
      );
      return null;
    }
    setUploadProgress({
      active: true,
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
      fileName: file.name,
      speedBps: 0,
    });

    try {
      const contentSignature = await computeBrowserFileSignature(file);
      const CHUNK_SIZE = 3 * 1024 * 1024; // 3 MB chunks keep request count low while staying under 4.5MB proxy caps
      const initRes = await apiFetch('/api/videos/upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || (opts?.allowAudio ? 'audio/mpeg' : 'video/mp4'),
          sizeBytes: file.size,
          chunkSize: CHUNK_SIZE,
          allowAudio: Boolean(opts?.allowAudio),
          contentSignature: contentSignature || undefined,
        }),
      });
      const initData = await safeParseJson<{
        uploadId?: string;
        chunkSize?: number;
        reused?: boolean;
        project?: VideoProject;
        error?: string;
      }>(initRes);

      if (initRes.ok && initData.reused && initData.project) {
        const reusedProj = initData.project;
        setUploadProgress(null);
        setProjects((prev) => [reusedProj, ...prev.filter((p) => p.id !== reusedProj.id)]);
        setActiveProjectId(reusedProj.id);
        void persistVideoToVaultWithFeedback(file, reusedProj, contentSignature);
        setReuseNotice({
          text: `"${file.name}" is already uploaded — reused from your Library (0 MB re-uploaded).`,
          projectId: reusedProj.id,
        });
        const uploadSource: UploadSource = opts?.stayInPodcastStudio
          ? 'podcast'
          : opts?.source || 'library';
        if (opts?.skipAutoAnalyze) {
          return reusedProj;
        }
        const reusedDest = resolvePostUploadDestination({
          source: uploadSource,
          autoAnalyze,
          isReused: true,
          clipCount: reusedProj.clips.length,
        });
        if (reusedDest.nextTab === 'podcast') {
          navigateTo('podcast', { projectId: reusedProj.id });
          return reusedProj;
        }
        if (reusedDest.nextTab === 'ai-edit') {
          if (reusedDest.shouldAutoAnalyze) {
            const eo = opts?.aiEditRunOptions || aiEditOptions;
            navigateTo('ai-edit', { projectId: reusedProj.id, aiEditStage: 'analyzing' });
            await runAnalysis(
              reusedProj.id,
              {
                ...settings,
                minClips: Math.max(1, eo.clipCount - 1),
                maxClips: eo.clipCount,
                minDuration: eo.minDurationSec,
                maxDuration: eo.maxDurationSec,
                aspectRatio: eo.aspectRatio,
                autoEditStyle: eo.editStyle,
                autoSfx: eo.includeSfx,
                aiMode: eo.aiMode || settings.aiMode || 'normal',
                focusTopic: eo.customPrompt || settings.focusTopic,
                presetId: eo.templateId || undefined,
                presetName: eo.templateName || undefined,
              },
              { source: 'ai-edit', ignoreLibraryPresetOverride: true }
            );
          } else {
            const firstClip = reusedProj.clips[0] || null;
            setSelectedClipId(firstClip ? firstClip.id : null);
            setCurrentTime(firstClip ? firstClip.startTime : 0);
            navigateTo('ai-edit', {
              projectId: reusedProj.id,
              aiEditStage: reusedDest.aiEditStage || 'results',
            });
          }
          return reusedProj;
        }
        if (reusedDest.shouldAutoAnalyze) {
          await runAnalysis(reusedProj.id);
        } else {
          const firstClip = reusedProj.clips[0] || null;
          setSelectedClipId(firstClip ? firstClip.id : null);
          setCurrentTime(firstClip ? firstClip.startTime : 0);
          navigateTo(getPostUploadWorkspaceTab(), { projectId: reusedProj.id });
        }
        return reusedProj;
      }

      if (!initRes.ok || !initData.uploadId) {
        throw new Error(initData.error || 'Could not initialize upload.');
      }

      const uploadId = initData.uploadId;
      const effectiveChunkSize = initData.chunkSize || CHUNK_SIZE;
      const totalChunks = Math.max(1, Math.ceil(file.size / effectiveChunkSize));
      const chunkLoaded = new Float64Array(totalChunks);
      const startedAt = performance.now();
      let lastUiEmit = 0;

      const emitProgress = (force = false) => {
        const now = performance.now();
        if (!force && now - lastUiEmit < 90) return;
        lastUiEmit = now;
        let totalLoaded = 0;
        for (let k = 0; k < totalChunks; k++) {
          totalLoaded += chunkLoaded[k];
        }
        totalLoaded = Math.min(file.size, Math.round(totalLoaded));
        const elapsedSec = (now - startedAt) / 1000;
        const speedBps = elapsedSec > 0.25 ? totalLoaded / elapsedSec : 0;
        const percent = Math.min(99, Math.round((totalLoaded / Math.max(1, file.size)) * 100));
        setUploadProgress({
          active: true,
          percent,
          loadedBytes: totalLoaded,
          totalBytes: file.size,
          fileName: file.name,
          speedBps,
        });
      };

      const concurrency = Math.min(2, totalChunks);
      let nextIndex = 0;
      let throttleUntilMs = 0;

      const worker = async () => {
        while (true) {
          const i = nextIndex++;
          if (i >= totalChunks) break;
          const waitForGlobalThrottle = throttleUntilMs - Date.now();
          if (waitForGlobalThrottle > 0) {
            await new Promise((r) => setTimeout(r, waitForGlobalThrottle));
          }
          const start = i * effectiveChunkSize;
          const end = Math.min(file.size, start + effectiveChunkSize);
          const chunk = file.slice(start, end);

          await uploadChunkWithXhr(
            uploadId,
            i,
            start,
            chunk,
            (loadedInChunk) => {
              chunkLoaded[i] = Math.max(chunkLoaded[i], Math.min(chunk.size, loadedInChunk));
              emitProgress(false);
            },
            (waitMs) => {
              throttleUntilMs = Math.max(throttleUntilMs, Date.now() + waitMs);
            }
          );

          chunkLoaded[i] = chunk.size;
          emitProgress(true);
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));

      setUploadProgress({
        active: true,
        percent: 100,
        loadedBytes: file.size,
        totalBytes: file.size,
        fileName: file.name,
        speedBps: 0,
      });

      const completeRes = await apiFetch('/api/videos/upload/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId,
          videoMode: settings.videoMode || 'standard',
        }),
      });
      const completeData = await safeParseJson<{ project?: VideoProject; error?: string }>(
        completeRes
      );
      if (!completeRes.ok || !completeData.project) {
        throw new Error(completeData.error || 'Failed to finalize uploaded video.');
      }

      const project = completeData.project;
      setUploadProgress(null);
      setProjects((prev) => [project, ...prev]);
      setActiveProjectId(project.id);
      void persistVideoToVaultWithFeedback(file, project, contentSignature);
      const uploadSource: UploadSource = opts?.stayInPodcastStudio
        ? 'podcast'
        : opts?.source || 'library';
      if (opts?.skipAutoAnalyze) {
        return project;
      }
      const postUploadDest = resolvePostUploadDestination({
        source: uploadSource,
        autoAnalyze,
        isReused: false,
        clipCount: project.clips.length,
      });
      if (postUploadDest.nextTab === 'podcast') {
        navigateTo('podcast', { projectId: project.id });
        return project;
      }
      if (postUploadDest.nextTab === 'ai-edit') {
        const eo = opts?.aiEditRunOptions || aiEditOptions;
        navigateTo('ai-edit', { projectId: project.id, aiEditStage: 'analyzing' });
        await runAnalysis(
          project.id,
          {
            ...settings,
            minClips: Math.max(1, eo.clipCount - 1),
            maxClips: eo.clipCount,
            minDuration: eo.minDurationSec,
            maxDuration: eo.maxDurationSec,
            aspectRatio: eo.aspectRatio,
            autoEditStyle: eo.editStyle,
            autoSfx: eo.includeSfx,
            aiMode: eo.aiMode || settings.aiMode || 'normal',
            focusTopic: eo.customPrompt || settings.focusTopic,
            presetId: eo.templateId || undefined,
            presetName: eo.templateName || undefined,
          },
          { source: 'ai-edit', ignoreLibraryPresetOverride: true }
        );
        return project;
      }
      if (postUploadDest.shouldAutoAnalyze) {
        await runAnalysis(project.id);
      } else {
        setSelectedClipId(null);
        setCurrentTime(0);
        navigateTo('studio', { projectId: project.id });
      }
      return project;
    } catch (err) {
      setUploadProgress(null);
      setErrorMessage(err instanceof Error ? err.message : 'Upload failed.');
      return null;
    }
  };

  const handleLoadSample = async () => {
    setErrorMessage(null);
    setSampleLoading(true);
    try {
      const res = await apiFetch('/api/videos/sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoMode: settings.videoMode || 'standard' }),
      });
      const data = await safeParseJson<{
        project?: VideoProject;
        fallbackUsed?: boolean;
        error?: string;
      }>(res);
      if (!res.ok || !data.project) {
        throw new Error(data.error || 'Could not generate sample video.');
      }
      let project = data.project;
      const activePreset = savedPresets.find((p) => p.id === selectedUploadPresetId);
      if (activePreset && project.clips.length > 0) {
        const styledClips = project.clips.map((c) =>
          applyPresetSettingsToClip(c, activePreset.settings)
        );
        const nextMode: VideoMode =
          activePreset.settings.cropMode === 'split'
            ? 'streamer'
            : activePreset.settings.videoMode || project.videoMode || 'standard';
        project = {
          ...project,
          videoMode: nextMode,
          clips: styledClips,
        };
        apiFetch(`/api/videos/${project.id}/clips`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clips: styledClips }),
        }).catch(() => undefined);
        apiFetch(`/api/videos/${project.id}/mode`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoMode: nextMode }),
        }).catch(() => undefined);
      }
      setProjects((prev) => [project, ...prev]);
      setActiveProjectId(project.id);
      setSampleLoading(false);
      if (project.clips.length > 0) {
        setSelectedClipId(project.clips[0].id);
        setCurrentTime(project.clips[0].startTime);
        setActiveTab(getPostUploadWorkspaceTab());
      } else {
        await runAnalysis(project.id);
      }
    } catch (err) {
      setSampleLoading(false);
      setErrorMessage(err instanceof Error ? err.message : 'Could not create sample video.');
    }
  };

  const handleSelectProject = (project: VideoProject) => {
    const firstClip = project.clips[0] || null;
    setSelectedClipId(firstClip ? firstClip.id : null);
    setCurrentTime(firstClip ? firstClip.startTime : 0);
    navigateTo('studio', { projectId: project.id });
  };

  const handleReuseProject = async (
    project: VideoProject,
    action: 'studio' | 'new-clips' | 'podcast'
  ) => {
    setErrorMessage(null);
    if (action === 'studio') {
      const firstClip = project.clips[0] || null;
      setSelectedClipId(firstClip ? firstClip.id : null);
      setCurrentTime(firstClip ? firstClip.startTime : 0);
      navigateTo('studio', { projectId: project.id });
      return;
    }
    if (action === 'podcast') {
      setSelectedClipId(project.clips[0]?.id || null);
      navigateTo('podcast', { projectId: project.id });
      return;
    }
    try {
      setAnalyzingStage('Preparing existing video with new settings (no upload needed)...');
      const res = await apiFetch(`/api/videos/${project.id}/reuse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoMode: settings.videoMode || 'standard',
          autoEditStyle: settings.autoEditStyle,
        }),
      });
      const data = await safeParseJson<{ project?: VideoProject; error?: string }>(res);
      if (!res.ok || !data.project) {
        throw new Error(data.error || 'Could not reuse uploaded video.');
      }
      const reusedProj = data.project;
      setProjects((prev) => [reusedProj, ...prev]);
      setActiveProjectId(reusedProj.id);
      if (autoAnalyze) {
        await runAnalysis(reusedProj.id);
      } else {
        setAnalyzingStage(null);
        setSelectedClipId(null);
        setCurrentTime(0);
        navigateTo('studio', { projectId: reusedProj.id });
      }
    } catch (err) {
      setAnalyzingStage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Could not reuse uploaded video.');
    }
  };

  const handleRestoreVaultEntry = async (
    entry: CachedLocalVideoMeta,
    action: 'studio' | 'new-clips' | 'podcast'
  ) => {
    setErrorMessage(null);
    const [found, snapshot] = await Promise.all([
      getLocalVaultFile(entry.cacheKey),
      getProjectSnapshotFromVault(entry.cacheKey),
    ]);
    if (!found || !found.file) {
      setErrorMessage('Cached browser copy is no longer available.');
      await removeLocalVaultEntry(entry.cacheKey);
      await refreshLocalVault();
      return;
    }
    const allowAudio = Boolean(entry.mimeType?.startsWith('audio/'));
    const hasSavedClips = Boolean(snapshot && Array.isArray(snapshot.clips) && snapshot.clips.length > 0);
    const restored = await handleUploadFile(found.file, {
      allowAudio,
      stayInPodcastStudio: action === 'podcast',
      skipAutoAnalyze: action === 'studio' && hasSavedClips,
    });
    if (!restored) return;

    if (action === 'new-clips') {
      await runAnalysis(restored.id);
      return;
    }

    if (action === 'studio' && hasSavedClips && snapshot) {
      try {
        const res = await apiFetch(`/api/videos/${restored.id}/clips`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clips: snapshot.clips }),
        });
        if (snapshot.videoMode) {
          await apiFetch(`/api/videos/${restored.id}/mode`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoMode: snapshot.videoMode }),
          }).catch(() => undefined);
        }
        const data = await safeParseJson<{ project?: VideoProject }>(res);
        const mergedProject: VideoProject = data.project || {
          ...restored,
          clips: snapshot.clips,
          videoMode: snapshot.videoMode || restored.videoMode,
        };
        setProjects((prev) =>
          prev.map((p) => (p.id === mergedProject.id ? mergedProject : p))
        );
        setActiveProjectId(mergedProject.id);
        const firstClip = mergedProject.clips[0] || null;
        setSelectedClipId(firstClip ? firstClip.id : null);
        setCurrentTime(firstClip ? firstClip.startTime : 0);
        setActiveTab('studio');
        setVaultNotice({
          tone: 'success',
          text: `Restored "${entry.originalName}" with ${snapshot.clips.length} saved clip${snapshot.clips.length === 1 ? '' : 's'}.`,
        });
      } catch {
        setActiveTab('studio');
      }
    }
  };

  const handleRemoveVaultEntry = async (cacheKey: string) => {
    await removeLocalVaultEntry(cacheKey);
    await refreshLocalVault();
    setVaultNotice({
      tone: 'info',
      text: 'Removed cached copy from this browser.',
    });
  };

  const handleTogglePinVaultEntry = async (cacheKey: string, nextPinned: boolean) => {
    const ok = await setLocalVaultEntryPinned(cacheKey, nextPinned);
    if (ok) {
      await refreshLocalVault();
      setVaultNotice({
        tone: 'info',
        text: nextPinned
          ? 'Pinned locally — protected from Clear Unused and project deletion.'
          : 'Unpinned local copy.',
      });
    }
  };

  const handleProtectVaultStorage = async () => {
    const granted = await requestPersistentVaultStorage();
    await refreshLocalVault();
    setVaultNotice(
      granted
        ? {
            tone: 'success',
            text: 'Browser persistent storage granted — your saved videos are protected from auto-cleanup.',
          }
        : {
            tone: 'warning',
            text: 'Browser kept storage in standard mode. Bookmarking this site or clearing browser tabs can help keep videos longer.',
          }
    );
  };

  const handleClearUnusedVaultEntries = async () => {
    const { removedCount, freedBytes } = await clearUnpinnedLocalVaultEntries();
    await refreshLocalVault();
    if (removedCount === 0) {
      setVaultNotice({
        tone: 'info',
        text: 'No unpinned cached videos to clear.',
      });
      return;
    }
    const freedLabel =
      freedBytes >= 1024 * 1024 * 1024
        ? `${(freedBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
        : `${Math.max(1, Math.round(freedBytes / (1024 * 1024)))} MB`;
    setVaultNotice({
      tone: 'success',
      text: `Cleared ${removedCount} unpinned cached video${removedCount === 1 ? '' : 's'} (freed ${freedLabel}).`,
    });
  };

  const handleDeleteProject = async (projectId: string) => {
    const targetProj = projects.find((p) => p.id === projectId);
    try {
      await apiFetch(`/api/videos/${projectId}`, { method: 'DELETE' });
      const remaining = projectsRef.current.filter((p) => p.id !== projectId);
      setProjects(remaining);
      if (quickEditProjectId === projectId) {
        setQuickEditProjectId(null);
      }
      if (activeProjectId === projectId) {
        const fallback = remaining[0] || null;
        setActiveProjectId(fallback ? fallback.id : null);
        setSelectedClipId(fallback?.clips[0]?.id || null);
      }
      if (targetProj) {
        const stillUsed = remaining.some(
          (p) =>
            (targetProj.contentSignature &&
              p.contentSignature === targetProj.contentSignature) ||
            (p.originalName === targetProj.originalName && p.sizeBytes === targetProj.sizeBytes)
        );
        if (!stillUsed) {
          const matchedVault = findMatchingVaultEntry(targetProj, localVaultEntries);
          if (!matchedVault?.pinned) {
            void removeLocalVaultForProject(targetProj).then(() => refreshLocalVault());
          }
        }
      }
    } catch {
      setErrorMessage('Could not delete project.');
    }
  };

  const persistClipsDebounced = (projectId: string, clips: ClipCandidate[]) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      apiFetch(`/api/videos/${projectId}/clips`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips }),
      }).catch(() => undefined);
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (proj) {
        void saveProjectSnapshotToVault({ ...proj, clips }).then(() =>
          refreshLocalVault()
        );
      }
    }, 400);
  };

  const commitClipsWithHistory = (
    projectId: string,
    computeNextClips: (prevClips: ClipCandidate[]) => ClipCandidate[],
    opts?: { coalesceKey?: string; videoMode?: VideoMode }
  ): ClipCandidate[] | null => {
    const currentProject = projectsRef.current.find((p) => p.id === projectId);
    if (!currentProject) return null;
    const prevClips = currentProject.clips;
    const nextClips = computeNextClips(prevClips);

    const nextProjects = projectsRef.current.map((p) =>
      p.id === projectId
        ? {
            ...p,
            ...(opts?.videoMode !== undefined ? { videoMode: opts.videoMode } : {}),
            clips: nextClips,
          }
        : p
    );
    projectsRef.current = nextProjects;
    setProjects(nextProjects);

    const now = Date.now();
    const key = opts?.coalesceKey;
    const canCoalesce = Boolean(
      key &&
        lastClipHistoryKeyRef.current &&
        lastClipHistoryKeyRef.current.projectId === projectId &&
        lastClipHistoryKeyRef.current.coalesceKey === key &&
        now - lastClipHistoryKeyRef.current.at < 650
    );

    setClipHistoryByProject((prev) => {
      const cur = prev[projectId] || { past: [], future: [] };
      const nextPast =
        canCoalesce && cur.past.length > 0
          ? cur.past
          : [...cur.past, prevClips].slice(-40);
      return {
        ...prev,
        [projectId]: {
          past: nextPast,
          future: [],
        },
      };
    });

    lastClipHistoryKeyRef.current = key ? { projectId, coalesceKey: key, at: now } : null;
    persistClipsDebounced(projectId, nextClips);
    return nextClips;
  };

  const activeProjectHistory = activeProject
    ? clipHistoryByProject[activeProject.id] || { past: [], future: [] }
    : { past: [], future: [] };
  const canUndoClip = activeProjectHistory.past.length > 0;
  const canRedoClip = activeProjectHistory.future.length > 0;

  const handleUndoClipEdit = useCallback(() => {
    if (!activeProject) return;
    const entry = clipHistoryByProject[activeProject.id];
    if (!entry || entry.past.length === 0) return;

    const prevClips = entry.past[entry.past.length - 1];
    const nextPast = entry.past.slice(0, -1);
    const nextFuture = [activeProject.clips, ...entry.future].slice(0, 40);

    setClipHistoryByProject((prev) => ({
      ...prev,
      [activeProject.id]: { past: nextPast, future: nextFuture },
    }));
    lastClipHistoryKeyRef.current = null;

    const nextProjects = projectsRef.current.map((p) =>
      p.id === activeProject.id ? { ...p, clips: prevClips } : p
    );
    projectsRef.current = nextProjects;
    setProjects(nextProjects);

    const restored = prevClips.find(
      (c) => !activeProject.clips.some((cur) => cur.id === c.id)
    );
    if (restored) {
      setSelectedClipId(restored.id);
    } else if (!prevClips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(prevClips[0]?.id || null);
    }

    persistClipsDebounced(activeProject.id, prevClips);
  }, [activeProject, clipHistoryByProject, selectedClipId]);

  const handleRedoClipEdit = useCallback(() => {
    if (!activeProject) return;
    const entry = clipHistoryByProject[activeProject.id];
    if (!entry || entry.future.length === 0) return;

    const nextClips = entry.future[0];
    const nextFuture = entry.future.slice(1);
    const nextPast = [...entry.past, activeProject.clips].slice(-40);

    setClipHistoryByProject((prev) => ({
      ...prev,
      [activeProject.id]: { past: nextPast, future: nextFuture },
    }));
    lastClipHistoryKeyRef.current = null;

    const nextProjects = projectsRef.current.map((p) =>
      p.id === activeProject.id ? { ...p, clips: nextClips } : p
    );
    projectsRef.current = nextProjects;
    setProjects(nextProjects);

    const readded = nextClips.find(
      (c) => !activeProject.clips.some((cur) => cur.id === c.id)
    );
    if (readded) {
      setSelectedClipId(readded.id);
    } else if (!nextClips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(nextClips[0]?.id || null);
    }

    persistClipsDebounced(activeProject.id, nextClips);
  }, [activeProject, clipHistoryByProject, selectedClipId]);

  const handleUpdateClip = (clipId: string, patch: Partial<ClipCandidate>) => {
    if (!activeProject) return;
    const coalesceKey = `clip:${clipId}:${Object.keys(patch).sort().join(',')}`;
    commitClipsWithHistory(
      activeProject.id,
      (prevClips) =>
        prevClips.map((c) => {
          if (c.id !== clipId) return c;
          const nextClip: ClipCandidate = { ...c, ...patch };
          // Track manual user overrides against preset origin so user edits are never silently lost
          if (
            nextClip.presetOrigin &&
            patch.presetOrigin === undefined &&
            patch.userOverrides === undefined
          ) {
            nextClip.userOverrides = computePresetUserOverrides(nextClip, nextClip.presetOrigin);
          }
          if (
            nextClip.endingEffect === 'skull' &&
            !nextClip.skullConfig?.customImageDataUrl &&
            patch.skullConfig?.customImageDataUrl === undefined
          ) {
            const activeAsset =
              customSkulls.find((s) => s.id === activeCustomSkullId) || customSkulls[0];
            if (activeAsset) {
              nextClip.skullConfig = {
                ...(nextClip.skullConfig || {}),
                customImageId: activeAsset.id,
                customImageName: activeAsset.name,
                customImageDataUrl: activeAsset.dataUrl,
              };
            }
          }
          return nextClip;
        }),
      { coalesceKey }
    );
  };

  const handleUploadCustomSkull = async (
    file: File,
    clipId?: string
  ): Promise<CustomSkullAsset | null> => {
    const asset = await normalizeCustomSkullFile(file);
    const nextList = [asset, ...customSkulls.filter((s) => s.id !== asset.id)].slice(0, 16);
    setCustomSkulls(nextList);
    setActiveCustomSkullId(asset.id);
    saveLocalSkullLibrary(nextList, authUser?.id);
    saveActiveSkullId(asset.id, authUser?.id);
    if (authUser) {
      queueUserDataSync({ customSkulls: nextList, activeCustomSkullId: asset.id });
    }
    if (clipId && activeProject) {
      commitClipsWithHistory(
        activeProject.id,
        (prevClips) =>
          prevClips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  endingEffect: 'skull',
                  skullConfig: {
                    ...(c.skullConfig || {}),
                    customImageId: asset.id,
                    customImageName: asset.name,
                    customImageDataUrl: asset.dataUrl,
                  },
                }
              : c
          ),
        { coalesceKey: `skull-upload:${clipId}` }
      );
    }
    return asset;
  };

  const handleSelectCustomSkull = (asset: CustomSkullAsset | null, clipId?: string) => {
    const nextId = asset?.id || '';
    if (asset) {
      setActiveCustomSkullId(nextId);
      saveActiveSkullId(nextId, authUser?.id);
      if (authUser) {
        queueUserDataSync({ activeCustomSkullId: nextId });
      }
    }
    if (clipId && activeProject) {
      commitClipsWithHistory(
        activeProject.id,
        (prevClips) =>
          prevClips.map((c) => {
            if (c.id !== clipId) return c;
            const prevCfg = { ...(c.skullConfig || {}) };
            if (asset) {
              prevCfg.customImageId = asset.id;
              prevCfg.customImageName = asset.name;
              prevCfg.customImageDataUrl = asset.dataUrl;
            } else {
              delete prevCfg.customImageId;
              delete prevCfg.customImageName;
              delete prevCfg.customImageDataUrl;
            }
            return {
              ...c,
              skullConfig: prevCfg,
            };
          }),
        { coalesceKey: `skull-select:${clipId}` }
      );
    }
  };

  const handleDeleteCustomSkull = (skullId: string) => {
    const nextList = customSkulls.filter((s) => s.id !== skullId);
    const nextActiveId =
      activeCustomSkullId === skullId ? nextList[0]?.id || '' : activeCustomSkullId;
    setCustomSkulls(nextList);
    setActiveCustomSkullId(nextActiveId);
    saveLocalSkullLibrary(nextList, authUser?.id);
    saveActiveSkullId(nextActiveId, authUser?.id);
    if (authUser) {
      queueUserDataSync({ customSkulls: nextList, activeCustomSkullId: nextActiveId });
    }
    if (activeProject) {
      commitClipsWithHistory(
        activeProject.id,
        (prevClips) =>
          prevClips.map((c) => {
            if (c.skullConfig?.customImageId !== skullId) return c;
            const nextCfg = { ...c.skullConfig };
            delete nextCfg.customImageId;
            delete nextCfg.customImageName;
            delete nextCfg.customImageDataUrl;
            return { ...c, skullConfig: nextCfg };
          }),
        { coalesceKey: `skull-delete:${skullId}` }
      );
    }
  };

  const handleApplyWatermarkToAll = (watermark: WatermarkConfig | undefined) => {
    if (!activeProject) return;
    commitClipsWithHistory(
      activeProject.id,
      (prevClips) =>
        prevClips.map((c) => ({
          ...c,
          watermark: watermark ? { ...watermark } : undefined,
        })),
      { coalesceKey: 'watermark-all' }
    );
  };

  const handleApplySignatureToAll = (signature: SignatureConfig | undefined) => {
    if (!activeProject) return;
    commitClipsWithHistory(
      activeProject.id,
      (prevClips) =>
        prevClips.map((c) => ({
          ...c,
          signature: signature ? { ...signature } : undefined,
        })),
      { coalesceKey: 'signature-all' }
    );
  };

  const handleSaveSignature = (asset: SavedSignatureAsset) => {
    setSavedSignatures((prev) => {
      const next = [asset, ...prev.filter((s) => s.id !== asset.id)].slice(0, 25);
      saveLocalSignatures(next, authUser?.id);
      if (authUser) {
        queueUserDataSync({ savedSignatures: next });
      }
      return next;
    });
  };

  const handleDeleteSavedSignature = (id: string) => {
    setSavedSignatures((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveLocalSignatures(next, authUser?.id);
      if (authUser) {
        queueUserDataSync({ savedSignatures: next });
      }
      return next;
    });
  };

  const handleSavePreset = async (
    name: string,
    clip: ClipCandidate,
    mode: VideoMode
  ): Promise<SavedClipPreset | null> => {
    const cleanName = name.trim().slice(0, 60);
    if (!cleanName) return null;
    const presetSettings = extractPresetSettingsFromClip(clip, mode);
    const optimistic: SavedClipPreset = {
      id: `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      createdAt: new Date().toISOString(),
      settings: presetSettings,
    };
    setSavedPresets((prev) => {
      const next = [optimistic, ...prev].slice(0, 50);
      saveLocalPresets(next);
      return next;
    });
    try {
      const res = await apiFetch('/api/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(optimistic),
      });
      const data = await safeParseJson<{ preset?: SavedClipPreset; presets?: SavedClipPreset[] }>(res);
      if (res.ok && Array.isArray(data.presets)) {
        setSavedPresets(data.presets);
        saveLocalPresets(data.presets, authUser?.id);
        return data.preset || optimistic;
      }
    } catch {
      // Keep local preset even if server save fails offline
    }
    return optimistic;
  };

  const handleApplyPresetToClip = (clipId: string, preset: SavedClipPreset) => {
    if (!activeProject) return;
    const targetMode: VideoMode =
      preset.settings.cropMode === 'split'
        ? 'streamer'
        : preset.settings.videoMode || activeProject.videoMode || 'standard';
    commitClipsWithHistory(
      activeProject.id,
      (prevClips) =>
        prevClips.map((c) => (c.id === clipId ? applyPresetSettingsToClip(c, preset.settings) : c)),
      { videoMode: targetMode }
    );
    if (targetMode !== (activeProject.videoMode || 'standard')) {
      apiFetch(`/api/videos/${activeProject.id}/mode`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoMode: targetMode }),
      }).catch(() => undefined);
    }
  };

  const handleApplyPresetToAllClips = (preset: SavedClipPreset) => {
    if (!activeProject) return;
    const targetMode: VideoMode =
      preset.settings.cropMode === 'split'
        ? 'streamer'
        : preset.settings.videoMode || activeProject.videoMode || 'standard';
    commitClipsWithHistory(
      activeProject.id,
      (prevClips) => prevClips.map((c) => applyPresetSettingsToClip(c, preset.settings)),
      { videoMode: targetMode }
    );
    if (targetMode !== (activeProject.videoMode || 'standard')) {
      apiFetch(`/api/videos/${activeProject.id}/mode`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoMode: targetMode }),
      }).catch(() => undefined);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    setSavedPresets((prev) => {
      const next = prev.filter((p) => p.id !== presetId);
      saveLocalPresets(next, authUser?.id);
      return next;
    });
    if (selectedUploadPresetId === presetId) {
      handleSelectUploadPresetId('');
    }
    try {
      await apiFetch(`/api/presets/${encodeURIComponent(presetId)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore offline delete errors
    }
  };

  const handleImportPresets = async (
    rawPayload: unknown,
    fallbackName?: string,
    opts?: { selectFirstForUpload?: boolean; applyToClipId?: string }
  ): Promise<{ imported: SavedClipPreset[]; error?: string }> => {
    const parsed = parseImportedPresets(rawPayload, fallbackName);
    if (parsed.presets.length === 0) {
      return {
        imported: [],
        error: parsed.error || 'Could not find a valid KlipCut preset in this file.',
      };
    }

    setSavedPresets((prev) => {
      const next = mergeImportedPresets(prev, parsed.presets);
      saveLocalPresets(next, authUser?.id);
      return next;
    });

    if (opts?.selectFirstForUpload && parsed.presets[0]) {
      handleSelectUploadPresetId(parsed.presets[0].id);
    }
    if (opts?.applyToClipId && parsed.presets[0]) {
      handleApplyPresetToClip(opts.applyToClipId, parsed.presets[0]);
    }

    try {
      const res = await apiFetch('/api/presets/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload: rawPayload, fallbackName }),
      });
      const data = await safeParseJson<{
        presets?: SavedClipPreset[];
        importedPresets?: SavedClipPreset[];
      }>(res);
      if (res.ok && Array.isArray(data.presets)) {
        setSavedPresets(data.presets);
        saveLocalPresets(data.presets, authUser?.id);
        return { imported: data.importedPresets || parsed.presets };
      }
    } catch {
      // Keep locally imported presets even if offline
    }

    return { imported: parsed.presets };
  };

  const handleSaveCampaign = async (profile: CampaignProfile): Promise<CampaignProfile | null> => {
    const clean = sanitizeCampaignProfile(profile);
    if (!clean) return null;
    clean.updatedAt = new Date().toISOString();

    setCampaigns((prev) => {
      const next = [clean, ...prev.filter((c) => c.id !== clean.id)].slice(0, 50);
      saveLocalCampaigns(next);
      return next;
    });

    try {
      const res = await apiFetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clean),
      });
      const data = await safeParseJson<{
        campaign?: CampaignProfile;
        campaigns?: CampaignProfile[];
      }>(res);
      if (res.ok && Array.isArray(data.campaigns)) {
        setCampaigns(data.campaigns);
        saveLocalCampaigns(data.campaigns);
        return data.campaign || clean;
      }
    } catch {
      // Keep local campaign profile if server request fails
    }
    return clean;
  };

  const handleDeleteCampaign = async (campaignId: string): Promise<void> => {
    setCampaigns((prev) => {
      const next = prev.filter((c) => c.id !== campaignId);
      saveLocalCampaigns(next);
      return next;
    });

    const affected = projectsRef.current.filter((p) => p.campaignProfileId === campaignId);
    if (affected.length > 0) {
      const nextProjects = projectsRef.current.map((p) =>
        p.campaignProfileId === campaignId ? { ...p, campaignProfileId: null } : p
      );
      projectsRef.current = nextProjects;
      setProjects(nextProjects);
      for (const proj of affected) {
        apiFetch(`/api/videos/${proj.id}/campaign`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ campaignProfileId: null }),
        }).catch(() => undefined);
      }
    }

    try {
      await apiFetch(`/api/campaigns/${encodeURIComponent(campaignId)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore offline delete error
    }
  };

  const handleSelectProjectCampaign = async (
    projectId: string,
    campaignProfileId: string | null
  ): Promise<void> => {
    const normalizedId = campaignProfileId && campaignProfileId.trim() ? campaignProfileId.trim() : null;
    const nextProjects = projectsRef.current.map((p) =>
      p.id === projectId ? { ...p, campaignProfileId: normalizedId } : p
    );
    projectsRef.current = nextProjects;
    setProjects(nextProjects);
    try {
      await apiFetch(`/api/videos/${projectId}/campaign`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignProfileId: normalizedId }),
      });
    } catch {
      // ignore offline sync error
    }
  };

  const handleSwitchVideoMode = async (mode: VideoMode) => {
    if (!activeProject) return;
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? { ...p, videoMode: mode } : p))
    );
    try {
      await apiFetch(`/api/videos/${activeProject.id}/mode`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoMode: mode }),
      });
    } catch {
      // ignore offline sync error
    }
  };

  const handleCreateCustomClip = (startTime: number, endTime: number, titleHint?: string) => {
    if (!activeProject) return;
    const safeStart = Math.max(0, Math.min(startTime, Math.max(0, activeProject.duration - 2)));
    const safeEnd = Math.min(activeProject.duration, Math.max(safeStart + 2, endTime));
    const isGamingHookMode = activeProject.videoMode === 'gaming-hook';
    const autoApplyAi = !isGamingHookMode && settings.autoApplyAiEdits !== false;
    const autoSfxOn = autoApplyAi && settings.autoSfx !== false;
    const selectedPreset = savedPresets.find((p) => p.id === selectedUploadPresetId);
    const baseClip: ClipCandidate = {
      id: `clip_custom_${Date.now().toString(36)}`,
      title: titleHint ? titleHint : `Custom Clip (${Math.round(safeEnd - safeStart)}s)`,
      hook: 'Custom user selection',
      viralityScore: 80,
      scoreBreakdown: { hook: 80, flow: 80, value: 80, trend: 80 },
      category: 'Custom',
      startTime: Number(safeStart.toFixed(2)),
      endTime: Number(safeEnd.toFixed(2)),
      reason: 'Manually selected clip boundaries from timeline.',
      focusX: 0.5,
      aspectRatio: settings.aspectRatio,
      cropMode: 'fill',
      colorGrade: autoApplyAi ? 'viral-hdr' : 'none',
      sharpness: autoApplyAi ? 35 : 0,
      ccBrightness: 0,
      ccContrast: 0,
      ccSaturation: 0,
      beatPulse: autoApplyAi && activeProject.videoMode === 'streamer',
      impactShake: false,
      impactFlash: false,
      endingEffect: 'none',
      captionStyle: autoApplyAi ? 'hormozi' : 'none',
      captionAnimation: isGamingHookMode ? 'none' : 'word-pop',
      captionMode: 'phrase',
      captionOffset: 0,
      captionPosition: 'bottom',
      captionSize: 'md',
      onScreenTextEnabled: autoApplyAi,
      onScreenTextStyle: 'white-box',
      onScreenTextAnimation: 'none',
      onScreenTextPosition: 'top',
      onScreenTextX: 50,
      onScreenTextY: 12,
      onScreenTextSize: 1,
      onScreenTexts: [],
      gamingHookBanner: isGamingHookMode
        ? { ...DEFAULT_GAMING_HOOK_BANNER, enabled: true }
        : undefined,
      sfxEnabled: autoSfxOn,
      sfxCues: [],
      backgroundMusicEnabled: false,
      backgroundMusicTrack: 'none',
      backgroundMusicVolume: 0.42,
      backgroundMusicStartBoundSec: 46,
      backgroundMusicEndSec: 113,
      captions: [],
      isCustom: true,
    };
    const newClip: ClipCandidate = selectedPreset
      ? applyPresetSettingsToClip(baseClip, selectedPreset.settings)
      : baseClip;

    const updatedClips =
      commitClipsWithHistory(activeProject.id, (prevClips) => [newClip, ...prevClips]) || [];
    setSelectedClipId(newClip.id);
    setCurrentTime(newClip.startTime);
    setSeekRequest({ time: newClip.startTime, seq: Date.now() });
    setActiveTab('studio');

    if (autoSfxOn) {
      handleRegenerateAllAi(newClip);
    } else if (autoApplyAi) {
      handleSyncCaptions(newClip);
      handleGenerateOnScreenText(newClip, 'hook', '');
    } else if (!isGamingHookMode) {
      handleSyncCaptions(newClip);
    }
    void updatedClips;
  };

  const handleDeleteClip = (clipId: string) => {
    if (!activeProject) return;
    const updatedClips =
      commitClipsWithHistory(activeProject.id, (prevClips) =>
        prevClips.filter((c) => c.id !== clipId)
      ) || [];
    if (selectedClipId === clipId) {
      setSelectedClipId(updatedClips[0]?.id || null);
    }
  };

  const handleDuplicateClip = (clip: ClipCandidate) => {
    if (!activeProject) return;
    const copy: ClipCandidate = {
      ...clip,
      id: `clip_copy_${Date.now().toString(36)}`,
      title: `${clip.title} (Copy)`,
      splitTopCrop: clip.splitTopCrop ? { ...clip.splitTopCrop } : undefined,
      splitBottomCrop: clip.splitBottomCrop ? { ...clip.splitBottomCrop } : undefined,
      captions: clip.captions.map((b, idx) => ({
        ...b,
        id: `cap_cp_${Date.now().toString(36)}_${idx}`,
      })),
      onScreenTexts: (clip.onScreenTexts || []).map((t, idx) => ({
        ...t,
        id: `ost_cp_${Date.now().toString(36)}_${idx}`,
      })),
      isCustom: true,
    };
    commitClipsWithHistory(activeProject.id, (prevClips) => [copy, ...prevClips]);
    setSelectedClipId(copy.id);
    setCurrentTime(copy.startTime);
    setSeekRequest({ time: copy.startTime, seq: Date.now() });
  };

  const handleSplitClipAtTime = (clip: ClipCandidate, splitTime: number) => {
    if (!activeProject) return;
    const minSeg = 1.0;
    const safeSplit = Number(splitTime.toFixed(2));
    if (safeSplit <= clip.startTime + minSeg || safeSplit >= clip.endTime - minSeg) {
      return;
    }
    const baseTitle = clip.title.replace(/ \(Part [12]\)$/, '');
    const ts = Date.now().toString(36);
    const firstPart: ClipCandidate = {
      ...clip,
      title: `${baseTitle} (Part 1)`,
      endTime: safeSplit,
      captions: clip.captions.filter((c) => c.start < safeSplit),
      sfxCues: (clip.sfxCues || []).filter((cue) => cue.time <= safeSplit),
      aiEditDecisions: (clip.aiEditDecisions || []).filter((d) => d.startTime < safeSplit),
    };
    const secondPart: ClipCandidate = {
      ...clip,
      id: `clip_split_${ts}`,
      title: `${baseTitle} (Part 2)`,
      startTime: safeSplit,
      splitTopCrop: clip.splitTopCrop ? { ...clip.splitTopCrop } : undefined,
      splitBottomCrop: clip.splitBottomCrop ? { ...clip.splitBottomCrop } : undefined,
      captions: clip.captions
        .filter((c) => c.end > safeSplit)
        .map((c, idx) => ({
          ...c,
          id: `cap_sp_${ts}_${idx}`,
          start: Number(Math.max(safeSplit, c.start).toFixed(2)),
        })),
      onScreenTexts: (clip.onScreenTexts || []).map((t, idx) => ({
        ...t,
        id: `ost_sp_${ts}_${idx}`,
      })),
      sfxCues: (clip.sfxCues || []).filter((cue) => cue.time >= safeSplit),
      aiEditDecisions: (clip.aiEditDecisions || []).filter((d) => d.endTime > safeSplit),
      isCustom: true,
    };

    commitClipsWithHistory(activeProject.id, (prevClips) =>
      prevClips.flatMap((item) => (item.id === clip.id ? [firstPart, secondPart] : [item]))
    );
    setSelectedClipId(secondPart.id);
    setCurrentTime(safeSplit);
    setSeekRequest({ time: safeSplit, seq: Date.now() });
  };

  const handleSyncCaptions = async (clip: ClipCandidate, language?: SubtitleLanguage) => {
    if (!activeProject) return;
    setErrorMessage(null);
    const seq = ++captionSyncSeqRef.current;
    const latestClipAtStart =
      projectsRef.current
        .find((p) => p.id === activeProject.id)
        ?.clips.find((c) => c.id === clip.id) || clip;
    const chosenLang = language || latestClipAtStart.subtitleLanguage || 'auto';
    // Make sure the newly chosen language is immediately reflected in client state
    if (language && latestClipAtStart.subtitleLanguage !== language) {
      handleUpdateClip(clip.id, { subtitleLanguage: language });
    }
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/captions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startTime: clip.startTime,
            endTime: clip.endTime,
            title: clip.title,
            language: chosenLang,
            contextHint: activeProject.analysisSettings?.focusTopic || '',
          }),
        }
      );
      const data = await safeParseJson<{
        captions?: ClipCandidate['captions'];
        language?: SubtitleLanguage;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Caption sync failed.');
      // Drop stale responses if a newer caption sync started after this one
      if (seq !== captionSyncSeqRef.current) return;
      const nextCaptions = data.captions || [];
      if (nextCaptions.length === 0) {
        throw new Error('No speech or subtitles were detected in this clip.');
      }
      const currentClipNow = projectsRef.current
        .find((p) => p.id === activeProject.id)
        ?.clips.find((c) => c.id === clip.id);
      // Never overwrite a newer language the user selected while this request was running
      const resolvedLang =
        currentClipNow?.subtitleLanguage && currentClipNow.subtitleLanguage !== chosenLang
          ? currentClipNow.subtitleLanguage
          : data.language || chosenLang;
      if (currentClipNow?.subtitleLanguage && currentClipNow.subtitleLanguage !== chosenLang) {
        return;
      }
      handleUpdateClip(clip.id, {
        captions: nextCaptions,
        subtitleLanguage: resolvedLang,
        captionStyle:
          (currentClipNow?.captionStyle ?? clip.captionStyle) === 'none'
            ? (currentClipNow?.cropMode ?? clip.cropMode) === 'split'
              ? 'reaction-pop'
              : 'hormozi'
            : currentClipNow?.captionStyle ?? clip.captionStyle,
      });
    } catch (err) {
      if (seq !== captionSyncSeqRef.current) return;
      const msg = err instanceof Error ? err.message : 'Caption sync failed.';
      setErrorMessage(msg);
      throw new Error(msg);
    }
  };

  const handleAutoSubtitleAll = async (language: SubtitleLanguage = 'auto', forceAll = false) => {
    if (!activeProject) return;
    setErrorMessage(null);
    try {
      const res = await apiFetch(`/api/videos/${activeProject.id}/auto-subtitles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, forceAll }),
      });
      const data = await safeParseJson<{
        project?: VideoProject;
        updatedCount?: number;
        error?: string;
      }>(res);
      if (!res.ok || !data.project) {
        throw new Error(data.error || 'Auto-subtitling failed.');
      }
      setProjects((prev) =>
        prev.map((p) => (p.id === data.project!.id ? data.project! : p))
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Auto-subtitling failed.');
    }
  };

  const handleGenerateOnScreenText = async (
    clip: ClipCandidate,
    mode: OnScreenTextAiMode,
    customPrompt: string,
    opts?: {
      preserveExistingOverlayStyle?: boolean;
      projectId?: string;
      language?: SubtitleLanguage;
    }
  ): Promise<OnScreenTextItem[] | null> => {
    const targetProject =
      (opts?.projectId ? projectsRef.current.find((p) => p.id === opts.projectId) : null) ||
      quickEditProject ||
      activeProject;
    if (!targetProject) return null;
    setErrorMessage(null);
    try {
      const res = await apiFetch(
        `/api/videos/${targetProject.id}/clips/${clip.id}/onscreen-text`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startTime: clip.startTime,
            endTime: clip.endTime,
            title: clip.title,
            hook: clip.hook,
            reason: clip.reason,
            category: clip.category,
            mode,
            customPrompt,
            language: opts?.language || clip.subtitleLanguage || 'auto',
            captions: clip.captions,
          }),
        }
      );
      const data = await safeParseJson<{
        onScreenTexts?: ClipCandidate['onScreenTexts'];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to generate on-screen text.');
      const nextTexts = data.onScreenTexts || [];
      if (opts?.preserveExistingOverlayStyle) {
        handleUpdateClip(clip.id, {
          onScreenTextEnabled: true,
          onScreenTexts: nextTexts,
        });
      } else {
        handleUpdateClip(clip.id, {
          onScreenTextEnabled: true,
          onScreenTextStyle: clip.onScreenTextStyle || 'white-box',
          onScreenTextAnimation: clip.onScreenTextAnimation || 'none',
          onScreenTextPosition: clip.onScreenTextPosition || 'top',
          onScreenTexts: nextTexts,
        });
      }
      return nextTexts;
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to generate on-screen text.'
      );
      return null;
    }
  };

  const handleAutoSfx = async (clip: ClipCandidate, intensity: SfxIntensity = 'balanced') => {
    if (!activeProject) return;
    setErrorMessage(null);
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/auto-sfx`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startTime: clip.startTime,
            endTime: clip.endTime,
            title: clip.title,
            hook: clip.hook,
            endingEffect: clip.endingEffect || 'none',
            beatPulse: Boolean(clip.beatPulse),
            impactShake: Boolean(clip.impactShake),
            intensity,
            captions: clip.captions,
          }),
        }
      );
      const data = await safeParseJson<{
        sfxCues?: ClipCandidate['sfxCues'];
        sfxEnabled?: boolean;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI Auto SFX.');
      handleUpdateClip(clip.id, {
        sfxEnabled: true,
        sfxCues: data.sfxCues || [],
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate AI Auto SFX.');
    }
  };

  const handleRegenerateAllAi = async (
    clip: ClipCandidate,
    opts?: { language?: SubtitleLanguage; intensity?: SfxIntensity }
  ) => {
    if (!activeProject) return;
    setErrorMessage(null);
    const seq = ++captionSyncSeqRef.current;
    const chosenLang = opts?.language || clip.subtitleLanguage || 'auto';
    const chosenIntensity = opts?.intensity || 'balanced';
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/regenerate-all-ai`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            startTime: clip.startTime,
            endTime: clip.endTime,
            title: clip.title,
            hook: clip.hook,
            language: chosenLang,
            intensity: chosenIntensity,
            endingEffect: clip.endingEffect || 'none',
            beatPulse: Boolean(clip.beatPulse),
            impactShake: Boolean(clip.impactShake),
          }),
        }
      );
      const data = await safeParseJson<{
        captions?: ClipCandidate['captions'];
        subtitleLanguage?: SubtitleLanguage;
        captionStyle?: ClipCandidate['captionStyle'];
        onScreenTextEnabled?: boolean;
        onScreenTexts?: ClipCandidate['onScreenTexts'];
        sfxEnabled?: boolean;
        sfxCues?: ClipCandidate['sfxCues'];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to regenerate AI edits.');
      if (seq !== captionSyncSeqRef.current) return;
      const currentClipNow = projectsRef.current
        .find((p) => p.id === activeProject.id)
        ?.clips.find((c) => c.id === clip.id);
      const languageChangedDuringRun =
        Boolean(currentClipNow?.subtitleLanguage) &&
        currentClipNow?.subtitleLanguage !== chosenLang;
      handleUpdateClip(clip.id, {
        ...(languageChangedDuringRun
          ? {}
          : {
              captions: data.captions || [],
              subtitleLanguage: data.subtitleLanguage || chosenLang,
            }),
        captionStyle:
          data.captionStyle ||
          (clip.captionStyle === 'none'
            ? clip.cropMode === 'split'
              ? 'reaction-pop'
              : 'hormozi'
            : clip.captionStyle),
        onScreenTextEnabled: data.onScreenTextEnabled ?? true,
        onScreenTextStyle: clip.onScreenTextStyle || 'white-box',
        onScreenTextAnimation: clip.onScreenTextAnimation || 'none',
        onScreenTextPosition: clip.onScreenTextPosition || 'top',
        onScreenTexts: data.onScreenTexts || [],
        sfxEnabled: data.sfxEnabled ?? true,
        sfxCues: data.sfxCues || [],
      });
    } catch (err) {
      if (seq !== captionSyncSeqRef.current) return;
      setErrorMessage(err instanceof Error ? err.message : 'Failed to regenerate AI edits.');
    }
  };

  const handleAiTrimClip = async (
    clip: ClipCandidate
  ): Promise<{ startTime: number; endTime: number; reason: string } | null> => {
    if (!activeProject) return null;
    setErrorMessage(null);
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/ai-trim`,
        {
          method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startTime: clip.startTime,
          endTime: clip.endTime,
          captions: clip.captions,
        }),
      });
      const data = await safeParseJson<{
        startTime?: number;
        endTime?: number;
        reason?: string;
        error?: string;
      }>(res);
      if (!res.ok || typeof data.startTime !== 'number' || typeof data.endTime !== 'number') {
        throw new Error(data.error || 'AI Smart Trim failed.');
      }
      handleUpdateClip(clip.id, {
        startTime: data.startTime,
        endTime: data.endTime,
      });
      setSeekRequest({ time: data.startTime, seq: Date.now() });
      return {
        startTime: data.startTime,
        endTime: data.endTime,
        reason: data.reason || 'Trimmed silence around clip edges.',
      };
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI Smart Trim failed.');
      return null;
    }
  };

  const handleAiRewriteClip = async (
    clip: ClipCandidate,
    tone: AiRewriteTone,
    options?: {
      platform?: 'all' | 'shorts' | 'reels' | 'tiktok';
      language?: SubtitleLanguage;
      includeHashtags?: boolean;
      customFocus?: string;
    }
  ): Promise<AiRewriteOption[]> => {
    if (!activeProject) return [];
    setErrorMessage(null);
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/ai-rewrite`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: clip.title,
            hook: clip.hook,
            tone,
            platform: options?.platform || 'all',
            language: options?.language || clip.subtitleLanguage || 'auto',
            includeHashtags: options?.includeHashtags ?? true,
            customFocus: options?.customFocus || '',
            captions: clip.captions,
          }),
        }
      );
      const data = await safeParseJson<{ options?: AiRewriteOption[]; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'AI rewrite failed.');
      return Array.isArray(data.options) ? data.options : [];
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI rewrite failed.');
      return [];
    }
  };

  const handleAiEditClip = async (
    clip: ClipCandidate,
    mode: 'polish' | 'custom',
    instruction?: string
  ): Promise<string | null> => {
    if (!activeProject) return null;
    setErrorMessage(null);
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/ai-edit`,
        {
          method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, instruction, clip }),
      });
      const data = await safeParseJson<{
        summary?: string;
        patch?: Partial<ClipCandidate>;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'AI clip edit failed.');
      if (data.patch && Object.keys(data.patch).length > 0) {
        handleUpdateClip(clip.id, data.patch);
        if (typeof data.patch.startTime === 'number') {
          setSeekRequest({ time: data.patch.startTime, seq: Date.now() });
        }
      }
      return data.summary || 'Applied AI edits to clip.';
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI clip edit failed.');
      return null;
    }
  };

  const handleAutoEditClip = async (
    clip: ClipCandidate,
    style: AiEditStyle
  ): Promise<{ summary: string; decisionsCount: number } | null> => {
    if (!activeProject) return null;
    setErrorMessage(null);
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/auto-edit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ style, clip }),
        }
      );
      const data = await safeParseJson<{
        patch?: Partial<ClipCandidate>;
        summary?: string;
        decisionsCount?: number;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'AI Auto-Edit failed.');
      if (data.patch && Object.keys(data.patch).length > 0) {
        handleUpdateClip(clip.id, data.patch);
      }
      setSeekRequest({ time: clip.startTime, seq: Date.now() });
      return {
        summary: data.summary || 'Generated AI Auto-Edit timeline.',
        decisionsCount: Number(data.decisionsCount || data.patch?.aiEditDecisions?.length || 0),
      };
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI Auto-Edit failed.');
      return null;
    }
  };

  const handleDetectProjectHooks = async (
    scanMode: 'clips' | 'discover'
  ): Promise<{
    scannedCount: number;
    addedCount: number;
    priorityCount: number;
    strongestClipId: string | null;
  } | null> => {
    if (!activeProject) return null;
    setErrorMessage(null);
    try {
      const res = await apiFetch(`/api/videos/${activeProject.id}/detect-hooks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scanMode,
          aiMode: settings.aiMode || 'normal',
        }),
      });
      const data = await safeParseJson<{
        project?: VideoProject;
        scannedCount?: number;
        addedCount?: number;
        priorityCount?: number;
        strongestClipId?: string | null;
        error?: string;
      }>(res);
      if (!res.ok || !data.project) {
        throw new Error(data.error || 'AI 2-Second Hook Detector failed.');
      }
      const updated = data.project;
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      const targetClip =
        updated.clips.find((c) => c.id === data.strongestClipId) || updated.clips[0];
      if (targetClip) {
        setSelectedClipId(targetClip.id);
        const targetStart = targetClip.hookTimestampStart ?? targetClip.startTime;
        setCurrentTime(targetStart);
        setSeekRequest({ time: targetStart, seq: Date.now() });
      }
      return {
        scannedCount: Number(data.scannedCount || updated.clips.length),
        addedCount: Number(data.addedCount || 0),
        priorityCount: Number(data.priorityCount || 0),
        strongestClipId: data.strongestClipId || targetClip?.id || null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI 2-Second Hook Detector failed.';
      setErrorMessage(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleDetectClipHook = async (clip: ClipCandidate): Promise<HookAnalysis | null> => {
    if (!activeProject) return null;
    setErrorMessage(null);
    try {
      const res = await apiFetch(
        `/api/videos/${activeProject.id}/clips/${clip.id}/detect-hook`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clip,
            aiMode: settings.aiMode || 'normal',
          }),
        }
      );
      const data = await safeParseJson<{
        patch?: Partial<ClipCandidate>;
        hookAnalysis?: HookAnalysis;
        error?: string;
      }>(res);
      if (!res.ok || !data.patch) {
        throw new Error(data.error || 'Failed to analyze 2-second hook.');
      }
      handleUpdateClip(clip.id, data.patch);
      return data.hookAnalysis || data.patch.hookAnalysis || null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze 2-second hook.';
      setErrorMessage(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleCancelExport = async () => {
    const active = activeExportRef.current;
    if (!active) return;
    active.cancelled = true;
    active.abortController.abort();
    if (!active.jobId) return;
    try {
      await apiFetch(`/api/videos/${active.projectId}/export/${active.jobId}/cancel`, {
        method: 'POST',
      });
    } catch {
      // Polling/close will observe cancellation cleanly even if the cancel request drops.
    }
  };

  const fetchWithTimeout = async (
    path: string,
    init: RequestInit,
    timeoutMs: number,
    parentSignal: AbortSignal
  ): Promise<Response> => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onParentAbort = () => controller.abort();
    if (parentSignal.aborted) {
      window.clearTimeout(timer);
      throw new DOMException('Export aborted.', 'AbortError');
    }
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
    try {
      return await apiFetch(path, { ...init, signal: controller.signal });
    } catch (err) {
      if (parentSignal.aborted) {
        throw new DOMException('Export aborted.', 'AbortError');
      }
      if (timedOut) {
        throw new Error('Request timed out while communicating with the export server.');
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  };

  const handleExportClip = async (
    clip: ClipCandidate,
    quality: ExportQuality,
    onStage?: (stage: string) => void
  ): Promise<ExportRecord | null> => {
    if (!activeProject) return null;
    setErrorMessage(null);
    onStage?.('Starting MP4 render...');
    const exportSession = {
      projectId: activeProject.id,
      jobId: null as string | null,
      cancelled: false,
      abortController: new AbortController(),
    };
    activeExportRef.current = exportSession;
    try {
      const res = await fetchWithTimeout(
        `/api/videos/${activeProject.id}/export?async=1`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
          clipId: clip.id,
          title: clip.title,
          startTime: clip.startTime,
          endTime: clip.endTime,
          aspectRatio: clip.aspectRatio,
          cropMode: clip.cropMode,
          focusX: clip.focusX,
          focusY: typeof clip.focusY === 'number' ? clip.focusY : 0.5,
          videoZoom: typeof clip.videoZoom === 'number' ? clip.videoZoom : 1,
          splitSource: clip.splitSource,
          splitSecondaryProjectId: clip.splitSecondaryProjectId,
          splitDirection: clip.splitDirection,
          splitRatio: clip.splitRatio,
          splitSpacing: clip.splitSpacing,
          splitDivider: clip.splitDivider,
          splitTopCrop: clip.splitTopCrop,
          splitBottomCrop: clip.splitBottomCrop,
          facecamSize: clip.facecamSize,
          facecamCircleX: clip.facecamCircleX,
          facecamCircleY: clip.facecamCircleY,
          facecamCircleSize: clip.facecamCircleSize,
          mainScreenSize: clip.mainScreenSize,
          mainScreenFit: clip.mainScreenFit,
          mainScreenY: clip.mainScreenY,
          facecamBorderWidth: clip.facecamBorderWidth,
          facecamBorderColor: clip.facecamBorderColor,
          facecamCornerRadius: clip.facecamCornerRadius,
          facecamKeyframes: clip.facecamKeyframes,
          colorGrade: clip.colorGrade || 'none',
          sharpness: clip.sharpness ?? 0,
          sharpnessEdge: clip.sharpnessEdge ?? 0,
          ccBrightness: clip.ccBrightness ?? 0,
          ccContrast: clip.ccContrast ?? 0,
          ccSaturation: clip.ccSaturation ?? 0,
          ccTemperature: clip.ccTemperature ?? 0,
          ccTint: clip.ccTint ?? 0,
          videoOpacity: typeof clip.videoOpacity === 'number' ? clip.videoOpacity : 1,
          videoRotation: typeof clip.videoRotation === 'number' ? clip.videoRotation : 0,
          videoFlipH: Boolean(clip.videoFlipH),
          videoFlipV: Boolean(clip.videoFlipV),
          clipVolume: typeof clip.clipVolume === 'number' ? clip.clipVolume : 1,
          audioFadeInSec: typeof clip.audioFadeInSec === 'number' ? clip.audioFadeInSec : 0,
          audioFadeOutSec: typeof clip.audioFadeOutSec === 'number' ? clip.audioFadeOutSec : 0,
          noiseReduction: typeof clip.noiseReduction === 'number' ? clip.noiseReduction : 0,
          voiceEnhance: Boolean(clip.voiceEnhance),
          autoLevelAudio: Boolean(clip.autoLevelAudio),
          voiceDucking: typeof clip.voiceDucking === 'number' ? clip.voiceDucking : 0.65,
          beatSyncEnabled: Boolean(clip.beatSyncEnabled),
          exportFps: typeof clip.exportFps === 'number' ? clip.exportFps : undefined,
          beatPulse: Boolean(clip.beatPulse),
          impactShake: Boolean(clip.impactShake),
          impactFlash: Boolean(clip.impactFlash),
          impactFlashMode: clip.impactFlashMode || 'auto',
          endingEffect: clip.endingEffect || 'none',
          endingEmoji: clip.endingEmoji || '',
          skullFraming: clip.skullFraming,
          skullConfig: clip.skullConfig,
          censorProfanity: Boolean(clip.censorProfanity),
          pinnedTag: clip.pinnedTag || '',
          watermark: clip.watermark,
          signature: clip.signature,
          effectLayers: clip.effectLayers,
          captionStyle: clip.captionStyle,
          captionAnimation: clip.captionAnimation || 'word-pop',
          neonOutlineConfig: clip.neonOutlineConfig,
          cinematicGlowConfig: clip.cinematicGlowConfig,
          captionMode: clip.captionMode || 'phrase',
          captionMaxWords: clip.captionMaxWords,
          captionOffset: clip.captionOffset || 0,
          captionPosition: clip.captionPosition,
          captionX: typeof clip.captionX === 'number' ? clip.captionX : undefined,
          captionY: typeof clip.captionY === 'number' ? clip.captionY : undefined,
          captionSize: clip.captionSize,
          captionBgEnabled: Boolean(clip.captionBgEnabled),
          captionBgOpacity:
            typeof clip.captionBgOpacity === 'number' ? clip.captionBgOpacity : 0.72,
          onScreenTextEnabled: Boolean(clip.onScreenTextEnabled),
          onScreenTextStyle: clip.onScreenTextStyle || 'white-box',
          onScreenTextAnimation: clip.onScreenTextAnimation || 'none',
          onScreenTextPosition: clip.onScreenTextPosition || 'top',
          onScreenTextX: typeof clip.onScreenTextX === 'number' ? clip.onScreenTextX : undefined,
          onScreenTextY: typeof clip.onScreenTextY === 'number' ? clip.onScreenTextY : undefined,
          onScreenTextSize:
            typeof clip.onScreenTextSize === 'number' ? clip.onScreenTextSize : undefined,
          onScreenTextBoxWidth:
            typeof clip.onScreenTextBoxWidth === 'number' ? clip.onScreenTextBoxWidth : undefined,
          onScreenTextBoxHeight:
            typeof clip.onScreenTextBoxHeight === 'number' ? clip.onScreenTextBoxHeight : undefined,
          onScreenTexts: clip.onScreenTexts || [],
          gamingHookBanner: clip.gamingHookBanner,
          sfxEnabled: Boolean(clip.sfxEnabled),
          sfxVolume: typeof clip.sfxVolume === 'number' ? clip.sfxVolume : 1,
          sfxCues: clip.sfxCues || [],
          backgroundMusicEnabled: Boolean(clip.backgroundMusicEnabled),
          backgroundMusicTrack: clip.backgroundMusicTrack || 'none',
          backgroundMusicVolume:
            typeof clip.backgroundMusicVolume === 'number' ? clip.backgroundMusicVolume : 0.42,
          backgroundMusicStartBoundSec:
            typeof clip.backgroundMusicStartBoundSec === 'number'
              ? clip.backgroundMusicStartBoundSec
              : 46,
          backgroundMusicEndSec:
            typeof clip.backgroundMusicEndSec === 'number' ? clip.backgroundMusicEndSec : 113,
          aiEditStyle: clip.aiEditStyle,
          aiEditDecisions: clip.aiEditDecisions || [],
          quality,
          captions: clip.captions,
          }),
        },
        30_000,
        exportSession.abortController.signal
      );
      const startData = await safeParseJson<{
        jobId?: string;
        stage?: string;
        export?: ExportRecord;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(startData.error || 'Export failed.');

      let record: ExportRecord | null = startData.export || null;
      if (!record && startData.jobId) {
        exportSession.jobId = startData.jobId;
        if (exportSession.cancelled) {
          try {
            await apiFetch(
              `/api/videos/${activeProject.id}/export/${startData.jobId}/cancel`,
              { method: 'POST' }
            );
          } catch {
            // ignore
          }
          return null;
        }
        if (startData.stage) onStage?.(startData.stage);
        let transientPollErrors = 0;
        let lastStageKey = '';
        let lastProgressAt = Date.now();
        while (!record) {
          if (exportSession.cancelled) return null;
          await new Promise<void>((resolve) => {
            const t = window.setTimeout(resolve, 1400);
            exportSession.abortController.signal.addEventListener(
              'abort',
              () => {
                window.clearTimeout(t);
                resolve();
              },
              { once: true }
            );
          });
          if (exportSession.cancelled) return null;
          let stRes: Response;
          try {
            stRes = await fetchWithTimeout(
              `/api/videos/${activeProject.id}/export/${startData.jobId}/status`,
              {},
              20_000,
              exportSession.abortController.signal
            );
          } catch (pollErr) {
            if (exportSession.cancelled) return null;
            transientPollErrors += 1;
            if (transientPollErrors <= 6) {
              await new Promise((r) => setTimeout(r, Math.min(8000, 700 * transientPollErrors)));
              continue;
            }
            throw pollErr instanceof Error
              ? pollErr
              : new Error('Lost connection while checking export status.');
          }
          if (exportSession.cancelled) return null;
          if ((stRes.status === 429 || (stRes.status >= 500 && stRes.status < 600)) && transientPollErrors < 6) {
            transientPollErrors += 1;
            const waitMs = computeBackoffDelayMs({
              attempt: transientPollErrors - 1,
              retryAfterMs: parseRetryAfterMs(stRes.headers.get('Retry-After')),
              baseDelayMs: stRes.status === 429 ? 1600 : 800,
              maxDelayMs: 12_000,
            });
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
          transientPollErrors = 0;
          const stData = await safeParseJson<{
            status: 'running' | 'done' | 'error' | 'cancelled';
            stage?: string;
            export?: ExportRecord;
            error?: string;
            updatedAt?: number;
          }>(stRes);
          if (!stRes.ok) {
            if (exportSession.cancelled) return null;
            throw new Error(stData.error || 'Failed to check export status.');
          }
          if (stData.status === 'cancelled' || exportSession.cancelled) {
            return null;
          }
          if (stData.stage) onStage?.(stData.stage);
          if (stData.status === 'error') {
            throw new Error(stData.error || 'Failed to render MP4 clip.');
          }
          if (stData.status === 'done' && stData.export) {
            record = stData.export;
            break;
          }
          const stageKey = `${stData.stage || ''}|${stData.updatedAt || 0}`;
          if (stageKey !== lastStageKey) {
            lastStageKey = stageKey;
            lastProgressAt = Date.now();
          } else if (Date.now() - lastProgressAt > 90_000) {
            try {
              await apiFetch(`/api/videos/${activeProject.id}/export/${startData.jobId}/cancel`, {
                method: 'POST',
              });
            } catch {
              // ignore
            }
            throw new Error('Export stopped because rendering showed no progress for 90 seconds.');
          }
        }
      }

      if (exportSession.cancelled) return null;
      if (!record) throw new Error('Export did not return a video file.');
      setExportsList((prev) => [record!, ...prev]);
      return record;
    } catch (err) {
      if (exportSession.cancelled) return null;
      setErrorMessage(err instanceof Error ? err.message : 'Export failed.');
      throw err;
    } finally {
      if (activeExportRef.current === exportSession) {
        activeExportRef.current = null;
      }
    }
  };

  const handleBatchExportTop = async (clips: ClipCandidate[], quality: ExportQuality) => {
    const errors: string[] = [];
    for (const clip of clips) {
      try {
        await handleExportClip(clip, quality);
      } catch (err) {
        errors.push(
          `${clip.title}: ${err instanceof Error ? err.message : 'Export failed.'}`
        );
      }
    }
    if (errors.length > 0) {
      const msg = errors.join(' | ');
      setErrorMessage(msg);
      throw new Error(msg);
    }
  };

  const handleDeleteExport = async (exportId: string) => {
    try {
      await apiFetch(`/api/exports/${exportId}`, { method: 'DELETE' });
      setExportsList((prev) => prev.filter((e) => e.id !== exportId));
    } catch {
      setErrorMessage('Could not delete export.');
    }
  };

  const handleReanalyze = async () => {
    if (!activeProject || reanalyzing) return;
    setReanalyzing(true);
    try {
      await runAnalysis(activeProject.id);
    } finally {
      setReanalyzing(false);
    }
  };

  const handleSelectLandingTemplate = useCallback(
    (selection: LandingTemplateSelection) => {
      if (selection.openPodcast) {
        setActiveTab('podcast');
        return;
      }
      if (selection.presetId) {
        handleSelectUploadPresetId(selection.presetId);
        setActiveTab('library');
        return;
      }
      handleSettingsChange({
        ...settings,
        ...(selection.videoMode ? { videoMode: selection.videoMode } : {}),
        autoEditStyle: selection.autoEditStyle,
      });
      setActiveTab('library');
    },
    [handleSelectUploadPresetId, handleSettingsChange, settings]
  );

  return (
    <div className="min-h-screen bg-[#F5F8FC] text-[#172033] flex flex-col">
      {activeTab !== 'home' && !(activeTab === 'studio' && Boolean(activeProject)) && (
        <TopBar
          activeTab={activeTab}
          onTabChange={handleNavigateTab}
          hasActiveProject={Boolean(activeProject)}
          exportCount={exportsList.length}
          clipCount={quickEditProject?.clips.length ?? 0}
          onUploadClick={() => {
            setActiveTab('library');
            window.setTimeout(() => fileInputRef.current?.click(), 50);
          }}
          user={authUser}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenAccountSettings={() => setAccountSettingsOpen(true)}
          onSignOut={handleSignOut}
          onOpenAiUsage={() => setAiUsageModalOpen(true)}
          aiUsageOpen={aiUsageModalOpen}
        />
      )}

      {errorMessage && activeTab !== 'library' && activeTab !== 'home' && activeTab !== 'ai-edit' && (
        <div
          role="alert"
          className="animate-ui-enter bg-red-50 border-b border-red-200 px-6 py-2.5 flex flex-col gap-2 text-xs text-red-800"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 flex-1">{errorMessage}</span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {lastFailedAnalysis && (
                <button
                  type="button"
                  disabled={Boolean(analyzingStage)}
                  onClick={() => {
                    const target = lastFailedAnalysis;
                    void runAnalysis(target.projectId, {
                      ...target.settings,
                      aiMode: settings.aiMode || target.settings.aiMode,
                      aiModel: settings.aiModel || target.settings.aiModel,
                    });
                  }}
                  className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 border border-red-600 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  Retry AI
                </button>
              )}
              {(lastFailedAnalysis?.projectId || activeProjectId) && activeTab !== 'studio' && (
                <button
                  type="button"
                  onClick={() => {
                    const pid = lastFailedAnalysis?.projectId || activeProjectId;
                    if (pid) {
                      setActiveProjectId(pid);
                      setActiveTab('studio');
                    }
                  }}
                  className="ui-btn-secondary px-2.5 py-1 rounded-md border-red-200 text-red-700 font-semibold cursor-pointer"
                >
                  Edit Manually in Studio
                </button>
              )}
              {(settings.aiMode || 'normal') !== 'free_only' && (
                <button
                  type="button"
                  onClick={() => handleAiModeChange('free_only')}
                  className="ui-btn-secondary px-2.5 py-1 rounded-md border-emerald-200 text-emerald-700 font-semibold cursor-pointer"
                >
                  Free Models Only
                </button>
              )}
              {(settings.aiMode || 'normal') !== 'ai_hunt' && (
                <button
                  type="button"
                  onClick={() => handleAiModeChange('ai_hunt')}
                  className="ui-btn-secondary px-2.5 py-1 rounded-md border-[#B9E0F4] text-[#1599D6] font-semibold cursor-pointer"
                >
                  Use AI Hunt Mode
                </button>
              )}
              {(settings.aiMode || 'normal') !== 'resilient' && (
                <button
                  type="button"
                  onClick={() => handleAiModeChange('resilient')}
                  className="ui-btn-primary px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
                >
                  Use Smart Hybrid Mode
                </button>
              )}
              {(settings.aiMode || 'normal') !== 'offline' && (
                <button
                  type="button"
                  onClick={() => handleAiModeChange('offline')}
                  className="ui-btn-secondary px-2.5 py-1 rounded-md border border-red-800/70 text-red-200 font-semibold cursor-pointer"
                >
                  Offline Mode (No AI)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setLastFailedAnalysis(null);
                }}
                className="text-red-300 hover:text-white font-medium cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
          {lastFailedAnalysis && lastFailedAnalysis.attempts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-red-900/50">
              {lastFailedAnalysis.attempts.map((a, idx) => (
                <span
                  key={`${a.provider}-${a.model}-${idx}`}
                  className="inline-flex items-center gap-1 rounded bg-red-950/80 border border-red-800/60 px-2 py-0.5 text-[11px] text-red-100"
                >
                  <strong className="uppercase">{a.provider}</strong>
                  <span className="text-red-300">{a.model}</span>
                  <span>— {a.error || `HTTP ${a.status || 'error'}`}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        key={activeTab}
        className={`flex-1 min-h-0 animate-ui-enter ${
          activeTab === 'home' ? 'pb-0' : 'pb-20 md:pb-0'
        }`}
      >
        {activeTab === 'home' && (
          <HomeLandingPage
            user={authUser}
            savedPresets={savedPresets}
            selectedUploadPresetId={selectedUploadPresetId}
            onSelectUploadPresetId={handleSelectUploadPresetId}
            projectCount={projects.length}
            sampleLoading={sampleLoading}
            onStartEditingFree={() => handleNavigateTab('library')}
            onTrySampleVideo={handleLoadSample}
            onSelectTemplate={handleSelectLandingTemplate}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenAccountSettings={() => setAccountSettingsOpen(true)}
            onSignOut={handleSignOut}
            onOpenRankings={() => handleNavigateTab('ai-rankings')}
          />
        )}

        {reuseNotice && activeTab === 'studio' && (
          <div
            role="status"
            className="bg-emerald-950/50 border-b border-emerald-800/60 px-4 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200"
          >
            <span>{reuseNotice.text}</span>
            <div className="flex items-center gap-2 shrink-0">
              {activeProject && activeProject.id === reuseNotice.projectId && (
                <button
                  type="button"
                  onClick={() => {
                    const p = activeProject;
                    setReuseNotice(null);
                    void handleReuseProject(p, 'new-clips');
                  }}
                  className="ui-btn-primary px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
                >
                  Generate New Clips Copy
                </button>
              )}
              <button
                type="button"
                onClick={() => setReuseNotice(null)}
                className="text-emerald-300 hover:text-white font-medium cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {activeTab === 'library' && (
          <UploadWorkspace
            projects={projects}
            activeProjectId={activeProjectId}
            settings={settings}
            onSettingsChange={handleSettingsChange}
            autoAnalyze={autoAnalyze}
            onAutoAnalyzeChange={handleAutoAnalyzeChange}
            savedPresets={savedPresets}
            selectedPresetId={selectedUploadPresetId}
            onSelectPresetId={handleSelectUploadPresetId}
            onImportPresets={handleImportPresets}
            authUser={authUser}
            onOpenAuth={() => setAuthModalOpen(true)}
            onUploadFile={handleUploadFile}
            onLoadSample={handleLoadSample}
            onSelectProject={handleSelectProject}
            onSendToQuickEdit={handleOpenQuickEdit}
            onOpenAiEdit={(proj) => handleOpenAiEditForProject(proj)}
            quickEditProject={quickEditProject}
            onReuseProject={handleReuseProject}
            onDeleteProject={handleDeleteProject}
            localVaultEntries={localVaultEntries}
            localVaultStatus={localVaultStatus}
            restorableVaultEntries={getRestorableVaultEntries(projects, localVaultEntries)}
            onRestoreVaultEntry={handleRestoreVaultEntry}
            onRemoveVaultEntry={handleRemoveVaultEntry}
            onTogglePinVaultEntry={handleTogglePinVaultEntry}
            onProtectVaultStorage={handleProtectVaultStorage}
            onClearUnusedVaultEntries={handleClearUnusedVaultEntries}
            vaultNotice={vaultNotice}
            onDismissVaultNotice={() => setVaultNotice(null)}
            vaultSaveProgress={vaultSaveProgress}
            reuseNotice={reuseNotice}
            onDismissReuseNotice={() => setReuseNotice(null)}
            uploadProgress={uploadProgress}
            analyzingStage={analyzingStage}
            sampleLoading={sampleLoading}
            errorMessage={errorMessage}
            errorAttempts={lastFailedAnalysis?.attempts}
            onRetryAi={
              lastFailedAnalysis
                ? () => {
                    const target = lastFailedAnalysis;
                    void runAnalysis(target.projectId, {
                      ...target.settings,
                      aiMode: settings.aiMode || target.settings.aiMode,
                      aiModel: settings.aiModel || target.settings.aiModel,
                    });
                  }
                : undefined
            }
            onOpenManualStudio={
              lastFailedAnalysis?.projectId
                ? () => {
                    setActiveProjectId(lastFailedAnalysis.projectId);
                    setActiveTab('studio');
                  }
                : undefined
            }
            onDismissError={() => {
              setErrorMessage(null);
              setLastFailedAnalysis(null);
            }}
            fileInputRef={fileInputRef}
            aiModels={aiModels}
            aiModel={settings.aiModel || 'auto'}
            onAiModelChange={handleAiModelChange}
            aiMode={settings.aiMode || 'normal'}
            onAiModeChange={handleAiModeChange}
            onProbeModels={() => handleProbeModels(true)}
            probingModels={probingModels}
            aiProviderStatus={aiProviderStatus}
            onOpenAiUsageDashboard={() => setAiUsageModalOpen(true)}
            onNavigateTab={handleNavigateTab}
          />
        )}

        {activeTab === 'quick-edit' && quickEditProject && (
          <QuickEditWorkspace
            project={quickEditProject}
            allProjects={projects}
            campaigns={campaigns}
            onSaveCampaign={handleSaveCampaign}
            onDeleteCampaign={handleDeleteCampaign}
            onSelectProjectCampaign={handleSelectProjectCampaign}
            savedPresets={savedPresets}
            savedSignatures={savedSignatures}
            onSaveSignature={handleSaveSignature}
            onDeleteSavedSignature={handleDeleteSavedSignature}
            onApplySignatureToAll={handleApplySignatureToAll}
            onSavePreset={handleSavePreset}
            onImportPresets={handleImportPresets}
            onApplySavedPresetToClip={handleApplyPresetToClip}
            onDeletePreset={handleDeletePreset}
            selectedClipId={selectedClipId}
            onSelectClip={(id) => {
              setSelectedClipId(id);
              const target = quickEditProject.clips.find((c) => c.id === id);
              if (target) {
                setCurrentTime(target.startTime);
                setSeekRequest({ time: target.startTime, seq: Date.now() });
              }
            }}
            onUpdateClip={handleUpdateClip}
            onGenerateOnScreenText={handleGenerateOnScreenText}
            onAiRewriteClip={handleAiRewriteClip}
            canUndo={canUndoClip}
            onUndo={handleUndoClipEdit}
            currentTime={currentTime}
            onTimeUpdate={setCurrentTime}
            seekRequest={seekRequest}
            onSeekTo={(t) => {
              setCurrentTime(t);
              setSeekRequest({ time: t, seq: Date.now() });
            }}
            onExportClip={handleExportClip}
            onCancelExport={handleCancelExport}
            exportsForProject={exportsList.filter((e) => e.projectId === quickEditProject.id)}
            onOpenAdvancedStudio={() => {
              navigateTo('studio', { projectId: quickEditProject.id });
            }}
            onBackToLibrary={() => navigateTo('library')}
            onRemoveFromQuickEdit={() => setQuickEditProjectId(null)}
          />
        )}

        {activeTab === 'quick-edit' && !quickEditProject && (
          <div className="min-h-[calc(100vh-60px)] bg-[#090814] text-slate-100 px-4 py-10">
            <div className="max-w-4xl mx-auto rounded-2xl border border-[#242042] bg-[#121022] p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#221E3D] pb-5">
                <div className="space-y-1">
                  <h1 className="text-lg sm:text-xl font-bold text-white">
                    Quick Edit is empty
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-400">
                    Uploaded videos stay in your Library and are never sent to Quick Edit automatically. Pick a video below only when you want to edit it here.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="ui-btn-secondary px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Back to Library
                </button>
              </div>

              {projects.length === 0 ? (
                <div className="rounded-xl border border-[#E3EAF1] bg-white p-6 text-center space-y-3 shadow-xs">
                  <p className="text-sm font-semibold text-[#172033]">
                    No uploaded videos in your Library yet
                  </p>
                  <p className="text-xs text-[#718096]">
                    Upload a video in Library first, then click Quick Edit on any video whenever you want to bring it here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('library')}
                    className="ui-btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Go to Library
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {projects.map((proj) => (
                    <div
                      key={proj.id}
                      className="rounded-xl border border-[#E3EAF1] bg-white p-3.5 flex flex-col justify-between gap-3 shadow-xs hover:border-[#B9E0F4] transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm font-semibold text-[#172033] truncate" title={proj.originalName}>
                          {proj.originalName}
                        </p>
                        <p className="text-[11px] font-mono text-[#718096] tabular-nums">
                          {proj.clips.length} {proj.clips.length === 1 ? 'clip' : 'clips'} · {proj.width}×{proj.height}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenQuickEdit(proj)}
                          className="ui-btn-primary flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Put in Quick Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectProject(proj)}
                          className="ui-btn-secondary px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                        >
                          Studio
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'studio' && !activeProject && (
          <div className="studio-canvas-dark min-h-[calc(100vh-62px)] flex-1 flex items-center justify-center p-6">
            <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-[#121826] p-8 text-center shadow-2xl space-y-5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-400/30 text-sky-400 text-xl font-bold">
                HC
              </div>
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-white">Hope Clips Studio</h1>
                <p className="mx-auto max-w-md text-sm text-slate-400">
                  Studio is always open. Upload a video, pick an existing project from your Library, or explore official and community templates — no forced AI run required.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('library');
                    window.setTimeout(() => fileInputRef.current?.click(), 50);
                  }}
                  className="ui-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                >
                  Upload Video
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigateTab('library')}
                  className="ui-btn-secondary rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                >
                  Open Library
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigateTab('templates')}
                  className="ui-btn-secondary rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                >
                  Browse Templates
                </button>
              </div>
              {projects.length > 0 && (
                <div className="pt-4 border-t border-slate-800 space-y-2 text-left">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Open a Recent Video in Studio
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {projects.slice(0, 4).map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => handleSelectProject(proj)}
                        className="rounded-xl border border-slate-700/80 bg-[#0D1117] hover:border-sky-500/60 px-3.5 py-2.5 text-left transition cursor-pointer"
                      >
                        <p className="truncate text-xs font-semibold text-white">
                          {proj.originalName}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {proj.clips.length} clip{proj.clips.length === 1 ? '' : 's'}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'studio' && activeProject && (
          <StudioWorkspace
            project={activeProject}
            allProjects={projects}
            campaigns={campaigns}
            onSwitchProject={(projectId) => {
              const found = projects.find((p) => p.id === projectId);
              if (found) handleSelectProject(found);
            }}
            selectedClipId={selectedClipId}
            onSelectClip={(id) => {
              setSelectedClipId(id);
              const target = activeProject.clips.find((c) => c.id === id);
              if (target) {
                setCurrentTime(target.startTime);
                setSeekRequest({ time: target.startTime, seq: Date.now() });
              }
            }}
            onUpdateClip={handleUpdateClip}
            canUndo={canUndoClip}
            canRedo={canRedoClip}
            onUndo={handleUndoClipEdit}
            onRedo={handleRedoClipEdit}
            onApplyWatermarkToAll={handleApplyWatermarkToAll}
            onApplySignatureToAll={handleApplySignatureToAll}
            savedSignatures={savedSignatures}
            onSaveSignature={handleSaveSignature}
            onDeleteSavedSignature={handleDeleteSavedSignature}
            authUser={authUser}
            onOpenAuth={() => setAuthModalOpen(true)}
            savedPresets={savedPresets}
            onSavePreset={handleSavePreset}
            onImportPresets={handleImportPresets}
            onApplyPresetToClip={handleApplyPresetToClip}
            onApplyPresetToAllClips={handleApplyPresetToAllClips}
            onDeletePreset={handleDeletePreset}
            customSkulls={customSkulls}
            activeCustomSkullId={activeCustomSkullId}
            onUploadCustomSkull={handleUploadCustomSkull}
            onSelectCustomSkull={handleSelectCustomSkull}
            onDeleteCustomSkull={handleDeleteCustomSkull}
            onCreateCustomClip={(s, e) => handleCreateCustomClip(s, e)}
            onDuplicateClip={handleDuplicateClip}
            onSplitClipAtTime={handleSplitClipAtTime}
            onDeleteClip={handleDeleteClip}
            onSyncCaptions={handleSyncCaptions}
            onAutoSubtitleAll={handleAutoSubtitleAll}
            onGenerateOnScreenText={handleGenerateOnScreenText}
            onAutoSfx={handleAutoSfx}
            onRegenerateAllAi={handleRegenerateAllAi}
            onAiTrimClip={handleAiTrimClip}
            onAiRewriteClip={handleAiRewriteClip}
            onAiEditClip={handleAiEditClip}
            onAutoEditClip={handleAutoEditClip}
            onDetectProjectHooks={handleDetectProjectHooks}
            onDetectClipHook={handleDetectClipHook}
            onExportClip={handleExportClip}
            onCancelExport={handleCancelExport}
            onReanalyzeProject={handleReanalyze}
            onSwitchVideoMode={handleSwitchVideoMode}
            exportsForProject={exportsList.filter((e) => e.projectId === activeProject.id)}
            currentTime={currentTime}
            onTimeUpdate={setCurrentTime}
            seekRequest={seekRequest}
            onSeekTo={(time) => setSeekRequest({ time, seq: Date.now() })}
            reanalyzing={reanalyzing}
            aiModels={aiModels}
            aiModel={settings.aiModel || 'auto'}
            onAiModelChange={handleAiModelChange}
            aiMode={settings.aiMode || 'normal'}
            onAiModeChange={handleAiModeChange}
            onProbeModels={() => handleProbeModels(true)}
            probingModels={probingModels}
            aiProviderStatus={aiProviderStatus}
            onNavigateTab={(tab) => {
              if (tab === 'quick-edit' && activeProject) {
                handleOpenQuickEdit(activeProject, selectedClipId);
                return;
              }
              handleNavigateTab(tab);
            }}
            onBack={handleStudioBack}
            backLabel={studioBackLabel}
            onOpenAiEdit={() => handleOpenAiEditForProject(activeProject, 'configure')}
            onOpenAiUsage={() => setAiUsageModalOpen(true)}
          />
        )}

        {activeTab === 'ai-edit' && (
          <AiEditWorkspace
            stage={aiEditStage}
            project={aiEditActiveProject}
            projects={projects}
            savedPresets={savedPresets}
            defaultAiMode={settings.aiMode || 'normal'}
            savedOptions={aiEditOptions}
            onOptionsChange={setAiEditOptions}
            backLabel={aiEditBackLabel}
            onBack={handleAiEditBack}
            onChangeStage={(nextStage) => {
              navigateTo('ai-edit', {
                projectId: aiEditProjectIdRef.current,
                aiEditStage: nextStage,
                preservePrevious: true,
              });
            }}
            onSelectProject={(proj, targetStage) => {
              handleOpenAiEditForProject(proj, targetStage);
            }}
            onUploadFile={async (file, opts) => {
              setAiEditOptions(opts);
              await handleUploadFile(file, {
                source: 'ai-edit',
                aiEditRunOptions: opts,
              });
            }}
            onRunAiEdit={async (opts) => {
              setAiEditOptions({
                clipCount: opts.clipCount,
                minDurationSec: opts.minDurationSec,
                maxDurationSec: opts.maxDurationSec,
                aspectRatio: opts.aspectRatio,
                editStyle: opts.editStyle,
                templateId: opts.templateId,
                templateName: opts.templateName,
                aiMode: opts.aiMode,
                generateTitleDescriptionOnce: opts.generateTitleDescriptionOnce,
                includeCaptions: opts.includeCaptions,
                includeSmartZoom: opts.includeSmartZoom,
                includeSfx: opts.includeSfx,
                customPrompt: opts.customPrompt,
              });
              await runAnalysis(
                opts.projectId,
                {
                  ...settings,
                  minClips: Math.max(1, opts.clipCount - 1),
                  maxClips: opts.clipCount,
                  minDuration: opts.minDurationSec,
                  maxDuration: opts.maxDurationSec,
                  aspectRatio: opts.aspectRatio,
                  autoEditStyle: opts.editStyle,
                  autoSfx: opts.includeSfx,
                  aiMode: opts.aiMode,
                  focusTopic: opts.customPrompt || settings.focusTopic,
                  presetId: opts.templateId || undefined,
                  presetName: opts.templateName || undefined,
                },
                { source: 'ai-edit', ignoreLibraryPresetOverride: true }
              );
            }}
            onOpenInStudio={(proj, clipId) => {
              const targetClip =
                (clipId ? proj.clips.find((c) => c.id === clipId) : null) ||
                proj.clips[0] ||
                null;
              setSelectedClipId(targetClip ? targetClip.id : null);
              setCurrentTime(targetClip ? targetClip.startTime : 0);
              navigateTo('studio', { projectId: proj.id });
            }}
            onOpenInQuickEdit={(proj, clipId) => handleOpenQuickEdit(proj, clipId)}
            onOpenTemplates={() => handleNavigateTab('templates')}
            onAiModeChange={handleAiModeChange}
            uploadProgress={uploadProgress}
            analyzingStage={analyzingStage}
            errorMessage={errorMessage}
            onDismissError={() => {
              setErrorMessage(null);
              setLastFailedAnalysis(null);
            }}
            onRetryAi={
              lastFailedAnalysis
                ? () => {
                    const target = lastFailedAnalysis;
                    void runAnalysis(
                      target.projectId,
                      {
                        ...target.settings,
                        aiMode: aiEditOptions.aiMode || settings.aiMode || target.settings.aiMode,
                        aiModel: settings.aiModel || target.settings.aiModel,
                      },
                      { source: 'ai-edit', ignoreLibraryPresetOverride: true }
                    );
                  }
                : undefined
            }
          />
        )}

        {activeTab === 'podcast' && (
          <PodcastStudioWorkspace
            projects={projects}
            activeProject={activeProject || projects[0] || null}
            onSelectProject={(id) => {
              setActiveProjectId(id);
              const found = projects.find((p) => p.id === id);
              if (found?.clips?.[0]) setSelectedClipId(found.clips[0].id);
            }}
            onUploadPodcastMedia={(file) =>
              handleUploadFile(file, { allowAudio: true, stayInPodcastStudio: true })
            }
            uploadProgress={uploadProgress}
            aiMode={settings.aiMode || 'normal'}
            onOpenAiUsageDashboard={() => setAiUsageModalOpen(true)}
            onExportComplete={(rec) => setExportsList((prev) => [rec, ...prev])}
          />
        )}

        {activeTab === 'transcript' && activeProject && (
          <TranscriptView
            project={activeProject}
            onJumpToTimestamp={(time) => {
              setActiveTab('studio');
              setSeekRequest({ time, seq: Date.now() });
            }}
            onCreateClipFromMoment={(start, end, titleHint) =>
              handleCreateCustomClip(start, end, titleHint)
            }
          />
        )}

        {activeTab === 'templates' && (
          <TemplatesHubPage
            currentUser={authUser}
            savedPresets={savedPresets}
            onRequestSignIn={() => setAuthModalOpen(true)}
            onApplyBuiltInTemplate={(tpl) => {
              handleSettingsChange({
                ...settings,
                videoMode: tpl.videoMode,
                ...(tpl.autoEditStyle ? { autoEditStyle: tpl.autoEditStyle } : {}),
              });
              if (tpl.openPodcast) {
                handleNavigateTab('podcast');
              } else {
                handleNavigateTab(activeProject ? 'studio' : 'library');
              }
            }}
            onApplySavedPreset={(preset) => {
              handleSelectUploadPresetId(preset.id);
              if (activeProject && selectedClipId) {
                handleApplyPresetToClip(selectedClipId, preset);
                handleNavigateTab('studio');
              } else {
                handleNavigateTab('library');
              }
            }}
            onApplyMarketplaceSettings={(_name, _tplSettings) => {
              handleNavigateTab(activeProject ? 'studio' : 'library');
            }}
          />
        )}

        {activeTab === 'publish' && (
          <PublishPage
            exportsList={exportsList}
            activeProject={activeProject}
            projects={projects}
            currentUser={authUser}
            onBatchExportTop={handleBatchExportTop}
            onDeleteExport={handleDeleteExport}
            onRequestSignIn={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'ai-hub' && (
          <AiHubPage
            initialTab="hunt"
            aiMode={settings.aiMode || 'normal'}
            onChangeAiMode={(nextMode) =>
              handleSettingsChange({ ...settings, aiMode: nextMode })
            }
            onOpenUsageModal={() => setAiUsageModalOpen(true)}
            onBackHome={() => handleNavigateTab('home')}
          />
        )}

        {activeTab === 'ai-hunt' && (
          <AiHubPage
            initialTab="hunt"
            aiMode={settings.aiMode || 'normal'}
            onChangeAiMode={(nextMode) =>
              handleSettingsChange({ ...settings, aiMode: nextMode })
            }
            onOpenUsageModal={() => setAiUsageModalOpen(true)}
            onBackHome={() => handleNavigateTab('home')}
          />
        )}

        {activeTab === 'ai-rankings' && (
          <AiHubPage
            initialTab="rankings"
            aiMode={settings.aiMode || 'normal'}
            onChangeAiMode={(nextMode) =>
              handleSettingsChange({ ...settings, aiMode: nextMode })
            }
            onOpenUsageModal={() => setAiUsageModalOpen(true)}
            onBackHome={() => handleNavigateTab('home')}
          />
        )}

        {activeTab === 'exports' && (
          <PublishPage
            exportsList={exportsList}
            activeProject={activeProject}
            projects={projects}
            currentUser={authUser}
            onBatchExportTop={handleBatchExportTop}
            onDeleteExport={handleDeleteExport}
            onRequestSignIn={() => setAuthModalOpen(true)}
          />
        )}
      </div>

      <AiEditDrawer
        isOpen={Boolean(aiEditProject)}
        project={aiEditProject}
        savedPresets={savedPresets}
        defaultAiMode={settings.aiMode || 'normal'}
        isProcessing={Boolean(analyzingStage)}
        onClose={() => setAiEditProject(null)}
        onOpenTemplates={() => handleNavigateTab('templates')}
        onRunAiEdit={async (opts: AiEditRunOptions) => {
          const targetProject = aiEditProject;
          setAiEditProject(null);
          if (!targetProject) return;
          setAiEditOptions({
            clipCount: opts.clipCount,
            minDurationSec: opts.minDurationSec,
            maxDurationSec: opts.maxDurationSec,
            aspectRatio: opts.aspectRatio,
            editStyle: opts.editStyle,
            templateId: opts.templateId,
            templateName: opts.templateName,
            aiMode: opts.aiMode,
            generateTitleDescriptionOnce: opts.generateTitleDescriptionOnce,
            includeCaptions: opts.includeCaptions,
            includeSmartZoom: opts.includeSmartZoom,
            includeSfx: opts.includeSfx,
            customPrompt: opts.customPrompt,
          });
          await runAnalysis(
            targetProject.id,
            {
              ...settings,
              minClips: Math.max(1, opts.clipCount - 1),
              maxClips: opts.clipCount,
              minDuration: opts.minDurationSec,
              maxDuration: opts.maxDurationSec,
              aspectRatio: opts.aspectRatio,
              autoEditStyle: opts.editStyle,
              autoSfx: opts.includeSfx,
              aiMode: opts.aiMode,
              focusTopic: opts.customPrompt || settings.focusTopic,
              presetId: opts.templateId || undefined,
              presetName: opts.templateName || undefined,
            },
            { source: 'ai-edit', ignoreLibraryPresetOverride: true }
          );
        }}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialPresets={savedPresets}
        initialSettings={settings}
        initialAutoAnalyze={autoAnalyze}
        initialSelectedUploadPresetId={selectedUploadPresetId}
        initialCustomSkulls={customSkulls}
        initialActiveCustomSkullId={activeCustomSkullId}
        onAuthSuccess={handleAuthSuccess}
      />

      {authUser && (
        <AccountSettingsModal
          isOpen={accountSettingsOpen}
          user={authUser}
          onClose={() => setAccountSettingsOpen(false)}
          onUserUpdated={(updatedUser) => setAuthUser(updatedUser)}
          onAccountDeleted={() => {
            setAccountSettingsOpen(false);
            setAuthToken(null);
            setMediaToken(null);
            setAuthUser(null);
            const guestPresets = loadLocalPresets(null);
            setSavedPresets(guestPresets);
            setSelectedUploadPresetId(loadSelectedUploadPresetId(null));
            const guestSkulls = loadLocalSkullLibrary(null);
            setCustomSkulls(guestSkulls);
            setActiveCustomSkullId(loadActiveSkullId(null) || guestSkulls[0]?.id || '');
            void refreshWorkspaceVideosAndExports();
          }}
        />
      )}

      <AiUsageDashboardModal
        isOpen={aiUsageModalOpen}
        onClose={() => setAiUsageModalOpen(false)}
        aiMode={settings.aiMode || 'normal'}
        onProbeModels={() => handleProbeModels(true)}
        probingModels={probingModels}
      />
    </div>
  );
}
