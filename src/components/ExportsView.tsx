import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Search, Sparkles, Trash2, X } from 'lucide-react';
import { AspectRatio, ClipCandidate, ExportQuality, ExportRecord, VideoProject } from '../types';
import { formatBytes, formatDurationLabel } from '../utils/format';
import { mediaUrl } from '../lib/api';
import { downloadExportFile, fetchBinaryInChunks } from '../lib/download';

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
  const [videoFallbackBlobUrlById, setVideoFallbackBlobUrlById] = useState<Record<string, string>>({});
  const fallbackLoadingIdsRef = useRef<Set<string>>(new Set());
  const createdBlobUrlsRef = useRef<string[]>([]);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [aspectFilter, setAspectFilter] = useState<'all' | AspectRatio>('all');

  useEffect(() => {
    return () => {
      for (const u of createdBlobUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      createdBlobUrlsRef.current = [];
    };
  }, []);

  const ensurePreviewFallback = async (exp: ExportRecord) => {
    if (videoFallbackBlobUrlById[exp.id] || fallbackLoadingIdsRef.current.has(exp.id)) return;
    fallbackLoadingIdsRef.current.add(exp.id);
    try {
      const blob = await fetchBinaryInChunks(exp.previewUrl || exp.downloadUrl, 'video/mp4');
      const objUrl = URL.createObjectURL(blob);
      createdBlobUrlsRef.current.push(objUrl);
      setVideoFallbackBlobUrlById((prev) => ({ ...prev, [exp.id]: objUrl }));
    } catch {
      // keep existing error UI untouched for background thumbnail fallback
    } finally {
      fallbackLoadingIdsRef.current.delete(exp.id);
    }
  };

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
      <div className="rounded-xl border border-[#262344] bg-[#141226] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-lg shadow-black/25">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-slate-50">Rendered MP4 Exports</h1>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              · {exportsList.length} {exportsList.length === 1 ? 'render' : 'renders'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Ready-to-upload H.264 MP4 clips with burned-in framing, effects, and kinetic captions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {exportsList.length > 0 && (
            <>
              <div className="relative flex-1 sm:w-52 sm:flex-initial">
                <Search
                  className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter exports..."
                  aria-label="Filter exported videos"
                  className="w-full h-9 rounded-lg border border-[#312C56] bg-[#1B1833] pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 focus:bg-[#141226] transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    title="Clear export filter"
                    aria-label="Clear export filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="inline-flex rounded-lg border border-[#312C56] bg-[#1B1833] p-0.5">
                {(['all', '9:16', '1:1', '16:9'] as const).map((ratio) => {
                  const active = aspectFilter === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectFilter(ratio)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-violet-600 text-white shadow-sm shadow-violet-950/60'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-[#252145]/70'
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
              className="ui-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[38px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 w-full sm:w-auto"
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
          className="rounded-xl border border-red-500/35 bg-red-500/15 px-4 py-2.5 text-xs text-red-200 flex items-center justify-between animate-ui-list"
        >
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            className="font-semibold underline text-red-100 hover:text-white cursor-pointer ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {exportsList.length === 0 ? (
        <div className="rounded-xl border border-[#262344] bg-[#141226] p-8 sm:p-12 text-center space-y-2 animate-ui-list">
          <Film className="w-8 h-8 text-violet-400/70 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-100">No clips exported yet</p>
          <p className="text-xs text-slate-400">
            Open a clip in Studio or Podcast Studio and click Export MP4 to render a downloadable video.
          </p>
        </div>
      ) : filteredExports.length === 0 ? (
        <div className="rounded-xl border border-[#262344] bg-[#141226] p-8 text-center space-y-2 animate-ui-list">
          <p className="text-sm font-medium text-slate-100">No matching exports</p>
          <p className="text-xs text-slate-400">
            Clear your search or aspect ratio filter to view all {exportsList.length} rendered clips.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredExports.map((exp, idx) => {
            const directHref = readyBlobUrlById[exp.id] || null;
            const videoSrc = videoFallbackBlobUrlById[exp.id] || mediaUrl(exp.previewUrl);

            return (
              <div
                key={exp.id}
                style={{ animationDelay: `${Math.min(idx * 35, 240)}ms` }}
                className="rounded-xl border border-[#262344] bg-[#141226] overflow-hidden flex flex-col justify-between ui-card-hover animate-ui-list"
              >
                <div className="aspect-video bg-[#090812] border-b border-[#262344]">
                  <video
                    src={videoSrc}
                    controls
                    playsInline
                    preload="metadata"
                    onError={() => {
                      void ensurePreviewFallback(exp);
                    }}
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="p-4 space-y-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-100 truncate" title={exp.clipTitle}>
                      {exp.clipTitle}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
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
                        className="ui-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download MP4</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={downloadingId === exp.id}
                        onClick={() => handleDownload(exp)}
                        className="ui-btn-primary flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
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
                      className="min-h-[42px] min-w-[42px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg border border-[#312C56] bg-[#1B1833] hover:bg-red-500/15 hover:border-red-500/40 text-slate-400 hover:text-red-300 transition-colors cursor-pointer flex items-center justify-center"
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
