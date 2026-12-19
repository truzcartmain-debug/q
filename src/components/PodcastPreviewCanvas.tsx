import React, { useEffect, useRef, useState } from 'react';
import { Eye, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type {
  PodcastShortProject,
  PodcastSpeaker,
  VideoProject,
} from '../types';
import {
  PODCAST_SUBTITLE_FONTS,
  clampNum,
  computeFaceTrackingZoomMultiplier,
  computeFullFramePlacement,
  computeSingleSpeakerPlacement,
  computeTwoSpeakerPlacements,
  evaluatePodcastKaraokeAtTime,
  findActiveBrollAtTime,
  findActiveShotAtTime,
} from '../lib/podcastStudio';
import { resolveColorCorrectionMath } from '../lib/colorCorrection';
import {
  BACKGROUND_MUSIC_TRACKS,
  getBackgroundMusicTimeAtClipRel,
} from '../lib/backgroundMusic';
import { SFX_BY_ID } from '../data/sfxLibrary';
import { resolveCinematicGlowCssFontStack } from '../lib/cinematicGlow';
import { renderCutoutSpeakerToCanvas } from '../lib/podcastCutout';
import { apiFetch, mediaUrl } from '../lib/api';
import { fetchBinaryInChunks } from '../lib/download';
import { CompactNumberInput } from './CompactNumberInput';

interface PodcastPreviewCanvasProps {
  project: VideoProject;
  short: PodcastShortProject;
  speakers: PodcastSpeaker[];
  waveformPeaks: number[];
  currentTime: number;
  isPlaying: boolean;
  onTimeUpdate: (t: number) => void;
  onPlayPause: (playing: boolean) => void;
  seekRequest: { time: number; seq: number } | null;
  onUpdateFx: (patch: Partial<PodcastShortProject['fx']>) => void;
  selectedSpeakerId?: string | null;
}

export const PodcastPreviewCanvas: React.FC<PodcastPreviewCanvasProps> = ({
  project,
  short,
  speakers,
  waveformPeaks,
  currentTime,
  isPlaying,
  onTimeUpdate,
  onPlayPause,
  seekRequest,
  onUpdateFx,
}) => {
  const [viewMode, setViewMode] = useState<'composited' | 'original'>('composited');
  const [mediaReady, setMediaReady] = useState(false);

  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const [primaryBlobUrl, setPrimaryBlobUrl] = useState<string | null>(null);
  const [bgmBlobUrl, setBgmBlobUrl] = useState<string | null>(null);
  const primaryBlobLoadingRef = useRef(false);
  const bgmBlobLoadingRef = useRef(false);
  const triggeredSfxRef = useRef<Set<string>>(new Set());
  const prevPlayTimeRef = useRef<number>(currentTime);
  const lastBgmSeekAtRef = useRef<number>(0);
  const lastParentSyncAtRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sfxBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const sfxFetchingRef = useRef<Set<string>>(new Set());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const brollCacheRef = useRef<
    Map<string, { kind: 'image' | 'video'; el: HTMLImageElement | HTMLVideoElement }>
  >(new Map());
  const logoCacheRef = useRef<{ dataUrl: string; img: HTMLImageElement } | null>(null);

  // Keep latest props available to RAF render loop without tearing down canvas
  const stateRef = useRef({
    project,
    short,
    speakers,
    waveformPeaks,
    viewMode,
    isPlaying,
    currentTime,
  });
  stateRef.current = {
    project,
    short,
    speakers,
    waveformPeaks,
    viewMode,
    isPlaying,
    currentTime,
  };

  const hasVideo = project.hasVideo !== false;

  // Cache branding logo image cleanly
  useEffect(() => {
    const dUrl = short.watermark.logoDataUrl;
    if (!dUrl) {
      logoCacheRef.current = null;
      return;
    }
    if (logoCacheRef.current?.dataUrl === dUrl) return;
    const img = new Image();
    img.src = dUrl;
    logoCacheRef.current = { dataUrl: dUrl, img };
  }, [short.watermark.logoDataUrl]);

  // Preload active B-roll image/video elements cleanly
  useEffect(() => {
    const activeUrls = new Set<string>();
    for (const item of short.broll) {
      if (!item.enabled || !item.mediaUrl) continue;
      const fullUrl = mediaUrl(item.mediaUrl);
      activeUrls.add(fullUrl);
      if (brollCacheRef.current.has(fullUrl)) continue;
      const isImg =
        item.mediaKind === 'image' || /\.(png|jpg|jpeg|webp)$/i.test(item.mediaUrl.split('?')[0]);
      if (isImg) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = fullUrl;
        brollCacheRef.current.set(fullUrl, { kind: 'image', el: img });
      } else {
        const vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.src = fullUrl;
        brollCacheRef.current.set(fullUrl, { kind: 'video', el: vid });
      }
    }
  }, [short.broll]);

  // Handle explicit seek requests
  useEffect(() => {
    if (!seekRequest || !mediaRef.current) return;
    const clamped = clampNum(seekRequest.time, 0, Math.max(0.1, project.duration));
    if (Math.abs(mediaRef.current.currentTime - clamped) > 0.03) {
      mediaRef.current.currentTime = clamped;
    }
    triggeredSfxRef.current.clear();
    prevPlayTimeRef.current = clamped;
    onTimeUpdate(clamped);
  }, [seekRequest, project.duration, onTimeUpdate]);

  // Cleanup blob fallback URLs on project change / unmount
  useEffect(() => {
    setPrimaryBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    primaryBlobLoadingRef.current = false;
  }, [project.id]);

  useEffect(() => {
    return () => {
      if (primaryBlobUrl) URL.revokeObjectURL(primaryBlobUrl);
    };
  }, [primaryBlobUrl]);

  useEffect(() => {
    return () => {
      if (bgmBlobUrl) URL.revokeObjectURL(bgmBlobUrl);
    };
  }, [bgmBlobUrl]);

  const getOrCreateAudioCtx = (): AudioContext | null => {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new Ctor();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => undefined);
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  };

  // Preload SFX buffers with credentials so preview cues fire without fetch latency
  useEffect(() => {
    if (!short.fx.sfxEnabled || !Array.isArray(short.fx.sfxCues) || short.fx.sfxCues.length === 0) {
      return;
    }
    let cancelled = false;
    const ctx = getOrCreateAudioCtx();
    if (!ctx) return;

    const uniqueUrls = Array.from(
      new Set(
        short.fx.sfxCues
          .map((c) => SFX_BY_ID[c.sfxId as keyof typeof SFX_BY_ID]?.url)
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
          // fallback on cue trigger
        } finally {
          sfxFetchingRef.current.delete(url);
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [short.id, short.fx.sfxEnabled, short.fx.sfxCues]);

  // Sync play/pause & audio gain on main media (no per-frame React churn)
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.muted = Boolean(short.fx.audioMuted);
    el.volume = clampNum(short.fx.audioGain ?? 1, 0, 1);
    if (isPlaying) {
      getOrCreateAudioCtx();
      if (el.currentTime < short.startTime - 0.05 || el.currentTime >= short.endTime) {
        el.currentTime = short.startTime;
        triggeredSfxRef.current.clear();
      }
      el.play().catch(() => onPlayPause(false));
    } else {
      el.pause();
    }
  }, [isPlaying, short.startTime, short.endTime, short.fx.audioMuted, short.fx.audioGain, onPlayPause]);

  // Sync BGM play/pause toggle cleanly (continuous drift & ducking run inside RAF loop)
  useEffect(() => {
    const bgmEl = bgmAudioRef.current;
    if (!bgmEl) return;
    const bgmActive = Boolean(
      isPlaying &&
        !short.fx.audioMuted &&
        short.fx.backgroundMusicEnabled &&
        short.fx.backgroundMusicTrack &&
        short.fx.backgroundMusicTrack !== 'none'
    );
    if (!bgmActive) {
      bgmEl.pause();
      return;
    }
    const baseVol = clampNum(short.fx.backgroundMusicVolume ?? 0.22, 0.02, 0.9);
    bgmEl.volume = clampNum(baseVol, 0.01, 1);
    if (bgmEl.paused) {
      bgmEl.play().catch(() => undefined);
    }
  }, [
    isPlaying,
    short.fx.audioMuted,
    short.fx.backgroundMusicEnabled,
    short.fx.backgroundMusicTrack,
    short.fx.backgroundMusicVolume,
  ]);

  const playPodcastSfxCue = (url: string, targetVol: number) => {
    const ctx = getOrCreateAudioCtx();
    const cachedBuf = sfxBufferCacheRef.current.get(url);
    if (ctx && cachedBuf) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = cachedBuf;
        const gain = ctx.createGain();
        gain.gain.value = targetVol;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
        return;
      } catch {
        // fallback below
      }
    }
    void (async () => {
      try {
        const res = await apiFetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.arrayBuffer();
        if (ctx) {
          const decoded = await ctx.decodeAudioData(raw.slice(0));
          sfxBufferCacheRef.current.set(url, decoded);
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          const gain = ctx.createGain();
          gain.gain.value = targetVol;
          src.connect(gain);
          gain.connect(ctx.destination);
          src.start(0);
          return;
        }
        const blobUrl = URL.createObjectURL(new Blob([raw], { type: 'audio/mpeg' }));
        const audio = new Audio(blobUrl);
        audio.volume = clampNum(targetVol, 0.05, 1);
        audio.onended = () => URL.revokeObjectURL(blobUrl);
        await audio.play();
      } catch {
        const audio = new Audio(mediaUrl(url));
        audio.volume = clampNum(targetVol, 0.05, 1);
        audio.play().catch(() => undefined);
      }
    })();
  };

  // Main real-time 9:16 Podcast Compositor RAF Loop
  useEffect(() => {
    let rafId = 0;

    const drawCoverMedia = (
      ctx: CanvasRenderingContext2D,
      media: HTMLImageElement | HTMLVideoElement,
      outW: number,
      outH: number,
      zoomScale = 1.0
    ) => {
      const mw =
        media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
      const mh =
        media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
      if (!mw || !mh) return;
      const ar = mw / mh;
      const outAR = outW / outH;
      let sw = mw;
      let sh = mh;
      if (ar > outAR) {
        sw = mh * outAR;
      } else {
        sh = mw / outAR;
      }
      const zsw = sw / zoomScale;
      const zsh = sh / zoomScale;
      const sx = (mw - zsw) / 2;
      const sy = (mh - zsh) / 2;
      ctx.drawImage(media, sx, sy, zsw, zsh, 0, 0, outW, outH);
    };

    const drawPodcastFrame = () => {
      const canvas = canvasRef.current;
      const media = mediaRef.current;
      const {
        project: proj,
        short: curShort,
        speakers: curSpeakers,
        waveformPeaks: peaks,
        viewMode: mode,
        isPlaying: playing,
      } = stateRef.current;

      if (canvas) {
        const aspect = curShort.aspectRatio || '9:16';
        const targetW = aspect === '16:9' ? 640 : 540;
        const targetH = aspect === '16:9' ? 360 : aspect === '1:1' ? 540 : 960;
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          let t = stateRef.current.currentTime;
          if (media) {
            t = media.currentTime;
            if (playing) {
              if (t >= curShort.endTime) {
                media.currentTime = curShort.startTime;
                t = curShort.startTime;
                triggeredSfxRef.current.clear();
                prevPlayTimeRef.current = curShort.startTime - 0.04;
              }

              // Continuous BGM drift + dialogue ducking without 60Hz React effect churn
              const bgmEl = bgmAudioRef.current;
              const nowMs = performance.now();
              if (
                bgmEl &&
                !curShort.fx.audioMuted &&
                curShort.fx.backgroundMusicEnabled &&
                curShort.fx.backgroundMusicTrack &&
                curShort.fx.backgroundMusicTrack !== 'none'
              ) {
                const clipDur = Math.max(0.5, curShort.endTime - curShort.startTime);
                const rel = clampNum(t - curShort.startTime, 0, clipDur);
                const targetTrackT = getBackgroundMusicTimeAtClipRel(rel, clipDur, 46, 113);
                if (
                  bgmEl.readyState >= 1 &&
                  !bgmEl.seeking &&
                  nowMs - lastBgmSeekAtRef.current >= 650 &&
                  Math.abs(bgmEl.currentTime - targetTrackT) > 0.45
                ) {
                  bgmEl.currentTime = targetTrackT;
                  lastBgmSeekAtRef.current = nowMs;
                }
                const speakingNow = curShort.dialogue.some(
                  (d) => t >= d.start - 0.08 && t <= d.end + 0.08
                );
                const baseVol = clampNum(curShort.fx.backgroundMusicVolume ?? 0.22, 0.02, 0.9);
                const duckFactor = speakingNow
                  ? 1 - clampNum(curShort.fx.bgmDucking ?? 0.72, 0, 0.88) * 0.78
                  : 1;
                bgmEl.volume = clampNum(baseVol * duckFactor, 0.01, 1);
                if (bgmEl.paused) {
                  bgmEl.play().catch(() => undefined);
                }
              }

              // Continuous SFX cue crossings at 60fps
              if (!curShort.fx.audioMuted && curShort.fx.sfxEnabled) {
                const cues = curShort.fx.sfxCues || [];
                const prevT = prevPlayTimeRef.current;
                if (t < prevT - 0.25) {
                  triggeredSfxRef.current.clear();
                }
                for (const cue of cues) {
                  if (triggeredSfxRef.current.has(cue.id)) continue;
                  if (cue.start >= prevT - 0.06 && cue.start <= t + 0.08) {
                    triggeredSfxRef.current.add(cue.id);
                    const sfxAsset = SFX_BY_ID[cue.sfxId as keyof typeof SFX_BY_ID];
                    if (sfxAsset?.url) {
                      const vol = clampNum(
                        (cue.volume ?? 0.85) * (curShort.fx.sfxVolume ?? 0.85),
                        0.05,
                        1
                      );
                      playPodcastSfxCue(sfxAsset.url, vol);
                    }
                  }
                }
              }
              prevPlayTimeRef.current = t;

              if (nowMs - lastParentSyncAtRef.current >= 65) {
                lastParentSyncAtRef.current = nowMs;
                onTimeUpdate(t);
              }
            }
          }

          ctx.save();
          // Background Base
          ctx.fillStyle = curShort.fx.backgroundColor || '#000000';
          ctx.fillRect(0, 0, targetW, targetH);

          // Mode 1: Original Raw Footage Inspection
          if (mode === 'original') {
            if (proj.hasVideo !== false && media instanceof HTMLVideoElement && media.readyState >= 2) {
              const p = computeFullFramePlacement({
                srcW: media.videoWidth || proj.width,
                srcH: media.videoHeight || proj.height,
                outW: targetW,
                outH: targetH,
                fitMode: 'contain',
              });
              ctx.drawImage(
                media,
                p.srcRect.x,
                p.srcRect.y,
                p.srcRect.w,
                p.srcRect.h,
                p.dstRect.x,
                p.dstRect.y,
                p.dstRect.w,
                p.dstRect.h
              );
            } else {
              drawAudioStudioWave(ctx, targetW, targetH, peaks, t, proj.duration, 'ORIGINAL AUDIO SOURCE');
            }
            ctx.restore();
            rafId = requestAnimationFrame(drawPodcastFrame);
            return;
          }

          // Mode 2: Full Composited Podcast Short (Cutouts -> Shots -> B-Roll -> Karaoke Subtitles -> Watermark)
          if (curShort.fx.studioVignette > 0.02) {
            const grad = ctx.createRadialGradient(
              targetW * 0.5,
              targetH * 0.42,
              targetW * 0.22,
              targetW * 0.5,
              targetH * 0.5,
              targetH * 0.72
            );
            grad.addColorStop(0, 'rgba(255,255,255,0.03)');
            grad.addColorStop(1, `rgba(0,0,0,${clampNum(curShort.fx.studioVignette * 0.85, 0, 0.85)})`);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, targetW, targetH);
          }

          const activeShot = findActiveShotAtTime(curShort.shots, t);
          const activeBroll = findActiveBrollAtTime(curShort.broll, t);
          const brollFullOpacity = Boolean(activeBroll && activeBroll.alpha >= 0.99);

          if (!brollFullOpacity) {
            if (proj.hasVideo !== false && media instanceof HTMLVideoElement && media.readyState >= 2) {
              const srcW = media.videoWidth || proj.width || 1280;
              const srcH = media.videoHeight || proj.height || 720;
              const spk1 =
                curSpeakers.find((s) => s.id === activeShot?.primarySpeakerId) || curSpeakers[0];
              const spk2 =
                curSpeakers.find((s) => s.id === activeShot?.secondarySpeakerId) ||
                curSpeakers.find((s) => s.id !== spk1?.id) ||
                curSpeakers[0];

              let shotAlpha = 1.0;
              if (activeShot && activeShot.transition === 'crossfade') {
                const td = Math.max(0.06, activeShot.transitionDuration || 0.16);
                const elap = clampNum((t - activeShot.start) / td, 0, 1);
                shotAlpha = 0.25 + 0.75 * elap;
              }

              const dynamicZoom = activeShot
                ? computeFaceTrackingZoomMultiplier({
                    timeSec: t,
                    shotStart: activeShot.start,
                    shotEnd: activeShot.end,
                    transition: activeShot.transition,
                    transitionDuration: activeShot.transitionDuration,
                    faceTrackingZoom: curShort.fx.faceTrackingZoom,
                    autoZoomIntensity: curShort.fx.autoZoomIntensity,
                  })
                : 1.0;

              const ccMath = resolveColorCorrectionMath({
                colorGrade: curShort.fx.colorGrade || 'none',
                sharpness: curShort.fx.sharpness ?? 0,
                ccBrightness: curShort.fx.ccBrightness ?? 0,
                ccContrast: curShort.fx.ccContrast ?? 0,
                ccSaturation: curShort.fx.ccSaturation ?? 0,
              });

              ctx.save();
              if (ccMath.previewFilterCss) {
                ctx.filter = ccMath.previewFilterCss;
              }

              if (activeShot?.shotType === 'full-frame') {
                const full = computeFullFramePlacement({
                  srcW,
                  srcH,
                  outW: targetW,
                  outH: targetH,
                  fitMode: 'contain',
                });
                const swZ = full.srcRect.w / dynamicZoom;
                const shZ = full.srcRect.h / dynamicZoom;
                const sxZ = full.srcRect.x + (full.srcRect.w - swZ) / 2;
                const syZ = full.srcRect.y + (full.srcRect.h - shZ) / 2;
                ctx.save();
                ctx.globalAlpha = shotAlpha;
                ctx.drawImage(
                  media,
                  sxZ,
                  syZ,
                  swZ,
                  shZ,
                  full.dstRect.x,
                  full.dstRect.y,
                  full.dstRect.w,
                  full.dstRect.h
                );
                ctx.restore();
              } else if (activeShot?.shotType === 'two-speaker' && spk1 && spk2) {
                const placements = computeTwoSpeakerPlacements({
                  srcW,
                  srcH,
                  outW: targetW,
                  outH: targetH,
                  speaker1: spk1,
                  speaker2: spk2,
                  layout: activeShot.twoPersonLayout || 'stacked',
                });
                for (const inst of placements) {
                  renderCutoutSpeakerToCanvas({
                    targetCtx: ctx,
                    videoEl: media,
                    segmenter: null,
                    instruction: inst,
                    timestampMs: performance.now(),
                    compositeAlpha: shotAlpha,
                  });
                }
              } else if (spk1) {
                const inst = computeSingleSpeakerPlacement({
                  srcW,
                  srcH,
                  outW: targetW,
                  outH: targetH,
                  speaker: spk1,
                  zoomMultiplier: dynamicZoom,
                });
                renderCutoutSpeakerToCanvas({
                  targetCtx: ctx,
                  videoEl: media,
                  segmenter: null,
                  instruction: inst,
                  timestampMs: performance.now(),
                  compositeAlpha: shotAlpha,
                });
              }

              ctx.restore();
            } else {
              const activeTurn = curShort.dialogue.find((d) => t >= d.start && t <= d.end);
              const spk = curSpeakers.find((s) => s.id === activeTurn?.speakerId) || curSpeakers[0];
              drawAudioStudioWave(
                ctx,
                targetW,
                targetH,
                peaks,
                t,
                proj.duration,
                spk ? `${spk.label} (${spk.role || 'Speaker'})` : 'PODCAST AUDIO'
              );
            }
          }

          // B-Roll Insertion Layer
          if (activeBroll && activeBroll.item.mediaUrl) {
            const fullUrl = mediaUrl(activeBroll.item.mediaUrl);
            const cached = brollCacheRef.current.get(fullUrl);
            if (cached) {
              ctx.save();
              ctx.globalAlpha = activeBroll.alpha;
              if (cached.kind === 'image') {
                const img = cached.el as HTMLImageElement;
                if (img.complete && img.naturalWidth > 0) {
                  drawCoverMedia(ctx, img, targetW, targetH, 1.0);
                }
              } else {
                const bv = cached.el as HTMLVideoElement;
                const targetRel = Math.max(0, t - activeBroll.item.start);
                const loopT = bv.duration > 0.2 ? targetRel % bv.duration : targetRel;
                if (Math.abs(bv.currentTime - loopT) > 0.35 && bv.readyState >= 2) {
                  bv.currentTime = loopT;
                }
                if (playing && bv.paused) bv.play().catch(() => undefined);
                if (!playing && !bv.paused) bv.pause();
                if (bv.readyState >= 2) {
                  drawCoverMedia(ctx, bv, targetW, targetH, 1.0);
                }
              }
              ctx.restore();
            }
          }

          // Karaoke Subtitles (Word-level active highlighting)
          const kFrame = evaluatePodcastKaraokeAtTime({
            dialogue: curShort.dialogue,
            timeSec: t,
            cfg: curShort.subtitles,
          });
          if (kFrame && kFrame.lines.length > 0) {
            drawKaraokeSubtitles(ctx, targetW, targetH, curShort.subtitles, kFrame);
          }

          // Branding / Podcast Watermark
          if (curShort.watermark.enabled) {
            drawPodcastWatermark(
              ctx,
              targetW,
              targetH,
              curShort.watermark,
              curShort.subtitles,
              logoCacheRef.current?.img || null
            );
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(drawPodcastFrame);
    };

    rafId = requestAnimationFrame(drawPodcastFrame);
    return () => cancelAnimationFrame(rafId);
  }, [onTimeUpdate]);

  const srcUrl = mediaUrl(
    hasVideo ? `/api/videos/${project.id}/preview` : `/api/videos/${project.id}/source`
  );

  return (
    <div className="flex flex-col items-center gap-2.5">
      {/* Top Stage Header Bar */}
      <div className="w-full flex items-center justify-between gap-2 px-1">
        <div className="inline-flex rounded-lg border border-[#262344] bg-[#0F0E1E] p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setViewMode('composited')}
            className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              viewMode === 'composited'
                ? 'bg-violet-600 text-white shadow-xs shadow-violet-950/60'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Podcast Short
          </button>
          <button
            type="button"
            onClick={() => setViewMode('original')}
            className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
              viewMode === 'original'
                ? 'bg-violet-600 text-white shadow-xs shadow-violet-950/60'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Eye className="w-3 h-3" />
            Original Source
          </button>
        </div>

        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
          {short.aspectRatio} · {short.quality} · {short.fps}fps
        </span>
      </div>

      {/* 9:16 Vertical Stage Viewport */}
      <div
        className={`relative rounded-xl overflow-hidden border border-[#262344] bg-black shadow-sm flex items-center justify-center ${
          short.aspectRatio === '16:9'
            ? 'w-full max-w-[440px] aspect-video'
            : short.aspectRatio === '1:1'
            ? 'w-[300px] sm:w-[320px] aspect-square'
            : 'w-[280px] sm:w-[305px] aspect-[9/16]'
        }`}
      >
        <canvas
          ref={canvasRef}
          onClick={() => onPlayPause(!isPlaying)}
          className="w-full h-full object-contain cursor-pointer"
        />

        {hasVideo ? (
          <video
            ref={(el) => {
              mediaRef.current = el;
            }}
            src={primaryBlobUrl || srcUrl}
            crossOrigin="anonymous"
            playsInline
            preload="auto"
            onLoadedData={() => {
              setMediaReady(true);
              if (mediaRef.current && mediaRef.current.currentTime < short.startTime) {
                mediaRef.current.currentTime = short.startTime;
              }
            }}
            onError={() => {
              if (primaryBlobLoadingRef.current || primaryBlobUrl) return;
              if ((project.sizeBytes ?? 0) > 45 * 1024 * 1024) return;
              primaryBlobLoadingRef.current = true;
              const fallbackPath = `/api/videos/${encodeURIComponent(project.id)}/preview`;
              void fetchBinaryInChunks(fallbackPath, 'video/mp4')
                .then((blob) => {
                  const objUrl = URL.createObjectURL(blob);
                  setPrimaryBlobUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return objUrl;
                  });
                })
                .catch(() => undefined)
                .finally(() => {
                  primaryBlobLoadingRef.current = false;
                });
            }}
            onEnded={() => onPlayPause(false)}
            className="hidden"
          />
        ) : (
          <audio
            ref={(el) => {
              mediaRef.current = el;
            }}
            src={primaryBlobUrl || srcUrl}
            crossOrigin="anonymous"
            preload="auto"
            onLoadedData={() => setMediaReady(true)}
            onError={() => {
              if (primaryBlobLoadingRef.current || primaryBlobUrl) return;
              primaryBlobLoadingRef.current = true;
              const fallbackPath = `/api/videos/${encodeURIComponent(project.id)}/source`;
              void fetchBinaryInChunks(fallbackPath, 'audio/mpeg')
                .then((blob) => {
                  const objUrl = URL.createObjectURL(blob);
                  setPrimaryBlobUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return objUrl;
                  });
                })
                .catch(() => undefined)
                .finally(() => {
                  primaryBlobLoadingRef.current = false;
                });
            }}
            onEnded={() => onPlayPause(false)}
            className="hidden"
          />
        )}

        {short.fx.backgroundMusicEnabled &&
          short.fx.backgroundMusicTrack === 'joyful-chess' && (
            <audio
              ref={bgmAudioRef}
              src={bgmBlobUrl || mediaUrl(BACKGROUND_MUSIC_TRACKS['joyful-chess'].url)}
              crossOrigin="anonymous"
              preload="auto"
              onError={() => {
                if (bgmBlobLoadingRef.current || bgmBlobUrl) return;
                bgmBlobLoadingRef.current = true;
                void fetchBinaryInChunks(
                  BACKGROUND_MUSIC_TRACKS['joyful-chess'].url,
                  'audio/mpeg'
                )
                  .then((blob) => {
                    const objUrl = URL.createObjectURL(blob);
                    setBgmBlobUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return objUrl;
                    });
                  })
                  .catch(() => undefined)
                  .finally(() => {
                    bgmBlobLoadingRef.current = false;
                  });
              }}
              className="hidden"
            />
          )}

        {!mediaReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-xs text-zinc-400">
            Loading podcast stream...
          </div>
        )}
      </div>

      {hasVideo && (
        <div className="w-full flex items-center justify-end text-[11px] text-slate-400 px-1">
          <span className="tabular-nums font-mono">
            {currentTime.toFixed(1)}s / {short.endTime.toFixed(1)}s
          </span>
        </div>
      )}

      {/* Playback Transport Bar */}
      <div className="w-full flex items-center justify-between gap-2 rounded-lg border border-[#262344] bg-[#141226] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPlayPause(!isPlaying)}
            className="ui-btn-primary inline-flex items-center justify-center w-8 h-8 rounded-md cursor-pointer"
            title={isPlaying ? 'Pause' : 'Play Short'}
            aria-label={isPlaying ? 'Pause' : 'Play Short'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (mediaRef.current) mediaRef.current.currentTime = short.startTime;
              onTimeUpdate(short.startTime);
            }}
            className="ui-btn-secondary inline-flex items-center justify-center w-8 h-8 rounded-md border cursor-pointer"
            title="Restart Short"
            aria-label="Restart Short"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="text-xs font-mono font-semibold text-slate-100 tabular-nums">
          {formatClock(Math.max(0, currentTime - short.startTime))} /{' '}
          {formatClock(Math.max(0.1, short.endTime - short.startTime))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateFx({ audioMuted: !short.fx.audioMuted })}
            className="ui-btn-secondary inline-flex items-center justify-center w-7 h-7 rounded-md border cursor-pointer"
            title={short.fx.audioMuted ? 'Unmute Audio' : 'Mute Audio'}
            aria-label={short.fx.audioMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {short.fx.audioMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={short.fx.audioMuted ? 0 : short.fx.audioGain}
            onChange={(e) =>
              onUpdateFx({ audioMuted: false, audioGain: Number(e.target.value) })
            }
            aria-label="Podcast audio level"
            className="w-16 accent-violet-500 cursor-pointer"
          />
          <CompactNumberInput
            ariaLabel="Podcast audio level percentage"
            value={short.fx.audioMuted ? 0 : short.fx.audioGain}
            min={0}
            max={1.5}
            step={0.05}
            displayScale={100}
            decimals={0}
            suffix="%"
            onChange={(v) => onUpdateFx({ audioMuted: v <= 0, audioGain: v })}
          />
        </div>
      </div>
    </div>
  );
};

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s - Math.floor(s)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

