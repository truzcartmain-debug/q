import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  X,
  AlertCircle,
  Clock,
} from 'lucide-react';
import type { ClipCandidate, ExportRecord } from '../types';
import { downloadExportPackZip } from '../lib/download';
import { buildExportPackItemPayload, buildPackZipFilename } from '../lib/exportPack';
import type { ExportPackOptions } from '../lib/exportPack';

export type BatchClipExportStatus = 'queued' | 'rendering' | 'done' | 'failed';

interface BatchClipJob {
  clip: ClipCandidate;
  status: BatchClipExportStatus;
  error?: string;
  exportRecord?: ExportRecord | null;
}

interface BatchExportModalProps {
  isOpen: boolean;
  clips: ClipCandidate[];
  projectName?: string;
  onClose: () => void;
  onExportSingleClip: (clip: ClipCandidate) => Promise<ExportRecord | null>;
}

export const BatchExportModal: React.FC<BatchExportModalProps> = ({
  isOpen,
  clips,
  projectName,
  onClose,
  onExportSingleClip,
}) => {
  const [jobs, setJobs] = useState<BatchClipJob[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const hasAutoStartedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      cancelRef.current = true;
      hasAutoStartedRef.current = false;
      return;
    }
    if (hasAutoStartedRef.current) return;
    cancelRef.current = false;
    setZipError(null);
    setJobs(clips.map((clip) => ({ clip, status: 'queued' })));
  }, [isOpen, clips]);

  const runQueue = async (targetIds: Set<string>) => {
    setIsRunning(true);
    setZipError(null);
    for (const clip of clips) {
      if (cancelRef.current) break;
      if (!targetIds.has(clip.id)) continue;

      setJobs((prev) =>
        prev.map((j) =>
          j.clip.id === clip.id ? { ...j, status: 'rendering', error: undefined } : j
        )
      );

      try {
        const record = await onExportSingleClip(clip);
        if (cancelRef.current) break;
        if (record) {
          setJobs((prev) =>
            prev.map((j) =>
              j.clip.id === clip.id
                ? { ...j, status: 'done', exportRecord: record, error: undefined }
                : j
            )
          );
        } else {
          setJobs((prev) =>
            prev.map((j) =>
              j.clip.id === clip.id
                ? { ...j, status: 'failed', error: 'Export did not produce an output file.' }
                : j
            )
          );
        }
      } catch (err) {
        setJobs((prev) =>
          prev.map((j) =>
            j.clip.id === clip.id
              ? {
                  ...j,
                  status: 'failed',
                  error: err instanceof Error ? err.message : 'Export failed.',
                }
              : j
          )
        );
      }
    }
    setIsRunning(false);
  };

  useEffect(() => {
    if (isOpen && jobs.length > 0 && !hasAutoStartedRef.current) {
      hasAutoStartedRef.current = true;
      void runQueue(new Set(jobs.map((j) => j.clip.id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, jobs.length]);

  const stats = useMemo(() => {
    const total = jobs.length;
    const done = jobs.filter((j) => j.status === 'done').length;
    const failed = jobs.filter((j) => j.status === 'failed').length;
    const rendering = jobs.filter((j) => j.status === 'rendering').length;
    const queued = jobs.filter((j) => j.status === 'queued').length;
    return {
      total,
      done,
      failed,
      rendering,
      queued,
      pct: total > 0 ? Math.round(((done + failed) / total) * 100) : 0,
    };
  }, [jobs]);

  const doneExportRecords = useMemo(
    () =>
      jobs
        .map((j) => j.exportRecord)
        .filter((rec): rec is ExportRecord => Boolean(rec && rec.id)),
    [jobs]
  );

  const handleRetrySingle = (clipId: string) => {
    if (isRunning) return;
    cancelRef.current = false;
    void runQueue(new Set([clipId]));
  };

  const handleRetryAllFailed = () => {
    if (isRunning) return;
    const failedIds = new Set(jobs.filter((j) => j.status === 'failed').map((j) => j.clip.id));
    if (failedIds.size === 0) return;
    cancelRef.current = false;
    void runQueue(failedIds);
  };

  const handleDownloadZip = async () => {
    if (doneExportRecords.length === 0 || isZipping) return;
    setIsZipping(true);
    setZipError(null);
    try {
      const packOptions: ExportPackOptions = {
        includeMp4: true,
        includeSrt: false,
        includeVtt: false,
        includeCopy: true,
        includeManifest: true,
      };
      const items = doneExportRecords.map((rec, idx) => {
        const payload = buildExportPackItemPayload(rec, [], idx, packOptions);
        return {
          ...payload,
          metadata: {
            ...payload.metadata,
            projectTitle: payload.metadata.projectTitle || projectName || '',
          },
        };
      });
      const zipName = buildPackZipFilename(items.length);
      await downloadExportPackZip({ items, options: packOptions }, zipName);
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Failed to create ZIP archive.');
    } finally {
      setIsZipping(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl border border-[#E3EAF1] bg-[#F5F8FC] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E3EAF1]">
          <div>
            <h2 className="text-base font-bold text-[#172033]">Batch Export ({stats.total} Clips)</h2>
            <p className="text-xs text-zinc-400">
              Each clip exports with its own captions, effects, timing, and signature.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              cancelRef.current = true;
              onClose();
            }}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-[#172033] hover:bg-[#E5F4FC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Overall Progress */}
        <div className="px-5 py-3 bg-[#F5F8FC] border-b border-[#E3EAF1] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">
              {isRunning
                ? `Rendering ${stats.done + stats.failed + 1} of ${stats.total}...`
                : stats.failed > 0
                ? `Finished with ${stats.failed} failed`
                : `All ${stats.done} clips ready`}
            </span>
            <span className="text-[#1599D6] font-semibold">{stats.pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-[#F5F8FC] overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                stats.failed > 0 && !isRunning ? 'bg-amber-500' : 'bg-[#1599D6]'
              }`}
              style={{ width: `${stats.pct}%` }}
            />
          </div>
          <div className="flex items-center gap-3 text-[11px] text-zinc-400">
            <span className="text-emerald-700">{stats.done} done</span>
            {stats.rendering > 0 && <span className="text-[#1599D6]">{stats.rendering} rendering</span>}
            {stats.queued > 0 && <span>{stats.queued} queued</span>}
            {stats.failed > 0 && <span className="text-red-700">{stats.failed} failed</span>}
          </div>
        </div>

        {/* Queue List */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2">
          {jobs.map((job) => (
            <div
              key={job.clip.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {job.status === 'done' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                )}
                {job.status === 'rendering' && (
                  <Loader2 className="w-4 h-4 text-[#1599D6] animate-spin shrink-0" />
                )}
                {job.status === 'failed' && (
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                )}
                {job.status === 'queued' && (
                  <Clock className="w-4 h-4 text-zinc-500 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#172033] truncate">
                    {job.clip.title}
                  </div>
                  <div className="text-[10px] text-zinc-400 truncate">
                    {job.status === 'done' && 'Rendered & ready to download'}
                    {job.status === 'rendering' && 'Rendering MP4 with clip settings...'}
                    {job.status === 'queued' && 'Waiting in queue'}
                    {job.status === 'failed' && (job.error || 'Export failed')}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {job.status === 'failed' && (
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => handleRetrySingle(job.clip.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-rose-500/30 text-red-700 text-[11px] font-medium disabled:opacity-40 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                )}
                {job.status === 'done' && job.exportRecord?.downloadUrl && (
                  <a
                    href={job.exportRecord.downloadUrl}
                    download={job.exportRecord.filename || `${job.clip.id}.mp4`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5F8FC] hover:bg-[#E5F4FC] text-[#172033] text-[11px] font-medium"
                  >
                    <Download className="w-3 h-3" />
                    MP4
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E3EAF1] bg-[#F5F8FC] space-y-2">
          {zipError && <p className="text-xs text-red-700">{zipError}</p>}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {stats.failed > 0 && (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={handleRetryAllFailed}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-50 hover:bg-rose-600/30 border border-red-200 text-red-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Failed ({stats.failed})
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                  onClose();
                }}
                className="px-3.5 py-2 rounded-xl bg-[#F5F8FC] hover:bg-[#E5F4FC] text-xs font-medium text-[#172033] cursor-pointer"
              >
                {isRunning ? 'Stop & Close' : 'Close'}
              </button>
              <button
                type="button"
                disabled={doneExportRecords.length === 0 || isZipping}
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1599D6] hover:bg-[#1184BA] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
              >
                {isZipping ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
                Download ZIP ({doneExportRecords.length})
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
