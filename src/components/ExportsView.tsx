import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  FileText,
  Film,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Subtitles,
  Trash2,
  Video,
} from 'lucide-react';
import type { ClipCandidate, ExportQuality, ExportRecord, VideoProject } from '../types';
import { downloadExportFile, downloadExportPackZip, downloadTextFile } from '../lib/download';
import { mediaUrl } from '../lib/api';
import { formatTimecode } from '../utils/format';
import {
  DEFAULT_EXPORT_PACK_OPTIONS,
  buildClipSubtitleCues,
  buildExportPackItemPayload,
  buildPackZipFilename,
  findClipSourceForExport,
  formatClipboardPostCopy,
  formatSrt,
  formatVtt,
  sanitizeArchiveSlug,
  type ExportPackOptions,
} from '../lib/exportPack';

interface ExportsViewProps {
  exportsList: ExportRecord[];
  activeProject: VideoProject | null;
  projects: VideoProject[];
  onBatchExportTop: (clips: ClipCandidate[], quality: ExportQuality) => Promise<void>;
  onDeleteExport: (exportId: string) => Promise<void>;
}

type QualityFilter = 'all' | '1080p' | '720p';
type AspectFilter = 'all' | '9:16' | '16:9' | '1:1';
type SortOption = 'newest' | 'largest' | 'longest';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export const ExportsView: React.FC<ExportsViewProps> = ({
  exportsList,
  activeProject,
  projects,
  onBatchExportTop,
  onDeleteExport,
}) => {
  const [batchQuality, setBatchQuality] = useState<ExportQuality>('1080p');
  const [batchRunning, setBatchRunning] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewRecord, setPreviewRecord] = useState<ExportRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Search, filter & sort
  const [searchQuery, setSearchQuery] = useState('');
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('all');
  const [aspectFilter, setAspectFilter] = useState<AspectFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Batch export pack builder
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [packOptions, setPackOptions] = useState<ExportPackOptions>(DEFAULT_EXPORT_PACK_OPTIONS);
  const [packBuilding, setPackBuilding] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Keep selections valid when exports are deleted or reloaded.
  useEffect(() => {
    const validIds = new Set(exportsList.map((e) => e.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [exportsList]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  useEffect(() => {
    if (!noticeMsg) return;
    const timer = window.setTimeout(() => setNoticeMsg(null), 3500);
    return () => window.clearTimeout(timer);
  }, [noticeMsg]);

  const topProjectClips = useMemo(() => {
    if (!activeProject?.clips?.length) return [];
    return [...activeProject.clips]
      .sort((a, b) => (b.viralityScore || 0) - (a.viralityScore || 0))
      .slice(0, 3);
  }, [activeProject]);

  // Pre-resolve clip source and subtitle availability once per exports/projects change.
  const sourceByExportId = useMemo(() => {
    const map = new Map<
      string,
      {
        project: VideoProject | null;
        clip: ClipCandidate | null;
        cueCount: number;
      }
    >();
    for (const rec of exportsList) {
      const { project, clip } = findClipSourceForExport(rec, projects);
      const cues = buildClipSubtitleCues(clip, project?.transcript, rec.duration);
      map.set(rec.id, { project, clip, cueCount: cues.length });
    }
    return map;
  }, [exportsList, projects]);

  const filteredExports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = exportsList.filter((rec) => {
      if (qualityFilter !== 'all' && rec.quality !== qualityFilter) return false;
      if (aspectFilter !== 'all' && rec.aspectRatio !== aspectFilter) return false;
      if (!q) return true;
      const haystack = `${rec.clipTitle} ${rec.projectTitle} ${rec.filename}`.toLowerCase();
      return haystack.includes(q);
    });

    filtered.sort((a, b) => {
      if (sortBy === 'largest') return (b.sizeBytes || 0) - (a.sizeBytes || 0);
      if (sortBy === 'longest') return (b.duration || 0) - (a.duration || 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return filtered;
  }, [exportsList, searchQuery, qualityFilter, aspectFilter, sortBy]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || qualityFilter !== 'all' || aspectFilter !== 'all' || sortBy !== 'newest';

  const selectedExports = useMemo(
    () => exportsList.filter((rec) => selectedIds.has(rec.id)),
    [exportsList, selectedIds]
  );

  const packStats = useMemo(() => {
    let totalBytes = 0;
    let withSubtitles = 0;
    for (const rec of selectedExports) {
      totalBytes += rec.sizeBytes || 0;
      if ((sourceByExportId.get(rec.id)?.cueCount || 0) > 0) withSubtitles += 1;
    }
    return {
      count: selectedExports.length,
      totalBytes,
      withSubtitles,
      missingSubtitles: selectedExports.length - withSubtitles,
    };
  }, [selectedExports, sourceByExportId]);

  const totalFilteredBytes = useMemo(
    () => filteredExports.reduce((sum, rec) => sum + (rec.sizeBytes || 0), 0),
    [filteredExports]
  );

  const activeProjectExportIds = useMemo(() => {
    if (!activeProject) return [];
    return exportsList.filter((rec) => rec.projectId === activeProject.id).map((rec) => rec.id);
  }, [activeProject, exportsList]);

  const anyAssetSelected =
    packOptions.includeMp4 ||
    packOptions.includeSrt ||
    packOptions.includeVtt ||
    packOptions.includeCopy ||
    packOptions.includeManifest;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const rec of filteredExports) next.add(rec.id);
      return next;
    });
  };

  const selectActiveProject = () => {
    if (!activeProjectExportIds.length) return;
    setSelectedIds(new Set(activeProjectExportIds));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const resetFilters = () => {
    setSearchQuery('');
    setQualityFilter('all');
    setAspectFilter('all');
    setSortBy('newest');
  };

  const togglePackOption = (key: keyof ExportPackOptions) => {
    setPackOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleBatchExport = async () => {
    if (!topProjectClips.length || batchRunning) return;
    setErrorMsg(null);
    setBatchRunning(true);
    try {
      await onBatchExportTop(topProjectClips, batchQuality);
      setNoticeMsg(`Rendered top ${topProjectClips.length} clips in ${batchQuality}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Batch export failed.');
    } finally {
      setBatchRunning(false);
    }
  };

  const handleDownloadPack = async () => {
    if (packBuilding) return;
    if (selectedExports.length === 0) {
      setErrorMsg('Select at least one exported clip to build a pack.');
      return;
    }
    if (!anyAssetSelected) {
      setErrorMsg('Choose at least one asset (MP4, SRT, VTT, Post Copy, or Manifest).');
      return;
    }

    setErrorMsg(null);
    setPackBuilding(true);
    try {
      const items = selectedExports.map((rec, idx) =>
        buildExportPackItemPayload(rec, projects, idx, packOptions)
      );
      const fallbackFilename = buildPackZipFilename(items.length);
      await downloadExportPackZip({ items, options: packOptions }, fallbackFilename);
      setNoticeMsg(`Downloaded export pack for ${items.length} ${items.length === 1 ? 'clip' : 'clips'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create export pack ZIP.');
    } finally {
      setPackBuilding(false);
    }
  };

  const handleDownload = async (rec: ExportRecord) => {
    if (downloadingId) return;
    setErrorMsg(null);
    setDownloadingId(rec.id);
    setDownloadProgress(0);
    try {
      await downloadExportFile(rec.downloadUrl, rec.filename, (pct) => {
        setDownloadProgress(pct);
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
      setDownloadProgress(0);
    }
  };

  const handleDownloadSubtitle = (rec: ExportRecord, format: 'srt' | 'vtt') => {
    const resolved = sourceByExportId.get(rec.id);
    const cues = buildClipSubtitleCues(resolved?.clip, resolved?.project?.transcript, rec.duration);
    if (cues.length === 0) {
      setErrorMsg(`No subtitle cues found for "${rec.clipTitle || rec.filename}".`);
      return;
    }
    const content = format === 'srt' ? formatSrt(cues) : formatVtt(cues);
    const baseName = sanitizeArchiveSlug(rec.clipTitle || rec.filename.replace(/\.mp4$/i, ''), 'clip', 48);
    downloadTextFile(
      content,
      `${baseName}.${format}`,
      format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8'
    );
    setNoticeMsg(`Downloaded ${format.toUpperCase()} subtitles for ${rec.clipTitle || rec.filename}.`);
  };

  const handleCopyPostCopy = async (rec: ExportRecord) => {
    const resolved = sourceByExportId.get(rec.id);
    const text = formatClipboardPostCopy(rec, resolved?.clip);
    setErrorMsg(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(rec.id);
    } catch {
      setErrorMsg('Clipboard access was blocked by the browser. Copy text manually from Post Copy inside the ZIP pack.');
    }
  };

  const handleDelete = async (exportId: string) => {
    setDeletingId(exportId);
    setErrorMsg(null);
    try {
      await onDeleteExport(exportId);
      if (previewRecord?.id === exportId) {
        setPreviewRecord(null);
      }
      setSelectedIds((prev) => {
        if (!prev.has(exportId)) return prev;
        const next = new Set(prev);
        next.delete(exportId);
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove export.');
    } finally {
      setDeletingId(null);
    }
  };

  const activeAssetLabels = [
    packOptions.includeMp4 ? 'MP4' : null,
    packOptions.includeSrt ? 'SRT' : null,
    packOptions.includeVtt ? 'VTT' : null,
    packOptions.includeCopy ? 'Copy' : null,
    packOptions.includeManifest ? 'Manifest' : null,
  ].filter(Boolean) as string[];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5 animate-ui-enter">
      {/* Header & Top-3 Batch Render Control */}
      <div className="rounded-2xl border border-[#252142] bg-[#121024] p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300">
            <Film className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rendered MP4 &amp; Publish Pack Library</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">Exports &amp; Downloads</h1>
          <p className="text-xs text-slate-400">
            Download individual MP4s, grab SRT/VTT subtitles and post copy, or bundle selected clips into one ready-to-upload ZIP pack.
          </p>
        </div>

        {activeProject && topProjectClips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="text-xs text-right hidden sm:block">
              <div className="font-semibold text-white whitespace-nowrap">
                Render Top {topProjectClips.length} Clips
              </div>
              <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                {activeProject.originalName}
              </div>
            </div>
            <select
              aria-label="Batch export quality"
              value={batchQuality}
              onChange={(e) => setBatchQuality(e.target.value as ExportQuality)}
              className="h-9 rounded-lg border border-[#312C56] bg-[#0F0D1D] px-2.5 text-xs font-mono text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
            >
              <option value="1080p">1080p</option>
              <option value="720p">720p</option>
            </select>
            <button
              type="button"
              onClick={handleBatchExport}
              disabled={batchRunning}
              className="ui-btn-primary inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {batchRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{batchRunning ? 'Rendering...' : 'Render Top Clips'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Inline Feedback Banners */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-xs text-red-200 flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-200 hover:text-white font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {noticeMsg && !errorMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-3"
        >
          <span>{noticeMsg}</span>
          <button
            type="button"
            onClick={() => setNoticeMsg(null)}
            className="text-emerald-200 hover:text-white font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search, Filter & Selection Toolbar */}
      {exportsList.length > 0 && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-[#252142] bg-[#121024] p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search clip title, project, or filename..."
                  aria-label="Search exports"
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#312C56] bg-[#0F0D1D] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                />
              </div>

              {/* Segmented Quality Filter */}
              <div
                role="group"
                aria-label="Filter by quality"
                className="inline-flex items-center p-1 rounded-lg bg-[#0F0D1D] border border-[#2B264E] shrink-0"
              >
                {(['all', '1080p', '720p'] as QualityFilter[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQualityFilter(q)}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      qualityFilter === q
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {q === 'all' ? 'All Quality' : q}
                  </button>
                ))}
              </div>

              {/* Aspect Ratio Filter */}
              <select
                aria-label="Filter by aspect ratio"
                value={aspectFilter}
                onChange={(e) => setAspectFilter(e.target.value as AspectFilter)}
                className="h-9 rounded-lg border border-[#312C56] bg-[#0F0D1D] px-2.5 text-xs text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 shrink-0"
              >
                <option value="all">All Ratios</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="16:9">16:9 Landscape</option>
                <option value="1:1">1:1 Square</option>
              </select>

              {/* Sort */}
              <select
                aria-label="Sort exports"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-9 rounded-lg border border-[#312C56] bg-[#0F0D1D] px-2.5 text-xs text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 shrink-0"
              >
                <option value="newest">Newest First</option>
                <option value="largest">Largest File</option>
                <option value="longest">Longest Clip</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#221E3D]">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums font-mono">
                <span>
                  Showing {filteredExports.length} of {exportsList.length}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(totalFilteredBytes)}</span>
                {hasActiveFilters && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1 font-sans text-violet-300 hover:text-violet-200 font-medium cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset Filters</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={selectVisible}
                  disabled={filteredExports.length === 0}
                  className="ui-btn-secondary h-8 px-3 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Select Visible
                </button>
                {activeProject && activeProjectExportIds.length > 0 && (
                  <button
                    type="button"
                    onClick={selectActiveProject}
                    className="ui-btn-secondary h-8 px-3 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Active Project ({activeProjectExportIds.length})
                  </button>
                )}
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Clear Selection
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Batch Export Pack Readiness Bar */}
          <div
            className={`rounded-2xl border p-4 transition-colors flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
              packStats.count > 0
                ? 'border-violet-500/50 bg-[#171330]'
                : 'border-[#252142] bg-[#121024]'
            }`}
          >
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Archive className="w-4 h-4 text-violet-300 shrink-0" aria-hidden="true" />
                <span className="font-semibold text-white">Batch Export Pack (.zip)</span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                {packStats.count > 0 ? (
                  <span className="font-mono tabular-nums text-violet-200">
                    {packStats.count} selected ·{' '}
                    {packOptions.includeMp4 ? formatBytes(packStats.totalBytes) : 'Text & subtitles only'}
                    {activeAssetLabels.length > 0 ? ` · ${activeAssetLabels.join(' + ')}` : ''}
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Select clips below to bundle videos, subtitles, and post copy into one archive.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                {(
                  [
                    ['includeMp4', 'MP4 Videos'],
                    ['includeSrt', 'SRT Subtitles'],
                    ['includeVtt', 'VTT Subtitles'],
                    ['includeCopy', 'Post Copy (TXT)'],
                    ['includeManifest', 'Manifest (JSON)'],
                  ] as Array<[keyof ExportPackOptions, string]>
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap"
                  >
                    <input
                      type="checkbox"
                      checked={packOptions[key]}
                      onChange={() => togglePackOption(key)}
                      className="w-3.5 h-3.5 rounded accent-violet-500 cursor-pointer"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              {packStats.count > 0 &&
                packStats.missingSubtitles > 0 &&
                (packOptions.includeSrt || packOptions.includeVtt) && (
                  <p className="text-[11px] text-amber-300">
                    {packStats.missingSubtitles} selected{' '}
                    {packStats.missingSubtitles === 1 ? 'clip has' : 'clips have'} no loaded subtitle cues and will be bundled without SRT/VTT files.
                  </p>
                )}
            </div>

            <button
              type="button"
              onClick={handleDownloadPack}
              disabled={packBuilding || packStats.count === 0 || !anyAssetSelected}
              className="ui-btn-primary inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {packBuilding ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Building ZIP...</span>
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {packStats.count > 0
                      ? `Download Pack (${packStats.count})`
                      : 'Download Export Pack'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Optional Inline Preview Modal */}
      {previewRecord && (
        <div
          className="animate-ui-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewRecord(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-ui-modal w-full max-w-xl rounded-2xl border border-[#312C56] bg-[#110F22] overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[#252142] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {previewRecord.clipTitle}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  {previewRecord.quality} · {previewRecord.aspectRatio} ·{' '}
                  {formatBytes(previewRecord.sizeBytes)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRecord(null)}
                className="ui-btn-secondary px-3 py-1.5 rounded-lg border text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[70vh]">
              <video
                src={mediaUrl(previewRecord.downloadUrl.replace(/\?download=1$/, ''))}
                controls
                autoPlay
                playsInline
                className="max-h-[68vh] w-auto"
              />
            </div>
          </div>
        </div>
      )}

      {/* Exports Grid / Empty States */}
      {exportsList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2F2A54] bg-[#121024]/70 py-16 px-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-600/15 border border-violet-500/30 text-violet-300 flex items-center justify-center mx-auto">
            <Video className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-white">No exported MP4 clips yet</h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Customize any clip in Studio or Podcast Studio and click Export to render a ready-to-post MP4 file here.
          </p>
        </div>
      ) : filteredExports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#2F2A54] bg-[#121024]/70 py-12 px-6 text-center space-y-3">
          <h2 className="text-sm font-semibold text-white">No exports match your filters</h2>
          <p className="text-xs text-slate-400">
            Try clearing your search text or adjusting quality and aspect ratio filters.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="ui-btn-secondary inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border text-xs font-medium cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Filters</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredExports.map((rec) => {
            const isSelected = selectedIds.has(rec.id);
            const isDownloading = downloadingId === rec.id;
            const isDeleting = deletingId === rec.id;
            const isCopied = copiedId === rec.id;
            const resolved = sourceByExportId.get(rec.id);
            const hasSubtitles = (resolved?.cueCount || 0) > 0;

            return (
              <div
                key={rec.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                  isSelected
                    ? 'border-violet-500/70 bg-[#181433]'
                    : 'border-[#252142] bg-[#131126] hover:border-violet-500/40'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(rec.id)}
                      aria-label={`Select ${rec.clipTitle || rec.filename} for export pack`}
                      className="mt-1 w-4 h-4 rounded accent-violet-500 cursor-pointer shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-white truncate">
                        {rec.clipTitle || rec.filename}
                      </h3>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {rec.projectTitle}
                      </p>
                    </div>
                  </div>

                  {/* Unboxed tabular metadata with typographic separators */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-slate-300">
                    <span className="text-emerald-300 font-semibold">{rec.quality}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>{rec.aspectRatio}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>{formatTimecode(rec.duration || 0)}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span>{formatBytes(rec.sizeBytes)}</span>
                  </div>

                  <div className="text-[11px] text-slate-400">
                    {hasSubtitles ? (
                      <span>Subtitles ready ({resolved?.cueCount} cues)</span>
                    ) : (
                      <span className="text-amber-300/90">Subtitles unavailable · MP4 only</span>
                    )}
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-[#221E3D]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownload(rec)}
                      disabled={Boolean(downloadingId)}
                      className="ui-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {isDownloading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          <span className="tabular-nums">
                            {downloadProgress > 0 ? `${downloadProgress}%` : 'Saving...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Download MP4</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setPreviewRecord(rec)}
                      title="Preview rendered MP4"
                      aria-label="Preview rendered MP4"
                      className="ui-btn-secondary w-9 h-9 rounded-xl border inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(rec.id)}
                      disabled={isDeleting}
                      title="Delete export"
                      aria-label="Delete export"
                      className="ui-btn-secondary w-9 h-9 rounded-xl border hover:border-red-500/50 hover:text-red-300 inline-flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {/* Quick single-clip subtitle & post-copy actions */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDownloadSubtitle(rec, 'srt')}
                      disabled={!hasSubtitles}
                      title={hasSubtitles ? 'Download zero-based SRT subtitles' : 'Subtitles unavailable for this export'}
                      className="ui-btn-secondary flex-1 inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-35 whitespace-nowrap"
                    >
                      <Subtitles className="w-3 h-3" aria-hidden="true" />
                      <span>SRT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSubtitle(rec, 'vtt')}
                      disabled={!hasSubtitles}
                      title={hasSubtitles ? 'Download zero-based WebVTT subtitles' : 'Subtitles unavailable for this export'}
                      className="ui-btn-secondary flex-1 inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-35 whitespace-nowrap"
                    >
                      <FileText className="w-3 h-3" aria-hidden="true" />
                      <span>VTT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyPostCopy(rec)}
                      title="Copy title, description, and hashtags"
                      className="ui-btn-secondary flex-1 inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg border text-[11px] font-medium cursor-pointer whitespace-nowrap"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                          <span className="text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>Copy Post</span>
                        </>
                      )}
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
};
