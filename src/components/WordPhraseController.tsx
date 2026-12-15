import React from 'react';
import { CaptionMode, ClipCandidate } from '../types';
import {
  applyMaxWordsToCaptionBeats,
  clampCaptionMaxWords,
  MAX_CAPTION_MAX_WORDS,
  MIN_CAPTION_MAX_WORDS,
  resolveEffectiveMaxWords,
} from '../lib/captionPhrase';
import { CompactNumberInput } from './CompactNumberInput';

interface WordPhraseControllerProps {
  clip: Pick<ClipCandidate, 'captionMode' | 'captionMaxWords' | 'captions' | 'captionAnimation'>;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  compact?: boolean;
}

const QUICK_WORD_COUNTS = [1, 2, 3, 4, 5, 6, 8];

export const WordPhraseController: React.FC<WordPhraseControllerProps> = ({
  clip,
  onUpdateClip,
  compact = false,
}) => {
  const currentMode: CaptionMode = clip.captionMode || 'phrase';
  const effectiveMax = resolveEffectiveMaxWords(currentMode, clip.captionMaxWords);
  const phraseCount = applyMaxWordsToCaptionBeats(clip.captions, {
    captionMode: currentMode,
    captionMaxWords: effectiveMax,
    splitSingleWordBeats: true,
  }).length;

  const setMaxWords = (nextVal: number) => {
    const clamped = clampCaptionMaxWords(nextVal, effectiveMax);
    if (clamped <= 1) {
      onUpdateClip({
        captionMode: 'single-word',
        captionMaxWords: 1,
      });
    } else {
      onUpdateClip({
        captionMode: 'phrase',
        captionMaxWords: clamped,
      });
    }
  };

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5 rounded-lg border border-slate-800 bg-[#182032]/75 p-2.5'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-100">Word / Phrase Controller</span>
        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
          {effectiveMax === 1 ? '1 word/beat' : `Max ${effectiveMax}w`}
          {clip.captions.length > 0 ? ` · ${phraseCount} beats` : ''}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onUpdateClip({
              captionMode: 'phrase',
              captionMaxWords:
                typeof clip.captionMaxWords === 'number' && clip.captionMaxWords >= 2
                  ? clampCaptionMaxWords(clip.captionMaxWords)
                  : 4,
            })
          }
          className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap border ${
            currentMode === 'phrase'
              ? 'bg-indigo-600 text-white border-indigo-500 font-semibold shadow-xs shadow-indigo-950/60'
              : 'bg-[#121826] text-slate-300 border-slate-700/80 hover:border-indigo-400/50 hover:text-white'
          }`}
        >
          Phrase (Max {currentMode === 'phrase' ? effectiveMax : clip.captionMaxWords && clip.captionMaxWords >= 2 ? clampCaptionMaxWords(clip.captionMaxWords) : 4} words)
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateClip({
              captionMode: 'single-word',
              captionMaxWords: 1,
            })
          }
          className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap border ${
            currentMode === 'single-word'
              ? 'bg-indigo-600 text-white border-indigo-500 font-semibold shadow-xs shadow-indigo-950/60'
              : 'bg-[#121826] text-slate-300 border-slate-700/80 hover:border-indigo-400/50 hover:text-white'
          }`}
        >
          Single Word (1)
        </button>
      </div>

      <div className="space-y-1.5 pt-0.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-300">Max Words Per Phrase</span>
          <CompactNumberInput
            ariaLabel="Maximum words per subtitle phrase"
            value={effectiveMax}
            min={MIN_CAPTION_MAX_WORDS}
            max={MAX_CAPTION_MAX_WORDS}
            step={1}
            decimals={0}
            suffix=" words"
            onChange={(v) => setMaxWords(v)}
          />
        </div>
        <input
          type="range"
          aria-label="Maximum words per subtitle phrase"
          min={MIN_CAPTION_MAX_WORDS}
          max={MAX_CAPTION_MAX_WORDS}
          step={1}
          value={effectiveMax}
          onChange={(e) => setMaxWords(Number(e.target.value))}
          className="w-full accent-indigo-500 cursor-pointer"
        />
        <div className="grid grid-cols-7 gap-1">
          {QUICK_WORD_COUNTS.map((n) => {
            const active = effectiveMax === n;
            return (
              <button
                key={n}
                type="button"
                aria-label={`Set max ${n} ${n === 1 ? 'word' : 'words'}`}
                onClick={() => setMaxWords(n)}
                className={`py-1 rounded text-[11px] font-mono transition-all cursor-pointer border ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-500 font-semibold shadow-xs shadow-indigo-950/60'
                    : 'bg-[#121826] text-slate-300 border-slate-700/80 hover:border-indigo-400/50 hover:text-white'
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
