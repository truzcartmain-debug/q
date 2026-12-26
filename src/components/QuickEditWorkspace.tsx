import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Download,
  Eye,
  Film,
  Gamepad2,
  Globe,
  Loader2,
  Mic2,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Type,
  Undo2,
  Upload,
  UserSquare2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AiRewriteOption,
  AiRewritePlatform,
  AiRewriteTone,
  AspectRatio,
  CampaignAiCheckResult,
  CampaignProfile,
  CaptionAnimation,
  CaptionPosition,
  CaptionSize,
  CaptionStyle,
  ClipCandidate,
  CropMode,
  EndingEffect,
  ExportQuality,
  ExportRecord,
  OnScreenTextAiMode,
  OnScreenTextItem,
  OnScreenTextPosition,
  OnScreenTextStyle,
  SavedClipPreset,
  SavedSignatureAsset,
  SignatureConfig,
  SplitDirection,
  SplitFacecamCandidate,
  SplitFacecamKeyframe,
  StudioContentType,
  SubtitleLanguage,
  VideoMode,
  VideoProject,
} from '../types';
import { ClipPlayer } from './ClipPlayer';
import { StudioExportModal } from './studio/StudioExportModal';
import { CampaignRulesPanel } from './CampaignRulesPanel';
import { CampaignProfileModal } from './CampaignProfileModal';
import { FacecamSelectorModal } from './FacecamSelectorModal';
import { EffectLayersPanel } from './EffectLayersPanel';
import { SignaturePanel } from './SignaturePanel';
import { BatchExportModal } from './BatchExportModal';
import {
  formatHookLinesFromText,
  resolveGamingHookBannerConfig,
} from '../lib/gamingHookBanner';
import { buildNormalizedSocialContent } from '../lib/aiEditingQuality';
import { formatSocialCaptionWithHashtags } from '../lib/captionPhrase';
import { InlineTitleDescriptionBox } from './InlineTitleDescriptionBox';
import { apiFetch, safeParseJson } from '../lib/api';
import {
  duplicateCampaignProfile,
  evaluateCampaignCompliance,
} from '../lib/campaignRules';
import { downloadSrtFile, formatDurationLabel, formatTimecode } from '../utils/format';
import { downloadExportFile, isAbortError, triggerAnchorDownload } from '../lib/download';
import {
  DEFAULT_QUICK_CONTROLS_SCHEMA,
  QUICK_EDIT_CAPTION_COLORS,
  QUICK_EDIT_PRESETS,
  RELATABLE_ON_SCREEN_TEXT_PRESET_ID,
  SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID,
  type QuickEditControlKey,
  type QuickEditPreset,
  type QuickEditSectionKey,
  applyCaptionAccentColorToClip,
  applyQuickEditPresetToClip,
  createBaselineOriginalClip,
  getClipEffectIntensity,
  getQuickEditPresetById,
  hasManualEditsSincePreset,
  resetClipToPresetDefaults,
  scaleClipEffectIntensity,
} from '../lib/quickEditPresets';

interface QuickEditWorkspaceProps {
  project: VideoProject;
  allProjects?: VideoProject[];
  campaigns?: CampaignProfile[];
  onSaveCampaign?: (profile: CampaignProfile) => Promise<CampaignProfile | null> | void;
  onDeleteCampaign?: (campaignId: string) => Promise<void> | void;
  onSelectProjectCampaign?: (projectId: string, campaignProfileId: string | null) => Promise<void> | void;
  savedPresets?: SavedClipPreset[];
  savedSignatures?: SavedSignatureAsset[];
  onSaveSignature?: (asset: SavedSignatureAsset) => void;
  onDeleteSavedSignature?: (id: string) => void;
  onApplySignatureToAll?: (sig: SignatureConfig) => void;
  onSavePreset?: (
    name: string,
    clip: ClipCandidate,
    mode: VideoMode
  ) => Promise<SavedClipPreset | null>;
  onImportPresets?: (
    rawPayload: unknown,
    fallbackName?: string,
    opts?: { applyToClipId?: string }
  ) => Promise<{ imported: SavedClipPreset[]; error?: string }>;
  onApplySavedPresetToClip?: (clipId: string, preset: SavedClipPreset) => void;
  onDeletePreset?: (presetId: string) => void;
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  onGenerateOnScreenText?: (
    clip: ClipCandidate,
    mode: OnScreenTextAiMode,
    customPrompt: string,
    opts?: {
      preserveExistingOverlayStyle?: boolean;
      projectId?: string;
      language?: SubtitleLanguage;
    }
  ) => Promise<OnScreenTextItem[] | null>;
  onAiRewriteClip?: (
    clip: ClipCandidate,
    tone: AiRewriteTone,
    options?: {
      platform?: AiRewritePlatform;
      language?: SubtitleLanguage;
      includeHashtags?: boolean;
      customFocus?: string;
      projectId?: string;
    }
  ) => Promise<AiRewriteOption[]>;
  canUndo: boolean;
  onUndo?: () => void;
  currentTime: number;
  onTimeUpdate: (t: number) => void;
  seekRequest?: { time: number; seq: number } | null;
  onSeekTo?: (time: number) => void;
  onExportClip: (
    clip: ClipCandidate,
    quality: ExportQuality,
    onStage?: (stage: string) => void
  ) => Promise<ExportRecord | null>;
  onCancelExport?: () => Promise<void> | void;
  exportsForProject: ExportRecord[];
  onOpenAdvancedStudio: () => void;
  onBackToLibrary: () => void;
  onRemoveFromQuickEdit?: () => void;
}

const SPLIT_DIRECTION_OPTIONS: Array<{ id: SplitDirection; label: string }> = [
  { id: 'top-bottom', label: 'Cam Top' },
  { id: 'bottom-top', label: 'Cam Bottom' },
  { id: 'left-right', label: 'Cam Left' },
  { id: 'right-left', label: 'Cam Right' },
  { id: 'circle', label: 'Cam Circle' },
];

const FACECAM_BORDER_SWATCHES = ['#ffffff', '#8b5cf6', '#facc15', '#38bdf8', '#f43f5e'];

const CONTENT_TYPE_OPTIONS: Array<{
  id: StudioContentType;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'gaming', label: 'Gaming', icon: Gamepad2 },
  { id: 'podcast', label: 'Podcast', icon: Mic2 },
  { id: 'talking-head', label: 'Talking Head', icon: UserSquare2 },
  { id: 'general', label: 'General', icon: SlidersHorizontal },
];

const CAPTION_STYLE_OPTIONS: Array<{ id: CaptionStyle; label: string }> = [
  { id: 'clean', label: 'Clean' },
  { id: 'hormozi', label: 'Dynamic Bold' },
  { id: 'speed-viral', label: 'Speed Viral' },
  { id: 'reaction-pop', label: 'Meme Pop' },
  { id: 'serif', label: 'Editorial Serif' },
  { id: 'neon', label: 'Neon Outline' },
  { id: 'ae-white-halo', label: 'White Halo' },
  { id: 'ae-crimson-halo', label: 'Crimson Halo' },
];

const CAPTION_ANIMATION_OPTIONS: Array<{ id: CaptionAnimation; label: string }> = [
  { id: 'none', label: 'Static' },
  { id: 'fade-in', label: 'Fade In' },
  { id: 'pop', label: 'Pop' },
  { id: 'word-pop', label: 'Word Pop' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'zoom-slam', label: 'Zoom Slam' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'blur-slam', label: 'Blur Slam' },
];

const ENDING_TRANSITION_OPTIONS: Array<{ id: EndingEffect; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'tbc', label: 'To Be Continued' },
  { id: 'wasted', label: 'Wasted Fade' },
  { id: 'busted', label: 'Busted Freeze' },
  { id: 'skull', label: 'Phonk Skull' },
];

function PresetThumbnailPreview({ preset }: { preset: QuickEditPreset }) {
  const v = preset.visualPreview;
  return (
    <div
      style={{ background: v.bgGradient }}
      className="relative w-[58px] h-[96px] shrink-0 rounded-lg border border-[#E3EAF1] overflow-hidden flex flex-col justify-between p-1.5 select-none"
      aria-hidden="true"
    >
      {/* Top hook bar or clean frame top */}
      {v.showHookBar ? (
        <div
          style={{ backgroundColor: v.hookBarBg || '#FFFFFF', color: v.hookBarTextHex || '#090812' }}
          className="w-full rounded-[3px] px-1 py-0.5 text-[5.5px] font-extrabold leading-[1.15] text-center line-clamp-2 tracking-tight"
        >
          {v.hookBarText || 'POV'}
        </div>
      ) : (
        <div className="flex items-center justify-between text-[7px] font-mono text-slate-400/80">
          <span>9:16</span>
          {v.zoomBadge && <span className="text-amber-700 font-semibold">{v.zoomBadge}</span>}
        </div>
      )}

      {/* Center stylized subject silhouette / framing guide */}
      <div className="flex-1 flex items-center justify-center">
        <div
          className={`w-7 h-7 rounded-full border ${
            v.minimalFrame ? 'border-slate-500/30 bg-slate-500/10' : 'border-[#E3EAF1] bg-[#F5F8FC]'
          } flex items-center justify-center`}
        >
          <span
            className="w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: v.accentHex, opacity: 0.85 }}
          />
        </div>
      </div>

      {/* Bottom stylized caption preview */}
      <div className="text-center space-y-[1px] pb-0.5">
        <p
          style={{ color: v.captionTextHex }}
          className={`leading-[1.05] truncate ${
            v.wordByWord ? 'text-[7px] font-black tracking-wide' : 'text-[6.5px] font-bold'
          }`}
        >
          {v.captionLine1}
        </p>
        {v.captionLine2 && (
          <p
            style={{ color: v.captionHighlightHex }}
            className={`leading-[1.05] truncate ${
              v.wordByWord ? 'text-[7.5px] font-black' : 'text-[6.5px] font-bold'
            }`}
          >
            {v.captionLine2}
          </p>
        )}
      </div>
    </div>
  );
}

