import React, { useMemo, useState } from 'react';
import { Clock, Scissors, Search, X } from 'lucide-react';
import { VideoProject } from '../types';
import { formatDurationLabel, formatTimecode } from '../utils/format';

interface TranscriptViewProps {
  project: VideoProject;
  onJumpToTimestamp: (time: number) => void;
  onCreateClipFromMoment: (startTime: number, endTime: number, titleHint: string) => void;
}

export function TranscriptView({
  project,
  onJumpToTimestamp,
  onCreateClipFromMoment,
}: TranscriptViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return project.transcript;
    return project.transcript.filter((line) => line.text.toLowerCase().includes(q));
  }, [project.transcript, query]);

  return (
    <div className="max-w-[980px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5 sm:space-y-6">
      <div className="rounded-xl border border-[#262344] bg-[#141226] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-black/20">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-slate-50">Transcript Explorer</h1>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              · {project.transcript.length} {project.transcript.length === 1 ? 'line' : 'lines'}
              {project.duration > 0 ? ` · ${formatDurationLabel(project.duration)}` : ''}
            </span>
          </div>
          <p className="text-xs text-slate-400 truncate">
            {project.originalName}
            {project.summary ? ` · ${project.summary}` : ''}
          </p>
        </div>

        <div className="relative w-full sm:w-72 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search spoken words..."
            aria-label="Search transcript spoken words"
            className="w-full min-h-[40px] sm:min-h-0 rounded-lg border border-[#312C56] bg-[#1B1833] pl-9 pr-8 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 focus:bg-[#141226] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              title="Clear transcript search"
              aria-label="Clear transcript search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#262344] bg-[#141226] p-8 sm:p-10 text-center space-y-1.5 animate-ui-list">
          <p className="text-sm font-medium text-slate-100">
            {project.transcript.length === 0
              ? 'No transcript available yet'
              : 'No matching transcript lines'}
          </p>
          <p className="text-xs text-slate-400">
            {project.transcript.length === 0
              ? 'Run AI clip detection to transcribe this video.'
              : 'Try a different keyword or clear the search filter.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#262344] rounded-xl border border-[#262344] bg-[#141226] overflow-hidden animate-ui-list">
          {filtered.map((line) => {
            const clipStart = Math.max(0, Number((line.start - 2).toFixed(2)));
            const clipEnd = Math.min(project.duration, Number((clipStart + 28).toFixed(2)));
            const titleHint = line.text.split(/\s+/).slice(0, 6).join(' ');

            return (
              <div
                key={line.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 hover:bg-[#1B1833]/75 transition-colors"
              >
                <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                  <button
                    type="button"
                    title="Jump to this timestamp in Studio"
                    onClick={() => onJumpToTimestamp(line.start)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#312C56] bg-[#1B1833] hover:border-violet-500 hover:bg-violet-600 hover:text-white font-mono text-[11px] text-violet-300 font-semibold tabular-nums shrink-0 transition-all cursor-pointer"
                  >
                    <Clock className="w-3 h-3 opacity-80" aria-hidden="true" />
                    <span>{formatTimecode(line.start)}</span>
                  </button>
                  <p className="text-sm text-slate-200 leading-relaxed pt-0.5">{line.text}</p>
                </div>

                <button
                  type="button"
                  title="Create a new 28s clip centered around this line"
                  onClick={() => onCreateClipFromMoment(clipStart, clipEnd, titleHint)}
                  className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto hover:!bg-violet-600 hover:!border-violet-500 hover:!text-white"
                >
                  <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clip Moment</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
