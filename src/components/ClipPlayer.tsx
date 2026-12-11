import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Frame,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CaptionBeat, ClipCandidate, SplitRegionConfig, VideoProject } from '../types';
import { formatTimecode } from '../utils/format';
import { apiUrl, mediaUrl } from '../lib/api';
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

interface ClipPlayerProps {
  project: VideoProject;
  allProjects?: VideoProject[];
  clip: ClipCandidate;
  currentTime: number;
  onTimeUpdate: (time: number) => void;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  seekRequest?: { time: number; seq: number } | null;
  isRegeneratingAi?: boolean;
}

function computeSplitVideoStyle(
  srcW: number,
  srcH: number,
  paneAR: number,
  region: SplitRegionConfig = { x: 0.5, y: 0.5, zoom: 1 }
): React.CSSProperties {
  const safeW = Math.max(16, srcW || 1280);
  const safeH = Math.max(16, srcH || 720);
  const srcAR = safeW / safeH;
  const baseW = srcAR > paneAR ? safeH * paneAR : safeW;
  const baseH = srcAR > paneAR ? safeH : safeW / paneAR;
  const z = Math.max(1, Math.min(6, Number(region.zoom) || 1));
  const cropW = Math.min(safeW, Math.max(32, baseW / z));
  const cropH = Math.min(safeH, Math.max(32, baseH / z));
  const cx = Math.max(0, Math.min(1, Number(region.x ?? 0.5))) * safeW;
  const cy = Math.max(0, Math.min(1, Number(region.y ?? 0.5))) * safeH;
  const cropX = Math.max(0, Math.min(safeW - cropW, cx - cropW / 2));
  const cropY = Math.max(0, Math.min(safeH - cropH, cy - cropH / 2));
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
}: ClipPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const bottomVideoRef = useRef<HTMLVideoElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [loopClip, setLoopClip] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.25 | 1.5 | 2>(1);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | 'playhead' | null>(null);
  const [osDragPos, setOsDragPos] = useState<{ x: number; y: number } | null>(null);
  const osDidDragRef = useRef(false);
  const [wmDragPos, setWmDragPos] = useState<{ x: number; y: number } | null>(null);
  const wmDidDragRef = useRef(false);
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
  const [videoRetryNonce, setVideoRetryNonce] = useState(0);
  const [previewFallbackUrl, setPreviewFallbackUrl] = useState<string | null>(null);
  const [blobFallbackUrl, setBlobFallbackUrl] = useState<string | null>(null);
  const recoveryStageRef = useRef<'direct' | 'blob' | 'transcode' | 'transcode_blob' | 'exhausted'>('direct');
  const recoveringRef = useRef(false);
  const prevIsSplitRef = useRef(clip.cropMode === 'split');
  const lastParentSyncRef = useRef(0);
  const triggeredSfxRef = useRef<Set<string>>(new Set());
  const triggeredBleepRef = useRef<Set<string>>(new Set());
  const bleepAudioCtxRef = useRef<AudioContext | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const freezeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const freezeCapturedClipRef = useRef<string | null>(null);
  const [hasFreezeSnapshot, setHasFreezeSnapshot] = useState(false);

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        setStageSize((prev) =>
          Math.abs(prev.width - rect.width) > 1 || Math.abs(prev.height - rect.height) > 1
            ? { width: rect.width, height: rect.height }
            : prev
        );
      }
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(syncSize);
    obs.observe(el);
    return () => obs.disconnect();
  }, [clip.aspectRatio]);

  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);
  const directVideoSrc = useMemo(() => {
    const base = mediaUrl(project.sourceUrl || `/api/videos/${encodeURIComponent(project.id)}/preview`);
    return videoRetryNonce > 0 ? `${base}${base.includes('?') ? '&' : '?'}v=${videoRetryNonce}` : base;
  }, [project.id, project.sourceUrl, videoRetryNonce]);
  const videoSrc = blobFallbackUrl || previewFallbackUrl || directVideoSrc;

  useEffect(() => {
    setVideoReady(false);
    setVideoError(null);
    recoveryStageRef.current = 'direct';
    recoveringRef.current = false;
    setPreviewFallbackUrl(null);
    setBlobFallbackUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [project.id, project.sourceUrl]);

  useEffect(() => {
    const isSplit = clip.cropMode === 'split';
    const switchedSplit = prevIsSplitRef.current !== isSplit;
    prevIsSplitRef.current = isSplit;
    setVideoError(null);
    if (switchedSplit) {
      setVideoReady(false);
    }
    const checkRaf = window.requestAnimationFrame(() => {
      if (videoRef.current && videoRef.current.readyState >= 2) {
        setVideoReady(true);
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
    const mediaCode = e?.currentTarget?.error?.code;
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

    const transcodePath = `/api/videos/${encodeURIComponent(project.id)}/preview?forceTranscode=1`;
    const transcodeSrc = mediaUrl(transcodePath);

    if (recoveryStageRef.current === 'direct') {
      recoveringRef.current = true;
      try {
        // Try authenticated chunked blob fetch first unless decoder explicitly failed on raw stream
        if (mediaCode !== 3) {
          recoveryStageRef.current = 'blob';
          try {
            const videoBlob = await fetchBinaryInChunks(
              project.sourceUrl || `/api/videos/${encodeURIComponent(project.id)}/preview`,
              'video/mp4'
            );
            const nextUrl = URL.createObjectURL(videoBlob);
            setBlobFallbackUrl(nextUrl);
            setVideoError(null);
            return;
          } catch {
            // Fall through to H.264 server preview transcode
          }
        }
        recoveryStageRef.current = 'transcode';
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
        recoveryStageRef.current = 'transcode';
        setBlobFallbackUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setPreviewFallbackUrl(transcodeSrc);
        setVideoError(null);
        return;
      } finally {
        recoveringRef.current = false;
      }
    }

    if (recoveryStageRef.current === 'transcode') {
      recoveringRef.current = true;
      recoveryStageRef.current = 'transcode_blob';
      try {
        const videoBlob = await fetchBinaryInChunks(transcodePath, 'video/mp4');
        const nextUrl = URL.createObjectURL(videoBlob);
        setBlobFallbackUrl(nextUrl);
        setVideoError(null);
        return;
      } catch (err) {
        recoveryStageRef.current = 'exhausted';
        const errMsg = err instanceof Error ? err.message : codeLabel;
        setVideoError(`Video preview failed to load (${errMsg}).`);
        return;
      } finally {
        recoveringRef.current = false;
      }
    }

    recoveryStageRef.current = 'exhausted';
    setVideoError(`Video preview failed to load (${codeLabel}).`);
  };

  // Watchdog: if <video> stalls silently (e.g., unsupported codec or blocked 3P cookie without firing onError), escalate recovery
  useEffect(() => {
    if (videoReady || videoError) return;
    const timer = window.setTimeout(() => {
      const vid = videoRef.current;
      if (vid && vid.readyState >= 2) {
        setVideoReady(true);
        return;
      }
      if (recoveryStageRef.current !== 'exhausted') {
        void handleVideoElementError();
      }
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [videoReady, videoError, videoSrc]);

  const secondaryProject = useMemo(() => {
    if (clip.cropMode !== 'split' || clip.splitSource !== 'project' || !clip.splitSecondaryProjectId) {
      return null;
    }
    return allProjects.find((p) => p.id === clip.splitSecondaryProjectId) || null;
  }, [clip.cropMode, clip.splitSource, clip.splitSecondaryProjectId, allProjects]);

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
    if (vid.readyState >= 1) {
      setVideoReady(true);
    }
    const targetStart = clip.startTime <= 0.01 && project.duration > 0.2 ? 0.02 : clip.startTime;
    if (vid.currentTime < clip.startTime || vid.currentTime > clip.endTime || (clip.startTime === 0 && vid.currentTime === 0)) {
      vid.currentTime = targetStart;
      if (bgVideoRef.current) bgVideoRef.current.currentTime = targetStart;
      if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(targetStart);
      setLiveTime(clip.startTime);
      onTimeUpdate(clip.startTime);
    } else {
      setLiveTime(vid.currentTime);
      if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(vid.currentTime);
    }
    triggeredSfxRef.current.clear();
  }, [clip.id]);

  // Handle external seek requests (e.g., clicking a caption line or transcript row)
  useEffect(() => {
    if (!seekRequest) return;
    const vid = videoRef.current;
    if (!vid) return;
    const target = Math.max(0, Math.min(project.duration, seekRequest.time));
    vid.currentTime = target;
    if (bgVideoRef.current) bgVideoRef.current.currentTime = target;
    if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(target);
    triggeredSfxRef.current.clear();
    setLiveTime(target);
    onTimeUpdate(target);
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

  const profanityRanges = useMemo(
    () =>
      clip.censorProfanity
        ? findProfanityAudioRanges(clip.captions, clip.startTime, clip.endTime)
        : [],
    [clip.censorProfanity, clip.captions, clip.startTime, clip.endTime]
  );

  const playCensorBleep = (durationSec: number) => {
    if (isMuted) return;
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!bleepAudioCtxRef.current) {
        bleepAudioCtxRef.current = new AudioCtx();
      }
      const ctx = bleepAudioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }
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

  const syncBackgroundMusicToVideoTime = (videoTime: number, shouldPlay: boolean) => {
    const ma = musicAudioRef.current;
    if (!ma || !musicTrackUrl) {
      if (ma && !ma.paused) ma.pause();
      return;
    }
    const rel = Math.max(0, videoTime - clip.startTime);
    const targetSec = getBackgroundMusicTimeAtClipRel(
      rel,
      clipDuration,
      musicStartBound,
      musicEndBound
    );
    if (Math.abs(ma.currentTime - targetSec) > 0.24) {
      try {
        ma.currentTime = targetSec;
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
    ma.muted = isMuted;
    ma.volume = Math.max(0, Math.min(1, musicMasterVol * dropMult * tailFade));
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
    ma.volume = musicMasterVol;
    ma.playbackRate = playbackRate;
    if (isPlaying) {
      syncBackgroundMusicToVideoTime(videoRef.current?.currentTime ?? liveTime, true);
    } else {
      ma.pause();
    }
  }, [musicTrackUrl, isMuted, musicMasterVol, playbackRate, isPlaying, clip.id]);

  // Smooth RAF loop locked directly to HTMLVideoElement audio clock (60fps)
  useEffect(() => {
    let rafId = 0;
    const tick = (now: number) => {
      const vid = videoRef.current;
      if (vid && !vid.paused) {
        const t = vid.currentTime;
        if (t >= clip.endTime) {
          if (loopClip) {
            vid.currentTime = clip.startTime;
            if (bgVideoRef.current) bgVideoRef.current.currentTime = clip.startTime;
            if (bottomVideoRef.current) bottomVideoRef.current.currentTime = computeBottomTargetTime(clip.startTime);
            triggeredSfxRef.current.clear();
            triggeredBleepRef.current.clear();
            syncBackgroundMusicToVideoTime(clip.startTime, true);
            setLiveTime(clip.startTime);
            onTimeUpdate(clip.startTime);
            lastParentSyncRef.current = now;
          } else {
            vid.pause();
            if (bgVideoRef.current) bgVideoRef.current.pause();
            if (bottomVideoRef.current) bottomVideoRef.current.pause();
            if (musicAudioRef.current) musicAudioRef.current.pause();
            triggeredSfxRef.current.clear();
            triggeredBleepRef.current.clear();
            setIsPlaying(false);
            setLiveTime(clip.endTime);
            onTimeUpdate(clip.endTime);
            lastParentSyncRef.current = now;
          }
        } else {
          syncBackgroundMusicToVideoTime(t, true);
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
            for (const cue of clip.sfxCues) {
              if (triggeredSfxRef.current.has(cue.id)) continue;
              if (t >= cue.time - 0.03 && t <= cue.time + 0.25) {
                triggeredSfxRef.current.add(cue.id);
                const asset = SFX_BY_ID[cue.sfxId];
                if (asset) {
                  const audio = new Audio(asset.url);
                  const masterSfxVol = Math.max(0, Math.min(1.5, Number(clip.sfxVolume ?? 1)));
                  audio.volume = Math.max(0, Math.min(1, (cue.volume ?? 0.9) * masterSfxVol));
                  audio.play().catch(() => undefined);
                }
              }
            }
          }
          setLiveTime(t);
          if (now - lastParentSyncRef.current >= 90) {
            onTimeUpdate(t);
            lastParentSyncRef.current = now;
          }
        }
        if (bgVideoRef.current && Math.abs(bgVideoRef.current.currentTime - vid.currentTime) > 0.12) {
          bgVideoRef.current.currentTime = vid.currentTime;
        }
        if (bottomVideoRef.current) {
          const targetBottom = computeBottomTargetTime(vid.currentTime);
          if (Math.abs(bottomVideoRef.current.currentTime - targetBottom) > 0.14) {
            bottomVideoRef.current.currentTime = targetBottom;
          }
        }
        rafId = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    isMuted,
    clip.startTime,
    clip.endTime,
    clip.sfxEnabled,
    clip.sfxVolume,
    clip.sfxCues,
    clip.censorProfanity,
    clip.endingEffect,
    phonkDropBoost,
    customSkullFreezeSec,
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
    if (vid.paused) {
      if (vid.currentTime < clip.startTime || vid.currentTime >= clip.endTime - 0.05) {
        vid.currentTime = clip.startTime;
        setLiveTime(clip.startTime);
      }
      triggeredSfxRef.current.clear();
      triggeredBleepRef.current.clear();
      if (bgVideoRef.current) {
        bgVideoRef.current.currentTime = vid.currentTime;
        bgVideoRef.current.play().catch(() => undefined);
      }
      if (bottomVideoRef.current) {
        bottomVideoRef.current.currentTime = computeBottomTargetTime(vid.currentTime);
        bottomVideoRef.current.play().catch(() => undefined);
      }
      syncBackgroundMusicToVideoTime(vid.currentTime, true);
      await vid.play().catch(() => undefined);
      setIsPlaying(true);
    } else {
      vid.pause();
      if (bgVideoRef.current) bgVideoRef.current.pause();
      if (bottomVideoRef.current) bottomVideoRef.current.pause();
      if (musicAudioRef.current) musicAudioRef.current.pause();
      triggeredSfxRef.current.clear();
      triggeredBleepRef.current.clear();
      setIsPlaying(false);
      setLiveTime(vid.currentTime);
      onTimeUpdate(vid.currentTime);
    }
  };

  // Sync playback rate on main, blurred background, split bottom video, and music
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
    if (bgVideoRef.current) bgVideoRef.current.playbackRate = playbackRate;
    if (bottomVideoRef.current) bottomVideoRef.current.playbackRate = playbackRate;
    if (musicAudioRef.current) musicAudioRef.current.playbackRate = playbackRate;
  }, [playbackRate, clip.id, clip.cropMode, secondaryProject?.id]);

  // Pause active playback while Regenerate All AI runs
  useEffect(() => {
    if (!isRegeneratingAi) return;
    if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
    if (bgVideoRef.current && !bgVideoRef.current.paused) bgVideoRef.current.pause();
    if (bottomVideoRef.current && !bottomVideoRef.current.paused) bottomVideoRef.current.pause();
    triggeredSfxRef.current.clear();
    setIsPlaying(false);
  }, [isRegeneratingAi]);

  // Editor keyboard shortcuts (Space, Left/Right, I/O, M)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const delta = e.shiftKey ? 5 : 1;
        seekTo(Math.max(clip.startTime, liveTime - delta));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const delta = e.shiftKey ? 5 : 1;
        seekTo(Math.min(clip.endTime, liveTime + delta));
      } else if (e.key === 'm' || e.key === 'M') {
        setIsMuted((prev) => !prev);
      } else if ((e.key === 'i' || e.key === 'I') && liveTime < clip.endTime - 1.5) {
        onUpdateClip({ startTime: Number(liveTime.toFixed(2)) });
      } else if ((e.key === 'o' || e.key === 'O') && liveTime > clip.startTime + 1.5) {
        onUpdateClip({ endTime: Number(liveTime.toFixed(2)) });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [liveTime, clip.startTime, clip.endTime, isPlaying]);

  const seekTo = (t: number) => {
    const vid = videoRef.current;
    const clamped = Math.max(0, Math.min(project.duration, t));
    if (vid) {
      vid.currentTime = clamped;
    }
    if (bgVideoRef.current) {
      bgVideoRef.current.currentTime = clamped;
    }
    if (bottomVideoRef.current) {
      bottomVideoRef.current.currentTime = computeBottomTargetTime(clamped);
    }
    triggeredSfxRef.current.clear();
    syncBackgroundMusicToVideoTime(clamped, isPlaying);
    setLiveTime(clamped);
    onTimeUpdate(clamped);
  };

  const autoEditFrame = useMemo(() => evaluateAutoEditFrame(clip, liveTime), [clip, liveTime]);

  const captionOffset = clip.captionOffset || 0;
  const captionTime = liveTime - captionOffset;

  const cinematicGlowBeatIndexMap = useMemo(() => {
    if (clip.captionAnimation !== 'cinematic-glow') return new Map<string, number>();
    return buildCinematicGlowInRangeIndexMap({
      captions: clip.captions,
      clipStart: clip.startTime,
      clipEnd: clip.endTime,
      captionOffset,
    });
  }, [clip.captionAnimation, clip.captions, clip.startTime, clip.endTime, captionOffset]);

  const activeCaption: CaptionBeat | undefined = useMemo(() => {
    if (
      clip.captionStyle === 'none' &&
      clip.captionAnimation !== 'neon-outline' &&
      clip.captionAnimation !== 'cinematic-neon' &&
      clip.captionAnimation !== 'cinematic-glow'
    ) {
      return undefined;
    }
    return clip.captions.find((b, idx) => {
      const next = clip.captions[idx + 1];
      const touchesNext = Boolean(next && Math.abs(next.start - b.end) < 0.02);
      return captionTime >= b.start && (touchesNext ? captionTime < b.end : captionTime <= b.end);
    });
  }, [clip.captions, clip.captionStyle, clip.captionAnimation, captionTime]);

  // Pointer dragging on timeline
  useEffect(() => {
    if (!draggingHandle) return;
    const handleMove = (e: PointerEvent) => {
      const el = timelineRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const t = Number((ratio * project.duration).toFixed(2));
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
  }, [draggingHandle, clip.startTime, clip.endTime, project.duration]);

  // Aspect ratio frame classes
  const stageBoxClass =
    clip.aspectRatio === '9:16'
      ? 'w-[220px] sm:w-[290px] aspect-[9/16]'
      : clip.aspectRatio === '1:1'
      ? 'w-[260px] sm:w-[360px] aspect-square'
      : 'w-full max-w-[600px] aspect-video';

  const effectiveCropMode = autoEditFrame.activeCropMode;
  const splitRatio = Math.max(0.25, Math.min(0.75, autoEditFrame.activeSplitRatio));
  const stageAR = clip.aspectRatio === '9:16' ? 9 / 16 : clip.aspectRatio === '1:1' ? 1 : 16 / 9;

  const captionPosStyle: React.CSSProperties | undefined =
    effectiveCropMode === 'split' && clip.captionPosition === 'middle'
      ? { top: `${Math.round(splitRatio * 100)}%`, transform: 'translateY(-50%)' }
      : undefined;

  const captionPosClass =
    clip.captionPosition === 'top'
      ? 'top-[12%]'
      : clip.captionPosition === 'middle'
      ? effectiveCropMode === 'split'
        ? ''
        : 'top-1/2 -translate-y-1/2'
      : 'bottom-[12%]';

  const captionSizeClass =
    clip.captionSize === 'sm'
      ? 'text-sm sm:text-base'
      : clip.captionSize === 'lg'
      ? 'text-xl sm:text-2xl'
      : 'text-base sm:text-lg';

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
      const fallbackIdx = clip.captions.findIndex((b) => b.id === beat.id);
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
    const beatIdx = Math.max(0, clip.captions.findIndex((c) => c.id === beat.id));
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
        ? 'bg-white/95 text-slate-950 px-3.5 py-1.5 rounded-lg shadow-lg font-bold tracking-tight'
        : resolvedStyle === 'serif'
        ? 'bg-black/80 text-slate-50 px-3 py-1 rounded font-serif tracking-normal'
        : isAeGlowStyle
        ? `${aeGlowClass} font-sans font-semibold tracking-tight px-2.5 py-1`
        : isSpeedViral
        ? 'text-white font-display font-extrabold tracking-[-0.02em] [text-shadow:0_3px_0_#090D11,0_-2px_0_#090D11,3px_0_0_#090D11,-3px_0_0_#090D11,2px_2px_0_#090D11,-2px_-2px_0_#090D11,0_6px_14px_rgba(0,0,0,0.95)]'
        : 'text-white font-display font-bold tracking-tight [text-shadow:0_2px_0_#090D11,0_-1px_0_#090D11,2px_0_0_#090D11,-2px_0_0_#090D11,0_4px_12px_rgba(0,0,0,0.95)]';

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
          className={`inline-block max-w-[88%] text-center leading-tight ${captionSizeClass} ${containerStyle} ${wordEntrance}`}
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
        className={`inline-block max-w-[88%] text-center leading-snug ${captionSizeClass} ${containerStyle} ${entranceClass}`}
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

  const skullVariant = clip.skullConfig?.variant || 'classic-phonk';
  const skullPosition = clip.skullConfig?.position || 'center';
  const skullScale = Math.max(0.6, Math.min(1.6, Number(clip.skullConfig?.scale ?? 1.0)));

  const endingFreezeDur = useMemo(
    () =>
      getEndingFreezeDurationSec(
        clip.endingEffect,
        clipDuration,
        clip.skullConfig?.freezeDurationSec
      ),
    [clip.endingEffect, clipDuration, clip.skullConfig?.freezeDurationSec]
  );
  const endingFreezeStartRel = Math.max(0.2, clipDuration - endingFreezeDur);
  const isEndingFxActive =
    endingFreezeDur > 0 && relCurrent >= endingFreezeStartRel;
  const relInEnding = isEndingFxActive ? Math.max(0, relCurrent - endingFreezeStartRel) : 0;
  const isSkullEnding = clip.endingEffect === 'skull' && isEndingFxActive;
  const skullEndingFadeOutAlpha =
    isSkullEnding && endingFreezeDur > 0.9
      ? Math.max(0, Math.min(0.84, ((relInEnding - Math.max(0.4, endingFreezeDur - 0.85)) / 0.85) * 0.84))
      : 0;
  const skullEntryFlashAlpha =
    isSkullEnding && relInEnding <= (skullVariant === 'gta-police' ? 0.38 : 0.24)
      ? (1 - relInEnding / (skullVariant === 'gta-police' ? 0.38 : 0.24)) * 0.86
      : 0;
  const policeStrobePhaseIsBlue = Math.floor(relCurrent * 14) % 2 === 1;
  const baseVideoZoom = Math.max(0.5, Math.min(3.0, Number(clip.videoZoom ?? 1) || 1));

  useEffect(() => {
    if (!isSkullEnding) {
      if (freezeCapturedClipRef.current !== null) {
        freezeCapturedClipRef.current = null;
        setHasFreezeSnapshot(false);
      }
      return;
    }
    const freezeKey = `${clip.id}_${endingFreezeStartRel.toFixed(2)}_${effectiveCropMode}`;
    if (freezeCapturedClipRef.current === freezeKey) return;
    const vid = videoRef.current;
    const canvas = freezeCanvasRef.current;
    if (!vid || !canvas || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return;

    const w = Math.max(160, Math.round(stageSize.width));
    const h = Math.max(160, Math.round(stageSize.height));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    try {
      ctx.clearRect(0, 0, w, h);
      if (effectiveCropMode === 'split') {
        const topH = Math.round(h * splitRatio);
        const botH = h - topH;
        const drawCover = (
          el: HTMLVideoElement,
          dx: number,
          dy: number,
          dw: number,
          dh: number,
          focus: SplitRegionConfig
        ) => {
          const vw = el.videoWidth || 1280;
          const vh = el.videoHeight || 720;
          const srcAR = vw / vh;
          const dstAR = dw / dh;
          const z = Math.max(1, focus.zoom || 1);
          const cropW = (srcAR > dstAR ? vh * dstAR : vw) / z;
          const cropH = (srcAR > dstAR ? vh : vw / dstAR) / z;
          const sx = Math.max(0, Math.min(vw - cropW, (focus.x ?? 0.5) * vw - cropW / 2));
          const sy = Math.max(0, Math.min(vh - cropH, (focus.y ?? 0.5) * vh - cropH / 2));
          ctx.drawImage(el, sx, sy, cropW, cropH, dx, dy, dw, dh);
        };
        drawCover(vid, 0, 0, w, topH, autoEditFrame.topCrop);
        const botEl = bottomVideoRef.current && bottomVideoRef.current.readyState >= 2 ? bottomVideoRef.current : vid;
        drawCover(botEl, 0, topH, w, botH, autoEditFrame.bottomCrop);
      } else if (effectiveCropMode === 'fit') {
        ctx.fillStyle = '#090D11';
        ctx.fillRect(0, 0, w, h);
        const vw = vid.videoWidth;
        const vh = vid.videoHeight;
        const scale = Math.min(w / vw, h / vh) * baseVideoZoom;
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.drawImage(vid, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        const vw = vid.videoWidth;
        const vh = vid.videoHeight;
        const srcAR = vw / vh;
        const dstAR = w / h;
        const z = Math.max(0.5, baseVideoZoom);
        const cropW = (srcAR > dstAR ? vh * dstAR : vw) / z;
        const cropH = (srcAR > dstAR ? vh : vw / dstAR) / z;
        const sx = Math.max(0, Math.min(vw - cropW, autoEditFrame.stageFocusX * vw - cropW / 2));
        const sy = Math.max(0, Math.min(vh - cropH, autoEditFrame.stageFocusY * vh - cropH / 2));
        ctx.drawImage(vid, sx, sy, cropW, cropH, 0, 0, w, h);
      }
      freezeCapturedClipRef.current = freezeKey;
      setHasFreezeSnapshot(true);
    } catch {
      // Cross-origin or empty frame fallback: video still pauses visually via filter
    }
  }, [isSkullEnding, clip.id, endingFreezeStartRel, effectiveCropMode, stageSize.width, stageSize.height, splitRatio, baseVideoZoom]);

  const sharpVal = Math.max(0, Math.min(100, Number(clip.sharpness ?? 0)));

  const ccB = 1 + (Number(clip.ccBrightness ?? 0) / 100);
  const ccC = 1 + (Number(clip.ccContrast ?? 0) / 100);
  const ccS = Math.max(0, 1 + (Number(clip.ccSaturation ?? 0) / 100));
  const hasCcSliders =
    Boolean(clip.ccBrightness) || Boolean(clip.ccContrast) || Boolean(clip.ccSaturation);

  const presetFilterCss =
    clip.colorGrade === 'speed-crisp'
      ? 'contrast(1.2) saturate(1.32) brightness(1.02)'
      : clip.colorGrade === 'viral-hdr'
      ? 'contrast(1.1) saturate(1.35) brightness(1.02)'
      : clip.colorGrade === 'crisp-punch'
      ? 'contrast(1.18) saturate(1.24) brightness(1.01)'
      : clip.colorGrade === 'cinematic'
      ? 'contrast(1.14) saturate(0.88) brightness(0.98)'
      : clip.colorGrade === 'warm-glow'
      ? 'contrast(1.08) saturate(1.22) brightness(1.02) sepia(0.14)'
      : clip.colorGrade === 'cool-neon'
      ? 'contrast(1.15) saturate(1.28) hue-rotate(-8deg)'
      : clip.colorGrade === 'high-contrast'
      ? 'contrast(1.28) saturate(0.58) brightness(0.98)'
      : '';

  const ccAdjustCss = hasCcSliders
    ? `brightness(${ccB.toFixed(2)}) contrast(${ccC.toFixed(2)}) saturate(${ccS.toFixed(2)})`
    : '';
  // Use GPU-native contrast/clarity preview instead of SVG url() filter which blacks out hardware <video> in iframes; true FFmpeg unsharp runs on MP4 export.
  const sharpFilterCss =
    sharpVal > 0
      ? `contrast(${(1 + (sharpVal / 100) * 0.12).toFixed(2)}) saturate(${(1 + (sharpVal / 100) * 0.08).toFixed(2)})`
      : '';
  const hasFlashNow =
    !autoEditFrame.unchangedHold &&
    (Boolean(activeCueFlash) ||
      Boolean(autoEditFrame.transitionFlashColor && autoEditFrame.transitionFlashAlpha > 0.08) ||
      Boolean(clip.impactFlash && activePulseIdx >= 0));
  const isPoliceFlashNow =
    activeCueFlash?.flashColor === 'police' ||
    autoEditFrame.transitionFlashColor === 'police' ||
    (Boolean(clip.impactFlash && activePulseIdx >= 0) && clip.impactFlashMode === 'police');
  const isWhiteFlashNow =
    !isPoliceFlashNow &&
    (activeCueFlash?.flashColor === 'white' ||
      autoEditFrame.transitionFlashColor === 'white' ||
      (Boolean(clip.impactFlash && activePulseIdx >= 0) &&
        (clip.impactFlashMode === 'white' || clip.aiEditStyle === 'phonk-skull')));
  const impactFlashCss = hasFlashNow
    ? isWhiteFlashNow
      ? 'brightness(1.48) contrast(1.06) saturate(0.95)'
      : isPoliceFlashNow
      ? 'brightness(1.18) contrast(1.15) saturate(1.25)'
      : 'blur(1.2px) brightness(1.18) saturate(1.24)'
    : '';
  const transitionBlurCss =
    autoEditFrame.transitionBlurPx > 0.05
      ? `blur(${autoEditFrame.transitionBlurPx.toFixed(1)}px)`
      : '';
  const combinedNormalFilter =
    [presetFilterCss, ccAdjustCss, sharpFilterCss, impactFlashCss, transitionBlurCss]
      .filter(Boolean)
      .join(' ') || 'none';

  const stageVideoFilter = isEndingFxActive
    ? isSkullEnding
      ? skullVariant === 'manga-contrast'
        ? 'saturate(0.05) contrast(1.65) brightness(0.72)'
        : skullVariant === 'crimson-rage'
        ? 'saturate(0.32) contrast(1.42) brightness(0.74)'
        : skullVariant === 'gta-police'
        ? 'saturate(0.24) contrast(1.38) brightness(0.76)'
        : 'saturate(0.16) contrast(1.34) brightness(0.76)'
      : 'saturate(0.18) contrast(1.22) brightness(0.82)'
    : combinedNormalFilter;

  const skullEntryZoom =
    isSkullEnding && relInEnding < 0.28
      ? 1 + 0.06 * (1 - relInEnding / 0.28)
      : 1;

  const pulseScale =
    !autoEditFrame.unchangedHold &&
    clip.aiEditStyle !== 'viral-podcast' &&
    clip.beatPulse &&
    activePulseIdx >= 0
      ? 1 + 0.08 * Math.max(0, 1 - Math.abs(relCurrent - (pulseTimes[activePulseIdx] + 0.1)) / 0.14)
      : 1;
  const fxStageScale = autoEditFrame.unchangedHold
    ? 1
    : Number((pulseScale * autoEditFrame.stageZoom * skullEntryZoom).toFixed(4));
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
  const stageTransformParts: string[] = [];
  if (Math.abs(autoEditFrame.transitionGlitchX) > 0.2) {
    stageTransformParts.push(`translateX(${autoEditFrame.transitionGlitchX.toFixed(1)}px)`);
  }
  if (Math.abs(combinedStageScale - 1) > 0.002) {
    stageTransformParts.push(`scale(${combinedStageScale})`);
  }
  const stageTransformOrigin = `${Math.round(autoEditFrame.stageFocusX * 100)}% ${Math.round(autoEditFrame.stageFocusY * 100)}%`;
  // Never trigger camera shake during white exposure flashes or in phonk-skull style unless impactShake is explicitly toggled on
  const shakeAllowed = clip.aiEditStyle !== 'phonk-skull' || Boolean(clip.impactShake);
  const stageShakeActive =
    !autoEditFrame.unchangedHold &&
    shakeAllowed &&
    !isWhiteFlashNow &&
    (Boolean(clip.impactShake && activePulseIdx >= 0) || autoEditFrame.shakeActive);

  const handlePrimaryLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const initSeek = clip.startTime <= 0.01 && project.duration > 0.2 ? 0.02 : clip.startTime;
    if (Math.abs(vid.currentTime - initSeek) > 0.05) {
      vid.currentTime = initSeek;
    }
    if (bgVideoRef.current && Math.abs(bgVideoRef.current.currentTime - initSeek) > 0.08) {
      bgVideoRef.current.currentTime = initSeek;
    }
    if (bottomVideoRef.current) {
      const bt = computeBottomTargetTime(initSeek);
      if (Math.abs(bottomVideoRef.current.currentTime - bt) > 0.08) {
        bottomVideoRef.current.currentTime = bt;
      }
    }
    setLiveTime(clip.startTime);
    setVideoError(null);
    if (vid.readyState >= 2) {
      setVideoReady(true);
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-between h-full space-y-3">
      {isRegeneratingAi && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-50 rounded-xl bg-black/85 backdrop-blur-md border border-white/20 flex flex-col items-center justify-center gap-4 px-6 text-center shadow-2xl"
        >
          <div className="relative flex items-center justify-center w-16 h-16">
            <span className="absolute inset-0 rounded-full border-4 border-white/20 border-t-white animate-spin" />
            <Sparkles className="w-6 h-6 text-white" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-sm">
            <p className="text-base sm:text-lg font-display font-bold text-white">
              Regenerating All AI Effects...
            </p>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Listening to audio, syncing word-by-word subtitles, writing white-label hook banner, and placing Auto SFX.
            </p>
          </div>
        </div>
      )}

      {/* Aspect-Ratio Preview Stage */}
      <div className="w-full flex-1 flex items-center justify-center min-h-[240px] sm:min-h-[300px]">
        <div
          ref={stageBoxRef}
          onClick={togglePlay}
          className={`relative ${stageBoxClass} rounded-xl overflow-hidden bg-black border border-zinc-300 shadow-md cursor-pointer select-none group`}
        >
          {/* Video Layer (Fill, Fit, or Top/Bottom Reaction Split) */}
          <div
            style={{
              filter: stageVideoFilter,
              transform: stageTransformParts.length > 0 ? stageTransformParts.join(' ') : undefined,
              transformOrigin: stageTransformOrigin,
            }}
            className={`absolute inset-0 transition-[filter] duration-150 ${
              stageShakeActive ? 'animate-klip-impact-shake' : ''
            }`}
          >
            {clip.cropMode === 'split' || effectiveCropMode === 'split' ? (
              <div className="relative w-full h-full flex flex-col">
                {/* Top Pane (Facecam / Primary Speaker) */}
                <div
                  className="relative w-full overflow-hidden bg-black transition-[height] duration-150"
                  style={{
                    height:
                      effectiveCropMode !== 'split'
                        ? '100%'
                        : `${Math.round(splitRatio * 100)}%`,
                  }}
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
                      setVideoError(null);
                    }}
                    onCanPlay={() => {
                      setVideoReady(true);
                      setVideoError(null);
                    }}
                    onCanPlayThrough={() => {
                      setVideoReady(true);
                      setVideoError(null);
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onPlaying={() => {
                      setIsPlaying(true);
                      setVideoReady(true);
                      setVideoError(null);
                    }}
                    onSeeked={() => {
                      if (videoRef.current && videoRef.current.readyState >= 2) {
                        setVideoReady(true);
                      }
                    }}
                    onError={handleVideoElementError}
                    onTimeUpdate={() => {
                      if (videoRef.current && videoRef.current.paused) {
                        setLiveTime(videoRef.current.currentTime);
                        onTimeUpdate(videoRef.current.currentTime);
                      }
                    }}
                    onEnded={() => setIsPlaying(false)}
                    style={
                      effectiveCropMode === 'split'
                        ? computeSplitVideoStyle(
                            project.width,
                            project.height,
                            stageAR / splitRatio,
                            autoEditFrame.topCrop
                          )
                        : fillZoomOutStyle
                        ? fillZoomOutStyle
                        : {
                            width: '100%',
                            height: '100%',
                            objectFit: effectiveCropMode === 'fit' ? 'contain' : 'cover',
                            objectPosition: `${Math.round(autoEditFrame.stageFocusX * 100)}% ${Math.round(autoEditFrame.stageFocusY * 100)}%`,
                          }
                    }
                  />
                </div>

                {/* Bottom Pane (Gameplay / Main Action or 2nd Video) */}
                <div
                  className="relative w-full overflow-hidden bg-black transition-[height] duration-150"
                  style={{
                    height:
                      effectiveCropMode !== 'split'
                        ? '0%'
                        : `${100 - Math.round(splitRatio * 100)}%`,
                  }}
                >
                  <video
                    ref={bottomVideoRef}
                    src={secondaryProject ? mediaUrl(secondaryProject.sourceUrl) : videoSrc}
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
                      secondaryProject ? secondaryProject.width : project.width,
                      secondaryProject ? secondaryProject.height : project.height,
                      stageAR / Math.max(0.2, 1 - splitRatio),
                      autoEditFrame.bottomCrop
                    )}
                  />
                </div>

                {/* Divider Line */}
                {effectiveCropMode === 'split' && clip.splitDivider !== false && (
                  <div
                    aria-hidden="true"
                    style={{ top: `${Math.round(splitRatio * 100)}%` }}
                    className="absolute inset-x-0 h-[3px] -translate-y-1/2 bg-[#090D11]/95 pointer-events-none z-10"
                  />
                )}
              </div>
            ) : (
              <>
                {effectiveCropMode === 'fit' && (
                  <video
                    ref={bgVideoRef}
                    src={videoSrc}
                    muted
                    playsInline
                    preload="metadata"
                    aria-hidden="true"
                    onLoadedMetadata={() => {
                      if (bgVideoRef.current) {
                        bgVideoRef.current.currentTime =
                          clip.startTime <= 0.01 && project.duration > 0.2 ? 0.02 : clip.startTime;
                      }
                    }}
                    className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-70 pointer-events-none"
                  />
                )}

                <video
                  ref={videoRef}
                  src={videoSrc}
                  muted={isMuted}
                  playsInline
                  preload="auto"
                  onLoadedMetadata={handlePrimaryLoadedMetadata}
                  onLoadedData={() => {
                    setVideoReady(true);
                    setVideoError(null);
                  }}
                  onCanPlay={() => {
                    setVideoReady(true);
                    setVideoError(null);
                  }}
                  onCanPlayThrough={() => {
                    setVideoReady(true);
                    setVideoError(null);
                  }}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onPlaying={() => {
                    setIsPlaying(true);
                    setVideoReady(true);
                    setVideoError(null);
                  }}
                  onSeeked={() => {
                    if (videoRef.current && videoRef.current.readyState >= 2) {
                      setVideoReady(true);
                    }
                  }}
                  onError={handleVideoElementError}
                  onTimeUpdate={() => {
                    if (videoRef.current && videoRef.current.paused) {
                      setLiveTime(videoRef.current.currentTime);
                      onTimeUpdate(videoRef.current.currentTime);
                    }
                  }}
                  onEnded={() => setIsPlaying(false)}
                  style={
                    fillZoomOutStyle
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
                  className={
                    fillZoomOutStyle
                      ? 'z-10'
                      : `relative z-10 w-full h-full ${
                          effectiveCropMode === 'fill' ? 'object-cover' : 'object-contain'
                        }`
                  }
                />
              </>
            )}

            {/* Freeze-frame visual snapshot canvas for Phonk Skull ending */}
            <canvas
              ref={freezeCanvasRef}
              aria-hidden="true"
              className={`absolute inset-0 z-14 w-full h-full pointer-events-none ${
                isSkullEnding && hasFreezeSnapshot ? 'block' : 'hidden'
              }`}
            />
          </div>

          {musicTrackUrl && (
            <audio
              ref={musicAudioRef}
              src={musicTrackUrl}
              preload="auto"
              aria-hidden="true"
            />
          )}

          {!videoReady && !videoError && (
            <div className="absolute inset-0 z-12 flex flex-col items-center justify-center gap-2 bg-black/65 pointer-events-none">
              <span className="w-7 h-7 rounded-full border-2 border-white/25 border-t-white animate-spin" />
              <span className="text-[11px] font-medium text-zinc-200">Loading video preview...</span>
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
                  setVideoError(null);
                  setVideoReady(false);
                  recoveryStageRef.current = 'direct';
                  recoveringRef.current = false;
                  setPreviewFallbackUrl(null);
                  setBlobFallbackUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return null;
                  });
                  setVideoRetryNonce((n) => n + 1);
                }}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold cursor-pointer"
              >
                Reload Preview
              </button>
            </div>
          )}

          {/* Cue-Synced Green / Red / White / Police Strobe Flash Overlay */}
          {!autoEditFrame.unchangedHold && activeCueFlash && !isEndingFxActive && (
            <div
              key={`cue_flash_${activeCueFlash.id}_${activeCueFlash.flashColor}`}
              aria-hidden="true"
              style={{
                background:
                  activeCueFlash.flashColor === 'police'
                    ? policeStrobePhaseIsBlue
                      ? 'radial-gradient(circle at 50% 45%, rgba(59,130,246,0.72) 0%, rgba(37,99,235,0.44) 55%, rgba(29,78,216,0.22) 100%)'
                      : 'radial-gradient(circle at 50% 45%, rgba(239,68,68,0.72) 0%, rgba(220,38,38,0.44) 55%, rgba(185,28,28,0.22) 100%)'
                    : activeCueFlash.flashColor === 'white'
                    ? 'radial-gradient(circle at 50% 45%, rgba(255,252,235,0.92) 0%, rgba(255,244,205,0.62) 58%, rgba(255,235,175,0.34) 100%)'
                    : activeCueFlash.flashColor === 'green'
                    ? 'radial-gradient(circle at 50% 45%, rgba(74,222,128,0.62) 0%, rgba(34,197,94,0.36) 58%, rgba(22,163,74,0.20) 100%)'
                    : 'radial-gradient(circle at 50% 45%, rgba(248,113,113,0.64) 0%, rgba(239,68,68,0.38) 58%, rgba(185,28,28,0.22) 100%)',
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
                  background:
                    autoEditFrame.transitionFlashColor === 'police'
                      ? policeStrobePhaseIsBlue
                        ? 'radial-gradient(circle at 50% 45%, rgba(59,130,246,0.76) 0%, rgba(37,99,235,0.45) 55%, rgba(29,78,216,0.22) 100%)'
                        : 'radial-gradient(circle at 50% 45%, rgba(239,68,68,0.76) 0%, rgba(220,38,38,0.45) 55%, rgba(185,28,28,0.22) 100%)'
                      : autoEditFrame.transitionFlashColor === 'white'
                      ? 'radial-gradient(circle at 50% 45%, rgba(255,252,235,0.94) 0%, rgba(255,245,210,0.68) 58%, rgba(255,236,185,0.38) 100%)'
                      : autoEditFrame.transitionFlashColor === 'green'
                      ? 'radial-gradient(circle at 50% 45%, rgba(74,222,128,0.68) 0%, rgba(34,197,94,0.35) 60%, transparent 100%)'
                      : autoEditFrame.transitionFlashColor === 'red'
                      ? 'radial-gradient(circle at 50% 45%, rgba(248,113,113,0.72) 0%, rgba(239,68,68,0.38) 60%, transparent 100%)'
                      : 'radial-gradient(circle at 50% 45%, rgba(255,224,115,0.66) 0%, rgba(249,115,22,0.32) 60%, transparent 100%)',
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

          {/* Rage / Impact Flash Overlay (Auto Gold+Crimson, Green, Red, White, or Police Strobe) */}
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
                background:
                  clip.impactFlashMode === 'police'
                    ? policeStrobePhaseIsBlue
                      ? 'radial-gradient(circle at 50% 45%, rgba(59,130,246,0.74) 0%, rgba(37,99,235,0.44) 55%, rgba(29,78,216,0.2) 100%)'
                      : 'radial-gradient(circle at 50% 45%, rgba(239,68,68,0.74) 0%, rgba(220,38,38,0.44) 55%, rgba(185,28,28,0.2) 100%)'
                    : clip.impactFlashMode === 'white' || clip.aiEditStyle === 'phonk-skull'
                    ? 'radial-gradient(circle at 50% 45%, rgba(255,252,235,0.92) 0%, rgba(255,244,205,0.62) 58%, rgba(255,236,185,0.32) 100%)'
                    : clip.impactFlashMode === 'green'
                    ? 'radial-gradient(circle at 50% 42%, rgba(74,222,128,0.56) 0%, rgba(34,197,94,0.32) 55%, rgba(22,163,74,0.16) 90%)'
                    : clip.impactFlashMode === 'red' || activePulseIdx % 2 !== 0
                    ? 'radial-gradient(circle at 50% 42%, rgba(248,113,113,0.58) 0%, rgba(239,68,68,0.34) 55%, rgba(185,28,28,0.18) 90%)'
                    : 'radial-gradient(circle at 50% 42%, rgba(255,212,71,0.44) 0%, rgba(249,115,22,0.22) 55%, transparent 86%)',
              }}
              className="absolute inset-0 z-15 pointer-events-none mix-blend-screen animate-klip-rage-flash"
            />
          )}

          {/* Ending tint wash + vignette + center flare (when busted/wasted/tbc/skull active) */}
          {isEndingFxActive && (
            <>
              <div
                aria-hidden="true"
                style={
                  clip.endingEffect === 'skull'
                    ? skullVariant === 'crimson-rage'
                      ? {
                          background:
                            'radial-gradient(circle at 50% 46%, rgba(239,68,68,0.14) 0%, rgba(55,6,10,0.62) 55%, rgba(8,0,2,0.92) 96%)',
                        }
                      : skullVariant === 'gta-police'
                      ? {
                          background:
                            'radial-gradient(circle at 30% 42%, rgba(239,68,68,0.16) 0%, rgba(10,12,24,0.62) 54%, rgba(2,4,12,0.92) 96%), radial-gradient(circle at 70% 48%, rgba(59,130,246,0.16) 0%, transparent 60%)',
                        }
                      : skullVariant === 'manga-contrast'
                      ? {
                          background:
                            'radial-gradient(circle at 50% 46%, rgba(255,255,255,0.08) 0%, rgba(4,4,6,0.68) 54%, rgba(0,0,0,0.95) 96%)',
                        }
                      : {
                          background:
                            'radial-gradient(circle at 50% 46%, rgba(255,255,255,0.06) 0%, rgba(10,12,16,0.52) 52%, rgba(0,0,0,0.88) 96%)',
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
              {isSkullEnding && skullEndingFadeOutAlpha > 0.01 && (
                <div
                  aria-hidden="true"
                  style={{ opacity: skullEndingFadeOutAlpha }}
                  className="absolute inset-0 z-16 bg-black pointer-events-none"
                />
              )}
              {isSkullEnding && skullEntryFlashAlpha > 0.02 && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: skullEntryFlashAlpha,
                    background:
                      skullVariant === 'gta-police'
                        ? policeStrobePhaseIsBlue
                          ? 'radial-gradient(circle at 50% 45%, rgba(59,130,246,0.92) 0%, rgba(37,99,235,0.55) 60%, transparent 100%)'
                          : 'radial-gradient(circle at 50% 45%, rgba(239,68,68,0.92) 0%, rgba(220,38,38,0.55) 60%, transparent 100%)'
                        : skullVariant === 'crimson-rage'
                        ? 'radial-gradient(circle at 50% 45%, rgba(248,113,113,0.94) 0%, rgba(220,38,38,0.56) 60%, transparent 100%)'
                        : 'radial-gradient(circle at 50% 45%, rgba(255,252,235,0.95) 0%, rgba(255,244,210,0.62) 60%, transparent 100%)',
                  }}
                  className="absolute inset-0 z-26 pointer-events-none mix-blend-screen"
                />
              )}
            </>
          )}

          {/* Cinematic Neon Dual-Line Smoky Orange/Red Atmosphere + Floating Ember Particles */}
          {clip.captionAnimation === 'cinematic-neon' &&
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
          {(() => {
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

            return (
              <div
                aria-hidden="true"
                style={{
                  left: `${metrics.bannerX}px`,
                  top: `${metrics.bannerY}px`,
                  width: `${metrics.bannerW}px`,
                  height: `${metrics.bannerH}px`,
                  backgroundColor: ghb.backgroundColor,
                  paddingLeft: `${metrics.padX}px`,
                  paddingRight: `${metrics.padX}px`,
                  opacity: frame.bannerOpacity,
                  transform: bannerTransform,
                  transformOrigin: 'center center',
                  clipPath: bannerClipPath,
                }}
                className={`absolute z-30 pointer-events-none select-none flex flex-col justify-center overflow-hidden ${justifyClass}`}
              >
                <div
                  style={{
                    opacity: frame.textOpacity,
                    transform: textTransform,
                    transformOrigin: textOrigin,
                    filter:
                      frame.textBlurPx > 0.05
                        ? `blur(${frame.textBlurPx.toFixed(2)}px)`
                        : undefined,
                  }}
                  className={`flex flex-col justify-center w-full ${justifyClass}`}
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
                      className="block whitespace-nowrap"
                    >
                      {line}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Pinned Tag (e.g. GTA 6 / Topic Label) */}
          {clip.pinnedTag && clip.pinnedTag.trim() && (
            <div className="absolute inset-x-0 bottom-[5%] z-20 flex justify-center pointer-events-none px-3">
              <span className="font-display font-bold text-sm sm:text-base tracking-wide text-fuchsia-400 uppercase [text-shadow:0_2px_0_#090D11,0_-1px_0_#090D11,2px_0_0_#090D11,-2px_0_0_#090D11,0_4px_10px_rgba(0,0,0,0.9)]">
                {clip.pinnedTag.trim()}
              </span>
            </div>
          )}

          {/* Watermark / Brand Logo Overlay (Draggable on preview) */}
          {clip.watermark?.enabled &&
            ((clip.watermark.type === 'image' && clip.watermark.imageDataUrl) ||
              (clip.watermark.type === 'text' && clip.watermark.text?.trim())) && (() => {
              const wm = clip.watermark!;
              const presetCoords =
                wm.position === 'top-left'
                  ? { x: 0, y: 0 }
                  : wm.position === 'top-right'
                  ? { x: 100, y: 0 }
                  : wm.position === 'bottom-left'
                  ? { x: 0, y: 100 }
                  : wm.position === 'center'
                  ? { x: 50, y: 50 }
                  : { x: 100, y: 100 };
              const wmX =
                wmDragPos?.x ??
                (typeof wm.x === 'number' ? Math.max(0, Math.min(100, wm.x)) : presetCoords.x);
              const wmY =
                wmDragPos?.y ??
                (typeof wm.y === 'number' ? Math.max(0, Math.min(100, wm.y)) : presetCoords.y);
              const wmOpacity = Math.max(0.1, Math.min(1, wm.opacity ?? 0.75));
              const wmScale = Math.max(0.2, Math.min(3.5, wm.scale ?? 1));

              const handleWmPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
                e.stopPropagation();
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
                      style={{ fontSize: `${Math.max(8, Math.round(13 * wmScale))}px` }}
                      className="font-display font-bold tracking-tight text-white whitespace-nowrap [text-shadow:0_1px_4px_rgba(0,0,0,0.9),0_0_2px_rgba(0,0,0,0.95)]"
                    >
                      {wm.text?.trim()}
                    </span>
                  )}
                </div>
              );
            })()}

          {/* Viral Ending Stamp + Emoji / Phonk Skull */}
          {isEndingFxActive && clip.endingEffect === 'skull' && (() => {
            const skullCenterTopPct =
              skullPosition === 'split-line' && effectiveCropMode === 'split'
                ? Math.round(splitRatio * 100)
                : skullPosition === 'top'
                ? 24
                : skullPosition === 'bottom'
                ? 76
                : 50;
            const mainW = Math.round(Math.min(180, Math.max(54, 112 * skullScale)));
            const echoW = Math.round(mainW * 1.82);
            const dropGlowColor =
              skullVariant === 'crimson-rage'
                ? 'rgba(239,68,68,0.65)'
                : skullVariant === 'gta-police'
                ? policeStrobePhaseIsBlue
                  ? 'rgba(59,130,246,0.7)'
                  : 'rgba(239,68,68,0.7)'
                : 'rgba(255,255,255,0.48)';

            return (
              <div
                className="absolute inset-0 z-25 pointer-events-none"
                style={{ opacity: Math.max(0.22, 1 - skullEndingFadeOutAlpha * 0.85) }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: `${skullCenterTopPct}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="flex flex-col items-center justify-center"
                >
                  {/* Faint ghosted echo behind main skull matching viral phonk/meme edit */}
                  <img
                    src="/assets/ending-skull.png"
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    style={{ width: `${echoW}px`, maxWidth: '75vw' }}
                    className="absolute aspect-square object-contain opacity-[0.2] blur-[1.2px] select-none"
                  />
                  {/* Main crisp Skull punchline */}
                  <img
                    src="/assets/ending-skull.png"
                    alt="Skull ending"
                    draggable={false}
                    style={{
                      width: `${mainW}px`,
                      filter: `drop-shadow(0 0 18px ${dropGlowColor})`,
                    }}
                    className="relative aspect-square object-contain animate-klip-ending-stamp select-none"
                  />
                  {clip.endingEmoji && clip.endingEmoji.trim() && (
                    <span className="mt-2 text-3xl sm:text-4xl animate-klip-bounce drop-shadow-lg">
                      {clip.endingEmoji.trim()}
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {isEndingFxActive &&
            clip.endingEffect &&
            clip.endingEffect !== 'none' &&
            clip.endingEffect !== 'skull' && (
            <div className="absolute inset-0 z-25 flex flex-col items-center justify-center gap-2 pointer-events-none px-4 pt-12">
              {clip.endingEmoji && clip.endingEmoji.trim() && (
                <span className="text-4xl sm:text-5xl animate-klip-bounce drop-shadow-lg">
                  {clip.endingEmoji.trim()}
                </span>
              )}
              <span
                className={`font-serif font-bold tracking-tight animate-klip-ending-stamp drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] ${
                  clip.endingEffect === 'wasted'
                    ? 'text-3xl sm:text-4xl text-red-400 lowercase [text-shadow:0_3px_0_#090D11,0_-2px_0_#090D11,3px_0_0_#090D11,-3px_0_0_#090D11]'
                    : clip.endingEffect === 'tbc'
                    ? 'text-lg sm:text-xl text-amber-300 uppercase tracking-widest bg-black/75 px-3 py-1 rounded'
                    : 'text-3xl sm:text-4xl text-slate-100 lowercase [text-shadow:0_3px_0_#090D11,0_-2px_0_#090D11,3px_0_0_#090D11,-3px_0_0_#090D11]'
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
          {(() => {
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

            const osStyle = normalizeAeStyle(clip.onScreenTextStyle || 'white-box');
            const isOsAeStyle = isAeGlowPreset(osStyle);
            const osAeGlowClass = getAeGlowClass(osStyle);
            const osFallbackGlow = isOsAeStyle || osStyle === 'white-box' || osStyle === 'lime-box' ? '' : 'ae-white-halo-text';
            const osBoxClass =
              osStyle === 'white-box'
                ? 'bg-white text-black px-3.5 py-1.5 rounded-lg shadow-xl border border-slate-200/80 font-display font-bold tracking-tight'
                : isOsAeStyle
                ? `${osAeGlowClass} font-sans font-semibold tracking-tight px-2.5 py-1`
                : osStyle === 'bold-white'
                ? 'text-white font-display font-bold tracking-tight [text-shadow:0_2px_10px_rgba(0,0,0,0.95),0_0_4px_rgba(0,0,0,1)]'
                : osStyle === 'lime-box'
                ? 'bg-lime-400 text-[#090D08] px-3 py-1.5 rounded-lg shadow-xl font-display font-bold tracking-tight'
                : osStyle === 'minimal'
                ? 'bg-slate-900/75 text-slate-50 px-3 py-1 rounded-md border border-white/15 font-medium tracking-normal backdrop-blur-sm'
                : 'bg-[#090D11]/85 text-white px-3.5 py-1.5 rounded-lg border border-white/15 shadow-xl font-display font-bold tracking-tight';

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
                  width: '90%',
                }}
                onPointerDown={handleOsPointerDown}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!osDidDragRef.current) {
                    togglePlay();
                  }
                }}
                title="Drag to adjust on-screen text position"
                className={`absolute z-22 flex flex-col items-center gap-1.5 touch-none cursor-grab active:cursor-grabbing ${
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

                  return (
                    <div
                      key={`${item.id}_${osAnim}`}
                      className={`inline-block max-w-full text-center text-sm sm:text-base leading-snug ${osAnimClass} ${osBoxClass}`}
                    >
                      {displayText}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Kinetic Caption Overlay */}
          {activeCaption && (
            <div
              style={{
                ...(captionPosStyle || {}),
                ...(autoEditFrame.captionScaleBoost > 1.01
                  ? {
                      transform: `${captionPosStyle?.transform ? `${captionPosStyle.transform} ` : ''}scale(${autoEditFrame.captionScaleBoost.toFixed(2)})`,
                    }
                  : {}),
              }}
              className={`absolute inset-x-0 z-20 px-3 flex justify-center pointer-events-none transition-transform duration-100 ${captionPosClass}`}
            >
              {renderStyledCaption(activeCaption)}
            </div>
          )}

          {/* TikTok / Reels / Shorts Safe Zone Guides (preview only) */}
          {showSafeZone && (
            <div className="absolute inset-0 z-25 pointer-events-none">
              <div className="absolute inset-x-3 top-[10%] bottom-[22%] border border-dashed border-lime-400/50 rounded-md" />
              <div className="absolute right-2.5 bottom-[24%] w-7 h-28 border border-dashed border-sky-400/50 rounded" />
              <span className="absolute top-2 left-3 text-[10px] font-mono text-lime-300/80 bg-black/60 px-1.5 py-0.5 rounded">
                Safe Zone
              </span>
            </div>
          )}

          {/* Subtle Play Icon Indicator on Pause */}
          {!isPlaying && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="w-12 h-12 rounded-full bg-black/75 border border-white/20 flex items-center justify-center text-white">
                <Play className="w-5 h-5 ml-0.5" aria-hidden="true" />
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Transport + Precision Trim Scrubber */}
      <div className="w-full space-y-2.5 rounded-xl border border-zinc-200 bg-white p-2.5 sm:p-3">
        {/* Transport Row */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause clip' : 'Play clip'}
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => seekTo(Math.max(clip.startTime, liveTime - 5))}
              title="Back 5 seconds"
              className="px-2.5 py-2 min-h-[40px] sm:min-h-0 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-800 text-xs font-mono flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>5s</span>
            </button>
            <button
              type="button"
              onClick={() => seekTo(Math.min(clip.endTime, liveTime + 5))}
              title="Forward 5 seconds"
              className="px-2.5 py-2 min-h-[40px] sm:min-h-0 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-800 text-xs font-mono flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>5s</span>
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              onClick={() => setIsMuted(!isMuted)}
              className="p-2 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-800 transition-colors cursor-pointer flex items-center justify-center"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setLoopClip(!loopClip)}
              aria-pressed={loopClip}
              className={`px-2.5 py-2 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap border ${
                loopClip
                  ? 'bg-zinc-950 text-white border-zinc-950 font-semibold'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Loop</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const speeds: Array<1 | 1.25 | 1.5 | 2> = [1, 1.25, 1.5, 2];
                const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
                setPlaybackRate(next);
              }}
              title="Cycle playback speed"
              className="px-2.5 py-2 min-h-[40px] sm:min-h-0 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-900 text-xs font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap"
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={() => setShowSafeZone(!showSafeZone)}
              aria-pressed={showSafeZone}
              title="Toggle Shorts/Reels safe zone guide"
              className={`px-2.5 py-2 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap border ${
                showSafeZone
                  ? 'bg-zinc-950 text-white border-zinc-950 font-semibold'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Frame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Safe Zone</span>
            </button>
          </div>

          <div className="text-xs font-mono tabular-nums text-zinc-600">
            <span className="text-zinc-950 font-semibold">{formatTimecode(relCurrent, true)}</span>
            <span className="text-zinc-400 mx-1.5">/</span>
            <span>{formatTimecode(clipDuration, true)}</span>
            <span className="text-zinc-500 ml-2.5">
              ({formatTimecode(clip.startTime)} – {formatTimecode(clip.endTime)})
            </span>
          </div>
        </div>

        {/* Filmstrip Range Scrubber */}
        <div
          ref={timelineRef}
          onPointerDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            seekTo(ratio * project.duration);
            setDraggingHandle('playhead');
          }}
          className="relative h-14 sm:h-12 rounded-lg overflow-hidden border border-zinc-300 bg-black select-none touch-none cursor-pointer"
        >
          {/* 8 Filmstrip frames */}
          <div className="grid grid-cols-8 h-full w-full opacity-75 pointer-events-none">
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
            className="absolute inset-y-0 left-0 bg-black/70 pointer-events-none"
            style={{ width: `${startPct}%` }}
          />
          <div
            className="absolute inset-y-0 right-0 bg-black/70 pointer-events-none"
            style={{ width: `${Math.max(0, 100 - endPct)}%` }}
          />

          {/* Active Clip Window */}
          <div
            className="absolute inset-y-0 border-y-2 border-white bg-white/15 pointer-events-none"
            style={{ left: `${startPct}%`, width: `${Math.max(0.5, endPct - startPct)}%` }}
          />

          {/* Left Trim Handle */}
          <div
            role="slider"
            aria-label="Clip start handle"
            aria-valuemin={0}
            aria-valuemax={clip.endTime}
            aria-valuenow={clip.startTime}
            onPointerDown={(e) => {
              e.stopPropagation();
              setDraggingHandle('start');
            }}
            style={{ left: `calc(${startPct}% - 8px)` }}
            className="absolute inset-y-0 w-4 sm:w-2.5 bg-white hover:bg-zinc-200 cursor-ew-resize z-20 flex items-center justify-center rounded-l-sm touch-none shadow-sm"
          >
            <span className="w-0.5 h-5 sm:h-4 bg-zinc-950 rounded-full" />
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
              setDraggingHandle('end');
            }}
            style={{ left: `calc(${endPct}% - 8px)` }}
            className="absolute inset-y-0 w-4 sm:w-2.5 bg-white hover:bg-zinc-200 cursor-ew-resize z-20 flex items-center justify-center rounded-r-sm touch-none shadow-sm"
          >
            <span className="w-0.5 h-5 sm:h-4 bg-zinc-950 rounded-full" />
          </div>

          {/* AI Editing Decision Spans on Scrubber */}
          {Array.isArray(clip.aiEditDecisions) &&
            clip.aiEditDecisions
              .filter((d) => d.enabled !== false)
              .map((d) => {
                const durDenom = Math.max(0.1, project.duration);
                const leftPct = (d.startTime / durDenom) * 100;
                const widthPct = Math.max(0.45, ((d.endTime - d.startTime) / durDenom) * 100);
                const barColor =
                  d.type === 'unchanged'
                    ? 'bg-zinc-400/75'
                    : d.type === 'punch-in' || d.type === 'zoom' || d.type === 'reaction'
                    ? 'bg-sky-400'
                    : d.type === 'transition'
                    ? 'bg-rose-400'
                    : d.type === 'caption-emphasis' || d.type === 'overlay'
                    ? 'bg-emerald-400'
                    : 'bg-violet-400';
                return (
                  <div
                    key={d.id}
                    title={`${AI_EDIT_EVENT_LABELS[d.type]}: ${d.label}`}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute top-0 h-1.5 ${barColor} z-20 pointer-events-none`}
                  />
                );
              })}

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
            className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)] z-30 pointer-events-none"
          />
        </div>

        {/* Fine Nudge Trim Controls */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500 w-10 sm:w-auto shrink-0">Start:</span>
            <button
              type="button"
              onClick={() => {
                const next = Math.max(0, Number((clip.startTime - 0.5).toFixed(2)));
                onUpdateClip({ startTime: next });
                seekTo(next);
              }}
              className="px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 rounded bg-white border border-zinc-200 hover:bg-zinc-100 font-mono text-zinc-800 cursor-pointer"
            >
              -0.5s
            </button>
            <button
              type="button"
              onClick={() => {
                const next = Math.min(clip.endTime - 1.5, Number((clip.startTime + 0.5).toFixed(2)));
                onUpdateClip({ startTime: next });
                seekTo(next);
              }}
              className="px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 rounded bg-white border border-zinc-200 hover:bg-zinc-100 font-mono text-zinc-800 cursor-pointer"
            >
              +0.5s
            </button>
            <button
              type="button"
              onClick={() => {
                if (liveTime < clip.endTime - 1.5) {
                  onUpdateClip({ startTime: Number(liveTime.toFixed(2)) });
                }
              }}
              className="flex-1 sm:flex-initial px-3 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 rounded bg-zinc-950 hover:bg-zinc-800 text-white font-medium cursor-pointer whitespace-nowrap"
            >
              Set In
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500 w-10 sm:w-auto shrink-0">End:</span>
            <button
              type="button"
              onClick={() => {
                const next = Math.max(clip.startTime + 1.5, Number((clip.endTime - 0.5).toFixed(2)));
                onUpdateClip({ endTime: next });
              }}
              className="px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 rounded bg-white border border-zinc-200 hover:bg-zinc-100 font-mono text-zinc-800 cursor-pointer"
            >
              -0.5s
            </button>
            <button
              type="button"
              onClick={() => {
                const next = Math.min(project.duration, Number((clip.endTime + 0.5).toFixed(2)));
                onUpdateClip({ endTime: next });
              }}
              className="px-2.5 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 rounded bg-white border border-zinc-200 hover:bg-zinc-100 font-mono text-zinc-800 cursor-pointer"
            >
              +0.5s
            </button>
            <button
              type="button"
              onClick={() => {
                if (liveTime > clip.startTime + 1.5) {
                  onUpdateClip({ endTime: Number(liveTime.toFixed(2)) });
                }
              }}
              className="flex-1 sm:flex-initial px-3 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 rounded bg-zinc-950 hover:bg-zinc-800 text-white font-medium cursor-pointer whitespace-nowrap"
            >
              Set Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
