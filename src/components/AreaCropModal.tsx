import React, { useEffect, useRef, useState } from 'react';
import { Crop, RotateCcw, X, ZoomIn } from 'lucide-react';
import type { ClipCandidate, SplitRegionConfig, VideoProject } from '../types';
import { mediaUrl } from '../lib/api';

interface AreaCropModalProps {
  project: VideoProject;
  secondaryProject: VideoProject | null;
  clip: ClipCandidate;
  initialTarget: 'top' | 'bottom';
  currentTime: number;
  onApply: (patch: Partial<ClipCandidate>) => void;
  onClose: () => void;
}

function clampCrop(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const AreaCropModal: React.FC<AreaCropModalProps> = ({
  project,
  secondaryProject,
  clip,
  initialTarget,
  currentTime,
  onApply,
  onClose,
}) => {
  const [target, setTarget] = useState<'top' | 'bottom'>(initialTarget);
  const [topCrop, setTopCrop] = useState<SplitRegionConfig>({
    x: clip.splitTopCrop?.x ?? 0.5,
    y: clip.splitTopCrop?.y ?? 0.25,
    zoom: clip.splitTopCrop?.zoom ?? 1.25,
  });
  const [bottomCrop, setBottomCrop] = useState<SplitRegionConfig>({
    x: clip.splitBottomCrop?.x ?? 0.5,
    y: clip.splitBottomCrop?.y ?? 0.65,
    zoom: clip.splitBottomCrop?.zoom ?? 1.0,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const activeCrop = target === 'top' ? topCrop : bottomCrop;
  const setActiveCrop = target === 'top' ? setTopCrop : setBottomCrop;

  const sourceProject =
    target === 'bottom' && clip.splitSource === 'project' && secondaryProject
      ? secondaryProject
      : project;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const seekSec =
      target === 'bottom' && secondaryProject
        ? 0.5
        : Math.max(0, Math.min(project.duration || currentTime, currentTime || clip.startTime || 0.5));
    try {
      vid.currentTime = seekSec;
    } catch {
      // ignore if metadata not yet ready
    }
  }, [target, sourceProject.id, currentTime, clip.startTime, project.duration, secondaryProject]);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = clampCrop((clientX - rect.left) / rect.width, 0.05, 0.95);
    const ny = clampCrop((clientY - rect.top) / rect.height, 0.05, 0.95);
    setActiveCrop((prev) => ({
      ...prev,
      x: Number(nx.toFixed(3)),
      y: Number(ny.toFixed(3)),
    }));
  };

  const boxWidthPct = clampCrop(100 / Math.max(1, activeCrop.zoom), 18, 96);
  const boxHeightPct = clampCrop(68 / Math.max(1, activeCrop.zoom), 16, 92);
  const boxLeftPct = clampCrop(activeCrop.x * 100 - boxWidthPct / 2, 0, 100 - boxWidthPct);
  const boxTopPct = clampCrop(activeCrop.y * 100 - boxHeightPct / 2, 0, 100 - boxHeightPct);

  return (
    <div
      className="animate-ui-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Streamer Split Area Crop"
        onClick={(e) => e.stopPropagation()}
        className="animate-ui-modal w-full max-w-2xl rounded-2xl border border-[#312C56] bg-[#110F22] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[#252142] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crop className="w-4 h-4 text-violet-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Select Split-Screen Crop Area</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crop modal"
            className="w-8 h-8 rounded-lg border border-[#262244] bg-[#181530] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-[#28234A] bg-[#0C0A18] p-1">
              <button
                type="button"
                onClick={() => setTarget('top')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  target === 'top'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Top Facecam Area
              </button>
              <button
                type="button"
                onClick={() => setTarget('bottom')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  target === 'bottom'
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Bottom Gameplay / Main Area
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setActiveCrop(
                  target === 'top'
                    ? { x: 0.5, y: 0.25, zoom: 1.25 }
                    : { x: 0.5, y: 0.65, zoom: 1.0 }
                )
              }
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Region
            </button>
          </div>

          {/* Interactive Video Frame + Draggable Reticle */}
          <div
            ref={stageRef}
            onPointerDown={(e) => {
              setDragging(true);
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              updateFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (dragging) updateFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={() => setDragging(false)}
            className="relative w-full aspect-video rounded-xl overflow-hidden border border-[#2C2750] bg-black select-none cursor-crosshair"
          >
            <video
              ref={videoRef}
              key={sourceProject.id}
              src={mediaUrl(sourceProject.sourceUrl)}
              muted
              playsInline
              preload="metadata"
              className="w-full h-full object-contain pointer-events-none opacity-85"
            />
            <div className="absolute inset-0 bg-black/35 pointer-events-none" />
            <div
              className="absolute border-2 border-violet-400 bg-violet-500/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] rounded-md pointer-events-none transition-[left,top,width,height] duration-75"
              style={{
                left: `${boxLeftPct}%`,
                top: `${boxTopPct}%`,
                width: `${boxWidthPct}%`,
                height: `${boxHeightPct}%`,
              }}
            >
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-violet-600 text-[10px] font-semibold text-white">
                {target === 'top' ? 'Facecam Crop' : 'Gameplay Crop'}
              </span>
            </div>
          </div>

          {/* Fine Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="flex items-center justify-between text-slate-300">
                <span>Center X</span>
                <span className="font-mono text-violet-300">{Math.round(activeCrop.x * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.01}
                value={activeCrop.x}
                onChange={(e) =>
                  setActiveCrop((prev) => ({ ...prev, x: Number(e.target.value) }))
                }
                className="w-full accent-violet-500"
              />
            </label>
            <label className="space-y-1">
              <span className="flex items-center justify-between text-slate-300">
                <span>Center Y</span>
                <span className="font-mono text-violet-300">{Math.round(activeCrop.y * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.01}
                value={activeCrop.y}
                onChange={(e) =>
                  setActiveCrop((prev) => ({ ...prev, y: Number(e.target.value) }))
                }
                className="w-full accent-violet-500"
              />
            </label>
            <label className="space-y-1">
              <span className="flex items-center justify-between text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <ZoomIn className="w-3 h-3 text-violet-400" aria-hidden="true" />
                  Zoom
                </span>
                <span className="font-mono text-violet-300">{activeCrop.zoom.toFixed(2)}×</span>
              </span>
              <input
                type="range"
                min={1}
                max={3.5}
                step={0.05}
                value={activeCrop.zoom}
                onChange={(e) =>
                  setActiveCrop((prev) => ({ ...prev, zoom: Number(e.target.value) }))
                }
                className="w-full accent-violet-500"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-[#252142] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApply({
                  splitTopCrop: topCrop,
                  splitBottomCrop: bottomCrop,
                });
                onClose();
              }}
              className="ui-btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Apply Crop Regions
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
