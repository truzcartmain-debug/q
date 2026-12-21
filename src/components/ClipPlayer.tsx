import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Frame,
  Grid3X3,
  Keyboard,
  Layers,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  Scissors,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AspectRatio,
  CaptionBeat,
  ClipCandidate,
  CropMode,
  SfxId,
  SplitRegionConfig,
  StudioPreviewQuality,
  StudioSelectedElement,
  VideoProject,
} from '../types';
import { formatTimecode, snapTimeToStep } from '../utils/format';
import {
  getEffectiveHookScore,
  getEffectiveHookWindow,
  isPriorityHook,
} from '../lib/hookRanking';
import { apiFetch, apiUrl, mediaUrl } from '../lib/api';
import { fetchBinaryInChunks } from '../lib/download';
import { SFX_BY_ID } from '../data/sfxLibrary';
import {
  computeNeonOutlineMetrics,
  evaluateCinematicNeonFrame,
  evaluateNeonOutlineFrame,
  hexToRgb,
  resolveNeonOutlineConfig,
  splitBeatIntoTwoLines,
} from '../lib/neonOutline';
import { resolveEndingSticker } from '../lib/endingEmojis';
import { computeOverlayMetrics, resolveWatermarkAnchorPct } from '../lib/overlayMetrics';
import {
  buildVideoLayerTransformCssParts,
  hasCenteredVideoTransform,
  normalizeVideoOpacity,
} from '../lib/videoTransform';
import {
  buildCinematicGlowCssTextShadow,
  buildCinematicGlowInRangeIndexMap,
  buildCinematicGlowWordKey,
  computeCinematicGlowMetrics,
  evaluateCinematicGlowFrame,
  formatCssRgba,
  resolveCinematicGlowBeatConfig,
  resolveCinematicGlowCssFontStack,
  resolveCinematicGlowCssFontWeight,
} from '../lib/cinematicGlow';
import { AI_EDIT_EVENT_LABELS, evaluateAutoEditFrame } from '../lib/autoEditTimeline';
import {
  computeGamingHookBannerMetrics,
  evaluateGamingHookBannerFrame,
  resolveGamingHookBannerConfig,
} from '../lib/gamingHookBanner';
import { computeFillZoomOutFrame } from '../lib/videoFraming';
import { evaluateEffectLayersAtTime } from '../lib/effectLayers';
import {
  isSignatureVisibleAt,
  resolveSignatureCoordsPct,
  signatureFontClass,
} from '../lib/signatures';
import {
  computeAspectSafeCropRect,
  computeSplitLayoutGeometry,
  interpolateFacecamKeyframe,
} from '../lib/facecamSplit';
import {
  BACKGROUND_MUSIC_TRACKS,
  getBackgroundMusicTimeAtClipRel,
  getEndingFreezeDurationSec,
  getPhonkDropVolumeMultiplier,
} from '../lib/backgroundMusic';
import {
  findProfanityAudioRanges,
  maskProfanityText,
} from '../lib/profanity';
import {
  computeSkullMetrics,
  evaluateReferenceSkullEnding,
  getSkullEndingTiming,
  hexToRgbTuple,
  resolveSkullConfig,
} from '../lib/skullEnding';
import { resolveColorCorrectionMath } from '../lib/colorCorrection';
import { applyMaxWordsToCaptionBeats } from '../lib/captionPhrase';

export interface ClipPlayerTimelineActions {
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onDuplicate?: () => void;
  onSplitAtPlayhead?: (splitTime: number) => void;
  onDelete?: () => void;
  canDelete?: boolean;
  onExport?: () => void;
  isExporting?: boolean;
  exportLabel?: string;
}

export interface ClipPlayerTimelineContext {
  liveTime: number;
  relCurrent: number;
  clipDuration: number;
  isPlaying: boolean;
  togglePlay: () => void;
  seekTo: (t: number) => void;
  timelineZoom: number;
  setTimelineZoom: (z: number) => void;
  snapEnabled: boolean;
  setSnapEnabled: (v: boolean) => void;
  audioWaveformBars: Array<{ idx: number; pct: number; t: number }>;
}

interface ClipPlayerProps {
  project: VideoProject;
  allProjects?: VideoProject[];
  clip: ClipCandidate;
  currentTime: number;
  onTimeUpdate: (time: number) => void;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  seekRequest?: { time: number; seq: number } | null;
  isRegeneratingAi?: boolean;
  playbackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  selectedElement?: StudioSelectedElement;
  onSelectElement?: (el: StudioSelectedElement) => void;
  previewQuality?: StudioPreviewQuality;
  trackVisibility?: { video: boolean; overlay: boolean; audio: boolean; captions: boolean };
  onToggleTrackVisibility?: (track: 'video' | 'overlay' | 'audio' | 'captions') => void;
  trackLocks?: { video: boolean; overlay: boolean; audio: boolean; captions: boolean };
  onToggleTrackLock?: (track: 'video' | 'overlay' | 'audio' | 'captions') => void;
  timelineActions?: ClipPlayerTimelineActions;
  timelineCaptionSlot?: React.ReactNode;
  timelineFooterSlot?: React.ReactNode;
  customTimelineDock?: (ctx: ClipPlayerTimelineContext) => React.ReactNode;
  renderFrame?: (nodes: {
    previewStage: React.ReactNode;
    timelineDock: React.ReactNode;
  }) => React.ReactNode;
}

function computeSplitCropRect(
  srcW: number,
  srcH: number,
  paneAR: number,
  region: SplitRegionConfig = { x: 0.5, y: 0.5, zoom: 1 }
): { safeW: number; safeH: number; cropX: number; cropY: number; cropW: number; cropH: number } {
  return computeAspectSafeCropRect(srcW, srcH, paneAR, region);
}

function computeSplitVideoStyle(
  srcW: number,
  srcH: number,
  paneAR: number,
  region: SplitRegionConfig = { x: 0.5, y: 0.5, zoom: 1 }
): React.CSSProperties {
  const { safeW, safeH, cropX, cropY, cropW, cropH } = computeSplitCropRect(
    srcW,
    srcH,
    paneAR,
    region
  );
  return {
    position: 'absolute',
    width: `${(safeW / cropW) * 100}%`,
    height: `${(safeH / cropH) * 100}%`,
    maxWidth: 'none',
    maxHeight: 'none',
    left: `${-(cropX / cropW) * 100}%`,
    top: `${-(cropY / cropH) * 100}%`,
    objectFit: 'fill',
  };
}

function normalizeAeStyle(style?: string): string {
  switch (style) {
    case 'ae-glow':
    case 'ae-cyan':
      return 'ae-white-halo';
    case 'ae-amber':
    case 'ae-violet':
    case 'ae-emerald':
    case 'ae-crimson':
      return 'ae-crimson-halo';
    default:
      return style || 'hormozi';
  }
}

function normalizeAeAnim(anim?: string): string {
  switch (anim) {
    case 'ae-char-wave':
      return 'ae-ember-type';
    case 'ae-glitch':
    case 'ae-swirl-in':
      return 'ae-crimson-split';
    case 'ae-word-snap':
    case 'ae-wipe-reveal':
    case 'ae-skew-wipe':
    case 'ae-cinematic-fade':
      return 'ae-word-blur';
    case 'ae-glow-fade':
    case 'ae-grow':
    case 'ae-bloom-grow':
    case 'ae-tracking':
    case 'ae-drip-glow':
      return 'ae-glow-drift';
    default:
      return anim || 'word-pop';
  }
}

function getAeGlowClass(style?: string): string {
  const norm = normalizeAeStyle(style);
  switch (norm) {
    case 'ae-crimson-halo':
      return 'ae-crimson-halo-text';
    case 'ae-white-halo':
      return 'ae-white-halo-text';
    case 'ae-ember-red':
      return 'ae-ember-red-text';
    default:
      return '';
  }
}

function isAeGlowPreset(style?: string): boolean {
  const norm = normalizeAeStyle(style);
  return norm === 'ae-crimson-halo' || norm === 'ae-white-halo' || norm === 'ae-ember-red';
}

