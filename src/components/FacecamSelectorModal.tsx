import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  Crosshair,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ClipCandidate,
  SplitFacecamCandidate,
  SplitFacecamKeyframe,
  VideoProject,
} from '../types';
import { mediaUrl } from '../lib/api';
import {
  computeSplitLayoutGeometry,
  normalizedBoxFromRegion,
  regionFromNormalizedBox,
  stageAspectValue,
  type NormalizedBox,
} from '../lib/facecamSplit';
import { formatTimecode } from '../utils/format';

interface FacecamSelectorModalProps {
  open: boolean;
  project: VideoProject;
  clip: ClipCandidate;
  currentTime: number;
  detectingFacecam?: boolean;
  detectError?: string | null;
  onRunAutoDetect?: () => Promise<void> | void;
  onApplySelection: (patch: Partial<ClipCandidate>) => void;
  onClose: () => void;
}

const MIN_BOX_SIZE = 0.04;

function clampBox(box: NormalizedBox): NormalizedBox {
  const x = Math.max(0, Math.min(1 - MIN_BOX_SIZE, box.x));
  const y = Math.max(0, Math.min(1 - MIN_BOX_SIZE, box.y));
  const width = Math.max(MIN_BOX_SIZE, Math.min(1 - x, box.width));
  const height = Math.max(MIN_BOX_SIZE, Math.min(1 - y, box.height));
  return { x, y, width, height };
}

