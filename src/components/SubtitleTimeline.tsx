import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  Captions,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { CaptionBeat, ClipCandidate } from '../types';
import { formatTimecode, RawSubtitleCue, SubtitleUploadTimingMode } from '../utils/format';

interface SubtitleTimelineProps {
  clip: ClipCandidate;
  currentTime: number;
  onSeekTo: (time: number) => void;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
  onAutoSync?: () => void;
  isSyncing?: boolean;
  embedded?: boolean;
  visible?: boolean;
  locked?: boolean;
  isSelectedTrack?: boolean;
  onToggleVisible?: () => void;
  onToggleLock?: () => void;
  onSelectTrack?: () => void;
  onSelectBeat?: (beatId: string) => void;
  uploadedRawCues?: RawSubtitleCue[] | null;
  uploadTimingMode?: SubtitleUploadTimingMode;
  onReapplyUploadedMode?: (mode: SubtitleUploadTimingMode) => void;
  uploadedFileName?: string | null;
}

function rescaleWords(
  beat: CaptionBeat,
  nextStart: number,
  nextEnd: number
): CaptionBeat['words'] {
  if (!Array.isArray(beat.words) || beat.words.length === 0) return undefined;
  const oldSpan = Math.max(0.05, beat.end - beat.start);
  const newSpan = Math.max(0.05, nextEnd - nextStart);
  return beat.words.map((w) => {
    const rStart = (w.start - beat.start) / oldSpan;
    const rEnd = (w.end - beat.start) / oldSpan;
    const ws = Number(
      Math.max(nextStart, Math.min(nextEnd - 0.04, nextStart + rStart * newSpan)).toFixed(3)
    );
    const we = Number(
      Math.max(ws + 0.04, Math.min(nextEnd, nextStart + rEnd * newSpan)).toFixed(3)
    );
    return { ...w, start: ws, end: we };
  });
}

function updateBeatTokensForText(beat: CaptionBeat, nextText: string): CaptionBeat {
  const nextTokens = nextText.trim().split(/\s+/).filter(Boolean);
  if (beat.words && beat.words.length === nextTokens.length && nextTokens.length > 0) {
    return {
      ...beat,
      text: nextText,
      line1: undefined,
      line2: undefined,
      words: beat.words.map((w, wi) => ({ ...w, word: nextTokens[wi] })),
    };
  }
  return {
    ...beat,
    text: nextText,
    line1: undefined,
    line2: undefined,
    words: undefined,
  };
}

