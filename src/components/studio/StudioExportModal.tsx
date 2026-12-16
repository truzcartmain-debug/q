import React from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Film,
  Loader2,
  X,
} from 'lucide-react';
import type { ClipCandidate, ExportQuality, ExportRecord } from '../../types';
import { formatBytes, formatDurationLabel } from '../../utils/format';

interface StudioExportModalProps {
  open: boolean;
  onClose: () => void;
  clip: ClipCandidate;
  exportQuality: ExportQuality;
  onExportQualityChange: (q: ExportQuality) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  isExporting: boolean;
  exportStage: string | null;
  exportError: string | null;
  onStartExport: () => void;
  onDownloadSrt: () => void;
  latestExportForActive: { record: ExportRecord; isUpToDate: boolean } | null;
  isDownloadingExport: boolean;
  downloadProgressPct: number | null;
  onDownloadExport: (record: ExportRecord) => void;
  exportsForProject: ExportRecord[];
}

export function StudioExportModal({
  open,
  onClose,
  clip,
  exportQuality,
  onExportQualityChange,
  onUpdateClip,
  isExporting,
  exportStage,
  exportError,
  onStartExport,
  onDownloadSrt,
  latestExportForActive,
  isDownloadingExport,
  downloadProgressPct,
  onDownloadExport,
  exportsForProject,
}: StudioExportModalProps) {
  if (!open) return null;

  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-export-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#2A2648] bg-[#100E1E] text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#221E3D] bg-[#141227] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="studio-export-modal-title"
                className="text-sm font-semibold text-white truncate"
              >
                Export Clip
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {clip.title} · <span className="font-mono tabular-nums">{formatDurationLabel(clipDuration)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg border border-[#2B274B] bg-[#181531] text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Quality & FPS Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#221E3D] bg-[#141227] p-3 space-y-2">
              <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                Resolution
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['720p', '1080p'] as ExportQuality[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onExportQualityChange(q)}
                    className={`py-2 rounded-lg text-xs font-mono font-semibold border cursor-pointer transition-colors ${
                      exportQuality === q
                        ? 'bg-violet-600 border-violet-400 text-white'
                        : 'bg-[#0E0C1D] border-[#28244A] text-slate-300 hover:text-white'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#221E3D] bg-[#141227] p-3 space-y-2">
              <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                Frame Rate
              </span>
              <div className="grid grid-cols-4 gap-1">
                {([undefined, 24, 30, 60] as Array<number | undefined>).map((fps) => (
                  <button
                    key={fps ?? 'auto'}
                    type="button"
                    onClick={() => onUpdateClip(clip.id, { exportFps: fps })}
                    className={`py-2 rounded-lg text-[11px] font-mono font-semibold border cursor-pointer transition-colors ${
                      clip.exportFps === fps
                        ? 'bg-violet-600 border-violet-400 text-white'
                        : 'bg-[#0E0C1D] border-[#28244A] text-slate-300 hover:text-white'
                    }`}
                  >
                    {fps ?? 'Auto'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Render Spec Summary */}
          <div className="rounded-xl border border-[#221E3D] bg-[#141227] p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-300">
              <span>Format</span>
              <span className="font-mono text-white">MP4 (H.264 + AAC)</span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Aspect &amp; Framing</span>
              <span className="font-mono text-white uppercase">
                {clip.aspectRatio} · {clip.cropMode}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Captions</span>
              <span className="font-mono text-white">
                {clip.captionStyle === 'none'
                  ? 'Hidden'
                  : `${clip.captionStyle} (${clip.captions.length} beats)`}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span>Audio Mix</span>
              <span className="font-mono text-white">
                {Math.round((clip.clipVolume ?? 1) * 100)}% vol
                {clip.backgroundMusicEnabled ? ' + BGM' : ''}
                {clip.sfxEnabled && clip.sfxCues?.length ? ` + ${clip.sfxCues.length} SFX` : ''}
              </span>
            </div>
          </div>

          {exportError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200"
            >
              {exportError}
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={onStartExport}
              className="flex-1 h-10 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap shadow-md shadow-violet-950/60"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{exportStage || 'Rendering MP4...'}</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Render MP4 ({exportQuality})</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onDownloadSrt}
              className="h-10 px-3.5 rounded-xl border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
              <span>Export SRT</span>
            </button>
          </div>

          {/* Latest Rendered MP4 */}
          {latestExportForActive && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-white truncate">
                    {latestExportForActive.record.filename}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                  {latestExportForActive.isUpToDate ? 'Up to date' : 'Needs re-render'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span className="font-mono tabular-nums">
                  {latestExportForActive.record.quality} ·{' '}
                  {formatBytes(latestExportForActive.record.sizeBytes)}
                </span>
                <div className="flex items-center gap-1.5">
                  <a
                    href={latestExportForActive.record.previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-7 px-2.5 rounded-md border border-[#2B274B] bg-[#17142D] text-slate-200 hover:text-white inline-flex items-center gap-1 text-[11px] font-medium"
                  >
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    <span>Preview</span>
                  </a>
                  <button
                    type="button"
                    disabled={isDownloadingExport}
                    onClick={() => onDownloadExport(latestExportForActive.record)}
                    className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    <span>
                      {isDownloadingExport && downloadProgressPct !== null
                        ? `${downloadProgressPct}%`
                        : 'Download MP4'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Project Export History */}
          {exportsForProject.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Project Export History ({exportsForProject.length})
              </h3>
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {exportsForProject.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-lg border border-[#221E3D] bg-[#141227] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-100 truncate">{rec.clipTitle}</p>
                      <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {rec.quality} · {rec.aspectRatio} · {formatBytes(rec.sizeBytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDownloadExport(rec)}
                      className="h-7 px-2.5 rounded-md border border-[#2B274B] bg-[#0E0C1D] hover:border-violet-400/50 text-slate-200 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>Save</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