export function QuickEditWorkspace({
  project,
  allProjects = [],
  campaigns = [],
  onSaveCampaign,
  onDeleteCampaign,
  onSelectProjectCampaign,
  savedPresets = [],
  savedSignatures = [],
  onSaveSignature,
  onDeleteSavedSignature,
  onApplySignatureToAll,
  onSavePreset,
  onImportPresets,
  onApplySavedPresetToClip,
  onDeletePreset,
  selectedClipId,
  onSelectClip,
  onUpdateClip,
  onGenerateOnScreenText,
  onAiRewriteClip,
  canUndo,
  onUndo,
  currentTime,
  onTimeUpdate,
  seekRequest,
  onSeekTo,
  onExportClip,
  onCancelExport,
  exportsForProject,
  onOpenAdvancedStudio,
  onBackToLibrary,
  onRemoveFromQuickEdit,
}: QuickEditWorkspaceProps) {
  const activeClip =
    project.clips.find((c) => c.id === selectedClipId) || project.clips[0] || null;

  const [moreExpanded, setMoreExpanded] = useState(false);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignProfile | null>(null);
  const [isRunningAiCheck, setIsRunningAiCheck] = useState(false);
  const [aiCheckError, setAiCheckError] = useState<string | null>(null);

  const [facecamModalOpen, setFacecamModalOpen] = useState(false);
  const [detectingFacecam, setDetectingFacecam] = useState(false);
  const [selectedBatchClipIds, setSelectedBatchClipIds] = useState<string[]>([]);
  const [batchExportOpen, setBatchExportOpen] = useState(false);
  const [facecamDetectError, setFacecamDetectError] = useState<string | null>(null);

  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [presetActionMsg, setPresetActionMsg] = useState<string | null>(null);
  const [presetImportError, setPresetImportError] = useState<string | null>(null);
  const [isGeneratingRelatable, setIsGeneratingRelatable] = useState(false);
  const [relatableTonePrompt, setRelatableTonePrompt] = useState('');
  const [relatableLanguage, setRelatableLanguage] = useState<SubtitleLanguage>(
    activeClip?.subtitleLanguage || 'auto'
  );
  const [relatableGenError, setRelatableGenError] = useState<string | null>(null);
  const [alsoGenTitleDesc, setAlsoGenTitleDesc] = useState(false);
  const [isGeneratingQeTitleDesc, setIsGeneratingQeTitleDesc] = useState(false);
  const [qeTitleDescOptionsByClip, setQeTitleDescOptionsByClip] = useState<
    Record<string, AiRewriteOption[]>
  >({});
  const [qeTitleDescError, setQeTitleDescError] = useState<string | null>(null);
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);
  const campaignSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRelatableGenError(null);
    setQeTitleDescError(null);
    setRelatableLanguage(activeClip?.subtitleLanguage || 'auto');
  }, [activeClip?.id, activeClip?.subtitleLanguage]);

  const [contentType, setContentType] = useState<StudioContentType>(
    activeClip?.contentType ||
      (project.videoMode === 'gaming-hook'
        ? 'gaming'
        : project.videoMode === 'streamer'
        ? 'gaming'
        : 'general')
  );
  const [previewMode, setPreviewMode] = useState<'after' | 'before'>('after');
  const [previewPresetId, setPreviewPresetId] = useState<string | null>(null);
  const [pendingOverwritePreset, setPendingOverwritePreset] = useState<QuickEditPreset | null>(null);
  const [activeControlSection, setActiveControlSection] = useState<QuickEditSectionKey>('captions');
  const [showAllControls, setShowAllControls] = useState(false);

  // Export modal state (reuses StudioExportModal + existing /api/videos/:id/export pipeline)
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportQuality, setExportQuality] = useState<ExportQuality>('1080p');
  const [isExporting, setIsExporting] = useState(false);
  const [isStoppingExport, setIsStoppingExport] = useState(false);
  const [exportStage, setExportStage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastExported, setLastExported] = useState<{
    record: ExportRecord;
    clipId: string;
  } | null>(null);
  const [isDownloadingExport, setIsDownloadingExport] = useState(false);
  const [downloadProgressPct, setDownloadProgressPct] = useState<number | null>(null);

  // Store last enabled caption style per clip so toggling Captions OFF/ON remembers the style
  const lastCaptionStyleRef = useRef<Record<string, CaptionStyle>>({});
  const downloadAbortRef = useRef<AbortController | null>(null);
  if (activeClip && activeClip.captionStyle !== 'none') {
    lastCaptionStyleRef.current[activeClip.id] = activeClip.captionStyle;
  }

  const appliedPreset = useMemo(
    () => getQuickEditPresetById(activeClip?.quickEditPresetId),
    [activeClip?.quickEditPresetId]
  );

  const previewPreset = useMemo(
    () => getQuickEditPresetById(previewPresetId),
    [previewPresetId]
  );

  const controlSchemaPreset = useMemo(
    () => previewPreset || appliedPreset || QUICK_EDIT_PRESETS[0] || null,
    [previewPreset, appliedPreset]
  );

  const isEditedFromAppliedPreset = useMemo(() => {
    if (!activeClip || !appliedPreset) return false;
    return hasManualEditsSincePreset(activeClip, appliedPreset);
  }, [activeClip, appliedPreset]);

  const activeCampaign = useMemo(() => {
    if (!project.campaignProfileId) return null;
    return campaigns.find((c) => c.id === project.campaignProfileId) || null;
  }, [campaigns, project.campaignProfileId]);

  const campaignCompliance = useMemo(() => {
    if (!activeCampaign || !activeClip) return null;
    return evaluateCampaignCompliance({
      profile: activeCampaign,
      project,
      clip: activeClip,
      exportQuality,
      allProjects,
    });
  }, [activeCampaign, project, activeClip, exportQuality, allProjects]);

  const handleSaveCampaignProfile = async (profile: CampaignProfile) => {
    const wasNew = !editingCampaign;
    const saved = await onSaveCampaign?.(profile);
    const savedId = (saved && typeof saved === 'object' ? saved.id : null) || profile.id;
    if (wasNew || !project.campaignProfileId) {
      await onSelectProjectCampaign?.(project.id, savedId);
    }
    setEditingCampaign(null);
    setCampaignModalOpen(false);
    setMoreExpanded(true);
  };

  const handleDuplicateCampaignProfile = async (profile: CampaignProfile) => {
    const copy = duplicateCampaignProfile(profile);
    const saved = await onSaveCampaign?.(copy);
    const savedId = (saved && typeof saved === 'object' ? saved.id : null) || copy.id;
    await onSelectProjectCampaign?.(project.id, savedId);
  };

  const handleRunAiCampaignCheck = async () => {
    if (!activeCampaign || !activeClip || isRunningAiCheck) return;
    setIsRunningAiCheck(true);
    setAiCheckError(null);
    try {
      const res = await apiFetch(
        `/api/videos/${project.id}/clips/${activeClip.id}/campaign-check`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profile: activeCampaign,
            clip: activeClip,
          }),
        }
      );
      const data = await safeParseJson<{ result?: CampaignAiCheckResult; error?: string }>(res);
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Could not run AI campaign check.');
      }
      onUpdateClip(activeClip.id, { campaignAiCheck: data.result });
    } catch (err) {
      setAiCheckError(err instanceof Error ? err.message : 'Could not run AI campaign check.');
    } finally {
      setIsRunningAiCheck(false);
    }
  };

  const handleRunAutoDetectFacecam = async (targetClip?: ClipCandidate) => {
    const c = targetClip || activeClip;
    if (!c || detectingFacecam) return;
    setDetectingFacecam(true);
    setFacecamDetectError(null);
    try {
      const res = await apiFetch(
        `/api/videos/${encodeURIComponent(project.id)}/clips/${encodeURIComponent(c.id)}/detect-facecam`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clip: c,
            aspectRatio: c.aspectRatio,
            splitDirection: c.splitDirection || 'top-bottom',
            splitRatio: c.splitRatio ?? 0.38,
            splitSpacing: c.splitSpacing ?? 6,
            facecamSize: c.facecamSize ?? 1,
          }),
        }
      );
      const data = await safeParseJson<{
        detected?: boolean;
        uncertain?: boolean;
        confidence?: 'high' | 'medium' | 'low';
        warning?: string;
        candidates?: SplitFacecamCandidate[];
        keyframes?: SplitFacecamKeyframe[];
        recommendedRegion?: ClipCandidate['splitTopCrop'];
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to detect facecam region.');
      }
      if (data.detected && data.recommendedRegion) {
        onUpdateClip(c.id, {
          cropMode: 'split',
          aspectRatio: '9:16',
          splitTopCrop: data.recommendedRegion,
          facecamCandidates: data.candidates || [],
          facecamKeyframes: data.keyframes && data.keyframes.length > 0 ? data.keyframes : c.facecamKeyframes,
          facecamAutoDetected: true,
          facecamManualOverride: false,
          facecamDetectionStatus: data.uncertain ? 'uncertain' : 'detected',
          facecamDetectionWarning: data.warning || undefined,
          facecamDetectionConfidence: data.confidence,
        });
      } else {
        onUpdateClip(c.id, {
          cropMode: 'split',
          aspectRatio: '9:16',
          facecamCandidates: data.candidates || [],
          facecamAutoDetected: false,
          facecamDetectionStatus: data.uncertain ? 'uncertain' : 'failed',
          facecamDetectionWarning:
            data.warning ||
            'Could not reliably detect a streamer webcam box. Use Select Facecam Manually to draw it directly.',
          facecamDetectionConfidence: data.confidence,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Facecam auto-detection failed.';
      setFacecamDetectError(msg);
      onUpdateClip(c.id, {
        facecamAutoDetected: false,
        facecamDetectionStatus: 'failed',
        facecamDetectionWarning: `${msg} Use Select Facecam Manually to frame the webcam.`,
      });
    } finally {
      setDetectingFacecam(false);
    }
  };

  // Compute what clip ClipPlayer renders (Before = unstyled baseline, Previewing preset = temporary preview, After = activeClip)
  const displayClip = useMemo(() => {
    if (!activeClip) return null;
    if (previewMode === 'before') {
      return createBaselineOriginalClip(activeClip);
    }
    if (previewPreset && previewPreset.id !== activeClip.quickEditPresetId) {
      return applyQuickEditPresetToClip(activeClip, previewPreset);
    }
    return activeClip;
  }, [activeClip, previewMode, previewPreset]);

  const isPreviewingUnappliedPreset = Boolean(
    previewPreset && activeClip && previewPreset.id !== activeClip.quickEditPresetId
  );

  const handleGenerateRelatableOverlay = async (
    targetClip?: ClipCandidate,
    toneOverride?: string
  ) => {
    const clipTarget = targetClip || activeClip;
    if (!clipTarget || !onGenerateOnScreenText || isGeneratingRelatable) return;
    setIsGeneratingRelatable(true);
    setRelatableGenError(null);
    const promptStr = (toneOverride ?? relatableTonePrompt).trim();
    const shouldAlsoGenMeta = alsoGenTitleDesc && Boolean(onAiRewriteClip);
    if (shouldAlsoGenMeta) {
      setIsGeneratingQeTitleDesc(true);
      setQeTitleDescError(null);
    }
    try {
      const metaPromise =
        shouldAlsoGenMeta && onAiRewriteClip
          ? onAiRewriteClip(clipTarget, 'relatable', {
              platform: 'all',
              language: relatableLanguage,
              includeHashtags: true,
              customFocus: promptStr,
              projectId: project.id,
            })
              .then((opts) => {
                if (opts && opts.length > 0) {
                  setQeTitleDescOptionsByClip((prev) => ({
                    ...prev,
                    [clipTarget.id]: opts,
                  }));
                  const first = opts[0];
                  const socialContent = buildNormalizedSocialContent({
                    title: first.title || clipTarget.title,
                    description: first.description,
                    socialCaption: first.socialCaption || first.caption,
                    hashtags: first.hashtags,
                    hook: first.hook || clipTarget.hook,
                    reason: clipTarget.reason,
                    platform: clipTarget.socialContent?.platform || 'youtube',
                  });
                  const formattedCaption = formatSocialCaptionWithHashtags(
                    socialContent.socialCaption,
                    socialContent.hashtags,
                    true
                  );
                  onUpdateClip(clipTarget.id, {
                    title: socialContent.videoTitle,
                    hook: first.hook || clipTarget.hook,
                    socialCaption: formattedCaption,
                    socialContent: {
                      ...socialContent,
                      socialCaption: formattedCaption,
                    },
                  });
                } else {
                  setQeTitleDescError('Could not generate title, description & caption right now.');
                }
              })
              .catch((err) => {
                setQeTitleDescError(
                  err instanceof Error
                    ? err.message
                    : 'Could not generate title, description & caption.'
                );
              })
              .finally(() => {
                setIsGeneratingQeTitleDesc(false);
              })
          : Promise.resolve();

      const [generated] = await Promise.all([
        onGenerateOnScreenText(clipTarget, 'relatable', promptStr, {
          preserveExistingOverlayStyle: true,
          projectId: project.id,
          language: relatableLanguage,
        }),
        metaPromise,
      ]);
      if (!generated) {
        setRelatableGenError('Could not generate relatable text right now. Try editing below.');
      }
    } catch (err) {
      setRelatableGenError(
        err instanceof Error ? err.message : 'Could not generate relatable text.'
      );
    } finally {
      setIsGeneratingRelatable(false);
    }
  };

  const commitPresetToActiveClip = (preset: QuickEditPreset) => {
    if (!activeClip) return;
    const nextClip = applyQuickEditPresetToClip(activeClip, preset);
    onUpdateClip(activeClip.id, {
      ...nextClip,
      contentType,
    });
    setPreviewPresetId(null);
    setPendingOverwritePreset(null);
    setPreviewMode('after');
    if (preset.id === SPLIT_SCREEN_STREAMER_REACTION_PRESET_ID) {
      setActiveControlSection('video');
      if (!activeClip.facecamManualOverride && !activeClip.facecamAutoDetected) {
        void handleRunAutoDetectFacecam(nextClip);
      }
    } else if (preset.id === RELATABLE_ON_SCREEN_TEXT_PRESET_ID) {
      setActiveControlSection('effects');
      if (onGenerateOnScreenText) {
        void handleGenerateRelatableOverlay(nextClip);
      }
    } else {
      const sectionOrder: QuickEditSectionKey[] = ['captions', 'video', 'audio', 'effects'];
      const firstWithControls =
        sectionOrder.find((sec) => preset.relevantControls[sec].length > 0) || 'captions';
      setActiveControlSection(firstWithControls);
    }
  };

  const handleRequestApplyPreset = (preset: QuickEditPreset) => {
    if (!activeClip) return;
    const dirty =
      appliedPreset &&
      appliedPreset.id !== preset.id &&
      hasManualEditsSincePreset(activeClip, appliedPreset);
    if (dirty) {
      setPendingOverwritePreset(preset);
      return;
    }
    commitPresetToActiveClip(preset);
  };

  const handleResetToPreset = () => {
    if (!activeClip || !appliedPreset) return;
    const reset = resetClipToPresetDefaults(activeClip, appliedPreset);
    onUpdateClip(activeClip.id, reset);
    setPreviewPresetId(null);
    setPreviewMode('after');
  };

  const handlePresetFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportPresets || !activeClip) return;
    setPresetImportError(null);
    setPresetActionMsg(null);
    try {
      const rawText = await file.text();
      const parsedJson = JSON.parse(rawText);
      const res = await onImportPresets(parsedJson, file.name, { applyToClipId: activeClip.id });
      if (res.error) {
        setPresetImportError(res.error);
      } else if (res.imported.length > 0) {
        setPresetActionMsg(`Imported & applied "${res.imported[0].name}".`);
        window.setTimeout(() => setPresetActionMsg(null), 4000);
      }
    } catch (err) {
      setPresetImportError(
        err instanceof Error ? err.message : 'Invalid JSON file. Choose a .klipcut-preset.json file.'
      );
    }
  };

  const handleCreateCustomPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClip || !onSavePreset) return;
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const mode: VideoMode =
      activeClip.cropMode === 'split' ? 'streamer' : project.videoMode || 'standard';
    const created = await onSavePreset(trimmed, activeClip, mode);
    if (created) {
      onUpdateClip(activeClip.id, { quickEditPresetId: created.id });
      setNewPresetName('');
      setSavePresetOpen(false);
      setPresetActionMsg(`Saved custom preset "${created.name}".`);
      window.setTimeout(() => setPresetActionMsg(null), 3500);
    }
  };

  const latestExportForActive = useMemo(() => {
    if (!activeClip) return null;
    if (lastExported && lastExported.clipId === activeClip.id) {
      return { record: lastExported.record, isUpToDate: true };
    }
    const found = exportsForProject.find((e) => e.clipId === activeClip.id);
    return found ? { record: found, isUpToDate: true } : null;
  }, [activeClip, exportsForProject, lastExported]);

  const handleCancelExportClick = async () => {
    if (!isExporting || isStoppingExport) return;
    setIsStoppingExport(true);
    setExportStage('Stopping export...');
    downloadAbortRef.current?.abort();
    try {
      await onCancelExport?.();
    } catch {
      // ignore
    }
  };

  const handleStartExport = async () => {
    if (!activeClip || isExporting) return;
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setIsExporting(true);
    setIsStoppingExport(false);
    setExportError(null);
    setExportStage('Preparing MP4 render...');
    try {
      const rec = await onExportClip(activeClip, exportQuality, (st) => setExportStage(st));
      if (rec && !controller.signal.aborted) {
        setLastExported({ record: rec, clipId: activeClip.id });
        setExportStage('Preparing download...');
        await downloadExportFile(
          rec.previewUrl || rec.downloadUrl,
          rec.filename,
          (pct) => setExportStage(`Downloading (${pct}%)...`),
          controller.signal
        );
      }
    } catch (err) {
      if (!isAbortError(err)) {
        setExportError(err instanceof Error ? err.message : 'Failed to export MP4.');
      }
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
      setIsExporting(false);
      setIsStoppingExport(false);
      setExportStage(null);
    }
  };

  const handleDownloadExport = async (record: ExportRecord) => {
    if (isDownloadingExport) return;
    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setIsDownloadingExport(true);
    setDownloadProgressPct(0);
    setExportError(null);
    try {
      const blobUrl = await downloadExportFile(
        record.previewUrl || record.downloadUrl,
        record.filename,
        (pct) => setDownloadProgressPct(pct),
        controller.signal
      );
      triggerAnchorDownload(blobUrl, record.filename);
    } catch (err) {
      if (!isAbortError(err)) {
        setExportError(err instanceof Error ? err.message : 'Download failed.');
      }
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
      setIsDownloadingExport(false);
      setDownloadProgressPct(null);
    }
  };

  const handleDownloadSrt = () => {
    if (!activeClip) return;
    downloadSrtFile(activeClip);
  };

  if (!activeClip || !displayClip) {
    return (
      <div className="min-h-[calc(100vh-60px)] bg-[#F5F8FC] flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="w-12 h-12 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] flex items-center justify-center text-[#1599D6]">
          <Film className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-1 max-w-md">
          <h2 className="text-lg font-bold text-[#172033]">No AI clips ready yet</h2>
          <p className="text-xs text-[#718096]">
            Upload or analyze a video in Library first, or switch to Advanced Studio to create custom clips.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
          >
            Back to Library
          </button>
          <button
            type="button"
            onClick={onOpenAdvancedStudio}
            className="ui-btn-secondary px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
          >
            Open Advanced Studio
          </button>
        </div>
      </div>
    );
  }

  const controlsForSection = (section: QuickEditSectionKey): Set<QuickEditControlKey> => {
    if (showAllControls) {
      return new Set<QuickEditControlKey>(DEFAULT_QUICK_CONTROLS_SCHEMA[section] || []);
    }
    const schema = controlSchemaPreset?.relevantControls || DEFAULT_QUICK_CONTROLS_SCHEMA;
    return new Set(schema[section] || DEFAULT_QUICK_CONTROLS_SCHEMA[section] || []);
  };

  const activeControls = controlsForSection(activeControlSection);
  const clipDuration = Math.max(0.5, activeClip.endTime - activeClip.startTime);
  const captionsEnabled = activeClip.captionStyle !== 'none';
  const effectsActive = Boolean(
    (activeClip.colorGrade && activeClip.colorGrade !== 'none') ||
      activeClip.beatPulse ||
      activeClip.impactFlash ||
      activeClip.impactShake ||
      (activeClip.sharpness ?? 0) > 0
  );
  const currentIntensity = getClipEffectIntensity(activeClip, appliedPreset);
  const hookBannerUsesGamingBar = Boolean(
    activeClip.gamingHookBanner?.enabled || controlSchemaPreset?.settings?.gamingHookBanner?.enabled
  );
  const activeHookTextValue = hookBannerUsesGamingBar
    ? activeClip.gamingHookBanner?.text ?? ''
    : activeClip.onScreenTexts?.[0]?.text ?? '';

  const updateHookText = (nextText: string) => {
    if (hookBannerUsesGamingBar) {
      onUpdateClip(activeClip.id, {
        gamingHookBanner: {
          ...(activeClip.gamingHookBanner || {}),
          enabled: true,
          text: nextText,
        },
      });
    } else {
      const existing = activeClip.onScreenTexts || [];
      const first = existing[0] || {
        id: `ost_qe_${Date.now().toString(36)}`,
        text: nextText,
        start: activeClip.startTime,
        end: Math.min(activeClip.endTime, activeClip.startTime + 4.5),
      };
      onUpdateClip(activeClip.id, {
        onScreenTextEnabled: true,
        onScreenTexts: [{ ...first, text: nextText }, ...existing.slice(1)],
      });
    }
  };

  return (
    <div className="min-h-[calc(100vh-60px)] bg-[#F5F8FC] text-[#172033] flex flex-col">
      {/* Quick Edit Top Action Bar */}
      <div className="border-b border-[#E3EAF1] bg-[#F5F8FC] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[#172033] hover:text-[#172033] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Library</span>
          </button>

          {onRemoveFromQuickEdit && (
            <button
              type="button"
              onClick={onRemoveFromQuickEdit}
              title="Remove this video from Quick Edit"
              aria-label="Remove video from Quick Edit"
              className="h-8 px-2 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-red-400/50 text-[#718096] hover:text-red-800 inline-flex items-center gap-1 text-xs font-medium cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Clear</span>
            </button>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm font-bold text-[#172033] truncate max-w-[210px] sm:max-w-[320px]">
                {activeClip.title}
              </h1>
              <span className="text-[11px] font-mono tabular-nums text-[#718096] shrink-0">
                {activeClip.aspectRatio} · {formatDurationLabel(clipDuration)}
              </span>
            </div>
            <p className="text-[11px] text-[#718096] truncate">
              Quick Edit
              {appliedPreset ? ` · Applied: ${appliedPreset.name}` : ' · Choose a preset'}
              {isEditedFromAppliedPreset ? ' · Adjusted' : ''}
              {activeCampaign && campaignCompliance
                ? ` · Campaign: ${activeCampaign.name} (${campaignCompliance.counts.passed}/${campaignCompliance.counts.total} passed)`
                : ''}
            </p>
          </div>
        </div>

        {/* Content-Type Selector + Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Smart Content-Type Recommendation Switcher */}
          <div
            role="group"
            aria-label="Content type recommendations"
            className="hidden xl:flex items-center gap-0.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-0.5"
          >
            {CONTENT_TYPE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = contentType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setContentType(opt.id);
                    onUpdateClip(activeClip.id, { contentType: opt.id });
                  }}
                  aria-pressed={active}
                  className={`px-2 py-1 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                    active ? 'bg-[#1599D6] text-white' : 'text-[#718096] hover:text-[#172033]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!canUndo}
            onClick={() => onUndo?.()}
            title="Undo last adjustment"
            className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[#172033] hover:text-[#172033] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Undo</span>
          </button>

          {appliedPreset && (
            <button
              type="button"
              disabled={!isEditedFromAppliedPreset}
              onClick={handleResetToPreset}
              title={`Reset edits back to ${appliedPreset.name} defaults`}
              className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[#172033] hover:text-[#172033] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Reset Preset</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAdvancedStudio}
            className="h-8 px-3 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[#172033] inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
            <span>Advanced Studio</span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="h-8 px-3.5 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shadow-sm shadow-slate-200/60"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{isExporting ? exportStage || 'Exporting...' : 'Export MP4'}</span>
          </button>
          {isExporting && onCancelExport && (
            <button
              type="button"
              disabled={isStoppingExport}
              onClick={() => void handleCancelExportClick()}
              aria-label="Stop export"
              title="Stop export mid-render"
              className="h-8 px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-rose-900/70 text-red-700 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>{isStoppingExport ? 'Stopping...' : 'Stop'}</span>
            </button>
          )}
        </div>
      </div>

      {/* AI Clip Results Strip */}
      {project.clips.length > 0 && (
        <div className="border-b border-[#E3EAF1] bg-[#F5F8FC] px-3 sm:px-5 py-2 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-[#718096] uppercase tracking-wider shrink-0">
                AI Clips ({project.clips.length})
              </span>
              {activeClip?.presetOrigin && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-[#E5F4FC] border border-[#B9E0F4] text-[#1599D6] font-medium">
                  Preset: {activeClip.presetOrigin.presetName}
                  {(activeClip.userOverrides?.length || 0) > 0
                    ? ` · ${activeClip.userOverrides!.length} edited`
                    : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedBatchClipIds(project.clips.map((c) => c.id))}
                className="px-2 py-1 rounded-md bg-[#F5F8FC] hover:bg-[#E5F4FC] text-[10px] font-medium text-[#334155] cursor-pointer"
              >
                Select All
              </button>
              {selectedBatchClipIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedBatchClipIds([])}
                  className="px-2 py-1 rounded-md bg-[#F5F8FC] hover:bg-[#E5F4FC] text-[10px] font-medium text-[#718096] cursor-pointer"
                >
                  Deselect All
                </button>
              )}
              <button
                type="button"
                disabled={selectedBatchClipIds.length === 0}
                onClick={() => setBatchExportOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1599D6] hover:bg-[#1184BA] disabled:opacity-40 text-[10px] font-semibold text-white cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Export Selected ({selectedBatchClipIds.length})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {project.clips.map((clip, idx) => {
              const isSelected = clip.id === activeClip.id;
              const isBatchChecked = selectedBatchClipIds.includes(clip.id);
              const clipPreset =
                getQuickEditPresetById(clip.quickEditPresetId) ||
                savedPresets.find((sp) => sp.id === clip.quickEditPresetId) ||
                null;
              return (
                <div
                  key={clip.id}
                  className={`px-2 py-1.5 rounded-lg border transition-colors shrink-0 flex items-center gap-2 ${
                    isSelected
                      ? 'border-[#1599D6] bg-[#E5F4FC] text-[#172033]'
                      : 'border-[#E3EAF1] bg-[#FFFFFF] text-[#334155] hover:border-[#1599D6] hover:text-[#172033]'
                  }`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${clip.title} for batch export`}
                    checked={isBatchChecked}
                    onChange={(e) => {
                      e.stopPropagation();
                      setSelectedBatchClipIds((prev) =>
                        e.target.checked
                          ? [...prev, clip.id]
                          : prev.filter((id) => id !== clip.id)
                      );
                    }}
                    className="w-3.5 h-3.5 accent-[#1599D6] rounded cursor-pointer shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSelectClip(clip.id);
                      setPreviewPresetId(null);
                      setPendingOverwritePreset(null);
                    }}
                    className="text-left flex items-center gap-2 cursor-pointer"
                  >
                    <span className="text-[11px] font-mono tabular-nums text-[#1599D6] font-semibold">
                      #{idx + 1}
                    </span>
                    <span className="text-xs font-medium truncate max-w-[160px]">{clip.title}</span>
                    <span className="text-[11px] font-mono tabular-nums text-[#718096]">
                      {clip.viralityScore}% · {formatTimecode(clip.endTime - clip.startTime)}
                      {clipPreset ? ` · ${clipPreset.name}` : ''}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          {activeClip &&
            activeClip.cropMode === 'split' &&
            !activeClip.facecamManualOverride &&
            (activeClip.facecamDetectionStatus === 'uncertain' ||
              activeClip.facecamDetectionStatus === 'failed') && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span className="truncate">
                    {activeClip.facecamDetectionWarning ||
                      'Streamer facecam confidence is low — please verify or draw the facecam box manually.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFacecamModalOpen(true)}
                  className="shrink-0 px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-[#F5F8FC] font-semibold text-[11px] cursor-pointer"
                >
                  Select Facecam Box
                </button>
              </div>
            )}
        </div>
      )}

      {/* Main 2-Column Workspace: Left = Video Stage, Right = Presets & Compact Adjustments */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-5 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Large Preview + Before/After Toggle */}
        <section
          aria-label="Clip preview player"
          className="lg:col-span-6 xl:col-span-6 space-y-3 lg:sticky lg:top-[76px]"
        >
          {/* Preview Mode Bar (Before / After + Active Preview Status) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] px-3 py-2">
            <div
              role="group"
              aria-label="Before and after comparison"
              className="inline-flex items-center rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-0.5"
            >
              <button
                type="button"
                onClick={() => setPreviewMode('before')}
                aria-pressed={previewMode === 'before'}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  previewMode === 'before'
                    ? 'bg-slate-200 text-slate-950'
                    : 'text-[#718096] hover:text-[#172033]'
                }`}
              >
                Before (Original)
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('after')}
                aria-pressed={previewMode === 'after'}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  previewMode === 'after'
                    ? 'bg-[#1599D6] text-white'
                    : 'text-[#718096] hover:text-[#172033]'
                }`}
              >
                After ({isPreviewingUnappliedPreset ? `Preview: ${previewPreset?.name}` : 'Edited'})
              </button>
            </div>

            <div className="text-[11px] text-[#718096] font-mono tabular-nums flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
              <span>
                {previewMode === 'before'
                  ? 'Showing unstyled original'
                  : isPreviewingUnappliedPreset
                  ? `Previewing ${previewPreset?.name}`
                  : appliedPreset
                  ? `Active: ${appliedPreset.name}`
                  : 'Real-time edited preview'}
              </span>
            </div>
          </div>

          {/* Non-destructive Preview Confirmation Banner */}
          {isPreviewingUnappliedPreset && previewPreset && (
            <div className="rounded-xl border border-[#B9E0F4] bg-[#E5F4FC] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#172033]">
                  Previewing &ldquo;{previewPreset.name}&rdquo;
                </p>
                <p className="text-[11px] text-[#334155]">
                  Compare Before/After above, then click Apply Preset to save these edits.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewPresetId(null)}
                  className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] text-xs font-medium text-[#334155] hover:text-[#172033] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestApplyPreset(previewPreset)}
                  className="h-8 px-3.5 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apply Preset</span>
                </button>
              </div>
            </div>
          )}

          {/* Inline Overwrite Protection Prompt */}
          {pendingOverwritePreset && (
            <div
              role="alertdialog"
              aria-labelledby="overwrite-preset-heading"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <h3 id="overwrite-preset-heading" className="text-xs font-semibold text-[#172033]">
                    Replace manual edits with &ldquo;{pendingOverwritePreset.name}&rdquo;?
                  </h3>
                  <p className="text-[11px] text-amber-200/85">
                    You tweaked settings after applying &ldquo;{appliedPreset?.name}&rdquo;.
                    Applying this preset will replace those adjustments (you can always Undo).
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingOverwritePreset(null)}
                  className="h-7 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] text-xs font-medium text-[#172033] hover:text-[#172033] cursor-pointer"
                >
                  Keep My Edits
                </button>
                <button
                  type="button"
                  onClick={() => commitPresetToActiveClip(pendingOverwritePreset)}
                  className="h-7 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Replace &amp; Apply
                </button>
              </div>
            </div>
          )}

          {/* ClipPlayer Preview Stage Only (Zero Multi-Track Timeline) */}
          <div className="w-full h-[420px] sm:h-[490px] lg:h-[520px] xl:h-[550px] flex flex-col">
            <ClipPlayer
              project={project}
              allProjects={allProjects}
              clip={displayClip}
              currentTime={currentTime}
              onTimeUpdate={onTimeUpdate}
              onUpdateClip={(patch) => {
                if (previewMode === 'before' || isPreviewingUnappliedPreset) return;
                onUpdateClip(activeClip.id, patch);
              }}
              seekRequest={seekRequest}
              customTimelineDock={() => null}
              renderFrame={({ previewStage }) => previewStage}
            />
          </div>
        </section>

        {/* RIGHT COLUMN: Custom Presets, Split-Screen Controls, Adjustments & Collapsible More/Campaign Rules */}
        <section aria-label="Presets, quick controls, and more tools" className="lg:col-span-6 xl:col-span-6 space-y-4">
          {/* 1. CUSTOM PRESETS PANEL */}
          <div className="rounded-2xl border border-[#E3EAF1] bg-[#FFFFFF] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#1599D6]" aria-hidden="true" />
                  <span>Custom Presets</span>
                </h2>
                <p className="text-[11px] text-[#718096]">
                  Use Split Screen Streamer Reaction, Relatable On-Screen Text, save your own presets, or import .klipcut-preset.json.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={presetFileInputRef}
                  type="file"
                  accept=".json,.klipcut-preset.json,application/json"
                  onChange={(e) => void handlePresetFileUpload(e)}
                  className="hidden"
                />
                {onImportPresets && (
                  <button
                    type="button"
                    onClick={() => presetFileInputRef.current?.click()}
                    className="h-7 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-xs font-medium text-[#172033] hover:text-[#172033] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" aria-hidden="true" />
                    <span>Import JSON</span>
                  </button>
                )}
                {onSavePreset && (
                  <button
                    type="button"
                    onClick={() => setSavePresetOpen((v) => !v)}
                    className="h-7 px-2.5 rounded-lg border border-[#B9E0F4] bg-[#E5F4FC] hover:bg-[#D4ECFA] text-xs font-semibold text-[#1599D6] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <BookmarkPlus className="w-3 h-3" aria-hidden="true" />
                    <span>Save Current</span>
                  </button>
                )}
              </div>
            </div>

            {presetImportError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700"
              >
                {presetImportError}
              </div>
            )}

            {presetActionMsg && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700"
              >
                {presetActionMsg}
              </div>
            )}

            {savePresetOpen && onSavePreset && (
              <form
                onSubmit={(e) => void handleCreateCustomPreset(e)}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-2.5"
              >
                <input
                  type="text"
                  required
                  aria-label="New custom preset name"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Custom preset name (e.g., My Streamer Layout)..."
                  className="flex-1 min-w-[180px] h-8 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-2.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
                />
                <button
                  type="button"
                  onClick={() => setSavePresetOpen(false)}
                  className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] text-xs text-[#334155] hover:text-[#172033] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-xs font-semibold text-white cursor-pointer"
                >
                  Save Preset
                </button>
              </form>
            )}

            {/* Split Screen Streamer Reaction Special Preset Card */}
            <div className="space-y-2">
              {QUICK_EDIT_PRESETS.map((preset) => {
                const isApplied = activeClip.quickEditPresetId === preset.id;
                const isPreviewSelected = previewPresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`rounded-xl border p-2.5 transition-all flex gap-2.5 items-stretch ${
                      isPreviewSelected
                        ? 'border-sky-400 bg-[#E5F4FC]'
                        : isApplied
                        ? 'border-[#1599D6] bg-[#E5F4FC]'
                        : 'border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewMode('after');
                        setPreviewPresetId((cur) => (cur === preset.id ? null : preset.id));
                      }}
                      aria-label={`Preview ${preset.name}`}
                      className="shrink-0 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1599D6]"
                    >
                      <PresetThumbnailPreview preset={preset} />
                    </button>

                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewMode('after');
                          setPreviewPresetId((cur) => (cur === preset.id ? null : preset.id));
                        }}
                        className="text-left space-y-1 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <h3 className="text-xs font-bold text-[#172033] leading-tight truncate">
                            {preset.name}
                          </h3>
                          {isApplied ? (
                            <span className="text-[10px] font-semibold text-[#1599D6] shrink-0">
                              Applied
                            </span>
                          ) : isPreviewSelected ? (
                            <span className="text-[10px] font-semibold text-[#1599D6] shrink-0">
                              Previewing
                            </span>
                          ) : (
                            <span
                              className={`text-[10px] font-medium shrink-0 ${
                                preset.id === RELATABLE_ON_SCREEN_TEXT_PRESET_ID
                                  ? 'text-[#1599D6]'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {preset.id === RELATABLE_ON_SCREEN_TEXT_PRESET_ID
                                ? 'Relatable Text'
                                : 'Custom Split Preset'}
                            </span>
                          )}
                        </div>

                        <p className="text-[10px] text-[#718096] truncate">
                          {preset.summaryTags.join(' · ')}
                        </p>

                        <p className="text-[11px] text-[#334155] line-clamp-2 leading-snug">
                          {preset.description}
                        </p>
                      </button>

                      <div className="pt-1.5 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[#718096]">
                          {isPreviewSelected ? 'Previewing live' : 'Click thumbnail to preview'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRequestApplyPreset(preset)}
                          className={`px-3 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                            isApplied && !isEditedFromAppliedPreset
                              ? 'bg-[#E5F4FC] text-[#1599D6] border border-[#B9E0F4]'
                              : 'bg-[#1599D6] hover:bg-[#1184BA] text-white'
                          }`}
                        >
                          {isApplied && !isEditedFromAppliedPreset ? 'Selected' : 'Apply Preset'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* User Custom Saved Presets */}
              {savedPresets.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-semibold text-[#718096] uppercase tracking-wider">
                    Saved Custom Presets ({savedPresets.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-0.5">
                    {savedPresets.map((sp) => {
                      const isAppliedCustom = activeClip.quickEditPresetId === sp.id;
                      return (
                        <div
                          key={sp.id}
                          className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                            isAppliedCustom
                              ? 'border-[#1599D6] bg-[#E5F4FC]'
                              : 'border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#172033] truncate">{sp.name}</p>
                            <p className="text-[10px] text-[#718096] font-mono truncate">
                              {sp.settings.aspectRatio || '9:16'} · {sp.settings.cropMode || 'fill'} ·{' '}
                              {sp.settings.captionStyle || 'clean'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onApplySavedPresetToClip?.(activeClip.id, sp);
                                onUpdateClip(activeClip.id, { quickEditPresetId: sp.id });
                                setPreviewMode('after');
                                setPreviewPresetId(null);
                              }}
                              className="px-2.5 py-1 rounded-md bg-[#1599D6] hover:bg-[#1184BA] text-white text-[10px] font-semibold cursor-pointer"
                            >
                              {isAppliedCustom ? 'Applied' : 'Apply'}
                            </button>
                            {onDeletePreset && (
                              <button
                                type="button"
                                aria-label={`Delete preset ${sp.name}`}
                                onClick={() => onDeletePreset(sp.id)}
                                className="p-1 text-[#718096] hover:text-red-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. COMPACT EDITING CONTROLS (Captions, Video, Audio, Effects) */}
          <div className="rounded-2xl border border-[#E3EAF1] bg-[#FFFFFF] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#172033] flex items-center gap-1.5">
                  <SlidersHorizontal className="w-4 h-4 text-[#1599D6]" aria-hidden="true" />
                  <span>Quick Adjustments</span>
                </h2>
                <p className="text-[11px] text-[#718096]">
                  {controlSchemaPreset
                    ? `Editing with ${controlSchemaPreset.name}`
                    : 'Captions, framing, split facecam, audio & visual effects'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAllControls((v) => !v)}
                className="text-[11px] font-semibold text-[#1599D6] hover:text-[#1184BA] cursor-pointer"
              >
                {showAllControls ? 'Preset Controls Only' : 'Show All Controls'}
              </button>
            </div>

            {/* Section Tabs */}
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'captions', label: 'Captions', icon: Subtitles },
                  { id: 'video', label: 'Video', icon: Film },
                  { id: 'audio', label: 'Audio', icon: Volume2 },
                  { id: 'effects', label: 'Effects', icon: Wand2 },
                ] as Array<{
                  id: QuickEditSectionKey;
                  label: string;
                  icon: React.FC<{ className?: string }>;
                }>
              ).map((sec) => {
                const Icon = sec.icon;
                const active = activeControlSection === sec.id;
                const relevantCount = controlsForSection(sec.id).size;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveControlSection(sec.id)}
                    className={`py-2 px-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1599D6] border-[#1599D6] text-white'
                        : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6] hover:text-[#172033]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{sec.label}</span>
                    {!showAllControls && relevantCount === 0 && (
                      <span className="text-[10px] text-[#718096]">·</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Control Group Body */}
            <div className="space-y-3 pt-1">
              {activeControls.size === 0 ? (
                <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-3 flex items-center justify-between gap-2 text-xs text-[#718096]">
                  <span>
                    {controlSchemaPreset?.name || 'Current framing'} keeps {activeControlSection} clean by default.
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllControls(true)}
                    className="text-[#1599D6] hover:text-[#172033] font-semibold cursor-pointer shrink-0"
                  >
                    Reveal Controls
                  </button>
                </div>
              ) : (
                <>
                  {/* CAPTIONS CONTROLS */}
                  {activeControlSection === 'captions' && (
                    <div className="space-y-3">
                      {activeControls.has('captionToggle') && (
                        <div className="flex items-center justify-between rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2">
                          <div>
                            <p className="text-xs font-semibold text-[#172033]">Subtitles / Captions</p>
                            <p className="text-[11px] text-[#718096]">
                              {captionsEnabled
                                ? `${activeClip.captions.length} timed subtitle cues active`
                                : 'Captions hidden on output'}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={captionsEnabled}
                            onClick={() => {
                              if (captionsEnabled) {
                                lastCaptionStyleRef.current[activeClip.id] = activeClip.captionStyle;
                                onUpdateClip(activeClip.id, { captionStyle: 'none' });
                              } else {
                                onUpdateClip(activeClip.id, {
                                  captionStyle:
                                    lastCaptionStyleRef.current[activeClip.id] ||
                                    controlSchemaPreset?.settings?.captionStyle ||
                                    'clean',
                                });
                              }
                            }}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                              captionsEnabled
                                ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                            }`}
                          >
                            {captionsEnabled ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      )}

                      {activeControls.has('captionStyle') && captionsEnabled && (
                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-[#334155]">
                            Caption Style
                          </label>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {CAPTION_STYLE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onUpdateClip(activeClip.id, { captionStyle: opt.id })
                                }
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer truncate ${
                                  activeClip.captionStyle === opt.id
                                    ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                    : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeControls.has('captionSize') && captionsEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-[#334155]">
                              Font Size
                            </label>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(['sm', 'md', 'lg'] as CaptionSize[]).map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() =>
                                    onUpdateClip(activeClip.id, { captionSize: sz })
                                  }
                                  className={`py-1.5 rounded-lg border text-xs font-semibold uppercase cursor-pointer ${
                                    activeClip.captionSize === sz
                                      ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                      : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                  }`}
                                >
                                  {sz}
                                </button>
                              ))}
                            </div>
                          </div>

                          {activeControls.has('captionPosition') && (
                            <div className="space-y-1.5">
                              <label className="block text-xs font-medium text-[#334155]">
                                Position
                              </label>
                              <div className="grid grid-cols-3 gap-1.5">
                                {(['top', 'middle', 'bottom'] as CaptionPosition[]).map((pos) => (
                                  <button
                                    key={pos}
                                    type="button"
                                    onClick={() =>
                                      onUpdateClip(activeClip.id, {
                                        captionPosition: pos,
                                        captionY: pos === 'top' ? 18 : pos === 'middle' ? 52 : 82,
                                      })
                                    }
                                    className={`py-1.5 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                                      activeClip.captionPosition === pos
                                        ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                        : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                    }`}
                                  >
                                    {pos}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {activeControls.has('captionColor') && captionsEnabled && (
                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-[#334155]">
                            Highlight Color
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {QUICK_EDIT_CAPTION_COLORS.map((colorOpt) => {
                              const currentColor =
                                activeClip.cinematicGlowConfig?.secondaryTextColor ||
                                activeClip.neonOutlineConfig?.outlineColor;
                              const selected =
                                currentColor?.toLowerCase() === colorOpt.hex.toLowerCase();
                              return (
                                <button
                                  key={colorOpt.id}
                                  type="button"
                                  onClick={() =>
                                    onUpdateClip(
                                      activeClip.id,
                                      applyCaptionAccentColorToClip(activeClip, colorOpt)
                                    )
                                  }
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                                    selected
                                      ? 'border-[#1599D6] bg-[#E5F4FC] text-[#172033]'
                                      : 'border-[#E3EAF1] bg-[#FFFFFF] text-[#334155] hover:border-[#1599D6]'
                                  }`}
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: colorOpt.hex }}
                                  />
                                  <span>{colorOpt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {activeControls.has('captionAnimation') && captionsEnabled && (
                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-[#334155]">
                            Caption Animation
                          </label>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {CAPTION_ANIMATION_OPTIONS.map((anim) => (
                              <button
                                key={anim.id}
                                type="button"
                                onClick={() =>
                                  onUpdateClip(activeClip.id, { captionAnimation: anim.id })
                                }
                                className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer truncate ${
                                  (activeClip.captionAnimation || 'word-pop') === anim.id
                                    ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                    : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6]'
                                }`}
                              >
                                {anim.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* VIDEO CONTROLS */}
                  {activeControlSection === 'video' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activeControls.has('aspectRatio') && (
                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-[#334155]">
                              Aspect Ratio
                            </label>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(['9:16', '1:1', '16:9'] as AspectRatio[]).map((ar) => (
                                <button
                                  key={ar}
                                  type="button"
                                  onClick={() => onUpdateClip(activeClip.id, { aspectRatio: ar })}
                                  className={`py-1.5 rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                                    activeClip.aspectRatio === ar
                                      ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                      : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                  }`}
                                >
                                  {ar}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {activeControls.has('cropMode') && (
                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-[#334155]">
                              Framing Mode
                            </label>
                            <div className="grid grid-cols-4 gap-1.5">
                              {(
                                [
                                  { id: 'fill', label: 'Fill' },
                                  { id: 'fit', label: 'Fit' },
                                  { id: 'split', label: 'Split' },
                                ] as Array<{ id: CropMode; label: string }>
                              ).map((mode) => {
                                const isSelected =
                                  mode.id === 'split'
                                    ? activeClip.cropMode === 'split' &&
                                      activeClip.splitDirection !== 'circle'
                                    : activeClip.cropMode === mode.id;
                                return (
                                  <button
                                    key={mode.id}
                                    type="button"
                                    onClick={() =>
                                      onUpdateClip(
                                        activeClip.id,
                                        mode.id === 'split'
                                          ? {
                                              cropMode: 'split',
                                              splitDirection:
                                                activeClip.splitDirection === 'circle'
                                                  ? 'top-bottom'
                                                  : activeClip.splitDirection || 'top-bottom',
                                            }
                                          : { cropMode: mode.id }
                                      )
                                    }
                                    className={`py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                                      isSelected
                                        ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                        : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                    }`}
                                  >
                                    {mode.label}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateClip(activeClip.id, {
                                    cropMode: 'split',
                                    splitDirection: 'circle',
                                    splitSource: activeClip.splitSource || 'self',
                                    splitTopCrop: activeClip.splitTopCrop || {
                                      x: 0.5,
                                      y: 0.25,
                                      zoom: 1,
                                    },
                                    splitBottomCrop: activeClip.splitBottomCrop || {
                                      x: 0.5,
                                      y: 0.5,
                                      zoom: 1,
                                    },
                                    facecamCircleX: activeClip.facecamCircleX ?? 50,
                                    facecamCircleY: activeClip.facecamCircleY ?? 18,
                                    facecamCircleSize: activeClip.facecamCircleSize ?? 38,
                                    facecamBorderWidth:
                                      (activeClip.facecamBorderWidth ?? 0) > 0
                                        ? activeClip.facecamBorderWidth
                                        : 4,
                                    facecamBorderColor:
                                      activeClip.facecamBorderColor || '#ffffff',
                                  })
                                }
                                className={`py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                                  activeClip.cropMode === 'split' &&
                                  activeClip.splitDirection === 'circle'
                                    ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                    : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                }`}
                              >
                                Circle
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {activeControls.has('reframe') && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="qe-focus-x" className="text-[#334155] font-medium">
                                Horizontal Position
                              </label>
                              <span className="font-mono tabular-nums text-[#1599D6]">
                                {Math.round((activeClip.focusX ?? 0.5) * 100)}%
                              </span>
                            </div>
                            <input
                              id="qe-focus-x"
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={Math.round((activeClip.focusX ?? 0.5) * 100)}
                              onChange={(e) =>
                                onUpdateClip(activeClip.id, {
                                  focusX: Number(e.target.value) / 100,
                                })
                              }
                              className="w-full accent-[#1599D6] cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="qe-focus-y" className="text-[#334155] font-medium">
                                Vertical Position
                              </label>
                              <span className="font-mono tabular-nums text-[#1599D6]">
                                {Math.round((activeClip.focusY ?? 0.5) * 100)}%
                              </span>
                            </div>
                            <input
                              id="qe-focus-y"
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={Math.round((activeClip.focusY ?? 0.5) * 100)}
                              onChange={(e) =>
                                onUpdateClip(activeClip.id, {
                                  focusY: Number(e.target.value) / 100,
                                })
                              }
                              className="w-full accent-[#1599D6] cursor-pointer"
                            />
                          </div>
                        </div>
                      )}

                      {activeControls.has('videoZoom') && activeClip.cropMode !== 'split' && (
                        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <label htmlFor="qe-video-zoom" className="text-[#334155] font-medium">
                              Zoom Intensity
                            </label>
                            <span className="font-mono tabular-nums text-[#1599D6]">
                              {(activeClip.videoZoom ?? 1).toFixed(2)}x
                            </span>
                          </div>
                          <input
                            id="qe-video-zoom"
                            type="range"
                            min={100}
                            max={180}
                            step={2}
                            value={Math.round((activeClip.videoZoom ?? 1) * 100)}
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, {
                                videoZoom: Number(e.target.value) / 100,
                              })
                            }
                            className="w-full accent-[#1599D6] cursor-pointer"
                          />
                        </div>
                      )}

                      {/* SPLIT SCREEN & STREAMER FACECAM CONTROLS */}
                      {activeClip.cropMode === 'split' && (
                        <div className="rounded-xl border border-[#B9E0F4] bg-[#F5F8FC] p-3 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-xs font-bold text-[#172033]">
                                Split Screen &amp; Streamer Facecam
                              </h3>
                              <p className="text-[11px] text-[#718096]">
                                Position facecam &amp; gameplay independently with zero stretching.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={detectingFacecam}
                                onClick={() => void handleRunAutoDetectFacecam(activeClip)}
                                className="h-7 px-2.5 rounded-lg border border-[#B9E0F4] bg-[#E5F4FC] hover:bg-[#D4ECFA] text-[#1599D6] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                {detectingFacecam ? (
                                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                                )}
                                <span>{detectingFacecam ? 'Detecting...' : 'Auto Detect'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setFacecamModalOpen(true)}
                                className="h-7 px-2.5 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Crosshair className="w-3 h-3" aria-hidden="true" />
                                <span>Select Facecam Manually</span>
                              </button>
                            </div>
                          </div>

                          {/* Fallback / Detection Uncertainty Warning */}
                          {(facecamDetectError ||
                            activeClip.facecamDetectionStatus === 'failed' ||
                            activeClip.facecamDetectionStatus === 'uncertain') && (
                            <div
                              role="status"
                              className="rounded-lg border border-amber-500/45 bg-amber-50 px-3 py-2 flex items-start justify-between gap-2 text-[11px] text-amber-700"
                            >
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>
                                  {facecamDetectError ||
                                    activeClip.facecamDetectionWarning ||
                                    'Could not confirm facecam box automatically. Click Select Facecam Manually to draw it.'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setFacecamModalOpen(true)}
                                className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 font-semibold shrink-0 cursor-pointer"
                              >
                                Draw Box
                              </button>
                            </div>
                          )}

                          {/* Split Direction */}
                          <div className="space-y-1">
                            <span className="block text-[11px] font-medium text-[#334155]">
                              Split Direction
                            </span>
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                              {SPLIT_DIRECTION_OPTIONS.map((dir) => (
                                <button
                                  key={dir.id}
                                  type="button"
                                  onClick={() =>
                                    onUpdateClip(
                                      activeClip.id,
                                      dir.id === 'circle'
                                        ? {
                                            splitDirection: 'circle',
                                            facecamCircleX: activeClip.facecamCircleX ?? 50,
                                            facecamCircleY: activeClip.facecamCircleY ?? 18,
                                            facecamCircleSize: activeClip.facecamCircleSize ?? 38,
                                            facecamBorderWidth:
                                              (activeClip.facecamBorderWidth ?? 0) > 0
                                                ? activeClip.facecamBorderWidth
                                                : 4,
                                            facecamBorderColor:
                                              activeClip.facecamBorderColor || '#ffffff',
                                          }
                                        : { splitDirection: dir.id }
                                    )
                                  }
                                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                    (activeClip.splitDirection || 'top-bottom') === dir.id
                                      ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                      : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:text-[#172033]'
                                  }`}
                                >
                                  {dir.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Circle Position & Size (when Cam Circle mode is active) OR Split Ratio & Size */}
                          {activeClip.splitDirection === 'circle' ? (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <label htmlFor="qe-circle-x" className="text-[#334155] font-medium">
                                    Circle X
                                  </label>
                                  <span className="font-mono tabular-nums text-[#1599D6]">
                                    {Math.round(activeClip.facecamCircleX ?? 50)}%
                                  </span>
                                </div>
                                <input
                                  id="qe-circle-x"
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={Math.round(activeClip.facecamCircleX ?? 50)}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      facecamCircleX: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-[#1599D6] cursor-pointer"
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <label htmlFor="qe-circle-y" className="text-[#334155] font-medium">
                                    Circle Y
                                  </label>
                                  <span className="font-mono tabular-nums text-[#1599D6]">
                                    {Math.round(activeClip.facecamCircleY ?? 18)}%
                                  </span>
                                </div>
                                <input
                                  id="qe-circle-y"
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={Math.round(activeClip.facecamCircleY ?? 18)}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      facecamCircleY: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-[#1599D6] cursor-pointer"
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <label htmlFor="qe-circle-size" className="text-[#334155] font-medium">
                                    Circle Size
                                  </label>
                                  <span className="font-mono tabular-nums text-[#1599D6]">
                                    {Math.round(activeClip.facecamCircleSize ?? 38)}%
                                  </span>
                                </div>
                                <input
                                  id="qe-circle-size"
                                  type="range"
                                  min={15}
                                  max={85}
                                  step={1}
                                  value={Math.round(activeClip.facecamCircleSize ?? 38)}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      facecamCircleSize: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-[#1599D6] cursor-pointer"
                                />
                              </div>
                            </div>
                          ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-split-ratio" className="text-[#334155] font-medium">
                                  Facecam Section Ratio
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round((activeClip.splitRatio ?? 0.38) * 100)}%
                                </span>
                              </div>
                              <input
                                id="qe-split-ratio"
                                type="range"
                                min={25}
                                max={75}
                                step={1}
                                value={Math.round((activeClip.splitRatio ?? 0.38) * 100)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    splitRatio: Number(e.target.value) / 100,
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-facecam-size" className="text-[#334155] font-medium">
                                  Facecam Size
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round((activeClip.facecamSize ?? 1) * 100)}%
                                </span>
                              </div>
                              <input
                                id="qe-facecam-size"
                                type="range"
                                min={50}
                                max={100}
                                step={2}
                                value={Math.round((activeClip.facecamSize ?? 1) * 100)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    facecamSize: Number(e.target.value) / 100,
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>
                          </div>
                          )}

                          {/* Facecam Position X / Y / Zoom */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-fc-x" className="text-[#334155]">
                                  Cam X
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round((activeClip.splitTopCrop?.x ?? 0.5) * 100)}%
                                </span>
                              </div>
                              <input
                                id="qe-fc-x"
                                type="range"
                                min={0}
                                max={100}
                                step={1}
                                value={Math.round((activeClip.splitTopCrop?.x ?? 0.5) * 100)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    splitTopCrop: {
                                      ...(activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 }),
                                      x: Number(e.target.value) / 100,
                                    },
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-fc-y" className="text-[#334155]">
                                  Cam Y
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round((activeClip.splitTopCrop?.y ?? 0.25) * 100)}%
                                </span>
                              </div>
                              <input
                                id="qe-fc-y"
                                type="range"
                                min={0}
                                max={100}
                                step={1}
                                value={Math.round((activeClip.splitTopCrop?.y ?? 0.25) * 100)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    splitTopCrop: {
                                      ...(activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 }),
                                      y: Number(e.target.value) / 100,
                                    },
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-fc-zoom" className="text-[#334155]">
                                  Cam Zoom
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {(activeClip.splitTopCrop?.zoom ?? 1).toFixed(1)}x
                                </span>
                              </div>
                              <input
                                id="qe-fc-zoom"
                                type="range"
                                min={100}
                                max={500}
                                step={5}
                                value={Math.round((activeClip.splitTopCrop?.zoom ?? 1) * 100)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    splitTopCrop: {
                                      ...(activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 }),
                                      zoom: Number(e.target.value) / 100,
                                    },
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>
                          </div>

                          {/* Main Screen Size, Fit, Position & Zoom */}
                          <div className="space-y-2 pt-1.5 border-t border-[#E3EAF1]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[#334155]">
                                Main Screen
                              </span>
                              <div className="inline-flex rounded-md border border-[#E3EAF1] bg-[#FFFFFF] p-0.5 text-[10px]">
                                {(
                                  [
                                    { id: 'cover', label: 'Full' },
                                    { id: 'contain', label: 'Fit' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      onUpdateClip(activeClip.id, {
                                        mainScreenFit: opt.id,
                                        mainScreenSize: activeClip.mainScreenSize ?? 1,
                                      })
                                    }
                                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                                      (activeClip.mainScreenFit || 'cover') === opt.id
                                        ? 'bg-[#1599D6] text-white'
                                        : 'text-[#718096] hover:text-[#172033]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <label htmlFor="qe-main-size" className="text-[#334155]">
                                    Main Size
                                  </label>
                                  <span className="font-mono tabular-nums text-[#1599D6]">
                                    {Math.round((activeClip.mainScreenSize ?? 1) * 100)}%
                                  </span>
                                </div>
                                <input
                                  id="qe-main-size"
                                  type="range"
                                  min={30}
                                  max={100}
                                  step={1}
                                  value={Math.round((activeClip.mainScreenSize ?? 1) * 100)}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      mainScreenSize: Number(e.target.value) / 100,
                                    })
                                  }
                                  className="w-full accent-[#1599D6] cursor-pointer"
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <label htmlFor="qe-main-y" className="text-[#334155]">
                                    Main Y
                                  </label>
                                  <span className="font-mono tabular-nums text-[#1599D6]">
                                    {Math.round(activeClip.mainScreenY ?? 50)}%
                                  </span>
                                </div>
                                <input
                                  id="qe-main-y"
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={Math.round(activeClip.mainScreenY ?? 50)}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      mainScreenY: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-[#1599D6] cursor-pointer"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <label htmlFor="qe-gp-x" className="text-[#334155]">
                                    Gameplay Pan X
                                  </label>
                                  <span className="font-mono tabular-nums text-[#1599D6]">
                                    {Math.round((activeClip.splitBottomCrop?.x ?? 0.5) * 100)}%
                                  </span>
                                </div>
                                <input
                                  id="qe-gp-x"
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={Math.round((activeClip.splitBottomCrop?.x ?? 0.5) * 100)}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      splitBottomCrop: {
                                        ...(activeClip.splitBottomCrop || { x: 0.5, y: 0.55, zoom: 1 }),
                                        x: Number(e.target.value) / 100,
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1599D6] cursor-pointer"
                                />
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <label htmlFor="qe-gp-zoom" className="text-[#334155]">
                                    Gameplay Zoom
                                  </label>
                                  <span className="font-mono tabular-nums text-[#1599D6]">
                                    {(activeClip.splitBottomCrop?.zoom ?? 1).toFixed(1)}x
                                  </span>
                                </div>
                                <input
                                  id="qe-gp-zoom"
                                  type="range"
                                  min={100}
                                  max={300}
                                  step={5}
                                  value={Math.round((activeClip.splitBottomCrop?.zoom ?? 1) * 100)}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      splitBottomCrop: {
                                        ...(activeClip.splitBottomCrop || { x: 0.5, y: 0.55, zoom: 1 }),
                                        zoom: Number(e.target.value) / 100,
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1599D6] cursor-pointer"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Spacing, Corner Radius, Border */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 border-t border-[#E3EAF1]">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-split-gap" className="text-[#334155]">
                                  Section Gap
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round(activeClip.splitSpacing ?? 0)}px
                                </span>
                              </div>
                              <input
                                id="qe-split-gap"
                                type="range"
                                min={0}
                                max={40}
                                step={2}
                                value={Math.round(activeClip.splitSpacing ?? 0)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    splitSpacing: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-fc-radius" className="text-[#334155]">
                                  Corner Radius
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round(activeClip.facecamCornerRadius ?? 0)}px
                                </span>
                              </div>
                              <input
                                id="qe-fc-radius"
                                type="range"
                                min={0}
                                max={36}
                                step={2}
                                value={Math.round(activeClip.facecamCornerRadius ?? 0)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    facecamCornerRadius: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <label htmlFor="qe-fc-border" className="text-[#334155]">
                                  Cam Border
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round(activeClip.facecamBorderWidth ?? 0)}px
                                </span>
                              </div>
                              <input
                                id="qe-fc-border"
                                type="range"
                                min={0}
                                max={16}
                                step={1}
                                value={Math.round(activeClip.facecamBorderWidth ?? 0)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    facecamBorderWidth: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>
                          </div>

                          {(activeClip.facecamBorderWidth ?? 0) > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="text-[#334155]">Border Color</span>
                              <div className="flex items-center gap-1.5">
                                {FACECAM_BORDER_SWATCHES.map((hex) => (
                                  <button
                                    key={hex}
                                    type="button"
                                    aria-label={`Set border color ${hex}`}
                                    onClick={() =>
                                      onUpdateClip(activeClip.id, { facecamBorderColor: hex })
                                    }
                                    style={{ backgroundColor: hex }}
                                    className={`w-5 h-5 rounded-full border cursor-pointer ${
                                      (activeClip.facecamBorderColor || '#ffffff').toLowerCase() ===
                                      hex.toLowerCase()
                                        ? 'ring-2 ring-[#1599D6]/35 border-white'
                                        : 'border-white/25'
                                    }`}
                                  />
                                ))}
                                <input
                                  type="color"
                                  aria-label="Custom facecam border color"
                                  value={activeClip.facecamBorderColor || '#ffffff'}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, { facecamBorderColor: e.target.value })
                                  }
                                  className="w-6 h-5 rounded border border-[#E3EAF1] bg-transparent cursor-pointer"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* AUDIO CONTROLS */}
                  {activeControlSection === 'audio' && (
                    <div className="space-y-3">
                      {activeControls.has('clipVolume') && (
                        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <label htmlFor="qe-clip-vol" className="text-[#334155] font-medium">
                              Original Audio Volume
                            </label>
                            <span className="font-mono tabular-nums text-[#1599D6]">
                              {Math.round((activeClip.clipVolume ?? 1) * 100)}%
                            </span>
                          </div>
                          <input
                            id="qe-clip-vol"
                            type="range"
                            min={0}
                            max={150}
                            step={5}
                            value={Math.round((activeClip.clipVolume ?? 1) * 100)}
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, {
                                clipVolume: Number(e.target.value) / 100,
                              })
                            }
                            className="w-full accent-[#1599D6] cursor-pointer"
                          />
                        </div>
                      )}

                      {activeControls.has('backgroundMusic') && (
                        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-xs font-semibold text-[#172033]">Background Music</p>
                              <p className="text-[11px] text-[#718096]">
                                Subtle groove bed under speech
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(activeClip.backgroundMusicEnabled)}
                              onClick={() =>
                                onUpdateClip(activeClip.id, {
                                  backgroundMusicEnabled: !activeClip.backgroundMusicEnabled,
                                  backgroundMusicTrack:
                                    !activeClip.backgroundMusicEnabled
                                      ? activeClip.backgroundMusicTrack &&
                                        activeClip.backgroundMusicTrack !== 'none'
                                        ? activeClip.backgroundMusicTrack
                                        : 'joyful-chess'
                                      : activeClip.backgroundMusicTrack,
                                })
                              }
                              className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                                activeClip.backgroundMusicEnabled
                                  ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                              }`}
                            >
                              {activeClip.backgroundMusicEnabled ? 'ON' : 'OFF'}
                            </button>
                          </div>

                          {activeClip.backgroundMusicEnabled && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <label htmlFor="qe-bgm-vol" className="text-[#334155]">
                                  Music Level
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round((activeClip.backgroundMusicVolume ?? 0.35) * 100)}%
                                </span>
                              </div>
                              <input
                                id="qe-bgm-vol"
                                type="range"
                                min={5}
                                max={80}
                                step={5}
                                value={Math.round((activeClip.backgroundMusicVolume ?? 0.35) * 100)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    backgroundMusicVolume: Number(e.target.value) / 100,
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {activeControls.has('soundEffects') && (
                        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-xs font-semibold text-[#172033]">Sound Effects (SFX)</p>
                              <p className="text-[11px] text-[#718096]">
                                {activeClip.sfxCues?.length
                                  ? `${activeClip.sfxCues.length} timed SFX cues`
                                  : 'Enable punchy SFX moments'}
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(activeClip.sfxEnabled)}
                              onClick={() =>
                                onUpdateClip(activeClip.id, { sfxEnabled: !activeClip.sfxEnabled })
                              }
                              className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                                activeClip.sfxEnabled
                                  ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                              }`}
                            >
                              {activeClip.sfxEnabled ? 'ON' : 'OFF'}
                            </button>
                          </div>

                          {activeClip.sfxEnabled && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <label htmlFor="qe-sfx-vol" className="text-[#334155]">
                                  SFX Volume
                                </label>
                                <span className="font-mono tabular-nums text-[#1599D6]">
                                  {Math.round((activeClip.sfxVolume ?? 1) * 100)}%
                                </span>
                              </div>
                              <input
                                id="qe-sfx-vol"
                                type="range"
                                min={20}
                                max={150}
                                step={5}
                                value={Math.round((activeClip.sfxVolume ?? 1) * 100)}
                                onChange={(e) =>
                                  onUpdateClip(activeClip.id, {
                                    sfxVolume: Number(e.target.value) / 100,
                                  })
                                }
                                className="w-full accent-[#1599D6] cursor-pointer"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {activeControls.has('audioEnhance') && (
                        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-[#172033]">Voice Polish</p>
                            <p className="text-[11px] text-[#718096]">
                              Clarity boost + noise reduction + auto volume leveling
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={Boolean(activeClip.voiceEnhance && activeClip.autoLevelAudio)}
                            onClick={() => {
                              const nextOn = !(activeClip.voiceEnhance && activeClip.autoLevelAudio);
                              onUpdateClip(activeClip.id, {
                                voiceEnhance: nextOn,
                                autoLevelAudio: nextOn,
                                noiseReduction: nextOn ? 0.35 : 0,
                              });
                            }}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                              activeClip.voiceEnhance && activeClip.autoLevelAudio
                                ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                            }`}
                          >
                            {activeClip.voiceEnhance && activeClip.autoLevelAudio ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* EFFECTS CONTROLS */}
                  {activeControlSection === 'effects' && (
                    <div className="space-y-3">
                      {activeControls.has('effectsToggle') && (
                        <div className="flex items-center justify-between rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] px-3 py-2">
                          <div>
                            <p className="text-xs font-semibold text-[#172033]">Visual Effects &amp; Color</p>
                            <p className="text-[11px] text-[#718096]">
                              {effectsActive
                                ? 'Color grade, sharpness & beat impacts active'
                                : 'Natural ungraded look'}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={effectsActive}
                            onClick={() => {
                              if (effectsActive) {
                                onUpdateClip(
                                  activeClip.id,
                                  scaleClipEffectIntensity(activeClip, 0, appliedPreset)
                                );
                              } else {
                                onUpdateClip(
                                  activeClip.id,
                                  scaleClipEffectIntensity(
                                    activeClip,
                                    controlSchemaPreset?.defaultIntensity || 65,
                                    controlSchemaPreset
                                  )
                                );
                              }
                            }}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                              effectsActive
                                ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                            }`}
                          >
                            {effectsActive ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      )}

                      {/* Stackable Effect Layers */}
                      <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3">
                        <EffectLayersPanel
                          layers={activeClip.effectLayers || []}
                          clipDuration={Math.max(1, activeClip.endTime - activeClip.startTime)}
                          onChange={(nextLayers) =>
                            onUpdateClip(activeClip.id, { effectLayers: nextLayers })
                          }
                        />
                      </div>

                      {/* Independent Creator Signature / Sign Overlay */}
                      <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3">
                        <SignaturePanel
                          signature={activeClip.signature}
                          clipDuration={Math.max(1, activeClip.endTime - activeClip.startTime)}
                          savedSignatures={savedSignatures}
                          onChange={(nextSig) =>
                            onUpdateClip(activeClip.id, { signature: nextSig })
                          }
                          onSaveSignature={onSaveSignature || (() => undefined)}
                          onDeleteSavedSignature={onDeleteSavedSignature || (() => undefined)}
                          onApplyToAll={onApplySignatureToAll}
                        />
                      </div>

                      {activeControls.has('effectIntensity') && (
                        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <label htmlFor="qe-fx-intensity" className="text-[#334155] font-medium">
                              Effect Intensity
                            </label>
                            <span className="font-mono tabular-nums text-[#1599D6]">
                              {currentIntensity}%
                            </span>
                          </div>
                          <input
                            id="qe-fx-intensity"
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={currentIntensity}
                            onChange={(e) =>
                              onUpdateClip(
                                activeClip.id,
                                scaleClipEffectIntensity(
                                  activeClip,
                                  Number(e.target.value),
                                  controlSchemaPreset
                                )
                              )
                            }
                            className="w-full accent-[#1599D6] cursor-pointer"
                          />
                        </div>
                      )}

                      {activeControls.has('hookText') && (
                        <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="qe-hook-text" className="text-xs font-semibold text-[#172033]">
                              {hookBannerUsesGamingBar
                                ? 'Opening Hook Text'
                                : 'On-Screen Text Overlay'}
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                if (hookBannerUsesGamingBar) {
                                  onUpdateClip(activeClip.id, {
                                    gamingHookBanner: {
                                      ...(activeClip.gamingHookBanner || {}),
                                      enabled: !activeClip.gamingHookBanner?.enabled,
                                    },
                                  });
                                } else {
                                  onUpdateClip(activeClip.id, {
                                    onScreenTextEnabled: !activeClip.onScreenTextEnabled,
                                  });
                                }
                              }}
                              className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                (hookBannerUsesGamingBar
                                  ? activeClip.gamingHookBanner?.enabled
                                  : activeClip.onScreenTextEnabled)
                                  ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                              }`}
                            >
                              {(hookBannerUsesGamingBar
                                ? activeClip.gamingHookBanner?.enabled
                                : activeClip.onScreenTextEnabled)
                                ? 'Visible'
                                : 'Hidden'}
                            </button>
                          </div>

                          {hookBannerUsesGamingBar ? (
                            <input
                              id="qe-hook-text"
                              type="text"
                              value={activeHookTextValue}
                              onChange={(e) => updateHookText(e.target.value)}
                              placeholder="Write your opening hook headline..."
                              className="w-full rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-3 py-2 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
                            />
                          ) : (
                            <div className="space-y-2.5">
                              {onGenerateOnScreenText && (
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-2 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-2.5 py-1.5">
                                    <Globe className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
                                    <label
                                      htmlFor="qe-relatable-language-select"
                                      className="text-[11px] font-medium text-[#334155] shrink-0"
                                    >
                                      Language
                                    </label>
                                    <select
                                      id="qe-relatable-language-select"
                                      value={relatableLanguage}
                                      onChange={(e) => {
                                        const nextLang = e.target.value as SubtitleLanguage;
                                        setRelatableLanguage(nextLang);
                                        onUpdateClip(activeClip.id, { subtitleLanguage: nextLang });
                                      }}
                                      className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[#172033] focus:outline-none cursor-pointer"
                                    >
                                      <option value="auto" className="bg-[#FFFFFF]">Auto (Match Video)</option>
                                      <option value="en" className="bg-[#FFFFFF]">English</option>
                                      <option value="hinglish" className="bg-[#FFFFFF]">Hinglish (Roman Hindi)</option>
                                      <option value="hi" className="bg-[#FFFFFF]">Hindi (हिन्दी)</option>
                                      <option value="es" className="bg-[#FFFFFF]">Spanish (Español)</option>
                                      <option value="fr" className="bg-[#FFFFFF]">French (Français)</option>
                                      <option value="de" className="bg-[#FFFFFF]">German (Deutsch)</option>
                                    </select>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      aria-label="Relatable audience or vibe"
                                      value={relatableTonePrompt}
                                      onChange={(e) => setRelatableTonePrompt(e.target.value)}
                                      placeholder="Audience or vibe (e.g. programmers, overthinking, gamer)..."
                                      className="flex-1 min-w-[160px] rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
                                    />
                                    <button
                                      type="button"
                                      disabled={isGeneratingRelatable}
                                      onClick={() => void handleGenerateRelatableOverlay()}
                                      className="h-8 px-3 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
                                    >
                                      {isGeneratingRelatable ? (
                                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                      ) : (
                                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                                      )}
                                      <span>
                                        {isGeneratingRelatable
                                          ? 'Generating...'
                                          : (activeClip.onScreenTexts?.length || 0) > 0
                                          ? 'Regenerate Relatable'
                                          : 'Generate Relatable'}
                                      </span>
                                    </button>
                                  </div>
                                  {onAiRewriteClip && (
                                    <label className="flex items-center gap-2 text-[11px] text-[#334155] cursor-pointer select-none">
                                      <input
                                        type="checkbox"
                                        checked={alsoGenTitleDesc}
                                        onChange={(e) => setAlsoGenTitleDesc(e.target.checked)}
                                        className="w-3.5 h-3.5 rounded border-[#E3EAF1] bg-[#FFFFFF] accent-sky-500 cursor-pointer"
                                      />
                                      <span>Also generate title, description &amp; caption</span>
                                    </label>
                                  )}
                                </div>
                              )}

                              {relatableGenError && (
                                <p className="text-[11px] text-amber-700">{relatableGenError}</p>
                              )}

                              {/* Style & Placement (same as Studio On-Screen Text Overlay) */}
                              <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-1.5">
                                  {(
                                    [
                                      { id: 'ae-crimson-halo', label: 'AE Crimson Halo' },
                                      { id: 'ae-white-halo', label: 'AE Soft White' },
                                      { id: 'ae-ember-red', label: 'AE Crimson Neon' },
                                      { id: 'white-box', label: 'White Label' },
                                      { id: 'banner', label: 'Dark Banner' },
                                      { id: 'bold-white', label: 'Bold White' },
                                      { id: 'lime-box', label: 'Lime Box' },
                                      { id: 'minimal', label: 'Minimal' },
                                    ] as Array<{ id: OnScreenTextStyle; label: string }>
                                  ).map((st) => (
                                    <button
                                      key={st.id}
                                      type="button"
                                      onClick={() =>
                                        onUpdateClip(activeClip.id, { onScreenTextStyle: st.id })
                                      }
                                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left cursor-pointer ${
                                        (activeClip.onScreenTextStyle || 'white-box') === st.id
                                          ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                          : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6]'
                                      }`}
                                    >
                                      {st.label}
                                    </button>
                                  ))}
                                </div>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {(
                                    [
                                      { id: 'top', label: 'Top', y: 12 },
                                      { id: 'upper-middle', label: 'Upper Mid', y: 25 },
                                      { id: 'lower-middle', label: 'Lower Mid', y: 72 },
                                    ] as Array<{ id: OnScreenTextPosition; label: string; y: number }>
                                  ).map((pos) => (
                                    <button
                                      key={pos.id}
                                      type="button"
                                      onClick={() =>
                                        onUpdateClip(activeClip.id, {
                                          onScreenTextPosition: pos.id,
                                          onScreenTextX: 50,
                                          onScreenTextY: pos.y,
                                        })
                                      }
                                      className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                                        (activeClip.onScreenTextPosition || 'top') === pos.id
                                          ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                          : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                      }`}
                                    >
                                      {pos.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Timed On-Screen Text Moments */}
                              {(activeClip.onScreenTexts?.length || 0) > 0 ? (
                                <div className="space-y-1.5">
                                  <div className="grid grid-cols-2 gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const first = (activeClip.onScreenTexts || []).find((t) =>
                                          t.text.trim()
                                        );
                                        if (!first) return;
                                        onUpdateClip(activeClip.id, {
                                          onScreenTextEnabled: true,
                                          onScreenTexts: (activeClip.onScreenTexts || []).map((t) =>
                                            t.id === first.id ? { ...t, text: first.text.trim() } : t
                                          ),
                                        });
                                        onSeekTo?.(first.start);
                                      }}
                                      className="py-1.5 px-2 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-emerald-400/50 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 text-emerald-700 hover:text-[#172033] cursor-pointer"
                                      title="Show this relatable text in On-Screen Text overlay"
                                    >
                                      <Type className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                                      <span className="truncate">Push to On-Screen</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const firstText = (activeClip.onScreenTexts || [])[0]?.text?.trim();
                                        if (!firstText) return;
                                        const baseBanner = resolveGamingHookBannerConfig(
                                          activeClip.gamingHookBanner
                                        );
                                        onUpdateClip(activeClip.id, {
                                          gamingHookBanner: {
                                            ...baseBanner,
                                            enabled: true,
                                            text: formatHookLinesFromText(firstText),
                                          },
                                        });
                                      }}
                                      className="py-1.5 px-2 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 text-[#1599D6] hover:text-[#172033] cursor-pointer"
                                      title="Push the first relatable text into the Top Hook Banner"
                                    >
                                      <Gamepad2 className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
                                      <span className="truncate">Push to Hook Banner</span>
                                    </button>
                                  </div>
                                  {(activeClip.onScreenTexts || []).map((item, idx) => (
                                    <div
                                      key={item.id}
                                      className="rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-2 space-y-1"
                                    >
                                        <div className="flex items-center justify-between text-[10px] font-mono text-[#718096]">
                                          <button
                                            type="button"
                                            onClick={() => onSeekTo?.(item.start)}
                                            className="hover:text-[#1184BA] cursor-pointer tabular-nums"
                                            title="Seek preview to this moment"
                                          >
                                            Moment {idx + 1} · {formatTimecode(item.start, true)} →{' '}
                                            {formatTimecode(item.end, true)}
                                          </button>
                                          <div className="flex items-center gap-2 font-sans">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const txt = item.text.trim();
                                                if (!txt) return;
                                                onUpdateClip(activeClip.id, {
                                                  onScreenTextEnabled: true,
                                                  onScreenTexts: (
                                                    activeClip.onScreenTexts || []
                                                  ).map((t) =>
                                                    t.id === item.id ? { ...t, text: txt } : t
                                                  ),
                                                });
                                                onSeekTo?.(item.start);
                                              }}
                                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-[#172033] cursor-pointer"
                                              title="Show this relatable text in On-Screen Text overlay"
                                            >
                                              <Type className="w-2.5 h-2.5" aria-hidden="true" />
                                              <span>On-Screen</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const txt = item.text.trim();
                                                if (!txt) return;
                                                const baseBanner = resolveGamingHookBannerConfig(
                                                  activeClip.gamingHookBanner
                                                );
                                                onUpdateClip(activeClip.id, {
                                                  gamingHookBanner: {
                                                    ...baseBanner,
                                                    enabled: true,
                                                    text: formatHookLinesFromText(txt),
                                                  },
                                                });
                                              }}
                                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#1599D6] hover:text-[#172033] cursor-pointer"
                                              title="Push this relatable text to Hook Banner"
                                            >
                                              <Gamepad2 className="w-2.5 h-2.5" aria-hidden="true" />
                                              <span>Hook Banner</span>
                                            </button>
                                            {(activeClip.onScreenTexts?.length || 0) > 1 && (
                                              <button
                                                type="button"
                                                aria-label={`Remove on-screen text ${idx + 1}`}
                                                onClick={() =>
                                                  onUpdateClip(activeClip.id, {
                                                    onScreenTexts: (
                                                      activeClip.onScreenTexts || []
                                                    ).filter((t) => t.id !== item.id),
                                                  })
                                                }
                                                className="text-[#718096] hover:text-red-400 cursor-pointer"
                                              >
                                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      <input
                                        id={idx === 0 ? 'qe-hook-text' : undefined}
                                        type="text"
                                        aria-label={`Relatable text moment ${idx + 1}`}
                                        value={item.text}
                                        onChange={(e) =>
                                          onUpdateClip(activeClip.id, {
                                            onScreenTextEnabled: true,
                                            onScreenTexts: (activeClip.onScreenTexts || []).map((t) =>
                                              t.id === item.id ? { ...t, text: e.target.value } : t
                                            ),
                                          })
                                        }
                                        placeholder="Write a short, relatable line..."
                                        className="w-full rounded-md border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
                                      />
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <input
                                  id="qe-hook-text"
                                  type="text"
                                  value={activeHookTextValue}
                                  onChange={(e) => updateHookText(e.target.value)}
                                  placeholder="Write a relatable line (e.g. POV: my brain at 2am)..."
                                  className="w-full rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] px-3 py-2 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
                                />
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  const start = Number(
                                    Math.min(
                                      Math.max(activeClip.startTime, currentTime),
                                      Math.max(activeClip.startTime, activeClip.endTime - 1)
                                    ).toFixed(2)
                                  );
                                  const end = Number(
                                    Math.min(activeClip.endTime, start + Math.min(3.5, clipDuration)).toFixed(2)
                                  );
                                  const newItem: OnScreenTextItem = {
                                    id: `ost_qe_${Date.now().toString(36)}`,
                                    text: 'POV: trying to act normal',
                                    start,
                                    end,
                                  };
                                  onUpdateClip(activeClip.id, {
                                    onScreenTextEnabled: true,
                                    onScreenTexts: [...(activeClip.onScreenTexts || []), newItem],
                                  });
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1599D6] hover:text-[#172033] cursor-pointer"
                              >
                                <Plus className="w-3 h-3" aria-hidden="true" />
                                <span>Add Timed Moment</span>
                              </button>

                              {onAiRewriteClip && (
                                <div className="pt-1 border-t border-[#E3EAF1]">
                                  <InlineTitleDescriptionBox
                                    clip={activeClip}
                                    projectId={project.id}
                                    language={relatableLanguage}
                                    tone="relatable"
                                    customFocus={relatableTonePrompt}
                                    idPrefix="qe-relatable"
                                    isExternalGenerating={isGeneratingQeTitleDesc}
                                    externalOptions={qeTitleDescOptionsByClip[activeClip.id]}
                                    externalError={qeTitleDescError}
                                    onUpdateClip={onUpdateClip}
                                    onGenerateTitleAndDescription={onAiRewriteClip}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {activeControls.has('transitions') && (
                        <div className="space-y-2 rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-3">
                          <label className="block text-xs font-semibold text-[#172033]">
                            Motion &amp; Ending Transitions
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, { beatPulse: !activeClip.beatPulse })
                              }
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                                activeClip.beatPulse
                                  ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                              }`}
                            >
                              Beat Zoom
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, {
                                  impactFlash: !activeClip.impactFlash,
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                                activeClip.impactFlash
                                  ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                              }`}
                            >
                              Impact Flash
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, {
                                  impactShake: !activeClip.impactShake,
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                                activeClip.impactShake
                                  ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                              }`}
                            >
                              Impact Shake
                            </button>
                          </div>

                          {activeClip.impactFlash && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {(
                                [
                                  { id: 'auto', label: 'Auto' },
                                  { id: 'yellow-green', label: 'Yel / Grn' },
                                  { id: 'red-blue', label: 'Red / Blue' },
                                  { id: 'yellow', label: 'Yellow' },
                                  { id: 'green', label: 'Green' },
                                  { id: 'red', label: 'Red' },
                                  { id: 'blue', label: 'Blue' },
                                  { id: 'white', label: 'White' },
                                ] as const
                              ).map((fm) => (
                                <button
                                  key={fm.id}
                                  type="button"
                                  onClick={() =>
                                    onUpdateClip(activeClip.id, { impactFlashMode: fm.id })
                                  }
                                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${
                                    (activeClip.impactFlashMode || 'auto') === fm.id
                                      ? 'bg-[#1599D6] border-[#1599D6] text-white'
                                      : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                  }`}
                                >
                                  {fm.label}
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="pt-1 flex flex-wrap gap-1.5">
                            {ENDING_TRANSITION_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onUpdateClip(activeClip.id, { endingEffect: opt.id })
                                }
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                                  (activeClip.endingEffect || 'none') === opt.id
                                    ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                                    : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#334155]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* 3. COLLAPSIBLE MORE / ADVANCED SECTION (CAMPAIGN RULES) */}
          <div
            ref={campaignSectionRef}
            className="rounded-2xl border border-[#E3EAF1] bg-[#FFFFFF] overflow-hidden"
          >
            <button
              type="button"
              aria-expanded={moreExpanded}
              onClick={() => setMoreExpanded((v) => !v)}
              className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FFFFFF] cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                {moreExpanded ? (
                  <ChevronDown className="w-4 h-4 text-[#718096] shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#718096] shrink-0" aria-hidden="true" />
                )}
                <ShieldCheck className="w-4 h-4 text-[#1599D6] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#172033]">More / Advanced · Campaign Rules</span>
                  <p className="text-[11px] text-[#718096] truncate">
                    {activeCampaign && campaignCompliance
                      ? `${activeCampaign.name} · ${campaignCompliance.counts.passed}/${campaignCompliance.counts.total} passed`
                      : 'Attach AI-imported campaign rules for paid clipping bounties'}
                  </p>
                </div>
              </div>
              {activeCampaign && campaignCompliance && (
                <span
                  className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                    campaignCompliance.counts.failed > 0
                      ? 'text-red-700'
                      : campaignCompliance.counts.warnings > 0 || campaignCompliance.counts.unclear > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {campaignCompliance.counts.failed > 0
                    ? `${campaignCompliance.counts.failed} Failed`
                    : `${campaignCompliance.counts.passed}/${campaignCompliance.counts.total} Passed`}
                </span>
              )}
            </button>

            {moreExpanded && (
              <div className="p-3 pt-0 border-t border-[#E3EAF1]">
                <CampaignRulesPanel
                  project={project}
                  allProjects={allProjects}
                  clip={activeClip}
                  exportQuality={exportQuality}
                  campaigns={campaigns}
                  activeCampaign={activeCampaign}
                  report={campaignCompliance}
                  isRunningAiCheck={isRunningAiCheck}
                  aiCheckError={aiCheckError}
                  onSelectCampaign={(id) => {
                    setAiCheckError(null);
                    void onSelectProjectCampaign?.(project.id, id);
                  }}
                  onOpenNewCampaign={() => {
                    setEditingCampaign(null);
                    setCampaignModalOpen(true);
                  }}
                  onOpenEditCampaign={(profile) => {
                    setEditingCampaign(profile);
                    setCampaignModalOpen(true);
                  }}
                  onDuplicateCampaign={(profile) => void handleDuplicateCampaignProfile(profile)}
                  onDeleteCampaign={(id) => {
                    void onDeleteCampaign?.(id);
                  }}
                  onUpdateClip={onUpdateClip}
                  onExportQualityChange={setExportQuality}
                  onRunAiCheck={() => void handleRunAiCampaignCheck()}
                />
              </div>
            )}
          </div>
        </section>
      </div>

      <FacecamSelectorModal
        open={facecamModalOpen}
        project={project}
        clip={activeClip}
        currentTime={currentTime}
        detectingFacecam={detectingFacecam}
        detectError={facecamDetectError}
        onRunAutoDetect={() => handleRunAutoDetectFacecam(activeClip)}
        onApplySelection={(patch) => onUpdateClip(activeClip.id, patch)}
        onClose={() => setFacecamModalOpen(false)}
      />

      <CampaignProfileModal
        open={campaignModalOpen}
        initialProfile={editingCampaign}
        availableProjects={allProjects}
        currentProjectId={project.id}
        onClose={() => {
          setCampaignModalOpen(false);
          setEditingCampaign(null);
        }}
        onSave={handleSaveCampaignProfile}
      />

      <StudioExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        clip={activeClip}
        exportQuality={exportQuality}
        onExportQualityChange={setExportQuality}
        onUpdateClip={onUpdateClip}
        isExporting={isExporting}
        isStoppingExport={isStoppingExport}
        exportStage={exportStage}
        exportError={exportError}
        onStartExport={handleStartExport}
        onCancelExport={onCancelExport ? () => void handleCancelExportClick() : undefined}
        onDownloadSrt={handleDownloadSrt}
        latestExportForActive={latestExportForActive}
        isDownloadingExport={isDownloadingExport}
        downloadProgressPct={downloadProgressPct}
        onDownloadExport={handleDownloadExport}
        exportsForProject={exportsForProject}
        campaignReport={campaignCompliance}
        onJumpToCampaignRules={() => {
          setMoreExpanded(true);
          window.setTimeout(() => {
            campaignSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }, 80);
        }}
        selectedPlatform={activeClip.targetPlatform}
        onSelectPlatform={(platform) => onUpdateClip(activeClip.id, { targetPlatform: platform })}
      />

      <BatchExportModal
        isOpen={batchExportOpen}
        clips={project.clips.filter((c) => selectedBatchClipIds.includes(c.id))}
        projectName={project.originalName}
        onClose={() => setBatchExportOpen(false)}
        onExportSingleClip={(clip) => onExportClip(clip, exportQuality)}
      />
    </div>
  );
}
