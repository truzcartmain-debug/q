import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Film,
  Loader2,
  ShieldCheck,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CampaignComplianceReport,
  CampaignPlatform,
  ClipCandidate,
  ExportQuality,
  ExportRecord,
} from '../../types';
import { CAMPAIGN_PLATFORM_LABELS } from '../../lib/campaignRules';
import { formatBytes, formatDurationLabel } from '../../utils/format';

interface StudioExportModalProps {
  open: boolean;
  onClose: () => void;
  clip: ClipCandidate;
  exportQuality: ExportQuality;
  onExportQualityChange: (q: ExportQuality) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  isExporting: boolean;
  isStoppingExport?: boolean;
  exportStage: string | null;
  exportError: string | null;
  onStartExport: () => void;
  onCancelExport?: () => void;
  onDownloadSrt: () => void;
  latestExportForActive: { record: ExportRecord; isUpToDate: boolean } | null;
  isDownloadingExport: boolean;
  downloadProgressPct: number | null;
  onDownloadExport: (record: ExportRecord) => void;
  exportsForProject: ExportRecord[];
  campaignReport?: CampaignComplianceReport | null;
  onJumpToCampaignRules?: () => void;
  selectedPlatform?: CampaignPlatform;
  onSelectPlatform?: (platform: CampaignPlatform | undefined) => void;
}

const EXPORT_PLATFORM_OPTIONS: CampaignPlatform[] = ['tiktok', 'instagram', 'youtube'];

