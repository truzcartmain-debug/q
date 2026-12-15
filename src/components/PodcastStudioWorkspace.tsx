import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Mic,
  Plus,
  Redo2,
  Sparkles,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AiExecutionMode,
  ExportQuality,
  ExportRecord,
  PodcastAutoStyleId,
  PodcastBrandingPreset,
  PodcastShortProject,
  PodcastSpeaker,
  PodcastWorkspaceSession,
  VideoProject,
} from '../types';
import { apiFetch, mediaUrl, safeParseJson } from '../lib/api';
import { computeBackoffDelayMs, parseRetryAfterMs } from '../lib/httpRetry';
import { downloadExportFile } from '../lib/download';
import {
  PODCAST_AUTO_EDIT_STYLES,
  buildAutoCameraShots,
  createDefaultPodcastFx,
  createDefaultPodcastSubtitles,
  createDefaultPodcastWatermark,
  createDefaultSpeakers,
} from '../lib/podcastStudio';
import { detectPodcastSpeakersFromVideo } from '../lib/podcastCutout';
import { PodcastPreviewCanvas } from './PodcastPreviewCanvas';
import { PodcastTimeline } from './PodcastTimeline';
import {
  PodcastInspectorPanels,
  type PodcastInspectorTab,
} from './PodcastInspectorPanels';
import type { StudioToolItem } from '../lib/toolCatalog';

interface PodcastStudioWorkspaceProps {
  projects: VideoProject[];
  activeProject: VideoProject | null;
  onSelectProject: (id: string) => void;
  onUploadPodcastMedia: (file: File) => Promise<VideoProject | null>;
  uploadProgress: { active: boolean; percent: number; fileName: string } | null;
  aiMode: AiExecutionMode;
  onOpenAiUsageDashboard?: () => void;
  onExportComplete: (record: ExportRecord) => void;
}