function drawAudioStudioWave(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  peaks: number[],
  t: number,
  duration: number,
  label: string
) {
  const cx = w / 2;
  const cy = h * 0.43;
  const barCount = 44;
  const spanW = w * 0.78;
  const startX = cx - spanW / 2;
  const stepX = spanW / barCount;
  const frac = duration > 0 ? clampNum(t / duration, 0, 1) : 0;
  const baseIdx = Math.floor(frac * Math.max(1, peaks.length - 1));

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.globalAlpha = 0.72;
  ctx.fillText(label.toUpperCase(), cx, cy - 92);

  for (let i = 0; i < barCount; i++) {
    const pIdx = clampNum(baseIdx - Math.floor(barCount / 2) + i, 0, Math.max(0, peaks.length - 1));
    const amp = peaks[pIdx] ?? 0.22;
    const barH = Math.max(6, amp * 120);
    const x = startX + i * stepX;
    ctx.globalAlpha = i === Math.floor(barCount / 2) ? 0.95 : 0.35 + amp * 0.45;
    ctx.fillStyle = i === Math.floor(barCount / 2) ? '#FACC15' : '#FFFFFF';
    ctx.fillRect(x, cy - barH / 2, Math.max(3, stepX * 0.56), barH);
  }
  ctx.restore();
}

