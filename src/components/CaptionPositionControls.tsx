import React from 'react';
import { CaptionPosition, ClipCandidate } from '../types';
import { CompactNumberInput } from './CompactNumberInput';

interface CaptionPositionControlsProps {
  clip: Pick<ClipCandidate, 'captionPosition' | 'captionX' | 'captionY' | 'cropMode' | 'splitRatio'>;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  compact?: boolean;
}

export function getDefaultCaptionY(
  clip: Pick<ClipCandidate, 'captionPosition' | 'cropMode' | 'splitRatio'>
): number {
  if (clip.captionPosition === 'top') return 15;
  if (clip.captionPosition === 'middle') {
    if (clip.cropMode === 'split') {
      const ratio = typeof clip.splitRatio === 'number' ? clip.splitRatio : 0.42;
      return Math.round(Math.max(25, Math.min(75, ratio * 100)));
    }
    return 50;
  }
  return 85;
}

export const CaptionPositionControls: React.FC<CaptionPositionControlsProps> = ({
  clip,
  onUpdateClip,
  compact = false,
}) => {
  const defaultY = getDefaultCaptionY(clip);
  const hasCustomX = typeof clip.captionX === 'number' && Number.isFinite(clip.captionX);
  const hasCustomY = typeof clip.captionY === 'number' && Number.isFinite(clip.captionY);
  const hasCustomXY = hasCustomX || hasCustomY;
  const curX = hasCustomX ? Math.round(Math.max(5, Math.min(95, clip.captionX!))) : 50;
  const curY = hasCustomY ? Math.round(Math.max(5, Math.min(95, clip.captionY!))) : defaultY;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={compact ? 'block text-[11px] font-medium text-[#334155]' : 'block text-xs font-semibold text-[#172033]'}>
          {compact ? 'Caption Position' : 'Subtitle Position'}
        </span>
        <div className="flex items-center gap-2">
          {!compact && (
            <span className="text-[10px] text-[#718096]">Drag on video or adjust X / Y</span>
          )}
          {hasCustomXY && (
            <button
              type="button"
              onClick={() => onUpdateClip({ captionX: undefined, captionY: undefined })}
              className="text-[10px] font-medium text-[#1599D6] hover:text-[#1184BA] cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {(['bottom', 'middle', 'top'] as CaptionPosition[]).map((pos) => {
          const isMatched = !hasCustomXY && clip.captionPosition === pos;
          return (
            <button
              key={pos}
              type="button"
              onClick={() =>
                onUpdateClip({
                  captionPosition: pos,
                  captionX: undefined,
                  captionY: undefined,
                })
              }
              className={`${compact ? 'py-1' : 'py-1.5'} rounded text-[11px] capitalize cursor-pointer border transition-all ${
                isMatched
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold shadow-xs shadow-slate-200/60'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6] hover:text-[#172033]'
              }`}
            >
              {pos}
            </button>
          );
        })}
      </div>

      <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2 pt-0.5' : 'space-y-2 pt-0.5'}>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#334155]">Horizontal (X)</span>
            <div className="flex items-center gap-1.5">
              <CompactNumberInput
                ariaLabel="Subtitle horizontal position X"
                value={curX}
                min={5}
                max={95}
                step={1}
                decimals={0}
                suffix="%"
                onChange={(v) => onUpdateClip({ captionX: v })}
              />
              {curX !== 50 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip({ captionX: hasCustomY ? 50 : undefined })
                  }
                  className="text-[10px] text-[#1599D6] hover:text-[#1184BA] cursor-pointer"
                >
                  Center
                </button>
              )}
            </div>
          </div>
          <input
            type="range"
            aria-label="Subtitle horizontal position X"
            min={5}
            max={95}
            step={1}
            value={curX}
            onChange={(e) => onUpdateClip({ captionX: Number(e.target.value) })}
            className="w-full accent-[#1599D6] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#334155]">Vertical (Y)</span>
            <CompactNumberInput
              ariaLabel="Subtitle vertical position Y"
              value={curY}
              min={5}
              max={95}
              step={1}
              decimals={0}
              suffix="%"
              onChange={(v) => onUpdateClip({ captionY: v })}
            />
          </div>
          <input
            type="range"
            aria-label="Subtitle vertical position Y"
            min={5}
            max={95}
            step={1}
            value={curY}
            onChange={(e) => onUpdateClip({ captionY: Number(e.target.value) })}
            className="w-full accent-[#1599D6] cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};