export function StudioExportModal({
  open,
  onClose,
  clip,
  exportQuality,
  onExportQualityChange,
  onUpdateClip,
  isExporting,
  isStoppingExport = false,
  exportStage,
  exportError,
  onStartExport,
  onCancelExport,
  onDownloadSrt,
  latestExportForActive,
  isDownloadingExport,
  downloadProgressPct,
  onDownloadExport,
  exportsForProject,
  campaignReport = null,
  onJumpToCampaignRules,
  selectedPlatform,
  onSelectPlatform,
}: StudioExportModalProps) {
  const [confirmMandatoryOverride, setConfirmMandatoryOverride] = useState(false);

  useEffect(() => {
    if (!open || (campaignReport?.counts.failedMandatory ?? 0) === 0) {
      setConfirmMandatoryOverride(false);
    }
  }, [open, campaignReport?.counts.failedMandatory]);

  if (!open) return null;

  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);
  const failingMandatoryRules = campaignReport
    ? campaignReport.rules.filter((r) => r.required && r.status === 'failed')
    : [];
  const hasFailingMandatory = failingMandatoryRules.length > 0;
  const effectivePlatform = selectedPlatform ?? clip.targetPlatform;

  const handlePrimaryExportClick = () => {
    if (hasFailingMandatory && !confirmMandatoryOverride) {
      setConfirmMandatoryOverride(true);
      return;
    }
    setConfirmMandatoryOverride(false);
    onStartExport();
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-export-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#E3EAF1] bg-[#F5F8FC] text-[#172033] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 py-3 border-b border-[#E3EAF1] bg-[#FFFFFF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-[#1599D6] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="studio-export-modal-title"
                className="text-sm font-semibold text-[#172033] truncate"
              >
                Export Clip
              </h2>
              <p className="text-[11px] text-[#718096] truncate">
                {clip.title} · <span className="font-mono tabular-nums">{formatDurationLabel(clipDuration)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] text-[#334155] hover:text-[#172033] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-4 space-y-3 overflow-y-auto">
          {/* Quality & FPS Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 space-y-2">
              <span className="text-[11px] font-semibold text-[#334155] uppercase tracking-wider">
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
                        ? 'bg-[#1599D6] border-[#1599D6] text-white'
                        : 'bg-[#F5F8FC] border-[#E3EAF1] text-[#334155] hover:text-[#172033]'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 space-y-2">
              <span className="text-[11px] font-semibold text-[#334155] uppercase tracking-wider">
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
                        ? 'bg-[#1599D6] border-[#1599D6] text-white'
                        : 'bg-[#F5F8FC] border-[#E3EAF1] text-[#334155] hover:text-[#172033]'
                    }`}
                  >
                    {fps ?? 'Auto'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Campaign Compliance Summary (when a campaign profile is attached) */}
          {campaignReport && (
            <div
              aria-label="Campaign compliance summary"
              className={`rounded-xl border p-3 space-y-2.5 ${
                hasFailingMandatory
                  ? 'border-red-500/45 bg-red-50'
                  : campaignReport.counts.warnings > 0 ||
                    campaignReport.counts.notChecked > 0 ||
                    campaignReport.counts.unclear > 0
                  ? 'border-amber-200 bg-[#FFFFFF]'
                  : 'border-emerald-200 bg-[#FFFFFF]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      hasFailingMandatory
                        ? 'text-red-700'
                        : campaignReport.counts.warnings > 0 ||
                          campaignReport.counts.notChecked > 0 ||
                          campaignReport.counts.unclear > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-[#172033] truncate">
                    Campaign Compliance · {campaignReport.campaignName}
                  </span>
                </div>
                {onJumpToCampaignRules && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToCampaignRules();
                    }}
                    className="text-[11px] font-semibold text-[#1599D6] hover:text-[#172033] cursor-pointer shrink-0"
                  >
                    Review Rules
                  </button>
                )}
              </div>

              {/* Quick Target Platform Picker inside export dialog */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#334155]">Target Platform</span>
                <div className="flex items-center gap-1">
                  {EXPORT_PLATFORM_OPTIONS.map((p) => {
                    const active = effectivePlatform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const nextVal = active ? undefined : p;
                          if (onSelectPlatform) {
                            onSelectPlatform(nextVal);
                          } else {
                            onUpdateClip(clip.id, { targetPlatform: nextVal });
                          }
                        }}
                        className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#1599D6] border-[#1599D6] text-white'
                            : 'bg-[#F5F8FC] border-[#E3EAF1] text-[#334155] hover:text-[#172033]'
                        }`}
                      >
                        {CAMPAIGN_PLATFORM_LABELS[p]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums border-t border-[#E3EAF1] pt-2">
                <span className="text-[#334155]">
                  Total <strong className="text-[#172033]">{campaignReport.counts.total}</strong>
                </span>
                <span className="text-emerald-700">
                  Passed <strong>{campaignReport.counts.passed}</strong>
                </span>
                <span className="text-red-700">
                  Failed <strong>{campaignReport.counts.failed}</strong>
                </span>
                <span className="text-amber-700">
                  Warnings <strong>{campaignReport.counts.warnings}</strong>
                </span>
                {campaignReport.counts.unclear > 0 && (
                  <span className="text-amber-700">
                    Unclear <strong>{campaignReport.counts.unclear}</strong>
                  </span>
                )}
                <span className="text-[#718096]">
                  Not Checked <strong>{campaignReport.counts.notChecked}</strong>
                </span>
              </div>

              {hasFailingMandatory && (
                <div className="space-y-1 pt-0.5">
                  <p className="text-[11px] font-semibold text-red-700">
                    Failing mandatory rules ({failingMandatoryRules.length}):
                  </p>
                  <ul className="space-y-1">
                    {failingMandatoryRules.map((rule) => (
                      <li
                        key={rule.id}
                        className="flex items-start gap-1.5 text-[11px] text-red-200/90"
                      >
                        <XCircle className="w-3.5 h-3.5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          <strong className="text-[#172033]">{rule.name}:</strong> {rule.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!hasFailingMandatory &&
                (campaignReport.counts.warnings > 0 ||
                  campaignReport.counts.notChecked > 0 ||
                  campaignReport.counts.unclear > 0) && (
                  <p className="text-[11px] text-amber-200/90">
                    Some checks have warnings, remain unchecked, or are marked unclear. You may export now, but review those items before submitting.
                  </p>
                )}

              <p className="text-[10px] text-[#718096] leading-snug">
                {campaignReport.disclaimer}
              </p>
            </div>
          )}

          {/* Render Spec Summary */}
          <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-[#334155]">
              <span>Format</span>
              <span className="font-mono text-[#172033]">MP4 (H.264 + AAC)</span>
            </div>
            <div className="flex items-center justify-between text-[#334155]">
              <span>Aspect &amp; Framing</span>
              <span className="font-mono text-[#172033] uppercase">
                {clip.aspectRatio} · {clip.cropMode}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#334155]">
              <span>Captions</span>
              <span className="font-mono text-[#172033]">
                {clip.captionStyle === 'none'
                  ? 'Hidden'
                  : `${clip.captionStyle} (${clip.captions.length} beats)`}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#334155]">
              <span>Audio Mix</span>
              <span className="font-mono text-[#172033]">
                {Math.round((clip.clipVolume ?? 1) * 100)}% vol
                {clip.backgroundMusicEnabled ? ' + BGM' : ''}
                {clip.sfxEnabled && clip.sfxCues?.length ? ` + ${clip.sfxCues.length} SFX` : ''}
              </span>
            </div>
          </div>

          {exportError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {exportError}
            </div>
          )}

          {/* Latest Rendered MP4 */}
          {latestExportForActive && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[#172033] truncate">
                    {latestExportForActive.record.filename}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-emerald-700 shrink-0">
                  {latestExportForActive.isUpToDate ? 'Up to date' : 'Needs re-render'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#718096]">
                <span className="font-mono tabular-nums">
                  {latestExportForActive.record.quality} ·{' '}
                  {formatBytes(latestExportForActive.record.sizeBytes)}
                </span>
                <div className="flex items-center gap-1.5">
                  <a
                    href={latestExportForActive.record.previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-7 px-2.5 rounded-md border border-[#E3EAF1] bg-[#FFFFFF] text-[#172033] hover:text-[#172033] inline-flex items-center gap-1 text-[11px] font-medium"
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
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                Project Export History ({exportsForProject.length})
              </h3>
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {exportsForProject.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#172033] truncate">{rec.clipTitle}</p>
                      <p className="text-[10px] font-mono text-[#718096] tabular-nums">
                        {rec.quality} · {rec.aspectRatio} · {formatBytes(rec.sizeBytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDownloadExport(rec)}
                      className="h-7 px-2.5 rounded-md border border-[#E3EAF1] bg-[#F5F8FC] hover:border-[#1599D6] text-[#172033] hover:text-[#172033] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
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

        <div className="shrink-0 px-4 py-3 border-t border-[#E3EAF1] bg-[#FFFFFF] space-y-2.5">
          {/* Mandatory Rule Failure Export Gate */}
          {confirmMandatoryOverride && hasFailingMandatory && (
            <div
              role="alertdialog"
              aria-labelledby="export-compliance-gate-title"
              className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-0.5">
                  <h3 id="export-compliance-gate-title" className="text-xs font-semibold text-[#172033]">
                    Mandatory campaign rules are failing
                  </h3>
                  <p className="text-[11px] text-red-200/90">
                    {failingMandatoryRules.length} required rule
                    {failingMandatoryRules.length === 1 ? ' is' : 's are'} currently failing for{' '}
                    {campaignReport?.campaignName}. You can go back and fix them or continue exporting anyway.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmMandatoryOverride(false);
                    onClose();
                    onJumpToCampaignRules?.();
                  }}
                  className="h-8 px-3 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-xs font-semibold text-[#172033] cursor-pointer"
                >
                  Go Fix Rules
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => {
                    setConfirmMandatoryOverride(false);
                    onStartExport();
                  }}
                  className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  Export Anyway
                </button>
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={handlePrimaryExportClick}
              className="flex-1 h-10 px-4 rounded-xl bg-[#1599D6] hover:bg-[#1184BA] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap shadow-md shadow-slate-200/60"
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

            {isExporting && onCancelExport && (
              <button
                type="button"
                disabled={isStoppingExport}
                onClick={onCancelExport}
                className="h-10 px-3.5 rounded-xl border border-red-200 bg-red-50 hover:bg-rose-900/70 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>{isStoppingExport ? 'Stopping...' : 'Stop Export'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onDownloadSrt}
              className="h-10 px-3.5 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[#172033] hover:text-[#172033] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
              <span>Export SRT</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
