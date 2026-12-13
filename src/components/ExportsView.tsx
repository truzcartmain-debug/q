import React, { useMemo, useState } from 'react';
import { Download, Film, Search, Sparkles, Trash2, X } from 'lucide-react';
import { AspectRatio, ClipCandidate, ExportQuality, ExportRecord, VideoProject } from '../types';
import { formatBytes, formatDurationLabel } from '../utils/format';
import { mediaUrl } from '../lib/api';
import { DIRECT_DOWNLOAD_MAX_BYTES, downloadExportFile } from '../lib/download';

interface ExportsViewProps {
  exportsList: ExportRecord[];
  activeProject: VideoProject | null;
  onBatchExportTop: (clips: ClipCandidate[], quality: ExportQuality) => Promise<void>;
  onDeleteExport: (exportId: string) => void;
}

export function ExportsView({
  exportsList,
  activeProject,
  onBatchExportTop,
  onDeleteExport,
}: ExportsViewProps) {
  const [batching, setBatching] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgressPct, setDownloadProgressPct] = useState<number | null>(null);
  const [readyBlobUrlById, setReadyBlobUrlById] = useState<Record<string, string>>({});
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [aspectFilter, setAspectFilter] = useState<'all' | AspectRatio>('all');

  const unexportedTop = activeProject
    ? activeProject.clips
        .filter(
          (c) =>
            !exportsList.some(
              (e) => e.clipId === c.id && (!e.projectId || e.projectId === activeProject.id)
            )
        )
        .slice(0, 3)
    : [];

  const filteredExports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return exportsList.filter((exp) => {
      if (aspectFilter !== 'all' && exp.aspectRatio !== aspectFilter) return false;
      if (!q) return true;
      return (
        exp.clipTitle.toLowerCase().includes(q) ||
        exp.filename.toLowerCase().includes(q) ||
        exp.quality.toLowerCase().includes(q)
      );
    });
  }, [exportsList, searchQuery, aspectFilter]);

  const handleBatch = async () => {
    if (unexportedTop.length === 0 || batching) return;
    setBatching(true);
    setDownloadError(null);
    try {
      await onBatchExportTop(unexportedTop, '720p');
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'One or more clips failed to export.');
    } finally {
      setBatching(false);
    }
  };

  const handleDownload = async (exp: ExportRecord) => {
    if (downloadingId) return;
    setDownloadingId(exp.id);
    setDownloadProgressPct(0);
    setDownloadError(null);
    try {
      const blobUrl = await downloadExportFile(
        exp.previewUrl || exp.downloadUrl,
        exp.filename,
        (pct) => setDownloadProgressPct(pct)
      );
      setReadyBlobUrlById((prev) => ({ ...prev, [exp.id]: blobUrl }));
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Failed to download MP4 file.');
    } finally {
      setDownloadingId(null);
      setDownloadProgressPct(null);
    }
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5 sm:space-y-6">
      <div className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-zinc-950">Rendered MP4 Exports</h1>
            <span className="text-xs font-mono text-zinc-500 tabular-nums">
              · {exportsList.length} {exportsList.length === 1 ? 'render' : 'renders'}
            </span>
          </div>
          <p className="text-xs text-zinc-500">
            Ready-to-upload H.264 MP4 clips with burned-in framing, effects, and kinetic captions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {exportsList.length > 0 && (
            <>
              <div className="relative flex-1 sm:w-52 sm:flex-initial">
                <Search
                  className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter exports..."
                  aria-label="Filter exported videos"
                  className="w-full h-9 rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-7 text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:bg-white transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear export filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5">
                {(['all', '9:16', '1:1', '16:9'] as const).map((ratio) => {
                  const active = aspectFilter === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectFilter(ratio)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-zinc-950 text-white'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      {ratio === 'all' ? 'All' : ratio}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {unexportedTop.length > 0 && (
            <button
              type="button"
              disabled={batching}
              onClick={handleBatch}
              title="Render the top unexported clips from your active project in 720p"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[38px] rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 w-full sm:w-auto"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {batching
                  ? `Rendering ${unexportedTop.length} Clips...`
                  : `Batch Export Top ${unexportedTop.length} Clips`}
              </span>
            </button>
          )}
        </div>
      </div>

      {downloadError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 flex items-center justify-between"
        >
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            className="font-semibold underline cursor-pointer ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {exportsList.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-8 sm:p-12 text-center space-y-2">
          <Film className="w-8 h-8 text-zinc-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-zinc-950">No clips exported yet</p>
          <p className="text-xs text-zinc-500">
            Open a clip in Studio or Podcast Studio and click Export MP4 to render a downloadable video.
          </p>
        </div>
      ) : filteredExports.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-950">No matching exports</p>
          <p className="text-xs text-zinc-500">
            Clear your search or aspect ratio filter to view all {exportsList.length} rendered clips.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredExports.map((exp) => {
            const directHref =
              readyBlobUrlById[exp.id] ||
              (exp.sizeBytes > 0 && exp.sizeBytes <= DIRECT_DOWNLOAD_MAX_BYTES
                ? mediaUrl(exp.downloadUrl)
                : null);

            return (
              <div
                key={exp.id}
                className="rounded-xl border border-zinc-200 bg-white overflow-hidden flex flex-col justify-between"
              >
                <div className="aspect-video bg-zinc-950 border-b border-zinc-200">
                  <video
                    src={mediaUrl(exp.previewUrl)}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="p-4 space-y-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-zinc-950 truncate" title={exp.clipTitle}>
                      {exp.clipTitle}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 font-mono tabular-nums">
                      <span>{exp.aspectRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span>{exp.quality}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDurationLabel(exp.duration)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(exp.sizeBytes)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {directHref ? (
                      <a
                        href={directHref}
                        download={exp.filename}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download MP4</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={downloadingId === exp.id}
                        onClick={() => handleDownload(exp)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {downloadingId === exp.id
                            ? `Downloading${downloadProgressPct !== null ? ` (${downloadProgressPct}%)` : ''}...`
                            : 'Download MP4'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      title={`Delete ${exp.clipTitle}`}
                      aria-label={`Delete ${exp.clipTitle}`}
                      onClick={() => onDeleteExport(exp.id)}
                      className="min-h-[42px] min-w-[42px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg border border-zinc-200 bg-white hover:bg-red-50 text-zinc-400 hover:text-red-600 transition-colors cursor-pointer flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
