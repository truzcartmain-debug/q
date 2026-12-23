import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CampaignExtractedRule,
  CampaignProfile,
  CampaignRuleAspectKey,
  CampaignRuleConfidence,
  CampaignRuleGroup,
  VideoProject,
} from '../types';
import {
  CAMPAIGN_GROUP_LABELS,
  CAMPAIGN_GROUP_ORDER,
  createBlankCampaignProfile,
  sanitizeCampaignProfile,
  syncProfileFromExtractedRules,
} from '../lib/campaignRules';
import { apiFetch, safeParseJson } from '../lib/api';

interface CampaignProfileModalProps {
  open: boolean;
  initialProfile: CampaignProfile | null;
  availableProjects?: VideoProject[];
  currentProjectId?: string;
  onClose: () => void;
  onSave: (profile: CampaignProfile) => Promise<void> | void;
}

const ASPECT_BY_GROUP: Record<CampaignRuleGroup, CampaignRuleAspectKey> = {
  video: 'aspect_ratio',
  content: 'allowed_sources',
  platform: 'platform_requirements',
  hashtags: 'required_hashtags',
  restrictions: 'prohibited_content',
  submission: 'submission_requirements',
  other: 'additional_instructions',
};

function ConfidenceLabel({
  confidence,
  isUnclear,
}: {
  confidence: CampaignRuleConfidence;
  isUnclear?: boolean;
}) {
  if (isUnclear || confidence === 'unclear') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        <span>Unclear</span>
      </span>
    );
  }
  const cls =
    confidence === 'high'
      ? 'text-emerald-700'
      : confidence === 'low'
      ? 'text-[#718096]'
      : 'text-[#1599D6]';
  return (
    <span className={`text-[10px] font-medium capitalize ${cls}`}>
      {confidence} confidence
    </span>
  );
}

/**
 * Legacy helper so profiles edited from older versions (without extractedRules) still show editable rows cleanly.
 */