export function FacecamSelectorModal({
  open,
  project,
  clip,
  currentTime,
  detectingFacecam = false,
  detectError = null,
  onRunAutoDetect,
  onApplySelection,
  onClose,
}: FacecamSelectorModalProps) {
  const clampedStart = Math.max(0, clip.startTime);
  const clampedEnd = Math.max(clampedStart + 0.5, clip.endTime);

  const [selectedTime, setSelectedTime] = useState<number>(() =>
    Math.max(clampedStart, Math.min(clampedEnd, currentTime || clampedStart))
  );
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [frameError, setFrameError] = useState<string | null>(null);
  const [keyframes, setKeyframes] = useState<SplitFacecamKeyframe[]>(() =>
    Array.isArray(clip.facecamKeyframes) ? [...clip.facecamKeyframes] : []
  );

  const layoutGeom = useMemo(() => {
    const stageW = 1080;
    const stageH = Math.max(360, Math.round(stageW / stageAspectValue(clip.aspectRatio)));
    return computeSplitLayoutGeometry({
      stageW,
      stageH,
      splitDirection: clip.splitDirection || 'top-bottom',
      splitRatio: clip.splitRatio ?? 0.38,
      splitSpacing: clip.splitSpacing ?? 6,
      facecamSize: clip.facecamSize ?? 1,
    });
  }, [clip.aspectRatio, clip.splitDirection, clip.splitRatio, clip.splitSpacing, clip.facecamSize]);

  const paneAR = useMemo(
    () => layoutGeom.facecamContent.w / Math.max(1, layoutGeom.facecamContent.h),
    [layoutGeom]
  );

  const initialBox = useMemo<NormalizedBox>(() => {
    const candidate = clip.facecamCandidates?.[0];
    if (
      !clip.facecamManualOverride &&
      !clip.facecamAutoDetected &&
      candidate &&
      candidate.width > 0.03
    ) {
      return clampBox({
        x: candidate.x - candidate.width / 2,
        y: candidate.y - candidate.height / 2,
        width: candidate.width,
        height: candidate.height,
      });
    }
    return clampBox(
      normalizedBoxFromRegion(
        clip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1.5 },
        project.width || 1280,
        project.height || 720,
        paneAR
      )
    );
  }, [
    clip.facecamCandidates,
    clip.facecamManualOverride,
    clip.facecamAutoDetected,
    clip.splitTopCrop,
    paneAR,
    project.height,
    project.width,
  ]);

  const [box, setBox] = useState<NormalizedBox>(initialBox);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedTime(Math.max(clampedStart, Math.min(clampedEnd, currentTime || clampedStart)));
    setKeyframes(Array.isArray(clip.facecamKeyframes) ? [...clip.facecamKeyframes] : []);
    setBox(initialBox);
    setSavedNotice(null);
    setFrameError(null);
  }, [open, clip.id]);

  if (!open) return null;

  const frameUrl = mediaUrl(
    `/api/videos/${encodeURIComponent(project.id)}/frame?time=${selectedTime.toFixed(2)}`
  );

  const pointFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = overlayRef.current;
    if (!el) return { x: 0.5, y: 0.5 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Let clicks on candidate buttons pass through without overriding drag start
    if ((e.target as HTMLElement).closest('button[data-candidate-btn="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = pointFromEvent(e);
    dragStartRef.current = pt;
    setBox({ x: pt.x, y: pt.y, width: MIN_BOX_SIZE, height: MIN_BOX_SIZE });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const pt = pointFromEvent(e);
    const x0 = Math.min(dragStartRef.current.x, pt.x);
    const y0 = Math.min(dragStartRef.current.y, pt.y);
    const w = Math.max(MIN_BOX_SIZE, Math.abs(pt.x - dragStartRef.current.x));
    const h = Math.max(MIN_BOX_SIZE, Math.abs(pt.y - dragStartRef.current.y));
    setBox(clampBox({ x: x0, y: y0, width: w, height: h }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    dragStartRef.current = null;
  };

  const selectCandidateBox = (cand: SplitFacecamCandidate) => {
    setBox(
      clampBox({
        x: cand.x - cand.width / 2,
        y: cand.y - cand.height / 2,
        width: cand.width,
        height: cand.height,
      })
    );
    setSavedNotice(null);
  };

  const buildRegionFromCurrentBox = () =>
    regionFromNormalizedBox(box, project.width || 1280, project.height || 720, paneAR);

  const handleAddKeyframeAtTime = () => {
    const region = buildRegionFromCurrentBox();
    const roundedTime = Number(selectedTime.toFixed(2));
    const next = [...keyframes.filter((kf) => Math.abs(kf.time - roundedTime) > 0.2), {
      time: roundedTime,
      ...region,
    }].sort((a, b) => a.time - b.time);
    setKeyframes(next);
    setSavedNotice(`Added facecam keyframe at ${formatTimecode(roundedTime)}. Click Apply to save.`);
  };

  const handleApplyEntireClip = () => {
    const region = buildRegionFromCurrentBox();
    onApplySelection({
      cropMode: 'split',
      aspectRatio: '9:16',
      splitTopCrop: region,
      facecamKeyframes: keyframes.length > 0 ? keyframes : undefined,
      facecamManualOverride: true,
      facecamAutoDetected: false,
      facecamDetectionStatus: 'manual',
      facecamDetectionWarning: undefined,
    });
    onClose();
  };

  const handleApplyWithKeyframes = () => {
    const region = buildRegionFromCurrentBox();
    const nextKfs =
      keyframes.length > 0
        ? keyframes
        : [{ time: Number(selectedTime.toFixed(2)), ...region }];
    onApplySelection({
      cropMode: 'split',
      aspectRatio: '9:16',
      splitTopCrop: nextKfs[0],
      facecamKeyframes: nextKfs,
      facecamManualOverride: true,
      facecamAutoDetected: false,
      facecamDetectionStatus: 'manual',
      facecamDetectionWarning: undefined,
    });
    onClose();
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="facecam-selector-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-[#2A2648] bg-[#100E1E] text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#221E3D] bg-[#141227] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Crosshair className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="facecam-selector-title" className="text-sm font-semibold text-white">
                Select Streamer Facecam Region
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Drag across the video frame to draw the webcam box, or click an AI candidate overlay.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRunAutoDetect && (
              <button
                type="button"
                disabled={detectingFacecam}
                onClick={() => void onRunAutoDetect()}
                className="h-8 px-3 rounded-lg border border-violet-500/40 bg-violet-600/20 hover:bg-violet-600/35 text-violet-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {detectingFacecam ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{detectingFacecam ? 'Scanning...' : 'Auto-Detect Facecam'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close facecam selector"
              className="p-1.5 rounded-lg border border-[#2B274B] bg-[#181531] text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* Status / Fallback Banner */}
          {(detectError ||
            clip.facecamDetectionStatus === 'failed' ||
            clip.facecamDetectionStatus === 'uncertain') && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/45 bg-amber-950/35 px-3 py-2 flex items-start gap-2 text-xs text-amber-200"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-white">Manual Facecam Selection Recommended</p>
                <p className="text-[11px] text-amber-200/90">
                  {detectError ||
                    clip.facecamDetectionWarning ||
                    'Auto-detection could not reliably distinguish a dedicated webcam overlay from in-game faces. Drag a box over the webcam below.'}
                </p>
              </div>
            </div>
          )}

          {/* Frame Draw Canvas */}
          <div className="rounded-xl border border-[#242042] bg-[#080710] p-3 flex flex-col items-center justify-center">
            <div
              ref={overlayRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              style={{
                aspectRatio: `${Math.max(16, project.width || 16)} / ${Math.max(9, project.height || 9)}`,
              }}
              className="relative max-h-[52vh] w-auto max-w-full select-none touch-none cursor-crosshair overflow-hidden rounded-lg border border-[#2D284E] bg-black"
            >
              <img
                src={frameUrl}
                alt={`Video frame at ${formatTimecode(selectedTime)}`}
                draggable={false}
                onLoad={() => {
                  setFrameLoaded(true);
                  setFrameError(null);
                }}
                onError={() => {
                  setFrameLoaded(false);
                  setFrameError('Could not load video frame preview at this timestamp.');
                }}
                className="w-full h-full object-contain pointer-events-none select-none"
              />

              {!frameLoaded && !frameError && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-slate-300 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-violet-400" aria-hidden="true" />
                  <span>Loading video frame...</span>
                </div>
              )}

              {frameError && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-xs text-red-300 p-4 text-center">
                  {frameError}
                </div>
              )}

              {/* Darkened outside mask approximation using box shadow on active box */}
              <div
                aria-label="Selected facecam rectangle"
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.width * 100}%`,
                  height: `${box.height * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(5, 4, 12, 0.55)',
                }}
                className="absolute border-2 border-violet-400 rounded-[4px] pointer-events-none"
              >
                <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-violet-600 text-[10px] font-mono font-semibold text-white whitespace-nowrap">
                  Facecam ({Math.round(box.width * 100)}% × {Math.round(box.height * 100)}%)
                </span>
              </div>

              {/* AI Candidate Boxes */}
              {(clip.facecamCandidates || []).map((cand, idx) => (
                <button
                  key={cand.id || `cand_${idx}`}
                  data-candidate-btn="true"
                  type="button"
                  onClick={() => selectCandidateBox(cand)}
                  style={{
                    left: `${Math.max(0, cand.x - cand.width / 2) * 100}%`,
                    top: `${Math.max(0, cand.y - cand.height / 2) * 100}%`,
                    width: `${cand.width * 100}%`,
                    height: `${cand.height * 100}%`,
                  }}
                  title={`Click to select ${cand.label || `Candidate #${idx + 1}`}`}
                  className="absolute border border-dashed border-emerald-400/90 hover:bg-emerald-500/15 rounded-[3px] cursor-pointer text-left"
                >
                  <span className="inline-block bg-emerald-600/90 text-white text-[9px] font-semibold px-1 py-0.5 rounded-br capitalize">
                    {cand.label || `AI #${idx + 1}`} ({cand.confidence})
                  </span>
                </button>
              ))}
            </div>

            {/* Frame Timestamp Scrubber */}
            <div className="w-full max-w-2xl mt-3 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono tabular-nums text-slate-300 shrink-0">
                Frame: <strong className="text-white">{formatTimecode(selectedTime)}</strong>
              </span>
              <input
                type="range"
                aria-label="Inspect video frame timestamp"
                min={clampedStart}
                max={clampedEnd}
                step={0.25}
                value={selectedTime}
                onChange={(e) => {
                  setFrameLoaded(false);
                  setSelectedTime(Number(e.target.value));
                }}
                className="flex-1 min-w-[160px] accent-violet-500 cursor-pointer"
              />
              <div className="flex items-center gap-1 shrink-0">
                {[
                  { label: 'Start', t: clampedStart },
                  { label: 'Mid', t: (clampedStart + clampedEnd) / 2 },
                  { label: 'End', t: Math.max(clampedStart, clampedEnd - 0.5) },
                ].map((pt) => (
                  <button
                    key={pt.label}
                    type="button"
                    onClick={() => {
                      setFrameLoaded(false);
                      setSelectedTime(Number(pt.t.toFixed(2)));
                    }}
                    className="px-2 py-1 rounded border border-[#2B274B] bg-[#16132B] hover:border-violet-400/50 text-[11px] text-slate-200 cursor-pointer"
                  >
                    {pt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Temporal Tracking Keyframes Row (for moving facecams) */}
          <div className="rounded-xl border border-[#242042] bg-[#141227] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white">
                  Facecam Position Keyframes ({keyframes.length})
                </p>
                <p className="text-[11px] text-slate-400">
                  Add keyframes at multiple timestamps if the streamer moves their webcam box mid-clip.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setBox({ x: 0.02, y: 0.04, width: 0.28, height: 0.28 })
                  }
                  title="Reset box to starter size"
                  className="h-7 px-2.5 rounded-lg border border-[#2E2A52] bg-[#0E0C1D] hover:text-white text-[11px] text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset Box</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddKeyframeAtTime}
                  className="h-7 px-2.5 rounded-lg border border-violet-500/40 bg-violet-600/20 hover:bg-violet-600/35 text-violet-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>Add Keyframe @ {formatTimecode(selectedTime)}</span>
                </button>
              </div>
            </div>

            {savedNotice && (
              <p className="text-[11px] text-emerald-300">{savedNotice}</p>
            )}

            {keyframes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {keyframes.map((kf, i) => (
                  <div
                    key={`${kf.time}_${i}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#2C274E] bg-[#0E0C1D] px-2 py-1 text-[11px] font-mono tabular-nums"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFrameLoaded(false);
                        setSelectedTime(kf.time);
                        setBox(
                          clampBox(
                            normalizedBoxFromRegion(
                              kf,
                              project.width || 1280,
                              project.height || 720,
                              paneAR
                            )
                          )
                        );
                      }}
                      className="text-slate-200 hover:text-white cursor-pointer"
                    >
                      {formatTimecode(kf.time)} · {Math.round(kf.x * 100)}%,{Math.round(kf.y * 100)}%
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove keyframe at ${formatTimecode(kf.time)}`}
                      onClick={() =>
                        setKeyframes((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      className="text-slate-400 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#221E3D] bg-[#141227] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl border border-[#2B274B] bg-[#17142D] text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {keyframes.length > 0 && (
              <button
                type="button"
                onClick={handleApplyWithKeyframes}
                className="h-9 px-3.5 rounded-xl border border-violet-500/45 bg-violet-600/20 hover:bg-violet-600/35 text-xs font-semibold text-violet-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Apply with {keyframes.length} Keyframe{keyframes.length === 1 ? '' : 's'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleApplyEntireClip}
              className="h-9 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Apply Selection to Clip</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
