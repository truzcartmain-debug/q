import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  CampaignComplianceReport,
  CampaignPlatform,
  CampaignProfile,
  CampaignRuleCheckItem,
  CampaignRuleStatus,
  CampaignSuggestedFix,
  ClipCandidate,
  ExportQuality,
  VideoProject,
} from '../types';
import {
  CAMPAIGN_GROUP_LABELS,
  CAMPAIGN_GROUP_ORDER,
  CAMPAIGN_PLATFORM_LABELS,
  buildCampaignFixPatch,
} from '../lib/campaignRules';

interface CampaignRulesPanelProps {
  project: VideoProject;
  allProjects: VideoProject[];
  clip: ClipCandidate;
  exportQuality: ExportQuality;
  campaigns: CampaignProfile[];
  activeCampaign: CampaignProfile | null;
  report: CampaignComplianceReport | null;
  isRunningAiCheck: boolean;
  aiCheckError: string | null;
  onSelectCampaign: (campaignId: string | null) => void;
  onOpenNewCampaign: () => void;
  onOpenEditCampaign: (profile: CampaignProfile) => void;
  onDuplicateCampaign: (profile: CampaignProfile) => void;
  onDeleteCampaign: (campaignId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  onExportQualityChange: (quality: ExportQuality) => void;
  onRunAiCheck: () => void;
}

const PLATFORM_OPTIONS: CampaignPlatform[] = ['tiktok', 'instagram', 'youtube'];

function RuleStatusIndicator({ status }: { status: CampaignRuleStatus }) {
  if (status === 'passed') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Passed</span>
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Warning</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 shrink-0">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Failed</span>
      </span>
    );
  }
  if (status === 'unclear') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Unclear</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#718096] shrink-0">
      <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      <span>Not Checked</span>
    </span>
  );
}