function buildRulesFromLegacyProfile(profile: CampaignProfile): CampaignExtractedRule[] {
  if (Array.isArray(profile.extractedRules) && profile.extractedRules.length > 0) {
    return profile.extractedRules.map((r) => ({ ...r }));
  }
  const out: CampaignExtractedRule[] = [];
  let idx = 1;
  if (profile.requiredAspectRatio !== 'any') {
    out.push({
      id: `leg_${idx++}`,
      group: 'video',
      aspectKey: 'aspect_ratio',
      name: 'Required Aspect Ratio',
      requirement: `Use ${profile.requiredAspectRatio} framing`,
      required: profile.aspectRatioRequired !== false,
      confidence: 'high',
      structuredValue: { aspectRatio: profile.requiredAspectRatio },
    });
  }
  if (profile.minDurationSec > 0 || profile.maxDurationSec > 0) {
    out.push({
      id: `leg_${idx++}`,
      group: 'video',
      aspectKey: 'clip_duration',
      name: 'Clip Duration',
      requirement: `Duration between ${profile.minDurationSec}s and ${profile.maxDurationSec || '∞'}s`,
      required: profile.durationRequired !== false,
      confidence: 'high',
      structuredValue: {
        minDurationSec: profile.minDurationSec,
        maxDurationSec: profile.maxDurationSec,
      },
    });
  }
  if (profile.minQuality !== 'any') {
    out.push({
      id: `leg_${idx++}`,
      group: 'video',
      aspectKey: 'resolution_quality',
      name: 'Minimum Resolution',
      requirement: `Export at least ${profile.minQuality}`,
      required: profile.minQualityRequired !== false,
      confidence: 'high',
      structuredValue: { minQuality: profile.minQuality },
    });
  }
  if (profile.allowedSources.length > 0) {
    out.push({
      id: `leg_${idx++}`,
      group: 'content',
      aspectKey: 'allowed_sources',
      name: 'Allowed Sources / Creators',
      requirement: `Only clip from: ${profile.allowedSources.join(', ')}`,
      required: profile.sourceRuleRequired !== false,
      confidence: 'high',
      structuredValue: { sources: profile.allowedSources },
    });
  }
  if (profile.requiredOnScreenText.length > 0) {
    out.push({
      id: `leg_${idx++}`,
      group: 'content',
      aspectKey: 'required_captions',
      name: 'Required Captions / Text',
      requirement: `Include on-screen text: ${profile.requiredOnScreenText.join(', ')}`,
      required: profile.requiredTextRequired !== false,
      confidence: 'high',
      structuredValue: { texts: profile.requiredOnScreenText },
    });
  }
  if (profile.requiredIntroText || profile.requiredOutroText) {
    out.push({
      id: `leg_${idx++}`,
      group: 'content',
      aspectKey: 'required_intro_outro',
      name: 'Required Intro / Outro',
      requirement: [
        profile.requiredIntroText ? `Intro: ${profile.requiredIntroText}` : '',
        profile.requiredOutroText ? `Outro: ${profile.requiredOutroText}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      required: profile.introRequired !== false || profile.outroRequired !== false,
      confidence: 'high',
      structuredValue: {
        introText: profile.requiredIntroText,
        outroText: profile.requiredOutroText,
      },
    });
  }
  if (profile.allowedPlatforms.length > 0) {
    out.push({
      id: `leg_${idx++}`,
      group: 'platform',
      aspectKey: 'platform_requirements',
      name: 'Allowed Platforms',
      requirement: `Publish to: ${profile.allowedPlatforms.join(', ')}`,
      required: profile.platformRuleRequired !== false,
      confidence: 'high',
      structuredValue: { platforms: profile.allowedPlatforms },
    });
  }
  if (profile.requiredHashtags.length > 0) {
    out.push({
      id: `leg_${idx++}`,
      group: 'hashtags',
      aspectKey: 'required_hashtags',
      name: 'Required Hashtags',
      requirement: profile.requiredHashtags.join(' '),
      required: profile.hashtagsRequired !== false,
      confidence: 'high',
      structuredValue: { hashtags: profile.requiredHashtags },
    });
  }
  if (profile.requiredMentions.length > 0) {
    out.push({
      id: `leg_${idx++}`,
      group: 'hashtags',
      aspectKey: 'required_mentions',
      name: 'Required Tags & Mentions',
      requirement: profile.requiredMentions.join(' '),
      required: profile.mentionsRequired !== false,
      confidence: 'high',
      structuredValue: { mentions: profile.requiredMentions },
    });
  }
  if (profile.prohibitedContent.length > 0) {
    out.push({
      id: `leg_${idx++}`,
      group: 'restrictions',
      aspectKey: 'prohibited_content',
      name: 'Prohibited Content',
      requirement: `Avoid: ${profile.prohibitedContent.join(', ')}`,
      required: profile.prohibitedContentRequired !== false,
      confidence: 'high',
      structuredValue: { prohibited: profile.prohibitedContent },
    });
  }
  if (profile.copyrightMusicRule !== 'none' || profile.copyrightMusicNotes) {
    out.push({
      id: `leg_${idx++}`,
      group: 'restrictions',
      aspectKey: 'copyright_music',
      name: 'Copyright & Music',
      requirement:
        profile.copyrightMusicNotes || `Music policy: ${profile.copyrightMusicRule}`,
      required: profile.musicRuleRequired !== false,
      confidence: 'high',
      structuredValue: {
        musicRule: profile.copyrightMusicRule,
        notes: profile.copyrightMusicNotes,
      },
    });
  }
  for (const c of profile.customInstructions) {
    out.push({
      id: `leg_${idx++}`,
      group: 'other',
      aspectKey: 'additional_instructions',
      name: 'Campaign Instruction',
      requirement: c.text,
      required: c.required,
      confidence: 'high',
    });
  }
  return out;
}

export function CampaignProfileModal({
  open,
  initialProfile,
  onClose,
  onSave,
}: CampaignProfileModalProps) {
  const [name, setName] = useState('');
  const [rawInstructions, setRawInstructions] = useState('');
  const [extractedRules, setExtractedRules] = useState<CampaignExtractedRule[]>([]);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeNote, setAnalyzeNote] = useState<string | null>(null);
  const [showOriginalText, setShowOriginalText] = useState(false);

  const [newRuleGroup, setNewRuleGroup] = useState<CampaignRuleGroup>('other');
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleRequired, setNewRuleRequired] = useState(true);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const base = initialProfile || createBlankCampaignProfile('');
    setName(initialProfile ? base.name : '');
    setRawInstructions(base.originalInstructionsRaw || '');
    const initialRules = initialProfile ? buildRulesFromLegacyProfile(base) : [];
    setExtractedRules(initialRules);
    setHasAnalyzed(Boolean(initialProfile && initialRules.length > 0));
    setAnalyzeNote(null);
    setShowOriginalText(false);
    setNewRuleGroup('other');
    setNewRuleText('');
    setNewRuleRequired(true);
    setFormError(null);
  }, [open, initialProfile]);

  if (!open) return null;

  const handleAnalyzeRules = async () => {
    const trimmedText = rawInstructions.trim();
    if (!trimmedText) {
      setFormError('Paste the campaign rules or description before clicking Analyze Rules.');
      return;
    }
    setAnalyzing(true);
    setFormError(null);
    setAnalyzeNote(null);
    try {
      const res = await apiFetch('/api/campaigns/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || 'Imported Campaign',
          instructionsRaw: trimmedText,
          instructions: trimmedText,
        }),
      });
      const data = await safeParseJson<{
        suggestedName?: string;
        extractedRules?: CampaignExtractedRule[];
        unclearCount?: number;
        summary?: string;
        error?: string;
      }>(res);
      if (!res.ok || !Array.isArray(data.extractedRules)) {
        throw new Error(data.error || 'Could not analyze campaign rules.');
      }
      if (!name.trim() && data.suggestedName) {
        setName(data.suggestedName);
      }
      setExtractedRules(data.extractedRules);
      setHasAnalyzed(true);
      setAnalyzeNote(
        data.summary ||
          `Extracted ${data.extractedRules.length} rules${
            data.unclearCount ? ` (${data.unclearCount} unclear items flagged)` : ''
          }. Review and adjust anything below before saving.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to analyze campaign rules.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpdateRule = (ruleId: string, patch: Partial<CampaignExtractedRule>) => {
    setExtractedRules((prev) =>
      prev.map((rule) => (rule.id === ruleId ? { ...rule, ...patch } : rule))
    );
  };

  const handleDeleteRule = (ruleId: string) => {
    setExtractedRules((prev) => prev.filter((rule) => rule.id !== ruleId));
  };

  const handleAddRule = () => {
    const trimmed = newRuleText.trim();
    if (!trimmed) return;
    const item: CampaignExtractedRule = {
      id: `manual_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      group: newRuleGroup,
      aspectKey: ASPECT_BY_GROUP[newRuleGroup] || 'additional_instructions',
      name: `${CAMPAIGN_GROUP_LABELS[newRuleGroup].title.replace(/^\d+\.\s*/, '')} Rule`,
      requirement: trimmed.slice(0, 500),
      required: newRuleRequired,
      confidence: 'high',
      isUnclear: false,
    };
    setExtractedRules((prev) => [...prev, item]);
    setNewRuleText('');
    setHasAnalyzed(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Campaign name is required.');
      return;
    }

    const pendingRule = newRuleText.trim();
    const finalRules = pendingRule
      ? [
          ...extractedRules,
          {
            id: `manual_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            group: newRuleGroup,
            aspectKey: ASPECT_BY_GROUP[newRuleGroup] || 'additional_instructions',
            name: `${CAMPAIGN_GROUP_LABELS[newRuleGroup].title.replace(/^\d+\.\s*/, '')} Rule`,
            requirement: pendingRule.slice(0, 500),
            required: newRuleRequired,
            confidence: 'high' as const,
            isUnclear: false,
          },
        ]
      : extractedRules;

    if (finalRules.length === 0 && rawInstructions.trim().length > 0 && !hasAnalyzed) {
      setFormError('Click "Analyze Rules" first so AI can extract the campaign rules for review.');
      return;
    }

    const now = new Date().toISOString();
    const base = initialProfile
      ? { ...initialProfile, name: trimmedName, updatedAt: now }
      : createBlankCampaignProfile(trimmedName);

    const synced = syncProfileFromExtractedRules({
      ...base,
      id: initialProfile?.id || base.id,
      name: trimmedName,
      originalInstructionsRaw: rawInstructions.trim(),
      extractedRules: finalRules,
      createdAt: initialProfile?.createdAt || now,
      updatedAt: now,
    });

    const sanitized = sanitizeCampaignProfile(synced);
    if (!sanitized) {
      setFormError('Unable to save campaign profile.');
      return;
    }

    setSaving(true);
    try {
      await onSave(sanitized);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed saving campaign profile.');
    } finally {
      setSaving(false);
    }
  };

  const unclearCount = extractedRules.filter((r) => r.isUnclear || r.confidence === 'unclear').length;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="campaign-profile-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border border-[#E3EAF1] bg-[#F5F8FC] text-[#172033] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E3EAF1] bg-[#FFFFFF] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[#1599D6] shrink-0" aria-hidden="true" />
            <div>
              <h2 id="campaign-profile-modal-title" className="text-sm font-semibold text-[#172033]">
                {initialProfile ? 'Edit Campaign Profile' : 'Import Campaign Rules'}
              </h2>
              <p className="text-[11px] text-[#718096]">
                Paste campaign instructions once — AI extracts structured rules for you to review.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close campaign profile editor"
            className="p-1.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] text-[#334155] hover:text-[#172033] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {formError}
            </div>
          )}

          {/* Simple Streamlined Campaign Import Form */}
          <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3.5 space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="cmp-name" className="block text-xs font-semibold text-[#172033]">
                Campaign Name
              </label>
              <input
                id="cmp-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Creator Clipping Bounty — November"
                className="w-full rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="cmp-raw-rules" className="block text-xs font-semibold text-[#172033]">
                  Paste Campaign Rules
                </label>
                {initialProfile && rawInstructions.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowOriginalText((v) => !v)}
                    className="text-[11px] font-medium text-[#1599D6] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileText className="w-3 h-3" aria-hidden="true" />
                    <span>{showOriginalText ? 'Hide Pasted Text' : 'Edit / View Pasted Text'}</span>
                  </button>
                )}
              </div>

              {(!initialProfile || !hasAnalyzed || showOriginalText || rawInstructions.trim().length === 0) && (
                <textarea
                  id="cmp-raw-rules"
                  rows={6}
                  value={rawInstructions}
                  onChange={(e) => setRawInstructions(e.target.value)}
                  placeholder={`Paste the full rules from Discord, Whop, or campaign brief...\nExample: "9:16 vertical, 15-45s, 1080p minimum. TikTok & Reels only. Must use #campaign and @creator. No profanity or copyrighted music."`}
                  className="w-full rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6] leading-relaxed"
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={analyzing || !rawInstructions.trim()}
                  onClick={() => void handleAnalyzeRules()}
                  className="h-9 px-4 rounded-xl bg-[#1599D6] hover:bg-[#1184BA] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {analyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{analyzing ? 'Analyzing Rules...' : 'Analyze Rules'}</span>
                </button>

                {!hasAnalyzed && (
                  <button
                    type="button"
                    onClick={() => setHasAnalyzed(true)}
                    className="text-[11px] text-[#718096] hover:text-[#172033] cursor-pointer"
                  >
                    Or add rules manually without AI
                  </button>
                )}
              </div>
            </div>

            {analyzeNote && (
              <div className="rounded-lg border border-[#B9E0F4] bg-[#E5F4FC] px-3 py-2 text-[11px] text-[#1599D6]">
                {analyzeNote}
              </div>
            )}
          </div>

          {/* Extracted Rules Review (7 Groups) */}
          {hasAnalyzed && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#172033] uppercase tracking-wider">
                    Extracted Rules Review ({extractedRules.length})
                  </h3>
                  <p className="text-[11px] text-[#718096]">
                    Edit wording, toggle Mandatory/Optional, clarify unclear points, or add missing rules.
                  </p>
                </div>
                {unclearCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{unclearCount} unclear item{unclearCount === 1 ? '' : 's'}</span>
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {CAMPAIGN_GROUP_ORDER.map((groupKey) => {
                  const groupMeta = CAMPAIGN_GROUP_LABELS[groupKey];
                  const rules = extractedRules.filter((r) => r.group === groupKey);
                  return (
                    <div
                      key={groupKey}
                      className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] overflow-hidden"
                    >
                      <div className="px-3 py-2 border-b border-[#E3EAF1] flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#172033]">{groupMeta.title}</span>
                        <span className="text-[10px] font-mono tabular-nums text-[#718096]">
                          {rules.length} {rules.length === 1 ? 'rule' : 'rules'}
                        </span>
                      </div>

                      {rules.length === 0 ? (
                        <p className="px-3 py-2 text-[11px] text-[#718096]">
                          No rules extracted in {groupMeta.title.replace(/^\d+\.\s*/, '')}.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#E3EAF1]">
                          {rules.map((rule) => (
                            <div key={rule.id} className="p-2.5 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <span className="font-semibold text-[#172033]">{rule.name}</span>
                                    <span className="text-slate-600">·</span>
                                    <ConfidenceLabel
                                      confidence={rule.confidence}
                                      isUnclear={rule.isUnclear}
                                    />
                                  </div>
                                  <input
                                    type="text"
                                    aria-label={`Edit rule: ${rule.name}`}
                                    value={rule.requirement}
                                    onChange={(e) =>
                                      handleUpdateRule(rule.id, {
                                        requirement: e.target.value,
                                      })
                                    }
                                    className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
                                  />
                                  {rule.sourceText && (
                                    <p className="text-[10px] text-[#718096] italic truncate">
                                      Source: &ldquo;{rule.sourceText}&rdquo;
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0 pt-5">
                                  {(rule.isUnclear || rule.confidence === 'unclear') && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateRule(rule.id, {
                                          isUnclear: false,
                                          confidence: 'medium',
                                        })
                                      }
                                      title="Mark as clarified"
                                      className="px-2 py-1 rounded text-[10px] font-semibold border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-500/25 cursor-pointer"
                                    >
                                      Clarified
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateRule(rule.id, { required: !rule.required })
                                    }
                                    className={`px-2 py-1 rounded text-[10px] font-semibold border cursor-pointer ${
                                      rule.required
                                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                                    }`}
                                  >
                                    {rule.required ? 'Mandatory' : 'Optional'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRule(rule.id)}
                                    aria-label={`Delete rule ${rule.name}`}
                                    className="p-1 text-[#718096] hover:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add Additional Rule */}
              <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 space-y-2">
                <span className="block text-xs font-semibold text-[#172033]">Add Rule</span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Rule group"
                    value={newRuleGroup}
                    onChange={(e) => setNewRuleGroup(e.target.value as CampaignRuleGroup)}
                    className="h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2 text-xs text-[#172033]"
                  >
                    {CAMPAIGN_GROUP_ORDER.map((gk) => (
                      <option key={gk} value={gk}>
                        {CAMPAIGN_GROUP_LABELS[gk].title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="New rule text"
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddRule();
                      }
                    }}
                    placeholder="Add missing rule..."
                    className="flex-1 min-w-[180px] h-8 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 text-xs text-[#172033] placeholder:text-[#8493A8]"
                  />
                  <label className="inline-flex items-center gap-1 text-[11px] text-[#334155] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={newRuleRequired}
                      onChange={(e) => setNewRuleRequired(e.target.checked)}
                      className="accent-[#1599D6]"
                    />
                    Mandatory
                  </label>
                  <button
                    type="button"
                    onClick={handleAddRule}
                    className="h-8 px-3 rounded-lg border border-[#E3EAF1] bg-[#F0F5FA] hover:border-[#1599D6] text-xs font-semibold text-[#172033] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Preserved Original Text Accordion (when editing) */}
          {rawInstructions.trim().length > 0 && initialProfile && hasAnalyzed && !showOriginalText && (
            <button
              type="button"
              onClick={() => setShowOriginalText(true)}
              className="text-[11px] text-[#718096] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              <span>View original pasted instructions ({rawInstructions.trim().length} chars)</span>
            </button>
          )}
          {showOriginalText && initialProfile && (
            <button
              type="button"
              onClick={() => setShowOriginalText(false)}
              className="text-[11px] text-[#1599D6] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Collapse original pasted instructions</span>
            </button>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3EAF1]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] text-xs font-medium text-[#334155] hover:text-[#172033] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || analyzing}
              className="px-5 py-2 rounded-xl bg-[#1599D6] hover:bg-[#1184BA] text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : initialProfile ? 'Save Campaign Profile' : 'Save Campaign Rules'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
