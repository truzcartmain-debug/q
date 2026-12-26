import React, { useRef } from 'react';
import {
  ArrowUpDown,
  AudioLines,
  Crop,
  Crosshair,
  FileText,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Gamepad2,
  Gauge,
  Globe,
  Loader2,
  Mic,
  Music,
  Palette,
  Play,
  Plus,
  RotateCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
  Tv,
  Type,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { EffectLayersPanel } from '../EffectLayersPanel';
import { StudioAiAssistant } from '../StudioAiAssistant';
import {
  AiEditStyle,
  AiExecutionMode,
  AiRewriteOption,
  AiRewritePlatform,
  AiRewriteTone,
  AspectRatio,
  CaptionAnimation,
  CaptionBeat,
  CaptionSize,
  CaptionStyle,
  ClipCandidate,
  CropMode,
  EndingEffect,
  FlashColor,
  GamingHookBannerAnimation,
  ImpactFlashMode,
  OnScreenTextAiMode,
  OnScreenTextAnimation,
  OnScreenTextItem,
  OnScreenTextPosition,
  OnScreenTextStyle,
  SfxId,
  SfxIntensity,
  SkullFramingMode,
  SplitDirection,
  SplitFacecamCandidate,
  SplitFacecamKeyframe,
  SplitRegionConfig,
  StudioContentType,
  StudioRightTab,
  StudioSelectedElement,
  SubtitleLanguage,
  VideoMode,
  VideoProject,
} from '../../types';
import { apiFetch, safeParseJson } from '../../lib/api';
import { FacecamSelectorModal } from '../FacecamSelectorModal';
import {
  COLOR_GRADE_PRESETS,
  HIGH_QUALITY_CC_PATCH,
} from '../../lib/colorCorrection';
import {
  DEFAULT_GAMING_HOOK_BANNER,
  formatHookLinesFromText,
  resolveGamingHookBannerConfig,
} from '../../lib/gamingHookBanner';
import { pickAutoEndingEmoji } from '../../lib/endingEmojis';
import { AI_EDIT_STYLES } from '../../lib/autoEditTimeline';
import { computeBackgroundMusicPlan, formatMusicClock } from '../../lib/backgroundMusic';
import { splitBeatIntoTwoLines } from '../../lib/neonOutline';
import { buildNormalizedSocialContent } from '../../lib/aiEditingQuality';
import { clampCaptionMaxWords, formatSocialCaptionWithHashtags, pickFullOnScreenText } from '../../lib/captionPhrase';
import { InlineTitleDescriptionBox } from '../InlineTitleDescriptionBox';
import { getSkullEndingTiming, resolveSkullConfig } from '../../lib/skullEnding';
import {
  getEffectiveHookScore,
  getEffectiveHookWindow,
  getHookScoreTone,
  HOOK_PRIORITY_THRESHOLD,
} from '../../lib/hookRanking';
import { SFX_CATALOG } from '../../data/sfxLibrary';
import {
  downloadSrtFile,
  formatDurationLabel,
  formatTimecode,
  getScoreLabel,
  normalizeUnitMixRatio,
  RawSubtitleCue,
  SubtitleUploadTimingMode,
} from '../../utils/format';
import { CaptionPositionControls } from '../CaptionPositionControls';
import { CinematicGlowControls } from '../CinematicGlowControls';
import { CompactNumberInput } from '../CompactNumberInput';
import { GamingHookBannerControls } from '../GamingHookBannerControls';
import { CollapsibleToolGroup } from '../StudioToolSystem';
import { WordPhraseController } from '../WordPhraseController';

export type StudioEffectsSubFocus = 'fx' | 'onscreen' | 'hook';

const RIGHT_TABS: Array<{
  id: StudioRightTab;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  tooltip: string;
}> = [
  { id: 'video', label: 'Video', icon: Film, tooltip: 'Aspect ratio, reframe, pan/zoom, split camera, speed, opacity & trim' },
  { id: 'audio', label: 'Audio', icon: Volume2, tooltip: 'Volume, fades, noise reduction, voice polish, BGM & SFX' },
  { id: 'captions', label: 'Captions', icon: Subtitles, tooltip: 'Auto captions, fonts, karaoke highlight, background, SRT & beats' },
  { id: 'effects', label: 'Effects', icon: Wand2, tooltip: 'Color grade, sharpness, motion FX, on-screen text, hook banner & ending graphics' },
  { id: 'ai', label: 'AI', icon: Sparkles, tooltip: 'AI Auto-Kit, Auto-Edit, 2s Hook Detector, smart trim & hook rewriter' },
];

export interface StudioRightInspectorProps {
  activeTab: StudioRightTab;
  onTabChange: (tab: StudioRightTab) => void;
  effectsSubFocus?: StudioEffectsSubFocus;
  contentType: StudioContentType;
  showAllSpecialtyTools: boolean;
  selectedElement: StudioSelectedElement;
  onClearSelectedElement: () => void;
  project: VideoProject;
  allProjects: VideoProject[];
  activeClip: ClipCandidate;
  videoMode: VideoMode;
  onSwitchVideoMode?: (mode: VideoMode) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  currentTime: number;
  onSeekTo: (time: number) => void;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  setCropModalTarget: (target: 'top' | 'bottom' | null) => void;
  topCrop: SplitRegionConfig;
  bottomCrop: SplitRegionConfig;
  splitRatio: number;
  handleTurnOffSplitScreen: () => void;
  buildDisableSplitDecisions: (clip: ClipCandidate) => ClipCandidate['aiEditDecisions'];
  // Audio / SFX
  previewSfx: (sfxId: SfxId) => void;
  addSfxAtPlayhead: (sfxId: SfxId, explicitFlash?: FlashColor) => void;
  updateSfxCue: (cueId: string, patch: Partial<import('../../types').SfxCue>) => void;
  removeSfxCue: (cueId: string) => void;
  sfxIntensity: SfxIntensity;
  onSfxIntensityChange: (intensity: SfxIntensity) => void;
  sfxSearch: string;
  onSfxSearchChange: (q: string) => void;
  isGeneratingSfx: boolean;
  onAutoSfxWithFeedback: () => Promise<void>;
  // Captions / Subtitles
  activeSubtitleLang: SubtitleLanguage;
  onSubtitleLangChange: (lang: SubtitleLanguage) => void;
  isSyncingCaptions: boolean;
  captionSyncError?: string | null;
  captionSyncNotice?: string | null;
  onSyncCaptions: (clip: ClipCandidate, language?: SubtitleLanguage) => Promise<void>;
  isAutoSubtitlingAll: boolean;
  onAutoSubtitleAll?: (language?: SubtitleLanguage, forceAll?: boolean) => Promise<void>;
  onAutoSubtitleAllClips: (forceAll?: boolean) => Promise<void>;
  toggleCaptionsEnabled: () => void;
  resolveVisibleCaptionStyle: (clip: ClipCandidate) => CaptionStyle;
  captionStyleChoices: Array<{ id: CaptionStyle; label: string }>;
  captionAnimationChoices: Array<{ id: CaptionAnimation; label: string }>;
  selectCaptionAnimation: (animId: CaptionAnimation) => void;
  isCinematicGlowMixActive: boolean;
  isNewColorCombosActive: boolean;
  selectCinematicGlowMixAll: () => void;
  selectNewColorCombosMix: () => void;
  shuffleCinematicGlowColors: () => void;
  renderNeonOutlineControls: () => React.ReactNode;
  renderSkullPackControls: (compact?: boolean) => React.ReactNode;
  subtitleUploadTiming: SubtitleUploadTimingMode;
  onSubtitleUploadTimingChange: (mode: SubtitleUploadTimingMode) => void;
  subtitleUploadStatus: string | null;
  subtitleUploadError: string | null;
  uploadedSrtCache: Record<string, { rawCues: RawSubtitleCue[]; fileName: string; mode: SubtitleUploadTimingMode }>;
  onReapplyUploadedSubtitles: (
    targetClip: ClipCandidate,
    rawCues: RawSubtitleCue[],
    fileName: string,
    mode: SubtitleUploadTimingMode
  ) => void;
  onTriggerSubtitleUpload: () => void;
  // On-Screen text
  onScreenAiMode: OnScreenTextAiMode;
  onOnScreenAiModeChange: (mode: OnScreenTextAiMode) => void;
  onScreenPrompt: string;
  onOnScreenPromptChange: (val: string) => void;
  isGeneratingOnScreen: boolean;
  onGenerateOnScreen: (
    modeOverride?: OnScreenTextAiMode,
    opts?: { preserveExistingOverlayStyle?: boolean; language?: SubtitleLanguage }
  ) => Promise<void>;
  onScreenAnimationChoices: Array<{ id: OnScreenTextAnimation; label: string }>;
  // AI Tools & Hook Detector & Rewrite
  aiMode: AiExecutionMode;
  onAiModeChange?: (mode: AiExecutionMode) => void;
  isRegeneratingAll: boolean;
  onRegenerateAllAiWithFeedback: () => Promise<void>;
  toggleAllAiLayers: () => void;
  selectedAutoEditStyle: AiEditStyle;
  onSelectAutoEditStyle: (style: AiEditStyle) => void;
  isRunningAutoEdit: boolean;
  onAutoEditClip?: (
    clip: ClipCandidate,
    style: AiEditStyle
  ) => Promise<{ summary: string; decisionsCount: number } | null>;
  onRunAutoEdit: (styleOverride?: AiEditStyle) => Promise<void>;
  autoEditStatusNote: string | null;
  isAiTrimming: boolean;
  onAiSmartTrim: () => Promise<void>;
  aiTrimNote: string | null;
  isAiEditing: boolean;
  onAiEditAction: (mode: 'polish' | 'custom', customText?: string) => Promise<void>;
  aiEditPrompt: string;
  onAiEditPromptChange: (val: string) => void;
  aiEditNote: string | null;
  applyViralReactionPreset: () => void;
  aiRewriteTone: AiRewriteTone;
  onAiRewriteToneChange: (t: AiRewriteTone) => void;
  isAiRewriting: boolean;
  onAiRewrite: () => Promise<void>;
  aiRewriteOptions: AiRewriteOption[];
  onAiRewriteClip: (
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
  onDetectClipHook?: (clip: ClipCandidate) => Promise<import('../../types').HookAnalysis | null>;
  onDetectProjectHooks?: (scanMode: 'clips' | 'discover') => Promise<unknown>;
  isDetectingClipHook: boolean;
  isDetectingProjectHooks: 'clips' | 'discover' | null;
  onRunSingleClipHookScan: () => Promise<void>;
  onRunProjectHookScan: (scanMode: 'clips' | 'discover') => Promise<void>;
  hookDetectorError: string | null;
  hookDetectorNote: string | null;
  onOpenSettings: () => void;
  highlightedToolAnchor: string | null;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

export function StudioRightInspector({
  activeTab,
  onTabChange,
  effectsSubFocus,
  contentType,
  showAllSpecialtyTools,
  selectedElement,
  onClearSelectedElement,
  project,
  allProjects,
  activeClip,
  videoMode,
  onSwitchVideoMode,
  onUpdateClip,
  currentTime,
  onSeekTo,
  playbackRate,
  onPlaybackRateChange,
  isMuted,
  onToggleMute,
  setCropModalTarget,
  topCrop,
  bottomCrop,
  splitRatio,
  handleTurnOffSplitScreen,
  buildDisableSplitDecisions,
  previewSfx,
  addSfxAtPlayhead,
  updateSfxCue,
  removeSfxCue,
  sfxIntensity,
  onSfxIntensityChange,
  sfxSearch,
  onSfxSearchChange,
  isGeneratingSfx,
  onAutoSfxWithFeedback,
  activeSubtitleLang,
  onSubtitleLangChange,
  isSyncingCaptions,
  captionSyncError,
  captionSyncNotice,
  onSyncCaptions,
  isAutoSubtitlingAll,
  onAutoSubtitleAll,
  onAutoSubtitleAllClips,
  toggleCaptionsEnabled,
  resolveVisibleCaptionStyle,
  captionStyleChoices,
  captionAnimationChoices,
  selectCaptionAnimation,
  isCinematicGlowMixActive,
  isNewColorCombosActive,
  selectCinematicGlowMixAll,
  selectNewColorCombosMix,
  shuffleCinematicGlowColors,
  renderNeonOutlineControls,
  renderSkullPackControls,
  subtitleUploadTiming,
  onSubtitleUploadTimingChange,
  subtitleUploadStatus,
  subtitleUploadError,
  uploadedSrtCache,
  onReapplyUploadedSubtitles,
  onTriggerSubtitleUpload,
  onScreenAiMode,
  onOnScreenAiModeChange,
  onScreenPrompt,
  onOnScreenPromptChange,
  isGeneratingOnScreen,
  onGenerateOnScreen,
  onScreenAnimationChoices,
  aiMode,
  onAiModeChange,
  isRegeneratingAll,
  onRegenerateAllAiWithFeedback,
  toggleAllAiLayers,
  selectedAutoEditStyle,
  onSelectAutoEditStyle,
  isRunningAutoEdit,
  onAutoEditClip,
  onRunAutoEdit,
  autoEditStatusNote,
  isAiTrimming,
  onAiSmartTrim,
  aiTrimNote,
  isAiEditing,
  onAiEditAction,
  aiEditPrompt,
  onAiEditPromptChange,
  aiEditNote,
  applyViralReactionPreset,
  aiRewriteTone,
  onAiRewriteToneChange,
  isAiRewriting,
  onAiRewrite,
  aiRewriteOptions,
  onAiRewriteClip,
  onDetectClipHook,
  onDetectProjectHooks,
  isDetectingClipHook,
  isDetectingProjectHooks,
  onRunSingleClipHookScan,
  onRunProjectHookScan,
  hookDetectorError,
  hookDetectorNote,
  onOpenSettings,
  highlightedToolAnchor,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}: StudioRightInspectorProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [studioFacecamModalOpen, setStudioFacecamModalOpen] = React.useState(false);
  const [detectingStudioFacecam, setDetectingStudioFacecam] = React.useState(false);
  const [studioFacecamError, setStudioFacecamError] = React.useState<string | null>(null);
  const [alsoGenTitleDesc, setAlsoGenTitleDesc] = React.useState(false);
  const [isGeneratingInlineMeta, setIsGeneratingInlineMeta] = React.useState(false);
  const [inlineMetaOptionsByClip, setInlineMetaOptionsByClip] = React.useState<
    Record<string, AiRewriteOption[]>
  >({});
  const [inlineMetaError, setInlineMetaError] = React.useState<string | null>(null);

  const runInlineTitleDescGeneration = async (
    targetClip: ClipCandidate,
    tone: AiRewriteTone,
    focus: string
  ) => {
    setIsGeneratingInlineMeta(true);
    setInlineMetaError(null);
    try {
      const opts = await onAiRewriteClip(targetClip, tone, {
        platform: 'all',
        language: activeSubtitleLang,
        includeHashtags: true,
        customFocus: focus.trim(),
        projectId: project.id,
      });
      if (!opts || opts.length === 0) {
        setInlineMetaError('Could not generate title, description & caption right now.');
        return;
      }
      setInlineMetaOptionsByClip((prev) => ({ ...prev, [targetClip.id]: opts }));
      const first = opts[0];
      const socialContent = buildNormalizedSocialContent({
        title: first.title || targetClip.title,
        description: first.description,
        socialCaption: first.socialCaption || first.caption,
        hashtags: first.hashtags,
        hook: first.hook || targetClip.hook,
        reason: targetClip.reason,
        platform: targetClip.socialContent?.platform || 'youtube',
      });
      const formattedCaption = formatSocialCaptionWithHashtags(
        socialContent.socialCaption,
        socialContent.hashtags,
        true
      );
      onUpdateClip(targetClip.id, {
        title: socialContent.videoTitle,
        hook: first.hook || targetClip.hook,
        socialCaption: formattedCaption,
        socialContent: {
          ...socialContent,
          socialCaption: formattedCaption,
        },
      });
    } catch (err) {
      setInlineMetaError(
        err instanceof Error ? err.message : 'Failed to generate title, description & caption.'
      );
    } finally {
      setIsGeneratingInlineMeta(false);
    }
  };

  const handleRunStudioAutoDetectFacecam = async () => {
    if (detectingStudioFacecam) return;
    setDetectingStudioFacecam(true);
    setStudioFacecamError(null);
    try {
      const res = await apiFetch(
        `/api/videos/${encodeURIComponent(project.id)}/clips/${encodeURIComponent(activeClip.id)}/detect-facecam`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clip: activeClip,
            aspectRatio: activeClip.aspectRatio,
            splitDirection: activeClip.splitDirection || 'top-bottom',
            splitRatio: activeClip.splitRatio ?? 0.38,
            splitSpacing: activeClip.splitSpacing ?? 6,
            facecamSize: activeClip.facecamSize ?? 1,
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
        recommendedRegion?: SplitRegionConfig;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Auto facecam detection failed.');
      if (data.detected && data.recommendedRegion) {
        onUpdateClip(activeClip.id, {
          cropMode: 'split',
          splitTopCrop: data.recommendedRegion,
          facecamCandidates: data.candidates || [],
          facecamKeyframes:
            data.keyframes && data.keyframes.length > 0 ? data.keyframes : activeClip.facecamKeyframes,
          facecamAutoDetected: true,
          facecamManualOverride: false,
          facecamDetectionStatus: data.uncertain ? 'uncertain' : 'detected',
          facecamDetectionWarning: data.warning || undefined,
          facecamDetectionConfidence: data.confidence,
        });
      } else {
        onUpdateClip(activeClip.id, {
          cropMode: 'split',
          facecamCandidates: data.candidates || [],
          facecamAutoDetected: false,
          facecamDetectionStatus: data.uncertain ? 'uncertain' : 'failed',
          facecamDetectionWarning:
            data.warning || 'Could not confirm webcam box automatically. Draw it manually.',
          facecamDetectionConfidence: data.confidence,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Facecam detection failed.';
      setStudioFacecamError(msg);
    } finally {
      setDetectingStudioFacecam(false);
    }
  };

  const aspectChoices: Array<{ id: AspectRatio; label: string }> = [
    { id: '9:16', label: '9:16' },
    { id: '1:1', label: '1:1' },
    { id: '16:9', label: '16:9' },
  ];

  const cropChoices: Array<{ id: CropMode; label: string }> = [
    { id: 'fill', label: 'Smart Fill' },
    { id: 'fit', label: 'Whole Video' },
    { id: 'split', label: 'Reaction Split' },
  ];

  const otherLibraryProjects = allProjects.filter((p) => p.id !== project.id);
  const scoreTone = getScoreLabel(activeClip.viralityScore);
  const activeHookScore = getEffectiveHookScore(activeClip);
  const activeHookTone = getHookScoreTone(activeHookScore);
  const activeHookWindow = getEffectiveHookWindow(activeClip);
  const resolvedSkullCfg = resolveSkullConfig(
    activeClip.skullConfig,
    activeClip.cropMode,
    activeClip.splitRatio
  );

  const selectedContextLabel =
    selectedElement === 'clip'
      ? 'Video & Framing'
      : selectedElement === 'overlay'
      ? 'Overlays & Hook Bar'
      : selectedElement === 'audio'
      ? 'Audio, Music & SFX'
      : selectedElement === 'caption'
      ? 'Captions & Subtitles'
      : 'Inspector';

  const clipDur = Math.max(0.5, activeClip.endTime - activeClip.startTime);

  const isGamingContext =
    contentType === 'gaming' || contentType === 'general' || showAllSpecialtyTools;
  const isVoiceContext =
    contentType === 'podcast' ||
    contentType === 'talking-head' ||
    contentType === 'general' ||
    showAllSpecialtyTools;
  const showSplitControls = true;

  // TAB 1: VIDEO (Aspect ratio, Crop & reframe, Position/Scale/Rotation, Pan & zoom, Split facecam, Speed, Opacity, Trim)
  const renderVideoTab = () => {
    const vidZoom = Number(activeClip.videoZoom ?? 1);
    const focusY = Number(activeClip.focusY ?? 0.5);
    const vidRotation = Number(activeClip.videoRotation ?? 0);
    const vidOpacity = typeof activeClip.videoOpacity === 'number' ? activeClip.videoOpacity : 1;
    const vidFlipH = Boolean(activeClip.videoFlipH);
    const vidFlipV = Boolean(activeClip.videoFlipV);
    const isTransformModified =
      Math.abs(vidZoom - 1) > 0.01 ||
      Math.abs(activeClip.focusX - 0.5) > 0.01 ||
      Math.abs(focusY - 0.5) > 0.01 ||
      Math.abs(vidRotation) > 0.1 ||
      Math.abs(vidOpacity - 1) > 0.01 ||
      vidFlipH ||
      vidFlipV;

    return (
      <div className="space-y-3 animate-ui-enter">
        {/* Aspect Ratio & Crop/Reframe */}
        <CollapsibleToolGroup
          title="Aspect Ratio & Reframe"
          summary={`${activeClip.aspectRatio} · ${activeClip.cropMode}`}
          icon={Crop}
          defaultOpen={true}
          forceOpen={highlightedToolAnchor === 'tool-normal-framing'}
          toolAnchorId="tool-normal-framing"
          isHighlighted={highlightedToolAnchor === 'tool-normal-framing'}
          headerRight={
            isTransformModified ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(activeClip.id, {
                    videoZoom: 1,
                    focusX: 0.5,
                    focusY: 0.5,
                    videoRotation: 0,
                    videoOpacity: 1,
                    videoFlipH: false,
                    videoFlipV: false,
                  })
                }
                className="text-[10px] font-semibold text-[#1599D6] hover:text-[#172033] underline cursor-pointer"
              >
                Reset
              </button>
            ) : undefined
          }
        >
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[#334155]">Aspect Ratio</label>
            <div className="grid grid-cols-3 gap-1.5">
              {aspectChoices.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateClip(activeClip.id, { aspectRatio: opt.id })}
                  className={`py-1.5 rounded-lg text-xs font-mono font-medium transition-all cursor-pointer border ${
                    activeClip.aspectRatio === opt.id
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6] hover:text-[#172033]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <label className="block text-[11px] font-medium text-[#334155]">Crop &amp; Reframe</label>
            <div className="grid grid-cols-4 gap-1.5">
              {cropChoices.map((opt) => {
                const isSelected =
                  opt.id === 'split'
                    ? activeClip.cropMode === 'split' && activeClip.splitDirection !== 'circle'
                    : activeClip.cropMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (opt.id === 'split') {
                        onUpdateClip(activeClip.id, {
                          cropMode: 'split',
                          splitDirection:
                            activeClip.splitDirection === 'circle'
                              ? 'top-bottom'
                              : activeClip.splitDirection || 'top-bottom',
                          splitSource: activeClip.splitSource || 'self',
                          splitRatio: activeClip.splitRatio ?? 0.42,
                          splitDivider: activeClip.splitDivider ?? true,
                          splitTopCrop: activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 },
                          splitBottomCrop: activeClip.splitBottomCrop || { x: 0.5, y: 0.72, zoom: 1 },
                        });
                      } else if (opt.id === 'fit') {
                        const curZ = Number(activeClip.videoZoom ?? 1);
                        onUpdateClip(
                          activeClip.id,
                          curZ > 1.02
                            ? { cropMode: 'fit', videoZoom: 1, focusX: 0.5, focusY: 0.5 }
                            : { cropMode: 'fit' }
                        );
                      } else {
                        onUpdateClip(activeClip.id, { cropMode: opt.id });
                      }
                    }}
                    className={`py-1.5 px-1 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                      isSelected
                        ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6] hover:text-[#172033]'
                    }`}
                  >
                    {opt.label}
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
                    splitTopCrop: activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 },
                    splitBottomCrop: activeClip.splitBottomCrop || { x: 0.5, y: 0.5, zoom: 1 },
                    facecamCircleX: activeClip.facecamCircleX ?? 50,
                    facecamCircleY: activeClip.facecamCircleY ?? 18,
                    facecamCircleSize: activeClip.facecamCircleSize ?? 38,
                    facecamBorderWidth:
                      (activeClip.facecamBorderWidth ?? 0) > 0
                        ? activeClip.facecamBorderWidth
                        : 4,
                    facecamBorderColor: activeClip.facecamBorderColor || '#ffffff',
                  })
                }
                className={`py-1.5 px-1 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                  activeClip.cropMode === 'split' && activeClip.splitDirection === 'circle'
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6] hover:text-[#172033]'
                }`}
              >
                Circle
              </button>
            </div>
          </div>

          {activeClip.cropMode !== 'split' && (
            <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#E3EAF1]">
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(activeClip.id, {
                    cropMode: 'fit',
                    videoZoom: 1,
                    focusX: 0.5,
                    focusY: 0.5,
                  })
                }
                className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                  activeClip.cropMode === 'fit' && Math.abs(vidZoom - 1) <= 0.02
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                }`}
              >
                Blur Backdrop
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(activeClip.id, {
                    cropMode: 'fill',
                    videoZoom: 0.8,
                    focusX: 0.5,
                    focusY: 0.5,
                  })
                }
                className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                  activeClip.cropMode === 'fill' && vidZoom <= 0.82
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                }`}
              >
                Black Frame (0.8x)
              </button>
            </div>
          )}
        </CollapsibleToolGroup>

        {/* Position, Scale, Pan/Zoom & Rotation */}
        <CollapsibleToolGroup
          title="Position, Scale, Pan & Rotation"
          summary={`${Math.round(vidZoom * 100)}% · ${Math.round(vidRotation)}°`}
          icon={RotateCw}
          defaultOpen={true}
        >
          {activeClip.cropMode !== 'split' && (
            <>
              {/* Pan & Zoom Quick Presets */}
              <div className="space-y-1">
                <span className="block text-[10px] font-medium text-[#718096]">Pan &amp; Zoom Focus Presets</span>
                <div className="grid grid-cols-4 gap-1 text-[10px]">
                  {[
                    { label: 'Center', patch: { focusX: 0.5, focusY: 0.5, videoZoom: 1 } },
                    { label: 'Face Top', patch: { focusX: 0.5, focusY: 0.28, videoZoom: 1.2 } },
                    { label: 'Left Crop', patch: { focusX: 0.25, focusY: 0.5, videoZoom: 1.15 } },
                    { label: 'Right Crop', patch: { focusX: 0.75, focusY: 0.5, videoZoom: 1.15 } },
                  ].map((pz) => (
                    <button
                      key={pz.label}
                      type="button"
                      onClick={() => onUpdateClip(activeClip.id, pz.patch)}
                      className="py-1 px-1 rounded border border-[#E3EAF1] bg-[#F0F5FA] hover:border-[#1599D6] text-[#172033] cursor-pointer whitespace-nowrap"
                    >
                      {pz.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#334155]">Scale (Zoom)</span>
                  <CompactNumberInput
                    ariaLabel="Video scale zoom level"
                    value={vidZoom}
                    min={0.5}
                    max={3}
                    step={0.02}
                    decimals={2}
                    suffix="x"
                    onChange={(v) => onUpdateClip(activeClip.id, { videoZoom: v })}
                  />
                </div>
                <input
                  id="video-zoom-slider"
                  type="range"
                  min={0.5}
                  max={3}
                  step={0.02}
                  value={vidZoom}
                  onChange={(e) => onUpdateClip(activeClip.id, { videoZoom: Number(e.target.value) })}
                  className="w-full accent-[#1599D6] cursor-pointer"
                />
                <div className="grid grid-cols-5 gap-1 text-[10px] font-mono">
                  {[0.8, 1, 1.25, 1.5, 2].map((zOpt) => (
                    <button
                      key={zOpt}
                      type="button"
                      onClick={() => onUpdateClip(activeClip.id, { videoZoom: zOpt })}
                      className={`py-1 rounded border cursor-pointer whitespace-nowrap ${
                        Math.abs(vidZoom - zOpt) < 0.015
                          ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                          : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6]'
                      }`}
                    >
                      {zOpt === 0.8 ? 'Full' : zOpt === 1 ? '1.0x' : `${zOpt}x`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E3EAF1]">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#334155]">Position X</span>
                    <CompactNumberInput
                      ariaLabel="Horizontal focus percentage"
                      value={activeClip.focusX}
                      min={0}
                      max={1}
                      step={0.01}
                      displayScale={100}
                      decimals={0}
                      suffix="%"
                      onChange={(v) => onUpdateClip(activeClip.id, { focusX: v })}
                    />
                  </div>
                  <input
                    id="focus-x-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={activeClip.focusX}
                    onChange={(e) => onUpdateClip(activeClip.id, { focusX: Number(e.target.value) })}
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#334155]">Position Y</span>
                    <CompactNumberInput
                      ariaLabel="Vertical focus percentage"
                      value={focusY}
                      min={0}
                      max={1}
                      step={0.01}
                      displayScale={100}
                      decimals={0}
                      suffix="%"
                      onChange={(v) => onUpdateClip(activeClip.id, { focusY: v })}
                    />
                  </div>
                  <input
                    id="focus-y-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={focusY}
                    onChange={(e) => onUpdateClip(activeClip.id, { focusY: Number(e.target.value) })}
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
              </div>
            </>
          )}

          {/* Rotation */}
          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#334155]">Rotation</span>
              <CompactNumberInput
                ariaLabel="Video rotation in degrees"
                value={vidRotation}
                min={-180}
                max={180}
                step={1}
                decimals={0}
                suffix="°"
                onChange={(v) => onUpdateClip(activeClip.id, { videoRotation: v })}
              />
            </div>
            <input
              type="range"
              aria-label="Video rotation"
              min={-180}
              max={180}
              step={1}
              value={vidRotation}
              onChange={(e) => onUpdateClip(activeClip.id, { videoRotation: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
            <div className="grid grid-cols-4 gap-1 text-[10px] font-mono">
              {[0, -90, 90, 180].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => onUpdateClip(activeClip.id, { videoRotation: deg })}
                  className={`py-1 rounded border cursor-pointer ${
                    Math.round(vidRotation) === deg
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6]'
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1.5">
              <button
                type="button"
                aria-pressed={vidFlipH}
                onClick={() => onUpdateClip(activeClip.id, { videoFlipH: !vidFlipH })}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  vidFlipH
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6] hover:text-[#172033]'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Flip H</span>
              </button>
              <button
                type="button"
                aria-pressed={vidFlipV}
                onClick={() => onUpdateClip(activeClip.id, { videoFlipV: !vidFlipV })}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  vidFlipV
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6] hover:text-[#172033]'
                }`}
              >
                <FlipVertical2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Flip V</span>
              </button>
            </div>
          </div>
        </CollapsibleToolGroup>

        {/* Split-Screen & Facecam */}
        {showSplitControls && (
          <CollapsibleToolGroup
            title="Split Screen & Facecam"
            summary={
              activeClip.cropMode === 'split'
                ? activeClip.splitDirection === 'circle'
                  ? `Circle ${Math.round(activeClip.facecamCircleSize ?? 38)}%`
                  : `${Math.round(splitRatio * 100)}/${Math.round((1 - splitRatio) * 100)}`
                : 'Off'
            }
            icon={Tv}
            defaultOpen={activeClip.cropMode === 'split'}
            forceOpen={highlightedToolAnchor === 'tool-normal-streamer'}
            toolAnchorId="tool-normal-streamer"
            isHighlighted={highlightedToolAnchor === 'tool-normal-streamer'}
            headerRight={
              activeClip.cropMode === 'split' ? (
                <button
                  type="button"
                  onClick={handleTurnOffSplitScreen}
                  className="px-2 py-0.5 rounded border border-[#E3EAF1] bg-[#F0F5FA] text-[10px] font-semibold text-[#172033] hover:text-[#172033] cursor-pointer"
                >
                  Turn Off
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(activeClip.id, {
                      cropMode: 'split',
                      splitSource: activeClip.splitSource || 'self',
                      splitRatio: activeClip.splitRatio ?? 0.42,
                      splitDivider: activeClip.splitDivider ?? true,
                      splitTopCrop: topCrop,
                      splitBottomCrop: bottomCrop,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[#1599D6] text-white text-[10px] font-semibold cursor-pointer"
                >
                  Enable
                </button>
              )
            }
          >
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={detectingStudioFacecam}
                onClick={() => void handleRunStudioAutoDetectFacecam()}
                className="ui-btn-secondary border py-1.5 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
              >
                {detectingStudioFacecam ? (
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3 h-3 text-[#1599D6]" aria-hidden="true" />
                )}
                <span>{detectingStudioFacecam ? 'Scanning...' : 'Auto Detect Cam'}</span>
              </button>
              <button
                type="button"
                onClick={() => setStudioFacecamModalOpen(true)}
                className="ui-btn-primary py-1.5 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Crosshair className="w-3 h-3" aria-hidden="true" />
                <span>Draw Facecam</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setCropModalTarget('top')}
                className="ui-btn-secondary border py-1.5 px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Crop className="w-3 h-3" aria-hidden="true" />
                <span>Quick Cam Crop</span>
              </button>
              <button
                type="button"
                onClick={() => setCropModalTarget('bottom')}
                className="ui-btn-secondary border py-1.5 px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Crop className="w-3 h-3" aria-hidden="true" />
                <span>Select Main Area</span>
              </button>
            </div>

            {(studioFacecamError ||
              activeClip.facecamDetectionStatus === 'failed' ||
              activeClip.facecamDetectionStatus === 'uncertain') && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-700">
                {studioFacecamError ||
                  activeClip.facecamDetectionWarning ||
                  'Auto-detection uncertain. Use Draw Facecam to set the webcam box directly.'}
              </div>
            )}

            <div className="space-y-1">
              <span className="block text-[10px] text-[#718096]">Layout / Position</span>
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    { id: 'top-bottom', label: 'Top' },
                    { id: 'bottom-top', label: 'Bottom' },
                    { id: 'left-right', label: 'Left' },
                    { id: 'right-left', label: 'Right' },
                    { id: 'circle', label: 'Circle' },
                  ] as Array<{ id: SplitDirection; label: string }>
                ).map((dir) => (
                  <button
                    key={dir.id}
                    type="button"
                    onClick={() =>
                      onUpdateClip(
                        activeClip.id,
                        dir.id === 'circle'
                          ? {
                              cropMode: 'split',
                              splitDirection: 'circle',
                              facecamCircleX: activeClip.facecamCircleX ?? 50,
                              facecamCircleY: activeClip.facecamCircleY ?? 18,
                              facecamCircleSize: activeClip.facecamCircleSize ?? 38,
                              facecamBorderWidth:
                                (activeClip.facecamBorderWidth ?? 0) > 0
                                  ? activeClip.facecamBorderWidth
                                  : 4,
                              facecamBorderColor: activeClip.facecamBorderColor || '#ffffff',
                            }
                          : { splitDirection: dir.id }
                      )
                    }
                    className={`py-1 rounded text-[10px] font-semibold border cursor-pointer ${
                      (activeClip.splitDirection || 'top-bottom') === dir.id
                        ? 'bg-[#1599D6] border-[#1599D6] text-white'
                        : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155]'
                    }`}
                  >
                    {dir.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-[#718096]">
              <span>
                Cam: {Math.round(topCrop.x * 100)}%, {Math.round(topCrop.y * 100)}% ({topCrop.zoom.toFixed(1)}x)
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(activeClip.id, {
                    splitTopCrop: bottomCrop,
                    splitBottomCrop: topCrop,
                  })
                }
                className="inline-flex items-center gap-1 text-[#1599D6] hover:text-[#172033] cursor-pointer"
              >
                <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                Swap
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'self', label: 'Same Video' },
                  { id: 'project', label: '2nd Library Video' },
                ] as Array<{ id: 'self' | 'project'; label: string }>
              ).map((srcOpt) => (
                <button
                  key={srcOpt.id}
                  type="button"
                  onClick={() =>
                    onUpdateClip(activeClip.id, {
                      splitSource: srcOpt.id,
                      splitSecondaryProjectId:
                        srcOpt.id === 'project'
                          ? activeClip.splitSecondaryProjectId || otherLibraryProjects[0]?.id
                          : activeClip.splitSecondaryProjectId,
                    })
                  }
                  className={`py-1.5 px-2 rounded-md text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                    (activeClip.splitSource || 'self') === srcOpt.id
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                  }`}
                >
                  {srcOpt.label}
                </button>
              ))}
            </div>

            {activeClip.splitSource === 'project' && otherLibraryProjects.length > 0 && (
              <select
                aria-label="Secondary library video for bottom pane"
                value={activeClip.splitSecondaryProjectId || otherLibraryProjects[0]?.id || ''}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { splitSecondaryProjectId: e.target.value })
                }
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
              >
                {otherLibraryProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.originalName} ({formatDurationLabel(p.duration)})
                  </option>
                ))}
              </select>
            )}

            <div className="flex flex-wrap gap-1">
              {[
                { label: 'Top Half', cfg: { x: 0.5, y: 0.25, zoom: 1 } },
                { label: 'BL Cam', cfg: { x: 0.16, y: 0.78, zoom: 2.4 } },
                { label: 'TL Cam', cfg: { x: 0.16, y: 0.22, zoom: 2.4 } },
                { label: 'TR Cam', cfg: { x: 0.84, y: 0.22, zoom: 2.4 } },
                { label: 'BR Cam', cfg: { x: 0.84, y: 0.78, zoom: 2.4 } },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onUpdateClip(activeClip.id, { cropMode: 'split', splitTopCrop: p.cfg })}
                  className="px-2 py-1 rounded bg-[#F0F5FA] border border-[#E3EAF1] hover:border-[#1599D6] text-[10px] text-[#334155] hover:text-[#172033] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {activeClip.splitDirection === 'circle' ? (
              <div className="space-y-2.5 pt-1 border-t border-[#E3EAF1]">
                <div className="flex flex-wrap gap-1">
                  {[
                    { label: 'Top Center', x: 50, y: 18 },
                    { label: 'Top Left', x: 24, y: 18 },
                    { label: 'Top Right', x: 76, y: 18 },
                    { label: 'Bot Left', x: 24, y: 80 },
                    { label: 'Bot Right', x: 76, y: 80 },
                  ].map((pos) => (
                    <button
                      key={pos.label}
                      type="button"
                      onClick={() =>
                        onUpdateClip(activeClip.id, {
                          facecamCircleX: pos.x,
                          facecamCircleY: pos.y,
                        })
                      }
                      className="px-2 py-0.5 rounded bg-[#F0F5FA] border border-[#E3EAF1] hover:border-[#1599D6] text-[10px] text-[#334155] hover:text-[#172033] cursor-pointer"
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#334155]">Circle X</span>
                      <span className="font-mono tabular-nums text-[#1599D6]">
                        {Math.round(activeClip.facecamCircleX ?? 50)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Facecam circle X position"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(activeClip.facecamCircleX ?? 50)}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { facecamCircleX: Number(e.target.value) })
                      }
                      className="w-full accent-[#1599D6] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#334155]">Circle Y</span>
                      <span className="font-mono tabular-nums text-[#1599D6]">
                        {Math.round(activeClip.facecamCircleY ?? 18)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Facecam circle Y position"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(activeClip.facecamCircleY ?? 18)}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { facecamCircleY: Number(e.target.value) })
                      }
                      className="w-full accent-[#1599D6] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#334155]">Circle Size</span>
                      <span className="font-mono tabular-nums text-[#1599D6]">
                        {Math.round(activeClip.facecamCircleSize ?? 38)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Facecam circle size"
                      min={15}
                      max={85}
                      step={1}
                      value={Math.round(activeClip.facecamCircleSize ?? 38)}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { facecamCircleSize: Number(e.target.value) })
                      }
                      className="w-full accent-[#1599D6] cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#334155]">Stroke Width</span>
                      <span className="font-mono tabular-nums text-[#1599D6]">
                        {Math.round(activeClip.facecamBorderWidth ?? 0)}px
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Facecam circle stroke width"
                      min={0}
                      max={16}
                      step={1}
                      value={Math.round(activeClip.facecamBorderWidth ?? 0)}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { facecamBorderWidth: Number(e.target.value) })
                      }
                      className="w-full accent-[#1599D6] cursor-pointer"
                    />
                  </div>
                </div>

                {(activeClip.facecamBorderWidth ?? 0) > 0 && (
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-[#334155]">Stroke Color</span>
                    <div className="flex items-center gap-1">
                      {['#ffffff', '#facc15', '#22c55e', '#ef4444', '#3b82f6', '#8b5cf6'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Set stroke color ${hex}`}
                          onClick={() =>
                            onUpdateClip(activeClip.id, { facecamBorderColor: hex })
                          }
                          style={{ backgroundColor: hex }}
                          className={`w-4 h-4 rounded-full border cursor-pointer ${
                            (activeClip.facecamBorderColor || '#ffffff').toLowerCase() === hex
                              ? 'ring-2 ring-[#1599D6]/35 border-white'
                              : 'border-white/25'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Facecam stroke color"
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
            ) : (
            <div className="space-y-2 pt-1 border-t border-[#E3EAF1]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#334155]">Split Ratio</span>
                <CompactNumberInput
                  ariaLabel="Split ratio percentage"
                  value={splitRatio}
                  min={0.25}
                  max={0.75}
                  step={0.01}
                  displayScale={100}
                  decimals={0}
                  suffix="%"
                  onChange={(v) => onUpdateClip(activeClip.id, { splitRatio: v })}
                />
              </div>
              <input
                type="range"
                min={0.25}
                max={0.75}
                step={0.01}
                value={splitRatio}
                onChange={(e) => onUpdateClip(activeClip.id, { splitRatio: Number(e.target.value) })}
                className="w-full accent-[#1599D6] cursor-pointer"
              />

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Facecam Size</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {Math.round((activeClip.facecamSize ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.02}
                    value={activeClip.facecamSize ?? 1}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { facecamSize: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Section Gap</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {Math.round(activeClip.splitSpacing ?? 0)}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    step={2}
                    value={activeClip.splitSpacing ?? 0}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { splitSpacing: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Corner Radius</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {Math.round(activeClip.facecamCornerRadius ?? 0)}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    step={2}
                    value={activeClip.facecamCornerRadius ?? 0}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { facecamCornerRadius: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Cam Border</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {Math.round(activeClip.facecamBorderWidth ?? 0)}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={16}
                    step={1}
                    value={activeClip.facecamBorderWidth ?? 0}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { facecamBorderWidth: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
              </div>

              {(activeClip.facecamBorderWidth ?? 0) > 0 && (
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-[#334155]">Border Color</span>
                  <input
                    type="color"
                    aria-label="Facecam border color"
                    value={activeClip.facecamBorderColor || '#ffffff'}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { facecamBorderColor: e.target.value })
                    }
                    className="w-7 h-5 rounded border border-[#E3EAF1] bg-transparent cursor-pointer"
                  />
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#334155]">Divider Seam Line</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={activeClip.splitDivider !== false}
                  onClick={() =>
                    onUpdateClip(activeClip.id, { splitDivider: !(activeClip.splitDivider !== false) })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
                    activeClip.splitDivider !== false
                      ? 'bg-[#1599D6] border-[#1599D6]'
                      : 'bg-slate-700 border-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform mt-[1px] bg-white ${
                      activeClip.splitDivider !== false ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
            )}

            {/* Main Screen (Gameplay) Size, Fit, Position & Zoom */}
            <div className="space-y-2 pt-2 border-t border-[#E3EAF1]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-[#334155] uppercase tracking-wide">
                  Main Screen
                </span>
                <div className="inline-flex rounded border border-[#E3EAF1] bg-[#FFFFFF] p-0.5 text-[10px]">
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
                      className={`px-2 py-0.5 rounded cursor-pointer font-semibold ${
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

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Main Size</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {Math.round((activeClip.mainScreenSize ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Main screen size"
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
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Main Zoom</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {(activeClip.splitBottomCrop?.zoom ?? 1).toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Main screen zoom"
                    min={100}
                    max={300}
                    step={5}
                    value={Math.round((activeClip.splitBottomCrop?.zoom ?? 1) * 100)}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, {
                        splitBottomCrop: {
                          ...bottomCrop,
                          zoom: Number(e.target.value) / 100,
                        },
                      })
                    }
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Main X</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {Math.round((activeClip.splitBottomCrop?.x ?? 0.5) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Main screen horizontal pan"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round((activeClip.splitBottomCrop?.x ?? 0.5) * 100)}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, {
                        splitBottomCrop: {
                          ...bottomCrop,
                          x: Number(e.target.value) / 100,
                        },
                      })
                    }
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#334155]">Main Y</span>
                    <span className="font-mono tabular-nums text-[#1599D6]">
                      {Math.round(activeClip.mainScreenY ?? 50)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Main screen vertical position"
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
            </div>

            <FacecamSelectorModal
              open={studioFacecamModalOpen}
              project={project}
              clip={activeClip}
              currentTime={currentTime}
              detectingFacecam={detectingStudioFacecam}
              detectError={studioFacecamError}
              onRunAutoDetect={handleRunStudioAutoDetectFacecam}
              onApplySelection={(patch) => onUpdateClip(activeClip.id, patch)}
              onClose={() => setStudioFacecamModalOpen(false)}
            />
          </CollapsibleToolGroup>
        )}

        {/* Speed & Opacity */}
        <CollapsibleToolGroup
          title="Speed & Opacity"
          summary={`${playbackRate}x · ${Math.round(vidOpacity * 100)}%`}
          icon={Gauge}
          defaultOpen={true}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#334155]">Preview Playback Speed</span>
              <span className="font-mono text-[11px] text-[#1599D6] tabular-nums">{playbackRate}x</span>
            </div>
            <div className="grid grid-cols-6 gap-1 text-[10px] font-mono">
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onPlaybackRateChange(spd)}
                  className={`py-1 rounded border cursor-pointer ${
                    Math.abs(playbackRate - spd) < 0.02
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6]'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#334155]">Video Opacity</span>
              <CompactNumberInput
                ariaLabel="Video opacity percentage"
                value={vidOpacity}
                min={0.1}
                max={1}
                step={0.05}
                displayScale={100}
                decimals={0}
                suffix="%"
                onChange={(v) => onUpdateClip(activeClip.id, { videoOpacity: v })}
              />
            </div>
            <input
              type="range"
              aria-label="Video opacity"
              min={0.1}
              max={1}
              step={0.05}
              value={vidOpacity}
              onChange={(e) => onUpdateClip(activeClip.id, { videoOpacity: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>
        </CollapsibleToolGroup>

        {/* Clip Trimming */}
        <CollapsibleToolGroup
          title="Clip Trimming"
          summary={formatDurationLabel(clipDur)}
          icon={Scissors}
          defaultOpen={false}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#334155]">Start (In)</span>
                <span className="font-mono text-[#172033] tabular-nums">
                  {formatTimecode(activeClip.startTime, true)}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextStart = Number(Math.max(0, activeClip.startTime - 0.5).toFixed(2));
                    onUpdateClip(activeClip.id, { startTime: nextStart });
                    onSeekTo(nextStart);
                  }}
                  className="flex-1 py-1 rounded border border-[#E3EAF1] bg-[#F0F5FA] text-[10px] font-mono text-[#172033] cursor-pointer"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextStart = Number(
                      Math.min(activeClip.endTime - 1.5, activeClip.startTime + 0.5).toFixed(2)
                    );
                    onUpdateClip(activeClip.id, { startTime: nextStart });
                    onSeekTo(nextStart);
                  }}
                  className="flex-1 py-1 rounded border border-[#E3EAF1] bg-[#F0F5FA] text-[10px] font-mono text-[#172033] cursor-pointer"
                >
                  +0.5s
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#334155]">End (Out)</span>
                <span className="font-mono text-[#172033] tabular-nums">
                  {formatTimecode(activeClip.endTime, true)}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const nextEnd = Number(
                      Math.max(activeClip.startTime + 1.5, activeClip.endTime - 0.5).toFixed(2)
                    );
                    onUpdateClip(activeClip.id, { endTime: nextEnd });
                  }}
                  className="flex-1 py-1 rounded border border-[#E3EAF1] bg-[#F0F5FA] text-[10px] font-mono text-[#172033] cursor-pointer"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextEnd = Number(
                      Math.min(project.duration, activeClip.endTime + 0.5).toFixed(2)
                    );
                    onUpdateClip(activeClip.id, { endTime: nextEnd });
                  }}
                  className="flex-1 py-1 rounded border border-[#E3EAF1] bg-[#F0F5FA] text-[10px] font-mono text-[#172033] cursor-pointer"
                >
                  +0.5s
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              disabled={currentTime >= activeClip.endTime - 1.5}
              onClick={() => onUpdateClip(activeClip.id, { startTime: Number(currentTime.toFixed(2)) })}
              className="ui-btn-secondary border py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-40"
            >
              Set In at Playhead
            </button>
            <button
              type="button"
              disabled={currentTime <= activeClip.startTime + 1.5}
              onClick={() => onUpdateClip(activeClip.id, { endTime: Number(currentTime.toFixed(2)) })}
              className="ui-btn-secondary border py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-40"
            >
              Set Out at Playhead
            </button>
          </div>
        </CollapsibleToolGroup>
      </div>
    );
  };

  // TAB 2: AUDIO (Volume, Fade in/out, Noise reduction, Voice enhancement, Audio leveling, Voice ducking, Beat sync, BGM, SFX)
  const renderAudioTab = () => {
    const musicOn = Boolean(
      activeClip.backgroundMusicEnabled &&
        activeClip.backgroundMusicTrack &&
        activeClip.backgroundMusicTrack !== 'none'
    );
    const hitClipSec =
      activeClip.endingEffect === 'skull'
        ? (() => {
            const t = getSkullEndingTiming(clipDur, activeClip.skullConfig?.freezeDurationSec);
            return t.active ? t.revealStartSec : undefined;
          })()
        : undefined;
    const musicPlan = computeBackgroundMusicPlan(
      clipDur,
      'joyful-chess',
      activeClip.backgroundMusicStartBoundSec ?? 46,
      activeClip.backgroundMusicEndSec ?? 113,
      hitClipSec
    );
    const clipVol = typeof activeClip.clipVolume === 'number' ? activeClip.clipVolume : 1;
    const fadeIn = typeof activeClip.audioFadeInSec === 'number' ? activeClip.audioFadeInSec : 0;
    const fadeOut = typeof activeClip.audioFadeOutSec === 'number' ? activeClip.audioFadeOutSec : 0;
    const noiseRed = normalizeUnitMixRatio(activeClip.noiseReduction, 0);
    const voiceDuck = normalizeUnitMixRatio(activeClip.voiceDucking, 0.65);

    return (
      <div className="space-y-3 animate-ui-enter">
        {/* Track Volume & Fade In / Out */}
        <CollapsibleToolGroup
          title="Volume & Fade Envelopes"
          summary={isMuted ? 'Muted' : `${Math.round(clipVol * 100)}%`}
          icon={isMuted ? VolumeX : Volume2}
          defaultOpen={true}
          headerRight={
            <button
              type="button"
              onClick={onToggleMute}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                isMuted
                  ? 'bg-red-600/80 text-[#172033] border-red-500'
                  : 'bg-[#F0F5FA] text-[#172033] border-[#E3EAF1]'
              }`}
            >
              {isMuted ? 'Unmute' : 'Mute'}
            </button>
          }
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#334155]">Main Audio Volume</span>
              <CompactNumberInput
                ariaLabel="Main clip audio volume"
                value={clipVol}
                min={0}
                max={1.5}
                step={0.05}
                displayScale={100}
                decimals={0}
                suffix="%"
                onChange={(v) => onUpdateClip(activeClip.id, { clipVolume: v })}
              />
            </div>
            <input
              type="range"
              aria-label="Main clip audio volume"
              min={0}
              max={1.5}
              step={0.05}
              value={clipVol}
              onChange={(e) => onUpdateClip(activeClip.id, { clipVolume: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#E3EAF1]">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#334155]">Fade In</span>
                <CompactNumberInput
                  ariaLabel="Audio fade in seconds"
                  value={fadeIn}
                  min={0}
                  max={3}
                  step={0.1}
                  decimals={1}
                  suffix="s"
                  onChange={(v) => onUpdateClip(activeClip.id, { audioFadeInSec: v })}
                />
              </div>
              <input
                type="range"
                aria-label="Audio fade in"
                min={0}
                max={3}
                step={0.1}
                value={fadeIn}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { audioFadeInSec: Number(e.target.value) })
                }
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#334155]">Fade Out</span>
                <CompactNumberInput
                  ariaLabel="Audio fade out seconds"
                  value={fadeOut}
                  min={0}
                  max={3}
                  step={0.1}
                  decimals={1}
                  suffix="s"
                  onChange={(v) => onUpdateClip(activeClip.id, { audioFadeOutSec: v })}
                />
              </div>
              <input
                type="range"
                aria-label="Audio fade out"
                min={0}
                max={3}
                step={0.1}
                value={fadeOut}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { audioFadeOutSec: Number(e.target.value) })
                }
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E3EAF1]">
            <span className="text-[11px] font-medium text-[#334155]">Profanity Bleep Censor</span>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(activeClip.id, { censorProfanity: !Boolean(activeClip.censorProfanity) })
              }
              className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                activeClip.censorProfanity
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              {activeClip.censorProfanity ? 'Censor: ON' : 'Censor: OFF'}
            </button>
          </div>
        </CollapsibleToolGroup>

        {/* Voice Polish: Noise reduction, Voice enhancement, Audio leveling, Voice ducking & Beat sync */}
        <CollapsibleToolGroup
          title="Voice Polish & Mixing"
          summary={
            noiseRed > 0 || activeClip.voiceEnhance || activeClip.autoLevelAudio
              ? 'Active'
              : 'Flat'
          }
          icon={AudioLines}
          defaultOpen={isVoiceContext}
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#334155]">Noise Reduction</span>
              <span className="font-mono text-[11px] text-[#172033] tabular-nums">
                {Math.round(noiseRed * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Noise reduction percentage"
              min={0}
              max={1}
              step={0.05}
              value={noiseRed}
              onChange={(e) => onUpdateClip(activeClip.id, { noiseReduction: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() =>
                onUpdateClip(activeClip.id, { voiceEnhance: !Boolean(activeClip.voiceEnhance) })
              }
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                activeClip.voiceEnhance
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              Voice Enhance
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(activeClip.id, { autoLevelAudio: !Boolean(activeClip.autoLevelAudio) })
              }
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                activeClip.autoLevelAudio
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              Audio Leveling
            </button>
          </div>

          <div className="space-y-1 pt-2 border-t border-[#E3EAF1]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#334155]">Voice Ducking (BGM)</span>
              <span className="font-mono text-[11px] text-[#172033] tabular-nums">
                {Math.round(voiceDuck * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Voice ducking depth percentage"
              min={0}
              max={1}
              step={0.05}
              value={voiceDuck}
              onChange={(e) => onUpdateClip(activeClip.id, { voiceDucking: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#E3EAF1]">
            <span className="text-[11px] font-medium text-[#334155]">Auto Beat Sync</span>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(activeClip.id, { beatSyncEnabled: !Boolean(activeClip.beatSyncEnabled) })
              }
              className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                activeClip.beatSyncEnabled
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              {activeClip.beatSyncEnabled ? 'Beat Sync: ON' : 'Beat Sync: OFF'}
            </button>
          </div>
        </CollapsibleToolGroup>

        {/* Background Music Controls */}
        <CollapsibleToolGroup
          title="Background Music"
          summary={musicOn ? 'ON' : 'OFF'}
          subtitle="joyful — chess · drop synced to clip ending"
          icon={Music}
          defaultOpen={true}
          forceOpen={highlightedToolAnchor === 'tool-normal-bgm'}
          toolAnchorId="tool-normal-bgm"
          isHighlighted={highlightedToolAnchor === 'tool-normal-bgm'}
          headerRight={
            <button
              type="button"
              onClick={() =>
                onUpdateClip(activeClip.id, {
                  backgroundMusicEnabled: !musicOn,
                  backgroundMusicTrack: !musicOn ? 'joyful-chess' : 'none',
                  backgroundMusicVolume: activeClip.backgroundMusicVolume ?? 0.42,
                  backgroundMusicStartBoundSec: activeClip.backgroundMusicStartBoundSec ?? 46,
                  backgroundMusicEndSec: activeClip.backgroundMusicEndSec ?? 113,
                })
              }
              className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer border ${
                musicOn
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155]'
              }`}
            >
              {musicOn ? 'Music: ON' : 'Music: OFF'}
            </button>
          }
        >
          {musicOn && musicPlan && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#172033] bg-[#F5F8FC] border border-[#E3EAF1] rounded-md px-2.5 py-1.5">
                <span>
                  Slice: {formatMusicClock(musicPlan.effectiveStartSec)} →{' '}
                  {formatMusicClock(musicPlan.effectiveEndSec)}
                </span>
                <span className="text-[#718096]">
                  Drop: {formatMusicClock(musicPlan.hitTrackSec)}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[#334155]">Music Volume</span>
                  <span className="font-mono text-[#172033] tabular-nums">
                    {Math.round((activeClip.backgroundMusicVolume ?? 0.42) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Background music volume"
                  min={0.05}
                  max={1}
                  step={0.02}
                  value={activeClip.backgroundMusicVolume ?? 0.42}
                  onChange={(e) =>
                    onUpdateClip(activeClip.id, { backgroundMusicVolume: Number(e.target.value) })
                  }
                  className="w-full accent-[#1599D6] cursor-pointer"
                />
              </div>
            </div>
          )}
          {activeClip.uploadedAudioName && (
            <div className="flex items-center justify-between text-[11px] text-[#334155] bg-[#F5F8FC] border border-[#E3EAF1] rounded-md px-2.5 py-1.5">
              <span className="truncate">Custom Bed: {activeClip.uploadedAudioName}</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(activeClip.id, {
                    uploadedAudioName: undefined,
                    uploadedAudioUrl: undefined,
                  })
                }
                className="text-[#718096] hover:text-red-400 cursor-pointer shrink-0 ml-2"
              >
                Remove
              </button>
            </div>
          )}
        </CollapsibleToolGroup>

        {/* AI Voiceover SFX Analyzer & Soundboard */}
        <CollapsibleToolGroup
          title="SFX Cues & Soundboard"
          summary={`${activeClip.sfxCues?.length || 0} cues`}
          icon={Volume2}
          defaultOpen={true}
          forceOpen={highlightedToolAnchor === 'tool-normal-sfx'}
          toolAnchorId="tool-normal-sfx"
          isHighlighted={highlightedToolAnchor === 'tool-normal-sfx'}
          headerRight={
            <button
              type="button"
              onClick={() => onUpdateClip(activeClip.id, { sfxEnabled: !activeClip.sfxEnabled })}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer border ${
                activeClip.sfxEnabled
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155]'
              }`}
            >
              {activeClip.sfxEnabled ? 'SFX: ON' : 'SFX: OFF'}
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'subtle', label: 'Subtle' },
                { id: 'balanced', label: 'Balanced' },
                { id: 'hype', label: 'High Energy' },
              ] as Array<{ id: SfxIntensity; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSfxIntensityChange(mode.id)}
                className={`py-1.5 px-2 rounded text-[11px] font-medium cursor-pointer border ${
                  sfxIntensity === mode.id
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#172033]">SFX Master Volume</span>
              <CompactNumberInput
                ariaLabel="Master SFX volume"
                value={activeClip.sfxVolume ?? 1}
                min={0}
                max={1.5}
                step={0.05}
                displayScale={100}
                decimals={0}
                suffix="%"
                onChange={(v) => onUpdateClip(activeClip.id, { sfxVolume: v })}
              />
            </div>
            <input
              type="range"
              aria-label="Master SFX volume"
              min={0}
              max={1.5}
              step={0.05}
              value={activeClip.sfxVolume ?? 1}
              onChange={(e) => onUpdateClip(activeClip.id, { sfxVolume: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <button
            type="button"
            disabled={isGeneratingSfx}
            onClick={onAutoSfxWithFeedback}
            className="ui-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {isGeneratingSfx
                ? 'Analyzing Voiceover & Placing SFX...'
                : (activeClip.sfxCues?.length || 0) > 0
                ? 'Re-Analyze Voiceover & Place SFX'
                : 'Analyze Voiceover & Auto-Place SFX'}
            </span>
          </button>

          {(activeClip.sfxCues?.length || 0) > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#172033]">
                  Placed SFX Cues ({activeClip.sfxCues?.length || 0})
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateClip(activeClip.id, { sfxCues: [] })}
                  className="text-[#718096] hover:text-red-400 cursor-pointer"
                >
                  Clear All
                </button>
              </div>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                {(activeClip.sfxCues || []).map((cue) => (
                  <div
                    key={cue.id}
                    className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <select
                        aria-label="SFX sound"
                        value={cue.sfxId}
                        onChange={(e) => {
                          const nextId = e.target.value as SfxId;
                          previewSfx(nextId);
                          updateSfxCue(cue.id, { sfxId: nextId });
                        }}
                        className="flex-1 min-w-0 rounded border border-[#E3EAF1] bg-[#FFFFFF] px-1.5 py-1 text-[11px] font-semibold text-[#172033] focus:outline-none focus:border-[#1599D6]"
                      >
                        {SFX_CATALOG.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => onSeekTo(cue.time)}
                        className="px-1.5 py-1 rounded bg-[#F0F5FA] border border-[#E3EAF1] text-[10px] font-mono text-[#172033] tabular-nums cursor-pointer shrink-0"
                      >
                        {formatTimecode(cue.time, true)}
                      </button>
                      <button
                        type="button"
                        aria-label="Remove SFX cue"
                        onClick={() => removeSfxCue(cue.id)}
                        className="p-1 text-[#718096] hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateSfxCue(cue.id, {
                              time: Number(Math.max(activeClip.startTime, cue.time - 0.15).toFixed(2)),
                            })
                          }
                          className="px-1.5 py-0.5 rounded bg-[#F0F5FA] border border-[#E3EAF1] font-mono text-[#334155] cursor-pointer"
                        >
                          -0.15s
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSfxCue(cue.id, {
                              time: Number(Math.min(activeClip.endTime - 0.1, cue.time + 0.15).toFixed(2)),
                            })
                          }
                          className="px-1.5 py-0.5 rounded bg-[#F0F5FA] border border-[#E3EAF1] font-mono text-[#334155] cursor-pointer"
                        >
                          +0.15s
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { id: 'none', label: 'Off' },
                            { id: 'yellow-green', label: 'Y/G' },
                            { id: 'red-blue', label: 'R/B' },
                            { id: 'yellow', label: 'Yel' },
                            { id: 'green', label: 'Grn' },
                            { id: 'red', label: 'Red' },
                            { id: 'blue', label: 'Blu' },
                            { id: 'white', label: 'Wht' },
                          ] as Array<{ id: FlashColor; label: string }>
                        ).map((fc) => (
                          <button
                            key={fc.id}
                            type="button"
                            onClick={() => updateSfxCue(cue.id, { flashColor: fc.id })}
                            className={`px-1 py-0.5 rounded text-[9px] font-semibold border cursor-pointer ${
                              (cue.flashColor || 'none') === fc.id
                                ? 'bg-[#1599D6] text-white border-[#1599D6]'
                                : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                            }`}
                          >
                            {fc.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Soundboard */}
          <div className="space-y-2 pt-2 border-t border-[#E3EAF1]">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => addSfxAtPlayhead('ding', 'green')}
                className="px-2 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold cursor-pointer"
              >
                Green + Ding
              </button>
              <button
                type="button"
                onClick={() => addSfxAtPlayhead('boom', 'red')}
                className="px-2 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[11px] font-semibold cursor-pointer"
              >
                Red + Boom
              </button>
            </div>
            <div className="relative">
              <Search className="w-3 h-3 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={sfxSearch}
                onChange={(e) => onSfxSearchChange(e.target.value)}
                placeholder="Filter SFX soundboard..."
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] pl-7 pr-2.5 py-1 text-[11px] text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
              {SFX_CATALOG.filter((sfx) => {
                const q = sfxSearch.trim().toLowerCase();
                return (
                  !q ||
                  sfx.label.toLowerCase().includes(q) ||
                  sfx.vibe.toLowerCase().includes(q) ||
                  sfx.id.toLowerCase().includes(q)
                );
              }).map((sfx) => (
                <div
                  key={sfx.id}
                  className="flex items-center rounded-lg border border-[#E3EAF1] bg-[#F0F5FA] overflow-hidden"
                >
                  <button
                    type="button"
                    aria-label={`Preview ${sfx.label}`}
                    onClick={() => previewSfx(sfx.id)}
                    className="p-1.5 text-[#1599D6] hover:bg-[#1184BA] hover:text-white border-r border-[#E3EAF1] cursor-pointer shrink-0"
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addSfxAtPlayhead(sfx.id)}
                    className="flex-1 text-left px-2 py-1 text-[11px] text-[#172033] hover:bg-[#F0F5FA] truncate cursor-pointer"
                  >
                    + {sfx.label}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </CollapsibleToolGroup>
      </div>
    );
  };

  // TAB 3: CAPTIONS (Auto captions, Font/Size/Style, Word Highlighting, Karaoke Animation, Position, Background Toggle/Opacity, SRT)
  const renderCaptionsTab = () => {
    const capBgOn = Boolean(activeClip.captionBgEnabled);
    const capBgOp = typeof activeClip.captionBgOpacity === 'number' ? activeClip.captionBgOpacity : 0.72;

    return (
      <div className="space-y-3 animate-ui-enter">
        <CollapsibleToolGroup
          title="Auto Captions & Style Presets"
          summary={`${activeClip.captions.length} beats`}
          icon={Subtitles}
          defaultOpen={true}
          forceOpen={highlightedToolAnchor === 'tool-normal-captions'}
          toolAnchorId="tool-normal-captions"
          isHighlighted={highlightedToolAnchor === 'tool-normal-captions'}
          headerRight={
            <button
              type="button"
              onClick={toggleCaptionsEnabled}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                activeClip.captionStyle !== 'none'
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#718096]'
              }`}
            >
              {activeClip.captionStyle !== 'none' ? 'ON' : 'OFF'}
            </button>
          }
        >
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'en', label: 'English' },
                { id: 'hinglish', label: 'Hinglish' },
                { id: 'hi', label: 'Hindi' },
                { id: 'es', label: 'Spanish' },
                { id: 'fr', label: 'French' },
                { id: 'de', label: 'German' },
              ] as Array<{ id: SubtitleLanguage; label: string }>
            ).map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => {
                  onSubtitleLangChange(lang.id);
                  onUpdateClip(activeClip.id, { subtitleLanguage: lang.id });
                }}
                className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                  activeSubtitleLang === lang.id
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155]'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isSyncingCaptions}
              onClick={() => void onSyncCaptions(activeClip, activeSubtitleLang)}
              className="ui-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isSyncingCaptions
                  ? 'Syncing Words...'
                  : activeClip.captions.length > 0
                  ? 'Regenerate Subtitles'
                  : 'Generate AI Subtitles'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                const start = Number(
                  Math.min(
                    Math.max(activeClip.startTime, currentTime),
                    Math.max(activeClip.startTime, activeClip.endTime - 0.6)
                  ).toFixed(2)
                );
                const end = Number(Math.min(activeClip.endTime, start + Math.min(2.2, clipDur)).toFixed(2));
                const newBeat: CaptionBeat = {
                  id: `cap_man_${Date.now().toString(36)}`,
                  start,
                  end,
                  text: 'New caption beat',
                };
                onUpdateClip(activeClip.id, {
                  captions: [...activeClip.captions, newBeat].sort((a, b) => a.start - b.start),
                  captionStyle: resolveVisibleCaptionStyle(activeClip),
                });
              }}
              className="ui-btn-secondary border inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>

          {captionSyncError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700"
            >
              {captionSyncError}
            </div>
          )}
          {captionSyncNotice && !captionSyncError && !isSyncingCaptions && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700"
            >
              {captionSyncNotice}
            </div>
          )}

          {onAutoSubtitleAll && project.clips.length > 1 && (
            <button
              type="button"
              disabled={isAutoSubtitlingAll}
              onClick={() => void onAutoSubtitleAllClips(true)}
              className="ui-btn-secondary border w-full py-1.5 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-50"
            >
              {isAutoSubtitlingAll
                ? 'Auto-Subtitling All Clips...'
                : `AI Auto-Subtitle All ${project.clips.length} Clips`}
            </button>
          )}

          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={selectNewColorCombosMix}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                  isNewColorCombosActive
                    ? 'bg-[#1599D6] text-white border-[#1599D6]'
                    : 'bg-[#F0F5FA] text-[#172033] border-[#E3EAF1]'
                }`}
              >
                5-Color Glow Subtitles
              </button>
              {(isNewColorCombosActive || isCinematicGlowMixActive) && (
                <button
                  type="button"
                  onClick={shuffleCinematicGlowColors}
                  className="ui-btn-secondary border py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer"
                >
                  Shuffle
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={selectCinematicGlowMixAll}
              className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                isCinematicGlowMixActive
                  ? 'bg-[#1599D6] text-white border-[#1599D6]'
                  : 'bg-[#F0F5FA] text-[#172033] border-[#E3EAF1]'
              }`}
            >
              Mix 3 Cinematic Glow Subtitles
            </button>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {captionStyleChoices.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onUpdateClip(activeClip.id, { captionStyle: st.id })}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium text-left border cursor-pointer ${
                    activeClip.captionStyle === st.id
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </CollapsibleToolGroup>

        {/* Word Highlighting, Size, Position & Caption Background */}
        {activeClip.captionStyle !== 'none' && (
          <CollapsibleToolGroup
            title="Font, Size, Position & Background"
            icon={SlidersHorizontal}
            defaultOpen={true}
          >
            <WordPhraseController
              clip={activeClip}
              onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
              compact
            />
            <CaptionPositionControls
              clip={activeClip}
              onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#172033]">Text Size</label>
              <div className="grid grid-cols-3 gap-1">
                {(['sm', 'md', 'lg'] as CaptionSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onUpdateClip(activeClip.id, { captionSize: sz })}
                    className={`py-1.5 rounded text-[11px] uppercase cursor-pointer border ${
                      activeClip.captionSize === sz
                        ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#E3EAF1] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#334155]">Caption Box Background</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={capBgOn}
                  onClick={() =>
                    onUpdateClip(activeClip.id, {
                      captionBgEnabled: !capBgOn,
                      captionBgOpacity: activeClip.captionBgOpacity ?? 0.72,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
                    capBgOn ? 'bg-[#1599D6] border-[#1599D6]' : 'bg-slate-700 border-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform mt-[1px] bg-white ${
                      capBgOn ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              {capBgOn && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#718096]">Backdrop Opacity</span>
                    <span className="font-mono text-[#172033] tabular-nums">
                      {Math.round(capBgOp * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Caption backdrop opacity"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={capBgOp}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { captionBgOpacity: Number(e.target.value) })
                    }
                    className="w-full accent-[#1599D6] cursor-pointer"
                  />
                </div>
              )}
            </div>
          </CollapsibleToolGroup>
        )}

        {/* Karaoke & Kinetic Glow Animation */}
        <CollapsibleToolGroup
          title="Karaoke & Kinetic Animation"
          summary={activeClip.captionAnimation || 'word-pop'}
          icon={Wand2}
          defaultOpen={false}
        >
          <div className="grid grid-cols-2 gap-1.5">
            {captionAnimationChoices.map((anim) => {
              const currentAnim = activeClip.captionAnimation || 'word-pop';
              const isSel =
                anim.id === 'cinematic-glow'
                  ? currentAnim === 'cinematic-glow' && !isCinematicGlowMixActive && !isNewColorCombosActive
                  : currentAnim === anim.id;
              return (
                <button
                  key={anim.id}
                  type="button"
                  onClick={() => selectCaptionAnimation(anim.id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-medium text-center cursor-pointer border whitespace-nowrap ${
                    anim.id === 'neon-outline' || anim.id === 'cinematic-neon' || anim.id === 'cinematic-glow'
                      ? 'col-span-2'
                      : ''
                  } ${
                    isSel
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                  }`}
                >
                  {anim.label}
                </button>
              );
            })}
          </div>
          {renderNeonOutlineControls()}
          {activeClip.captionAnimation === 'cinematic-glow' && (
            <CinematicGlowControls
              clip={activeClip}
              currentTime={currentTime}
              onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
            />
          )}
        </CollapsibleToolGroup>

        {/* SRT Import / Export & Audio Sync */}
        <CollapsibleToolGroup
          title="SRT Import, Export & Audio Sync"
          summary={`${(activeClip.captionOffset || 0).toFixed(2)}s`}
          icon={Upload}
          defaultOpen={false}
          forceOpen={highlightedToolAnchor === 'tool-normal-captions-sync'}
          toolAnchorId="tool-normal-captions-sync"
          isHighlighted={highlightedToolAnchor === 'tool-normal-captions-sync'}
        >
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: 'clip', label: 'Start (0s)' },
                { id: 'auto', label: 'Auto' },
                { id: 'video', label: 'Video' },
                { id: 'fit', label: 'Fit Clip' },
              ] as Array<{ id: SubtitleUploadTimingMode; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  onSubtitleUploadTimingChange(mode.id);
                  const cached = uploadedSrtCache[activeClip.id];
                  if (cached) {
                    onReapplyUploadedSubtitles(activeClip, cached.rawCues, cached.fileName, mode.id);
                  }
                }}
                className={`py-1 px-1 rounded text-[11px] font-medium cursor-pointer border ${
                  subtitleUploadTiming === mode.id
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onTriggerSubtitleUpload}
              className="ui-btn-secondary border inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-[11px] font-semibold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Import .SRT / .VTT</span>
            </button>
            <button
              type="button"
              onClick={() => downloadSrtFile(activeClip)}
              className="ui-btn-secondary border inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-[11px] font-semibold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Export .SRT</span>
            </button>
          </div>
          {subtitleUploadStatus && (
            <p className="text-[11px] text-emerald-700 font-medium">{subtitleUploadStatus}</p>
          )}
          {subtitleUploadError && (
            <p className="text-[11px] text-red-700 font-medium">{subtitleUploadError}</p>
          )}

          {project.transcript.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const overlapping = project.transcript.filter(
                  (line) => line.end > activeClip.startTime && line.start < activeClip.endTime
                );
                const generated: CaptionBeat[] = [];
                overlapping.forEach((line, lIdx) => {
                  const lStart = Math.max(activeClip.startTime, line.start);
                  const lEnd = Math.min(activeClip.endTime, line.end);
                  const words = line.text.trim().split(/\s+/).filter(Boolean);
                  if (words.length === 0 || lEnd - lStart < 0.2) return;
                  const lineWeights = words.map(
                    (w) => Math.max(2, w.replace(/[^a-z0-9]/gi, '').length) + 1.5
                  );
                  const totalW = Math.max(1, lineWeights.reduce((acc, v) => acc + v, 0));
                  let cursor = lStart;
                  const spans = words.map((w, wi) => {
                    const dur =
                      wi === words.length - 1
                        ? Math.max(0.05, lEnd - cursor)
                        : (lineWeights[wi] / totalW) * (lEnd - lStart);
                    const wEnd = Math.min(lEnd, Math.max(cursor + 0.05, cursor + dur));
                    const item = {
                      word: w,
                      start: Number(cursor.toFixed(3)),
                      end: Number(wEnd.toFixed(3)),
                    };
                    cursor = wEnd;
                    return item;
                  });
                  const chunkSize = clampCaptionMaxWords(activeClip.captionMaxWords, 3);
                  for (let c = 0; c < spans.length; c += chunkSize) {
                    const chunkWords = spans.slice(c, c + chunkSize);
                    if (chunkWords.length === 0) continue;
                    generated.push({
                      id: `cap_tx_${Date.now()}_${lIdx}_${c}`,
                      start: chunkWords[0].start,
                      end: chunkWords[chunkWords.length - 1].end,
                      text: chunkWords.map((cw) => cw.word).join(' '),
                      words: chunkWords,
                    });
                  }
                });
                if (generated.length > 0) {
                  onUpdateClip(activeClip.id, {
                    captions: generated,
                    captionStyle: resolveVisibleCaptionStyle(activeClip),
                  });
                }
              }}
              className="ui-btn-secondary border w-full py-1.5 px-3 rounded-lg text-xs font-medium cursor-pointer"
            >
              Fill Beats from Transcript (Instant)
            </button>
          )}

          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#172033]">Audio Sync Offset</span>
              <CompactNumberInput
                ariaLabel="Audio sync offset in seconds"
                value={activeClip.captionOffset || 0}
                min={-15}
                max={15}
                step={0.05}
                decimals={2}
                suffix="s"
                onChange={(v) => onUpdateClip(activeClip.id, { captionOffset: v })}
              />
            </div>
            <input
              type="range"
              aria-label="Audio sync offset in seconds"
              min={-10}
              max={10}
              step={0.05}
              value={Math.max(-10, Math.min(10, activeClip.captionOffset || 0))}
              onChange={(e) => onUpdateClip(activeClip.id, { captionOffset: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
            <div className="grid grid-cols-5 gap-1 text-[10px] font-mono">
              {[-0.5, -0.05, 0, 0.05, 0.5].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    onUpdateClip(activeClip.id, {
                      captionOffset:
                        d === 0
                          ? 0
                          : Number(Math.max(-15, Math.min(15, (activeClip.captionOffset || 0) + d)).toFixed(2)),
                    })
                  }
                  className="py-1 rounded bg-[#F0F5FA] border border-[#E3EAF1] text-[#334155] cursor-pointer"
                >
                  {d === 0 ? 'Reset' : d > 0 ? `+${d}s` : `${d}s`}
                </button>
              ))}
            </div>
          </div>
        </CollapsibleToolGroup>

        {/* Caption Beats List */}
        {activeClip.captions.length > 0 && (
          <CollapsibleToolGroup
            title="Edit Caption Beats"
            summary={`${activeClip.captions.length}`}
            icon={Type}
            defaultOpen={true}
          >
            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
              {activeClip.captions.map((beat, idx) => {
                const adjTime = currentTime - (activeClip.captionOffset || 0);
                const isCurrent = adjTime >= beat.start && adjTime <= beat.end;
                const relStart = Number(Math.max(0, beat.start - activeClip.startTime).toFixed(1));
                const relEnd = Number(Math.max(0, beat.end - activeClip.startTime).toFixed(1));
                const maxRel = Number(Math.max(0.5, activeClip.endTime - activeClip.startTime).toFixed(1));
                const isDualLine =
                  activeClip.captionAnimation === 'neon-outline' ||
                  activeClip.captionAnimation === 'cinematic-neon' ||
                  activeClip.captionAnimation === 'cinematic-glow';
                const split = isDualLine ? splitBeatIntoTwoLines(beat) : null;

                return (
                  <div
                    key={beat.id}
                    className={`rounded-lg border p-2 space-y-1.5 ${
                      isCurrent ? 'border-[#B9E0F4] bg-[#E5F4FC]' : 'border-[#E3EAF1] bg-[#F5F8FC]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#718096] tabular-nums">
                      <button
                        type="button"
                        onClick={() => onSeekTo(beat.start)}
                        className="hover:text-[#1184BA] cursor-pointer"
                      >
                        {formatTimecode(beat.start, true)} → {formatTimecode(beat.end, true)}
                      </button>
                      <div className="flex items-center gap-2">
                        <span>#{idx + 1}</span>
                        <button
                          type="button"
                          aria-label={`Delete caption beat ${idx + 1}`}
                          onClick={() => {
                            onUpdateClip(activeClip.id, {
                              captions: activeClip.captions.filter((c) => c.id !== beat.id),
                            });
                          }}
                          className="text-[#718096] hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={beat.text}
                      aria-label={`Caption beat ${idx + 1}`}
                      onChange={(e) => {
                        const nextText = e.target.value;
                        const nextTokens = nextText.trim().split(/\s+/).filter(Boolean);
                        const updated = activeClip.captions.map((c) => {
                          if (c.id !== beat.id) return c;
                          if (c.words && c.words.length === nextTokens.length && nextTokens.length > 0) {
                            return {
                              ...c,
                              text: nextText,
                              line1: undefined,
                              line2: undefined,
                              words: c.words.map((w, wi) => ({ ...w, word: nextTokens[wi] })),
                            };
                          }
                          return { ...c, text: nextText, line1: undefined, line2: undefined, words: undefined };
                        });
                        onUpdateClip(activeClip.id, { captions: updated });
                      }}
                      className="w-full bg-[#FFFFFF] border border-[#E3EAF1] rounded px-2 py-1 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
                    />

                    {split && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={beat.line1 ?? split.line1}
                          aria-label={`Caption beat ${idx + 1} line 1`}
                          onChange={(e) => {
                            const nextL1 = e.target.value;
                            const curL2 = beat.line2 ?? split.line2;
                            const joined = [nextL1.trim(), curL2.trim()].filter(Boolean).join(' ');
                            onUpdateClip(activeClip.id, {
                              captions: activeClip.captions.map((c) =>
                                c.id === beat.id
                                  ? { ...c, line1: nextL1, line2: curL2, text: joined || c.text }
                                  : c
                              ),
                            });
                          }}
                          className="w-full bg-[#FFFFFF] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033] focus:outline-none focus:border-[#1599D6]"
                        />
                        <input
                          type="text"
                          value={beat.line2 ?? split.line2}
                          aria-label={`Caption beat ${idx + 1} line 2`}
                          onChange={(e) => {
                            const nextL2 = e.target.value;
                            const curL1 = beat.line1 ?? split.line1;
                            const joined = [curL1.trim(), nextL2.trim()].filter(Boolean).join(' ');
                            onUpdateClip(activeClip.id, {
                              captions: activeClip.captions.map((c) =>
                                c.id === beat.id
                                  ? { ...c, line1: curL1, line2: nextL2, text: joined || c.text }
                                  : c
                              ),
                            });
                          }}
                          className="w-full bg-[#FFFFFF] border border-[#E3EAF1] rounded px-2 py-1 text-[11px] text-[#172033] focus:outline-none focus:border-[#1599D6]"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                      <label className="flex items-center justify-between gap-1 bg-[#FFFFFF] border border-[#E3EAF1] rounded px-1.5 py-0.5 text-[#718096]">
                        <span>In</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          max={Math.max(0, Number((relEnd - 0.1).toFixed(1)))}
                          value={relStart}
                          onChange={(e) => {
                            const v = Math.max(0, Math.min(relEnd - 0.1, Number(e.target.value) || 0));
                            const absStart = Number((activeClip.startTime + v).toFixed(2));
                            const updated = activeClip.captions.map((c) => {
                              if (c.id !== beat.id) return c;
                              const oldSpan = Math.max(0.05, c.end - c.start);
                              const newSpan = Math.max(0.05, c.end - absStart);
                              const nextWords = c.words?.map((w) => ({
                                ...w,
                                start: Number((absStart + ((w.start - c.start) / oldSpan) * newSpan).toFixed(3)),
                                end: Number((absStart + ((w.end - c.start) / oldSpan) * newSpan).toFixed(3)),
                              }));
                              return { ...c, start: absStart, words: nextWords };
                            });
                            onUpdateClip(activeClip.id, { captions: updated });
                          }}
                          className="w-10 bg-transparent text-right font-mono text-[#172033] tabular-nums focus:outline-none"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 bg-[#FFFFFF] border border-[#E3EAF1] rounded px-1.5 py-0.5 text-[#718096]">
                        <span>Out</span>
                        <input
                          type="number"
                          step={0.1}
                          min={Number((relStart + 0.1).toFixed(1))}
                          max={maxRel}
                          value={relEnd}
                          onChange={(e) => {
                            const v = Math.max(relStart + 0.1, Math.min(maxRel, Number(e.target.value) || 0));
                            const absEnd = Number((activeClip.startTime + v).toFixed(2));
                            const updated = activeClip.captions.map((c) => {
                              if (c.id !== beat.id) return c;
                              const oldSpan = Math.max(0.05, c.end - c.start);
                              const newSpan = Math.max(0.05, absEnd - c.start);
                              const nextWords = c.words?.map((w) => ({
                                ...w,
                                start: Number((c.start + ((w.start - c.start) / oldSpan) * newSpan).toFixed(3)),
                                end: Number((c.start + ((w.end - c.start) / oldSpan) * newSpan).toFixed(3)),
                              }));
                              return { ...c, end: absEnd, words: nextWords };
                            });
                            onUpdateClip(activeClip.id, { captions: updated });
                          }}
                          className="w-10 bg-transparent text-right font-mono text-[#172033] tabular-nums focus:outline-none"
                        />
                      </label>
                      <input
                        type="text"
                        value={beat.emphasisWord || ''}
                        placeholder="Highlight"
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, {
                            captions: activeClip.captions.map((c) =>
                              c.id === beat.id ? { ...c, emphasisWord: e.target.value } : c
                            ),
                          })
                        }
                        className="bg-[#FFFFFF] border border-[#E3EAF1] rounded px-1.5 py-0.5 text-[#172033] placeholder:text-[#8493A8] focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CollapsibleToolGroup>
        )}
      </div>
    );
  };

  // Shared On-Screen Text Overlay card used identically in Effects and AI tabs
  const renderOnScreenTextOverlayGroup = (context: 'effects' | 'ai') => {
    const curSize = Math.max(0.5, Math.min(2.5, Number(activeClip.onScreenTextSize ?? 1) || 1));
    const curBoxW =
      typeof activeClip.onScreenTextBoxWidth === 'number' &&
      Number.isFinite(activeClip.onScreenTextBoxWidth) &&
      activeClip.onScreenTextBoxWidth >= 1
        ? Math.round(activeClip.onScreenTextBoxWidth)
        : 0;
    const curBoxH =
      typeof activeClip.onScreenTextBoxHeight === 'number' &&
      Number.isFinite(activeClip.onScreenTextBoxHeight) &&
      activeClip.onScreenTextBoxHeight >= 1
        ? Math.round(activeClip.onScreenTextBoxHeight)
        : 0;
    const activePos = activeClip.onScreenTextPosition || 'top';
    const defaultY = activePos === 'upper-middle' ? 25 : activePos === 'lower-middle' ? 72 : 12;
    const curX = typeof activeClip.onScreenTextX === 'number' ? activeClip.onScreenTextX : 50;
    const curY = typeof activeClip.onScreenTextY === 'number' ? activeClip.onScreenTextY : defaultY;
    const openOnScreenFocus =
      effectsSubFocus === 'onscreen' || highlightedToolAnchor === 'tool-normal-onscreen';
    const anchorId = context === 'ai' ? 'tool-ai-relatable-text' : 'tool-normal-onscreen';
    const isCardHighlighted =
      highlightedToolAnchor === anchorId ||
      (context === 'effects' && openOnScreenFocus);
    const idPrefix = context === 'ai' ? 'studio-ai-ost' : 'studio-fx-ost';
    const langSelectId = `${idPrefix}-language-select`;

    return (
      <CollapsibleToolGroup
        title="On-Screen Text Overlay"
        summary={`${activeClip.onScreenTexts?.length || 0} blocks`}
        icon={Type}
        defaultOpen={context === 'ai' || openOnScreenFocus || Boolean(activeClip.onScreenTextEnabled)}
        forceOpen={isCardHighlighted}
        toolAnchorId={anchorId}
        isHighlighted={highlightedToolAnchor === anchorId}
        headerRight={
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(activeClip.onScreenTextEnabled)}
            onClick={() =>
              onUpdateClip(activeClip.id, { onScreenTextEnabled: !activeClip.onScreenTextEnabled })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
              activeClip.onScreenTextEnabled
                ? 'bg-[#1599D6] border-[#1599D6]'
                : 'bg-slate-700 border-slate-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full transition-transform mt-[1px] bg-white ${
                activeClip.onScreenTextEnabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {(
            [
              { id: 'hook', label: 'Hook' },
              { id: 'callouts', label: 'Callouts' },
              { id: 'relatable', label: 'Relatable' },
              { id: 'full', label: 'Full Title' },
            ] as Array<{ id: OnScreenTextAiMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onOnScreenAiModeChange(m.id)}
              className={`py-1.5 px-2 rounded-md text-xs font-medium border cursor-pointer ${
                onScreenAiMode === m.id
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={onScreenPrompt}
          onChange={(e) => onOnScreenPromptChange(e.target.value)}
          placeholder={
            onScreenAiMode === 'relatable'
              ? 'Target audience or vibe (e.g. programmers, college life, candid humor)'
              : 'Topic / angle (e.g. Highlight the #1 mistake)'
          }
          className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
        />

        <div className="flex items-center gap-2 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5">
          <Globe className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
          <label
            htmlFor={langSelectId}
            className="text-[11px] font-medium text-[#334155] shrink-0"
          >
            Language
          </label>
          <select
            id={langSelectId}
            value={activeSubtitleLang}
            onChange={(e) => {
              const nextLang = e.target.value as SubtitleLanguage;
              onSubtitleLangChange(nextLang);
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

        <label className="flex items-center gap-2 text-[11px] text-[#334155] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={alsoGenTitleDesc}
            onChange={(e) => setAlsoGenTitleDesc(e.target.checked)}
            className="w-3.5 h-3.5 rounded border-[#E3EAF1] bg-[#F5F8FC] accent-sky-500 cursor-pointer"
          />
          <span>Also generate title, description &amp; caption</span>
        </label>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isGeneratingOnScreen}
            onClick={() => {
              void onGenerateOnScreen(undefined, {
                preserveExistingOverlayStyle: true,
                language: activeSubtitleLang,
              });
              if (alsoGenTitleDesc) {
                void runInlineTitleDescGeneration(
                  activeClip,
                  onScreenAiMode === 'relatable' ? 'relatable' : 'viral',
                  onScreenPrompt
                );
              }
            }}
            className="ui-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {isGeneratingOnScreen ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isGeneratingOnScreen
                ? 'Generating...'
                : (activeClip.onScreenTexts?.length || 0) > 0
                ? 'Regenerate Text'
                : 'Generate AI Text'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              const start = Number(
                Math.min(
                  Math.max(activeClip.startTime, currentTime),
                  Math.max(activeClip.startTime, activeClip.endTime - 1)
                ).toFixed(2)
              );
              const end = Number(Math.min(activeClip.endTime, start + Math.min(4, clipDur)).toFixed(2));
              const newItem: OnScreenTextItem = {
                id: `os_${Date.now().toString(36)}`,
                text: 'POV: trying to act normal',
                start,
                end,
              };
              onUpdateClip(activeClip.id, {
                onScreenTextEnabled: true,
                onScreenTexts: [...(activeClip.onScreenTexts || []), newItem],
              });
            }}
            className="ui-btn-secondary border px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
          >
            + Add
          </button>
        </div>

        <InlineTitleDescriptionBox
          clip={activeClip}
          projectId={project.id}
          language={activeSubtitleLang}
          tone={onScreenAiMode === 'relatable' ? 'relatable' : 'viral'}
          customFocus={onScreenPrompt}
          idPrefix={idPrefix}
          isExternalGenerating={isGeneratingInlineMeta}
          externalOptions={inlineMetaOptionsByClip[activeClip.id]}
          externalError={inlineMetaError}
          onUpdateClip={onUpdateClip}
          onGenerateTitleAndDescription={onAiRewriteClip}
          compact
        />

        {context !== 'ai' && (
          <>
            <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
              <label className="block text-xs font-semibold text-[#172033]">Overlay Style</label>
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
                    onClick={() => onUpdateClip(activeClip.id, { onScreenTextStyle: st.id })}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium text-left border cursor-pointer ${
                      (activeClip.onScreenTextStyle || 'white-box') === st.id
                        ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
              <label className="block text-xs font-semibold text-[#172033]">Overlay Motion</label>
              <div className="grid grid-cols-2 gap-1">
                {onScreenAnimationChoices.map((anim) => (
                  <button
                    key={anim.id}
                    type="button"
                    onClick={() => onUpdateClip(activeClip.id, { onScreenTextAnimation: anim.id })}
                    className={`py-1 px-2 rounded text-[10px] font-medium border cursor-pointer whitespace-nowrap ${
                      (activeClip.onScreenTextAnimation || 'none') === anim.id
                        ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                    }`}
                  >
                    {anim.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {context !== 'ai' ? (
          <div className="space-y-2 pt-2 border-t border-[#E3EAF1]">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#334155]">Size</span>
              <CompactNumberInput
                ariaLabel="On-screen text size percentage"
                value={curSize}
                min={0.5}
                max={2.5}
                step={0.05}
                displayScale={100}
                decimals={0}
                suffix="%"
                onChange={(v) => onUpdateClip(activeClip.id, { onScreenTextSize: v })}
              />
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={curSize}
              onChange={(e) =>
                onUpdateClip(activeClip.id, { onScreenTextSize: Number(e.target.value) })
              }
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#334155]">Box Width</span>
                <span className="font-mono text-[10px] text-[#718096]">
                  {curBoxW > 0 ? `${curBoxW}%` : 'Auto'}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={250}
                step={1}
                value={curBoxW > 0 ? Math.min(250, curBoxW) : 64}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { onScreenTextBoxWidth: Number(e.target.value) })
                }
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#334155]">Box Height</span>
                <span className="font-mono text-[10px] text-[#718096]">
                  {curBoxH > 0 ? `${curBoxH}%` : 'Auto'}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={150}
                step={1}
                value={curBoxH > 0 ? Math.min(150, curBoxH) : 10}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { onScreenTextBoxHeight: Number(e.target.value) })
                }
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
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
                className={`py-1 px-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                  activePos === pos.id
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                }`}
              >
                {pos.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-[#718096]">Pos X</span>
                <span className="font-mono text-[#172033]">{curX}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={90}
                value={curX}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { onScreenTextX: Number(e.target.value) })
                }
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-[#718096]">Pos Y</span>
                <span className="font-mono text-[#172033]">{curY}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={90}
                value={curY}
                onChange={(e) =>
                  onUpdateClip(activeClip.id, { onScreenTextY: Number(e.target.value) })
                }
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
          </div>
        </div>
        ) : (
          <div className="pt-2 border-t border-[#E3EAF1]">
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(activeClip.onScreenTextEnabled)}
              onClick={() =>
                onUpdateClip(activeClip.id, { onScreenTextEnabled: !activeClip.onScreenTextEnabled })
              }
              className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border flex items-center justify-between cursor-pointer transition-colors ${
                activeClip.onScreenTextEnabled
                  ? 'bg-[#1599D6] border-[#1599D6] text-white'
                  : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155] hover:border-[#1599D6]'
              }`}
            >
              <span>On-Screen Text</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                  activeClip.onScreenTextEnabled
                    ? 'bg-white/20 text-white'
                    : 'bg-[#E3EAF1] text-[#475569]'
                }`}
              >
                {activeClip.onScreenTextEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        )}

        {(activeClip.onScreenTexts?.length || 0) > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const first = (activeClip.onScreenTexts || []).find((t) => t.text.trim());
                  if (!first) return;
                  onUpdateClip(activeClip.id, {
                    onScreenTextEnabled: true,
                    onScreenTexts: (activeClip.onScreenTexts || []).map((t) =>
                      t.id === first.id ? { ...t, text: first.text.trim() } : t
                    ),
                  });
                  onSeekTo(first.start);
                }}
                className="ui-btn-secondary border w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 text-emerald-700 hover:text-[#172033] cursor-pointer"
                title="Show the first overlay text on screen"
              >
                <Type className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span className="truncate">Push to On-Screen</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const firstText = (activeClip.onScreenTexts || [])[0]?.text?.trim();
                  if (!firstText) return;
                  const baseBanner = resolveGamingHookBannerConfig(activeClip.gamingHookBanner);
                  onUpdateClip(activeClip.id, {
                    gamingHookBanner: {
                      ...baseBanner,
                      enabled: true,
                      text: formatHookLinesFromText(firstText),
                    },
                  });
                }}
                className="ui-btn-secondary border w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 text-[#1599D6] hover:text-[#172033] cursor-pointer"
                title="Send the first overlay text into the Top Hook Banner"
              >
                <Gamepad2 className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
                <span className="truncate">Push to Hook Banner</span>
              </button>
            </div>
            {(activeClip.onScreenTexts || []).map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-2 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono text-[#718096]">
                  <button
                    type="button"
                    onClick={() => onSeekTo(item.start)}
                    className="hover:text-[#1184BA] cursor-pointer tabular-nums"
                  >
                    #{idx + 1} · {formatTimecode(item.start, true)} → {formatTimecode(item.end, true)}
                  </button>
                  <div className="flex items-center gap-2 font-sans">
                    <button
                      type="button"
                      onClick={() => {
                        const txt = item.text.trim();
                        if (!txt) return;
                        onUpdateClip(activeClip.id, {
                          onScreenTextEnabled: true,
                          onScreenTexts: (activeClip.onScreenTexts || []).map((t) =>
                            t.id === item.id ? { ...t, text: txt } : t
                          ),
                        });
                        onSeekTo(item.start);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-[#172033] cursor-pointer"
                      title="Show this text in On-Screen Text overlay"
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
                      title="Push this overlay text to Hook Banner"
                    >
                      <Gamepad2 className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>Hook Banner</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete overlay ${idx + 1}`}
                      onClick={() =>
                        onUpdateClip(activeClip.id, {
                          onScreenTexts: (activeClip.onScreenTexts || []).filter((t) => t.id !== item.id),
                        })
                      }
                      className="text-[#718096] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={item.text}
                  aria-label={`On-screen text ${idx + 1}`}
                  onChange={(e) =>
                    onUpdateClip(activeClip.id, {
                      onScreenTexts: (activeClip.onScreenTexts || []).map((t) =>
                        t.id === item.id ? { ...t, text: e.target.value } : t
                      ),
                    })
                  }
                  className="w-full bg-[#FFFFFF] border border-[#E3EAF1] rounded px-2 py-1 text-xs text-[#172033] focus:outline-none focus:border-[#1599D6]"
                />
              </div>
            ))}
          </div>
        )}
      </CollapsibleToolGroup>
    );
  };

  // TAB 4: EFFECTS (Color grading, Sharpening, Motion FX, On-Screen Text Overlay, Animated Gaming Hook Banner, Skull Ending Graphics)
  const renderEffectsTab = () => {
    const resolvedBanner = resolveGamingHookBannerConfig(activeClip.gamingHookBanner);

    const openHookFocus =
      effectsSubFocus === 'hook' || highlightedToolAnchor === 'tool-normal-hook';
    const openOnScreenFocus =
      effectsSubFocus === 'onscreen' || highlightedToolAnchor === 'tool-normal-onscreen';

    return (
      <div className="space-y-3 animate-ui-enter">
        {/* Stackable Timeline Effect Layers */}
        <CollapsibleToolGroup
          title="Stacked Effect Layers"
          summary={`${(activeClip.effectLayers || []).filter((l) => l.enabled).length} active`}
          icon={Wand2}
          defaultOpen={(activeClip.effectLayers?.length || 0) > 0}
        >
          <EffectLayersPanel
            layers={activeClip.effectLayers || []}
            clipDuration={Math.max(1, activeClip.endTime - activeClip.startTime)}
            onChange={(nextLayers) =>
              onUpdateClip(activeClip.id, { effectLayers: nextLayers })
            }
          />
        </CollapsibleToolGroup>

        {/* Color Grading & 4K CC */}
        <CollapsibleToolGroup
          title="Color Grading & Filters"
          summary={activeClip.colorGrade || 'none'}
          icon={Palette}
          defaultOpen={!openHookFocus && !openOnScreenFocus}
          forceOpen={highlightedToolAnchor === 'tool-normal-color'}
          toolAnchorId="tool-normal-color"
          isHighlighted={highlightedToolAnchor === 'tool-normal-color'}
          headerRight={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateClip(activeClip.id, HIGH_QUALITY_CC_PATCH)}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                  activeClip.colorGrade === 'ultra-4k' && (activeClip.sharpnessEdge ?? 0) >= 50
                    ? 'bg-[#1599D6] text-white border-[#1599D6]'
                    : 'bg-[#F0F5FA] text-[#172033] border-[#E3EAF1]'
                }`}
              >
                4K HQ CC
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateClip(activeClip.id, {
                    colorGrade: 'none',
                    sharpness: 0,
                    sharpnessEdge: 0,
                    ccBrightness: 0,
                    ccContrast: 0,
                    ccSaturation: 0,
                    ccTemperature: 0,
                    ccTint: 0,
                  })
                }
                className="text-[10px] text-[#718096] hover:text-[#172033] cursor-pointer"
              >
                Reset
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-1.5">
            {COLOR_GRADE_PRESETS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onUpdateClip(activeClip.id, { colorGrade: g.id })}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                  (activeClip.colorGrade || 'none') === g.id
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                    : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E3EAF1]">
            {[
              { key: 'ccBrightness', label: 'Brightness', min: -40, max: 40, step: 2, val: activeClip.ccBrightness ?? 0 },
              { key: 'ccContrast', label: 'Contrast', min: -40, max: 40, step: 2, val: activeClip.ccContrast ?? 0 },
              { key: 'ccSaturation', label: 'Saturation', min: -60, max: 60, step: 2, val: activeClip.ccSaturation ?? 0 },
              { key: 'ccTemperature', label: 'Temperature (Cool/Warm)', min: -50, max: 50, step: 2, val: activeClip.ccTemperature ?? 0 },
              { key: 'ccTint', label: 'Tint (Green/Magenta)', min: -50, max: 50, step: 2, val: activeClip.ccTint ?? 0 },
            ].map((ctrl) => (
              <div key={ctrl.key} className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[#334155]">{ctrl.label}</span>
                  <CompactNumberInput
                    ariaLabel={ctrl.label}
                    value={ctrl.val}
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    decimals={0}
                    onChange={(v) => onUpdateClip(activeClip.id, { [ctrl.key]: v })}
                  />
                </div>
                <input
                  type="range"
                  aria-label={ctrl.label}
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={ctrl.val}
                  onChange={(e) => onUpdateClip(activeClip.id, { [ctrl.key]: Number(e.target.value) })}
                  className="w-full accent-[#1599D6] cursor-pointer"
                />
              </div>
            ))}
          </div>
        </CollapsibleToolGroup>

        {/* Sharpening & Motion FX */}
        <CollapsibleToolGroup
          title="Sharpening, Motion FX & Transitions"
          icon={Zap}
          defaultOpen={!openHookFocus && !openOnScreenFocus}
          forceOpen={highlightedToolAnchor === 'tool-normal-fx'}
          toolAnchorId="tool-normal-fx"
          isHighlighted={highlightedToolAnchor === 'tool-normal-fx'}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[#334155]">Sharpness</span>
                <span className="font-mono text-[#172033] tabular-nums">{activeClip.sharpness ?? 0}%</span>
              </div>
              <input
                type="range"
                aria-label="Sharpness"
                min={0}
                max={100}
                step={5}
                value={activeClip.sharpness ?? 0}
                onChange={(e) => onUpdateClip(activeClip.id, { sharpness: Number(e.target.value) })}
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[#334155]">Edge Sharpness</span>
                <span className="font-mono text-[#172033] tabular-nums">{activeClip.sharpnessEdge ?? 0}%</span>
              </div>
              <input
                type="range"
                aria-label="Sharpness Edge"
                min={0}
                max={100}
                step={5}
                value={activeClip.sharpnessEdge ?? 0}
                onChange={(e) => onUpdateClip(activeClip.id, { sharpnessEdge: Number(e.target.value) })}
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[#E3EAF1]">
            <button
              type="button"
              onClick={() => onUpdateClip(activeClip.id, { beatPulse: !activeClip.beatPulse })}
              className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                activeClip.beatPulse
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              Beat Zoom
            </button>
            <button
              type="button"
              onClick={() => onUpdateClip(activeClip.id, { impactShake: !activeClip.impactShake })}
              className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                activeClip.impactShake
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              Impact Shake
            </button>
            <button
              type="button"
              onClick={() => onUpdateClip(activeClip.id, { impactFlash: !activeClip.impactFlash })}
              className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                activeClip.impactFlash
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                  : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              Rage Flash
            </button>
          </div>

          {activeClip.impactFlash && (
            <div className="grid grid-cols-4 gap-1">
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
                ] as Array<{ id: ImpactFlashMode; label: string }>
              ).map((fm) => (
                <button
                  key={fm.id}
                  type="button"
                  onClick={() =>
                    onUpdateClip(activeClip.id, {
                      impactFlashMode: fm.id,
                      ...(fm.id === 'white' ? { impactShake: false } : {}),
                    })
                  }
                  className={`py-1 px-1 rounded text-[10px] font-semibold border cursor-pointer whitespace-nowrap ${
                    (activeClip.impactFlashMode || 'auto') === fm.id
                      ? 'bg-[#1599D6] text-white border-[#1599D6]'
                      : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                  }`}
                >
                  {fm.label}
                </button>
              ))}
            </div>
          )}

          {/* Scene Transition vs On-Clip Zoom Pop */}
          <div className="pt-2 border-t border-[#E3EAF1] space-y-2">
            <div>
              <span className="block text-[11px] font-semibold text-[#172033]">
                Add Transition (Between Cuts) &amp; Zoom Pop (On Clip)
              </span>
              <span className="block text-[10px] text-[#718096]">
                Dark Flash &amp; Glitch bridge clip cuts cleanly. Zoom Pop punches in on the current moment.
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'Dark Flash', color: 'black' as FlashColor, isZoom: false },
                { label: 'Zoom Pop', color: undefined, isZoom: true },
                { label: 'Glitch Cut', color: 'police' as FlashColor, isZoom: false },
              ].map((tr) => (
                <button
                  key={tr.label}
                  type="button"
                  onClick={() => {
                    const startT = Number(
                      Math.max(
                        activeClip.startTime,
                        Math.min(activeClip.endTime - 0.5, currentTime)
                      ).toFixed(2)
                    );
                    const nextDecision: import('../../types').AiEditDecision = {
                      id: `tr_${Date.now().toString(36)}`,
                      type: tr.isZoom ? 'zoom' : 'transition',
                      label: tr.label,
                      reason: tr.isZoom
                        ? 'On-clip Zoom Pop added on Effects tab'
                        : `Between-cuts ${tr.label} transition added on Effects tab`,
                      startTime: startT,
                      endTime: Number(Math.min(activeClip.endTime, startT + 0.4).toFixed(2)),
                      flashColor: tr.color === 'none' ? undefined : tr.color,
                      zoomScale: tr.isZoom ? 1.16 : 1.04,
                      enabled: true,
                    };
                    onUpdateClip(activeClip.id, {
                      aiEditDecisions: [...(activeClip.aiEditDecisions || []), nextDecision],
                    });
                  }}
                  className={`py-1.5 px-1.5 rounded-lg border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                    tr.isZoom
                      ? 'border-[#B9E0F4] bg-[#E5F4FC] text-[#1599D6] hover:bg-sky-500/25'
                      : 'border-[#E3EAF1] bg-[#F0F5FA] text-[#172033] hover:border-sky-400/50'
                  }`}
                >
                  + {tr.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <div className="flex items-center justify-between">
              <label htmlFor="pinned-tag-input" className="text-[11px] font-medium text-[#334155]">
                Pinned Bottom Tag
              </label>
              {activeClip.pinnedTag && (
                <button
                  type="button"
                  onClick={() => onUpdateClip(activeClip.id, { pinnedTag: '' })}
                  className="text-[10px] text-[#718096] hover:text-[#172033] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              id="pinned-tag-input"
              type="text"
              maxLength={40}
              value={activeClip.pinnedTag || ''}
              onChange={(e) => onUpdateClip(activeClip.id, { pinnedTag: e.target.value })}
              placeholder="e.g. GTA 6, PODCAST, LIVE CLIP"
              className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6]"
            />
          </div>
        </CollapsibleToolGroup>

        {/* On-Screen Text Overlay (shared identically with AI tab) */}
        {renderOnScreenTextOverlayGroup('effects')}

        {/* Animated Gaming Hook Banner */}
        <CollapsibleToolGroup
          title="Animated Hook Banner"
          summary={resolvedBanner.enabled ? 'ON' : 'OFF'}
          icon={Gamepad2}
          defaultOpen={openHookFocus || Boolean(resolvedBanner.enabled)}
          forceOpen={highlightedToolAnchor === 'tool-normal-hook' || openHookFocus}
          toolAnchorId="tool-normal-hook"
          isHighlighted={highlightedToolAnchor === 'tool-normal-hook'}
        >
          <button
            type="button"
            onClick={() =>
              onUpdateClip(activeClip.id, {
                cropMode: activeClip.cropMode === 'split' ? 'fill' : activeClip.cropMode,
                aiEditDecisions: buildDisableSplitDecisions(activeClip) ?? activeClip.aiEditDecisions,
                colorGrade: 'none',
                sharpness: 0,
                sharpnessEdge: 0,
                ccBrightness: 0,
                ccContrast: 0,
                ccSaturation: 0,
                ccTemperature: 0,
                ccTint: 0,
                beatPulse: false,
                impactShake: false,
                impactFlash: false,
                endingEffect: 'none',
                endingEmoji: '',
                onScreenTextEnabled: false,
                captionStyle: 'none',
                captionAnimation: 'none',
                sfxEnabled: false,
                gamingHookBanner: {
                  ...DEFAULT_GAMING_HOOK_BANNER,
                  enabled: true,
                  text:
                    activeClip.gamingHookBanner?.text?.trim() ||
                    formatHookLinesFromText(
                      activeClip.hook || activeClip.title || DEFAULT_GAMING_HOOK_BANNER.text
                    ),
                },
              })
            }
            className="ui-btn-primary w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer"
          >
            Apply Clean Reference Setup (Zero Zoom / FX)
          </button>

          <GamingHookBannerControls
            clip={activeClip}
            onUpdate={(patch) => onUpdateClip(activeClip.id, { gamingHookBanner: patch })}
          />

          <div className="space-y-1.5 pt-2 border-t border-[#E3EAF1]">
            <span className="block text-[11px] font-medium text-[#334155]">Banner Entrance Motion</span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'slide-down', label: 'Slide Down' },
                  { id: 'pop-slam', label: 'Pop Slam' },
                  { id: 'wipe-reveal', label: 'Wipe' },
                  { id: 'fade-rise', label: 'Fade Rise' },
                  { id: 'kinetic-pulse', label: 'Pulse' },
                  { id: 'none', label: 'Static' },
                ] as Array<{ id: GamingHookBannerAnimation; label: string }>
              ).map((anim) => (
                <button
                  key={anim.id}
                  type="button"
                  onClick={() =>
                    onUpdateClip(activeClip.id, {
                      gamingHookBanner: { ...resolvedBanner, animation: anim.id },
                    })
                  }
                  className={`py-1 px-1.5 rounded text-[10px] font-medium border cursor-pointer ${
                    resolvedBanner.animation === anim.id
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                  }`}
                >
                  {anim.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between text-[11px] pt-1">
              <span className="text-[#334155]">Entrance Duration</span>
              <span className="font-mono text-[#172033] tabular-nums">
                {resolvedBanner.animationDuration.toFixed(2)}s
              </span>
            </div>
            <input
              type="range"
              aria-label="Hook banner entrance duration"
              min={0.15}
              max={1.2}
              step={0.05}
              value={resolvedBanner.animationDuration}
              onChange={(e) =>
                onUpdateClip(activeClip.id, {
                  gamingHookBanner: { ...resolvedBanner, animationDuration: Number(e.target.value) },
                })
              }
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>
        </CollapsibleToolGroup>

        {/* Ending Graphics & Skull Configuration */}
        {(isGamingContext || (activeClip.endingEffect && activeClip.endingEffect !== 'none')) && (
          <CollapsibleToolGroup
            title="Ending Graphics & Skull Config"
            summary={activeClip.endingEffect || 'none'}
            icon={Sparkles}
            defaultOpen={Boolean(activeClip.endingEffect && activeClip.endingEffect !== 'none')}
          >
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'none', label: 'None' },
                  { id: 'busted', label: 'Busted' },
                  { id: 'wasted', label: 'Wasted' },
                  { id: 'tbc', label: 'To Be Cont.' },
                  { id: 'skull', label: 'Skull' },
                ] as Array<{ id: EndingEffect; label: string }>
              ).map((ef) => (
                <button
                  key={ef.id}
                  type="button"
                  onClick={() => onUpdateClip(activeClip.id, { endingEffect: ef.id })}
                  className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                    (activeClip.endingEffect || 'none') === ef.id
                      ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                      : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                  }`}
                >
                  {ef.label}
                </button>
              ))}
            </div>
            {activeClip.endingEffect && activeClip.endingEffect !== 'none' && (
              <div className="space-y-2 pt-2 border-t border-[#E3EAF1]">
                {activeClip.endingEffect !== 'skull' ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#718096]">Stamp Emoji</span>
                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          const picked = pickAutoEndingEmoji({
                            id: activeClip.id,
                            title: activeClip.title,
                            hook: activeClip.hook,
                            reason: activeClip.reason,
                            category: activeClip.category,
                            endingEffect: activeClip.endingEffect,
                            onScreenTexts: activeClip.onScreenTexts,
                            captions: activeClip.captions,
                            reactions: activeClip.aiVideoUnderstanding?.reactions,
                            startTime: activeClip.startTime,
                            endTime: activeClip.endTime,
                          });
                          onUpdateClip(activeClip.id, { endingEmoji: picked.emoji.unicode });
                        }}
                        title="Auto-pick emoji matching clip mood"
                        className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer border bg-[#E5F4FC] border-[#B9E0F4] text-[#1599D6] hover:bg-[#1184BA] hover:text-white"
                      >
                        Auto
                      </button>
                      {['', '😂', '💀', '🔥', '🤯'].map((em) => (
                        <button
                          key={em || 'none'}
                          type="button"
                          onClick={() => onUpdateClip(activeClip.id, { endingEmoji: em })}
                          className={`px-2 py-1 rounded text-xs border cursor-pointer ${
                            (activeClip.endingEmoji || '') === em
                              ? 'bg-[#1599D6] border-[#1599D6] text-white font-semibold'
                              : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#334155]'
                          }`}
                        >
                          {em || 'None'}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  renderSkullPackControls(true)
                )}
              </div>
            )}
          </CollapsibleToolGroup>
        )}
      </div>
    );
  };

  // TAB 5: AI TOOLS (Master AI Auto-Kit, AI Auto Edit, 2s Hook Detector, Virality Score, Smart Trim, Hook Rewriter)
  const renderAiTab = () => {
    const subsOn = activeClip.captionStyle !== 'none';
    const hookOn = Boolean(activeClip.onScreenTextEnabled);
    const sfxOn = Boolean(activeClip.sfxEnabled);
    const anyAiOn = subsOn || hookOn || sfxOn;

    return (
      <div className="space-y-3 animate-ui-enter">
        {aiMode === 'offline' && (
          <div className="rounded-xl border border-[#E3EAF1] bg-[#FFFFFF] p-3 text-[11px] text-[#334155] flex items-center justify-between gap-2">
            <span>
              <strong className="text-[#172033]">Offline AI:</strong> Local effect composer active — zero remote AI requests.
            </span>
            <button
              type="button"
              onClick={() => (onAiModeChange ? onAiModeChange('hybrid') : onOpenSettings())}
              className="ui-btn-secondary border px-2 py-1 rounded text-[10px] font-semibold cursor-pointer shrink-0"
            >
              Switch to Hybrid
            </button>
          </div>
        )}

        {/* Self-Extending Studio AI Assistant */}
        <StudioAiAssistant
          clipSnapshot={activeClip as unknown as Record<string, unknown>}
          aiMode={aiMode}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={() => onUndo?.()}
          onRedo={onRedo}
          onApplyClipPatch={(patch) => onUpdateClip(activeClip.id, patch as Partial<ClipCandidate>)}
          onGenerateTitleDescription={() => {
            void runInlineTitleDescGeneration(activeClip, aiRewriteTone, '');
          }}
        />

        {/* Master AI Auto-Kit */}
        <CollapsibleToolGroup
          title="Master AI Auto-Kit"
          icon={Sparkles}
          defaultOpen={true}
          forceOpen={highlightedToolAnchor === 'tool-ai-auto-kit'}
          toolAnchorId="tool-ai-auto-kit"
          isHighlighted={highlightedToolAnchor === 'tool-ai-auto-kit'}
          headerRight={
            <button
              type="button"
              onClick={toggleAllAiLayers}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                anyAiOn ? 'bg-[#1599D6] text-white border-[#1599D6]' : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
              }`}
            >
              {anyAiOn ? 'All AI: ON' : 'All AI: OFF'}
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={toggleCaptionsEnabled}
              className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer ${
                subsOn ? 'bg-[#1599D6] border-[#1599D6] text-white' : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#718096]'
              }`}
            >
              Subtitles: {subsOn ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateClip(activeClip.id, { onScreenTextEnabled: !hookOn })}
              className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer ${
                hookOn ? 'bg-[#1599D6] border-[#1599D6] text-white' : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#718096]'
              }`}
            >
              Overlay: {hookOn ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateClip(activeClip.id, { sfxEnabled: !sfxOn })}
              className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer ${
                sfxOn ? 'bg-[#1599D6] border-[#1599D6] text-white' : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#718096]'
              }`}
            >
              SFX: {sfxOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <button
            type="button"
            disabled={isRegeneratingAll}
            onClick={onRegenerateAllAiWithFeedback}
            className="ui-btn-primary w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {isRegeneratingAll ? 'Regenerating AI Layers...' : 'Regenerate All AI Layers'}
          </button>
        </CollapsibleToolGroup>

        {/* AI Auto Edit Studio */}
        {onAutoEditClip && (
          <CollapsibleToolGroup
            title="AI Auto Edit Studio"
            summary={
              activeClip.aiEditDecisions?.length
                ? `${activeClip.aiEditDecisions.filter((d) => d.enabled !== false).length} cuts`
                : undefined
            }
            icon={Wand2}
            defaultOpen={true}
            forceOpen={highlightedToolAnchor === 'tool-ai-auto-edit'}
            toolAnchorId="tool-ai-auto-edit"
            isHighlighted={highlightedToolAnchor === 'tool-ai-auto-edit'}
          >
            <div className="space-y-1.5">
              {AI_EDIT_STYLES.map((styleMeta) => {
                const active = selectedAutoEditStyle === styleMeta.id;
                return (
                  <button
                    key={styleMeta.id}
                    type="button"
                    onClick={() => {
                      onSelectAutoEditStyle(styleMeta.id);
                      if (styleMeta.id === 'phonk-skull') {
                        const nextPatch: Partial<ClipCandidate> = {
                          skullFraming:
                            activeClip.skullFraming || (activeClip.cropMode === 'split' ? 'split' : 'auto'),
                          skullConfig: activeClip.skullConfig || {},
                          censorProfanity: activeClip.censorProfanity ?? true,
                          endingEffect: 'skull',
                          impactFlash: true,
                          impactFlashMode:
                            resolvedSkullCfg.variant === 'gta-police'
                              ? 'police'
                              : activeClip.impactFlashMode || 'white',
                          impactShake: false,
                        };
                        if (!activeClip.backgroundMusicEnabled) {
                          nextPatch.backgroundMusicEnabled = true;
                          nextPatch.backgroundMusicTrack = 'joyful-chess';
                          nextPatch.backgroundMusicVolume = activeClip.backgroundMusicVolume ?? 0.42;
                          nextPatch.backgroundMusicStartBoundSec = 46;
                          nextPatch.backgroundMusicEndSec = 113;
                        }
                        onUpdateClip(activeClip.id, nextPatch);
                      }
                    }}
                    className={`w-full text-left rounded-lg border p-2 cursor-pointer transition-all ${
                      active
                        ? 'bg-[#1599D6] border-[#1599D6] text-white'
                        : 'bg-[#F0F5FA] border-[#E3EAF1] text-[#172033] hover:border-[#1599D6]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{styleMeta.label}</span>
                      {activeClip.aiEditStyle === styleMeta.id && (
                        <span className="text-[10px] font-mono text-emerald-700">Applied</span>
                      )}
                    </div>
                    <p className={`text-[10px] mt-0.5 ${active ? 'text-[#1599D6]' : 'text-[#718096]'}`}>
                      {styleMeta.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            {(selectedAutoEditStyle === 'phonk-skull' ||
              activeClip.aiEditStyle === 'phonk-skull' ||
              activeClip.endingEffect === 'skull') && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'split', label: 'Split Screen' },
                      { id: 'fill', label: 'Full Screen' },
                    ] as Array<{ id: SkullFramingMode; label: string }>
                  ).map((fr) => (
                    <button
                      key={fr.id}
                      type="button"
                      onClick={() => {
                        const patch: Partial<ClipCandidate> = { skullFraming: fr.id };
                        if (fr.id === 'split') {
                          patch.cropMode = 'split';
                          patch.splitSource = activeClip.splitSource || 'self';
                          patch.splitRatio = activeClip.splitRatio ?? 0.42;
                          patch.splitDivider = activeClip.splitDivider ?? true;
                          patch.splitTopCrop = topCrop;
                          patch.splitBottomCrop = bottomCrop;
                        } else if (fr.id === 'fill') {
                          patch.cropMode = 'fill';
                          const cleaned = buildDisableSplitDecisions(activeClip);
                          if (cleaned) patch.aiEditDecisions = cleaned;
                        }
                        onUpdateClip(activeClip.id, patch);
                      }}
                      className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer ${
                        (activeClip.skullFraming || 'auto') === fr.id
                          ? 'bg-[#1599D6] text-white border-[#1599D6]'
                          : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                      }`}
                    >
                      {fr.label}
                    </button>
                  ))}
                </div>
                {renderSkullPackControls(true)}
              </div>
            )}

            <button
              type="button"
              disabled={isRunningAutoEdit}
              onClick={() => void onRunAutoEdit()}
              className="ui-btn-primary w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isRunningAutoEdit ? 'Building AI Auto-Edit...' : 'Run AI Auto-Edit'}
            </button>
            {autoEditStatusNote && (
              <p className="text-[11px] text-[#172033] bg-[#F5F8FC] border border-[#E3EAF1] rounded-lg p-2">
                {autoEditStatusNote}
              </p>
            )}
          </CollapsibleToolGroup>
        )}

        {/* AI 2-Second Hook Detector & Virality Score */}
        <CollapsibleToolGroup
          title="2s Hook Detector & Virality Score"
          summary={`Hook ${activeHookScore} · Score ${activeClip.viralityScore}`}
          icon={Zap}
          defaultOpen={true}
          forceOpen={
            highlightedToolAnchor === 'tool-ai-hook-detector' ||
            highlightedToolAnchor === 'tool-ai-score'
          }
          toolAnchorId="tool-ai-hook-detector"
          isHighlighted={
            highlightedToolAnchor === 'tool-ai-hook-detector' ||
            highlightedToolAnchor === 'tool-ai-score'
          }
        >
          <div id="tool-ai-score" className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className={`text-xs font-semibold ${activeHookTone.textClass}`}>
                  {activeHookTone.label} · {activeClip.hookType || activeClip.hookAnalysis?.hookType || 'Unscanned'}
                </p>
                <p className="text-[10px] font-mono text-[#718096] tabular-nums mt-0.5">
                  Window: {formatTimecode(activeHookWindow.hookTimestampStart, true)} –{' '}
                  {formatTimecode(activeHookWindow.hookTimestampEnd, true)}
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className={`text-xl font-mono font-bold tabular-nums ${activeHookTone.textClass}`}>
                  {activeHookScore}<span className="text-[11px] text-[#718096]">/100</span>
                </div>
                <button
                  type="button"
                  onClick={() => onSeekTo(activeHookWindow.hookTimestampStart)}
                  className="text-[10px] font-semibold text-[#1599D6] hover:text-[#172033] cursor-pointer"
                >
                  Play 2s Hook
                </button>
              </div>
            </div>

            <div className="h-1.5 rounded-full bg-[#F0F5FA] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${activeHookTone.barClass}`}
                style={{ width: `${activeHookScore}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {onDetectClipHook && (
                <button
                  type="button"
                  disabled={isDetectingClipHook || Boolean(isDetectingProjectHooks)}
                  onClick={() => void onRunSingleClipHookScan()}
                  className="ui-btn-primary py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isDetectingClipHook ? 'Analyzing...' : 'Analyze Clip 2s Hook'}
                </button>
              )}
              {onDetectProjectHooks && (
                <button
                  type="button"
                  disabled={Boolean(isDetectingProjectHooks) || isDetectingClipHook}
                  onClick={() => void onRunProjectHookScan('clips')}
                  className="ui-btn-secondary border py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isDetectingProjectHooks === 'clips' ? 'Scanning...' : 'Scan & Rank All'}
                </button>
              )}
            </div>

            {onDetectProjectHooks && (
              <button
                type="button"
                disabled={Boolean(isDetectingProjectHooks) || isDetectingClipHook}
                onClick={() => void onRunProjectHookScan('discover')}
                className="ui-btn-secondary border w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {isDetectingProjectHooks === 'discover'
                  ? 'Discovering High-Hook Clips...'
                  : `Discover New >${HOOK_PRIORITY_THRESHOLD} Hook Clips`}
              </button>
            )}

            {hookDetectorError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
                {hookDetectorError}
              </p>
            )}
            {hookDetectorNote && !hookDetectorError && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700">
                {hookDetectorNote}
              </p>
            )}

            {/* Virality Score Breakdown */}
            <div className="pt-2 border-t border-[#E3EAF1] space-y-2">
              <div className="flex items-baseline justify-between text-xs">
                <span className={`font-semibold ${scoreTone.textClass}`}>Virality: {scoreTone.label}</span>
                <span className="font-mono font-bold text-[#172033] tabular-nums">{activeClip.viralityScore}/100</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { label: 'Hook', val: activeClip.scoreBreakdown.hook },
                    { label: 'Flow', val: activeClip.scoreBreakdown.flow },
                    { label: 'Value', val: activeClip.scoreBreakdown.value },
                    { label: 'Share', val: activeClip.scoreBreakdown.trend },
                  ] as const
                ).map((m) => (
                  <div key={m.label} className="space-y-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#718096]">{m.label}</span>
                      <span className="font-mono text-[#172033]">{m.val}</span>
                    </div>
                    <div className="h-1 rounded-full bg-[#F0F5FA] overflow-hidden">
                      <div className="h-full bg-[#1599D6] rounded-full" style={{ width: `${m.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {activeClip.hook && (
              <div className="pt-2 border-t border-[#E3EAF1] space-y-1.5">
                <p className="text-[11px] text-[#172033] bg-[#F5F8FC] border border-[#E3EAF1] rounded p-2">
                  “{activeClip.hook}”
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateClip(activeClip.id, {
                        onScreenTextEnabled: true,
                        onScreenTexts: [
                          {
                            id: `ost_hook_${Date.now().toString(36)}`,
                            text: activeClip.hook.trim(),
                            start: activeClip.startTime,
                            end: activeClip.endTime,
                          },
                        ],
                      });
                    }}
                    className="ui-btn-secondary border py-1 px-2 rounded text-[11px] font-semibold cursor-pointer"
                  >
                    Use as Overlay Text
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const baseBanner = resolveGamingHookBannerConfig(activeClip.gamingHookBanner);
                      onUpdateClip(activeClip.id, {
                        gamingHookBanner: {
                          ...baseBanner,
                          enabled: true,
                          text: formatHookLinesFromText(activeClip.hook.trim()),
                        },
                      });
                    }}
                    className="ui-btn-secondary border py-1 px-2 rounded text-[11px] font-semibold cursor-pointer"
                  >
                    Put in Hook Bar
                  </button>
                </div>
              </div>
            )}
          </div>
        </CollapsibleToolGroup>

        {/* On-Screen Text Overlay (exact same shared card as Effects tab) */}
        {renderOnScreenTextOverlayGroup('ai')}

        {/* Smart Trim, Auto-Style & Custom Prompt / Hook Rewriter */}
        <CollapsibleToolGroup title="Smart Trim, AI Prompt & Rewriter" icon={Scissors} defaultOpen={false}>
          <div className="space-y-2">
            <button
              type="button"
              disabled={isAiTrimming}
              onClick={onAiSmartTrim}
              className="ui-btn-secondary border w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isAiTrimming ? 'Trimming Silence...' : 'AI Smart Trim Dead Air'}
            </button>
            <button
              type="button"
              disabled={isAiEditing}
              onClick={() => void onAiEditAction('polish')}
              className="ui-btn-primary w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isAiEditing ? 'Polishing Clip...' : 'AI Auto-Style & Highlight Words'}
            </button>
            <button
              type="button"
              onClick={applyViralReactionPreset}
              className="ui-btn-secondary border w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Viral Reaction Split (HDR + Pop + Busted)
            </button>
            {aiTrimNote && <p className="text-[11px] text-[#334155] bg-[#F5F8FC] p-2 rounded">{aiTrimNote}</p>}
            {aiEditNote && <p className="text-[11px] text-[#172033] bg-[#F5F8FC] border border-[#B9E0F4] p-2 rounded">{aiEditNote}</p>}

            <div className="pt-2 border-t border-[#E3EAF1] space-y-2">
              <textarea
                rows={2}
                value={aiEditPrompt}
                onChange={(e) => onAiEditPromptChange(e.target.value)}
                placeholder="Ask AI to edit this clip (e.g. square 1:1 with amber captions)"
                className="w-full rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5 text-xs text-[#172033] placeholder:text-[#8493A8] focus:outline-none focus:border-[#1599D6] resize-none"
              />
              <button
                type="button"
                disabled={isAiEditing || !aiEditPrompt.trim()}
                onClick={() => void onAiEditAction('custom')}
                className="ui-btn-primary w-full py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isAiEditing ? 'Applying AI Edits...' : 'Apply Custom AI Edit'}
              </button>
            </div>

            <div className="pt-2 border-t border-[#E3EAF1] space-y-2">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                {(
                  [
                    { id: 'viral', label: 'Viral' },
                    { id: 'curiosity', label: 'Curiosity' },
                    { id: 'bold', label: 'Bold' },
                    { id: 'educational', label: 'How-To' },
                    { id: 'relatable', label: 'Relatable' },
                  ] as Array<{ id: AiRewriteTone; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onAiRewriteToneChange(t.id)}
                    className={`py-1 px-1 rounded text-[10px] font-medium border cursor-pointer ${
                      aiRewriteTone === t.id
                        ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold'
                        : 'bg-[#F0F5FA] text-[#334155] border-[#E3EAF1]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] px-2.5 py-1.5">
                <Globe className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
                <label
                  htmlFor="ai-rewriter-language-select"
                  className="text-[10px] font-medium text-[#334155] shrink-0"
                >
                  Language
                </label>
                <select
                  id="ai-rewriter-language-select"
                  value={activeSubtitleLang}
                  onChange={(e) => {
                    const nextLang = e.target.value as SubtitleLanguage;
                    onSubtitleLangChange(nextLang);
                    onUpdateClip(activeClip.id, { subtitleLanguage: nextLang });
                  }}
                  className="flex-1 min-w-0 bg-transparent text-[11px] font-medium text-[#172033] focus:outline-none cursor-pointer"
                >
                  <option value="auto" className="bg-[#FFFFFF]">Auto (Match Video)</option>
                  <option value="en" className="bg-[#FFFFFF]">English</option>
                  <option value="hinglish" className="bg-[#FFFFFF]">Hinglish</option>
                  <option value="hi" className="bg-[#FFFFFF]">Hindi (हिन्दी)</option>
                  <option value="es" className="bg-[#FFFFFF]">Spanish (Español)</option>
                  <option value="fr" className="bg-[#FFFFFF]">French (Français)</option>
                  <option value="de" className="bg-[#FFFFFF]">German (Deutsch)</option>
                </select>
              </div>
              <button
                type="button"
                disabled={isAiRewriting}
                onClick={onAiRewrite}
                className="ui-btn-secondary border w-full py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isAiRewriting ? 'Generating Rewrites...' : 'Generate 3 Hook Variations'}
              </button>
              {aiRewriteOptions.map((opt, idx) => {
                const effectiveOnScreen = pickFullOnScreenText(opt.onScreenBanner, opt.title, opt.hook);
                return (
                  <div key={idx} className="rounded-lg border border-[#E3EAF1] bg-[#F5F8FC] p-2 space-y-1.5">
                    <p className="text-xs font-semibold text-[#172033]">{opt.title}</p>
                    <p className="text-[11px] text-[#334155]">{effectiveOnScreen}</p>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { title: opt.title, hook: opt.hook })}
                        className="ui-btn-secondary border py-1 px-1.5 rounded text-[10px] font-medium cursor-pointer"
                      >
                        Use Title
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateClip(activeClip.id, {
                            title: opt.title,
                            hook: opt.hook,
                            onScreenTextEnabled: true,
                            onScreenTexts: [
                              {
                                id: `ost_rw_${Date.now().toString(36)}`,
                                text: effectiveOnScreen,
                                start: activeClip.startTime,
                                end: Number(activeClip.endTime.toFixed(2)),
                              },
                            ],
                          })
                        }
                        className="ui-btn-primary py-1 px-1.5 rounded text-[10px] font-semibold cursor-pointer"
                      >
                        + On-Screen
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const baseBanner = resolveGamingHookBannerConfig(activeClip.gamingHookBanner);
                          onUpdateClip(activeClip.id, {
                            title: opt.title,
                            hook: opt.hook,
                            gamingHookBanner: {
                              ...baseBanner,
                              enabled: true,
                              text: formatHookLinesFromText(effectiveOnScreen),
                            },
                          });
                        }}
                        className="ui-btn-secondary border py-1 px-1.5 rounded text-[10px] font-semibold text-[#1599D6] hover:text-[#172033] cursor-pointer"
                      >
                        + Hook Bar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </CollapsibleToolGroup>
      </div>
    );
  };

  return (
    <aside
      aria-label="Property inspector"
      className="border-t lg:border-t-0 lg:border-l border-[#E3EAF1] bg-[#F5F8FC] flex flex-col lg:h-full lg:min-h-0"
    >
      {/* Contextual Header */}
      <div className="px-3 py-2 border-b border-[#E3EAF1] bg-[#F5F8FC] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[#172033] truncate">{selectedContextLabel}</p>
          <p className="text-[10px] text-[#718096] truncate">
            {activeClip.title} · <span className="font-mono tabular-nums">{formatDurationLabel(clipDur)}</span>
          </p>
        </div>
        {selectedElement !== 'none' && (
          <button
            type="button"
            onClick={onClearSelectedElement}
            title="Clear timeline selection"
            aria-label="Clear timeline selection"
            className="p-1 rounded-md border border-[#E3EAF1] bg-[#FFFFFF] text-[#334155] hover:text-[#172033] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Exact 5 Tabs */}
      <div
        role="tablist"
        aria-label="Inspector sections"
        className="px-2 py-1.5 border-b border-[#E3EAF1] bg-[#F5F8FC] grid grid-cols-5 gap-1 shrink-0"
      >
        {RIGHT_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={tab.tooltip}
              onClick={() => {
                onTabChange(tab.id);
                scrollContainerRef.current?.scrollTo({ top: 0 });
              }}
              className={`py-1.5 px-1 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                active
                  ? 'bg-gradient-to-br from-[#1599D6] to-[#1184BA] border-[#B9E0F4] text-white font-semibold shadow-sm shadow-slate-200/60'
                  : 'bg-[#FFFFFF] border-[#E3EAF1] text-[#718096] hover:text-[#172033] hover:border-[#1599D6]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="leading-none">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tab Panel */}
      <div
        ref={scrollContainerRef}
        className="lg:flex-1 lg:overflow-y-auto p-3 bg-[#F5F8FC]"
      >
        {activeTab === 'video' && renderVideoTab()}
        {activeTab === 'audio' && renderAudioTab()}
        {activeTab === 'captions' && renderCaptionsTab()}
        {activeTab === 'effects' && renderEffectsTab()}
        {activeTab === 'ai' && renderAiTab()}
      </div>
    </aside>
  );
}
