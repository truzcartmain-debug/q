import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  ChevronDown,
  ChevronUp,
  Scissors,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CaptionBeat, ClipCandidate } from '../types';
import { formatTimecode, RawSubtitleCue, SubtitleUploadTimingMode } from '../utils/format';

interface SubtitleTimelineProps {
  clip: ClipCandidate;
  currentTime: number;
  onSeekTo: (time: number) => void;
  onUpdateClip: (patch: Partial<ClipCandidate>) => void;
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
    if (!dragState) return;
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
  }, [dragState, clip.captions, clip.startTime, clip.endTime, clipDur, onUpdateClip]);

  if (captions.length === 0) return null;

  // Bake existing captionOffset + an additional delta directly into cue timestamps and clamp neatly inside [clip.startTime, clip.endTime]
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
    <section className="rounded-xl border border-zinc-200 bg-white overflow-hidden shrink-0">
      <div className="px-3.5 py-2 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70">
        <div className="flex items-center gap-2 min-w-0">
          <AlignLeft className="w-3.5 h-3.5 text-zinc-900 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-zinc-950 truncate">
            Subtitle Timeline
          </span>
          <span className="text-[11px] font-mono text-zinc-500 tabular-nums whitespace-nowrap">
            {captions.length} cues
          </span>
          {uploadedFileName && (
            <span className="text-[10px] font-mono text-zinc-600 border border-zinc-200 bg-white px-1.5 py-0.5 rounded truncate max-w-[140px]">
              {uploadedFileName}
            </span>
          )}
          {captionOffset !== 0 && (
            <span className="text-[10px] font-mono text-zinc-700 border border-zinc-200 bg-white px-1.5 py-0.5 rounded tabular-nums">
              {captionOffset > 0 ? '+' : ''}
              {captionOffset.toFixed(2)}s
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {uploadedRawCues && uploadedRawCues.length > 0 && onReapplyUploadedMode && (
            <div className="flex items-center gap-0.5 rounded border border-zinc-200 bg-white p-0.5 mr-1">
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
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                    uploadTimingMode === m.id
                      ? 'bg-zinc-950 text-white font-semibold'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => shiftAllCaptionsBy(-0.25)}
            title="Shift all subtitles 0.25s earlier"
            className="px-1.5 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-[10px] font-mono text-zinc-700 cursor-pointer"
          >
            -0.25s
          </button>
          <button
            type="button"
            onClick={() => shiftAllCaptionsBy(0.25)}
            title="Shift all subtitles 0.25s later"
            className="px-1.5 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-[10px] font-mono text-zinc-700 cursor-pointer"
          >
            +0.25s
          </button>
          <button
            type="button"
            onClick={() => alignFirstCueTo(clip.startTime)}
            title="Snap first subtitle cue to clip start (0s)"
            className="px-2 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-[10px] font-medium text-zinc-800 cursor-pointer whitespace-nowrap"
          >
            Snap 0s
          </button>
          <button
            type="button"
            onClick={() => alignFirstCueTo(currentTime)}
            title="Align first subtitle cue to current playhead"
            className="px-2 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-[10px] font-medium text-zinc-800 cursor-pointer whitespace-nowrap"
          >
            Align @ Playhead
          </button>
          <button
            type="button"
            onClick={fitAllCaptionsToClip}
            title="Stretch or compress all cues to fill the clip timeline"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-[10px] font-medium text-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
            <span>Fit Clip</span>
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand subtitle timeline' : 'Collapse subtitle timeline'}
            className="p-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 cursor-pointer"
          >
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 space-y-2">
          {/* Interactive Drag/Resize Subtitle Track */}
          <div
            ref={trackRef}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              onSeekTo(Number((clip.startTime + ratio * clipDur).toFixed(2)));
            }}
            className="relative h-12 rounded-lg border border-zinc-200 bg-zinc-50 overflow-hidden cursor-pointer select-none touch-none"
          >
            {captions.map((beat, idx) => {
              const effStart = beat.start + captionOffset;
              const effEnd = beat.end + captionOffset;
              const rawLeftPct = ((effStart - clip.startTime) / clipDur) * 100;
              const rawRightPct = ((effEnd - clip.startTime) / clipDur) * 100;
              if (rawRightPct <= 0 || rawLeftPct >= 100) return null;
              const leftPct = Math.max(0, rawLeftPct);
              const rightPct = Math.min(100, rawRightPct);
              const widthPct = Math.max(1.8, rightPct - leftPct);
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
                    onSeekTo(Math.max(clip.startTime, Math.min(clip.endTime, effStart)));
                    setDragState({
                      beatId: beat.id,
                      mode: 'move',
                      startClientX: e.clientX,
                      origStart: beat.start,
                      origEnd: beat.end,
                    });
                  }}
                  className={`absolute ${rowClass} h-4.5 rounded border px-1.5 flex items-center text-[9px] font-medium truncate cursor-grab active:cursor-grabbing transition-colors ${
                    isPlayingHere
                      ? 'bg-zinc-950 text-white border-zinc-950 z-10'
                      : isSelected
                      ? 'bg-sky-100 text-sky-950 border-sky-500 ring-1 ring-sky-500 z-10'
                      : 'bg-white text-zinc-800 border-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  {/* Left resize handle */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(beat.id);
                      setDragState({
                        beatId: beat.id,
                        mode: 'start',
                        startClientX: e.clientX,
                        origStart: beat.start,
                        origEnd: beat.end,
                      });
                    }}
                    className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-sky-500/40 rounded-l"
                  />
                  <span className="truncate pointer-events-none">{beat.text}</span>
                  {/* Right resize handle */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(beat.id);
                      setDragState({
                        beatId: beat.id,
                        mode: 'end',
                        startClientX: e.clientX,
                        origStart: beat.start,
                        origEnd: beat.end,
                      });
                    }}
                    className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-sky-500/40 rounded-r"
                  />
                </div>
              );
            })}

            {/* Playhead Needle */}
            <div
              style={{ left: `${playheadPct}%` }}
              className="absolute inset-y-0 w-0.5 bg-zinc-950 z-20 pointer-events-none"
            />
          </div>

          {/* Selected Subtitle Cue Quick Editor */}
          {selectedBeat && (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={selectedBeat.text}
                  aria-label="Selected subtitle cue text"
                  onChange={(e) => {
                    const updated = clip.captions.map((c) =>
                      c.id === selectedBeat.id ? updateBeatTokensForText(c, e.target.value) : c
                    );
                    onUpdateClip({ captions: updated });
                  }}
                  className="flex-1 min-w-[160px] rounded border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-950 focus:outline-none focus:border-zinc-950"
                />

                <label className="flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600">
                  <span>In</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={Math.max(0, Number((selectedBeat.end - clip.startTime - 0.1).toFixed(2)))}
                    value={Number(Math.max(0, selectedBeat.start - clip.startTime).toFixed(2))}
                    onChange={(e) => {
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
                    className="w-12 bg-transparent text-right font-mono text-zinc-950 tabular-nums focus:outline-none"
                  />
                </label>

                <label className="flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600">
                  <span>Out</span>
                  <input
                    type="number"
                    step={0.1}
                    min={Number(Math.max(0.1, selectedBeat.start - clip.startTime + 0.1).toFixed(2))}
                    max={Number(clipDur.toFixed(2))}
                    value={Number(Math.max(0, selectedBeat.end - clip.startTime).toFixed(2))}
                    onChange={(e) => {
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
                    className="w-12 bg-transparent text-right font-mono text-zinc-950 tabular-nums focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={splitSelectedAtPlayhead}
                  disabled={
                    currentTime - captionOffset <= selectedBeat.start + 0.15 ||
                    currentTime - captionOffset >= selectedBeat.end - 0.15
                  }
                  title="Split cue at playhead"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-100 text-[11px] font-medium text-zinc-800 cursor-pointer disabled:opacity-40"
                >
                  <Scissors className="w-3 h-3" aria-hidden="true" />
                  <span>Split</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = clip.captions.filter((c) => c.id !== selectedBeat.id);
                    onUpdateClip({ captions: next });
                    setSelectedId(null);
                  }}
                  aria-label="Delete selected subtitle cue"
                  className="p-1.5 rounded border border-zinc-200 bg-white hover:bg-red-50 hover:border-red-200 text-zinc-500 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