export function CampaignRulesPanel({
  project,
  allProjects,
  clip,
  campaigns,
  activeCampaign,
  report,
  isRunningAiCheck,
  aiCheckError,
  onSelectCampaign,
  onOpenNewCampaign,
  onOpenEditCampaign,
  onDuplicateCampaign,
  onDeleteCampaign,
  onUpdateClip,
  onExportQualityChange,
  onRunAiCheck,
}: CampaignRulesPanelProps) {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [pendingConfirmFix, setPendingConfirmFix] = useState<{
    ruleId: string;
    fix: CampaignSuggestedFix;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [fixFeedback, setFixFeedback] = useState<string | null>(null);
  const [showOriginalInstructions, setShowOriginalInstructions] = useState(false);

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  const applySuggestedFix = (fix: CampaignSuggestedFix) => {
    if (!activeCampaign) return;
    const res = buildCampaignFixPatch({
      fixKind: fix.kind,
      profile: activeCampaign,
      project,
      clip,
      allProjects,
    });
    if (res.clipPatch && Object.keys(res.clipPatch).length > 0) {
      onUpdateClip(clip.id, res.clipPatch);
    }
    if (res.nextExportQuality) {
      onExportQualityChange(res.nextExportQuality);
    }
    setPendingConfirmFix(null);
    setFixFeedback(res.summary);
    window.setTimeout(() => setFixFeedback(null), 3500);
  };

  const handleRequestFix = (rule: CampaignRuleCheckItem) => {
    if (!rule.suggestedFix) return;
    if (rule.suggestedFix.significant) {
      setPendingConfirmFix({ ruleId: rule.id, fix: rule.suggestedFix });
    } else {
      applySuggestedFix(rule.suggestedFix);
    }
  };

  const setManualMark = (ruleId: string, status: CampaignRuleStatus | null) => {
    const nextMarks = { ...(clip.campaignManualRuleMarks || {}) };
    if (!status || status === 'not_checked') {
      delete nextMarks[ruleId];
    } else {
      nextMarks[ruleId] = status;
    }
    onUpdateClip(clip.id, { campaignManualRuleMarks: nextMarks });
  };

  return (
    <div className="rounded-2xl border border-[#E3EAF1] bg-[#FFFFFF] p-3.5 space-y-3.5">
      {/* Header + Campaign Profile Management */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#1599D6]" aria-hidden="true" />
            <span>Campaign Rules</span>
          </h2>
          <p className="text-[11px] text-[#718096]">
            Attach a campaign profile independently of your creative preset.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewCampaign}
          className="h-8 px-3 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New Campaign</span>
        </button>
      </div>

      {/* Campaign Selector & Actions */}
      <div className="flex flex-wrap items-center gap-1.5">
        <label htmlFor="campaign-profile-select" className="sr-only">
          Active Campaign Profile
        </label>
        <select
          id="campaign-profile-select"
          value={activeCampaign?.id || ''}
          onChange={(e) => {
            setConfirmDeleteId(null);
            setPendingConfirmFix(null);
            onSelectCampaign(e.target.value || null);
          }}
          className="flex-1 min-w-[180px] h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
        >
          <option value="">No Campaign Attached (Personal Edit)</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {activeCampaign && (
          <>
            <button
              type="button"
              onClick={() => onOpenEditCampaign(activeCampaign)}
              title="Edit campaign rules"
              aria-label={`Edit campaign ${activeCampaign.name}`}
              className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-xs font-medium text-[#172033] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => onDuplicateCampaign(activeCampaign)}
              title="Duplicate campaign profile"
              aria-label={`Duplicate campaign ${activeCampaign.name}`}
              className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-xs font-medium text-[#172033] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteId(activeCampaign.id)}
              title="Delete campaign profile"
              aria-label={`Delete campaign ${activeCampaign.name}`}
              className="h-8 px-2 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-red-500/50 text-[#718096] hover:text-red-800 inline-flex items-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* Inline Delete Confirmation */}
      {confirmDeleteId && activeCampaign?.id === confirmDeleteId && (
        <div
          role="alertdialog"
          aria-label="Confirm delete campaign profile"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="text-red-700">
            Delete campaign profile &ldquo;{activeCampaign.name}&rdquo;?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmDeleteId(null)}
              className="h-7 px-2.5 rounded-md border border-[#E3EAF1] bg-[#FFFFFF] text-[#172033] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteCampaign(activeCampaign.id);
                setConfirmDeleteId(null);
              }}
              className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Empty State when no campaign attached */}
      {!activeCampaign || !report ? (
        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-4 text-center space-y-2.5">
          <p className="text-xs font-semibold text-[#172033]">
            {campaigns.length === 0
              ? 'No campaign profiles saved yet'
              : 'Select a campaign profile to check clip compliance'}
          </p>
          <p className="text-[11px] text-[#718096] max-w-md mx-auto">
            Track required aspect ratios, duration windows, hashtags, mentions, intros/outros,
            and restricted content alongside any creative preset.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenNewCampaign}
              className="h-8 px-3.5 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Campaign Profile</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Compliance Metric Summary + AI Check Button */}
          <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
                <span className="text-[#334155]">
                  Total <strong className="text-[#172033]">{report.counts.total}</strong>
                </span>
                <span className="text-emerald-700">
                  Passed <strong>{report.counts.passed}</strong>
                </span>
                <span className="text-red-700">
                  Failed <strong>{report.counts.failed}</strong>
                </span>
                <span className="text-amber-700">
                  Warnings <strong>{report.counts.warnings}</strong>
                </span>
                {report.counts.unclear > 0 && (
                  <span className="text-amber-700">
                    Unclear <strong>{report.counts.unclear}</strong>
                  </span>
                )}
                <span className="text-[#718096]">
                  Not Checked <strong>{report.counts.notChecked}</strong>
                </span>
              </div>

              {(activeCampaign.prohibitedContent.length > 0 ||
                activeCampaign.customInstructions.length > 0 ||
                (activeCampaign.extractedRules?.length ?? 0) > 0) && (
                <button
                  type="button"
                  disabled={isRunningAiCheck}
                  onClick={onRunAiCheck}
                  className="h-7 px-2.5 rounded-lg border border-[#B9E0F4] bg-[#E5F4FC] hover:bg-[#D4ECFA] text-[#1599D6] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isRunningAiCheck ? (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>{isRunningAiCheck ? 'Checking...' : 'Run AI Content Check'}</span>
                </button>
              )}
            </div>

            {aiCheckError && (
              <p role="alert" className="text-[11px] text-red-700">
                {aiCheckError}
              </p>
            )}

            <p className="text-[10px] text-[#718096] leading-snug">{report.disclaimer}</p>

            {activeCampaign.originalInstructionsRaw && (
              <div className="pt-1 border-t border-[#E3EAF1]">
                <button
                  type="button"
                  onClick={() => setShowOriginalInstructions((v) => !v)}
                  className="text-[11px] font-medium text-[#1599D6] hover:text-[#172033] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {showOriginalInstructions
                      ? 'Hide Original Campaign Instructions'
                      : 'View Original Campaign Instructions'}
                  </span>
                </button>
                {showOriginalInstructions && (
                  <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-2.5 text-[11px] text-[#334155] font-sans leading-relaxed">
                    {activeCampaign.originalInstructionsRaw}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* Target Export Platform & Post Caption Quick Inputs */}
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#172033]">Target Export Platform</span>
              <div className="flex items-center gap-1">
                {PLATFORM_OPTIONS.map((p) => {
                  const active = clip.targetPlatform === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onUpdateClip(clip.id, {
                          targetPlatform: active ? undefined : p,
                        })
                      }
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#1599D6] border-[#1599D6] text-white'
                          : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:text-[#172033]'
                      }`}
                    >
                      {CAMPAIGN_PLATFORM_LABELS[p]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="cmp-clip-post-caption"
                className="block text-[11px] font-medium text-[#334155]"
              >
                Post Caption / Description (checked for hashtags &amp; mentions)
              </label>
              <textarea
                id="cmp-clip-post-caption"
                rows={2}
                value={clip.socialCaption || ''}
                onChange={(e) => onUpdateClip(clip.id, { socialCaption: e.target.value })}
                placeholder="Write post description with required #hashtags and @mentions..."
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
              />
            </div>
          </div>

          {fixFeedback && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700"
            >
              {fixFeedback}
            </div>
          )}

          {/* Significant Fix Confirmation Gate */}
          {pendingConfirmFix && (
            <div
              role="alertdialog"
              aria-labelledby="cmp-confirm-fix-heading"
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 id="cmp-confirm-fix-heading" className="text-xs font-semibold text-[#172033]">
                    Confirm Clip Change
                  </h3>
                  <p className="text-[11px] text-amber-200/90">
                    {pendingConfirmFix.fix.confirmMessage}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingConfirmFix(null)}
                  className="h-7 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] text-xs font-medium text-[#172033] cursor-pointer"
                >
                  Keep Current
                </button>
                <button
                  type="button"
                  onClick={() => applySuggestedFix(pendingConfirmFix.fix)}
                  className="h-7 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Confirm &amp; Apply
                </button>
              </div>
            </div>
          )}

          {/* 6 Grouped Campaign Rule Sections */}
          <div className="space-y-2 max-h-[470px] overflow-y-auto pr-0.5">
            {CAMPAIGN_GROUP_ORDER.map((groupKey) => {
              const groupRules = report.rules.filter((r) => r.group === groupKey);
              const groupInfo = CAMPAIGN_GROUP_LABELS[groupKey];
              const isCollapsed = Boolean(collapsedGroups[groupKey]);
              const groupFailed = groupRules.filter((r) => r.status === 'failed').length;
              const groupPassed = groupRules.filter((r) => r.status === 'passed').length;

              return (
                <div
                  key={groupKey}
                  className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroup(groupKey)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#FFFFFF] cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 text-[#718096] shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#718096] shrink-0" aria-hidden="true" />
                      )}
                      <span className="text-xs font-semibold text-[#172033] truncate">
                        {groupInfo.title}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-[#718096] shrink-0">
                      {groupRules.length === 0
                        ? 'None set'
                        : groupFailed > 0
                        ? `${groupFailed} failed · ${groupPassed}/${groupRules.length} passed`
                        : `${groupPassed}/${groupRules.length} passed`}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="border-t border-[#E3EAF1] divide-y divide-[#E3EAF1]">
                      {groupRules.length === 0 ? (
                        <p className="px-3 py-2 text-[11px] text-[#718096]">
                          No rules configured in {groupInfo.title.replace(/^\d+\.\s*/, '')}.
                        </p>
                      ) : (
                        groupRules.map((rule) => (
                          <div key={rule.id} className="px-3 py-2.5 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <span className="font-semibold text-[#172033]">{rule.name}</span>
                                  <span aria-hidden="true" className="text-slate-600">
                                    ·
                                  </span>
                                  <span
                                    className={`text-[11px] font-medium ${
                                      rule.required ? 'text-amber-700' : 'text-[#718096]'
                                    }`}
                                  >
                                    {rule.required ? 'Required' : 'Optional'}
                                  </span>
                                  {rule.aiAssisted && (
                                    <>
                                      <span aria-hidden="true" className="text-slate-600">
                                        ·
                                      </span>
                                      <span className="text-[10px] text-[#1599D6]">
                                        AI-assisted
                                      </span>
                                    </>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#334155] mt-0.5">
                                  {rule.description}
                                </p>
                              </div>

                              <RuleStatusIndicator status={rule.status} />
                            </div>

                            <p className="text-[11px] text-[#718096] leading-snug">{rule.detail}</p>

                            {(rule.suggestedFix || rule.manualConfirmable) && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                {rule.suggestedFix ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRequestFix(rule)}
                                    className="h-7 px-2.5 rounded-md bg-[#1599D6] hover:bg-[#1184BA] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Wrench className="w-3 h-3" aria-hidden="true" />
                                    <span>{rule.suggestedFix.label}</span>
                                  </button>
                                ) : (
                                  <span />
                                )}

                                {rule.manualConfirmable && (
                                  <div className="flex items-center gap-1 text-[10px]">
                                    <button
                                      type="button"
                                      onClick={() => setManualMark(rule.id, 'passed')}
                                      className={`px-2 py-0.5 rounded border cursor-pointer ${
                                        clip.campaignManualRuleMarks?.[rule.id] === 'passed'
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 font-semibold'
                                          : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:text-[#172033]'
                                      }`}
                                    >
                                      Mark Passed
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setManualMark(rule.id, 'failed')}
                                      className={`px-2 py-0.5 rounded border cursor-pointer ${
                                        clip.campaignManualRuleMarks?.[rule.id] === 'failed'
                                          ? 'bg-red-50 border-red-200 text-red-700 font-semibold'
                                          : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:text-[#172033]'
                                      }`}
                                    >
                                      Flag Issue
                                    </button>
                                    {clip.campaignManualRuleMarks?.[rule.id] && (
                                      <button
                                        type="button"
                                        onClick={() => setManualMark(rule.id, null)}
                                        className="px-1.5 py-0.5 text-[#718096] hover:text-[#172033] cursor-pointer"
                                      >
                                        Reset
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
