import React, { useMemo, useRef } from 'react';
import {
  Camera,
  Captions,
  Film,
  Music,
  Plus,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  PodcastBrollItem,
  PodcastDialogueTurn,
  PodcastFxTrackConfig,
  PodcastShortProject,
  PodcastShotSegment,
  PodcastSpeaker,
} from '../types';
import { formatTimecode } from '../utils/format';

interface PodcastTimelineProps {
  duration: number;
  short: PodcastShortProject;
  speakers: PodcastSpeaker[];
  waveformPeaks: number[];
  currentTime: number;
  selectedShotId: string | null;
  selectedBrollId: string | null;
  selectedTurnId: string | null;
  onSeek: (t: number) => void;
  onSelectShot: (id: string) => void;
  onSelectBroll: (id: string) => void;
  onSelectTurn: (id: string) => void;
  onUpdateShots: (shots: PodcastShotSegment[]) => void;
  onUpdateBroll: (broll: PodcastBrollItem[]) => void;
  onUpdateDialogue: (dialogue: PodcastDialogueTurn[]) => void;
  onUpdateFx: (fxPatch: Partial<PodcastFxTrackConfig>) => void;
}

export const PodcastTimeline: React.FC<PodcastTimelineProps> = ({
  duration,
  short,
  speakers,
  waveformPeaks,
  currentTime,
  selectedShotId,
  selectedBrollId,
  selectedTurnId,
  onSeek,
  onSelectShot,
  onSelectBroll,
  onSelectTurn,
  onUpdateShots,
  onUpdateBroll,
  onUpdateDialogue,
  onUpdateFx,
}) => {
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const clipStart = short.startTime;
  const clipEnd = Math.max(clipStart + 0.5, short.endTime || duration || clipStart + 30);
  const clipSpan = Math.max(0.5, clipEnd - clipStart);

  const playheadPct = Math.max(
    0,
    Math.min(100, ((currentTime - clipStart) / clipSpan) * 100)
  );

  const speakerMap = useMemo(() => {
    const map = new Map<string, PodcastSpeaker>();
    for (const s of speakers) map.set(s.id, s);
    return map;
  }, [speakers]);

  const sampledPeaks = useMemo(() => {
    if (!waveformPeaks || waveformPeaks.length === 0) {
      return Array.from({ length: 64 }, (_, i) => 0.22 + ((i * 37) % 55) / 100);
    }
    const safeDur = Math.max(clipEnd, duration || clipEnd);
    const startIdx = Math.max(
      0,
      Math.floor((clipStart / safeDur) * (waveformPeaks.length - 1))
    );
    const endIdx = Math.max(
      startIdx + 1,
      Math.ceil((clipEnd / safeDur) * waveformPeaks.length)
    );
    const slice = waveformPeaks.slice(startIdx, endIdx);
    if (slice.length === 0) return [0.3, 0.5, 0.4];
    const targetBars = 72;
    const step = Math.max(1, slice.length / targetBars);
    const bars: number[] = [];
    for (let i = 0; i < targetBars; i++) {
      const idx = Math.min(slice.length - 1, Math.floor(i * step));
      bars.push(Math.max(0.1, Math.min(1, slice[idx] || 0.2)));
    }
    return bars;
  }, [waveformPeaks, clipStart, clipEnd, duration]);

  const handleRulerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = trackAreaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(Number((clipStart + pct * clipSpan).toFixed(2)));
  };

  const handleSplitShotAtPlayhead = () => {
    const t = Math.max(clipStart + 0.3, Math.min(clipEnd - 0.3, currentTime));
    const idx = short.shots.findIndex((s) => t > s.start + 0.2 && t < s.end - 0.2);
    if (idx === -1) return;
    const target = short.shots[idx];
    const altSpeaker =
      speakers.find((sp) => sp.id !== target.primarySpeakerId)?.id || target.primarySpeakerId;
    const first: PodcastShotSegment = { ...target, end: Number(t.toFixed(2)) };
    const second: PodcastShotSegment = {
      ...target,
      id: `shot_${Date.now()}`,
      start: Number(t.toFixed(2)),
      primarySpeakerId: altSpeaker,
    };
    const nextShots = [...short.shots];
    nextShots.splice(idx, 1, first, second);
    onUpdateShots(nextShots);
    onSelectShot(second.id);
  };

  const handleDeleteSelectedBroll = () => {
    if (!selectedBrollId) return;
    onUpdateBroll(short.broll.filter((b) => b.id !== selectedBrollId));
  };

  const handleTrimSilenceTurn = () => {
    if (!selectedTurnId || short.dialogue.length <= 1) return;
    onUpdateDialogue(short.dialogue.filter((d) => d.id !== selectedTurnId));
  };

  return (
    <section className="rounded-2xl border border-[#252142] bg-[#0F0D1E] p-3.5 space-y-2.5">
      {/* Timeline Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1E1A36]">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-white">Podcast Multitrack Timeline</span>
          <span className="font-mono text-[11px] text-violet-300 bg-violet-600/15 border border-violet-500/25 px-2 py-0.5 rounded">
            {formatTimecode(currentTime)} / {formatTimecode(clipEnd)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSplitShotAtPlayhead}
            title="Split camera shot at playhead"
            className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
          >
            <Scissors className="w-3 h-3 text-violet-300" aria-hidden="true" />
            Split Camera Shot
          </button>

          {selectedBrollId && (
            <button
              type="button"
              onClick={handleDeleteSelectedBroll}
              className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium text-red-300 hover:border-red-500/45 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" aria-hidden="true" />
              Remove B-Roll
            </button>
          )}

          {selectedTurnId && short.dialogue.length > 1 && (
            <button
              type="button"
              onClick={handleTrimSilenceTurn}
              className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
            >
              <Trash2 className="w-3 h-3 text-amber-300" aria-hidden="true" />
              Remove Subtitle Turn
            </button>
          )}

          <button
            type="button"
            onClick={() => onUpdateFx({ audioMuted: !short.fx.audioMuted })}
            title={short.fx.audioMuted ? 'Unmute podcast audio' : 'Mute podcast audio'}
            className="ui-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
          >
            {short.fx.audioMuted ? (
              <VolumeX className="w-3 h-3 text-red-400" aria-hidden="true" />
            ) : (
              <Volume2 className="w-3 h-3 text-emerald-400" aria-hidden="true" />
            )}
            {short.fx.audioMuted ? 'Muted' : `${Math.round((short.fx.audioGain ?? 1) * 100)}%`}
          </button>
        </div>
      </div>

      {/* Scrubbable Track Container */}
      <div className="grid grid-cols-[110px_1fr] gap-2 text-[11px]">
        {/* Left Labels */}
        <div className="space-y-1.5 pt-6">
          <div className="h-8 flex items-center gap-1.5 px-2 rounded-lg bg-[#16132B] text-slate-300 font-medium">
            <Camera className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Camera Cuts</span>
          </div>
          <div className="h-8 flex items-center gap-1.5 px-2 rounded-lg bg-[#16132B] text-slate-300 font-medium">
            <Film className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            <span className="truncate">B-Roll</span>
          </div>
          <div className="h-8 flex items-center gap-1.5 px-2 rounded-lg bg-[#16132B] text-slate-300 font-medium">
            <Captions className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Dialogue</span>
          </div>
          <div className="h-10 flex items-center gap-1.5 px-2 rounded-lg bg-[#16132B] text-slate-300 font-medium">
            <Music className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Audio Wave</span>
          </div>
        </div>

        {/* Right Timeline Lanes */}
        <div ref={trackAreaRef} className="relative space-y-1.5 overflow-hidden">
          {/* Time Ruler */}
          <div
            onClick={handleRulerClick}
            className="h-5 rounded bg-[#151228] border border-[#242042] flex items-center justify-between px-2 font-mono text-[10px] text-slate-400 cursor-pointer select-none"
          >
            <span>{formatTimecode(clipStart)}</span>
            <span>{formatTimecode(clipStart + clipSpan * 0.25)}</span>
            <span>{formatTimecode(clipStart + clipSpan * 0.5)}</span>
            <span>{formatTimecode(clipStart + clipSpan * 0.75)}</span>
            <span>{formatTimecode(clipEnd)}</span>
          </div>

          {/* Track 1: Camera Shots */}
          <div className="relative h-8 rounded-lg bg-[#141126] border border-[#211D3C] overflow-hidden">
            {short.shots.map((shot) => {
              const left = Math.max(0, ((shot.start - clipStart) / clipSpan) * 100);
              const width = Math.max(3, ((shot.end - shot.start) / clipSpan) * 100);
              const spk = speakerMap.get(shot.primarySpeakerId);
              const active = selectedShotId === shot.id;
              return (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => {
                    onSelectShot(shot.id);
                    onSeek(shot.start);
                  }}
                  style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
                  className={`absolute top-0.5 bottom-0.5 rounded px-1.5 text-[10px] font-medium truncate text-left cursor-pointer border transition-colors ${
                    active
                      ? 'bg-violet-600/80 border-violet-300 text-white z-10'
                      : 'bg-violet-600/25 border-violet-500/40 text-violet-100 hover:bg-violet-600/45'
                  }`}
                >
                  {spk?.label || shot.primarySpeakerId} · {shot.shotType}
                </button>
              );
            })}
          </div>

          {/* Track 2: B-Roll Items */}
          <div className="relative h-8 rounded-lg bg-[#141126] border border-[#211D3C] overflow-hidden">
            {short.broll.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[10px] text-slate-500">
                No B-roll cutaways placed in this short
              </div>
            ) : (
              short.broll.map((item) => {
                const left = Math.max(0, ((item.start - clipStart) / clipSpan) * 100);
                const width = Math.max(3, ((item.end - item.start) / clipSpan) * 100);
                const active = selectedBrollId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectBroll(item.id);
                      onSeek(item.start);
                    }}
                    style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
                    className={`absolute top-0.5 bottom-0.5 rounded px-1.5 text-[10px] font-medium truncate text-left cursor-pointer border ${
                      active
                        ? 'bg-sky-500/75 border-sky-200 text-white z-10'
                        : item.enabled
                        ? 'bg-sky-500/25 border-sky-400/45 text-sky-100 hover:bg-sky-500/45'
                        : 'bg-slate-700/30 border-slate-600/40 text-slate-400'
                    }`}
                  >
                    {item.topic || item.query}
                  </button>
                );
              })
            )}
          </div>

          {/* Track 3: Dialogue Turns */}
          <div className="relative h-8 rounded-lg bg-[#141126] border border-[#211D3C] overflow-hidden">
            {short.dialogue.map((turn) => {
              const left = Math.max(0, ((turn.start - clipStart) / clipSpan) * 100);
              const width = Math.max(2.5, ((turn.end - turn.start) / clipSpan) * 100);
              const active = selectedTurnId === turn.id;
              return (
                <button
                  key={turn.id}
                  type="button"
                  onClick={() => {
                    onSelectTurn(turn.id);
                    onSeek(turn.start);
                  }}
                  style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
                  className={`absolute top-0.5 bottom-0.5 rounded px-1.5 text-[10px] truncate text-left cursor-pointer border ${
                    active
                      ? 'bg-amber-500/75 border-amber-200 text-slate-950 font-semibold z-10'
                      : 'bg-amber-500/20 border-amber-400/40 text-amber-100 hover:bg-amber-500/35'
                  }`}
                >
                  {turn.text}
                </button>
              );
            })}
          </div>

          {/* Track 4: Audio Waveform */}
          <div
            onClick={handleRulerClick}
            className="relative h-10 rounded-lg bg-[#141126] border border-[#211D3C] px-1 flex items-end gap-[2px] cursor-pointer overflow-hidden"
          >
            {sampledPeaks.map((amp, i) => (
              <div
                key={i}
                style={{ height: `${Math.round(amp * 88)}%` }}
                className={`flex-1 rounded-t-sm ${
                  short.fx.audioMuted ? 'bg-slate-600/40' : 'bg-violet-500/65'
                }`}
              />
            ))}
          </div>

          {/* Vertical Playhead */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.9)] z-20"
          >
            <div className="w-2.5 h-2.5 -ml-[4px] rounded-full bg-violet-300 border border-white" />
          </div>
        </div>
      </div>

      {/* Quick Shot / B-Roll Status Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1">
        <span>
          {short.shots.length} camera shots · {short.broll.filter((b) => b.enabled).length} active B-roll ·{' '}
          {short.dialogue.length} dialogue turns
        </span>
        <button
          type="button"
          onClick={() => {
            const firstSpeaker = speakers[0]?.id || 'spk_1';
            const segEnd = Math.min(clipEnd, currentTime + 3);
            const newShot: PodcastShotSegment = {
              id: `shot_${Date.now()}`,
              start: Number(Math.max(clipStart, currentTime).toFixed(2)),
              end: Number(Math.max(clipStart + 0.5, segEnd).toFixed(2)),
              shotType: 'single-closeup',
              primarySpeakerId: firstSpeaker,
              transition: 'cut',
              transitionDuration: 0,
            };
            onUpdateShots([...short.shots, newShot].sort((a, b) => a.start - b.start));
            onSelectShot(newShot.id);
          }}
          className="inline-flex items-center gap-1 text-violet-300 hover:text-white font-medium cursor-pointer"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          Add Shot at Playhead
        </button>
      </div>
    </section>
  );
};