export const PodcastStudioWorkspace: React.FC<PodcastStudioWorkspaceProps> = ({
  projects,
  activeProject,
  onSelectProject,
  onUploadPodcastMedia,
  uploadProgress,
  aiMode,
  onOpenAiUsageDashboard,
  onExportComplete,
}) => {
  const [session, setSession] = useState<PodcastWorkspaceSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);
  const [analyzingStage, setAnalyzingStage] = useState<string | null>(null);
  const [detectingFaces, setDetectingFaces] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [targetDuration, setTargetDuration] = useState<'30s' | '45s' | '60s' | 'auto'>('45s');
  const [maxShorts, setMaxShorts] = useState(3);
  const [focusTopic, setFocusTopic] = useState('');
  const [autoEditOpen, setAutoEditOpen] = useState(false);
  const [autoStyleId, setAutoStyleId] = useState<PodcastAutoStyleId>('viral-interview');
  const [autoRemoveSilence, setAutoRemoveSilence] = useState(true);
  const [autoBroll, setAutoBroll] = useState(true);
  const [autoSfx, setAutoSfx] = useState(true);
  const [autoBgm, setAutoBgm] = useState(false);

  const [inspectorTab, setInspectorTab] = useState<PodcastInspectorTab>('speakers');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState('spk_1');
  const [selectedShotId, setSelectedShotId] = useState<string | null>(null);
  const [selectedBrollId, setSelectedBrollId] = useState<string | null>(null);
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [highlightedToolAnchor, setHighlightedToolAnchor] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const handleSelectCatalogTool = useCallback(
    (tool: StudioToolItem) => {
      if (tool.specialAction === 'auto-podcast-drawer') {
        setAutoEditOpen(true);
      }
      if (tool.specialAction === 'ai-usage' && onOpenAiUsageDashboard) {
        onOpenAiUsageDashboard();
      }
      if (tool.podcastTab) {
        setInspectorTab(tool.podcastTab);
      }
      setHighlightedToolAnchor(tool.anchorId);
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedToolAnchor(null);
      }, 2200);
      window.setTimeout(() => {
        const el = document.getElementById(tool.anchorId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 80);
    },
    [onOpenAiUsageDashboard]
  );

  const [brandingPresets, setBrandingPresets] = useState<PodcastBrandingPreset[]>([]);
  const [exportStatus, setExportStatus] = useState<{
    active: boolean;
    stage: string;
    progress: number;
    result?: ExportRecord;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const sessionRef = useRef<PodcastWorkspaceSession | null>(session);
  sessionRef.current = session;
  const [sessionHistory, setSessionHistory] = useState<{
    past: PodcastWorkspaceSession[];
    future: PodcastWorkspaceSession[];
  }>({ past: [], future: [] });
  const lastSessionHistoryKeyRef = useRef<{ coalesceKey: string; at: number } | null>(null);

  const loadBrandingPresets = useCallback(async () => {
    try {
      const res = await apiFetch('/api/podcast/branding-presets');
      if (res.ok) {
        const data = await safeParseJson<{ presets?: PodcastBrandingPreset[] }>(res);
        setBrandingPresets(data.presets || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadBrandingPresets();
  }, [loadBrandingPresets]);

  // Load or bootstrap Podcast Studio session when activeProject changes
  useEffect(() => {
    if (!activeProject) {
      setSession(null);
      setSessionHistory({ past: [], future: [] });
      lastSessionHistoryKeyRef.current = null;
      return;
    }
    let cancelled = false;
    setLoadingSession(true);
    setErrorBanner(null);
    setIsPlaying(false);
    setExportStatus(null);
    apiFetch(`/api/podcast/projects/${activeProject.id}/session`)
      .then(async (r) => {
        const data = await safeParseJson<{ session?: PodcastWorkspaceSession; error?: string }>(r);
        if (!r.ok || !data.session) throw new Error(data.error || 'Could not load Podcast Studio session.');
        if (cancelled) return;
        const rawLoaded = data.session;
        const loaded: PodcastWorkspaceSession = {
          ...rawLoaded,
          speakers: rawLoaded.speakers.map((sp) => ({
            ...sp,
            cutout: { ...sp.cutout, backgroundRemoval: false },
          })),
        };
        sessionRef.current = loaded;
        setSession(loaded);
        setSessionHistory({ past: [], future: [] });
        lastSessionHistoryKeyRef.current = null;
        const firstShort =
          loaded.shorts.find((s) => s.id === loaded.activeShortId) || loaded.shorts[0];
        if (firstShort) {
          setCurrentTime(firstShort.startTime);
          setSeekRequest({ time: firstShort.startTime, seq: Date.now() });
          setSelectedShotId(firstShort.shots[0]?.id || null);
          setSelectedBrollId(firstShort.broll[0]?.id || null);
          setSelectedTurnId(firstShort.dialogue[0]?.id || null);
        }
        if (loaded.speakers[0]) setSelectedSpeakerId(loaded.speakers[0].id);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorBanner(err instanceof Error ? err.message : 'Failed to load podcast session.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProject]);

  const queueSessionSave = useCallback((nextSession: PodcastWorkspaceSession) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      apiFetch(`/api/podcast/projects/${nextSession.projectId}/session`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: nextSession }),
      }).catch(() => undefined);
    }, 550);
  }, []);

  const saveSessionOnly = useCallback(
    (nextSession: PodcastWorkspaceSession) => {
      sessionRef.current = nextSession;
      setSession(nextSession);
      queueSessionSave(nextSession);
    },
    [queueSessionSave]
  );

  // Auto-save session debounced cleanly + push undoable snapshot
  const persistSession = useCallback(
    (nextSession: PodcastWorkspaceSession, coalesceKey?: string) => {
      const prevSnapshot = sessionRef.current;
      sessionRef.current = nextSession;
      setSession(nextSession);
      queueSessionSave(nextSession);

      if (prevSnapshot && prevSnapshot.projectId === nextSession.projectId) {
        const now = Date.now();
        const canCoalesce = Boolean(
          coalesceKey &&
            lastSessionHistoryKeyRef.current &&
            lastSessionHistoryKeyRef.current.coalesceKey === coalesceKey &&
            now - lastSessionHistoryKeyRef.current.at < 650
        );
        setSessionHistory((prev) => ({
          past:
            canCoalesce && prev.past.length > 0
              ? prev.past
              : [...prev.past, prevSnapshot].slice(-40),
          future: [],
        }));
        lastSessionHistoryKeyRef.current = coalesceKey ? { coalesceKey, at: now } : null;
      }
    },
    [queueSessionSave]
  );

  const canUndoSession = sessionHistory.past.length > 0;
  const canRedoSession = sessionHistory.future.length > 0;

  const handleUndoSession = useCallback(() => {
    const current = sessionRef.current;
    if (!current || sessionHistory.past.length === 0) return;
    const prevSnapshot = sessionHistory.past[sessionHistory.past.length - 1];
    setSessionHistory((prev) => ({
      past: prev.past.slice(0, -1),
      future: [current, ...prev.future].slice(0, 40),
    }));
    lastSessionHistoryKeyRef.current = null;
    sessionRef.current = prevSnapshot;
    setSession(prevSnapshot);
    queueSessionSave(prevSnapshot);
  }, [sessionHistory.past, queueSessionSave]);

  const handleRedoSession = useCallback(() => {
    const current = sessionRef.current;
    if (!current || sessionHistory.future.length === 0) return;
    const nextSnapshot = sessionHistory.future[0];
    setSessionHistory((prev) => ({
      past: [...prev.past, current].slice(-40),
      future: prev.future.slice(1),
    }));
    lastSessionHistoryKeyRef.current = null;
    sessionRef.current = nextSnapshot;
    setSession(nextSnapshot);
    queueSessionSave(nextSnapshot);
  }, [sessionHistory.future, queueSessionSave]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (target.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (tag === 'INPUT') {
          const inputType = ((target as HTMLInputElement).type || 'text').toLowerCase();
          if (inputType !== 'range' && inputType !== 'button' && inputType !== 'checkbox' && inputType !== 'radio') {
            return;
          }
        }
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (canUndoSession) {
          e.preventDefault();
          handleUndoSession();
        }
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        if (canRedoSession) {
          e.preventDefault();
          handleRedoSession();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canUndoSession, canRedoSession, handleUndoSession, handleRedoSession]);

  const activeShort =
    session?.shorts.find((s) => s.id === session.activeShortId) || session?.shorts[0] || null;

  const updateActiveShort = useCallback(
    (patch: Partial<PodcastShortProject>) => {
      const curSession = sessionRef.current;
      if (!curSession) return;
      const curShort =
        curSession.shorts.find((s) => s.id === curSession.activeShortId) || curSession.shorts[0];
      if (!curShort) return;
      const coalesceKey = `short:${curShort.id}:${Object.keys(patch).sort().join(',')}`;
      const next: PodcastWorkspaceSession = {
        ...curSession,
        shorts: curSession.shorts.map((s) =>
          s.id === curShort.id ? { ...s, ...patch } : s
        ),
      };
      persistSession(next, coalesceKey);
    },
    [persistSession]
  );

  const handleUpdateSpeakers = useCallback(
    (nextSpeakers: PodcastSpeaker[]) => {
      const curSession = sessionRef.current;
      if (!curSession) return;
      persistSession({ ...curSession, speakers: nextSpeakers }, 'speakers');
    },
    [persistSession]
  );

  const handleDetectFaces = async (): Promise<
    Array<{ regionX: number; regionY: number; regionZoom: number; avatarDataUrl?: string }>
  > => {
    if (!activeProject || activeProject.hasVideo === false || !session) return [];
    setDetectingFaces(true);
    setErrorBanner(null);
    try {
      const url = mediaUrl(`/api/videos/${activeProject.id}/preview`);
      const seeds = await detectPodcastSpeakersFromVideo(url, activeProject.duration);
      if (seeds.length === 0) {
        setErrorBanner(
          'No clear faces auto-detected in sampled frames. Adjust Speaker Anchor X/Y sliders manually.'
        );
        return [];
      }
      const base =
        session.speakers.length >= seeds.length
          ? session.speakers
          : createDefaultSpeakers(seeds.length);
      const updated = seeds.map((seed, idx) => ({
        ...(base[idx] || createDefaultSpeakers(seeds.length)[idx]),
        regionX: seed.regionX,
        regionY: seed.regionY,
        regionZoom: seed.regionZoom,
        avatarUrl: seed.avatarDataUrl || base[idx]?.avatarUrl,
      }));
      persistSession({ ...session, speakers: updated });
      if (updated[0]) setSelectedSpeakerId(updated[0].id);
      return seeds;
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Face detection failed on this video stream.'
      );
      return [];
    } finally {
      setDetectingFaces(false);
    }
  };

  const handleRunPodcastAiAnalysis = async () => {
    if (!activeProject || analyzingStage) return;
    setErrorBanner(null);
    setAnalyzingStage('Detecting visual speaker positions...');
    try {
      let detectedSpeakers: Array<{
        regionX: number;
        regionY: number;
        regionZoom: number;
        avatarDataUrl?: string;
      }> = [];
      if (activeProject.hasVideo !== false) {
        detectedSpeakers = await handleDetectFaces();
      }

      setAnalyzingStage('Starting AI speaker diarization & shorts generation...');
      const startRes = await apiFetch(`/api/podcast/projects/${activeProject.id}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiMode,
          targetDuration,
          maxShorts,
          focusTopic,
          detectedSpeakers,
        }),
      });
      const startData = await safeParseJson<{ jobId?: string; error?: string }>(startRes);
      if (!startRes.ok || !startData.jobId) {
        throw new Error(startData.error || 'Could not start Podcast AI analysis.');
      }

      const jobId = startData.jobId;
      let doneSession: PodcastWorkspaceSession | null = null;
      let transientPollErrors = 0;
      while (!doneSession) {
        await new Promise((r) => setTimeout(r, 1500));
        let stRes: Response;
        try {
          stRes = await apiFetch(`/api/podcast/analyze/${jobId}/status`);
        } catch (pollErr) {
          transientPollErrors += 1;
          if (transientPollErrors <= 6) {
            await new Promise((r) => setTimeout(r, Math.min(8000, 700 * transientPollErrors)));
            continue;
          }
          throw pollErr instanceof Error ? pollErr : new Error('Failed checking analysis status.');
        }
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
          status?: string;
          stage?: string;
          error?: string;
          session?: PodcastWorkspaceSession;
        }>(stRes);
        if (!stRes.ok) throw new Error(stData.error || 'Failed checking analysis status.');
        if (stData.stage) setAnalyzingStage(stData.stage);
        if (stData.status === 'error') {
          throw new Error(stData.error || 'AI podcast analysis failed.');
        }
        if (stData.status === 'done' && stData.session) {
          doneSession = stData.session;
        }
      }

      setSession(doneSession);
      const first = doneSession.shorts[0];
      if (first) {
        setCurrentTime(first.startTime);
        setSeekRequest({ time: first.startTime, seq: Date.now() });
        setSelectedShotId(first.shots[0]?.id || null);
        setSelectedBrollId(first.broll[0]?.id || null);
        setSelectedTurnId(first.dialogue[0]?.id || null);
      }
      if (doneSession.speakers[0]) setSelectedSpeakerId(doneSession.speakers[0].id);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Podcast AI analysis failed.');
    } finally {
      setAnalyzingStage(null);
    }
  };

  const handleSelectAutoStyle = (styleId: PodcastAutoStyleId) => {
    setAutoStyleId(styleId);
    const preset = PODCAST_AUTO_EDIT_STYLES.find((p) => p.id === styleId);
    if (preset) {
      setAutoRemoveSilence(preset.removeSilenceDefault);
      setAutoBroll(preset.autoBrollDefault);
      setAutoSfx(preset.autoSfxDefault);
      setAutoBgm(preset.bgmDefault);
    }
  };

  const handleRunAutoPodcastEditor = async () => {
    if (!activeProject || analyzingStage) return;
    setErrorBanner(null);
    setAnalyzingStage('Running Auto Podcast Editor (faces & voice)...');
    try {
      let detectedSpeakers: Array<{
        regionX: number;
        regionY: number;
        regionZoom: number;
        avatarDataUrl?: string;
      }> = [];
      if (activeProject.hasVideo !== false) {
        detectedSpeakers = await handleDetectFaces();
      }

      setAnalyzingStage('Starting Auto Podcast Editor pipeline...');
      const startRes = await apiFetch(`/api/podcast/projects/${activeProject.id}/auto-edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiMode,
          styleId: autoStyleId,
          targetDuration,
          maxShorts,
          focusTopic,
          detectedSpeakers,
          removeSilence: autoRemoveSilence,
          voiceEnhance: true,
          autoLevel: true,
          noiseReduction: 0.5,
          autoBroll,
          autoSfx,
          backgroundMusicEnabled: autoBgm,
        }),
      });
      const startData = await safeParseJson<{ jobId?: string; error?: string }>(startRes);
      if (!startRes.ok || !startData.jobId) {
        throw new Error(startData.error || 'Could not start Auto Podcast Editor.');
      }

      const jobId = startData.jobId;
      let doneSession: PodcastWorkspaceSession | null = null;
      let transientAutoEditErrors = 0;
      while (!doneSession) {
        await new Promise((r) => setTimeout(r, 1500));
        let stRes: Response;
        try {
          stRes = await apiFetch(`/api/podcast/analyze/${jobId}/status`);
        } catch (pollErr) {
          transientAutoEditErrors += 1;
          if (transientAutoEditErrors <= 6) {
            await new Promise((r) => setTimeout(r, Math.min(8000, 700 * transientAutoEditErrors)));
            continue;
          }
          throw pollErr instanceof Error ? pollErr : new Error('Failed checking Auto Editor status.');
        }
        if ((stRes.status === 429 || (stRes.status >= 500 && stRes.status < 600)) && transientAutoEditErrors < 6) {
          transientAutoEditErrors += 1;
          const waitMs = computeBackoffDelayMs({
            attempt: transientAutoEditErrors - 1,
            retryAfterMs: parseRetryAfterMs(stRes.headers.get('Retry-After')),
            baseDelayMs: stRes.status === 429 ? 1600 : 800,
            maxDelayMs: 12_000,
          });
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        transientAutoEditErrors = 0;
        const stData = await safeParseJson<{
          status?: string;
          stage?: string;
          error?: string;
          session?: PodcastWorkspaceSession;
        }>(stRes);
        if (!stRes.ok) throw new Error(stData.error || 'Failed checking Auto Editor status.');
        if (stData.stage) setAnalyzingStage(stData.stage);
        if (stData.status === 'error') {
          throw new Error(stData.error || 'Auto Podcast Editor failed.');
        }
        if (stData.status === 'done' && stData.session) {
          doneSession = stData.session;
        }
      }

      setSession(doneSession);
      const first = doneSession.shorts[0];
      if (first) {
        setCurrentTime(first.startTime);
        setSeekRequest({ time: first.startTime, seq: Date.now() });
        setSelectedShotId(first.shots[0]?.id || null);
        setSelectedBrollId(first.broll[0]?.id || null);
        setSelectedTurnId(first.dialogue[0]?.id || null);
      }
      if (doneSession.speakers[0]) setSelectedSpeakerId(doneSession.speakers[0].id);
      setAutoEditOpen(false);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Auto Podcast Editor failed.');
    } finally {
      setAnalyzingStage(null);
    }
  };

  const handleExportPodcastShort = async () => {
    if (!activeProject || !activeShort || !session || exportStatus?.active) return;
    setErrorBanner(null);
    setIsPlaying(false);

    try {
      const matteId: string | null = null;

      setExportStatus({
        active: true,
        stage: 'Starting vertical 1080×1920 MP4 render...',
        progress: 52,
      });
      const startRes = await apiFetch(`/api/podcast/projects/${activeProject.id}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          short: activeShort,
          speakers: session.speakers,
          matteId,
        }),
      });
      const startData = await safeParseJson<{ jobId?: string; error?: string }>(startRes);
      if (!startRes.ok || !startData.jobId) {
        throw new Error(startData.error || 'Could not start Podcast export.');
      }

      let finishedRecord: ExportRecord | null = null;
      let transientPollErrors = 0;
      while (!finishedRecord) {
        await new Promise((r) => setTimeout(r, 1400));
        let stRes: Response;
        try {
          stRes = await apiFetch(`/api/podcast/export/${startData.jobId}/status`);
        } catch (pollErr) {
          transientPollErrors += 1;
          if (transientPollErrors <= 6) {
            await new Promise((r) => setTimeout(r, Math.min(8000, 700 * transientPollErrors)));
            continue;
          }
          throw pollErr instanceof Error
            ? pollErr
            : new Error('Lost connection while checking podcast export status.');
        }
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
          status?: string;
          stage?: string;
          progress?: number;
          error?: string;
          exportRecord?: ExportRecord;
        }>(stRes);
        if (!stRes.ok) throw new Error(stData.error || 'Export check failed.');
        setExportStatus({
          active: true,
          stage: stData.stage || 'Rendering Podcast Short...',
          progress: Math.max(52, Math.min(99, stData.progress || 65)),
        });
        if (stData.status === 'error') {
          throw new Error(stData.error || 'Podcast export failed.');
        }
        if (stData.status === 'done' && stData.exportRecord) {
          finishedRecord = stData.exportRecord;
        }
      }

      onExportComplete(finishedRecord);
      setExportStatus({
        active: false,
        stage: 'Podcast Short ready!',
        progress: 100,
        result: finishedRecord,
      });
    } catch (err) {
      setExportStatus(null);
      setErrorBanner(err instanceof Error ? err.message : 'Podcast Short export failed.');
    }
  };

  const handleSelectUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErrorBanner(null);
    await onUploadPodcastMedia(f);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-4 space-y-4">
      {/* Hidden Multi-Format Podcast Importer (Video + Audio) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        onChange={handleSelectUploadFile}
        className="hidden"
      />

      {/* Top Studio Header & Source Importer Bar */}
      <div className="rounded-xl border border-slate-800 bg-[#121826] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs shadow-indigo-950/60">
            <Mic className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-50 tracking-tight">
                Podcast Studio
              </h1>
              <span className="text-[11px] font-mono text-slate-600">·</span>
              <button
                id="tool-ai-usage"
                data-tool-anchor="tool-ai-usage"
                type="button"
                title="Current AI routing mode — click to view AI Usage & Limits"
                onClick={() => onOpenAiUsageDashboard?.()}
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border transition-all cursor-pointer ${
                  highlightedToolAnchor === 'tool-ai-usage'
                    ? 'border-indigo-400 bg-indigo-600 text-white ring-2 ring-indigo-500/30'
                    : 'border-slate-700/80 bg-[#182032] text-slate-200 hover:border-indigo-400/50 hover:text-white'
                }`}
              >
                AI: {aiMode === 'resilient' ? 'Smart Hybrid' : aiMode.charAt(0).toUpperCase() + aiMode.slice(1)}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              9:16 speaker framing, auto camera switching, B-roll cutaways &amp; karaoke word highlights
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {projects.length > 0 && (
            <select
              aria-label="Select podcast project"
              value={activeProject?.id || ''}
              onChange={(e) => onSelectProject(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-700/80 bg-[#182032] text-xs font-semibold text-slate-100 max-w-[240px] focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.hasVideo === false ? '[Audio] ' : ''}
                  {p.originalName} ({Math.round(p.duration)}s)
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            disabled={Boolean(uploadProgress?.active)}
            title="Upload a multi-speaker podcast video or audio track"
            onClick={() => fileInputRef.current?.click()}
            className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {uploadProgress?.active ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {uploadProgress?.active
              ? `Uploading ${uploadProgress.percent}%`
              : 'Import Podcast Video / Audio'}
          </button>
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="animate-ui-enter rounded-xl border border-red-500/35 bg-red-500/15 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-red-200"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="font-semibold text-red-300 hover:text-red-100 hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Empty State when no project exists yet */}
      {!activeProject && (
        <div className="animate-ui-enter rounded-xl border border-dashed border-slate-700 bg-[#121826] py-16 px-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 mx-auto flex items-center justify-center">
            <Film className="w-6 h-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-bold text-slate-50">
              Import a Podcast Video or Audio Track
            </h2>
            <p className="text-xs text-slate-400">
              Upload multi-speaker MP4, MOV, WebM video interviews or MP3, WAV, M4A audio recordings to detect speakers, switch cameras automatically, and generate 9:16 Podcast Shorts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ui-btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload Podcast Media
          </button>
        </div>
      )}

      {/* Main Functional Studio Workspace */}
      {activeProject && (
        <>
          {loadingSession || !session || !activeShort ? (
            <div className="rounded-xl border border-slate-800 bg-[#121826] p-12 flex items-center justify-center gap-2.5 text-xs font-medium text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              Loading Podcast Studio waveform and session...
            </div>
          ) : (
            <div className="space-y-4">
              {/* AI Shorts Generator + Short Switcher Bar */}
              <div className="rounded-xl border border-slate-800 bg-[#121826] p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-100">
                      AI Podcast Shorts Generator
                    </span>
                    <select
                      value={targetDuration}
                      onChange={(e) =>
                        setTargetDuration(e.target.value as '30s' | '45s' | '60s' | 'auto')
                      }
                      className="px-2 py-1 rounded-md border border-slate-700/80 bg-[#182032] text-xs text-slate-100 font-medium focus:outline-none focus:border-indigo-500"
                    >
                      <option value="30s">~30s Shorts</option>
                      <option value="45s">~45s Shorts</option>
                      <option value="60s">~60s Shorts</option>
                      <option value="auto">Auto Highlight Length</option>
                    </select>
                    <select
                      value={maxShorts}
                      onChange={(e) => setMaxShorts(Number(e.target.value))}
                      className="px-2 py-1 rounded-md border border-slate-700/80 bg-[#182032] text-xs text-slate-100 font-medium focus:outline-none focus:border-indigo-500"
                    >
                      <option value={2}>2 Shorts</option>
                      <option value={3}>3 Shorts</option>
                      <option value={4}>4 Shorts</option>
                      <option value={5}>5 Shorts</option>
                    </select>
                    <input
                      type="text"
                      value={focusTopic}
                      onChange={(e) => setFocusTopic(e.target.value)}
                      placeholder="Optional topic focus..."
                      className="px-2.5 py-1 rounded-md border border-slate-700/80 bg-[#182032] text-xs text-slate-100 placeholder:text-slate-500 w-44 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(analyzingStage)}
                      onClick={() => setAutoEditOpen((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-60 transition-all ${
                        autoEditOpen
                          ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs shadow-indigo-950/60'
                          : 'ui-btn-secondary'
                      }`}
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Auto Podcast Editor
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(analyzingStage)}
                      onClick={handleRunPodcastAiAnalysis}
                      className="ui-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {analyzingStage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {analyzingStage || 'AI Analyze & Generate Shorts'}
                    </button>

                    <button
                      type="button"
                      disabled={!canUndoSession}
                      onClick={handleUndoSession}
                      title="Undo (Ctrl+Z)"
                      aria-label="Undo"
                      className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Undo</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canRedoSession}
                      onClick={handleRedoSession}
                      title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
                      aria-label="Redo"
                      className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Redo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const st = Number(
                          Math.min(Math.max(0, activeProject.duration - 15), currentTime).toFixed(2)
                        );
                        const en = Number(Math.min(activeProject.duration, st + 35).toFixed(2));
                        const custom: PodcastShortProject = {
                          id: `pshort_c_${Date.now().toString(36)}`,
                          title: `Custom Short ${session.shorts.length + 1}`,
                          reason: 'Manual timeline selection',
                          viralityScore: 85,
                          startTime: st,
                          endTime: en,
                          aspectRatio: '9:16',
                          fps: 30,
                          quality: '1080p',
                          shots: buildAutoCameraShots({
                            clipStart: st,
                            clipEnd: en,
                            dialogue: session.fullDialogue,
                            speakers: session.speakers,
                            autoEdit: true,
                          }),
                          broll: [],
                          dialogue: session.fullDialogue.filter(
                            (d) => d.end > st && d.start < en
                          ),
                          subtitles: createDefaultPodcastSubtitles(),
                          watermark: activeShort?.watermark
                            ? { ...activeShort.watermark }
                            : createDefaultPodcastWatermark(),
                          fx: createDefaultPodcastFx(),
                        };
                        persistSession({
                          ...session,
                          shorts: [...session.shorts, custom],
                          activeShortId: custom.id,
                        });
                        setCurrentTime(custom.startTime);
                        setSeekRequest({ time: custom.startTime, seq: Date.now() });
                      }}
                      className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-indigo-400" />
                      New Short
                    </button>
                  </div>
                </div>

                {/* Auto Podcast Editor Configuration Drawer */}
                {autoEditOpen && (
                  <div
                    id="tool-podcast-auto-editor"
                    data-tool-anchor="tool-podcast-auto-editor"
                    className={`animate-ui-enter rounded-lg border bg-[#0E1420] p-3 space-y-3 transition-all duration-150 ${
                      highlightedToolAnchor === 'tool-podcast-auto-editor'
                        ? 'border-indigo-400 ring-2 ring-indigo-500/30'
                        : 'border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-100">
                          One-Click Auto Podcast Editor
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Choose an editing style to automatically transcribe, diarize speakers, cut silences, add camera cuts, B-roll, SFX, hooks &amp; captions for preview before export.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(analyzingStage)}
                        onClick={handleRunAutoPodcastEditor}
                        className="ui-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {analyzingStage ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5" />
                        )}
                        {analyzingStage || 'Run Auto Podcast Edit'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {PODCAST_AUTO_EDIT_STYLES.map((preset) => {
                        const selected = autoStyleId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectAutoStyle(preset.id)}
                            className={`ui-card-hover rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                              selected
                                ? 'border-indigo-500 bg-indigo-600/15 ring-1 ring-indigo-500/40'
                                : 'border-slate-800 bg-[#121826] hover:border-indigo-400/50'
                            }`}
                          >
                            <p className="text-xs font-semibold text-slate-100">{preset.label}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                              {preset.tagline}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-800 text-[11px] font-semibold text-slate-200">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoRemoveSilence}
                          onChange={(e) => setAutoRemoveSilence(e.target.checked)}
                          className="accent-indigo-500 cursor-pointer"
                        />
                        Auto-Remove Silence
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoBroll}
                          onChange={(e) => setAutoBroll(e.target.checked)}
                          className="accent-indigo-500 cursor-pointer"
                        />
                        Auto B-Roll Search &amp; Insert
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoSfx}
                          onChange={(e) => setAutoSfx(e.target.checked)}
                          className="accent-indigo-500 cursor-pointer"
                        />
                        Auto Sound Effects
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoBgm}
                          onChange={(e) => setAutoBgm(e.target.checked)}
                          className="accent-indigo-500 cursor-pointer"
                        />
                        Ducked Background Music
                      </label>
                    </div>
                  </div>
                )}

                {/* AI Pipeline Routing / Fallback Notice */}
                {session.aiRoutingSummary && (
                  <div
                    className={`rounded-lg border px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                      session.aiRoutingSummary.usedLocalFallback
                        ? 'border-amber-500/35 bg-amber-500/15 text-amber-200'
                        : 'border-slate-800 bg-[#0E1420] text-slate-300'
                    }`}
                  >
                    <span className="font-medium">
                      {session.aiRoutingSummary.usedLocalFallback
                        ? 'Smart Hybrid Local Fallback used (cloud AI providers unavailable or quota-limited) — verify & adjust timings below.'
                        : 'AI Pipeline Complete'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {session.aiRoutingSummary.asrModel ? `ASR: ${session.aiRoutingSummary.asrModel} · ` : ''}
                      {session.aiRoutingSummary.reasoningModel
                        ? `Reasoning: ${session.aiRoutingSummary.reasoningModel}`
                        : ''}
                    </span>
                  </div>
                )}

                {/* Short Clips Strip */}
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  {session.shorts.map((sh) => {
                    const isAct = sh.id === activeShort.id;
                    return (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          saveSessionOnly({ ...session, activeShortId: sh.id });
                          setCurrentTime(sh.startTime);
                          setSeekRequest({ time: sh.startTime, seq: Date.now() });
                          setSelectedShotId(sh.shots[0]?.id || null);
                          setSelectedBrollId(sh.broll[0]?.id || null);
                          setSelectedTurnId(sh.dialogue[0]?.id || null);
                        }}
                        className={`ui-card-hover shrink-0 px-3 py-1.5 rounded-lg border text-left transition-all cursor-pointer max-w-[240px] ${
                          isAct
                            ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs shadow-indigo-950/60'
                            : 'border-slate-700/80 bg-[#182032] hover:border-indigo-400/50 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold truncate">{sh.title}</span>
                          <span className="text-[10px] font-mono opacity-80 tabular-nums">
                            {Math.round(sh.endTime - sh.startTime)}s
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Center Stage: Left 9:16 Podcast Preview + Export | Right Multi-Tool Inspector */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#121826] p-3.5 space-y-3">
                  <div className="rounded-xl bg-[#0B0F17] p-2 sm:p-2.5 border border-slate-800">
                    <PodcastPreviewCanvas
                      project={activeProject}
                      short={activeShort}
                      speakers={session.speakers}
                      waveformPeaks={session.waveformPeaks}
                      currentTime={currentTime}
                      isPlaying={isPlaying}
                      onTimeUpdate={setCurrentTime}
                      onPlayPause={setIsPlaying}
                      seekRequest={seekRequest}
                      onUpdateFx={(fxPatch) =>
                        updateActiveShort({ fx: { ...activeShort.fx, ...fxPatch } })
                      }
                      selectedSpeakerId={selectedSpeakerId}
                    />
                  </div>

                  {/* Short Range & Export Controls */}
                  <div
                    id="tool-podcast-export"
                    data-tool-anchor="tool-podcast-export"
                    className={`pt-2 border-t border-slate-800 space-y-2.5 rounded-lg transition-all duration-150 ${
                      highlightedToolAnchor === 'tool-podcast-export'
                        ? 'ring-2 ring-indigo-500/35 p-2 -m-1 bg-[#0E1420]'
                        : ''
                    }`}
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <label className="space-y-1 text-[10px] font-medium text-slate-400">
                        <span>Start (s)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={activeShort.startTime}
                          onChange={(e) => {
                            const v = Math.max(0, Math.min(activeShort.endTime - 2, Number(e.target.value) || 0));
                            updateActiveShort({ startTime: v });
                          }}
                          className="w-full px-2 py-1 rounded border border-slate-700/80 bg-[#182032] text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </label>
                      <label className="space-y-1 text-[10px] font-medium text-slate-400">
                        <span>End (s)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={activeShort.endTime}
                          onChange={(e) => {
                            const v = Math.min(
                              activeProject.duration,
                              Math.max(activeShort.startTime + 2, Number(e.target.value) || 0)
                            );
                            updateActiveShort({ endTime: v });
                          }}
                          className="w-full px-2 py-1 rounded border border-slate-700/80 bg-[#182032] text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </label>
                      <label className="space-y-1 text-[10px] font-medium text-slate-400">
                        <span>Resolution</span>
                        <select
                          value={activeShort.quality}
                          onChange={(e) =>
                            updateActiveShort({ quality: e.target.value as ExportQuality })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-700/80 text-xs bg-[#182032] text-slate-100 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="1080p">1080×1920</option>
                          <option value="720p">720×1280</option>
                        </select>
                      </label>
                      <label className="space-y-1 text-[10px] font-medium text-slate-400">
                        <span>Frame Rate</span>
                        <select
                          value={activeShort.fps}
                          onChange={(e) =>
                            updateActiveShort({ fps: Number(e.target.value) as 24 | 30 | 60 })
                          }
                          className="w-full px-2 py-1 rounded border border-slate-700/80 text-xs bg-[#182032] text-slate-100 focus:outline-none focus:border-indigo-500"
                        >
                          <option value={30}>30 FPS</option>
                          <option value={60}>60 FPS</option>
                          <option value={24}>24 FPS</option>
                        </select>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(exportStatus?.active)}
                      onClick={handleExportPodcastShort}
                      className="ui-btn-primary w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {exportStatus?.active ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      {exportStatus?.active
                        ? exportStatus.stage
                        : `Export ${activeShort.quality} 9:16 Podcast Short MP4`}
                    </button>

                    {exportStatus?.active && (
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 transition-all duration-300"
                          style={{ width: `${exportStatus.progress}%` }}
                        />
                      </div>
                    )}

                    {exportStatus?.result && (
                      <div className="animate-ui-enter rounded-lg border border-emerald-500/35 bg-emerald-500/15 p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 text-emerald-200 font-semibold min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="truncate">{exportStatus.result.filename}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const rec = exportStatus.result;
                            if (!rec) return;
                            void downloadExportFile(
                              rec.previewUrl || rec.downloadUrl,
                              rec.filename
                            ).catch((err) =>
                              setErrorBanner(
                                err instanceof Error ? err.message : 'Failed to download MP4.'
                              )
                            );
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-500 shrink-0 cursor-pointer transition-colors"
                        >
                          Download MP4
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Multi-Tool Inspector */}
                <div className="lg:col-span-7">
                  <PodcastInspectorPanels
                    projectId={activeProject.id}
                    hasVideo={activeProject.hasVideo !== false}
                    aiMode={aiMode}
                    activeTab={inspectorTab}
                    onTabChange={setInspectorTab}
                    highlightedToolAnchor={highlightedToolAnchor}
                    onSelectCatalogTool={handleSelectCatalogTool}
                    speakers={session.speakers}
                    selectedSpeakerId={selectedSpeakerId}
                    onSelectSpeaker={setSelectedSpeakerId}
                    onUpdateSpeakers={handleUpdateSpeakers}
                    onDetectFaces={handleDetectFaces}
                    detectingFaces={detectingFaces}
                    short={activeShort}
                    currentTime={currentTime}
                    onUpdateShort={updateActiveShort}
                    selectedShotId={selectedShotId}
                    onSelectShot={setSelectedShotId}
                    selectedBrollId={selectedBrollId}
                    onSelectBroll={setSelectedBrollId}
                    selectedTurnId={selectedTurnId}
                    onSelectTurn={setSelectedTurnId}
                    brandingPresets={brandingPresets}
                    onRefreshBrandingPresets={loadBrandingPresets}
                    onNotifyError={setErrorBanner}
                  />
                </div>
              </div>

              {/* Bottom Dock: Editable 8-Track Podcast Multitrack Timeline */}
              <PodcastTimeline
                duration={activeProject.duration}
                short={activeShort}
                speakers={session.speakers}
                waveformPeaks={session.waveformPeaks}
                currentTime={currentTime}
                selectedShotId={selectedShotId}
                selectedBrollId={selectedBrollId}
                selectedTurnId={selectedTurnId}
                onSeek={(t) => {
                  setCurrentTime(t);
                  setSeekRequest({ time: t, seq: Date.now() });
                }}
                onSelectShot={(id) => {
                  setSelectedShotId(id);
                  setInspectorTab('camera');
                }}
                onSelectBroll={(id) => {
                  setSelectedBrollId(id);
                  setInspectorTab('broll');
                }}
                onSelectTurn={(id) => {
                  setSelectedTurnId(id);
                  setInspectorTab('subtitles');
                }}
                onUpdateShots={(shots) =>
                  updateActiveShort({
                    shots,
                    fx: { ...activeShort.fx, cameraAutoEdit: false },
                  })
                }
                onUpdateBroll={(broll) => updateActiveShort({ broll })}
                onUpdateDialogue={(dialogue) => updateActiveShort({ dialogue })}
                onUpdateFx={(fxPatch) =>
                  updateActiveShort({ fx: { ...activeShort.fx, ...fxPatch } })
                }
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};