export function SubtitleTimeline({
  clip,
  currentTime,
  onSeekTo,
  onUpdateClip,
  onAutoSync,
  isSyncing = false,
  embedded = false,
  visible = true,
  locked = false,
  isSelectedTrack = false,
  onToggleVisible,
  onToggleLock,
  onSelectTrack,
  onSelectBeat,
  uploadedRawCues,
  uploadTimingMode = 'clip',
  onReapplyUploadedMode,
  uploadedFileName,
}: SubtitleTimelineProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<{
    beatId: string;
    mode: 'move' | 'start' | 'end';
    startClientX: number;
    origStart: number;
    origEnd: number;
  } | null>(null);

  const captions = useMemo(
    () => [...clip.captions].sort((a, b) => a.start - b.start),
    [clip.captions]
  );

  const clipDur = Math.max(0.5, clip.endTime - clip.startTime);
  const captionOffset = clip.captionOffset || 0;
  const playheadPct = Math.max(
    0,
    Math.min(100, ((currentTime - clip.startTime) / clipDur) * 100)
  );

  const selectedBeat = useMemo(
    () => captions.find((b) => b.id === selectedId) || null,
    [captions, selectedId]
  );

  useEffect(() => {
    if (!dragState || locked) return;
    const onMove = (e: PointerEvent) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const deltaSec = ((e.clientX - dragState.startClientX) / rect.width) * clipDur;
      const minDur = 0.15;

      const updated = clip.captions.map((c) => {
        if (c.id !== dragState.beatId) return c;
        let nextStart = dragState.origStart;
        let nextEnd = dragState.origEnd;
        if (dragState.mode === 'move') {
          const span = Math.max(minDur, dragState.origEnd - dragState.origStart);
          const maxStart = Math.max(clip.startTime, clip.endTime - span);
          nextStart = Math.max(clip.startTime, Math.min(maxStart, dragState.origStart + deltaSec));
          nextEnd = Math.min(clip.endTime, nextStart + span);
        } else if (dragState.mode === 'start') {
          nextStart = Math.max(
            clip.startTime,
            Math.min(dragState.origEnd - minDur, dragState.origStart + deltaSec)
          );
        } else {
          nextEnd = Math.min(
            clip.endTime,
            Math.max(dragState.origStart + minDur, dragState.origEnd + deltaSec)
          );
        }
        nextStart = Number(nextStart.toFixed(2));
        nextEnd = Number(nextEnd.toFixed(2));
        return {
          ...c,
          start: nextStart,
          end: nextEnd,
          words: rescaleWords(c, nextStart, nextEnd),
        };
      });

      onUpdateClip({ captions: updated });
    };
    const onUp = () => setDragState(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragState, locked, clip.captions, clip.startTime, clip.endTime, clipDur, onUpdateClip]);

  if (!embedded && captions.length === 0) return null;

  const shiftAllCaptionsBy = (deltaSec: number) => {
    const netShift = deltaSec + captionOffset;
    const minDur = 0.12;
    const shifted = captions
      .map((beat) => {
        const span = Math.max(minDur, beat.end - beat.start);
        const rawS = beat.start + netShift;
        const rawE = beat.end + netShift;
        const clampedS = Number(
          Math.max(clip.startTime, Math.min(clip.endTime - minDur, rawS)).toFixed(2)
        );
        const clampedE = Number(
          Math.min(clip.endTime, Math.max(clampedS + minDur, Math.min(clip.endTime, Math.max(rawE, clampedS + Math.min(span, 0.25))))).toFixed(2)
        );
        return {
          ...beat,
          start: clampedS,
          end: clampedE,
          words: rescaleWords(beat, clampedS, clampedE),
        };
      })
      .filter((b) => b.end - b.start >= 0.08);

    onUpdateClip({
      captions: shifted,
      captionOffset: 0,
    });
  };

  const alignFirstCueTo = (targetAbsTime: number) => {
    if (captions.length === 0) return;
    const firstEffStart = captions[0].start + captionOffset;
    const delta = targetAbsTime - firstEffStart;
    shiftAllCaptionsBy(delta);
  };

  const fitAllCaptionsToClip = () => {
    if (captions.length === 0) return;
    const minStart = Math.min(...captions.map((c) => c.start));
    const maxEnd = Math.max(...captions.map((c) => c.end));
    const span = Math.max(0.2, maxEnd - minStart);
    const fitted = captions.map((beat) => {
      const nextStart = Number(
        (clip.startTime + ((beat.start - minStart) / span) * clipDur).toFixed(2)
      );
      const nextEnd = Number(
        Math.min(
          clip.endTime,
          Math.max(nextStart + 0.12, clip.startTime + ((beat.end - minStart) / span) * clipDur)
        ).toFixed(2)
      );
      return {
        ...beat,
        start: nextStart,
        end: nextEnd,
        words: rescaleWords(beat, nextStart, nextEnd),
      };
    });
    onUpdateClip({
      captions: fitted,
      captionOffset: 0,
    });
  };

  const addSubtitleAtPlayhead = () => {
    const t = Math.max(clip.startTime, Math.min(clip.endTime - 0.5, currentTime || clip.startTime));
    const newId = `cap_man_${Date.now().toString(36)}`;
    const newBeat: CaptionBeat = {
      id: newId,
      start: Number(t.toFixed(2)),
      end: Number(Math.min(clip.endTime, t + 1.8).toFixed(2)),
      text: 'New subtitle line',
    };
    const nextList = [...clip.captions, newBeat].sort((a, b) => a.start - b.start);
    onUpdateClip({
      captions: nextList,
      captionStyle: clip.captionStyle === 'none' ? 'hormozi' : clip.captionStyle,
    });
    setSelectedId(newId);
    setCollapsed(false);
  };

  const splitSelectedAtPlayhead = () => {
    if (!selectedBeat) return;
    const targetTime = Number((currentTime - captionOffset).toFixed(2));
    if (targetTime <= selectedBeat.start + 0.15 || targetTime >= selectedBeat.end - 0.15) return;
    const words = selectedBeat.text.trim().split(/\s+/).filter(Boolean);
    const ratio = (targetTime - selectedBeat.start) / Math.max(0.2, selectedBeat.end - selectedBeat.start);
    const splitWordIdx =
      words.length >= 2 ? Math.max(1, Math.min(words.length - 1, Math.round(words.length * ratio))) : 0;

    const firstText = splitWordIdx > 0 ? words.slice(0, splitWordIdx).join(' ') : selectedBeat.text;
    const secondText = splitWordIdx > 0 ? words.slice(splitWordIdx).join(' ') : selectedBeat.text;

    const firstBeat: CaptionBeat = {
      ...updateBeatTokensForText(
        { ...selectedBeat, end: targetTime, words: undefined },
        firstText
      ),
      id: selectedBeat.id,
      start: selectedBeat.start,
      end: targetTime,
    };
    const secondBeat: CaptionBeat = {
      ...updateBeatTokensForText(
        { ...selectedBeat, start: targetTime, words: undefined },
        secondText
      ),
      id: `${selectedBeat.id}_sp_${Date.now().toString(36)}`,
      start: targetTime,
      end: selectedBeat.end,
    };

    const nextList = captions
      .flatMap((c) => (c.id === selectedBeat.id ? [firstBeat, secondBeat] : [c]))
      .sort((a, b) => a.start - b.start);
    onUpdateClip({ captions: nextList });
  };

  return (
    <section
      className={
        embedded
          ? 'border-b border-[#201C3B]'
          : 'rounded-xl border border-[#282348] bg-[#121024] overflow-hidden shrink-0'
      }
    >
      {/* Interactive Captions Track Row */}
      {!collapsed && (
        <div
          className={
            embedded
              ? 'flex items-stretch border-b border-[#201C3B]'
              : 'px-3 pt-2.5 flex items-stretch gap-2.5'
          }
        >
          <div
            onClick={() => onSelectTrack?.()}
            className={
              embedded
                ? `w-[110px] sm:w-[132px] shrink-0 border-r border-[#201C3B] px-2 py-1 flex items-center justify-between gap-1 text-xs font-medium cursor-pointer transition-colors ${
                    isSelectedTrack
                      ? 'bg-[#191533] text-white'
                      : 'bg-[#100E20] text-slate-200 hover:bg-[#141128]'
                  }`
                : 'hidden sm:flex w-[112px] shrink-0 rounded-lg border border-[#262344] bg-[#0B0A17] px-2 items-center justify-between gap-1 text-xs font-medium text-slate-300'
            }
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Captions className={`w-3.5 h-3.5 shrink-0 ${visible ? 'text-violet-400' : 'text-slate-600'}`} aria-hidden="true" />
              <span className={`truncate text-[11px] ${visible ? '' : 'text-slate-500 line-through'}`}>
                Captions
              </span>
            </div>
            {(onToggleVisible || onToggleLock) && (
              <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                {onToggleVisible && (
                  <button
                    type="button"
                    onClick={onToggleVisible}
                    aria-label={visible ? 'Hide Captions track' : 'Show Captions track'}
                    title={visible ? 'Hide Captions track' : 'Show Captions track'}
                    className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                      visible ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-300'
                    }`}
                  >
                    {visible ? <Eye className="w-3 h-3" aria-hidden="true" /> : <EyeOff className="w-3 h-3" aria-hidden="true" />}
                  </button>
                )}
                {onToggleLock && (
                  <button
                    type="button"
                    onClick={onToggleLock}
                    aria-label={locked ? 'Unlock Captions track' : 'Lock Captions track'}
                    title={locked ? 'Unlock Captions track' : 'Lock Captions track'}
                    className={`p-1 rounded hover:bg-[#231E42] cursor-pointer transition-colors ${
                      locked ? 'text-amber-400' : 'text-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {locked ? <Lock className="w-3 h-3" aria-hidden="true" /> : <Unlock className="w-3 h-3" aria-hidden="true" />}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className={embedded ? 'flex-1 min-w-0 p-1 bg-[#0A0816]' : 'flex-1 min-w-0'}>
            <div
              ref={trackRef}
              onClick={(e) => {
                onSelectTrack?.();
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                onSeekTo(Number((clip.startTime + ratio * clipDur).toFixed(2)));
              }}
              className={`relative w-full h-11 rounded-lg border border-[#242042] bg-[#0D0B1A] overflow-hidden cursor-pointer select-none touch-none transition-opacity ${
                visible ? 'opacity-100' : 'opacity-40'
              }`}
            >
              {captions.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-500 pointer-events-none">
                  No captions yet — click Auto Sync or + Add Subtitle
                </div>
              )}
            {captions.map((beat, idx) => {
              const effStart = beat.start + captionOffset;
              const effEnd = beat.end + captionOffset;
              const rawLeftPct = ((effStart - clip.startTime) / clipDur) * 100;
              const rawRightPct = ((effEnd - clip.startTime) / clipDur) * 100;
              if (rawRightPct <= 0 || rawLeftPct >= 100) return null;
              const leftPct = Math.max(0, rawLeftPct);
              const rightPct = Math.min(100, rawRightPct);
              const widthPct = Math.max(2.6, rightPct - leftPct);
              const adjTime = currentTime - captionOffset;
              const isPlayingHere = adjTime >= beat.start && adjTime <= beat.end;
              const isSelected = beat.id === selectedId;
              const rowClass = idx % 2 === 0 ? 'top-1' : 'bottom-1';

              return (
                <div
                  key={beat.id}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  title={`${beat.text} (${formatTimecode(Math.max(0, effStart - clip.startTime), true)} – ${formatTimecode(Math.max(0, effEnd - clip.startTime), true)})`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedId(beat.id);
                    onSelectBeat?.(beat.id);
                    onSeekTo(Math.max(clip.startTime, Math.min(clip.endTime, effStart)));
                    if (locked) return;
                    setDragState({
                      beatId: beat.id,
                      mode: 'move',
                      startClientX: e.clientX,
                      origStart: beat.start,
                      origEnd: beat.end,
                    });
                  }}
                  className={`absolute ${rowClass} h-4.5 rounded-md border px-2 flex items-center text-[10px] font-medium truncate transition-all ${
                    locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                  } ${
                    isPlayingHere
                      ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white border-violet-300 z-10 shadow-[0_2px_10px_rgba(124,58,237,0.65)]'
                      : isSelected
                      ? 'bg-sky-500/35 text-white border-sky-400 ring-1 ring-sky-400 z-10'
                      : 'bg-violet-600/35 text-violet-100 border-violet-500/50 hover:bg-violet-600/55 hover:border-violet-400'
                  }`}
                >
                  {/* Left resize handle */}
                  {!locked && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedId(beat.id);
                        onSelectBeat?.(beat.id);
                        setDragState({
                          beatId: beat.id,
                          mode: 'start',
                          startClientX: e.clientX,
                          origStart: beat.start,
                          origEnd: beat.end,
                        });
                      }}
                      className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-white/40 rounded-l"
                    />
                  )}
                  <span className="truncate pointer-events-none">{beat.text}</span>
                  {/* Right resize handle */}
                  {!locked && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedId(beat.id);
                        onSelectBeat?.(beat.id);
                        setDragState({
                          beatId: beat.id,
                          mode: 'end',
                          startClientX: e.clientX,
                          origStart: beat.start,
                          origEnd: beat.end,
                        });
                      }}
                      className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-white/40 rounded-r"
                    />
                  )}
                </div>
              );
            })}

              {/* Playhead Needle */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="absolute inset-y-0 w-0.5 bg-violet-300 shadow-[0_0_8px_rgba(167,139,250,0.95)] z-20 pointer-events-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* Selected Subtitle Cue Quick Editor */}
      {!collapsed && selectedBeat && (
        <div
          className={
            embedded
              ? 'rounded-lg border border-[#312C56] bg-[#17142B] px-3 py-2 space-y-2 animate-ui-list'
              : 'mx-3 mt-2 rounded-lg border border-[#312C56] bg-[#17142B] px-3 py-2 space-y-2 animate-ui-list'
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              disabled={locked}
              value={selectedBeat.text}
              aria-label="Selected subtitle cue text"
              onChange={(e) => {
                if (locked) return;
                const updated = clip.captions.map((c) =>
                  c.id === selectedBeat.id ? updateBeatTokensForText(c, e.target.value) : c
                );
                onUpdateClip({ captions: updated });
              }}
              className="flex-1 min-w-[160px] rounded-md border border-[#312C56] bg-[#0B0A17] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-violet-500 disabled:opacity-50"
            />

            <label className="flex items-center gap-1 rounded-md border border-[#312C56] bg-[#0B0A17] px-2 py-1 text-[11px] text-slate-400">
              <span>In</span>
              <input
                type="number"
                disabled={locked}
                step={0.1}
                min={0}
                max={Math.max(0, Number((selectedBeat.end - clip.startTime - 0.1).toFixed(2)))}
                value={Number(Math.max(0, selectedBeat.start - clip.startTime).toFixed(2))}
                onChange={(e) => {
                  if (locked) return;
                  const relS = Math.max(
                    0,
                    Math.min(
                      selectedBeat.end - clip.startTime - 0.1,
                      Number(e.target.value) || 0
                    )
                  );
                  const absStart = Number((clip.startTime + relS).toFixed(2));
                  const updated = clip.captions.map((c) =>
                    c.id === selectedBeat.id
                      ? {
                          ...c,
                          start: absStart,
                          words: rescaleWords(c, absStart, c.end),
                        }
                      : c
                  );
                  onUpdateClip({ captions: updated });
                }}
                className="w-12 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none disabled:opacity-50"
              />
            </label>

            <label className="flex items-center gap-1 rounded-md border border-[#312C56] bg-[#0B0A17] px-2 py-1 text-[11px] text-slate-400">
              <span>Out</span>
              <input
                type="number"
                disabled={locked}
                step={0.1}
                min={Number(Math.max(0.1, selectedBeat.start - clip.startTime + 0.1).toFixed(2))}
                max={Number(clipDur.toFixed(2))}
                value={Number(Math.max(0, selectedBeat.end - clip.startTime).toFixed(2))}
                onChange={(e) => {
                  if (locked) return;
                  const relE = Math.max(
                    selectedBeat.start - clip.startTime + 0.1,
                    Math.min(clipDur, Number(e.target.value) || 0)
                  );
                  const absEnd = Number((clip.startTime + relE).toFixed(2));
                  const updated = clip.captions.map((c) =>
                    c.id === selectedBeat.id
                      ? {
                          ...c,
                          end: absEnd,
                          words: rescaleWords(c, c.start, absEnd),
                        }
                      : c
                  );
                  onUpdateClip({ captions: updated });
                }}
                className="w-12 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none disabled:opacity-50"
              />
            </label>

            <button
              type="button"
              onClick={splitSelectedAtPlayhead}
              disabled={
                locked ||
                currentTime - captionOffset <= selectedBeat.start + 0.15 ||
                currentTime - captionOffset >= selectedBeat.end - 0.15
              }
              title="Split cue at playhead"
              className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer disabled:opacity-40"
            >
              <Scissors className="w-3 h-3" aria-hidden="true" />
              <span>Split</span>
            </button>

            <button
              type="button"
              disabled={locked}
              onClick={() => {
                if (locked) return;
                const next = clip.captions.filter((c) => c.id !== selectedBeat.id);
                onUpdateClip({ captions: next });
                setSelectedId(null);
              }}
              title="Delete selected subtitle cue"
              aria-label="Delete selected subtitle cue"
              className="p-1.5 rounded-md border border-[#312C56] bg-[#141226] hover:bg-red-500/15 hover:border-red-500/40 text-slate-400 hover:text-red-300 cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Subtitle Timeline Footer Controls Bar */}
      <div
        className={
          embedded
            ? 'px-3 py-2 bg-[#141226] flex flex-wrap items-center justify-between gap-2'
            : 'px-3.5 py-2 border-t border-[#262344] flex flex-wrap items-center justify-between gap-2 bg-[#0F0E1E]'
        }
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100 hover:text-white cursor-pointer"
          >
            <AlignLeft className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
            <span>Subtitle Timeline</span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            )}
          </button>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
            {captions.length} cues
          </span>
          {uploadedFileName && (
            <span className="text-[10px] font-mono text-violet-300 border border-[#312C56] bg-[#1B1833] px-1.5 py-0.5 rounded truncate max-w-[140px]">
              {uploadedFileName}
            </span>
          )}
          {captionOffset !== 0 && (
            <span className="text-[10px] font-mono text-slate-200 border border-[#312C56] bg-[#1B1833] px-1.5 py-0.5 rounded tabular-nums">
              {captionOffset > 0 ? '+' : ''}
              {captionOffset.toFixed(2)}s
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {uploadedRawCues && uploadedRawCues.length > 0 && onReapplyUploadedMode && (
            <div className="flex items-center gap-0.5 rounded-md border border-[#312C56] bg-[#1B1833] p-0.5 mr-1">
              {(
                [
                  { id: 'clip', label: 'Start 0s' },
                  { id: 'auto', label: 'Auto' },
                  { id: 'video', label: 'Video' },
                  { id: 'fit', label: 'Fit' },
                ] as Array<{ id: SubtitleUploadTimingMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onReapplyUploadedMode(m.id)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-all ${
                    uploadTimingMode === m.id
                      ? 'bg-violet-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={locked}
            onClick={() => !locked && shiftAllCaptionsBy(-0.25)}
            title="Shift all subtitles 0.25s earlier"
            className="ui-btn-secondary px-2 py-1 rounded-md border text-[11px] font-mono cursor-pointer disabled:opacity-40"
          >
            -0.25s
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => !locked && shiftAllCaptionsBy(0.25)}
            title="Shift all subtitles 0.25s later"
            className="ui-btn-secondary px-2 py-1 rounded-md border text-[11px] font-mono cursor-pointer disabled:opacity-40"
          >
            +0.25s
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => !locked && alignFirstCueTo(clip.startTime)}
            title="Snap first subtitle cue to clip start (0s)"
            className="ui-btn-secondary px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-40"
          >
            Snap 0s
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => !locked && alignFirstCueTo(currentTime)}
            title="Align first subtitle cue to current playhead"
            className="ui-btn-secondary hidden sm:inline-flex px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-40"
          >
            Align @ Playhead
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => !locked && fitAllCaptionsToClip()}
            title="Stretch or compress all cues to fill the clip timeline"
            className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-40"
          >
            <Sparkles className="w-3 h-3 text-violet-400" aria-hidden="true" />
            <span>Fit Clip</span>
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => !locked && addSubtitleAtPlayhead()}
            title="Add a new subtitle cue at playhead"
            className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-40"
          >
            <Plus className="w-3 h-3 text-violet-400" aria-hidden="true" />
            <span>Add Subtitle</span>
          </button>
          {onAutoSync && (
            <button
              type="button"
              disabled={isSyncing}
              onClick={onAutoSync}
              title="Re-sync subtitles with AI"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-violet-500/50 bg-violet-600/18 hover:bg-violet-600/30 text-violet-200 text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <RefreshCw
                className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isSyncing ? 'Syncing...' : 'Auto Sync'}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