function drawKaraokeSubtitles(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number,
  cfg: PodcastShortProject['subtitles'],
  frame: NonNullable<ReturnType<typeof evaluatePodcastKaraokeAtTime>>
) {
  const scaleFactor = outH / 1920;
  const fontSize = Math.max(15, cfg.fontSize * scaleFactor);
  const weight =
    cfg.fontWeight === 'extrabold'
      ? 800
      : cfg.fontWeight === 'bold'
      ? 700
      : cfg.fontWeight === 'semibold'
      ? 600
      : 500;
  const fontMeta =
    PODCAST_SUBTITLE_FONTS.find((f) => f.id === cfg.fontFamily) || PODCAST_SUBTITLE_FONTS[0];
  const baseFont = `${weight} ${fontSize.toFixed(1)}px ${fontMeta.cssStack}`;

  ctx.save();
  ctx.font = baseFont;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const spaceW = fontSize * 0.28;
  const letterExtra = cfg.letterSpacing * fontSize * 0.5;
  const lineHeight = fontSize * clampNum(cfg.lineSpacing, 0.9, 1.5);
  const totalH = frame.lines.length * lineHeight;
  const centerY = outH * (clampNum(cfg.verticalPosPct, 12, 92) / 100);
  const safeMargin = cfg.safeMarginPx * (outW / 1080);
  const maxAllowedW = Math.max(120, outW * (clampNum(cfg.maxWidthPct, 55, 95) / 100));

  const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in ctxWithSpacing) {
    ctxWithSpacing.letterSpacing = `${letterExtra.toFixed(1)}px`;
  }

  const cg = frame.cinematicGlowCfg;
  const lineFontStack = (lineIdx: number) => {
    if (cg) {
      return resolveCinematicGlowCssFontStack(
        lineIdx === 0 ? cg.line1FontFamily : cg.line2FontFamily
      );
    }
    return fontMeta.cssStack;
  };
  const lineFontSize = (lineIdx: number) => {
    if (cg) {
      return fontSize * (lineIdx === 0 ? cg.line1Size : cg.line2Size);
    }
    return fontSize;
  };

  const measureWord = (text: string, scale: number, lineIdx: number) => {
    ctx.font = `${weight} ${(lineFontSize(lineIdx) * scale).toFixed(1)}px ${lineFontStack(lineIdx)}`;
    return ctx.measureText(text).width;
  };

  // Shrink slightly only if line would overflow maxWidthPct
  let fitScale = 1.0;
  frame.lines.forEach((ln, lineIdx) => {
    const w = ln.words.reduce(
      (acc, wd, i) => acc + measureWord(wd.text, wd.scale, lineIdx) + (i > 0 ? spaceW : 0),
      0
    );
    if (w > maxAllowedW) {
      fitScale = Math.min(fitScale, maxAllowedW / w);
    }
  });

  // Optional subtle box ONLY if user explicitly increases backgroundOpacity > 0.03
  if (cfg.backgroundOpacity > 0.03) {
    let maxW = 0;
    frame.lines.forEach((ln, lineIdx) => {
      const w = ln.words.reduce(
        (acc, wd, i) =>
          acc +
          measureWord(wd.text, wd.scale, lineIdx) * fitScale +
          (i > 0 ? spaceW * fitScale : 0),
        0
      );
      if (w > maxW) maxW = w;
    });
    const padX = 16;
    const padY = 10;
    const bx =
      cfg.horizontalAlign === 'left'
        ? safeMargin - padX
        : cfg.horizontalAlign === 'right'
        ? outW - safeMargin - maxW - padX
        : outW / 2 - maxW / 2 - padX;
    ctx.save();
    ctx.globalAlpha = clampNum(cfg.backgroundOpacity, 0, 1);
    ctx.fillStyle = cfg.backgroundColor || '#000000';
    ctx.beginPath();
    ctx.roundRect(bx, centerY - totalH / 2 - padY, maxW + padX * 2, totalH + padY * 2, 8);
    ctx.fill();
    ctx.restore();
  }

  frame.lines.forEach((ln, lineIdx) => {
    const effSpaceW = spaceW * fitScale;
    const wordWidths = ln.words.map((wd) => measureWord(wd.text, wd.scale, lineIdx) * fitScale);
    const lineW =
      wordWidths.reduce((s, w) => s + w, 0) + Math.max(0, ln.words.length - 1) * effSpaceW;

    let cursorX =
      cfg.horizontalAlign === 'left'
        ? safeMargin
        : cfg.horizontalAlign === 'right'
        ? outW - safeMargin - lineW
        : outW / 2 - lineW / 2;
    const lineY = centerY - totalH / 2 + (lineIdx + 0.5) * lineHeight;

    ln.words.forEach((wd, wIdx) => {
      const scaledSize = lineFontSize(lineIdx) * wd.scale * fitScale;
      ctx.font = `${weight} ${scaledSize.toFixed(1)}px ${lineFontStack(lineIdx)}`;
      const drawW = wordWidths[wIdx];

      ctx.save();
      if (cg) {
        const lineGlowHex = lineIdx === 0 ? cg.line1GlowColor : cg.line2GlowColor;
        const activeBoost = wd.isActive ? 1.28 : 1.0;
        const baseGlowBlur = Math.max(12, cg.glowBlur * cg.glowSpread * scaleFactor * activeBoost);

        // 1. Deep drop shadow backdrop first so glowing text separates cleanly on bright footage
        if (cfg.shadowEnabled && cfg.shadowOpacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = clampNum(cfg.shadowOpacity, 0, 1);
          ctx.shadowColor = cfg.shadowColor || '#000000';
          ctx.shadowBlur = Math.max(4, cfg.shadowBlur * 1.15 * scaleFactor);
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 4 * scaleFactor;
          ctx.fillStyle = cfg.shadowColor || '#000000';
          ctx.fillText(wd.text, cursorX, lineY);
          ctx.restore();
        }

        // 2. Multi-pass radial bloom (wide atmospheric cloud -> saturated mid halo -> tight hot corona)
        const cleanHex = String(lineGlowHex || '#FFFFFF').replace('#', '');
        const gR = parseInt(cleanHex.slice(0, 2) || 'ff', 16) || 0;
        const gG = parseInt(cleanHex.slice(2, 4) || 'ff', 16) || 0;
        const gB = parseInt(cleanHex.slice(4, 6) || 'ff', 16) || 0;
        const lumBalance = 0.299 * gR + 0.587 * gG + 0.114 * gB > 220 ? 0.68 : 1.0;

        const glowPasses = [
          { blur: baseGlowBlur * 2.1, alpha: clampNum(cg.glowOpacity * 0.52 * lumBalance, 0.12, 0.85) },
          { blur: baseGlowBlur * 1.15, alpha: clampNum(cg.glowOpacity * 0.78 * lumBalance, 0.18, 0.95) },
          { blur: Math.max(4, baseGlowBlur * 0.45), alpha: clampNum(cg.glowOpacity * 0.95 * lumBalance, 0.25, 1.0) },
        ];
        for (const gp of glowPasses) {
          ctx.save();
          ctx.globalAlpha = gp.alpha;
          ctx.shadowColor = lineGlowHex;
          ctx.shadowBlur = gp.blur;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = lineGlowHex;
          ctx.fillText(wd.text, cursorX, lineY);
          ctx.restore();
        }

        // 3. Crisp outline (only when preset/config enables stroke) + solid foreground text core
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        if (cg.strokeEnabled && cfg.strokeEnabled && cfg.strokeWidth > 0.1) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = Math.min(2.8, cfg.strokeWidth) * scaleFactor * fitScale;
          ctx.strokeStyle = cfg.strokeColor || '#000000';
          ctx.strokeText(wd.text, cursorX, lineY);
        }
        ctx.fillStyle = wd.highlightHex;
        ctx.fillText(wd.text, cursorX, lineY);
      } else {
        // 1. Always render crisp + ambient dark drop shadow first when enabled (never clobbered by glow)
        if (cfg.shadowEnabled && cfg.shadowOpacity > 0.01) {
          ctx.save();
          ctx.globalAlpha = clampNum(cfg.shadowOpacity, 0, 1);
          ctx.shadowColor = cfg.shadowColor || '#000000';
          ctx.shadowBlur = Math.max(3, cfg.shadowBlur * 1.15 * scaleFactor);
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 4 * scaleFactor;
          ctx.fillStyle = cfg.shadowColor || '#000000';
          if (cfg.strokeEnabled && cfg.strokeWidth > 0.1) {
            ctx.lineJoin = 'round';
            ctx.miterLimit = 2;
            ctx.lineWidth = cfg.strokeWidth * 2 * scaleFactor * fitScale;
            ctx.strokeStyle = cfg.shadowColor || '#000000';
            ctx.strokeText(wd.text, cursorX, lineY);
          }
          ctx.fillText(wd.text, cursorX, lineY);
          ctx.restore();
        }

        // 2. Multi-pass luminous glow when enabled
        if (cfg.glowEnabled && cfg.glowIntensity > 0.01) {
          const gColor = cfg.glowColor || wd.highlightHex;
          const gMult = (wd.isActive ? 1.35 : 0.72) * cfg.glowIntensity;
          const baseBlur = Math.max(8, 22 * gMult * scaleFactor);
          const passes = [
            { blur: baseBlur * 1.65, alpha: wd.isActive ? 0.62 : 0.34 },
            { blur: baseBlur * 0.68, alpha: wd.isActive ? 0.92 : 0.56 },
          ];
          for (const gp of passes) {
            ctx.save();
            ctx.globalAlpha = clampNum(gp.alpha, 0, 1);
            ctx.shadowColor = gColor;
            ctx.shadowBlur = gp.blur;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;
            ctx.fillStyle = gColor;
            ctx.fillText(wd.text, cursorX, lineY);
            ctx.restore();
          }
        }

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        if (cfg.strokeEnabled && cfg.strokeWidth > 0.1) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = cfg.strokeWidth * 2 * scaleFactor * fitScale;
          ctx.strokeStyle = cfg.strokeColor || '#000000';
          ctx.strokeText(wd.text, cursorX, lineY);
        }

        ctx.fillStyle = wd.highlightHex;
        ctx.fillText(wd.text, cursorX, lineY);
      }
      ctx.restore();

      cursorX += drawW + effSpaceW;
    });
  });

  ctx.restore();
}