function getCrimsonSplitStartIdx(words: string[], emphasisLower?: string): number {
  if (words.length <= 1) return words.length;
  if (emphasisLower) {
    const matchIdx = words.findIndex((w) => {
      const clean = w.replace(/[^a-z0-9']/gi, '').toLowerCase();
      return clean === emphasisLower || w.toLowerCase().includes(emphasisLower);
    });
    if (matchIdx > 0) return matchIdx;
  }
  return Math.max(1, Math.ceil(words.length * 0.55));
}

function renderStaggeredAeChars(
  text: string,
  animClass: string,
  stepMs = 22,
  startCharIndex = 0
): React.ReactNode {
  const words = text.split(/(\s+)/);
  let charCursor = startCharIndex;
  return words.map((part, pIdx) => {
    if (/^\s+$/.test(part)) {
      return <React.Fragment key={`sp_${pIdx}`}>{part}</React.Fragment>;
    }
    const chars = Array.from(part);
    return (
      <span key={`wd_${pIdx}`} className="inline-block whitespace-nowrap">
        {chars.map((ch, cIdx) => {
          const idx = charCursor++;
          return (
            <span
              key={`ch_${pIdx}_${cIdx}`}
              className={`inline-block ${animClass}`}
              style={{ animationDelay: `${Math.min(idx, 40) * stepMs}ms` }}
            >
              {ch}
            </span>
          );
        })}
      </span>
    );
  });
}

export function ClipPlayer({
  project,
  allProjects = [],
  clip,
  currentTime,
  onTimeUpdate,
  onUpdateClip,
  seekRequest,
  isRegeneratingAi = false,
  timelineActions,
  timelineCaptionSlot,
  timelineFooterSlot,
  playbackRate: playbackRateProp,
  onPlaybackRateChange,
  isMuted: isMutedProp,
  onToggleMute,
  selectedElement = 'none',
  onSelectElement,
  previewQuality = 'auto',
  trackVisibility,
  onToggleTrackVisibility,
  trackLocks,
  onToggleTrackLock,
  customTimelineDock,
  renderFrame,
}: ClipPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bottomCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bottomVideoRef = useRef<HTMLVideoElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const rulerScrollRef = useRef<HTMLDivElement | null>(null);
  const videoScrollRef = useRef<HTMLDivElement | null>(null);
  const overlayScrollRef = useRef<HTMLDivElement | null>(null);
  const audioScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollSyncLockRef = useRef(false);

  const effectiveTrackVis = trackVisibility || {
    video: true,
    overlay: true,
    audio: true,
    captions: true,
  };
  const effectiveTrackLocks = trackLocks || {
    video: false,
    overlay: false,
    audio: false,
    captions: false,
  };

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [localMuted, setLocalMuted] = useState(false);
  const isMuted = isMutedProp ?? localMuted;
  const setIsMuted = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(isMuted) : updater;
    if (onToggleMute) {
      if (next !== isMuted) onToggleMute();
    } else {
      setLocalMuted(next);
    }
  };
  const [loopClip, setLoopClip] = useState(true);
  const [localPlaybackRate, setLocalPlaybackRate] = useState<number>(1);
  const playbackRate = playbackRateProp ?? localPlaybackRate;
  const setPlaybackRate = (rate: number) => {
    if (onPlaybackRateChange) {
      onPlaybackRateChange(rate);
    } else {
      setLocalPlaybackRate(rate);
    }
  };
  const [previewZoom, setPreviewZoom] = useState<'fit' | '0.75' | '1' | '1.25'>('fit');
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [showRuleGrid, setShowRuleGrid] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [stageFullscreen, setStageFullscreen] = useState(false);
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | 'playhead' | null>(null);
  const [osDragPos, setOsDragPos] = useState<{ x: number; y: number } | null>(null);
  const osDidDragRef = useRef(false);
  const [wmDragPos, setWmDragPos] = useState<{ x: number; y: number } | null>(null);
  const wmDidDragRef = useRef(false);
  const [sigDragPos, setSigDragPos] = useState<{ x: number; y: number } | null>(null);
  const sigDidDragRef = useRef(false);
  const [capDragPos, setCapDragPos] = useState<{ x: number; y: number } | null>(null);
  const capDidDragRef = useRef(false);
  const [liveTime, setLiveTime] = useState(currentTime);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() =>
    clip.aspectRatio === '9:16'
      ? { width: 290, height: 515 }
      : clip.aspectRatio === '1:1'
      ? { width: 360, height: 360 }
      : { width: 600, height: 337.5 }
  );
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<string | null>(null);
  const [videoRetryNonce, setVideoRetryNonce] = useState(0);
  const [previewFallbackUrl, setPreviewFallbackUrl] = useState<string | null>(null);
  const [blobFallbackUrl, setBlobFallbackUrl] = useState<string | null>(null);
  const recoveryStageRef = useRef<'direct' | 'blob' | 'transcode' | 'transcode_blob' | 'exhausted'>('direct');
  const recoveringRef = useRef(false);
  const directNudgeCountRef = useRef(0);
  const loadGenerationRef = useRef(0);
  const lastParentSyncRef = useRef(0);
  const isBufferingRef = useRef(false);
  const waitingSinceRef = useRef<number | null>(null);
  const lastAdvanceCheckRef = useRef<{ time: number; at: number }>({ time: 0, at: 0 });
  const prevPlayheadTimeRef = useRef(currentTime);
  const lastMusicSeekAtRef = useRef(0);
  const pendingRestoreSeekRef = useRef<{ time: number; resume: boolean } | null>(null);
  const proxyReadyForUpgradeRef = useRef(false);
  const triggeredSfxRef = useRef<Set<string>>(new Set());
  const triggeredBleepRef = useRef<Set<string>>(new Set());
  const sharedAudioCtxRef = useRef<AudioContext | null>(null);
  const sfxBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const sfxFetchingRef = useRef<Set<string>>(new Set());
  const activeSfxNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const musicGainNodeRef = useRef<GainNode | null>(null);
  const musicSourceElRef = useRef<HTMLAudioElement | null>(null);
  const [musicBlobFallbackUrl, setMusicBlobFallbackUrl] = useState<string | null>(null);
  const musicBlobLoadingRef = useRef(false);
  const mirrorDrawFnRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const syncSize = () => {
      const w = el.clientWidth || el.getBoundingClientRect().width;
      const h = el.clientHeight || el.getBoundingClientRect().height;
      if (w > 20 && h > 20) {
        setStageSize((prev) =>
          Math.abs(prev.width - w) > 0.5 || Math.abs(prev.height - h) > 0.5
            ? { width: w, height: h }
            : prev
        );
      }
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(syncSize);
    obs.observe(el);
    return () => obs.disconnect();
  }, [clip.aspectRatio, clip.id]);

  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);
  const defaultSourcePath = `/api/videos/${encodeURIComponent(project.id)}/source`;
  const defaultPreviewPath = `/api/videos/${encodeURIComponent(project.id)}/preview`;
  const preferredPreviewPath =
    !project.sourceUrl || project.sourceUrl === defaultSourcePath
      ? defaultPreviewPath
      : project.sourceUrl;

  const directVideoSrc = useMemo(() => {
    const base = mediaUrl(preferredPreviewPath);
    return videoRetryNonce > 0 ? `${base}${base.includes('?') ? '&' : '?'}v=${videoRetryNonce}` : base;
  }, [preferredPreviewPath, videoRetryNonce]);
  const videoSrc = blobFallbackUrl || previewFallbackUrl || directVideoSrc;
  const shouldWatchPreviewProxy =
    preferredPreviewPath === defaultPreviewPath &&
    (project.duration ?? 0) <= 240 &&
    (project.sizeBytes ?? 0) <= 250 * 1024 * 1024 &&
    ((project.sizeBytes ?? 0) > 12 * 1024 * 1024 ||
      (project.width ?? 0) > 1280 ||
      (project.fps ?? 0) > 35);

  useEffect(() => {
    loadGenerationRef.current += 1;
    setVideoReady(false);
    setIsBuffering(false);
    isBufferingRef.current = false;
    setVideoError(null);
    setLoadingDetail(null);
    recoveryStageRef.current = 'direct';
    recoveringRef.current = false;
    directNudgeCountRef.current = 0;
    pendingRestoreSeekRef.current = null;
    proxyReadyForUpgradeRef.current = false;
    setPreviewFallbackUrl(null);
    setBlobFallbackUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [project.id, project.sourceUrl]);

  // Poll lightweight preview proxy build status for heavy 1080p60/large uploads and upgrade seamlessly
  useEffect(() => {
    if (!shouldWatchPreviewProxy || previewFallbackUrl || blobFallbackUrl) return;
    let cancelled = false;
    let sawNotReady = false;
    let attempts = 0;

    const checkProxy = async () => {
      if (cancelled || attempts >= 36) return;
      attempts += 1;
      try {
        const res = await apiFetch(`/api/videos/${encodeURIComponent(project.id)}/preview-status`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          ready?: boolean;
          building?: boolean;
          autoBuildDisabled?: boolean;
        };
        if (!data.ready) {
          if (data.autoBuildDisabled && !data.building) {
            cancelled = true;
            return;
          }
          sawNotReady = true;
          return;
        }
        if (sawNotReady) {
          proxyReadyForUpgradeRef.current = true;
          const vid = videoRef.current;
          const bufferingOrPaused = !vid || vid.paused || isBufferingRef.current;
          if (bufferingOrPaused) {
            pendingRestoreSeekRef.current = {
              time: vid ? vid.currentTime : liveTime,
              resume: Boolean(vid && !vid.paused),
            };
            proxyReadyForUpgradeRef.current = false;
            setPreviewFallbackUrl(mediaUrl(`${defaultPreviewPath}?proxy=1`));
          }
        }
        cancelled = true;
      } catch {
        // Ignore transient poll errors
      }
    };

    const initTimer = window.setTimeout(() => {
      void checkProxy();
    }, 900);
    const pollInterval = window.setInterval(() => {
      if (!cancelled) void checkProxy();
    }, 3500);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(pollInterval);
    };
  }, [project.id, shouldWatchPreviewProxy, previewFallbackUrl, blobFallbackUrl]);

  // Apply deferred proxy upgrade once paused or buffering
  useEffect(() => {
    if (!proxyReadyForUpgradeRef.current || previewFallbackUrl || blobFallbackUrl) return;
    if (!isPlaying || isBuffering) {
      const vid = videoRef.current;
      pendingRestoreSeekRef.current = {
        time: vid ? vid.currentTime : liveTime,
        resume: isPlaying,
      };
      proxyReadyForUpgradeRef.current = false;
      setPreviewFallbackUrl(mediaUrl(`${defaultPreviewPath}?proxy=1`));
    }
  }, [isPlaying, isBuffering, previewFallbackUrl, blobFallbackUrl, defaultPreviewPath, liveTime]);

  useEffect(() => {
    setVideoError(null);
    const checkRaf = window.requestAnimationFrame(() => {
      if (videoRef.current && videoRef.current.readyState >= 2) {
        setVideoReady(true);
        setLoadingDetail(null);
      }
    });
    return () => window.cancelAnimationFrame(checkRaf);
  }, [clip.cropMode, videoSrc, clip.id]);

  useEffect(() => {
    return () => {
      if (blobFallbackUrl) URL.revokeObjectURL(blobFallbackUrl);
    };
  }, [blobFallbackUrl]);

  const handleVideoElementError = async (e?: React.SyntheticEvent<HTMLVideoElement>) => {
    if (recoveringRef.current) return;
    const currentVid = e?.currentTarget || videoRef.current;
    // Ignore stale triggers if the video element already finished buffering and has no error
    if (!e && currentVid && currentVid.readyState >= 2 && !currentVid.error) {
      setVideoReady(true);
      setIsBuffering(false);
      isBufferingRef.current = false;
      setLoadingDetail(null);
      setVideoError(null);
      return;
    }

    const gen = loadGenerationRef.current;
    const mediaCode = currentVid?.error?.code;
    const codeLabel =
      mediaCode === 1
        ? 'aborted'
        : mediaCode === 2
        ? 'network'
        : mediaCode === 3
        ? 'decode'
        : mediaCode === 4
        ? 'unsupported format'
        : 'stream timeout';

    const sourcePath = preferredPreviewPath;
    const transcodePath = `/api/videos/${encodeURIComponent(project.id)}/preview?forceTranscode=1`;
    const transcodeSrc = mediaUrl(transcodePath);

    if (recoveryStageRef.current === 'direct') {
      recoveringRef.current = true;
      try {
        // First probe 1KB with credentials/auth headers to separate real server errors from codec/cookie stalls
        let probeTotalBytes: number | null = null;
        if (mediaCode !== 3 && mediaCode !== 4) {
          try {
            const probeRes = await apiFetch(sourcePath, {
              method: 'GET',
              headers: { Range: 'bytes=0-1023' },
            });
            if (gen !== loadGenerationRef.current) return;
            if (!probeRes.ok && probeRes.status !== 206) {
              let msg = `HTTP ${probeRes.status}`;
              try {
                const payload = (await probeRes.json()) as { error?: string };
                if (payload?.error) msg = payload.error;
              } catch {
                // ignore
              }
              recoveryStageRef.current = 'exhausted';
              setLoadingDetail(null);
              setVideoError(`Video preview failed to load (${msg}).`);
              return;
            }
            const cr = probeRes.headers.get('content-range') || '';
            const m = cr.match(/\/(\d+)$/);
            if (m) probeTotalBytes = parseInt(m[1], 10);
          } catch {
            // Fall through to recovery stages below
          }
        }

        if (gen !== loadGenerationRef.current) return;
        if (videoRef.current && videoRef.current.readyState >= 2 && !videoRef.current.error) {
          setVideoReady(true);
          setLoadingDetail(null);
          setVideoError(null);
          return;
        }

        const effectiveTotalBytes = probeTotalBytes ?? project.sizeBytes ?? null;
        const canTranscodeFullFile =
          (effectiveTotalBytes === null || effectiveTotalBytes <= 250 * 1024 * 1024) &&
          (project.duration ?? 0) <= 240;

        if (!e && mediaCode !== 3 && mediaCode !== 4 && (!canTranscodeFullFile || (currentVid?.readyState ?? 0) >= 1)) {
          if (currentVid && directNudgeCountRef.current < 2) {
            directNudgeCountRef.current += 1;
            setLoadingDetail(
              currentVid.readyState >= 1 ? 'Seeking to clip frame...' : 'Buffering video stream...'
            );
            if (currentVid.readyState === 0) {
              currentVid.load();
            } else {
              const target = Math.max(
                0.02,
                Math.min(
                  project.duration || currentVid.duration || 0.02,
                  currentVid.currentTime || clip.startTime || 0.02
                )
              );
              currentVid.currentTime = target;
            }
            return;
          }
        }

        const shouldTryBlob =
          mediaCode !== 3 &&
          mediaCode !== 4 &&
          effectiveTotalBytes !== null &&
          effectiveTotalBytes <= 45 * 1024 * 1024;

        if (shouldTryBlob) {
          recoveryStageRef.current = 'blob';
          setLoadingDetail('Buffering video preview...');
          try {
            const videoBlob = await fetchBinaryInChunks(sourcePath, 'video/mp4', (pct) => {
              if (gen === loadGenerationRef.current) {
                setLoadingDetail(`Buffering video preview (${pct}%)...`);
              }
            });
            if (gen !== loadGenerationRef.current) return;
            if (videoRef.current && videoRef.current.readyState >= 2 && !videoRef.current.error) {
              setVideoReady(true);
              setLoadingDetail(null);
              setVideoError(null);
              return;
            }
            const nextUrl = URL.createObjectURL(videoBlob);
            setLoadingDetail(null);
            setBlobFallbackUrl(nextUrl);
            setVideoError(null);
            return;
          } catch {
            // Fall through to H.264 server preview transcode
          }
        }

        if (gen !== loadGenerationRef.current) return;
        if (!canTranscodeFullFile) {
          recoveryStageRef.current = 'exhausted';
          setLoadingDetail(null);
          setVideoError(`Video preview failed to load (${codeLabel}). Click Reload Preview to retry.`);
          return;
        }
        recoveryStageRef.current = 'transcode';
        setLoadingDetail('Preparing browser-compatible preview...');
        setPreviewFallbackUrl(transcodeSrc);
        setVideoError(null);
        return;
      } finally {
        recoveringRef.current = false;
      }
    }

    if (recoveryStageRef.current === 'blob') {
      recoveringRef.current = true;
      try {
        if (gen !== loadGenerationRef.current) return;
        const canTranscodeFullFile =
          (project.sizeBytes ?? 0) <= 250 * 1024 * 1024 && (project.duration ?? 0) <= 240;
        if (!canTranscodeFullFile) {
          recoveryStageRef.current = 'exhausted';
          setLoadingDetail(null);
          setVideoError(`Video preview failed to load (${codeLabel}). Click Reload Preview to retry.`);
          return;
        }
        recoveryStageRef.current = 'transcode';
        setBlobFallbackUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setLoadingDetail('Preparing browser-compatible preview...');
        setPreviewFallbackUrl(transcodeSrc);
        setVideoError(null);
        return;
      } finally {
        recoveringRef.current = false;
      }
    }

    if (recoveryStageRef.current === 'transcode') {
      const canBlobTranscode =
        (project.sizeBytes ?? 0) <= 90 * 1024 * 1024 && (project.duration ?? 0) <= 180;
      if (!canBlobTranscode) {
        recoveryStageRef.current = 'exhausted';
        setLoadingDetail(null);
        setVideoError(`Video preview failed to load (${codeLabel}). Click Reload Preview to retry.`);
        return;
      }
      recoveringRef.current = true;
      recoveryStageRef.current = 'transcode_blob';
      setLoadingDetail('Downloading compatible preview...');
      try {
        const videoBlob = await fetchBinaryInChunks(transcodePath, 'video/mp4', (pct) => {
          if (gen === loadGenerationRef.current) {
            setLoadingDetail(`Buffering preview (${pct}%)...`);
          }
        });
        if (gen !== loadGenerationRef.current) return;
        const nextUrl = URL.createObjectURL(videoBlob);
        setLoadingDetail(null);
        setBlobFallbackUrl(nextUrl);
        setVideoError(null);
        return;
      } catch (err) {
        if (gen !== loadGenerationRef.current) return;
        recoveryStageRef.current = 'exhausted';
        setLoadingDetail(null);
        const errMsg = err instanceof Error ? err.message : codeLabel;
        setVideoError(`Video preview failed to load (${errMsg}).`);
        return;
      } finally {
        recoveringRef.current = false;
      }
    }

    recoveryStageRef.current = 'exhausted';
    setLoadingDetail(null);
    setVideoError(`Video preview failed to load (${codeLabel}).`);
  };

  // Progress-aware watchdog: polls readyState/buffered progress and only escalates when truly stalled
  useEffect(() => {
    if (videoReady || videoError) return;
    let lastProgressAt = Date.now();
    let lastReadyState = videoRef.current?.readyState ?? 0;
    let lastBufferedEnd = -1;

    const getBufferedEnd = (vid: HTMLVideoElement): number => {
      try {
        if (vid.buffered.length > 0) {
          return vid.buffered.end(vid.buffered.length - 1);
        }
      } catch {
        // ignore
      }
      return 0;
    };

    const interval = window.setInterval(() => {
      const vid = videoRef.current;
      if (!vid) return;
      if (vid.readyState >= 2 && !vid.error) {
        directNudgeCountRef.current = 0;
        setVideoReady(true);
        setLoadingDetail(null);
        setVideoError(null);
        return;
      }
      if (recoveringRef.current) {
        lastProgressAt = Date.now();
        return;
      }

      const bufEnd = getBufferedEnd(vid);
      if (vid.readyState > lastReadyState || bufEnd > lastBufferedEnd + 0.05) {
        lastReadyState = vid.readyState;
        lastBufferedEnd = bufEnd;
        lastProgressAt = Date.now();
        return;
      }

      const stallMs = Date.now() - lastProgressAt;
      const stage = recoveryStageRef.current;
      if (stage === 'exhausted') return;

      const isLoading = vid.networkState === HTMLMediaElement.NETWORK_LOADING;
      const isHeavyFile = (project.sizeBytes ?? 0) > 100 * 1024 * 1024;
      const limitMs =
        stage === 'transcode'
          ? 35000
          : !isLoading
          ? isHeavyFile
            ? 14000
            : 9000
          : vid.readyState >= 1
          ? isHeavyFile
            ? 24000
            : 16000
          : isHeavyFile
          ? 18000
          : 10000;

      if (stallMs >= limitMs) {
        lastProgressAt = Date.now();
        void handleVideoElementError();
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [videoReady, videoError, videoSrc]);

  const secondaryProject = useMemo(() => {
    if (clip.cropMode !== 'split' || clip.splitSource !== 'project' || !clip.splitSecondaryProjectId) {
      return null;
    }
    return allProjects.find((p) => p.id === clip.splitSecondaryProjectId) || null;
  }, [clip.cropMode, clip.splitSource, clip.splitSecondaryProjectId, allProjects]);
  const secondaryPreviewPath = secondaryProject
    ? !secondaryProject.sourceUrl ||
      secondaryProject.sourceUrl === `/api/videos/${encodeURIComponent(secondaryProject.id)}/source`
      ? `/api/videos/${encodeURIComponent(secondaryProject.id)}/preview`
      : secondaryProject.sourceUrl
    : null;
  const bottomVideoSrc = useMemo(
    () => (secondaryPreviewPath ? mediaUrl(secondaryPreviewPath) : ''),
    [secondaryPreviewPath]
  );

  const computeBottomTargetTime = (primaryT: number) => {
    if (!secondaryProject) return primaryT;
    const rel = Math.max(0, primaryT - clip.startTime);
    const secDur = Math.max(0.5, secondaryProject.duration || 10);
    return rel % secDur;
  };

  // Sync local liveTime if parent currentTime jumps while paused
  useEffect(() => {
    if (!isPlaying && Math.abs(liveTime - currentTime) > 0.02) {
      setLiveTime(currentTime);
    }
  }, [currentTime, isPlaying]);

  // Sync playhead when switching clips
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.readyState >= 2) {
      setVideoReady(true);
      setLoadingDetail(null);
    }
    const targetStart = clip.startTime <= 0.01 && project.duration > 0.2 ? 0.02 : clip.startTime;
    if (vid.currentTime < clip.startTime || vid.currentTime > clip.endTime || (clip.startTime === 0 && vid.currentTime === 0)) {
      vid.currentTime = targetStart;
      if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(targetStart);
      prevPlayheadTimeRef.current = targetStart;
      setLiveTime(clip.startTime);
      onTimeUpdate(clip.startTime);
    } else {
      prevPlayheadTimeRef.current = vid.currentTime;
      setLiveTime(vid.currentTime);
      if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(vid.currentTime);
    }
    triggeredSfxRef.current.clear();
    mirrorDrawFnRef.current();
  }, [clip.id]);

  // Handle external seek requests (e.g., clicking a caption line or transcript row)
  useEffect(() => {
    if (!seekRequest) return;
    const vid = videoRef.current;
    if (!vid) return;
    const target = Math.max(0, Math.min(project.duration, seekRequest.time));
    vid.currentTime = target;
    if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(target);
    prevPlayheadTimeRef.current = target;
    triggeredSfxRef.current.clear();
    setLiveTime(target);
    onTimeUpdate(target);
    mirrorDrawFnRef.current();
  }, [seekRequest?.seq]);

  const musicEnabled = Boolean(
    clip.backgroundMusicEnabled &&
      clip.backgroundMusicTrack &&
      clip.backgroundMusicTrack !== 'none'
  );
  const musicTrackUrl =
    musicEnabled && clip.backgroundMusicTrack === 'joyful-chess'
      ? BACKGROUND_MUSIC_TRACKS['joyful-chess'].url
      : null;
  const musicStartBound = clip.backgroundMusicStartBoundSec ?? 46;
  const musicEndBound = clip.backgroundMusicEndSec ?? 113;
  const musicMasterVol = Math.max(0.05, Math.min(1, Number(clip.backgroundMusicVolume ?? 0.42)));
  const phonkDropBoost = clip.skullConfig?.dropBoost !== false;
  const customSkullFreezeSec = clip.skullConfig?.freezeDurationSec;

  const skullTiming = useMemo(
    () =>
      clip.endingEffect === 'skull'
        ? getSkullEndingTiming(clipDuration, customSkullFreezeSec)
        : null,
    [clip.endingEffect, clipDuration, customSkullFreezeSec]
  );
  const musicHitClipSec =
    clip.endingEffect === 'skull' && skullTiming?.active
      ? skullTiming.revealStartSec
      : undefined;

  const profanityRanges = useMemo(
    () =>
      clip.censorProfanity
        ? findProfanityAudioRanges(clip.captions, clip.startTime, clip.endTime)
        : [],
    [clip.censorProfanity, clip.captions, clip.startTime, clip.endTime]
  );

  const getOrCreateAudioContext = (): AudioContext | null => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!sharedAudioCtxRef.current || sharedAudioCtxRef.current.state === 'closed') {
        sharedAudioCtxRef.current = new AudioCtx();
      }
      return sharedAudioCtxRef.current;
    } catch {
      return null;
    }
  };

  const unlockAudioContext = (): AudioContext | null => {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }
    return ctx;
  };

  const stopActiveSfxNodes = () => {
    const nodes = activeSfxNodesRef.current;
    activeSfxNodesRef.current = [];
    for (const src of nodes) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
  };

  // Preload & decode all assigned SFX buffers into Web Audio so cues fire with zero fetch latency
  useEffect(() => {
    if (!clip.sfxEnabled || !Array.isArray(clip.sfxCues) || clip.sfxCues.length === 0) return;
    let cancelled = false;
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    const uniqueUrls = Array.from(
      new Set(
        clip.sfxCues
          .map((c) => SFX_BY_ID[c.sfxId]?.url)
          .filter((u): u is string => Boolean(u))
      )
    );

    for (const url of uniqueUrls) {
      if (sfxBufferCacheRef.current.has(url) || sfxFetchingRef.current.has(url)) continue;
      sfxFetchingRef.current.add(url);
      void (async () => {
        try {
          const res = await apiFetch(url);
          if (!res.ok || cancelled) return;
          const raw = await res.arrayBuffer();
          if (cancelled) return;
          const decoded = await ctx.decodeAudioData(raw.slice(0));
          if (!cancelled) {
            sfxBufferCacheRef.current.set(url, decoded);
          }
        } catch {
          // Fallback on play
        } finally {
          sfxFetchingRef.current.delete(url);
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [clip.id, clip.sfxEnabled, clip.sfxCues]);

  const playDecodedSfxBuffer = (ctx: AudioContext, buf: AudioBuffer, targetVol: number): boolean => {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = targetVol;
      src.connect(gain);
      gain.connect(ctx.destination);
      activeSfxNodesRef.current.push(src);
      src.onended = () => {
        activeSfxNodesRef.current = activeSfxNodesRef.current.filter((n) => n !== src);
      };
      src.start(0);
      return true;
    } catch {
      return false;
    }
  };

  const playSfxCue = (sfxId: SfxId, cueVolume = 0.9) => {
    if (isMuted) return;
    const asset = SFX_BY_ID[sfxId];
    if (!asset) return;
    const masterSfxVol = Math.max(0, Math.min(1.5, Number(clip.sfxVolume ?? 1)));
    const targetVol = Math.max(0, Math.min(1.8, cueVolume * masterSfxVol));
    if (targetVol <= 0.005) return;

    const ctx = getOrCreateAudioContext();
    const cachedBuf = sfxBufferCacheRef.current.get(asset.url);
    if (ctx && cachedBuf && playDecodedSfxBuffer(ctx, cachedBuf, targetVol)) {
      return;
    }

    void (async () => {
      try {
        const res = await apiFetch(asset.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.arrayBuffer();
        if (ctx) {
          const decoded = await ctx.decodeAudioData(raw.slice(0));
          sfxBufferCacheRef.current.set(asset.url, decoded);
          if (playDecodedSfxBuffer(ctx, decoded, targetVol)) return;
        }
        const blobUrl = URL.createObjectURL(new Blob([raw], { type: 'audio/mpeg' }));
        const audio = new Audio(blobUrl);
        audio.volume = Math.max(0, Math.min(1, targetVol));
        audio.onended = () => URL.revokeObjectURL(blobUrl);
        await audio.play();
      } catch {
        const audio = new Audio(mediaUrl(asset.url));
        audio.volume = Math.max(0, Math.min(1, targetVol));
        audio.play().catch(() => undefined);
      }
    })();
  };

  const playCensorBleep = (durationSec: number) => {
    if (isMuted) return;
    try {
      const ctx = unlockAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1000;
      const dur = Math.max(0.14, Math.min(0.6, durationSec));
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
      gain.gain.setValueAtTime(0.22, Math.max(now + 0.02, now + dur - 0.02));
      gain.gain.linearRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch {
      // Ignore Web Audio restriction
    }
  };

  const ensureMusicGainPipeline = (ma: HTMLAudioElement): GainNode | null => {
    try {
      if (musicSourceElRef.current === ma && musicGainNodeRef.current) {
        if (sharedAudioCtxRef.current?.state === 'suspended') {
          sharedAudioCtxRef.current.resume().catch(() => undefined);
        }
        return musicGainNodeRef.current;
      }
      const ctx = unlockAudioContext();
      // Never hijack HTMLAudioElement via createMediaElementSource while suspended (it mutes output)
      if (!ctx || ctx.state !== 'running') return null;
      const src = ctx.createMediaElementSource(ma);
      const gain = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 4;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;
      src.connect(gain);
      gain.connect(limiter);
      limiter.connect(ctx.destination);
      musicSourceElRef.current = ma;
      musicGainNodeRef.current = gain;
      return gain;
    } catch {
      return null;
    }
  };

  const syncBackgroundMusicToVideoTime = (
    videoTime: number,
    shouldPlay: boolean,
    forceTightSync = false
  ) => {
    const ma = musicAudioRef.current;
    if (!ma || !musicTrackUrl) {
      if (ma && !ma.paused) ma.pause();
      return;
    }
    const vid = videoRef.current;
    const videoWaiting = Boolean(
      shouldPlay && isBufferingRef.current && vid && !vid.paused && vid.readyState < 2
    );
    if (videoWaiting) {
      if (!ma.paused) ma.pause();
      return;
    }

    const rel = Math.max(0, videoTime - clip.startTime);
    const targetSec = getBackgroundMusicTimeAtClipRel(
      rel,
      clipDuration,
      musicStartBound,
      musicEndBound,
      musicHitClipSec
    );
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const driftThreshold = forceTightSync ? 0.12 : 0.38;
    const seekCooldownOk = forceTightSync || nowMs - lastMusicSeekAtRef.current >= 650;
    if (
      ma.readyState >= 1 &&
      !ma.seeking &&
      seekCooldownOk &&
      Math.abs(ma.currentTime - targetSec) > driftThreshold
    ) {
      try {
        ma.currentTime = targetSec;
        lastMusicSeekAtRef.current = nowMs;
      } catch {
        // Ignore seek before metadata loaded
      }
    }
    const remain = Math.max(0, clipDuration - rel);
    const tailFade = remain < 0.25 ? Math.max(0, remain / 0.25) : 1;
    const dropMult = getPhonkDropVolumeMultiplier(
      rel,
      clipDuration,
      clip.endingEffect,
      phonkDropBoost,
      customSkullFreezeSec
    );
    const targetGain = Math.max(0, musicMasterVol * dropMult * tailFade);
    ma.muted = isMuted;

    const gainNode = shouldPlay ? ensureMusicGainPipeline(ma) : musicGainNodeRef.current;
    if (gainNode && sharedAudioCtxRef.current?.state === 'running') {
      ma.volume = 1;
      gainNode.gain.value = isMuted ? 0 : Math.min(2.4, targetGain);
    } else {
      if (gainNode) {
        gainNode.gain.value = isMuted ? 0 : Math.min(2.4, targetGain);
      }
      ma.volume = Math.max(0, Math.min(1, targetGain));
    }

    ma.playbackRate = playbackRate;
    if (shouldPlay) {
      if (ma.paused) ma.play().catch(() => undefined);
    } else if (!ma.paused) {
      ma.pause();
    }
  };

  useEffect(() => {
    const ma = musicAudioRef.current;
    if (!ma) return;
    if (!musicTrackUrl) {
      ma.pause();
      return;
    }
    ma.muted = isMuted;
    ma.playbackRate = playbackRate;
    if (isPlaying) {
      syncBackgroundMusicToVideoTime(videoRef.current?.currentTime ?? liveTime, true, true);
    } else {
      ma.pause();
    }
  }, [musicTrackUrl, isMuted, musicMasterVol, playbackRate, isPlaying, clip.id, musicHitClipSec]);

  // Smooth RAF loop locked directly to HTMLVideoElement audio clock (60fps)
  useEffect(() => {
    let rafId = 0;
    let stopped = false;

    const tick = (now: number) => {
      if (stopped) return;
      const vid = videoRef.current;
      if (!vid) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const nowTime = vid.currentTime;
      const clockAdvanced = Math.abs(nowTime - lastAdvanceCheckRef.current.time) > 0.004;
      if (clockAdvanced) {
        lastAdvanceCheckRef.current = { time: nowTime, at: now };
        waitingSinceRef.current = null;
      }

      let nextWaiting = isBufferingRef.current;
      if (vid.paused || vid.readyState >= 3 || clockAdvanced) {
        waitingSinceRef.current = null;
        nextWaiting = false;
      } else {
        if (waitingSinceRef.current === null) {
          waitingSinceRef.current = now;
        }
        if (vid.readyState < 2 || now - waitingSinceRef.current > 280) {
          nextWaiting = true;
        }
      }
      if (nextWaiting !== isBufferingRef.current) {
        isBufferingRef.current = nextWaiting;
        setIsBuffering(nextWaiting);
      }

      if (!vid.paused) {
        const t = vid.currentTime;
        if (t >= clip.endTime) {
          if (loopClip) {
            vid.currentTime = clip.startTime;
            if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(clip.startTime);
            prevPlayheadTimeRef.current = clip.startTime - 0.04;
            triggeredSfxRef.current.clear();
            triggeredBleepRef.current.clear();
            stopActiveSfxNodes();
            syncBackgroundMusicToVideoTime(clip.startTime, true, true);
            setLiveTime(clip.startTime);
            onTimeUpdate(clip.startTime);
            lastParentSyncRef.current = now;
            mirrorDrawFnRef.current();
          } else {
            vid.pause();
            if (bottomVideoRef.current) bottomVideoRef.current.pause();
            if (musicAudioRef.current) musicAudioRef.current.pause();
            stopActiveSfxNodes();
            triggeredSfxRef.current.clear();
            triggeredBleepRef.current.clear();
            isBufferingRef.current = false;
            setIsBuffering(false);
            setIsPlaying(false);
            setLiveTime(clip.endTime);
            onTimeUpdate(clip.endTime);
            lastParentSyncRef.current = now;
            mirrorDrawFnRef.current();
            return;
          }
        } else {
          syncBackgroundMusicToVideoTime(t, true);
          // Sync primary video volume with clipVolume + fade in/out envelope
          const baseClipVol = Math.max(0, Math.min(1, Number(clip.clipVolume ?? 1)));
          const fadeInSec = Math.max(0, Number(clip.audioFadeInSec ?? 0));
          const fadeOutSec = Math.max(0, Number(clip.audioFadeOutSec ?? 0));
          const relStart = Math.max(0, t - clip.startTime);
          const relEnd = Math.max(0, clip.endTime - t);
          const fadeInMult = fadeInSec > 0.04 && relStart < fadeInSec ? relStart / fadeInSec : 1;
          const fadeOutMult = fadeOutSec > 0.04 && relEnd < fadeOutSec ? relEnd / fadeOutSec : 1;
          vid.volume = Math.max(0, Math.min(1, baseClipVol * fadeInMult * fadeOutMult));

          if (profanityRanges.length > 0) {
            const relT = Math.max(0, t - clip.startTime);
            const activeRange = profanityRanges.find((r) => relT >= r.start && relT <= r.end);
            vid.muted = isMuted || Boolean(activeRange);
            if (activeRange) {
              const bKey = `${activeRange.start.toFixed(2)}_${activeRange.end.toFixed(2)}`;
              if (!triggeredBleepRef.current.has(bKey)) {
                triggeredBleepRef.current.add(bKey);
                playCensorBleep(activeRange.end - activeRange.start);
              }
            }
          } else if (vid.muted !== isMuted) {
            vid.muted = isMuted;
          }
          if (!isMuted && clip.sfxEnabled && Array.isArray(clip.sfxCues) && clip.sfxCues.length > 0) {
            const prevT = prevPlayheadTimeRef.current;
            for (const cue of clip.sfxCues) {
              if (triggeredSfxRef.current.has(cue.id)) continue;
              if (prevT <= cue.time + 0.05 && t >= cue.time - 0.03 && t - cue.time <= 0.75) {
                triggeredSfxRef.current.add(cue.id);
                playSfxCue(cue.sfxId, cue.volume ?? 0.9);
              }
            }
          }
          prevPlayheadTimeRef.current = t;
          setLiveTime(t);
          if (now - lastParentSyncRef.current >= 90) {
            onTimeUpdate(t);
            lastParentSyncRef.current = now;
          }
          mirrorDrawFnRef.current();
        }
        if (bottomVideoRef.current) {
          const targetBottom = computeBottomTargetTime(vid.currentTime);
          if (Math.abs(bottomVideoRef.current.currentTime - targetBottom) > 0.14) {
            bottomVideoRef.current.currentTime = targetBottom;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
    };
  }, [
    isPlaying,
    isMuted,
    clip.startTime,
    clip.endTime,
    clip.clipVolume,
    clip.audioFadeInSec,
    clip.audioFadeOutSec,
    clip.sfxEnabled,
    clip.sfxVolume,
    clip.sfxCues,
    clip.censorProfanity,
    clip.endingEffect,
    phonkDropBoost,
    customSkullFreezeSec,
    musicHitClipSec,
    profanityRanges,
    musicTrackUrl,
    musicMasterVol,
    musicStartBound,
    musicEndBound,
    playbackRate,
    loopClip,
    secondaryProject?.id,
  ]);

  const togglePlay = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    unlockAudioContext();
    if (vid.paused) {
      if (vid.currentTime < clip.startTime || vid.currentTime >= clip.endTime - 0.05) {
        vid.currentTime = clip.startTime;
        setLiveTime(clip.startTime);
      }
      prevPlayheadTimeRef.current = vid.currentTime - 0.04;
      triggeredSfxRef.current.clear();
      triggeredBleepRef.current.clear();
      const playPromise = vid.play();
      if (bottomVideoRef.current) {
        bottomVideoRef.current.currentTime = computeBottomTargetTime(vid.currentTime);
        bottomVideoRef.current.play().catch(() => undefined);
      }
      syncBackgroundMusicToVideoTime(vid.currentTime, true, true);
      setIsPlaying(true);
      try {
        await playPromise;
        if (vid.readyState >= 2) {
          setVideoReady(true);
          setLoadingDetail(null);
        }
        if (vid.readyState >= 3) {
          isBufferingRef.current = false;
          setIsBuffering(false);
        }
        setIsPlaying(!vid.paused);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'NotAllowedError' && !vid.muted) {
          vid.muted = true;
          setIsMuted(true);
          await vid.play().catch(() => undefined);
        }
        if (vid.paused) {
          if (bottomVideoRef.current) bottomVideoRef.current.pause();
          if (musicAudioRef.current) musicAudioRef.current.pause();
          stopActiveSfxNodes();
          isBufferingRef.current = false;
          setIsBuffering(false);
        }
        setIsPlaying(!vid.paused);
      }
    } else {
      vid.pause();
      if (bottomVideoRef.current) bottomVideoRef.current.pause();
      if (musicAudioRef.current) musicAudioRef.current.pause();
      stopActiveSfxNodes();
      triggeredSfxRef.current.clear();
      triggeredBleepRef.current.clear();
      isBufferingRef.current = false;
      setIsBuffering(false);
      setIsPlaying(false);
      setLiveTime(vid.currentTime);
      onTimeUpdate(vid.currentTime);
      mirrorDrawFnRef.current();
    }
  };

  // Sync playback rate & clip volume on main, split bottom video, and music
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
      videoRef.current.volume = Math.max(0, Math.min(1, Number(clip.clipVolume ?? 1)));
    }
    if (bottomVideoRef.current) bottomVideoRef.current.playbackRate = playbackRate;
    if (musicAudioRef.current) musicAudioRef.current.playbackRate = playbackRate;
  }, [playbackRate, clip.id, clip.cropMode, clip.clipVolume, secondaryProject?.id]);

  // Pause active playback while Regenerate All AI runs
  useEffect(() => {
    if (!isRegeneratingAi) return;
    if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
    if (bottomVideoRef.current && !bottomVideoRef.current.paused) bottomVideoRef.current.pause();
    if (musicAudioRef.current && !musicAudioRef.current.paused) musicAudioRef.current.pause();
    stopActiveSfxNodes();
    triggeredSfxRef.current.clear();
    isBufferingRef.current = false;
    setIsBuffering(false);
    setIsPlaying(false);
  }, [isRegeneratingAi]);

  // Editor keyboard shortcuts (modifier-safe, fresh refs, no button double-fire)
  const shortcutCtxRef = useRef({
    liveTime,
    clipStart: clip.startTime,
    clipEnd: clip.endTime,
    togglePlay: () => {},
    seekTo: (_t: number) => {},
    onUpdateClip,
    showShortcuts,
    stageFullscreen,
  });
  shortcutCtxRef.current = {
    liveTime,
    clipStart: clip.startTime,
    clipEnd: clip.endTime,
    togglePlay: () => togglePlay(),
    seekTo: (t: number) => seekTo(t),
    onUpdateClip,
    showShortcuts,
    stageFullscreen,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const ctx = shortcutCtxRef.current;
      const lowerKey = e.key.toLowerCase();

      if (e.key === 'Escape') {
        if (ctx.showShortcuts) {
          e.preventDefault();
          setShowShortcuts(false);
        } else if (ctx.stageFullscreen) {
          e.preventDefault();
          setStageFullscreen(false);
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
        return;
      }

      if (e.code === 'Space') {
        const interactiveFocused =
          target &&
          (target.tagName === 'BUTTON' ||
            target.tagName === 'A' ||
            target.getAttribute('role') === 'button');
        if (interactiveFocused) return;
        e.preventDefault();
        ctx.togglePlay();
      } else if (lowerKey === 'k') {
        e.preventDefault();
        ctx.togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const delta = e.shiftKey ? 5 : 1;
        ctx.seekTo(Math.max(ctx.clipStart, ctx.liveTime - delta));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const delta = e.shiftKey ? 5 : 1;
        ctx.seekTo(Math.min(ctx.clipEnd, ctx.liveTime + delta));
      } else if (lowerKey === 'j') {
        e.preventDefault();
        ctx.seekTo(Math.max(ctx.clipStart, ctx.liveTime - 5));
      } else if (lowerKey === 'l') {
        e.preventDefault();
        ctx.seekTo(Math.min(ctx.clipEnd, ctx.liveTime + 5));
      } else if (e.key === ',') {
        e.preventDefault();
        ctx.seekTo(Math.max(ctx.clipStart, Number((ctx.liveTime - 0.1).toFixed(2))));
      } else if (e.key === '.') {
        e.preventDefault();
        ctx.seekTo(Math.min(ctx.clipEnd, Number((ctx.liveTime + 0.1).toFixed(2))));
      } else if (e.key === 'Home') {
        e.preventDefault();
        ctx.seekTo(ctx.clipStart);
      } else if (e.key === 'End') {
        e.preventDefault();
        ctx.seekTo(ctx.clipEnd);
      } else if (lowerKey === 'm') {
        e.preventDefault();
        unlockAudioContext();
        setIsMuted((prev) => !prev);
      } else if (lowerKey === 'f') {
        e.preventDefault();
        setStageFullscreen((prev) => !prev);
      } else if (lowerKey === 'g') {
        e.preventDefault();
        setShowSafeZone((prev) => !prev);
      } else if (lowerKey === 'r') {
        e.preventDefault();
        setShowRuleGrid((prev) => !prev);
      } else if (lowerKey === 'i' && ctx.liveTime < ctx.clipEnd - 1.5) {
        e.preventDefault();
        ctx.onUpdateClip({ startTime: Number(ctx.liveTime.toFixed(2)) });
      } else if (lowerKey === 'o' && ctx.liveTime > ctx.clipStart + 1.5) {
        e.preventDefault();
        ctx.onUpdateClip({ endTime: Number(ctx.liveTime.toFixed(2)) });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const seekTo = (t: number) => {
    unlockAudioContext();
    const vid = videoRef.current;
    const clamped = Math.max(0, Math.min(project.duration, t));
    if (vid) {
      vid.currentTime = clamped;
    }
    if (bottomVideoRef.current) {
      bottomVideoRef.current.currentTime = computeBottomTargetTime(clamped);
    }
    prevPlayheadTimeRef.current = clamped - 0.04;
    stopActiveSfxNodes();
    triggeredSfxRef.current.clear();
    syncBackgroundMusicToVideoTime(clamped, isPlaying, true);
    setLiveTime(clamped);
    onTimeUpdate(clamped);
    mirrorDrawFnRef.current();
  };

  const autoEditFrame = useMemo(() => evaluateAutoEditFrame(clip, liveTime), [clip, liveTime]);

  const captionOffset = clip.captionOffset || 0;
  const captionTime = liveTime - captionOffset;

  const effectiveCaptions = useMemo(() => {
    const isDualLineAnim =
      clip.captionAnimation === 'neon-outline' ||
      clip.captionAnimation === 'cinematic-neon' ||
      clip.captionAnimation === 'cinematic-glow';
    return applyMaxWordsToCaptionBeats(clip.captions, {
      captionMode: clip.captionMode,
      captionMaxWords: clip.captionMaxWords,
      splitSingleWordBeats: isDualLineAnim,
    });
  }, [clip.captions, clip.captionMode, clip.captionMaxWords, clip.captionAnimation]);

  const cinematicGlowBeatIndexMap = useMemo(() => {
    if (clip.captionAnimation !== 'cinematic-glow') return new Map<string, number>();
    return buildCinematicGlowInRangeIndexMap({
      captions: effectiveCaptions,
      clipStart: clip.startTime,
      clipEnd: clip.endTime,
      captionOffset,
    });
  }, [clip.captionAnimation, effectiveCaptions, clip.startTime, clip.endTime, captionOffset]);

  const activeCaption: CaptionBeat | undefined = useMemo(() => {
    if (
      clip.captionStyle === 'none' &&
      clip.captionAnimation !== 'neon-outline' &&
      clip.captionAnimation !== 'cinematic-neon' &&
      clip.captionAnimation !== 'cinematic-glow'
    ) {
      return undefined;
    }
    return effectiveCaptions.find((b, idx) => {
      const next = effectiveCaptions[idx + 1];
      const touchesNext = Boolean(next && Math.abs(next.start - b.end) < 0.02);
      return captionTime >= b.start && (touchesNext ? captionTime < b.end : captionTime <= b.end);
    });
  }, [effectiveCaptions, clip.captionStyle, clip.captionAnimation, captionTime]);

  // Pointer dragging on timeline
  useEffect(() => {
    if (!draggingHandle) return;
    const handleMove = (e: PointerEvent) => {
      const el = timelineRef.current;
      if (!el) return;
      if ((draggingHandle === 'start' || draggingHandle === 'end') && effectiveTrackLocks.video) {
        return;
      }
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const rawSec = ratio * project.duration;
      const t = snapEnabled
        ? snapTimeToStep(rawSec, 0.25, 0, project.duration)
        : Number(rawSec.toFixed(2));
      if (draggingHandle === 'start') {
        const nextStart = Math.min(t, clip.endTime - 2);
        onUpdateClip({ startTime: Math.max(0, nextStart) });
        seekTo(Math.max(0, nextStart));
      } else if (draggingHandle === 'end') {
        const nextEnd = Math.max(t, clip.startTime + 2);
        onUpdateClip({ endTime: Math.min(project.duration, nextEnd) });
      } else {
        seekTo(t);
      }
    };
    const handleUp = () => setDraggingHandle(null);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingHandle, snapEnabled, clip.startTime, clip.endTime, project.duration]);

  // Aspect ratio frame classes (height-adaptive so 9:16 fits cleanly above full-width timeline on laptops & desktops)
  const stageBoxClass =
    clip.aspectRatio === '9:16'
      ? stageFullscreen
        ? 'h-[72vh] w-auto max-w-full aspect-[9/16]'
        : 'h-[280px] sm:h-[310px] lg:h-full lg:max-h-[395px] w-auto max-w-full aspect-[9/16]'
      : clip.aspectRatio === '1:1'
      ? stageFullscreen
        ? 'h-[68vh] w-auto max-w-full aspect-square'
        : 'h-[245px] sm:h-[285px] lg:h-full lg:max-h-[360px] w-auto max-w-full aspect-square'
      : stageFullscreen
      ? 'w-full max-w-[920px] max-h-full aspect-video'
      : 'w-full max-w-[600px] max-h-full aspect-video';

  const effectiveCropMode = autoEditFrame.activeCropMode;
  const splitRatio = Math.max(0.25, Math.min(0.75, autoEditFrame.activeSplitRatio));
  const stageAR = clip.aspectRatio === '9:16' ? 9 / 16 : clip.aspectRatio === '1:1' ? 1 : 16 / 9;
  const splitDirection = clip.splitDirection || 'top-bottom';
  const splitStageW = 1080;
  const splitStageH = Math.max(360, Math.round(splitStageW / Math.max(0.25, stageAR)));
  const splitGeom = useMemo(
    () =>
      computeSplitLayoutGeometry({
        stageW: splitStageW,
        stageH: splitStageH,
        splitDirection,
        splitRatio,
        splitSpacing: clip.splitSpacing ?? 0,
        splitDivider: clip.splitDivider,
        facecamSize: clip.facecamSize ?? 1,
        facecamCircleX: clip.facecamCircleX,
        facecamCircleY: clip.facecamCircleY,
        facecamCircleSize: clip.facecamCircleSize,
        mainScreenSize: clip.mainScreenSize ?? 1,
        mainScreenFit: clip.mainScreenFit || 'cover',
        mainScreenY: clip.mainScreenY ?? 50,
        sourceAR:
          project.width && project.height
            ? project.width / Math.max(1, project.height)
            : 16 / 9,
      }),
    [
      splitStageW,
      splitStageH,
      splitDirection,
      splitRatio,
      clip.splitSpacing,
      clip.splitDivider,
      clip.facecamSize,
      clip.facecamCircleX,
      clip.facecamCircleY,
      clip.facecamCircleSize,
      clip.mainScreenSize,
      clip.mainScreenFit,
      clip.mainScreenY,
      project.width,
      project.height,
    ]
  );
  const mainScreenShrunkOrContained =
    (clip.mainScreenSize ?? 1) < 0.999 || clip.mainScreenFit === 'contain';
  const splitUsesBlurredMatte =
    mainScreenShrunkOrContained ||
    (!splitGeom.isCircle && (splitGeom.gap > 0 || (clip.facecamSize ?? 1) < 0.999));
  const liveFacecamCrop = useMemo(
    () =>
      interpolateFacecamKeyframe(
        clip.facecamKeyframes,
        liveTime,
        autoEditFrame.topCrop
      ),
    [clip.facecamKeyframes, liveTime, autoEditFrame.topCrop]
  );
  const facecamPaneAR = Math.max(
    0.15,
    splitGeom.facecamContent.w / Math.max(1, splitGeom.facecamContent.h)
  );
  const gameplayPaneAR = Math.max(
    0.15,
    splitGeom.gameplayContent.w / Math.max(1, splitGeom.gameplayContent.h)
  );

  const defaultCapY =
    clip.captionPosition === 'top'
      ? 15
      : clip.captionPosition === 'middle'
      ? effectiveCropMode === 'split'
        ? splitDirection === 'top-bottom'
          ? Math.round(splitRatio * 100)
          : splitDirection === 'bottom-top'
          ? Math.round((1 - splitRatio) * 100)
          : 50
        : 50
      : 85;
  const hasCustomCapX =
    typeof clip.captionX === 'number' && Number.isFinite(clip.captionX);
  const hasCustomCapY =
    typeof clip.captionY === 'number' && Number.isFinite(clip.captionY);
  const hasCustomCapPos = Boolean(capDragPos) || hasCustomCapX || hasCustomCapY;
  const effectiveCapX =
    capDragPos?.x ??
    (hasCustomCapX ? Math.max(5, Math.min(95, clip.captionX!)) : 50);
  const effectiveCapY =
    capDragPos?.y ??
    (hasCustomCapY ? Math.max(5, Math.min(95, clip.captionY!)) : defaultCapY);

  const captionPosStyle: React.CSSProperties | undefined = hasCustomCapPos
    ? {
        left: `${effectiveCapX}%`,
        top: `${effectiveCapY}%`,
        width: '100%',
        transform: 'translate(-50%, -50%)',
      }
    : effectiveCropMode === 'split' && clip.captionPosition === 'middle'
    ? { top: `${defaultCapY}%`, transform: 'translateY(-50%)' }
    : undefined;

  const captionPosClass = hasCustomCapPos
    ? ''
    : clip.captionPosition === 'top'
    ? 'inset-x-0 px-3 top-[12%]'
    : clip.captionPosition === 'middle'
    ? effectiveCropMode === 'split'
      ? 'inset-x-0 px-3'
      : 'inset-x-0 px-3 top-1/2 -translate-y-1/2'
    : 'inset-x-0 px-3 bottom-[12%]';

  const overlayMetrics = useMemo(
    () =>
      computeOverlayMetrics({
        width: stageSize.width || (clip.aspectRatio === '9:16' ? 290 : clip.aspectRatio === '1:1' ? 360 : 600),
        height: stageSize.height || (clip.aspectRatio === '9:16' ? 515.556 : clip.aspectRatio === '1:1' ? 360 : 337.5),
        captionSize: clip.captionSize,
        onScreenTextSize: clip.onScreenTextSize,
        watermarkScale: clip.watermark?.scale,
      }),
    [
      stageSize.width,
      stageSize.height,
      clip.aspectRatio,
      clip.captionSize,
      clip.onScreenTextSize,
      clip.watermark?.scale,
    ]
  );

  const captionSizeClass = '';

  const renderStyledCaption = (rawBeat: CaptionBeat) => {
    const beat: CaptionBeat = clip.censorProfanity
      ? {
          ...rawBeat,
          text: maskProfanityText(rawBeat.text),
          words: rawBeat.words?.map((w) => ({ ...w, word: maskProfanityText(w.word) })),
        }
      : rawBeat;
    const resolvedStyle = normalizeAeStyle(clip.captionStyle);
    const anim = normalizeAeAnim(clip.captionAnimation || 'word-pop');

    if (anim === 'neon-outline') {
      const neonCfg = resolveNeonOutlineConfig(clip.neonOutlineConfig);
      const { line1, line2 } = splitBeatIntoTwoLines(beat);
      if (!line1 && !line2) return null;

      const metrics = computeNeonOutlineMetrics({
        width: stageSize.width,
        height: stageSize.height,
        cfg: neonCfg,
        captionSize: clip.captionSize,
        line1,
        line2,
      });

      const l1Joined = metrics.l1Lines.join('');
      const l2Joined = metrics.l2Lines.join('');
      const frame = evaluateNeonOutlineFrame({
        relTime: Math.max(0, captionTime - beat.start),
        beatDuration: Math.max(0.2, beat.end - beat.start),
        cfg: neonCfg,
        line1CharCount: Array.from(l1Joined).length,
        line2CharCount: Array.from(l2Joined).length,
      });

      if (!frame.visible) return null;

      const fontWeightCss =
        neonCfg.fontWeight === 'medium' ? 500 : neonCfg.fontWeight === 'extrabold' ? 800 : 700;
      const fontStack = `'${neonCfg.fontFamily}', 'Liberation Sans', 'Noto Sans', Arial, sans-serif`;

      const rgb1 = hexToRgb(neonCfg.textColor);
      const rgb2 = hexToRgb(neonCfg.outlineColor);

      const buildGlowFilter = (
        rgb: { r: number; g: number; b: number },
        factor: number,
        isOutlineLayer: boolean,
        brightBoost = 0
      ): string | undefined => {
        const parts: string[] = [];
        if (brightBoost > 0.01) {
          parts.push(`brightness(${(1 + brightBoost).toFixed(3)})`);
        }
        if (neonCfg.neonGlow && factor > 0.01 && metrics.glowRadiusPx > 0.1) {
          const rNear = Math.max(1.8, metrics.glowRadiusPx * (isOutlineLayer ? 0.44 : 0.48));
          const rMid = Math.max(4.5, metrics.glowRadiusPx * (isOutlineLayer ? 1.05 : 1.15));
          const rFar = Math.max(8.0, metrics.glowRadiusPx * (isOutlineLayer ? 1.85 : 2.05));
          const aNear = Math.min(1.0, (isOutlineLayer ? 0.85 : 0.94) * Math.min(1.8, factor));
          const aMid = Math.min(0.9, (isOutlineLayer ? 0.62 : 0.72) * Math.min(1.8, factor));
          const aFar = Math.min(0.68, (isOutlineLayer ? 0.4 : 0.48) * Math.min(1.8, factor));
          parts.push(
            `drop-shadow(0 0 ${rNear.toFixed(1)}px rgba(${rgb.r},${rgb.g},${rgb.b},${aNear.toFixed(3)}))`
          );
          parts.push(
            `drop-shadow(0 0 ${rMid.toFixed(1)}px rgba(${rgb.r},${rgb.g},${rgb.b},${aMid.toFixed(3)}))`
          );
          parts.push(
            `drop-shadow(0 0 ${rFar.toFixed(1)}px rgba(${rgb.r},${rgb.g},${rgb.b},${aFar.toFixed(3)}))`
          );
          parts.push(`drop-shadow(0 3px 8px rgba(0,0,0,0.88))`);
        }
        return parts.length > 0 ? parts.join(' ') : undefined;
      };

      const renderNeonLines = (
        subLines: string[],
        fontPx: number,
        letterSpacingPx: number,
        charAlphas: number[],
        isSolid: boolean,
        fillHex: string,
        strokeHex: string,
        glowFilter: string | undefined,
        keyPrefix: string
      ) => {
        if (subLines.length === 0) return null;
        let charIdx = 0;
        return (
          <div
            style={{
              fontFamily: fontStack,
              fontWeight: fontWeightCss,
              fontSize: `${fontPx.toFixed(2)}px`,
              lineHeight: 1.1,
              letterSpacing: `${letterSpacingPx.toFixed(2)}px`,
              paddingLeft: `${(letterSpacingPx / 2).toFixed(2)}px`,
              filter: glowFilter,
              color: isSolid ? fillHex : 'transparent',
              WebkitTextFillColor: isSolid ? fillHex : 'transparent',
              WebkitTextStroke: isSolid ? '0px transparent' : `${metrics.previewStrokePx.toFixed(2)}px ${strokeHex}`,
            }}
            className="text-center uppercase select-none"
          >
            {subLines.map((subLine, sIdx) => {
              const tokens = subLine.split(/( )/);
              return (
                <div key={`${keyPrefix}_sub_${sIdx}`} className="whitespace-nowrap">
                  {tokens.map((tok, tIdx) => {
                    if (tok === ' ') {
                      const a = charAlphas[charIdx] ?? 1;
                      charIdx += 1;
                      return (
                        <span key={`${keyPrefix}_sp_${sIdx}_${tIdx}`} style={{ opacity: a.toFixed(3) }}>
                          {' '}
                        </span>
                      );
                    }
                    const chars = Array.from(tok);
                    return (
                      <span key={`${keyPrefix}_wd_${sIdx}_${tIdx}`} className="inline-block whitespace-nowrap">
                        {chars.map((ch, cIdx) => {
                          const a = charAlphas[charIdx] ?? 1;
                          charIdx += 1;
                          return (
                            <span
                              key={`${keyPrefix}_ch_${sIdx}_${tIdx}_${cIdx}`}
                              style={{ opacity: a.toFixed(3) }}
                            >
                              {ch}
                            </span>
                          );
                        })}
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      };

      const l1Filter = buildGlowFilter(
        rgb1,
        frame.l1GlowFactor,
        !neonCfg.solidFirstLine,
        frame.phase === 'line1' ? 0.14 * frame.l1GlowFactor : 0
      );
      const l2Filter = buildGlowFilter(rgb2, frame.l2GlowFactor, neonCfg.outlinedSecondLine);

      return (
        <div
          style={{
            maxWidth: `${Math.round(metrics.safeMaxW)}px`,
            gap: `${metrics.lineSpacingPx.toFixed(1)}px`,
          }}
          className="flex flex-col items-center justify-center pointer-events-none"
        >
          {renderNeonLines(
            metrics.l1Lines,
            metrics.l1FontPx,
            metrics.l1LetterSpacingPx,
            frame.l1CharAlphas,
            neonCfg.solidFirstLine,
            neonCfg.textColor,
            neonCfg.textColor,
            l1Filter,
            `${beat.id}_l1`
          )}
          {renderNeonLines(
            metrics.l2Lines,
            metrics.l2FontPx,
            metrics.l2LetterSpacingPx,
            frame.l2CharAlphas,
            !neonCfg.outlinedSecondLine,
            neonCfg.outlineColor,
            neonCfg.outlineColor,
            l2Filter,
            `${beat.id}_l2`
          )}
        </div>
      );
    }

    if (anim === 'cinematic-neon') {
      const neonCfg = resolveNeonOutlineConfig(clip.neonOutlineConfig, 'cinematic-neon');
      const { line1, line2 } = splitBeatIntoTwoLines(beat);
      if (!line1 && !line2) return null;

      const metrics = computeNeonOutlineMetrics({
        width: stageSize.width,
        height: stageSize.height,
        cfg: neonCfg,
        captionSize: clip.captionSize,
        line1,
        line2,
        preset: 'cinematic-neon',
      });

      const frame = evaluateCinematicNeonFrame({
        relTime: Math.max(0, captionTime - beat.start),
        beatStart: beat.start,
        beatEnd: beat.end,
        words: beat.words,
        l1Lines: metrics.l1Lines,
        l2Lines: metrics.l2Lines,
        cfg: neonCfg,
      });

      if (!frame.visible) return null;

      const fontWeightCss =
        neonCfg.fontWeight === 'medium' ? 500 : neonCfg.fontWeight === 'extrabold' ? 800 : 700;
      const fontStack = `'${neonCfg.fontFamily}', 'Liberation Sans', 'Noto Sans', Arial, sans-serif`;

      const rgb1 = hexToRgb(neonCfg.textColor);
      const rgb2 = hexToRgb(neonCfg.outlineColor);

      const renderCinematicLineGroup = (
        subLines: string[],
        wordStates: typeof frame.l1Words,
        fontPx: number,
        letterSpacingPx: number,
        isSolid: boolean,
        colorHex: string,
        rgb: { r: number; g: number; b: number },
        keyPrefix: string
      ) => {
        if (subLines.length === 0) return null;
        let wordCursor = 0;
        const rNear = Math.max(2.2, metrics.glowRadiusPx * 0.42);
        const rMid = Math.max(5.5, metrics.glowRadiusPx * 0.98);
        const rFar = Math.max(11.0, metrics.glowRadiusPx * 1.75);
        const rCloud = Math.max(18.0, metrics.glowRadiusPx * 2.55);

        return (
          <div
            style={{
              fontFamily: fontStack,
              fontWeight: fontWeightCss,
              fontSize: `${fontPx.toFixed(2)}px`,
              lineHeight: 1.08,
              letterSpacing: `${letterSpacingPx.toFixed(2)}px`,
              paddingLeft: `${(letterSpacingPx / 2).toFixed(2)}px`,
            }}
            className="text-center uppercase select-none"
          >
            {subLines.map((subLine, sIdx) => {
              const tokens = subLine.trim().split(/\s+/).filter(Boolean);
              return (
                <div key={`${keyPrefix}_sub_${sIdx}`} className="whitespace-nowrap">
                  {tokens.map((tok, tIdx) => {
                    const st = wordStates[wordCursor++];
                    const op = st ? st.alpha : 1;
                    const gf = st ? st.glowFactor : 0;
                    const aNear = Math.min(1.0, 0.92 * Math.min(1.6, gf));
                    const aMid = Math.min(0.92, 0.68 * Math.min(1.6, gf));
                    const aFar = Math.min(0.72, 0.46 * Math.min(1.6, gf));
                    const aCloud = Math.min(0.5, 0.28 * Math.min(1.6, gf));
                    const textShadow =
                      neonCfg.neonGlow && gf > 0.01 && metrics.glowRadiusPx > 0.1
                        ? `0 0 ${rNear.toFixed(1)}px rgba(${rgb.r},${rgb.g},${rgb.b},${aNear.toFixed(3)}), 0 0 ${rMid.toFixed(1)}px rgba(${rgb.r},${rgb.g},${rgb.b},${aMid.toFixed(3)}), 0 0 ${rFar.toFixed(1)}px rgba(${rgb.r},${rgb.g},${rgb.b},${aFar.toFixed(3)}), 0 0 ${rCloud.toFixed(1)}px rgba(${rgb.r},${rgb.g},${rgb.b},${aCloud.toFixed(3)}), 0 3px 6px rgba(0,0,0,0.92), 0 6px 18px rgba(0,0,0,0.88)`
                        : '0 3px 6px rgba(0,0,0,0.92), 0 6px 16px rgba(0,0,0,0.88)';
                    return (
                      <React.Fragment key={`${keyPrefix}_w_${sIdx}_${tIdx}`}>
                        <span
                          style={{
                            opacity: op.toFixed(3),
                            color: isSolid ? colorHex : 'transparent',
                            WebkitTextFillColor: isSolid ? colorHex : 'transparent',
                            WebkitTextStroke: isSolid
                              ? '0px transparent'
                              : `${metrics.previewStrokePx.toFixed(2)}px ${colorHex}`,
                            textShadow,
                            willChange: 'opacity',
                          }}
                          className="inline-block"
                        >
                          {tok}
                        </span>
                        {tIdx < tokens.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      };

      return (
        <div
          style={{
            maxWidth: `${Math.round(metrics.safeMaxW)}px`,
            gap: `${metrics.lineSpacingPx.toFixed(1)}px`,
          }}
          className="flex flex-col items-center justify-center pointer-events-none"
        >
          {renderCinematicLineGroup(
            metrics.l1Lines,
            frame.l1Words,
            metrics.l1FontPx,
            metrics.l1LetterSpacingPx,
            neonCfg.solidFirstLine,
            neonCfg.textColor,
            rgb1,
            `${beat.id}_cn1`
          )}
          {renderCinematicLineGroup(
            metrics.l2Lines,
            frame.l2Words,
            metrics.l2FontPx,
            metrics.l2LetterSpacingPx,
            !neonCfg.outlinedSecondLine,
            neonCfg.outlineColor,
            rgb2,
            `${beat.id}_cn2`
          )}
        </div>
      );
    }

    if (anim === 'cinematic-glow') {
      const fallbackIdx = effectiveCaptions.findIndex((b) => b.id === beat.id);
      const cgBeatOrder = cinematicGlowBeatIndexMap.get(beat.id) ?? Math.max(0, fallbackIdx);
      const cgCfg = resolveCinematicGlowBeatConfig(clip.cinematicGlowConfig, cgBeatOrder);
      const { line1, line2 } = splitBeatIntoTwoLines(beat);
      if (!line1 && !line2) return null;

      const metrics = computeCinematicGlowMetrics({
        width: stageSize.width,
        height: stageSize.height,
        cfg: cgCfg,
        captionSize: clip.captionSize,
        line1,
        line2,
      });

      const frame = evaluateCinematicGlowFrame({
        relTime: Math.max(0, captionTime - beat.start),
        beatStart: beat.start,
        beatEnd: beat.end,
        words: beat.words,
        l1Lines: metrics.l1Lines,
        l2Lines: metrics.l2Lines,
        cfg: cgCfg,
      });

      if (!frame.visible) return null;

      const fontWeightCss = resolveCinematicGlowCssFontWeight(cgCfg.fontWeight);
      const l1FontStack = resolveCinematicGlowCssFontStack(cgCfg.line1FontFamily);
      const l2FontStack = resolveCinematicGlowCssFontStack(cgCfg.line2FontFamily);
      const l1GlowHex = cgCfg.separateGlowPerLine ? cgCfg.line1GlowColor : cgCfg.glowColor;
      const l2GlowHex = cgCfg.separateGlowPerLine ? cgCfg.line2GlowColor : cgCfg.glowColor;
      const strokeCss =
        cgCfg.strokeEnabled && cgCfg.strokeThickness > 0 && cgCfg.strokeOpacity > 0.01
          ? `${metrics.strokePx.toFixed(2)}px ${formatCssRgba(cgCfg.strokeColor, cgCfg.strokeOpacity)}`
          : '0px transparent';

      const renderCinematicGlowLineGroup = (
        lineNum: 1 | 2,
        subLines: string[],
        wordStates: typeof frame.l1Words,
        fontPx: number,
        letterSpacingPx: number,
        fontStack: string,
        lineHex: string,
        glowHex: string,
        keyPrefix: string
      ) => {
        if (subLines.length === 0) return null;
        let wordCursor = 0;

        return (
          <div
            style={{
              fontFamily: fontStack,
              fontWeight: fontWeightCss,
              fontSize: `${fontPx.toFixed(2)}px`,
              lineHeight: 1.08,
              letterSpacing: `${letterSpacingPx.toFixed(2)}px`,
              paddingLeft: `${(letterSpacingPx / 2).toFixed(2)}px`,
              zIndex: 2,
            }}
            className={`relative text-center select-none ${cgCfg.uppercase ? 'uppercase' : ''}`}
          >
            {subLines.map((subLine, sIdx) => {
              const tokens = subLine.trim().split(/\s+/).filter(Boolean);
              return (
                <div key={`${keyPrefix}_sub_${sIdx}`} className="whitespace-nowrap">
                  {tokens.map((tok, tIdx) => {
                    const globalWordIdx = wordCursor;
                    const st = wordStates[wordCursor++];
                    const op = st ? st.alpha : 1;
                    const gf = st ? st.glowFactor : 0;
                    const wordKey = buildCinematicGlowWordKey(beat.id, lineNum, globalWordIdx);
                    const wordHex = cgCfg.wordColors[wordKey] || lineHex;
                    const textShadow = buildCinematicGlowCssTextShadow({
                      cfg: cgCfg,
                      metrics,
                      glowHex,
                      glowFactor: gf,
                    });
                    return (
                      <React.Fragment key={`${keyPrefix}_w_${sIdx}_${tIdx}`}>
                        <span
                          style={{
                            opacity: op.toFixed(3),
                            color: wordHex,
                            WebkitTextFillColor: wordHex,
                            WebkitTextStroke: strokeCss,
                            paintOrder: 'stroke fill',
                            textShadow,
                            willChange: 'opacity',
                          }}
                          className="inline-block"
                        >
                          {tok}
                        </span>
                        {tIdx < tokens.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      };

      const hammerDropShadow =
        cgCfg.glowEnabled && cgCfg.glowIntensity > 0.05 && metrics.glowRadiusPx > 0.5
          ? `drop-shadow(0 0 ${Math.max(2, metrics.glowRadiusPx * 0.55).toFixed(1)}px rgba(255,255,255,${Math.min(0.9, 0.72 * cgCfg.glowOpacity).toFixed(2)}))`
          : undefined;

      return (
        <div
          style={{
            maxWidth: `${Math.round(metrics.safeMaxW)}px`,
            gap: `${metrics.lineSpacingPx.toFixed(1)}px`,
          }}
          className="relative inline-flex flex-col items-center justify-center pointer-events-none"
        >
          {cgCfg.lightningGraphicEnabled && frame.hammerAlpha > 0.005 && (
            <img
              src="/assets/cinematic-glow-hammer.png"
              alt=""
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: `calc(50% + ${metrics.hammerCenterOffsetX.toFixed(1)}px)`,
                top: `calc(50% + ${metrics.hammerCenterOffsetY.toFixed(1)}px)`,
                width: `${metrics.hammerSizePx.toFixed(1)}px`,
                height: `${metrics.hammerSizePx.toFixed(1)}px`,
                transform: 'translate(-50%, -50%)',
                opacity: frame.hammerAlpha.toFixed(3),
                filter: hammerDropShadow,
                zIndex: 1,
                pointerEvents: 'none',
              }}
            />
          )}
          {renderCinematicGlowLineGroup(
            1,
            metrics.l1Lines,
            frame.l1Words,
            metrics.l1FontPx,
            metrics.l1LetterSpacingPx,
            l1FontStack,
            cgCfg.line1Color,
            l1GlowHex,
            `${beat.id}_cg1`
          )}
          {renderCinematicGlowLineGroup(
            2,
            metrics.l2Lines,
            frame.l2Words,
            metrics.l2FontPx,
            metrics.l2LetterSpacingPx,
            l2FontStack,
            cgCfg.line2Color,
            l2GlowHex,
            `${beat.id}_cg2`
          )}
        </div>
      );
    }

    const isSpeedViral = resolvedStyle === 'speed-viral';
    const isAeGlowStyle = isAeGlowPreset(resolvedStyle);
    const aeGlowClass = getAeGlowClass(resolvedStyle);
    const beatDisplayText = clip.censorProfanity ? maskProfanityText(beat.text) : beat.text;
    // Reference video preserves natural sentence/mixed case for AE glow typography
    const raw =
      resolvedStyle === 'hormozi' ||
      isSpeedViral ||
      resolvedStyle === 'reaction-pop' ||
      resolvedStyle === 'neon'
        ? beatDisplayText.toUpperCase()
        : beatDisplayText;
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length === 0) return null;

    const emphasis = beat.emphasisWord?.trim().toLowerCase();
    const mode = clip.captionMode || 'phrase';

    const getSpeedWordColorClass = (word: string, wordIdx: number, beatIdxVal: number): string => {
      const trimmed = word.trim();
      const rawLower = trimmed.toLowerCase();
      const clean = rawLower.replace(/[^a-z0-9*']/gi, '');
      const isCalloutBeat = raw.trim().startsWith('*') || raw.trim().startsWith('[');
      if (isCalloutBeat || trimmed.startsWith('*') || trimmed.endsWith('*') || trimmed.startsWith('[')) {
        return 'text-[#00E5FF] italic';
      }
      if (
        /\*/.test(trimmed) ||
        /^(fuck|fucking|shit|bitch|ass|hell|damn|stop|die|dead|dying|wasted|busted|kill|killed|crash|cops|police|fire|rage|crazy|wtf|no+|oh\s*sh|bruh)$/i.test(
          clean
        )
      ) {
        return 'text-[#FF2A2A]';
      }
      const isConnector = /^(i|im|i'm|a|an|the|this|that|you|your|you're|my|me|we|us|to|in|on|at|of|for|and|or|but|so|is|are|was|be|it|it's|bro|see|now|here|get|got)$/i.test(
        clean
      );
      const isExclaim = /!{2,}|\?!/.test(trimmed);
      const isEmphWord = Boolean(emphasis && (clean === emphasis || rawLower.includes(emphasis)));
      const isPunchWord =
        isEmphWord ||
        isExclaim ||
        /^(car|vehicle|going|sorry|money|win|clutch|god|nah|need|give|lie|slow|fast|gone|wait|look|run|watch|real|huge|insane)$/i.test(
          clean
        );
      if (isPunchWord) {
        if (isExclaim && !/^(no|oh|god|nah)/i.test(clean)) {
          return 'text-[#22FF44]';
        }
        return (beatIdxVal + wordIdx) % 2 === 0 ? 'text-[#22FF44]' : 'text-[#FFE600]';
      }
      if (!isConnector && words.length >= 2 && wordIdx === words.length - 1) {
        return beatIdxVal % 2 === 0 ? 'text-[#FFE600]' : 'text-[#22FF44]';
      }
      return 'text-white';
    };

    // Resolve exact per-word voice timestamps (falling back to char-weighted spans if manual/legacy)
    const wordTimings = (() => {
      if (beat.words && beat.words.length === words.length) {
        const firstRaw = Number(beat.words[0]?.start);
        const lastRaw = Number(beat.words[beat.words.length - 1]?.end);
        const hasSaneRange =
          Number.isFinite(firstRaw) &&
          Number.isFinite(lastRaw) &&
          lastRaw > beat.start - 0.5 &&
          firstRaw < beat.end + 0.5;
        if (hasSaneRange) {
          let cursor = beat.start;
          const mapped = words.map((text, idx) => {
            const rw = beat.words![idx];
            const start = Math.max(cursor, Math.min(beat.end - 0.04, rw.start));
            const end = Math.max(start + 0.04, Math.min(beat.end, rw.end));
            cursor = end;
            return { text, start, end };
          });
          if ((mapped[mapped.length - 1]?.end ?? 0) - (mapped[0]?.start ?? 0) >= Math.min(0.12, (beat.end - beat.start) * 0.5)) {
            return mapped;
          }
        }
      }
      const beatDuration = Math.max(0.08, beat.end - beat.start);
      const weights = words.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, '').length) + 1.5);
      const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));
      let cursor = beat.start;
      return words.map((text, i) => {
        const wDur = i === words.length - 1 ? Math.max(0.04, beat.end - cursor) : (weights[i] / totalWeight) * beatDuration;
        const end = Math.min(beat.end, cursor + Math.max(0.04, wDur));
        const item = { text, start: cursor, end: Math.max(cursor + 0.04, end) };
        cursor = item.end;
        return item;
      });
    })();

    let activeWordIdx = -1;
    if (mode === 'single-word') {
      for (let i = 0; i < wordTimings.length; i++) {
        const wt = wordTimings[i];
        const nextStart = i < wordTimings.length - 1 ? wordTimings[i + 1].start : wt.end;
        const microBridge = nextStart - wt.end > 0 && nextStart - wt.end < 0.09 ? nextStart : wt.end;
        if (captionTime >= wt.start && captionTime <= microBridge) {
          activeWordIdx = i;
          break;
        }
      }
    } else {
      for (let i = 0; i < wordTimings.length; i++) {
        if (captionTime >= wordTimings[i].start) {
          activeWordIdx = i;
        }
      }
    }

    const reactionHighlights = ['text-green-400', 'text-red-400', 'text-yellow-300', 'text-sky-400'];
    const beatIdx = Math.max(0, effectiveCaptions.findIndex((c) => c.id === beat.id));
    const reactionHighlight = reactionHighlights[beatIdx % reactionHighlights.length];

    const highlightClass =
      resolvedStyle === 'reaction-pop' || isSpeedViral
        ? reactionHighlight
        : resolvedStyle === 'ae-crimson-halo' || resolvedStyle === 'ae-ember-red'
        ? 'ae-crimson-accent'
        : resolvedStyle === 'ae-white-halo'
        ? 'ae-white-halo-text'
        : resolvedStyle === 'hormozi'
        ? 'text-lime-400'
        : resolvedStyle === 'neon'
        ? 'text-amber-300'
        : resolvedStyle === 'clean'
        ? 'text-emerald-700'
        : 'text-lime-300';

    const pillActiveClass =
      resolvedStyle === 'reaction-pop' || isSpeedViral
        ? 'bg-green-500 text-slate-950 px-1.5 py-0.5 rounded-md [text-shadow:none]'
        : resolvedStyle === 'ae-crimson-halo' || resolvedStyle === 'ae-ember-red'
        ? 'bg-red-500 text-white px-1.5 py-0.5 rounded-md shadow-[0_0_18px_rgba(239,68,68,0.85)] [text-shadow:none]'
        : isAeGlowStyle
        ? 'bg-white text-slate-950 px-1.5 py-0.5 rounded-md shadow-[0_0_16px_rgba(255,255,255,0.8)] [text-shadow:none]'
        : resolvedStyle === 'neon'
        ? 'bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded-md [text-shadow:none]'
        : resolvedStyle === 'clean'
        ? 'bg-emerald-600 text-white px-1.5 py-0.5 rounded-md [text-shadow:none]'
        : 'bg-lime-400 text-slate-950 px-1.5 py-0.5 rounded-md [text-shadow:none]';

    const glowShadowClass =
      resolvedStyle === 'neon'
        ? 'drop-shadow-[0_0_16px_rgba(251,191,36,0.98)] drop-shadow-[0_0_32px_rgba(251,191,36,0.62)]'
        : resolvedStyle === 'ae-crimson-halo' || resolvedStyle === 'ae-ember-red'
        ? 'drop-shadow-[0_0_18px_rgba(255,59,59,1)] drop-shadow-[0_0_36px_rgba(239,68,68,0.72)]'
        : isAeGlowStyle
        ? 'drop-shadow-[0_0_18px_rgba(255,255,255,0.98)] drop-shadow-[0_0_34px_rgba(255,255,255,0.65)]'
        : resolvedStyle === 'clean'
        ? 'drop-shadow-[0_0_12px_rgba(16,185,129,0.72)]'
        : 'drop-shadow-[0_0_16px_rgba(163,230,53,0.96)] drop-shadow-[0_0_30px_rgba(163,230,53,0.58)]';

    const containerStyle =
      resolvedStyle === 'clean'
        ? "bg-white/95 text-slate-950 px-3.5 py-1.5 rounded-lg shadow-lg font-['Liberation_Sans',sans-serif] font-bold tracking-tight"
        : resolvedStyle === 'serif'
        ? "bg-black/80 text-slate-50 px-3 py-1 rounded font-['Liberation_Serif',serif] tracking-normal"
        : isAeGlowStyle
        ? `${aeGlowClass} font-['Noto_Sans',sans-serif] font-bold tracking-tight px-2.5 py-1`
        : isSpeedViral
        ? "text-white font-['Noto_Sans',sans-serif] font-extrabold tracking-[-0.02em] [text-shadow:0_3px_0_#090D11,0_-2px_0_#090D11,3px_0_0_#090D11,-3px_0_0_#090D11,2px_2px_0_#090D11,-2px_-2px_0_#090D11,0_6px_14px_rgba(0,0,0,0.95)]"
        : "text-white font-['Noto_Sans',sans-serif] font-bold tracking-tight [text-shadow:0_2px_0_#090D11,0_-1px_0_#090D11,2px_0_0_#090D11,-2px_0_0_#090D11,0_4px_12px_rgba(0,0,0,0.95)]";

    const fallbackAeGlow = isAeGlowStyle || resolvedStyle === 'clean' ? '' : 'ae-white-halo-text';

    if (mode === 'single-word') {
      if (activeWordIdx < 0) return null;
      const currentWord = wordTimings[activeWordIdx]?.text || words[0];
      const cleanW = currentWord.replace(/[^a-z0-9']/gi, '').toLowerCase();
      const isEmph = Boolean(
        emphasis && (cleanW === emphasis || currentWord.toLowerCase().includes(emphasis))
      );
      const wordEntrance =
        anim === 'slide-up'
          ? 'animate-klip-slide-up'
          : anim === 'zoom-slam'
          ? 'animate-klip-zoom-slam'
          : anim === 'blur-slam'
          ? 'animate-klip-blur-slam'
          : anim === 'focus-blur'
          ? 'animate-klip-focus-blur'
          : anim === 'flip-in'
          ? 'animate-klip-flip-in'
          : anim === 'word-pill'
          ? 'animate-klip-pill'
          : anim === 'glow-sweep' || anim === 'glow'
          ? 'animate-klip-glow-pulse'
          : anim === 'ae-word-blur'
          ? 'animate-klip-ae-word-blur'
          : anim === 'ae-crimson-split'
          ? 'animate-klip-ae-crimson-split'
          : anim === 'ae-glow-drift'
          ? `animate-klip-ae-glow-drift ${fallbackAeGlow}`
          : anim === 'fade-in'
          ? 'animate-klip-fade-in'
          : anim === 'bounce'
          ? 'animate-klip-bounce'
          : anim === 'word-pop' || anim === 'pop'
          ? 'animate-klip-word-pop'
          : '';

      const speedSingleColor = isSpeedViral
        ? getSpeedWordColorClass(currentWord, activeWordIdx, beatIdx)
        : undefined;

      const isCrimsonSplitWord =
        anim === 'ae-crimson-split' &&
        (isEmph || (words.length > 1 && activeWordIdx >= getCrimsonSplitStartIdx(words, emphasis)));

      const wordInnerClass =
        anim === 'word-pill'
          ? `inline-block ${pillActiveClass}`
          : anim === 'glow-sweep' || anim === 'glow'
          ? `${speedSingleColor || highlightClass} ${glowShadowClass}`
          : isSpeedViral
          ? speedSingleColor
          : isCrimsonSplitWord || isEmph || anim === 'karaoke' || anim === 'zoom-slam' || anim === 'blur-slam'
          ? anim === 'ae-crimson-split'
            ? 'ae-crimson-accent'
            : highlightClass
          : undefined;

      const wordContent =
        anim === 'ae-ember-type'
          ? renderStaggeredAeChars(
              currentWord,
              resolvedStyle === 'ae-ember-red' || isEmph
                ? 'animate-klip-ae-ember-red-type'
                : 'animate-klip-ae-ember-type',
              22
            )
          : currentWord;

      const overrideHex = autoEditFrame.captionHighlightColor;
      const highlightInlineStyle =
        overrideHex && (isEmph || activeWordIdx >= 0) ? { color: overrideHex } : undefined;

      return (
        <div
          key={`${beat.id}_w${activeWordIdx}_${anim}`}
          style={{ fontSize: `${overlayMetrics.captionFontPx.toFixed(2)}px` }}
          className={`inline-block max-w-full text-center leading-tight ${captionSizeClass} ${containerStyle} ${wordEntrance}`}
        >
          <span className={wordInnerClass} style={highlightInlineStyle}>
            {wordContent}
          </span>
        </div>
      );
    }

    const entranceClass =
      anim === 'pop'
        ? 'animate-klip-word-pop'
        : anim === 'glow'
        ? 'animate-klip-glow-pulse'
        : anim === 'bounce'
        ? 'animate-klip-bounce'
        : anim === 'zoom-slam'
        ? 'animate-klip-zoom-slam'
        : anim === 'blur-slam'
        ? 'animate-klip-blur-slam'
        : anim === 'slide-up'
        ? 'animate-klip-slide-up'
        : anim === 'ae-glow-drift'
        ? `animate-klip-ae-glow-drift ${fallbackAeGlow}`
        : anim === 'fade-in'
        ? 'animate-klip-fade-in'
        : '';

    const crimsonSplitStart = getCrimsonSplitStartIdx(words, emphasis);
    let charEmberCursor = 0;

    return (
      <div
        key={`${beat.id}_${anim}`}
        style={{ fontSize: `${overlayMetrics.captionFontPx.toFixed(2)}px` }}
        className={`inline-block max-w-full text-center leading-snug ${captionSizeClass} ${containerStyle} ${entranceClass}`}
      >
        {words.map((word, i) => {
          const cleanWord = word.replace(/[^a-z0-9']/gi, '').toLowerCase();
          const isEmph = Boolean(
            emphasis && (cleanWord === emphasis || word.toLowerCase().includes(emphasis))
          );
          const isCrimsonClause =
            anim === 'ae-crimson-split'
              ? i >= crimsonSplitStart || isEmph
              : resolvedStyle === 'ae-crimson-halo'
              ? isEmph || (words.length >= 4 && i >= crimsonSplitStart && !emphasis)
              : false;

          const speedColor = isSpeedViral ? getSpeedWordColorClass(word, i, beatIdx) : '';
          const baseWordTone = isSpeedViral
            ? speedColor
            : isCrimsonClause
            ? 'ae-crimson-accent'
            : isEmph
            ? highlightClass
            : '';

          const wt = wordTimings[i];
          const isSpeakingNow =
            i === activeWordIdx && Boolean(wt && captionTime <= wt.end + 0.06);

          let wordClass = baseWordTone;
          let renderedWord: React.ReactNode = word;

          if (anim === 'ae-ember-type') {
            // Frame 00:00-00:01: Staggered L->R character blur + crimson glow -> crisp white (or red on emphasis)
            const charAnimCls =
              resolvedStyle === 'ae-ember-red' || isCrimsonClause || isEmph
                ? 'animate-klip-ae-ember-red-type'
                : 'animate-klip-ae-ember-type';
            renderedWord = renderStaggeredAeChars(word, charAnimCls, 22, charEmberCursor);
            charEmberCursor += Array.from(word).length;
            wordClass = `inline-block ${baseWordTone}`;
          } else if (anim === 'ae-word-blur') {
            // Frame 00:02-00:05: Words appear synced to voice unblurring from Gaussian blur
            const revealed = i <= activeWordIdx;
            wordClass = revealed
              ? `inline-block animate-klip-ae-word-blur ${
                  isEmph ? highlightClass : baseWordTone
                }`
              : `inline-block opacity-0`;
          } else if (anim === 'ae-crimson-split') {
            // Frame 00:06-00:07: Crisp lead clause + crimson-red second clause with soft blur reveal
            const revealed = i <= activeWordIdx;
            const lightBoxCap = resolvedStyle === 'clean';
            wordClass = revealed
              ? `inline-block ${
                  isCrimsonClause
                    ? lightBoxCap
                      ? 'animate-klip-ae-crimson-split text-red-600 font-bold'
                      : 'animate-klip-ae-crimson-split ae-crimson-accent'
                    : lightBoxCap
                    ? 'animate-klip-ae-word-blur text-slate-950'
                    : 'animate-klip-ae-word-blur ae-white-halo-text'
                }`
              : `inline-block opacity-0`;
          } else if (anim === 'ae-glow-drift') {
            wordClass =
              i <= activeWordIdx
                ? `inline-block transition-all duration-200 opacity-100 ${baseWordTone}`
                : `inline-block opacity-45 transition-opacity duration-200 ${baseWordTone}`;
          } else if (anim === 'word-pop') {
            wordClass = isSpeakingNow
              ? `inline-block origin-center px-[1px] scale-[1.14] ${isSpeedViral ? speedColor : highlightClass} transition-transform duration-75`
              : `inline-block origin-center px-[1px] scale-100 ${baseWordTone} transition-transform duration-75`;
          } else if (anim === 'word-pill') {
            wordClass = isSpeakingNow
              ? `inline-block origin-center animate-klip-pill ${pillActiveClass}`
              : `inline-block origin-center px-[2px] ${baseWordTone}`;
          } else if (anim === 'zoom-slam' || anim === 'blur-slam') {
            wordClass = `inline-block origin-center ${
              isSpeakingNow
                ? `scale-[1.1] ${isSpeedViral ? speedColor : highlightClass}`
                : baseWordTone
            } transition-transform duration-75`;
          } else if (anim === 'bounce') {
            wordClass = isSpeakingNow
              ? `inline-block origin-center scale-[1.09] ${isSpeedViral ? speedColor : highlightClass} transition-transform duration-75`
              : baseWordTone;
          } else if (anim === 'karaoke') {
            wordClass =
              i <= activeWordIdx
                ? `inline-block ${isSpeedViral ? speedColor : highlightClass} ${i === activeWordIdx ? 'scale-[1.05]' : ''} transition-all duration-75`
                : 'opacity-75';
          } else if (anim === 'focus-blur') {
            wordClass =
              i <= activeWordIdx
                ? `inline-block blur-0 opacity-100 ${
                    i === activeWordIdx
                      ? `animate-klip-focus-blur ${isSpeedViral ? speedColor : highlightClass}`
                      : baseWordTone
                  }`
                : 'inline-block blur-[3px] opacity-40';
          } else if (anim === 'glow-sweep') {
            wordClass =
              i <= activeWordIdx
                ? `inline-block ${isSpeedViral ? speedColor : highlightClass} ${glowShadowClass} ${
                    i === activeWordIdx ? 'animate-klip-glow-pulse' : ''
                  }`
                : `opacity-80 ${baseWordTone}`;
          } else if (anim === 'fade-in') {
            wordClass =
              i <= activeWordIdx
                ? `inline-block opacity-100 transition-opacity duration-200 ${baseWordTone}`
                : `inline-block opacity-40 transition-opacity duration-200 ${baseWordTone}`;
          } else if (anim === 'flip-in') {
            wordClass =
              i <= activeWordIdx
                ? `inline-block animate-klip-flip-in ${
                    i === activeWordIdx || isEmph ? (isSpeedViral ? speedColor : highlightClass) : speedColor
                  }`
                : 'inline-block opacity-15';
          } else if (anim === 'slide-up') {
            wordClass =
              i <= activeWordIdx
                ? `inline-block ${isEmph || i === activeWordIdx ? (isSpeedViral ? speedColor : highlightClass) : speedColor}`
                : 'opacity-80';
          } else if (anim === 'pop') {
            wordClass = isSpeakingNow
              ? `inline-block ${isSpeedViral ? speedColor : isEmph ? highlightClass : ''}`
              : baseWordTone;
          } else if (anim === 'glow') {
            wordClass = `inline-block ${isSpeedViral ? speedColor : baseWordTone} ${glowShadowClass}`;
          } else if (anim === 'typewriter') {
            const visible = i <= activeWordIdx;
            wordClass = `${visible ? 'opacity-100' : 'opacity-0'} ${
              visible && (isEmph || i === activeWordIdx || isSpeedViral)
                ? isSpeedViral
                  ? speedColor
                  : highlightClass
                : ''
            } ${visible && i === activeWordIdx ? 'inline-block animate-klip-word-pop' : ''}`;
          }

          const overrideHex = autoEditFrame.captionHighlightColor;
          const wordInlineStyle =
            overrideHex && (isEmph || isSpeakingNow) ? { color: overrideHex } : undefined;

          return (
            <React.Fragment key={i}>
              <span className={wordClass || undefined} style={wordInlineStyle}>
                {renderedWord}
              </span>
              {i < words.length - 1 ? ' ' : ''}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  const startPct = (clip.startTime / Math.max(0.1, project.duration)) * 100;
  const endPct = (clip.endTime / Math.max(0.1, project.duration)) * 100;
  const playheadPct = (liveTime / Math.max(0.1, project.duration)) * 100;
  const relCurrent = Math.max(0, liveTime - clip.startTime);

  const pulseTimes = useMemo(() => {
    const times: number[] = [];
    for (const b of clip.captions) {
      if (!b.emphasisWord) continue;
      const rel = b.start - clip.startTime;
      if (rel >= 0.3 && rel <= clipDuration - 0.5) {
        if (times.length === 0 || rel - times[times.length - 1] >= 2.2) {
          times.push(rel);
        }
      }
      if (times.length >= 6) break;
    }
    if (times.length === 0 && clipDuration >= 2.5) {
      for (let t = 1.2; t < clipDuration - 0.6 && times.length < 5; t += 4.2) {
        times.push(t);
      }
    }
    return times;
  }, [clip.captions, clip.startTime, clipDuration]);

  const activePulseIdx = useMemo(() => {
    if (!clip.beatPulse && !clip.impactShake && !clip.impactFlash) return -1;
    return pulseTimes.findIndex((pt) => relCurrent >= pt && relCurrent <= pt + 0.24);
  }, [clip.beatPulse, clip.impactShake, clip.impactFlash, pulseTimes, relCurrent]);

  const activeCueFlash = useMemo(() => {
    if (clip.sfxEnabled === false || !Array.isArray(clip.sfxCues)) return null;
    return (
      clip.sfxCues.find(
        (c) =>
          (c.flashColor === 'green' ||
            c.flashColor === 'red' ||
            c.flashColor === 'white' ||
            c.flashColor === 'police') &&
          liveTime >= c.time - 0.02 &&
          liveTime <= c.time + (c.flashColor === 'police' ? 0.38 : 0.28)
      ) || null
    );
  }, [clip.sfxEnabled, clip.sfxCues, liveTime]);

  const resolvedSkullCfg = useMemo(
    () => resolveSkullConfig(clip.skullConfig, effectiveCropMode, splitRatio),
    [clip.skullConfig, effectiveCropMode, splitRatio]
  );
  const skullVariant = resolvedSkullCfg.variant;

  const endingFreezeDur = useMemo(() => {
    if (clip.endingEffect === 'skull') {
      return skullTiming?.active ? skullTiming.totalDur : 0;
    }
    return getEndingFreezeDurationSec(
      clip.endingEffect,
      clipDuration,
      clip.skullConfig?.freezeDurationSec
    );
  }, [clip.endingEffect, clipDuration, clip.skullConfig?.freezeDurationSec, skullTiming]);

  const endingFreezeStartRel =
    clip.endingEffect === 'skull' && skullTiming?.active
      ? skullTiming.startSec
      : Math.max(0.2, clipDuration - endingFreezeDur);
  const isEndingFxActive =
    endingFreezeDur > 0 && relCurrent >= endingFreezeStartRel;
  const isSkullEnding = clip.endingEffect === 'skull' && isEndingFxActive;
  const skullFrame = useMemo(() => {
    if (clip.endingEffect !== 'skull' || !skullTiming) {
      return evaluateReferenceSkullEnding(
        0,
        getSkullEndingTiming(0),
        resolvedSkullCfg,
        stageSize.width,
        stageSize.height
      );
    }
    return evaluateReferenceSkullEnding(
      relCurrent,
      skullTiming,
      resolvedSkullCfg,
      stageSize.width,
      stageSize.height
    );
  }, [clip.endingEffect, skullTiming, relCurrent, resolvedSkullCfg, stageSize.width, stageSize.height]);

  const skullMetrics = useMemo(
    () => computeSkullMetrics(stageSize.width, stageSize.height, resolvedSkullCfg),
    [stageSize.width, stageSize.height, resolvedSkullCfg]
  );
  const policeStrobePhaseIsBlue = Math.floor(relCurrent * 14) % 2 === 1;
  const flashAltPhase = policeStrobePhaseIsBlue;
  const resolveFlashRadialBg = (color: string | null | undefined, pulseIdx = 0): string => {
    const resolved =
      color === 'auto'
        ? (['yellow', 'green', 'red', 'blue'] as const)[Math.abs(pulseIdx) % 4]
        : color || 'yellow';
    if (resolved === 'police' || resolved === 'red-blue') {
      return flashAltPhase
        ? 'radial-gradient(circle at 50% 45%, rgba(59,130,246,0.74) 0%, rgba(37,99,235,0.44) 55%, rgba(29,78,216,0.20) 100%)'
        : 'radial-gradient(circle at 50% 45%, rgba(239,68,68,0.74) 0%, rgba(220,38,38,0.44) 55%, rgba(185,28,28,0.20) 100%)';
    }
    if (resolved === 'yellow-green') {
      return flashAltPhase
        ? 'radial-gradient(circle at 50% 45%, rgba(74,222,128,0.68) 0%, rgba(34,197,94,0.40) 55%, rgba(22,163,74,0.18) 100%)'
        : 'radial-gradient(circle at 50% 45%, rgba(250,204,21,0.70) 0%, rgba(234,179,8,0.40) 55%, rgba(202,138,4,0.18) 100%)';
    }
    if (resolved === 'white') {
      return 'radial-gradient(circle at 50% 45%, rgba(255,252,235,0.92) 0%, rgba(255,244,205,0.62) 58%, rgba(255,235,175,0.32) 100%)';
    }
    if (resolved === 'yellow') {
      return 'radial-gradient(circle at 50% 42%, rgba(250,204,21,0.68) 0%, rgba(234,179,8,0.38) 55%, rgba(202,138,4,0.16) 90%)';
    }
    if (resolved === 'green') {
      return 'radial-gradient(circle at 50% 42%, rgba(74,222,128,0.60) 0%, rgba(34,197,94,0.34) 55%, rgba(22,163,74,0.16) 90%)';
    }
    if (resolved === 'blue') {
      return 'radial-gradient(circle at 50% 42%, rgba(59,130,246,0.66) 0%, rgba(37,99,235,0.38) 55%, rgba(29,78,216,0.18) 90%)';
    }
    if (resolved === 'red') {
      return 'radial-gradient(circle at 50% 42%, rgba(248,113,113,0.62) 0%, rgba(239,68,68,0.36) 55%, rgba(185,28,28,0.18) 90%)';
    }
    return 'radial-gradient(circle at 50% 42%, rgba(255,212,71,0.52) 0%, rgba(249,115,22,0.26) 55%, transparent 86%)';
  };
  const baseVideoZoom = Math.max(0.5, Math.min(3.0, Number(clip.videoZoom ?? 1) || 1));

  const ccMath = useMemo(
    () =>
      resolveColorCorrectionMath({
        colorGrade: clip.colorGrade,
        sharpness: clip.sharpness,
        sharpnessEdge: clip.sharpnessEdge,
        ccBrightness: clip.ccBrightness,
        ccContrast: clip.ccContrast,
        ccSaturation: clip.ccSaturation,
        ccTemperature: clip.ccTemperature,
        ccTint: clip.ccTint,
      }),
    [
      clip.colorGrade,
      clip.sharpness,
      clip.sharpnessEdge,
      clip.ccBrightness,
      clip.ccContrast,
      clip.ccSaturation,
      clip.ccTemperature,
      clip.ccTint,
    ]
  );
  const hasFlashNow =
    !autoEditFrame.unchangedHold &&
    (Boolean(activeCueFlash) ||
      Boolean(autoEditFrame.transitionFlashColor && autoEditFrame.transitionFlashAlpha > 0.08) ||
      Boolean(clip.impactFlash && activePulseIdx >= 0));
  const isDualStrobeFlashNow =
    activeCueFlash?.flashColor === 'police' ||
    activeCueFlash?.flashColor === 'red-blue' ||
    activeCueFlash?.flashColor === 'yellow-green' ||
    autoEditFrame.transitionFlashColor === 'police' ||
    autoEditFrame.transitionFlashColor === 'red-blue' ||
    autoEditFrame.transitionFlashColor === 'yellow-green' ||
    (Boolean(clip.impactFlash && activePulseIdx >= 0) &&
      (clip.impactFlashMode === 'police' ||
        clip.impactFlashMode === 'red-blue' ||
        clip.impactFlashMode === 'yellow-green'));
  const isWhiteFlashNow =
    !isDualStrobeFlashNow &&
    (activeCueFlash?.flashColor === 'white' ||
      autoEditFrame.transitionFlashColor === 'white' ||
      (Boolean(clip.impactFlash && activePulseIdx >= 0) && clip.impactFlashMode === 'white'));
  const impactFlashCss = hasFlashNow
    ? isWhiteFlashNow
      ? 'brightness(1.48) contrast(1.06) saturate(0.95)'
      : isDualStrobeFlashNow
      ? 'brightness(1.18) contrast(1.15) saturate(1.25)'
      : 'brightness(1.18) contrast(1.12) saturate(1.25)'
    : '';
  const transitionBlurCss =
    autoEditFrame.transitionBlurPx > 0.05
      ? `blur(${autoEditFrame.transitionBlurPx.toFixed(1)}px)`
      : '';
  const effectLayerStack = useMemo(
    () =>
      evaluateEffectLayersAtTime(
        clip.effectLayers,
        Math.max(0, relCurrent),
        Math.max(0.5, clip.endTime - clip.startTime)
      ),
    [clip.effectLayers, relCurrent, clip.startTime, clip.endTime]
  );
  const combinedNormalFilter =
    [ccMath.previewFilterCss, effectLayerStack.filterCss, impactFlashCss, transitionBlurCss]
      .filter(Boolean)
      .join(' ') || 'none';

  const skullStageGradeCss = useMemo(() => {
    if (!isSkullEnding) return '';
    const baseContrast =
      skullVariant === 'manga-contrast'
        ? 1.52
        : skullVariant === 'crimson-rage'
        ? 1.24
        : skullVariant === 'gta-police'
        ? 1.2
        : 1.16;
    const baseBright =
      (skullVariant === 'manga-contrast'
        ? 0.78
        : skullVariant === 'crimson-rage'
        ? 0.84
        : 0.88) +
      skullFrame.flashAlpha * 0.95;
    const baseSat =
      skullVariant === 'manga-contrast'
        ? 0.08
        : skullVariant === 'crimson-rage'
        ? 0.65
        : skullVariant === 'gta-police'
        ? 0.58
        : 0.82;
    return `contrast(${baseContrast.toFixed(2)}) brightness(${baseBright.toFixed(2)}) saturate(${baseSat.toFixed(2)})`;
  }, [isSkullEnding, skullVariant, skullFrame.flashAlpha]);

  const stageVideoFilter = isEndingFxActive
    ? isSkullEnding
      ? skullStageGradeCss
      : 'saturate(0.18) contrast(1.22) brightness(0.82)'
    : combinedNormalFilter;

  const pulseScale =
    !autoEditFrame.unchangedHold &&
    clip.aiEditStyle !== 'viral-podcast' &&
    clip.beatPulse &&
    activePulseIdx >= 0
      ? 1 + 0.08 * Math.max(0, 1 - Math.abs(relCurrent - (pulseTimes[activePulseIdx] + 0.1)) / 0.14)
      : 1;
  const fxStageScale = autoEditFrame.unchangedHold
    ? 1
    : Number((pulseScale * autoEditFrame.stageZoom * effectLayerStack.zoomScale).toFixed(4));
  const combinedStageScale =
    effectiveCropMode === 'fill' && baseVideoZoom >= 0.999
      ? Number((baseVideoZoom * fxStageScale).toFixed(4))
      : fxStageScale;
  const fillZoomOutStyle: React.CSSProperties | undefined = useMemo(() => {
    if (effectiveCropMode !== 'fill' || baseVideoZoom >= 0.999) return undefined;
    const refOutW = 1000;
    const refOutH = 1000 / Math.max(0.1, stageAR);
    const frame = computeFillZoomOutFrame({
      srcW: project.width || 1280,
      srcH: project.height || 720,
      outW: refOutW,
      outH: refOutH,
      focusX: autoEditFrame.stageFocusX,
      focusY: autoEditFrame.stageFocusY,
      videoZoom: baseVideoZoom,
    });
    return {
      position: 'absolute',
      width: `${(frame.dispW / refOutW) * 100}%`,
      height: `${(frame.dispH / refOutH) * 100}%`,
      maxWidth: 'none',
      maxHeight: 'none',
      left: `${(frame.left / refOutW) * 100}%`,
      top: `${(frame.top / refOutH) * 100}%`,
      objectFit: 'fill',
    };
  }, [
    effectiveCropMode,
    baseVideoZoom,
    stageAR,
    project.width,
    project.height,
    autoEditFrame.stageFocusX,
    autoEditFrame.stageFocusY,
  ]);
  const videoTransformInput = {
    videoRotation: clip.videoRotation,
    videoFlipH: clip.videoFlipH,
    videoFlipV: clip.videoFlipV,
  };
  const videoOpacityVal = normalizeVideoOpacity(clip.videoOpacity);
  const stageTransformParts: string[] = [];
  const combinedTranslateX = autoEditFrame.transitionGlitchX + effectLayerStack.shakeX;
  const combinedTranslateY = effectLayerStack.shakeY;
  if (Math.abs(combinedTranslateX) > 0.2 || Math.abs(combinedTranslateY) > 0.2) {
    stageTransformParts.push(
      `translate(${combinedTranslateX.toFixed(1)}px, ${combinedTranslateY.toFixed(1)}px)`
    );
  }
  if (Math.abs(combinedStageScale - 1) > 0.002) {
    stageTransformParts.push(`scale(${combinedStageScale})`);
  }
  stageTransformParts.push(...buildVideoLayerTransformCssParts(videoTransformInput));
  const skullStageWrapFilter =
    isSkullEnding && skullFrame.cssBlurPx > 0.15
      ? `blur(${skullFrame.cssBlurPx.toFixed(2)}px)`
      : undefined;
  const skullStageWrapTransform =
    isSkullEnding && skullFrame.verticalBlurStrength > 0.02
      ? `scale(${(1 + skullFrame.verticalBlurStrength * 0.02).toFixed(4)}, ${skullFrame.verticalStretch.toFixed(4)})`
      : undefined;
  const stageTransformOrigin =
    isSkullEnding || hasCenteredVideoTransform(videoTransformInput)
      ? '50% 50%'
      : `${Math.round(autoEditFrame.stageFocusX * 100)}% ${Math.round(autoEditFrame.stageFocusY * 100)}%`;
  // Never trigger camera shake during white exposure flashes or in phonk-skull style unless impactShake is explicitly toggled on
  const shakeAllowed = clip.aiEditStyle !== 'phonk-skull' || Boolean(clip.impactShake);
  const stageShakeActive =
    !autoEditFrame.unchangedHold &&
    shakeAllowed &&
    !isWhiteFlashNow &&
    (Boolean(clip.impactShake && activePulseIdx >= 0) || autoEditFrame.shakeActive);

  const drawMirroredCanvases = () => {
    const vid = videoRef.current;
    if (!vid || vid.readyState < 2 || vid.videoWidth === 0 || vid.videoHeight === 0) return;

    const bgCanvas = bgCanvasRef.current;
    if (bgCanvas && (effectiveCropMode === 'fit' || (effectiveCropMode === 'split' && splitUsesBlurredMatte))) {
      const targetW = previewQuality === '1080p' ? 240 : previewQuality === '720p' ? 120 : 160;
      const targetH = Math.max(60, Math.round(targetW / Math.max(0.25, stageAR)));
      if (bgCanvas.width !== targetW || bgCanvas.height !== targetH) {
        bgCanvas.width = targetW;
        bgCanvas.height = targetH;
      }
      const ctx = bgCanvas.getContext('2d');
      if (ctx) {
        const srcAR = vid.videoWidth / vid.videoHeight;
        let sx = 0;
        let sy = 0;
        let sw = vid.videoWidth;
        let sh = vid.videoHeight;
        if (srcAR > stageAR) {
          sw = vid.videoHeight * stageAR;
          sx = (vid.videoWidth - sw) / 2;
        } else {
          sh = vid.videoWidth / stageAR;
          sy = (vid.videoHeight - sh) / 2;
        }
        try {
          ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, targetW, targetH);
        } catch {
          // Ignore transient frame decode
        }
      }
    }

    const bottomCanvas = bottomCanvasRef.current;
    if (bottomCanvas && effectiveCropMode === 'split' && !secondaryProject) {
      const dpr =
        previewQuality === '720p'
          ? 1
          : previewQuality === '1080p'
          ? Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1))
          : Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(2, Math.round(stageSize.width * (splitGeom.gameplayContent.w / splitStageW) * dpr));
      const targetH = Math.max(2, Math.round(stageSize.height * (splitGeom.gameplayContent.h / splitStageH) * dpr));
      if (bottomCanvas.width !== targetW || bottomCanvas.height !== targetH) {
        bottomCanvas.width = targetW;
        bottomCanvas.height = targetH;
      }
      const ctx = bottomCanvas.getContext('2d');
      if (ctx) {
        const { cropX, cropY, cropW, cropH } = computeSplitCropRect(
          vid.videoWidth,
          vid.videoHeight,
          gameplayPaneAR,
          autoEditFrame.bottomCrop
        );
        try {
          ctx.drawImage(vid, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
        } catch {
          // Ignore transient frame decode
        }
      }
    }
  };
  mirrorDrawFnRef.current = drawMirroredCanvases;

  // Keep mirrored canvases synced while paused, scrubbing, resizing, or switching split/fit modes
  useEffect(() => {
    drawMirroredCanvases();
  }, [
    liveTime,
    videoReady,
    effectiveCropMode,
    splitRatio,
    splitDirection,
    clip.splitSpacing,
    clip.facecamSize,
    clip.mainScreenSize,
    clip.mainScreenFit,
    clip.mainScreenY,
    stageAR,
    gameplayPaneAR,
    stageSize.width,
    stageSize.height,
    autoEditFrame.bottomCrop,
    secondaryProject?.id,
    previewQuality,
  ]);

  const handlePrimaryLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const pending = pendingRestoreSeekRef.current;
    pendingRestoreSeekRef.current = null;
    const initSeek = pending
      ? Math.max(clip.startTime, Math.min(clip.endTime, pending.time))
      : clip.startTime <= 0.01 && project.duration > 0.2
      ? 0.02
      : clip.startTime;
    if (Math.abs(vid.currentTime - initSeek) > 0.05) {
      vid.currentTime = initSeek;
    }
    if (bottomVideoRef.current) {
      const bt = computeBottomTargetTime(initSeek);
      if (Math.abs(bottomVideoRef.current.currentTime - bt) > 0.08) {
        bottomVideoRef.current.currentTime = bt;
      }
    }
    prevPlayheadTimeRef.current = initSeek - 0.04;
    setLiveTime(pending ? initSeek : clip.startTime);
    setVideoError(null);
    if (vid.readyState >= 2) {
      setVideoReady(true);
      setIsBuffering(false);
      isBufferingRef.current = false;
      setLoadingDetail(null);
      drawMirroredCanvases();
    }
    if (pending?.resume) {
      vid.play().catch(() => undefined);
    }
  };

  const markPrimaryVideoReady = () => {
    const vid = videoRef.current;
    if (vid && vid.readyState >= 2) {
      setVideoReady(true);
      if (vid.readyState >= 3) {
        isBufferingRef.current = false;
        setIsBuffering(false);
      }
      setLoadingDetail(null);
      setVideoError(null);
      drawMirroredCanvases();
    }
  };

  const hasSplitLayout = clip.cropMode === 'split' || effectiveCropMode === 'split';

  const audioWaveformBars = useMemo(() => {
    const count = 96;
    const totalDur = Math.max(0.1, project.duration);
    const seedOffset = clip.id
      .split('')
      .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 1), 0);
    return Array.from({ length: count }, (_, idx) => {
      const t = (idx / Math.max(1, count - 1)) * totalDur;
      const base =
        0.34 +
        0.28 * Math.sin(idx * 0.42 + seedOffset * 0.03) +
        0.2 * Math.cos(idx * 0.91 - seedOffset * 0.02) +
        0.14 * Math.sin(idx * 1.7 + 0.8);
      const nearCue = Array.isArray(clip.sfxCues)
        ? clip.sfxCues.some((c) => Math.abs(c.time - t) < totalDur / count)
        : false;
      const pct = Math.max(18, Math.min(96, Math.round((nearCue ? base + 0.3 : base) * 100)));
      return { idx, pct, t };
    });
  }, [clip.id, clip.sfxCues, project.duration]);

  const timelineTicks = useMemo(() => {
    const total = Math.max(1, project.duration);
    const tickCount = Math.max(5, Math.round(5 * timelineZoom));
    return Array.from({ length: tickCount + 1 }, (_, i) => {
      const ratio = i / tickCount;
      return {
        pct: ratio * 100,
        label: formatTimecode(ratio * total),
      };
    });
  }, [project.duration, timelineZoom]);

  const syncHorizontalTimelineScroll = (source: HTMLDivElement | null) => {
    if (!source || scrollSyncLockRef.current) return;
    scrollSyncLockRef.current = true;
    const x = source.scrollLeft;
    [
      rulerScrollRef.current,
      videoScrollRef.current,
      overlayScrollRef.current,
      audioScrollRef.current,
    ].forEach((el) => {
      if (el && el !== source && Math.abs(el.scrollLeft - x) > 1) {
        el.scrollLeft = x;
      }
    });
    window.requestAnimationFrame(() => {
      scrollSyncLockRef.current = false;
    });
  };

  const canSplitClipHere = Boolean(
    timelineActions?.onSplitAtPlayhead &&
      liveTime > clip.startTime + 1.0 &&
      liveTime < clip.endTime - 1.0
  );

  const previewStage = (
    <div
      className={
        stageFullscreen
          ? 'fixed inset-0 z-50 bg-black/95 p-4 flex flex-col'
          : 'relative w-full flex-1 min-h-0 flex flex-col'
      }
    >
      {isRegeneratingAi && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-50 rounded-2xl bg-black/85 backdrop-blur-md border border-violet-400/30 flex flex-col items-center justify-center gap-4 px-6 text-center shadow-2xl"
        >
          <div className="relative flex items-center justify-center w-16 h-16">
            <span className="absolute inset-0 rounded-full border-4 border-white/20 border-t-violet-400 animate-spin" />
            <Sparkles className="w-6 h-6 text-violet-300" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-sm">
            <p className="text-base sm:text-lg font-display font-bold text-white">
              Regenerating All AI Effects...
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">
              Listening to audio, syncing word-by-word subtitles, writing white-label hook banner, and placing Auto SFX.
            </p>
          </div>
        </div>
      )}

      {/* PREVIEW STAGE CARD (Video Canvas + Top Aspect Ratio Bar + Transport Bar) */}
      <div className="w-full flex-1 min-h-0 flex flex-col rounded-2xl border border-[#24203F] bg-[#0D0B1B] overflow-hidden shadow-xl shadow-black/45">
        <div className="relative w-full flex-1 min-h-[200px] flex flex-col sm:flex-row items-center justify-center bg-[radial-gradient(circle_at_50%_40%,rgba(124,58,237,0.12),rgba(7,6,16,0.98)_70%)] p-2 sm:p-3 overflow-hidden">
          {/* Top-right Quick Aspect Ratio & Canvas Zoom Selector */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="mb-2 self-end sm:mb-0 sm:absolute sm:top-2.5 sm:right-2.5 z-20 flex items-center gap-1 rounded-xl border border-[#2C274E] bg-[#121024]/90 backdrop-blur-md p-1 shadow-lg shadow-black/40 shrink-0"
          >
            {(['9:16', '1:1', '16:9'] as AspectRatio[]).map((ar) => (
              <button
                key={ar}
                type="button"
                onClick={() => onUpdateClip({ aspectRatio: ar })}
                className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                  clip.aspectRatio === ar
                    ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm shadow-violet-950/60'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-[#1B1836]'
                }`}
              >
                {ar}
              </button>
            ))}
            <span className="h-4 w-px bg-[#2C274E] mx-0.5" aria-hidden="true" />
            <select
              aria-label="Preview canvas zoom"
              value={previewZoom}
              onChange={(e) =>
                setPreviewZoom(e.target.value as 'fit' | '0.75' | '1' | '1.25')
              }
              className="px-1.5 py-1 rounded-lg bg-[#181530] border border-[#2E2950] text-[11px] font-mono text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
            >
              <option value="fit">Fit</option>
              <option value="0.75">75%</option>
              <option value="1">100%</option>
              <option value="1.25">125%</option>
            </select>
          </div>

          <div
            ref={stageBoxRef}
            data-preview-quality={previewQuality}
            onClick={togglePlay}
            style={
              previewZoom !== 'fit'
                ? { transform: `scale(${previewZoom})`, transformOrigin: 'center center' }
                : undefined
            }
            className={`relative ${stageBoxClass} rounded-xl overflow-hidden bg-black border border-violet-400/50 ring-1 ring-violet-500/20 shadow-[0_18px_50px_rgba(0,0,0,0.65)] cursor-pointer select-none group transition-transform duration-150`}
          >
            {/* Subtle Corner Framing Dots matching Studio Reference */}
            <span aria-hidden="true" className="pointer-events-none absolute top-1 left-1 z-[38] w-1.5 h-1.5 rounded-full bg-white/90 shadow-xs" />
            <span aria-hidden="true" className="pointer-events-none absolute top-1 right-1 z-[38] w-1.5 h-1.5 rounded-full bg-white/90 shadow-xs" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1 left-1 z-[38] w-1.5 h-1.5 rounded-full bg-white/90 shadow-xs" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1 right-1 z-[38] w-1.5 h-1.5 rounded-full bg-white/90 shadow-xs" />
          {/* Scene Content Wrapper (video + captions + graphics; receives Stage 2 vertical motion blur & stretch together) */}
          <div
            style={{
              filter: skullStageWrapFilter,
              transform: skullStageWrapTransform,
              transformOrigin: '50% 50%',
            }}
            className="absolute inset-0 z-10"
          >
          {/* Video Layer (Fill, Fit, or Top/Bottom Reaction Split) */}
          <div
            style={{
              filter: stageVideoFilter,
              opacity: effectiveTrackVis.video ? videoOpacityVal : 0,
              transform: stageTransformParts.length > 0 ? stageTransformParts.join(' ') : undefined,
              transformOrigin: stageTransformOrigin,
            }}
            className={`absolute inset-0 ${
              isSkullEnding ? '' : 'transition-[filter,opacity] duration-150'
            } ${stageShakeActive ? 'animate-klip-impact-shake' : ''}`}
          >
            <div className="relative w-full h-full bg-black">
              {(effectiveCropMode === 'fit' ||
                (effectiveCropMode === 'split' && splitUsesBlurredMatte)) && (
                <canvas
                  ref={bgCanvasRef}
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-75 pointer-events-none"
                />
              )}

              {/* Gameplay / Secondary Pane (Zero-latency canvas mirror for self-split; <video> only for secondary source project) */}
              {hasSplitLayout && (
                <div
                  className="absolute overflow-hidden bg-black transition-all duration-150"
                  style={
                    effectiveCropMode !== 'split'
                      ? { width: 0, height: 0, opacity: 0, pointerEvents: 'none' }
                      : {
                          left: `${(splitGeom.gameplayContent.x / splitStageW) * 100}%`,
                          top: `${(splitGeom.gameplayContent.y / splitStageH) * 100}%`,
                          width: `${(splitGeom.gameplayContent.w / splitStageW) * 100}%`,
                          height: `${(splitGeom.gameplayContent.h / splitStageH) * 100}%`,
                          boxShadow: mainScreenShrunkOrContained
                            ? '0 12px 32px rgba(0,0,0,0.45)'
                            : undefined,
                        }
                  }
                >
                  {secondaryProject ? (
                    <video
                      ref={bottomVideoRef}
                      src={bottomVideoSrc}
                      muted
                      playsInline
                      preload="auto"
                      aria-hidden="true"
                      onLoadedMetadata={() => {
                        if (bottomVideoRef.current) {
                          bottomVideoRef.current.currentTime = computeBottomTargetTime(clip.startTime);
                        }
                      }}
                      style={computeSplitVideoStyle(
                        secondaryProject.width,
                        secondaryProject.height,
                        gameplayPaneAR,
                        autoEditFrame.bottomCrop
                      )}
                    />
                  ) : (
                    <canvas
                      ref={bottomCanvasRef}
                      aria-hidden="true"
                      className="w-full h-full block pointer-events-none"
                    />
                  )}
                </div>
              )}

              {/* Facecam / Primary Video Pane (single HTTP stream + decoder across split/fill/fit) */}
              <div
                className="overflow-hidden bg-black transition-all duration-150"
                style={
                  effectiveCropMode === 'split'
                    ? {
                        position: 'absolute',
                        zIndex: 10,
                        left: `${(splitGeom.facecamContent.x / splitStageW) * 100}%`,
                        top: `${(splitGeom.facecamContent.y / splitStageH) * 100}%`,
                        width: `${(splitGeom.facecamContent.w / splitStageW) * 100}%`,
                        height: `${(splitGeom.facecamContent.h / splitStageH) * 100}%`,
                        borderRadius: splitGeom.isCircle
                          ? '50%'
                          : `${Math.round(
                              ((clip.facecamCornerRadius ?? 0) * Math.max(160, stageSize.width)) /
                                1080
                            )}px`,
                        border:
                          (clip.facecamBorderWidth ?? 0) > 0
                            ? `${Math.max(
                                1,
                                Math.round(
                                  ((clip.facecamBorderWidth ?? 0) * Math.max(160, stageSize.width)) /
                                    1080
                                )
                              )}px solid ${clip.facecamBorderColor || '#ffffff'}`
                            : undefined,
                        boxShadow: splitGeom.isCircle
                          ? '0 10px 30px rgba(0,0,0,0.45)'
                          : undefined,
                        boxSizing: 'border-box',
                      }
                    : {
                        position: 'relative',
                        width: '100%',
                        height: '100%',
                      }
                }
              >
                <video
                  ref={videoRef}
                  src={videoSrc}
                  muted={isMuted}
                  playsInline
                  preload="auto"
                  onLoadedMetadata={handlePrimaryLoadedMetadata}
                  onLoadedData={() => {
                    setVideoReady(true);
                    setIsBuffering(false);
                    isBufferingRef.current = false;
                    setLoadingDetail(null);
                    setVideoError(null);
                    drawMirroredCanvases();
                  }}
                  onCanPlay={() => {
                    setVideoReady(true);
                    setIsBuffering(false);
                    isBufferingRef.current = false;
                    setLoadingDetail(null);
                    setVideoError(null);
                    drawMirroredCanvases();
                  }}
                  onCanPlayThrough={() => {
                    setVideoReady(true);
                    setIsBuffering(false);
                    isBufferingRef.current = false;
                    setLoadingDetail(null);
                    setVideoError(null);
                  }}
                  onWaiting={() => {
                    if (videoRef.current && !videoRef.current.paused) {
                      waitingSinceRef.current ??= performance.now();
                      if (videoRef.current.readyState < 2) {
                        isBufferingRef.current = true;
                        setIsBuffering(true);
                      }
                    }
                  }}
                  onStalled={() => {
                    if (isPlaying && (videoRef.current?.readyState ?? 0) < 2) {
                      waitingSinceRef.current ??= performance.now();
                      isBufferingRef.current = true;
                      setIsBuffering(true);
                    }
                  }}
                  onProgress={markPrimaryVideoReady}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => {
                    waitingSinceRef.current = null;
                    isBufferingRef.current = false;
                    setIsBuffering(false);
                    setIsPlaying(false);
                  }}
                  onPlaying={() => {
                    setIsPlaying(true);
                    waitingSinceRef.current = null;
                    isBufferingRef.current = false;
                    setIsBuffering(false);
                    setVideoReady(true);
                    setLoadingDetail(null);
                    setVideoError(null);
                    drawMirroredCanvases();
                  }}
                  onSeeked={() => {
                    waitingSinceRef.current = null;
                    isBufferingRef.current = false;
                    setIsBuffering(false);
                    markPrimaryVideoReady();
                  }}
                  onError={handleVideoElementError}
                  onTimeUpdate={() => {
                    const vid = videoRef.current;
                    if (!vid) return;
                    if (vid.readyState >= 2) {
                      setVideoReady(true);
                      setLoadingDetail(null);
                    }
                    if (vid.readyState >= 2) {
                      waitingSinceRef.current = null;
                      isBufferingRef.current = false;
                      setIsBuffering(false);
                    }
                    if (vid.paused) {
                      setLiveTime(vid.currentTime);
                      onTimeUpdate(vid.currentTime);
                    }
                    drawMirroredCanvases();
                  }}
                  onEnded={() => {
                    isBufferingRef.current = false;
                    setIsBuffering(false);
                    setIsPlaying(false);
                  }}
                  className={
                    effectiveCropMode === 'split' || fillZoomOutStyle
                      ? undefined
                      : `relative z-10 w-full h-full ${
                          effectiveCropMode === 'fill' ? 'object-cover' : 'object-contain'
                        }`
                  }
                  style={
                    effectiveCropMode === 'split'
                      ? computeSplitVideoStyle(
                          project.width,
                          project.height,
                          facecamPaneAR,
                          liveFacecamCrop
                        )
                      : fillZoomOutStyle
                      ? fillZoomOutStyle
                      : effectiveCropMode === 'fill'
                      ? {
                          objectPosition: `${Math.round(autoEditFrame.stageFocusX * 100)}% ${Math.round(autoEditFrame.stageFocusY * 100)}%`,
                        }
                      : effectiveCropMode === 'fit' && Math.abs(baseVideoZoom - 1) > 0.002
                      ? {
                          transform: `scale(${baseVideoZoom.toFixed(4)})`,
                          transformOrigin: `${Math.round(autoEditFrame.stageFocusX * 100)}% ${Math.round(autoEditFrame.stageFocusY * 100)}%`,
                        }
                      : undefined
                  }
                />
              </div>

              {/* Divider Line */}
              {effectiveCropMode === 'split' &&
                clip.splitDivider !== false &&
                splitGeom.divider && (
                  <div
                    aria-hidden="true"
                    style={{
                      left: `${(splitGeom.divider.x / splitStageW) * 100}%`,
                      top: `${(splitGeom.divider.y / splitStageH) * 100}%`,
                      width: `${(splitGeom.divider.w / splitStageW) * 100}%`,
                      height: `${(splitGeom.divider.h / splitStageH) * 100}%`,
                    }}
                    className="absolute bg-[#090D11]/95 pointer-events-none z-20"
                  />
                )}
            </div>

          </div>

          {/* Cue-Synced Yellow-Green / Red-Blue / Color / White Flash Overlay */}
          {!autoEditFrame.unchangedHold && activeCueFlash && !isEndingFxActive && (
            <div
              key={`cue_flash_${activeCueFlash.id}_${activeCueFlash.flashColor}`}
              aria-hidden="true"
              style={{
                background: resolveFlashRadialBg(activeCueFlash.flashColor, activePulseIdx),
              }}
              className="absolute inset-0 z-15 pointer-events-none mix-blend-screen animate-klip-rage-flash"
            />
          )}

          {/* AI Auto-Edit Transition Flash Overlay */}
          {!autoEditFrame.unchangedHold &&
            !activeCueFlash &&
            autoEditFrame.transitionFlashColor &&
            autoEditFrame.transitionFlashAlpha > 0.02 &&
            !isEndingFxActive && (
              <div
                aria-hidden="true"
                style={{
                  opacity: autoEditFrame.transitionFlashAlpha,
                  background: resolveFlashRadialBg(autoEditFrame.transitionFlashColor, activePulseIdx),
                }}
                className="absolute inset-0 z-15 pointer-events-none mix-blend-screen"
              />
            )}

          {/* AI Auto-Edit Black Transition Fade Overlay */}
          {autoEditFrame.transitionFadeOpacity > 0.02 && (
            <div
              aria-hidden="true"
              style={{ opacity: autoEditFrame.transitionFadeOpacity }}
              className="absolute inset-0 z-16 bg-black pointer-events-none"
            />
          )}

          {/* Rage / Impact Flash Overlay (Auto Color Cycle, Yellow-Green, Red-Blue, Yellow, Green, Red, Blue, White) */}
          {!autoEditFrame.unchangedHold &&
            !activeCueFlash &&
            !autoEditFrame.transitionFlashColor &&
            clip.impactFlash &&
            activePulseIdx >= 0 &&
            !isEndingFxActive && (
            <div
              key={`flash_${activePulseIdx}_${clip.impactFlashMode || 'auto'}`}
              aria-hidden="true"
              style={{
                background: resolveFlashRadialBg(clip.impactFlashMode || 'auto', activePulseIdx),
              }}
              className="absolute inset-0 z-15 pointer-events-none mix-blend-screen animate-klip-rage-flash"
            />
          )}

          {/* Stacked Effect Layer Overlays (independent, non-overwriting) */}
          {effectLayerStack.overlays.map((ov) => (
            <div
              key={ov.id}
              aria-hidden="true"
              style={{
                opacity: ov.opacity,
                background: ov.background,
                mixBlendMode: ov.mixBlendMode || 'normal',
              }}
              className="absolute inset-0 z-14 pointer-events-none"
            />
          ))}

          {/* Ending tint wash + vignette + flash + vertical motion blur streaks */}
          {isEndingFxActive && (
            <>
              <div
                aria-hidden="true"
                style={
                  clip.endingEffect === 'skull'
                    ? skullVariant === 'crimson-rage'
                      ? {
                          background:
                            'radial-gradient(circle at 50% 46%, rgba(239,68,68,0.12) 0%, rgba(55,6,10,0.44) 55%, rgba(8,0,2,0.72) 96%)',
                        }
                      : skullVariant === 'gta-police'
                      ? {
                          background:
                            'radial-gradient(circle at 30% 42%, rgba(239,68,68,0.14) 0%, rgba(10,12,24,0.44) 54%, rgba(2,4,12,0.72) 96%), radial-gradient(circle at 70% 48%, rgba(59,130,246,0.14) 0%, transparent 60%)',
                        }
                      : skullVariant === 'manga-contrast'
                      ? {
                          background:
                            'radial-gradient(circle at 50% 46%, rgba(255,255,255,0.06) 0%, rgba(4,4,6,0.52) 54%, rgba(0,0,0,0.82) 96%)',
                        }
                      : {
                          background:
                            'radial-gradient(circle at 50% 46%, rgba(255,255,255,0.03) 0%, rgba(10,12,16,0.28) 56%, rgba(0,0,0,0.58) 96%)',
                        }
                    : clip.endingEffect === 'wasted'
                    ? {
                        background:
                          'radial-gradient(circle at 50% 50%, rgba(239,68,68,0.16) 0%, rgba(42,8,8,0.52) 85%)',
                      }
                    : {
                        background:
                          'radial-gradient(circle at 50% 44%, rgba(251,191,36,0.22) 0%, rgba(10,42,51,0.45) 42%, rgba(4,16,24,0.68) 95%)',
                      }
                }
                className="absolute inset-0 z-15 pointer-events-none"
              />
              {isSkullEnding && skullFrame.verticalBlurStrength > 0.03 && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: skullFrame.verticalBlurStrength * 0.42,
                    background:
                      'repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.02) 4px, transparent 12px, rgba(255,255,255,0.08) 18px)',
                  }}
                  className="absolute inset-0 z-15 pointer-events-none mix-blend-screen"
                />
              )}
            </>
          )}

          {/* Cinematic Neon Dual-Line Smoky Orange/Red Atmosphere + Floating Ember Particles */}
          {effectiveTrackVis.captions &&
            clip.captionAnimation === 'cinematic-neon' &&
            (clip.captionStyle !== 'none' || clip.captions.length > 0) &&
            (() => {
              const cnCfg = resolveNeonOutlineConfig(clip.neonOutlineConfig, 'cinematic-neon');
              if (!cnCfg.cinematicBackdrop) return null;
              const bInt = Math.max(0.2, Math.min(1.0, cnCfg.backdropIntensity));
              const embers = [
                { left: '12%', bottom: '14%', size: 3, delay: '0s', dur: '4.1s', color: '#fb923c' },
                { left: '22%', bottom: '28%', size: 2.5, delay: '1.1s', dur: '3.6s', color: '#f97316' },
                { left: '34%', bottom: '18%', size: 3.5, delay: '0.5s', dur: '4.8s', color: '#ef4444' },
                { left: '46%', bottom: '24%', size: 2, delay: '1.9s', dur: '3.9s', color: '#fdba74' },
                { left: '58%', bottom: '12%', size: 3, delay: '0.8s', dur: '4.4s', color: '#f97316' },
                { left: '68%', bottom: '32%', size: 2.5, delay: '2.2s', dur: '3.7s', color: '#fb923c' },
                { left: '79%', bottom: '20%', size: 3.5, delay: '0.3s', dur: '4.6s', color: '#dc2626' },
                { left: '88%', bottom: '16%', size: 2, delay: '1.5s', dur: '4.0s', color: '#fed7aa' },
                { left: '18%', bottom: '58%', size: 2.5, delay: '2.5s', dur: '4.3s', color: '#f97316' },
                { left: '42%', bottom: '62%', size: 3, delay: '1.3s', dur: '4.7s', color: '#ef4444' },
                { left: '72%', bottom: '54%', size: 2.5, delay: '0.7s', dur: '3.8s', color: '#fb923c' },
                { left: '84%', bottom: '64%', size: 3, delay: '2.0s', dur: '4.5s', color: '#fdba74' },
              ];
              return (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 z-17 pointer-events-none overflow-hidden"
                >
                  {/* Dark cinematic vignette + warm orange/crimson smoky backdrop */}
                  <div
                    style={{
                      opacity: bInt,
                      background:
                        'radial-gradient(ellipse at 50% 50%, rgba(16,6,4,0.38) 0%, rgba(12,4,3,0.68) 58%, rgba(4,2,2,0.88) 100%)',
                    }}
                    className="absolute inset-0"
                  />
                  <div
                    style={{
                      opacity: bInt * 0.85,
                      background:
                        'radial-gradient(circle at 24% 68%, rgba(234,88,12,0.28) 0%, rgba(185,28,28,0.16) 38%, transparent 72%), radial-gradient(circle at 76% 34%, rgba(220,38,38,0.24) 0%, rgba(249,115,22,0.14) 36%, transparent 70%)',
                    }}
                    className="absolute -inset-4 animate-klip-smoke-drift"
                  />
                  {/* Floating ember particles */}
                  {embers.map((em, idx) => (
                    <span
                      key={idx}
                      style={{
                        left: em.left,
                        bottom: em.bottom,
                        width: `${em.size}px`,
                        height: `${em.size}px`,
                        backgroundColor: em.color,
                        boxShadow: `0 0 ${em.size * 3}px ${em.color}`,
                        animationDelay: em.delay,
                        animationDuration: em.dur,
                      }}
                      className="absolute rounded-full animate-klip-ember-float opacity-0"
                    />
                  ))}
                </div>
              );
            })()}

          {/* Top Hook Banner (Gaming Mode — Static or Animated) */}
          {effectiveTrackVis.overlay && (() => {
            const ghb = resolveGamingHookBannerConfig(clip.gamingHookBanner);
            if (!ghb.enabled || !ghb.text.trim()) return null;
            const clipDur = Math.max(0.2, clip.endTime - clip.startTime);
            const relTime = Math.max(0, liveTime - clip.startTime);
            const metrics = computeGamingHookBannerMetrics({
              width: stageSize.width,
              height: stageSize.height,
              cfg: ghb,
            });
            if (metrics.lines.length === 0) return null;

            const frame = evaluateGamingHookBannerFrame({
              cfg: ghb,
              relTime,
              clipDurationSec: clipDur,
              bannerH: metrics.bannerH,
            });
            if (!frame.visible) return null;

            const fontWeightNum =
              ghb.fontWeight === 'extrabold' ? 800 : ghb.fontWeight === 'bold' ? 700 : 600;
            const justifyClass =
              ghb.textAlign === 'left'
                ? 'items-start text-left'
                : ghb.textAlign === 'right'
                ? 'items-end text-right'
                : 'items-center text-center';
            const textOrigin =
              ghb.textAlign === 'left'
                ? 'left center'
                : ghb.textAlign === 'right'
                ? 'right center'
                : 'center center';

            const bannerTransform =
              frame.bannerOffsetY !== 0 || frame.bannerScaleX !== 1 || frame.bannerScaleY !== 1
                ? `translate3d(0, ${frame.bannerOffsetY.toFixed(2)}px, 0) scale(${frame.bannerScaleX.toFixed(4)}, ${frame.bannerScaleY.toFixed(4)})`
                : undefined;
            const bannerClipPath =
              frame.wipeFraction < 0.999
                ? `inset(0 ${((1 - frame.wipeFraction) * 100).toFixed(2)}% 0 0)`
                : undefined;
            const textTransform =
              frame.textOffsetY !== 0 || frame.textScale !== 1
                ? `translate3d(0, ${frame.textOffsetY.toFixed(2)}px, 0) scale(${frame.textScale.toFixed(4)})`
                : undefined;

            const stageW = stageSize.width || 290;
            const xShiftPx = (stageW * ghb.xPct) / 100;
            const textWipeClip =
              ghb.animation === 'wipe-reveal' && frame.wipeFraction < 0.999
                ? `inset(0 ${((1 - frame.wipeFraction) * 100).toFixed(2)}% 0 0)`
                : undefined;
            const textWrapTransform =
              frame.bannerOffsetY !== 0
                ? `translate3d(0, ${frame.bannerOffsetY.toFixed(2)}px, 0)`
                : undefined;

            return (
              <React.Fragment>
                <div
                  aria-hidden="true"
                  style={{
                    left: `${metrics.bannerX}px`,
                    top: `${metrics.bannerY}px`,
                    width: `${metrics.bannerW}px`,
                    height: `${metrics.bannerH}px`,
                    backgroundColor: ghb.backgroundColor,
                    opacity: frame.bannerOpacity,
                    transform: bannerTransform,
                    transformOrigin: 'center center',
                    clipPath: bannerClipPath,
                  }}
                  className="absolute z-30 pointer-events-none select-none"
                />
                <div
                  aria-hidden="true"
                  style={{
                    left: `${xShiftPx}px`,
                    top: `${metrics.bannerY}px`,
                    width: `${stageW}px`,
                    height: `${metrics.bannerH}px`,
                    paddingLeft: `${metrics.padX}px`,
                    paddingRight: `${metrics.padX}px`,
                    transform: textWrapTransform,
                  }}
                  className={`absolute z-30 pointer-events-none select-none flex flex-col justify-center overflow-visible ${justifyClass}`}
                >
                  <div
                    style={{
                      opacity: frame.textOpacity,
                      transform: textTransform,
                      transformOrigin: textOrigin,
                      clipPath: textWipeClip,
                      filter:
                        frame.textBlurPx > 0.05
                          ? `blur(${frame.textBlurPx.toFixed(2)}px)`
                          : undefined,
                    }}
                    className={`flex flex-col justify-center w-full shrink-0 ${justifyClass}`}
                  >
                    {metrics.lines.map((line, li) => (
                      <span
                        key={li}
                        style={{
                          fontFamily: `"${ghb.fontFamily}", sans-serif`,
                          fontWeight: fontWeightNum,
                          fontSize: `${metrics.fontPx}px`,
                          lineHeight: ghb.lineSpacing,
                          letterSpacing: `${ghb.letterSpacing}em`,
                          marginRight:
                            ghb.textAlign === 'center' && metrics.letterSpacingPx > 0
                              ? `-${metrics.letterSpacingPx}px`
                              : undefined,
                          color: ghb.textColor,
                          fontSynthesis: 'none',
                        }}
                        className="block whitespace-nowrap shrink-0"
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                </div>
              </React.Fragment>
            );
          })()}

          {/* Pinned Tag (e.g. GTA 6 / Topic Label) */}
          {effectiveTrackVis.overlay && clip.pinnedTag && clip.pinnedTag.trim() && (
            <div className="absolute inset-x-0 bottom-[5.5%] z-20 flex justify-center pointer-events-none px-3">
              <span
                style={{ fontSize: `${Math.max(8, overlayMetrics.pinnedTagFontPx / 1.362).toFixed(2)}px` }}
                className="font-['Noto_Sans',sans-serif] font-bold tracking-wide text-fuchsia-400 uppercase [text-shadow:0_2px_0_#090D11,0_-1px_0_#090D11,2px_0_0_#090D11,-2px_0_0_#090D11,0_4px_10px_rgba(0,0,0,0.9)]"
              >
                {clip.pinnedTag.trim()}
              </span>
            </div>
          )}

          {/* Watermark / Brand Logo Overlay (Draggable on preview) */}
          {effectiveTrackVis.overlay &&
            clip.watermark?.enabled &&
            ((clip.watermark.type === 'image' && clip.watermark.imageDataUrl) ||
              (clip.watermark.type === 'text' && clip.watermark.text?.trim())) && (() => {
              const wm = clip.watermark!;
              const presetCoords = resolveWatermarkAnchorPct({ position: wm.position });
              const wmX =
                wmDragPos?.x ??
                (typeof wm.x === 'number' ? Math.max(0, Math.min(100, wm.x)) : presetCoords.xPct);
              const wmY =
                wmDragPos?.y ??
                (typeof wm.y === 'number' ? Math.max(0, Math.min(100, wm.y)) : presetCoords.yPct);
              const wmOpacity = Math.max(0.1, Math.min(1, wm.opacity ?? 0.75));
              const wmScale = Math.max(0.2, Math.min(3.5, wm.scale ?? 1));

              const handleWmPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
                e.stopPropagation();
                if (effectiveTrackLocks.overlay) return;
                const stageEl = stageBoxRef.current;
                if (!stageEl) return;
                const stageRect = stageEl.getBoundingClientRect();
                const wmRect = e.currentTarget.getBoundingClientRect();
                const travelX = Math.max(16, stageRect.width - wmRect.width);
                const travelY = Math.max(16, stageRect.height - wmRect.height);
                const startClientX = e.clientX;
                const startClientY = e.clientY;
                const origX = wmX;
                const origY = wmY;
                wmDidDragRef.current = false;
                let latestX = wmX;
                let latestY = wmY;

                const onMove = (ev: PointerEvent) => {
                  const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
                  if (dist > 3) wmDidDragRef.current = true;
                  const dxPct = ((ev.clientX - startClientX) / travelX) * 100;
                  const dyPct = ((ev.clientY - startClientY) / travelY) * 100;
                  latestX = Number(Math.max(0, Math.min(100, origX + dxPct)).toFixed(1));
                  latestY = Number(Math.max(0, Math.min(100, origY + dyPct)).toFixed(1));
                  setWmDragPos({ x: latestX, y: latestY });
                };

                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                  setWmDragPos(null);
                  if (wmDidDragRef.current) {
                    onUpdateClip({
                      watermark: {
                        ...wm,
                        position: 'custom',
                        x: latestX,
                        y: latestY,
                      },
                    });
                  }
                };

                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              };

              return (
                <div
                  onPointerDown={handleWmPointerDown}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!wmDidDragRef.current) {
                      togglePlay();
                    }
                  }}
                  title="Drag to move watermark position"
                  style={{
                    opacity: wmOpacity,
                    left: `${wmX}%`,
                    top: `${wmY}%`,
                    transform: `translate(-${wmX}%, -${wmY}%)`,
                    ...(wm.type === 'image'
                      ? { width: `${Math.min(92, Math.max(4, 18 * wmScale))}%` }
                      : {}),
                  }}
                  className={`absolute z-25 select-none touch-none cursor-grab active:cursor-grabbing ${
                    wmDragPos ? 'ring-1 ring-white/80 rounded' : ''
                  }`}
                >
                  {wm.type === 'image' && wm.imageDataUrl ? (
                    <img
                      src={wm.imageDataUrl}
                      alt=""
                      draggable={false}
                      className="w-full h-auto object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] pointer-events-none"
                    />
                  ) : (
                    <span
                      style={{ fontSize: `${Math.max(6, overlayMetrics.watermarkFontPx).toFixed(2)}px` }}
                      className="font-['Noto_Sans',sans-serif] font-bold tracking-tight text-white whitespace-nowrap [text-shadow:0_1px_4px_rgba(0,0,0,0.9),0_0_2px_rgba(0,0,0,0.95)]"
                    >
                      {wm.text?.trim()}
                    </span>
                  )}
                </div>
              );
            })()}

          {/* Independent Creator Signature / Sign Overlay (separate from captions & watermark) */}
          {effectiveTrackVis.overlay &&
            clip.signature?.enabled &&
            isSignatureVisibleAt(
              clip.signature,
              Math.max(0, relCurrent),
              Math.max(0.5, clip.endTime - clip.startTime)
            ) && (() => {
              const sig = clip.signature!;
              const sigCoords = resolveSignatureCoordsPct(sig);
              const sigX = sigDragPos?.x ?? sigCoords.xPct;
              const sigY = sigDragPos?.y ?? sigCoords.yPct;
              const sigOpacity = Math.max(0.1, Math.min(1, sig.opacity ?? 0.85));
              const sigScale = Math.max(0.2, Math.min(3, sig.scale ?? 1));

              const handleSigPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
                e.stopPropagation();
                if (effectiveTrackLocks.overlay) return;
                const stageEl = stageBoxRef.current;
                if (!stageEl) return;
                const stageRect = stageEl.getBoundingClientRect();
                const elRect = e.currentTarget.getBoundingClientRect();
                const travelX = Math.max(16, stageRect.width - elRect.width);
                const travelY = Math.max(16, stageRect.height - elRect.height);
                const startClientX = e.clientX;
                const startClientY = e.clientY;
                const origX = sigX;
                const origY = sigY;
                sigDidDragRef.current = false;
                let latestX = sigX;
                let latestY = sigY;

                const onMove = (ev: PointerEvent) => {
                  const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
                  if (dist > 3) sigDidDragRef.current = true;
                  const dxPct = ((ev.clientX - startClientX) / travelX) * 100;
                  const dyPct = ((ev.clientY - startClientY) / travelY) * 100;
                  latestX = Number(Math.max(0, Math.min(100, origX + dxPct)).toFixed(1));
                  latestY = Number(Math.max(0, Math.min(100, origY + dyPct)).toFixed(1));
                  setSigDragPos({ x: latestX, y: latestY });
                };

                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                  setSigDragPos(null);
                  if (sigDidDragRef.current) {
                    onUpdateClip({
                      signature: {
                        ...sig,
                        position: 'custom',
                        x: latestX,
                        y: latestY,
                      },
                    });
                  }
                };

                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              };

              return (
                <div
                  onPointerDown={handleSigPointerDown}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!sigDidDragRef.current) {
                      togglePlay();
                    }
                  }}
                  title="Drag to move creator signature"
                  style={{
                    opacity: sigOpacity,
                    left: `${sigX}%`,
                    top: `${sigY}%`,
                    transform: `translate(-${sigX}%, -${sigY}%)`,
                    ...(sig.type === 'image'
                      ? { width: `${Math.min(72, Math.max(6, 22 * sigScale))}%` }
                      : {}),
                  }}
                  className={`absolute z-26 select-none touch-none cursor-grab active:cursor-grabbing ${
                    sigDragPos ? 'ring-1 ring-fuchsia-400/80 rounded' : ''
                  }`}
                >
                  {sig.type === 'image' && sig.imageDataUrl ? (
                    <img
                      src={sig.imageDataUrl}
                      alt=""
                      draggable={false}
                      className="w-full h-auto object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] pointer-events-none"
                    />
                  ) : (
                    <span
                      style={{
                        fontSize: `${Math.max(10, 18 * sigScale * (stageSize.width / 320)).toFixed(1)}px`,
                        color: sig.color || '#FFFFFF',
                      }}
                      className={`${signatureFontClass(sig.fontStyle)} whitespace-nowrap drop-shadow-[0_2px_5px_rgba(0,0,0,0.75)] pointer-events-none`}
                    >
                      {sig.text?.trim()}
                    </span>
                  )}
                </div>
              );
            })()}

          {/* Skull Ending overlay rendered outside blurred scene wrapper below */}

          {effectiveTrackVis.overlay &&
            isEndingFxActive &&
            clip.endingEffect &&
            clip.endingEffect !== 'none' &&
            clip.endingEffect !== 'skull' && (
            <div className="absolute inset-0 z-25 pointer-events-none">
              {clip.endingEmoji && clip.endingEmoji.trim() && (
                <span
                  style={{
                    top: '46%',
                    fontSize: `${Math.max(12, overlayMetrics.endingEmojiFontPx / 1.15).toFixed(2)}px`,
                  }}
                  className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 leading-none animate-klip-bounce drop-shadow-lg"
                >
                  {clip.endingEmoji.trim()}
                </span>
              )}
              <span
                style={{
                  top: clip.endingEmoji && clip.endingEmoji.trim() ? '58%' : '53%',
                  fontSize: `${Math.max(
                    10,
                    (clip.endingEffect === 'tbc'
                      ? overlayMetrics.endingTbcFontPx
                      : overlayMetrics.endingStampFontPx) / 1.107
                  ).toFixed(2)}px`,
                }}
                className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-['Liberation_Serif',serif] font-bold tracking-tight animate-klip-ending-stamp drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] ${
                  clip.endingEffect === 'wasted'
                    ? 'text-red-400 lowercase [text-shadow:0_3px_0_#090D11,0_-2px_0_#090D11,3px_0_0_#090D11,-3px_0_0_#090D11]'
                    : clip.endingEffect === 'tbc'
                    ? 'text-amber-300 uppercase tracking-widest bg-black/75 px-3 py-1 rounded'
                    : 'text-slate-100 lowercase [text-shadow:0_3px_0_#090D11,0_-2px_0_#090D11,3px_0_0_#090D11,-3px_0_0_#090D11]'
                }`}
              >
                {clip.endingEffect === 'wasted'
                  ? 'wasted'
                  : clip.endingEffect === 'tbc'
                  ? 'TO BE CONTINUED'
                  : 'busted'}
              </span>
            </div>
          )}

          {/* AI On-Screen Text Overlay */}
          {effectiveTrackVis.overlay && (() => {
            if (!clip.onScreenTextEnabled || !clip.onScreenTexts?.length) return null;
            const activeItems = clip.onScreenTexts.filter(
              (item) => item.text.trim() && liveTime >= item.start && liveTime <= item.end
            );
            if (activeItems.length === 0) return null;

            const osPos = clip.onScreenTextPosition || 'top';
            const defaultOsY =
              osPos === 'upper-middle' ? 25 : osPos === 'lower-middle' ? 72 : 12;
            const osX =
              osDragPos?.x ??
              (typeof clip.onScreenTextX === 'number'
                ? Math.max(8, Math.min(92, clip.onScreenTextX))
                : 50);
            const osY =
              osDragPos?.y ??
              (typeof clip.onScreenTextY === 'number'
                ? Math.max(5, Math.min(90, clip.onScreenTextY))
                : defaultOsY);

            const osScale = Math.max(
              0.5,
              Math.min(2.5, Number(clip.onScreenTextSize ?? 1) || 1)
            );
            const osBoxW =
              typeof clip.onScreenTextBoxWidth === 'number' &&
              Number.isFinite(clip.onScreenTextBoxWidth) &&
              clip.onScreenTextBoxWidth >= 1
                ? Math.max(1, clip.onScreenTextBoxWidth)
                : 0;
            const osBoxH =
              typeof clip.onScreenTextBoxHeight === 'number' &&
              Number.isFinite(clip.onScreenTextBoxHeight) &&
              clip.onScreenTextBoxHeight >= 1
                ? Math.max(1, clip.onScreenTextBoxHeight)
                : 0;

            const osStyle = normalizeAeStyle(clip.onScreenTextStyle || 'white-box');
            const isOsAeStyle = isAeGlowPreset(osStyle);
            const osAeGlowClass = getAeGlowClass(osStyle);
            const osFallbackGlow = isOsAeStyle || osStyle === 'white-box' || osStyle === 'lime-box' ? '' : 'ae-white-halo-text';
            const osBoxSurfaceClass =
              osStyle === 'white-box'
                ? `bg-white rounded-lg shadow-xl border border-slate-200/80 ${osBoxW === 0 ? 'px-[0.875em]' : ''} ${osBoxH === 0 ? 'py-[0.375em]' : ''}`
                : isOsAeStyle
                ? `${osBoxW === 0 ? 'px-[0.625em]' : ''} ${osBoxH === 0 ? 'py-[0.25em]' : ''}`
                : osStyle === 'bold-white'
                ? ''
                : osStyle === 'lime-box'
                ? `bg-lime-400 rounded-lg shadow-xl ${osBoxW === 0 ? 'px-[0.75em]' : ''} ${osBoxH === 0 ? 'py-[0.375em]' : ''}`
                : osStyle === 'minimal'
                ? `bg-slate-900/75 rounded-md border border-white/15 backdrop-blur-sm ${osBoxW === 0 ? 'px-[0.75em]' : ''} ${osBoxH === 0 ? 'py-[0.25em]' : ''}`
                : `bg-[#090D11]/85 rounded-lg border border-white/15 shadow-xl ${osBoxW === 0 ? 'px-[0.875em]' : ''} ${osBoxH === 0 ? 'py-[0.375em]' : ''}`;
            const osTextStyleClass =
              osStyle === 'white-box'
                ? "text-black font-['Noto_Sans',sans-serif] font-bold tracking-tight"
                : isOsAeStyle
                ? `${osAeGlowClass} font-['Noto_Sans',sans-serif] font-bold tracking-tight`
                : osStyle === 'bold-white'
                ? "text-white font-['Noto_Sans',sans-serif] font-bold tracking-tight [text-shadow:0_2px_10px_rgba(0,0,0,0.95),0_0_4px_rgba(0,0,0,1)]"
                : osStyle === 'lime-box'
                ? "text-[#090D08] font-['Noto_Sans',sans-serif] font-bold tracking-tight"
                : osStyle === 'minimal'
                ? "text-slate-50 font-['Noto_Sans',sans-serif] font-normal tracking-normal"
                : "text-white font-['Noto_Sans',sans-serif] font-bold tracking-tight";

            const osAnim = normalizeAeAnim(clip.onScreenTextAnimation || 'none');
            const osAnimClass =
              osAnim === 'pop'
                ? 'animate-klip-word-pop'
                : osAnim === 'zoom-slam'
                ? 'animate-klip-zoom-slam'
                : osAnim === 'glow'
                ? 'animate-klip-glow-pulse'
                : osAnim === 'ae-glow-drift'
                ? `animate-klip-ae-glow-drift ${osFallbackGlow}`
                : osAnim === 'fade-in'
                ? 'animate-klip-fade-in'
                : osAnim === 'slide-up'
                ? 'animate-klip-slide-up'
                : '';

            const handleOsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
              e.stopPropagation();
              if (effectiveTrackLocks.overlay) return;
              const stageEl = stageBoxRef.current;
              if (!stageEl) return;
              const startClientX = e.clientX;
              const startClientY = e.clientY;
              osDidDragRef.current = false;
              let latestX = osX;
              let latestY = osY;

              const onMove = (ev: PointerEvent) => {
                const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
                if (dist > 3) osDidDragRef.current = true;
                const rect = stageEl.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                latestX = Math.round(
                  Math.max(10, Math.min(90, ((ev.clientX - rect.left) / rect.width) * 100))
                );
                latestY = Math.round(
                  Math.max(5, Math.min(90, ((ev.clientY - rect.top) / rect.height) * 100))
                );
                setOsDragPos({ x: latestX, y: latestY });
              };

              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                setOsDragPos(null);
                if (osDidDragRef.current) {
                  onUpdateClip({
                    onScreenTextX: latestX,
                    onScreenTextY: latestY,
                  });
                }
              };

              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            };

            return (
              <div
                style={{
                  left: `${osX}%`,
                  top: `${osY}%`,
                  transform: 'translate(-50%, -50%)',
                  width: osBoxW > 0 ? 'auto' : '88%',
                }}
                onPointerDown={handleOsPointerDown}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!osDidDragRef.current) {
                    togglePlay();
                  }
                }}
                title="Drag to adjust on-screen text position"
                className={`absolute z-22 flex flex-col items-center gap-1.5 overflow-visible touch-none cursor-grab active:cursor-grabbing ${
                  osDragPos ? 'ring-1 ring-white/80 rounded-lg py-0.5' : ''
                }`}
              >
                {activeItems.map((item) => {
                  let displayText: React.ReactNode = item.text;
                  if (osAnim === 'typewriter') {
                    const tokens = item.text.trim().split(/\s+/).filter(Boolean);
                    const revealWindow = Math.min(1.5, Math.max(0.35, (item.end - item.start) * 0.45));
                    const progress = Math.min(1, Math.max(0, (liveTime - item.start) / revealWindow));
                    const visibleCount = Math.max(1, Math.ceil(progress * tokens.length));
                    displayText = tokens.map((w, wi) => (
                      <React.Fragment key={wi}>
                        <span className={wi < visibleCount ? 'opacity-100' : 'opacity-0'}>{w}</span>
                        {wi < tokens.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    ));
                  } else if (osAnim === 'ae-word-blur') {
                    const tokens = item.text.trim().split(/\s+/).filter(Boolean);
                    const revealWindow = Math.min(1.4, Math.max(0.35, (item.end - item.start) * 0.55));
                    const progress = Math.min(1, Math.max(0, (liveTime - item.start) / revealWindow));
                    const visibleCount = Math.max(1, Math.ceil(progress * tokens.length));
                    displayText = tokens.map((w, wi) => (
                      <React.Fragment key={wi}>
                        <span
                          className={
                            wi < visibleCount
                              ? 'inline-block animate-klip-ae-word-blur'
                              : 'inline-block opacity-0'
                          }
                        >
                          {w}
                        </span>
                        {wi < tokens.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    ));
                  } else if (osAnim === 'ae-crimson-split') {
                    const tokens = item.text.trim().split(/\s+/).filter(Boolean);
                    const splitAt = Math.max(1, Math.ceil(tokens.length * 0.55));
                    const revealWindow = Math.min(1.4, Math.max(0.35, (item.end - item.start) * 0.55));
                    const progress = Math.min(1, Math.max(0, (liveTime - item.start) / revealWindow));
                    const visibleCount = Math.max(1, Math.ceil(progress * tokens.length));
                    const lightOsBox = osStyle === 'white-box' || osStyle === 'lime-box';
                    displayText = tokens.map((w, wi) => (
                      <React.Fragment key={wi}>
                        <span
                          className={
                            wi < visibleCount
                              ? wi >= splitAt
                                ? lightOsBox
                                  ? 'inline-block animate-klip-ae-crimson-split text-red-600'
                                  : 'inline-block animate-klip-ae-crimson-split ae-crimson-accent'
                                : lightOsBox
                                ? 'inline-block animate-klip-ae-word-blur'
                                : 'inline-block animate-klip-ae-word-blur ae-white-halo-text'
                              : 'inline-block opacity-0'
                          }
                        >
                          {w}
                        </span>
                        {wi < tokens.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    ));
                  } else if (osAnim === 'ae-ember-type') {
                    displayText = renderStaggeredAeChars(
                      item.text,
                      osStyle === 'ae-ember-red'
                        ? 'animate-klip-ae-ember-red-type'
                        : 'animate-klip-ae-ember-type',
                      22
                    );
                  } else if (osStyle === 'ae-crimson-halo') {
                    const tokens = item.text.trim().split(/\s+/).filter(Boolean);
                    const splitAt = Math.max(1, Math.ceil(tokens.length * 0.55));
                    displayText = tokens.map((w, wi) => (
                      <React.Fragment key={wi}>
                        <span className={wi >= splitAt ? 'ae-crimson-accent' : undefined}>{w}</span>
                        {wi < tokens.length - 1 ? ' ' : ''}
                      </React.Fragment>
                    ));
                  }

                  const osFontPx = Number(overlayMetrics.onScreenFontPx.toFixed(2));
                  const stageW = stageSize.width || 290;
                  const stageH = stageSize.height || 515.556;
                  const hasCustomOsBox = osBoxW > 0 || osBoxH > 0;
                  const osItemStyle: React.CSSProperties = {
                    fontSize: `${osFontPx}px`,
                    ...(osBoxW > 0
                      ? { width: `${((stageW * osBoxW) / 100).toFixed(1)}px` }
                      : {}),
                    ...(osBoxH > 0
                      ? { height: `${((stageH * osBoxH) / 100).toFixed(1)}px` }
                      : {}),
                  };

                  return (
                    <div
                      key={`${item.id}_${osAnim}`}
                      style={osItemStyle}
                      className={`relative inline-flex flex-col items-center justify-center overflow-visible ${
                        osBoxW === 0 ? 'max-w-full' : ''
                      } ${osAnimClass} ${osBoxSurfaceClass}`}
                    >
                      <span
                        style={
                          hasCustomOsBox
                            ? {
                                width: 'max-content',
                                maxWidth: `${Math.round(stageW * 0.88)}px`,
                              }
                            : undefined
                        }
                        className={`block shrink-0 text-center leading-snug break-words ${osTextStyleClass}`}
                      >
                        {displayText}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Kinetic Caption Overlay */}
          {effectiveTrackVis.captions &&
            activeCaption &&
            !(isEndingFxActive && clip.endingEffect && clip.endingEffect !== 'none' && clip.endingEffect !== 'skull') && (
            <div
              style={{
                ...(captionPosStyle || {}),
                ...(autoEditFrame.captionScaleBoost > 1.01
                  ? {
                      transform: `${captionPosStyle?.transform ? `${captionPosStyle.transform} ` : ''}scale(${autoEditFrame.captionScaleBoost.toFixed(2)})`,
                    }
                  : {}),
              }}
              className={`absolute z-20 flex justify-center pointer-events-none ${capDragPos ? '' : 'transition-transform duration-100'} ${captionPosClass}`}
            >
              <div
                onPointerDown={(e) => {
                  if (e.button !== 0 && e.pointerType === 'mouse') return;
                  e.stopPropagation();
                  onSelectElement?.('caption');
                  if (effectiveTrackLocks.captions) return;
                  const stageEl = stageBoxRef.current;
                  if (!stageEl) return;
                  const startClientX = e.clientX;
                  const startClientY = e.clientY;
                  capDidDragRef.current = false;
                  let latestX = effectiveCapX;
                  let latestY = effectiveCapY;

                  const onMove = (ev: PointerEvent) => {
                    const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY);
                    if (dist > 3) capDidDragRef.current = true;
                    const rect = stageEl.getBoundingClientRect();
                    if (rect.width <= 0 || rect.height <= 0) return;
                    latestX = Math.round(
                      Math.max(5, Math.min(95, ((ev.clientX - rect.left) / rect.width) * 100))
                    );
                    latestY = Math.round(
                      Math.max(5, Math.min(95, ((ev.clientY - rect.top) / rect.height) * 100))
                    );
                    setCapDragPos({ x: latestX, y: latestY });
                  };

                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                    setCapDragPos(null);
                    if (capDidDragRef.current) {
                      onUpdateClip({
                        captionX: latestX,
                        captionY: latestY,
                      });
                    }
                  };

                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                  window.addEventListener('pointercancel', onUp);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!capDidDragRef.current) {
                    togglePlay();
                  }
                }}
                title="Drag to adjust subtitle position"
                style={
                  clip.captionBgEnabled &&
                  clip.captionStyle !== 'clean' &&
                  clip.captionStyle !== 'serif'
                    ? {
                        backgroundColor: `rgba(9, 13, 17, ${Math.max(
                          0.15,
                          Math.min(1, Number(clip.captionBgOpacity ?? 0.72))
                        ).toFixed(2)})`,
                      }
                    : undefined
                }
                className={`max-w-[88%] inline-flex justify-center pointer-events-auto touch-none cursor-grab active:cursor-grabbing ${
                  clip.captionBgEnabled &&
                  clip.captionStyle !== 'clean' &&
                  clip.captionStyle !== 'serif'
                    ? 'rounded-xl px-3 py-1.5 backdrop-blur-sm border border-white/10 shadow-lg'
                    : ''
                } ${
                  capDragPos ? 'ring-1 ring-white/80 rounded-lg py-0.5 px-1' : ''
                }`}
              >
                {renderStyledCaption(activeCaption)}
              </div>
            </div>
          )}

          </div>

          {/* Stage 2 White / Variant Flash (covers entire video + captions + graphics composition) */}
          {isSkullEnding && skullFrame.flashAlpha > 0.015 && (
            <div
              aria-hidden="true"
              style={{
                opacity: Math.min(1, skullFrame.flashAlpha * 0.94),
                background:
                  skullVariant === 'gta-police'
                    ? policeStrobePhaseIsBlue
                      ? 'radial-gradient(circle at 50% 45%, rgba(147,197,253,0.96) 0%, rgba(59,130,246,0.72) 60%, rgba(37,99,235,0.45) 100%)'
                      : 'radial-gradient(circle at 50% 45%, rgba(254,202,202,0.96) 0%, rgba(239,68,68,0.72) 60%, rgba(220,38,38,0.45) 100%)'
                    : skullVariant === 'crimson-rage'
                    ? 'radial-gradient(circle at 50% 45%, rgba(254,226,226,0.98) 0%, rgba(248,113,113,0.74) 60%, rgba(220,38,38,0.42) 100%)'
                    : 'radial-gradient(circle at 50% 48%, rgba(255,255,255,1) 0%, rgba(255,253,245,0.92) 55%, rgba(255,250,235,0.78) 100%)',
              }}
              className="absolute inset-0 z-26 pointer-events-none"
            />
          )}

          {/* Stage 3 & 4: Custom / Reference Skull Overlay prominently above blurred split-screen, captions & flash */}
          {isSkullEnding && skullFrame.skullVisible && (() => {
            const resolvedSticker = resolveEndingSticker(clip.skullConfig, {
              id: clip.id,
              title: clip.title,
              hook: clip.hook,
              reason: clip.reason,
              category: clip.category,
              endingEffect: clip.endingEffect,
              onScreenTexts: clip.onScreenTexts,
              captions: clip.captions,
              reactions: clip.aiVideoUnderstanding?.reactions,
              startTime: clip.startTime,
              endTime: clip.endTime,
            });
            const skullImgSrc = resolvedSticker.src;
            const glowRgb = hexToRgbTuple(skullMetrics.glowColorHex);
            const filterParts: string[] = [];
            if (skullMetrics.shadowAlpha > 0.02) {
              filterParts.push(
                `drop-shadow(0px ${skullMetrics.shadowOffYPx.toFixed(1)}px ${skullMetrics.shadowBlurPx.toFixed(1)}px rgba(0,0,0,${skullMetrics.shadowAlpha.toFixed(2)}))`
              );
            }
            if (skullMetrics.glowInnerAlpha > 0.02) {
              filterParts.push(
                `drop-shadow(0px 0px ${skullMetrics.glowInnerPx.toFixed(1)}px rgba(${glowRgb.r},${glowRgb.g},${glowRgb.b},${skullMetrics.glowInnerAlpha.toFixed(2)}))`
              );
            }
            if (skullMetrics.glowOuterAlpha > 0.02) {
              filterParts.push(
                `drop-shadow(0px 0px ${skullMetrics.glowOuterPx.toFixed(1)}px rgba(${glowRgb.r},${glowRgb.g},${glowRgb.b},${skullMetrics.glowOuterAlpha.toFixed(2)}))`
              );
            }
            if (skullFrame.skullBlurPx > 0.15) {
              filterParts.push(`blur(${skullFrame.skullBlurPx.toFixed(2)}px)`);
            }
            const imgFilter = filterParts.length > 0 ? filterParts.join(' ') : undefined;
            const rotPart =
              Math.abs(resolvedSkullCfg.rotation) > 0.1
                ? ` rotate(${resolvedSkullCfg.rotation.toFixed(1)}deg)`
                : '';
            const boxFrac = Math.min(0.92, Math.max(0.04, 0.26 * resolvedSkullCfg.scale));
            const sizeStyle: React.CSSProperties =
              stageSize.width <= stageSize.height
                ? { width: `${(boxFrac * 100).toFixed(4)}%`, aspectRatio: '1 / 1' }
                : { height: `${(boxFrac * 100).toFixed(4)}%`, aspectRatio: '1 / 1' };

            return (
              <div
                className="absolute inset-0 z-[28] pointer-events-none"
                style={{ opacity: skullFrame.skullOpacity }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: `${resolvedSkullCfg.xPct}%`,
                    top: `${resolvedSkullCfg.yPct}%`,
                    ...sizeStyle,
                    transform: `translate(-50%, -50%) scale(${skullFrame.skullScale.toFixed(4)})${rotPart}`,
                  }}
                  className="flex items-center justify-center"
                >
                  <img
                    src={skullImgSrc}
                    alt="Skull ending"
                    draggable={false}
                    style={{ filter: imgFilter }}
                    className="w-full h-full object-contain select-none"
                  />
                </div>
              </div>
            );
          })()}

          {musicTrackUrl && (
            <audio
              ref={musicAudioRef}
              src={musicBlobFallbackUrl || mediaUrl(musicTrackUrl)}
              crossOrigin="anonymous"
              preload="auto"
              onError={() => {
                if (musicBlobLoadingRef.current || musicBlobFallbackUrl) return;
                musicBlobLoadingRef.current = true;
                void fetchBinaryInChunks(musicTrackUrl, 'audio/mpeg')
                  .then((blob) => {
                    const objUrl = URL.createObjectURL(blob);
                    setMusicBlobFallbackUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return objUrl;
                    });
                  })
                  .catch(() => undefined)
                  .finally(() => {
                    musicBlobLoadingRef.current = false;
                  });
              }}
              onLoadedMetadata={() =>
                syncBackgroundMusicToVideoTime(
                  videoRef.current?.currentTime ?? liveTime,
                  isPlaying,
                  true
                )
              }
              onCanPlay={() => {
                if (isPlaying) {
                  syncBackgroundMusicToVideoTime(
                    videoRef.current?.currentTime ?? liveTime,
                    true,
                    true
                  );
                }
              }}
              aria-hidden="true"
            />
          )}

          {!videoReady && !videoError && (
            <div className="absolute inset-0 z-[33] flex flex-col items-center justify-center gap-2 bg-black/65 pointer-events-none px-4 text-center">
              <span className="w-7 h-7 rounded-full border-2 border-white/25 border-t-white animate-spin" />
              <span className="text-[11px] font-medium text-zinc-200">
                {loadingDetail || 'Loading video preview...'}
              </span>
            </div>
          )}

          {videoReady && isPlaying && isBuffering && !videoError && (
            <div className="absolute inset-0 z-[33] flex items-center justify-center pointer-events-none">
              <span className="w-8 h-8 rounded-full border-2 border-white/25 border-t-white animate-spin bg-black/45 p-1.5" />
            </div>
          )}

          {videoError && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-2.5 bg-black/90 px-4 text-center"
            >
              <p className="text-xs font-semibold text-red-200">{videoError}</p>
              <button
                type="button"
                onClick={() => {
                  loadGenerationRef.current += 1;
                  setVideoError(null);
                  setVideoReady(false);
                  setLoadingDetail(null);
                  recoveryStageRef.current = 'direct';
                  recoveringRef.current = false;
                  directNudgeCountRef.current = 0;
                  setPreviewFallbackUrl(null);
                  setBlobFallbackUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return null;
                  });
                  setVideoRetryNonce((n) => n + 1);
                }}
                className="ui-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Reload Preview
              </button>
            </div>
          )}

          {/* TikTok / Reels / Shorts Safe Zone Guides (preview only) */}
          {showSafeZone && (
            <div className="absolute inset-0 z-[29] pointer-events-none">
              <div className="absolute inset-x-3 top-[10%] bottom-[22%] border border-dashed border-lime-400/50 rounded-md" />
              <div className="absolute right-2.5 bottom-[24%] w-7 h-28 border border-dashed border-sky-400/50 rounded" />
              <span className="absolute top-2 left-3 text-[10px] font-mono text-lime-300/80 bg-black/60 px-1.5 py-0.5 rounded">
                Safe Zone
              </span>
            </div>
          )}

          {/* Rule-of-Thirds & Center Crosshair Framing Grid (preview only) */}
          {showRuleGrid && (
            <div aria-hidden="true" className="absolute inset-0 z-[29] pointer-events-none">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-px bg-violet-400/80" />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-px bg-violet-400/80" />
            </div>
          )}

          {/* Stage 5: Unified Final Fade to Black (fades entire composition including skull, video, captions & graphics) */}
          {isSkullEnding && skullFrame.masterBlackoutAlpha > 0.005 && (
            <div
              aria-hidden="true"
              style={{ opacity: skullFrame.masterBlackoutAlpha }}
              className="absolute inset-0 z-[32] bg-black pointer-events-none"
            />
          )}

          {!isPlaying && videoReady && !videoError && (
            <div className="absolute inset-0 z-[34] flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="w-12 h-12 rounded-full bg-violet-600/85 border border-violet-300/40 flex items-center justify-center text-white shadow-lg shadow-violet-950/60">
                <Play className="w-5 h-5 ml-0.5" aria-hidden="true" />
              </span>
            </div>
          )}
          </div>
        </div>

        {/* CENTERED TRANSPORT BAR */}
        <div className="px-2.5 sm:px-3.5 py-2 border-t border-[#211E3D] bg-[#121024]/95 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {/* Timecode Readout */}
          <div className="text-xs font-mono tabular-nums text-slate-400 flex items-center gap-1 min-w-[96px]">
            <span className="text-slate-100 font-semibold text-xs sm:text-[13px]">{formatTimecode(relCurrent, true)}</span>
            <span className="text-slate-600">/</span>
            <span>{formatTimecode(clipDuration, true)}</span>
            <span className="hidden xl:inline text-slate-500 ml-1">
              ({formatTimecode(clip.startTime)}–{formatTimecode(clip.endTime)})
            </span>
          </div>

          {/* Center Playback Cluster */}
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => seekTo(Math.max(clip.startTime, liveTime - 5))}
              title="Back 5 seconds"
              aria-label="Back 5 seconds"
              className="w-9 h-9 rounded-lg border border-transparent hover:border-[#2E2A52] hover:bg-[#1B1836] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipBack className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              title={isPlaying ? 'Pause clip (Space)' : 'Play clip (Space)'}
              aria-label={isPlaying ? 'Pause clip' : 'Play clip'}
              className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 hover:from-violet-400 hover:to-purple-500 text-white flex items-center justify-center cursor-pointer shrink-0 shadow-[0_0_20px_rgba(139,92,246,0.45)] transition-all active:scale-95"
            >
              {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => seekTo(Math.min(clip.endTime, liveTime + 5))}
              title="Forward 5 seconds"
              aria-label="Forward 5 seconds"
              className="w-9 h-9 rounded-lg border border-transparent hover:border-[#2E2A52] hover:bg-[#1B1836] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Right Utility Controls */}
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              title={isMuted ? 'Unmute audio' : 'Mute audio'}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              onClick={() => {
                unlockAudioContext();
                setIsMuted(!isMuted);
              }}
              className="w-8 h-8 rounded-lg border border-[#2B274B] bg-[#181530] hover:border-violet-400/50 text-slate-300 hover:text-white cursor-pointer flex items-center justify-center transition-colors"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-red-400" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => setLoopClip(!loopClip)}
              aria-pressed={loopClip}
              title="Toggle clip loop"
              className={`px-2.5 h-8 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                loopClip
                  ? 'bg-violet-600/90 text-white border-violet-400/60 font-semibold shadow-xs shadow-violet-950/60'
                  : 'border-[#2B274B] bg-[#181530] text-slate-300 hover:text-white'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Loop</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
                const idx = speeds.findIndex((s) => Math.abs(s - playbackRate) < 0.05);
                const next = speeds[(idx + 1) % speeds.length];
                setPlaybackRate(next);
              }}
              title="Cycle playback speed (0.5x – 2x)"
              className="h-8 px-2.5 rounded-lg border border-[#2B274B] bg-[#181530] hover:border-violet-400/50 text-slate-200 text-xs font-mono tabular-nums cursor-pointer whitespace-nowrap"
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={() => setShowSafeZone(!showSafeZone)}
              aria-pressed={showSafeZone}
              title="Toggle Shorts/Reels safe zone guide"
              className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                showSafeZone
                  ? 'bg-violet-600/90 text-white border-violet-400/60 font-semibold'
                  : 'border-[#2B274B] bg-[#181530] text-slate-300 hover:text-white'
              }`}
            >
              <Frame className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Safe Zone</span>
            </button>
            {(typeof clip.hookScore === 'number' || Boolean(clip.hookAnalysis)) && (() => {
              const hw = getEffectiveHookWindow(clip);
              const priority = isPriorityHook(clip);
              const hScore = getEffectiveHookScore(clip);
              return (
                <button
                  type="button"
                  onClick={() => seekTo(hw.hookTimestampStart)}
                  title={`Jump to 2-second hook (${formatTimecode(hw.hookTimestampStart, true)} – ${formatTimecode(hw.hookTimestampEnd, true)}) · Score ${hScore}/100`}
                  className="h-8 px-2.5 rounded-lg border border-[#2B274B] bg-[#181530] hover:border-violet-400/50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap text-slate-200"
                >
                  <Zap
                    className={`w-3.5 h-3.5 ${priority ? 'text-emerald-400' : 'text-violet-400'}`}
                    aria-hidden="true"
                  />
                  <span>2s Hook</span>
                  <span className={`font-mono tabular-nums ${priority ? 'text-emerald-400 font-semibold' : 'text-violet-300'}`}>
                    {hScore}
                  </span>
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => setShowRuleGrid((v) => !v)}
              aria-pressed={showRuleGrid}
              title="Toggle Rule-of-Thirds & center framing grid (R)"
              aria-label="Toggle framing grid"
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                showRuleGrid
                  ? 'bg-violet-600/90 text-white border-violet-400/60'
                  : 'border-[#2B274B] bg-[#181530] hover:border-violet-400/50 text-slate-300 hover:text-white'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setShowShortcuts((v) => !v)}
              aria-pressed={showShortcuts}
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                showShortcuts
                  ? 'bg-violet-600/90 text-white border-violet-400/60'
                  : 'border-[#2B274B] bg-[#181530] hover:border-violet-400/50 text-slate-300 hover:text-white'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setStageFullscreen((v) => !v)}
              title={stageFullscreen ? 'Exit expanded preview (F / Esc)' : 'Expand video preview (F)'}
              aria-label={stageFullscreen ? 'Exit expanded preview' : 'Expand video preview'}
              className="w-8 h-8 rounded-lg border border-[#2B274B] bg-[#181530] hover:border-violet-400/50 text-slate-300 hover:text-white cursor-pointer flex items-center justify-center transition-colors"
            >
              {stageFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const timelineDock = (
    <div className="w-full rounded-2xl border border-[#24203F] bg-[#121024] overflow-hidden shadow-lg shadow-black/40">
      {/* Timeline Action Toolbar */}
      <div className="px-3 py-1.5 border-b border-[#211E3D] bg-[#16132B] flex flex-wrap items-center justify-between gap-2">
        {/* Left Editing Group: Undo, Redo, Split, Delete, Duplicate, Zoom Select */}
        <div className="flex flex-wrap items-center gap-1.5">
          {timelineActions?.onUndo && (
            <button
              type="button"
              disabled={!timelineActions.canUndo}
              onClick={timelineActions.onUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="w-8 h-8 rounded-lg border border-[#2B274B] bg-[#100E20] hover:border-violet-400/50 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          {timelineActions?.onRedo && (
            <button
              type="button"
              disabled={!timelineActions.canRedo}
              onClick={timelineActions.onRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="w-8 h-8 rounded-lg border border-[#2B274B] bg-[#100E20] hover:border-violet-400/50 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          <div className="h-5 w-px bg-[#28244A] mx-0.5 hidden sm:block" aria-hidden="true" />

          {timelineActions?.onSplitAtPlayhead && (
            <button
              type="button"
              disabled={!canSplitClipHere}
              onClick={() => timelineActions.onSplitAtPlayhead?.(liveTime)}
              title={
                canSplitClipHere
                  ? 'Split clip into 2 parts at playhead'
                  : 'Move playhead at least 1s inside clip to split'
              }
              className="h-8 px-2.5 rounded-lg border border-[#2B274B] bg-[#100E20] hover:border-violet-400/50 hover:text-white text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            >
              <Scissors className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
              <span>Split</span>
            </button>
          )}

          {timelineActions?.canDelete && timelineActions?.onDelete && (
            <button
              type="button"
              onClick={timelineActions.onDelete}
              title="Delete clip"
              className="h-8 px-2.5 rounded-lg border border-[#2B274B] bg-[#100E20] hover:border-red-500/50 text-slate-300 hover:text-red-400 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}

          {timelineActions?.onDuplicate && (
            <button
              type="button"
              onClick={timelineActions.onDuplicate}
              title="Duplicate clip"
              aria-label="Duplicate clip"
              className="w-8 h-8 rounded-lg border border-[#2B274B] bg-[#100E20] hover:border-violet-400/50 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          <select
            aria-label="Timeline zoom preset"
            value={String(timelineZoom)}
            onChange={(e) => setTimelineZoom(Number(e.target.value) || 1)}
            className="h-8 rounded-lg border border-[#2B274B] bg-[#100E20] px-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
          >
            <option value="1">Zoom Fit</option>
            <option value="1.5">Zoom 1.5x</option>
            <option value="2">Zoom 2x</option>
            <option value="3">Zoom 3x</option>
            <option value="4">Zoom 4x</option>
          </select>
        </div>

        {/* Center Transport Cluster */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => seekTo(Math.max(clip.startTime, liveTime - 5))}
            title="Skip back 5s"
            aria-label="Timeline skip back 5s"
            className="w-8 h-8 rounded-lg border border-transparent hover:border-[#2E2A52] hover:bg-[#1B1836] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 hover:from-violet-400 hover:to-purple-500 text-white flex items-center justify-center cursor-pointer shadow-md shadow-violet-950/60"
          >
            {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => seekTo(Math.min(clip.endTime, liveTime + 5))}
            title="Skip forward 5s"
            aria-label="Timeline skip forward 5s"
            className="w-8 h-8 rounded-lg border border-transparent hover:border-[#2E2A52] hover:bg-[#1B1836] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Right Timeline Controls: Clock, Fit + Slider, Set In/Out, Snap, Crop, Export */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-mono tabular-nums text-slate-300 px-1.5">
            {formatTimecode(relCurrent)} <span className="text-slate-500">/</span>{' '}
            <span className="text-slate-400">{formatTimecode(clipDuration)}</span>
          </span>

          <div className="hidden md:flex items-center gap-1 rounded-lg border border-[#2B274B] bg-[#100E20] px-2 h-8">
            <button
              type="button"
              onClick={() => setTimelineZoom(1)}
              className={`text-[11px] font-medium px-1.5 py-0.5 rounded cursor-pointer ${
                timelineZoom === 1 ? 'bg-violet-600/80 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              Fit
            </button>
            <button
              type="button"
              aria-label="Zoom out timeline"
              onClick={() => setTimelineZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" aria-hidden="true" />
            </button>
            <input
              type="range"
              aria-label="Timeline zoom slider"
              min={1}
              max={4}
              step={0.25}
              value={timelineZoom}
              onChange={(e) => setTimelineZoom(Number(e.target.value))}
              className="w-16 accent-violet-500 cursor-pointer"
            />
            <button
              type="button"
              aria-label="Zoom in timeline"
              onClick={() => setTimelineZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))))}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (liveTime < clip.endTime - 1.5) {
                onUpdateClip({ startTime: Number(liveTime.toFixed(2)) });
              }
            }}
            title="Set clip In point at playhead"
            className="h-8 px-2 rounded-lg border border-[#2B274B] bg-[#100E20] hover:border-violet-400/50 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Set In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (liveTime > clip.startTime + 1.5) {
                onUpdateClip({ endTime: Number(liveTime.toFixed(2)) });
              }
            }}
            title="Set clip Out point at playhead"
            className="h-8 px-2 rounded-lg border border-[#2B274B] bg-[#100E20] hover:border-violet-400/50 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Set Out</span>
          </button>

          <button
            type="button"
            aria-pressed={snapEnabled}
            onClick={() => setSnapEnabled((s) => !s)}
            title="Toggle 0.25s grid snapping when dragging trim handles"
            className={`h-8 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              snapEnabled
                ? 'border-violet-500/60 bg-violet-600/20 text-violet-200'
                : 'border-[#2B274B] bg-[#100E20] text-slate-400 hover:text-white'
            }`}
          >
            <Magnet className="w-3 h-3" aria-hidden="true" />
            <span className="hidden sm:inline">Snap</span>
          </button>

          <select
            aria-label="Quick framing crop mode"
            value={clip.cropMode}
            onChange={(e) => onUpdateClip({ cropMode: e.target.value as CropMode })}
            className="h-8 rounded-lg border border-[#2B274B] bg-[#100E20] px-2 text-xs font-medium text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
          >
            <option value="fill">Fill</option>
            <option value="fit">Fit</option>
            <option value="split">Split</option>
          </select>

          {timelineActions?.onExport && (
            <button
              type="button"
              disabled={timelineActions.isExporting}
              onClick={timelineActions.onExport}
              className="h-8 px-3 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-md shadow-violet-950/60 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{timelineActions.isExporting ? timelineActions.exportLabel || 'Exporting...' : 'Export'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Ruler Row */}
      <div className="flex items-stretch border-b border-[#201C3B] bg-[#0E0C1C]">
        <div className="w-[110px] sm:w-[132px] shrink-0 border-r border-[#201C3B] px-2.5 py-1 flex items-center text-[10px] font-mono uppercase tracking-wider text-slate-500">
          Ruler
        </div>
        <div
          ref={rulerScrollRef}
          onScroll={(e) => syncHorizontalTimelineScroll(e.currentTarget)}
          className="flex-1 min-w-0 overflow-x-auto no-scrollbar"
        >
          <div style={{ width: `${timelineZoom * 100}%` }} className="relative h-6 px-1">
            {timelineTicks.map((tk, idx) => (
              <div
                key={idx}
                style={{ left: `${tk.pct}%` }}
                className={`absolute top-1 bottom-0 flex flex-col ${
                  idx === timelineTicks.length - 1
                    ? '-translate-x-full items-end'
                    : idx === 0
                    ? 'items-start'
                    : '-translate-x-1/2 items-center'
                }`}
              >
                <span className="text-[10px] font-mono tabular-nums text-slate-400 leading-none">
                  {tk.label}
                </span>
                <span className="mt-1 w-px flex-1 bg-[#2D2950]" />
              </div>
            ))}
            <div
              style={{ left: `${playheadPct}%` }}
              className="absolute bottom-0 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white ring-2 ring-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.95)]" />
            </div>
          </div>
        </div>
      </div>

      {/* TRACK 1: VIDEO FILMSTRIP */}
      <div className="flex items-stretch border-b border-[#201C3B]">
        <div
          onClick={() => onSelectElement?.('clip')}
          className={`w-[110px] sm:w-[132px] shrink-0 border-r border-[#201C3B] px-2 py-1 flex items-center justify-between gap-1 text-xs font-medium cursor-pointer transition-colors ${
            selectedElement === 'clip'
              ? 'bg-[#191533] text-white'
              : 'bg-[#100E20] text-slate-200 hover:bg-[#141128]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Film
              className={`w-3.5 h-3.5 shrink-0 ${
                effectiveTrackVis.video ? 'text-violet-400' : 'text-slate-600'
              }`}
              aria-hidden="true"
            />
            <span
              className={`truncate text-[11px] ${
                effectiveTrackVis.video ? '' : 'text-slate-500 line-through'
              }`}
            >
              Video
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            {onToggleTrackVisibility && (
              <button
                type="button"
                onClick={() => onToggleTrackVisibility('video')}
                aria-label={effectiveTrackVis.video ? 'Hide Video track' : 'Show Video track'}
                title={effectiveTrackVis.video ? 'Hide Video track' : 'Show Video track'}
                className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                  effectiveTrackVis.video
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-600 hover:text-slate-300'
                }`}
              >
                {effectiveTrackVis.video ? (
                  <Eye className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            )}
            {onToggleTrackLock && (
              <button
                type="button"
                onClick={() => onToggleTrackLock('video')}
                aria-label={effectiveTrackLocks.video ? 'Unlock Video track' : 'Lock Video track'}
                title={effectiveTrackLocks.video ? 'Unlock Video track' : 'Lock Video track'}
                className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                  effectiveTrackLocks.video
                    ? 'text-amber-400'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {effectiveTrackLocks.video ? (
                  <Lock className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Unlock className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
        <div
          ref={videoScrollRef}
          onScroll={(e) => syncHorizontalTimelineScroll(e.currentTarget)}
          className="flex-1 min-w-0 p-1 bg-[#0A0816] overflow-x-auto no-scrollbar"
        >
          <div
            ref={timelineRef}
            style={{ width: `${timelineZoom * 100}%` }}
            onPointerDown={(e) => {
              onSelectElement?.('clip');
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const rawSec = ratio * project.duration;
              seekTo(snapEnabled ? snapTimeToStep(rawSec, 0.25, 0, project.duration) : rawSec);
              setDraggingHandle('playhead');
            }}
            className={`relative h-10 rounded-lg overflow-hidden border bg-black select-none touch-none cursor-pointer transition-opacity ${
              selectedElement === 'clip' ? 'border-violet-400/70' : 'border-[#2C2850]'
            } ${effectiveTrackVis.video ? 'opacity-100' : 'opacity-40'}`}
          >
            {/* 8 Filmstrip frames */}
            <div className="grid grid-cols-8 h-full w-full opacity-80 pointer-events-none">
              {Array.from({ length: project.thumbnailCount || 8 }).map((_, idx) => (
                <img
                  key={idx}
                  src={mediaUrl(`/api/videos/${project.id}/thumbnail/${idx}`)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.opacity = '0';
                  }}
                />
              ))}
            </div>

            {/* Dimmed Outside Left & Right */}
            <div
              className="absolute inset-y-0 left-0 bg-black/75 pointer-events-none"
              style={{ width: `${startPct}%` }}
            />
            <div
              className="absolute inset-y-0 right-0 bg-black/75 pointer-events-none"
              style={{ width: `${Math.max(0, 100 - endPct)}%` }}
            />

            {/* Active Clip Window */}
            <div
              className="absolute inset-y-0 border-y-2 border-violet-400 bg-violet-500/10 pointer-events-none"
              style={{ left: `${startPct}%`, width: `${Math.max(0.5, endPct - startPct)}%` }}
            />

            {/* Transition Markers */}
            {Array.isArray(clip.aiEditDecisions) &&
              clip.aiEditDecisions
                .filter((d) => d.enabled !== false && d.type === 'transition')
                .map((d) => {
                  const pct = (d.startTime / Math.max(0.1, project.duration)) * 100;
                  return (
                    <span
                      key={`tr_${d.id}`}
                      style={{ left: `${pct}%` }}
                      title={`${AI_EDIT_EVENT_LABELS[d.type]}: ${d.label}`}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-25 w-4 h-4 rounded bg-[#141126] border border-violet-300/60 text-white text-[9px] flex items-center justify-center shadow pointer-events-none"
                    >
                      ⋈
                    </span>
                  );
                })}

            {/* 2-Second Opening Hook Window Marker */}
            {(typeof clip.hookScore === 'number' || Boolean(clip.hookAnalysis)) && (() => {
              const durDenom = Math.max(0.1, project.duration);
              const hw = getEffectiveHookWindow(clip);
              const leftPct = (hw.hookTimestampStart / durDenom) * 100;
              const widthPct = Math.max(0.6, ((hw.hookTimestampEnd - hw.hookTimestampStart) / durDenom) * 100);
              const priority = isPriorityHook(clip);
              const hScore = getEffectiveHookScore(clip);
              return (
                <div
                  title={`2s Hook (${hScore}/100${clip.hookType ? ` · ${clip.hookType}` : ''}): ${formatTimecode(hw.hookTimestampStart, true)} – ${formatTimecode(hw.hookTimestampEnd, true)}`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-0 h-2 z-20 pointer-events-none ${
                    priority
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                      : 'bg-violet-400 shadow-[0_0_6px_rgba(167,139,250,0.8)]'
                  }`}
                />
              );
            })()}

            {/* Left Trim Handle */}
            <div
              role="slider"
              aria-label="Clip start handle"
              aria-valuemin={0}
              aria-valuemax={clip.endTime}
              aria-valuenow={clip.startTime}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectElement?.('clip');
                if (effectiveTrackLocks.video) return;
                setDraggingHandle('start');
              }}
              style={{ left: `calc(${startPct}% - 6px)` }}
              className={`absolute inset-y-0 w-3.5 sm:w-2.5 bg-violet-300 z-20 flex items-center justify-center rounded-l-sm touch-none shadow-sm ${
                effectiveTrackLocks.video
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:bg-white cursor-ew-resize'
              }`}
            >
              <span className="w-0.5 h-5 sm:h-4 bg-[#121024] rounded-full" />
            </div>

            {/* Right Trim Handle */}
            <div
              role="slider"
              aria-label="Clip end handle"
              aria-valuemin={clip.startTime}
              aria-valuemax={project.duration}
              aria-valuenow={clip.endTime}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectElement?.('clip');
                if (effectiveTrackLocks.video) return;
                setDraggingHandle('end');
              }}
              style={{ left: `calc(${endPct}% - 6px)` }}
              className={`absolute inset-y-0 w-3.5 sm:w-2.5 bg-violet-300 z-20 flex items-center justify-center rounded-r-sm touch-none shadow-sm ${
                effectiveTrackLocks.video
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:bg-white cursor-ew-resize'
              }`}
            >
              <span className="w-0.5 h-5 sm:h-4 bg-[#121024] rounded-full" />
            </div>

            {/* SFX Cue Pins */}
            {clip.sfxEnabled &&
              Array.isArray(clip.sfxCues) &&
              clip.sfxCues.map((cue) => {
                const pct = (cue.time / Math.max(0.1, project.duration)) * 100;
                return (
                  <div
                    key={cue.id}
                    title={SFX_BY_ID[cue.sfxId]?.label || cue.sfxId}
                    style={{ left: `${pct}%` }}
                    className="absolute bottom-0 top-1/2 w-[3px] -translate-x-1/2 bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)] z-20 pointer-events-none"
                  />
                );
              })}

            {/* Playhead Needle */}
            <div
              style={{ left: `${playheadPct}%` }}
              className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_10px_rgba(167,139,250,0.95)] z-30 pointer-events-none"
            />
          </div>
        </div>
      </div>

      {/* TRACK 2: OVERLAY & FX TRACK */}
      <div className="flex items-stretch border-b border-[#201C3B]">
        <div
          onClick={() => onSelectElement?.('overlay')}
          className={`w-[110px] sm:w-[132px] shrink-0 border-r border-[#201C3B] px-2 py-1 flex items-center justify-between gap-1 text-xs font-medium cursor-pointer transition-colors ${
            selectedElement === 'overlay'
              ? 'bg-[#191533] text-white'
              : 'bg-[#100E20] text-slate-200 hover:bg-[#141128]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Layers
              className={`w-3.5 h-3.5 shrink-0 ${
                effectiveTrackVis.overlay ? 'text-sky-400' : 'text-slate-600'
              }`}
              aria-hidden="true"
            />
            <span
              className={`truncate text-[11px] ${
                effectiveTrackVis.overlay ? '' : 'text-slate-500 line-through'
              }`}
            >
              Overlay
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            {onToggleTrackVisibility && (
              <button
                type="button"
                onClick={() => onToggleTrackVisibility('overlay')}
                aria-label={effectiveTrackVis.overlay ? 'Hide Overlay track' : 'Show Overlay track'}
                title={effectiveTrackVis.overlay ? 'Hide Overlay track' : 'Show Overlay track'}
                className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                  effectiveTrackVis.overlay
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-600 hover:text-slate-300'
                }`}
              >
                {effectiveTrackVis.overlay ? (
                  <Eye className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            )}
            {onToggleTrackLock && (
              <button
                type="button"
                onClick={() => onToggleTrackLock('overlay')}
                aria-label={effectiveTrackLocks.overlay ? 'Unlock Overlay track' : 'Lock Overlay track'}
                title={effectiveTrackLocks.overlay ? 'Unlock Overlay track' : 'Lock Overlay track'}
                className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                  effectiveTrackLocks.overlay
                    ? 'text-amber-400'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {effectiveTrackLocks.overlay ? (
                  <Lock className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Unlock className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
        <div
          ref={overlayScrollRef}
          onScroll={(e) => syncHorizontalTimelineScroll(e.currentTarget)}
          className="flex-1 min-w-0 p-1 bg-[#0A0816] overflow-x-auto no-scrollbar"
        >
          <div
            style={{ width: `${timelineZoom * 100}%` }}
            onClick={(e) => {
              onSelectElement?.('overlay');
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const rawSec = ratio * project.duration;
              seekTo(snapEnabled ? snapTimeToStep(rawSec, 0.25, 0, project.duration) : rawSec);
            }}
            className={`relative h-8 rounded-lg border bg-[#0D0B1A] overflow-hidden cursor-pointer transition-opacity ${
              selectedElement === 'overlay' ? 'border-sky-400/70' : 'border-[#242042]'
            } ${effectiveTrackVis.overlay ? 'opacity-100' : 'opacity-40'}`}
          >
            {/* Gaming Hook Banner span */}
            {clip.gamingHookBanner?.enabled && (clip.gamingHookBanner.text || '').trim() && (
              <div
                style={{ left: `${startPct}%`, width: `${Math.max(1.5, endPct - startPct)}%` }}
                title={`Hook Banner: ${clip.gamingHookBanner.text}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectElement?.('overlay');
                }}
                className="absolute top-1 h-3 rounded bg-gradient-to-r from-violet-600/80 to-indigo-500/80 border border-violet-300/40 px-1.5 flex items-center text-[9px] font-medium text-white truncate"
              >
                <span className="truncate">Hook: {clip.gamingHookBanner.text}</span>
              </div>
            )}

            {/* On-Screen Text overlay blocks */}
            {clip.onScreenTextEnabled &&
              Array.isArray(clip.onScreenTexts) &&
              clip.onScreenTexts.map((item) => {
                const durDenom = Math.max(0.1, project.duration);
                const lPct = Math.max(0, (item.start / durDenom) * 100);
                const rPct = Math.min(100, (item.end / durDenom) * 100);
                const wPct = Math.max(2, rPct - lPct);
                return (
                  <div
                    key={item.id}
                    style={{ left: `${lPct}%`, width: `${wPct}%` }}
                    title={`Overlay: ${item.text}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectElement?.('overlay');
                      seekTo(item.start);
                    }}
                    className="absolute bottom-1 h-3 rounded bg-gradient-to-r from-sky-500/80 to-indigo-600/80 border border-sky-300/40 px-1.5 flex items-center text-[9px] font-medium text-white truncate"
                  >
                    <span className="truncate">{item.text}</span>
                  </div>
                );
              })}

            {/* AI Auto-Edit decision spans */}
            {Array.isArray(clip.aiEditDecisions) &&
              clip.aiEditDecisions
                .filter((d) => d.enabled !== false)
                .map((d) => {
                  const durDenom = Math.max(0.1, project.duration);
                  const lPct = Math.max(0, (d.startTime / durDenom) * 100);
                  const wPct = Math.max(0.8, ((d.endTime - d.startTime) / durDenom) * 100);
                  return (
                    <div
                      key={`ov_${d.id}`}
                      title={`${AI_EDIT_EVENT_LABELS[d.type]}: ${d.label}`}
                      style={{ left: `${lPct}%`, width: `${wPct}%` }}
                      className="absolute top-1 h-2.5 rounded-sm bg-fuchsia-500/50 border border-fuchsia-300/40 pointer-events-none"
                    />
                  );
                })}

            {!clip.gamingHookBanner?.enabled &&
              !(clip.onScreenTextEnabled && clip.onScreenTexts?.length) &&
              !(clip.aiEditDecisions && clip.aiEditDecisions.some((d) => d.enabled !== false)) && (
                <div className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-600 pointer-events-none">
                  Overlays, hook banners & AI cuts
                </div>
              )}

            <div
              style={{ left: `${playheadPct}%` }}
              className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(167,139,250,0.95)] z-20 pointer-events-none"
            />
          </div>
        </div>
      </div>

      {/* TRACK 3: AUDIO WAVEFORM */}
      <div className="flex items-stretch border-b border-[#201C3B]">
        <div
          onClick={() => onSelectElement?.('audio')}
          className={`w-[110px] sm:w-[132px] shrink-0 border-r border-[#201C3B] px-2 py-1 flex items-center justify-between gap-1 text-xs font-medium cursor-pointer transition-colors ${
            selectedElement === 'audio'
              ? 'bg-[#191533] text-white'
              : 'bg-[#100E20] text-slate-200 hover:bg-[#141128]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Music
              className={`w-3.5 h-3.5 shrink-0 ${isMuted ? 'text-slate-600' : 'text-emerald-400'}`}
              aria-hidden="true"
            />
            <span className={`truncate text-[11px] ${isMuted ? 'text-slate-500 line-through' : ''}`}>
              Audio
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                unlockAudioContext();
                setIsMuted((prev) => !prev);
              }}
              aria-label={isMuted ? 'Unmute Audio track' : 'Mute Audio track'}
              title={isMuted ? 'Unmute Audio track' : 'Mute Audio track'}
              className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                isMuted ? 'text-red-400' : 'text-slate-300 hover:text-white'
              }`}
            >
              {isMuted ? (
                <VolumeX className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3 h-3" aria-hidden="true" />
              )}
            </button>
            {onToggleTrackLock && (
              <button
                type="button"
                onClick={() => onToggleTrackLock('audio')}
                aria-label={effectiveTrackLocks.audio ? 'Unlock Audio track' : 'Lock Audio track'}
                title={effectiveTrackLocks.audio ? 'Unlock Audio track' : 'Lock Audio track'}
                className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                  effectiveTrackLocks.audio
                    ? 'text-amber-400'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {effectiveTrackLocks.audio ? (
                  <Lock className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Unlock className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
        <div
          ref={audioScrollRef}
          onScroll={(e) => syncHorizontalTimelineScroll(e.currentTarget)}
          className="flex-1 min-w-0 p-1 bg-[#0A0816] overflow-x-auto no-scrollbar"
        >
          <div
            style={{ width: `${timelineZoom * 100}%` }}
            onClick={(e) => {
              onSelectElement?.('audio');
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const rawSec = ratio * project.duration;
              seekTo(snapEnabled ? snapTimeToStep(rawSec, 0.25, 0, project.duration) : rawSec);
            }}
            title="Click audio waveform to seek"
            className={`relative h-8 rounded-lg border bg-[#0D0B1A] px-1.5 flex items-center gap-[2px] overflow-hidden cursor-pointer transition-opacity ${
              selectedElement === 'audio' ? 'border-emerald-400/70' : 'border-[#242042]'
            } ${isMuted ? 'opacity-40' : 'opacity-100'}`}
          >
            {audioWaveformBars.map((bar) => {
              const inClip = bar.t >= clip.startTime && bar.t <= clip.endTime;
              return (
                <span
                  key={bar.idx}
                  style={{ height: `${bar.pct}%` }}
                  className={`flex-1 min-w-[1px] rounded-full transition-colors ${
                    inClip
                      ? 'bg-gradient-to-t from-emerald-600/80 via-teal-400/85 to-emerald-300/90'
                      : 'bg-slate-700/30'
                  }`}
                />
              );
            })}

            {musicEnabled && (
              <div
                style={{ left: `${startPct}%`, width: `${Math.max(1.5, endPct - startPct)}%` }}
                className="absolute bottom-0.5 h-1 rounded-full bg-teal-300/70 pointer-events-none"
                title="Background music active"
              />
            )}

            {clip.sfxEnabled &&
              Array.isArray(clip.sfxCues) &&
              clip.sfxCues.map((cue) => {
                const pct = (cue.time / Math.max(0.1, project.duration)) * 100;
                return (
                  <div
                    key={`aud_${cue.id}`}
                    title={`SFX: ${SFX_BY_ID[cue.sfxId]?.label || cue.sfxId}`}
                    style={{ left: `${pct}%` }}
                    className="absolute inset-y-1 w-[2px] -translate-x-1/2 bg-amber-400/90 z-10 pointer-events-none"
                  />
                );
              })}

            <div
              style={{ left: `${playheadPct}%` }}
              className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(167,139,250,0.95)] z-20 pointer-events-none"
            />
          </div>
        </div>
      </div>

      {/* TRACK 4: CAPTIONS (Embedded SubtitleTimeline) */}
      {timelineCaptionSlot}

      {/* SUBTITLE TIMELINE TOOLBAR / AUTO-EDIT FOOTER */}
      {timelineFooterSlot}
    </div>
  );

  const renderedTimelineDock = customTimelineDock
    ? customTimelineDock({
        liveTime,
        relCurrent,
        clipDuration,
        isPlaying,
        togglePlay,
        seekTo,
        timelineZoom,
        setTimelineZoom,
        snapEnabled,
        setSnapEnabled,
        audioWaveformBars,
      })
    : timelineDock;

  const shortcutsModal = showShortcuts ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={() => setShowShortcuts(false)}
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[#2C274E] bg-[#121024] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#221E3D] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Keyboard className="w-4 h-4 text-violet-400" aria-hidden="true" />
            <span>Keyboard Shortcuts</span>
          </div>
          <button
            type="button"
            onClick={() => setShowShortcuts(false)}
            aria-label="Close shortcuts"
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E1A39] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-4 grid grid-cols-2 gap-x-5 gap-y-2.5 text-xs">
          {[
            ['Space / K', 'Play / Pause'],
            ['J / L', 'Jump −5s / +5s'],
            ['← / →', 'Seek −1s / +1s'],
            ['Shift + ←/→', 'Seek −5s / +5s'],
            [', / .', 'Nudge −0.1s / +0.1s'],
            ['Home / End', 'Clip Start / End'],
            ['I / O', 'Set In / Out point'],
            ['M', 'Mute / Unmute'],
            ['G', 'Safe Zone guide'],
            ['R', 'Framing Grid'],
            ['F', 'Expand preview'],
            ['Ctrl+Z / Y', 'Undo / Redo'],
            ['?', 'Toggle this sheet'],
            ['Esc', 'Close / Exit expand'],
          ].map(([keyLabel, desc]) => (
            <div key={keyLabel} className="flex items-center justify-between gap-2">
              <span className="text-slate-300 truncate">{desc}</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#1B1833] border border-[#312C56] font-mono text-[10px] text-violet-200 whitespace-nowrap shrink-0">
                {keyLabel}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  ) : null;

  if (renderFrame) {
    return (
      <>
        {renderFrame({ previewStage, timelineDock: renderedTimelineDock })}
        {shortcutsModal}
      </>
    );
  }

  return (
    <div className="relative flex flex-col justify-between h-full gap-3">
      {previewStage}
      {renderedTimelineDock}
      {shortcutsModal}
    </div>
  );
}
