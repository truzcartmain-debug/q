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
      <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-zinc-950">Transcript Explorer</h1>
            <span className="text-xs font-mono text-zinc-500 tabular-nums">
              · {project.transcript.length} {project.transcript.length === 1 ? 'line' : 'lines'}
              {project.duration > 0 ? ` · ${formatDurationLabel(project.duration)}` : ''}
            </span>
          </div>
          <p className="text-xs text-zinc-500 truncate">
            {project.originalName}
            {project.summary ? ` · ${project.summary}` : ''}
          </p>
        </div>

        <div className="relative w-full sm:w-72 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search spoken words..."
            aria-label="Search transcript spoken words"
            className="w-full min-h-[40px] sm:min-h-0 rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-8 py-2 text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:bg-white transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear transcript search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-8 sm:p-10 text-center space-y-1.5">
          <p className="text-sm font-medium text-zinc-950">
            {project.transcript.length === 0
              ? 'No transcript available yet'
              : 'No matching transcript lines'}
          </p>
          <p className="text-xs text-zinc-500">
            {project.transcript.length === 0
              ? 'Run AI clip detection to transcribe this video.'
              : 'Try a different keyword or clear the search filter.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white overflow-hidden">
          {filtered.map((line) => {
            const clipStart = Math.max(0, Number((line.start - 2).toFixed(2)));
            const clipEnd = Math.min(project.duration, Number((clipStart + 28).toFixed(2)));
            const titleHint = line.text.split(/\s+/).slice(0, 6).join(' ');

            return (
              <div
                key={line.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 hover:bg-zinc-50/90 transition-colors"
              >
                <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                  <button
                    type="button"
                    title="Jump to this timestamp in Studio"
                    onClick={() => onJumpToTimestamp(line.start)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 bg-zinc-50 hover:border-zinc-950 hover:bg-zinc-950 hover:text-white font-mono text-[11px] text-zinc-900 font-semibold tabular-nums shrink-0 transition-colors cursor-pointer"
                  >
                    <Clock className="w-3 h-3 opacity-70" aria-hidden="true" />
                    <span>{formatTimecode(line.start)}</span>
                  </button>
                  <p className="text-sm text-zinc-800 leading-relaxed pt-0.5">{line.text}</p>
                </div>

                <button
                  type="button"
                  title="Create a new 28s clip centered around this line"
                  onClick={() => onCreateClipFromMoment(clipStart, clipEnd, titleHint)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-950 hover:text-white hover:border-zinc-950 text-zinc-900 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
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