function drawPodcastWatermark(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number,
  wm: PodcastShortProject['watermark'],
  subCfg: PodcastShortProject['subtitles'],
  logoImg: HTMLImageElement | null
) {
  const scaleFactor = outH / 1920;
  const parts = [wm.podcastName?.trim(), wm.watermarkText?.trim(), wm.socialHandle?.trim()].filter(
    Boolean
  );
  const label = parts.join('  •  ');
  const hasLogo = Boolean(logoImg && logoImg.complete && logoImg.naturalWidth > 0);
  if (!label && !hasLogo) return;

  ctx.save();
  ctx.globalAlpha = clampNum(wm.opacity, 0.1, 1);
  const sz = clampNum(wm.size, 0.5, 2.0);
  const fontSize = Math.max(9, 22 * sz * scaleFactor);
  ctx.font = `700 ${fontSize.toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = 'middle';

  const subY = outH * (clampNum(subCfg.verticalPosPct, 12, 92) / 100);
  let y = outH * 0.905;
  let align: 'left' | 'center' | 'right' = 'center';
  let x = outW / 2;

  switch (wm.position) {
    case 'above-subtitles':
      y = Math.max(24, subY - 108 * scaleFactor);
      break;
    case 'below-subtitles':
      y = Math.min(outH - 22, subY + 108 * scaleFactor);
      break;
    case 'bottom-center':
      y = outH - 42 * scaleFactor;
      break;
    case 'top-left':
      x = 24;
      y = 32;
      align = 'left';
      break;
    case 'top-right':
      x = outW - 24;
      y = 32;
      align = 'right';
      break;
    case 'bottom-left':
      x = 24;
      y = outH - 32;
      align = 'left';
      break;
    case 'bottom-right':
      x = outW - 24;
      y = outH - 32;
      align = 'right';
      break;
    case 'custom': {
      const xPct = typeof wm.x === 'number' ? clampNum(wm.x, 0, 100) : 50;
      const yPct = typeof wm.y === 'number' ? clampNum(wm.y, 0, 100) : 92;
      x = outW * (xPct / 100);
      y = outH * (yPct / 100);
      align = 'center';
      break;
    }
  }

  const logoH = hasLogo ? 36 * sz * scaleFactor : 0;
  const logoW =
    hasLogo && logoImg ? logoH * (logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight)) : 0;
  const textW = label ? ctx.measureText(label).width : 0;
  const gap = hasLogo && label ? 8 : 0;
  const totalW = logoW + gap + textW;

  const startX =
    align === 'left' ? x : align === 'right' ? x - totalW : x - totalW / 2;

  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 6;

  if (hasLogo && logoImg) {
    ctx.drawImage(logoImg, startX, y - logoH / 2, logoW, logoH);
  }
  if (label) {
    ctx.fillStyle = wm.color || '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.fillText(label, startX + logoW + gap, y);
  }

  ctx.restore();
}
