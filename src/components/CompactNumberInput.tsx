import React, { useEffect, useState } from 'react';

interface CompactNumberInputProps {
  value: number;
  min: number;
  max?: number;
  step?: number;
  displayScale?: number;
  decimals?: number;
  suffix?: string;
  ariaLabel?: string;
  className?: string;
  inputClassName?: string;
  onChange: (nextRawValue: number) => void;
}

export const CompactNumberInput: React.FC<CompactNumberInputProps> = ({
  value,
  min,
  max,
  step = 1,
  displayScale = 1,
  decimals,
  suffix = '',
  ariaLabel,
  className = '',
  inputClassName,
  onChange,
}) => {
  const autoDecimals = (() => {
    if (typeof decimals === 'number') return decimals;
    const scaledStep = step * displayScale;
    if (scaledStep >= 1 && Number.isInteger(scaledStep)) return 0;
    const str = String(Number(scaledStep.toFixed(4)));
    const dot = str.indexOf('.');
    return dot === -1 ? 0 : Math.min(2, str.length - dot - 1);
  })();

  const formatDisplay = (raw: number) => {
    const scaled = raw * displayScale;
    return autoDecimals === 0 ? String(Math.round(scaled)) : Number(scaled.toFixed(autoDecimals)).toString();
  };

  const [draft, setDraft] = useState<string>(() => formatDisplay(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatDisplay(value));
    }
  }, [value, focused, displayScale, autoDecimals]);

  const hasFiniteMax = typeof max === 'number' && Number.isFinite(max);
  const clampRaw = (raw: number) =>
    hasFiniteMax ? Math.max(min, Math.min(max, raw)) : Math.max(min, raw);

  const commitDraft = (text: string) => {
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) {
      setDraft(formatDisplay(value));
      return;
    }
    const raw = clampRaw(parsed / displayScale);
    const roundedRaw = Number(raw.toFixed(4));
    onChange(roundedRaw);
    setDraft(formatDisplay(roundedRaw));
  };

  const scaledMin = Number((min * displayScale).toFixed(autoDecimals));
  const scaledMax = hasFiniteMax ? Number((max * displayScale).toFixed(autoDecimals)) : undefined;
  const scaledStep = Number(Math.max(0.01, step * displayScale).toFixed(autoDecimals));

  return (
    <span className={`inline-flex items-center gap-0.5 shrink-0 ${className}`}>
      <input
        type="number"
        aria-label={ariaLabel}
        min={scaledMin}
        max={scaledMax}
        step={scaledStep}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          if (text === '' || text === '-' || text === '.' || text === '-.') return;
          const parsed = Number(text);
          if (Number.isFinite(parsed)) {
            const raw = clampRaw(parsed / displayScale);
            onChange(Number(raw.toFixed(4)));
          }
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft(draft);
            e.currentTarget.blur();
          }
        }}
        className={
          inputClassName ||
          'w-12 h-5 rounded border border-slate-700 bg-[#0E1420] px-1 text-right font-mono text-[10px] font-semibold text-slate-100 tabular-nums focus:border-indigo-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'
        }
      />
      {suffix && <span className="text-[10px] font-mono text-slate-400">{suffix}</span>}
    </span>
  );
};
