import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Minimize2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { WorkspaceTab } from './TopBar';
import {
  AiEditStyle,
  AiExecutionMode,
  AiModelOption,
  AiProviderStatus,
  AiRewriteOption,
  AiRewritePlatform,
  AiRewriteTone,
  AuthUser,
  CampaignProfile,
  CaptionAnimation,
  CaptionStyle,
  ClipCandidate,
  CropMode,
  CustomSkullAsset,
  ExportQuality,
  ExportRecord,
  FlashColor,
  HookAnalysis,
  NeonOutlineConfig,
  NeonOutlineFontFamily,
  NeonOutlineFontWeight,
  OnScreenTextAiMode,
  OnScreenTextAnimation,
  OnScreenTextItem,
  SavedClipPreset,
  SfxCue,
  SfxId,
  SfxIntensity,
  SkullConfig,
  SkullPosition,
  SkullVariant,
  SplitRegionConfig,
  StudioContentType,
  StudioLeftCategory,
  StudioPreviewQuality,
  StudioRightTab,
  StudioSelectedElement,
  StudioTimelineTrackId,
  SubtitleLanguage,
  VideoMode,
  VideoProject,
  WatermarkConfig,
  SavedSignatureAsset,
  SignatureConfig,
} from '../types';
import {
  DEFAULT_CINEMATIC_NEON_CONFIG,
  DEFAULT_NEON_OUTLINE_CONFIG,
  resolveNeonOutlineConfig,
} from '../lib/neonOutline';
import {
  downloadSrtFile,
  mapRawCuesToClipTimeline,
  parseUploadedSubtitleFile,
  RawSubtitleCue,
  SubtitleUploadTimingMode,
} from '../utils/format';
import {
  rankClipsByHookPriority,
} from '../lib/hookRanking';
import { evaluateCampaignCompliance } from '../lib/campaignRules';
import { ClipPlayer } from './ClipPlayer';
import { CaptionPositionControls } from './CaptionPositionControls';
import { CompactNumberInput } from './CompactNumberInput';
import { AreaCropModal } from './AreaCropModal';
import {
  createFreshCinematicGlowMixConfig,
  createFreshNewColorCombosConfig,
  getDefaultCinematicGlowConfig,
  nextCinematicGlowColorSeed,
} from '../lib/cinematicGlow';
import {
  downloadExportFile,
  isAbortError,
  triggerAnchorDownload,
} from '../lib/download';
import { SFX_BY_ID } from '../data/sfxLibrary';
import {
  getPresetDefaultYPct,
  getSkullEndingTiming,
  normalizeCustomSkullFile,
  resolveSkullConfig,
} from '../lib/skullEnding';
import {
  BUILT_IN_ENDING_EMOJIS,
  resolveEndingSticker,
} from '../lib/endingEmojis';
import type { StudioToolItem } from '../lib/toolCatalog';
import { StudioTopToolbar, type StudioLayoutMode } from './studio/StudioTopToolbar';
import { StudioLeftSidebar } from './studio/StudioLeftSidebar';
import {
  StudioRightInspector,
  type StudioEffectsSubFocus,
} from './studio/StudioRightInspector';
import { UnifiedStudioTimeline } from './studio/UnifiedStudioTimeline';
import { StudioExportModal } from './studio/StudioExportModal';
import { StudioSettingsModal } from './studio/StudioSettingsModal';
import { BatchExportModal } from './BatchExportModal';

interface StudioWorkspaceProps {
  project: VideoProject;
  allProjects?: VideoProject[];
  onSwitchProject?: (projectId: string) => void;
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onApplyWatermarkToAll?: (watermark: WatermarkConfig | undefined) => void;
  onApplySignatureToAll?: (signature: SignatureConfig | undefined) => void;
  savedSignatures?: SavedSignatureAsset[];
  onSaveSignature?: (asset: SavedSignatureAsset) => void;
  onDeleteSavedSignature?: (id: string) => void;
  authUser?: AuthUser | null;
  onOpenAuth?: () => void;
  savedPresets?: SavedClipPreset[];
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
  onApplyPresetToClip?: (clipId: string, preset: SavedClipPreset) => void;
  onApplyPresetToAllClips?: (preset: SavedClipPreset) => void;
  onDeletePreset?: (presetId: string) => void;
  customSkulls?: CustomSkullAsset[];
  activeCustomSkullId?: string;
  onUploadCustomSkull?: (file: File, clipId?: string) => Promise<CustomSkullAsset | null>;
  onSelectCustomSkull?: (asset: CustomSkullAsset | null, clipId?: string) => void;
  onDeleteCustomSkull?: (skullId: string) => void;
  onCreateCustomClip: (startTime: number, endTime: number) => void;
  onDuplicateClip: (clip: ClipCandidate) => void;
  onSplitClipAtTime?: (clip: ClipCandidate, splitTime: number) => void;
  onDeleteClip: (clipId: string) => void;
  onSyncCaptions: (clip: ClipCandidate, language?: SubtitleLanguage) => Promise<void>;
  onAutoSubtitleAll?: (language?: SubtitleLanguage, forceAll?: boolean) => Promise<void>;
  onGenerateOnScreenText: (
    clip: ClipCandidate,
    mode: OnScreenTextAiMode,
    customPrompt: string,
    opts?: {
      preserveExistingOverlayStyle?: boolean;
      projectId?: string;
      language?: SubtitleLanguage;
    }
  ) => Promise<OnScreenTextItem[] | void | null>;
  onAutoSfx: (clip: ClipCandidate, intensity: SfxIntensity) => Promise<void>;
  onRegenerateAllAi: (
    clip: ClipCandidate,
    opts?: { language?: SubtitleLanguage; intensity?: SfxIntensity }
  ) => Promise<void>;
  onAiTrimClip: (
    clip: ClipCandidate
  ) => Promise<{ startTime: number; endTime: number; reason: string } | null>;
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
  onAiEditClip: (
    clip: ClipCandidate,
    mode: 'polish' | 'custom',
    instruction?: string
  ) => Promise<string | null>;
  onAutoEditClip?: (
    clip: ClipCandidate,
    style: AiEditStyle
  ) => Promise<{ summary: string; decisionsCount: number } | null>;
  onDetectProjectHooks?: (
    scanMode: 'clips' | 'discover'
  ) => Promise<{
    scannedCount: number;
    addedCount: number;
    priorityCount: number;
    strongestClipId: string | null;
  } | null>;
  onDetectClipHook?: (clip: ClipCandidate) => Promise<HookAnalysis | null>;
  onExportClip: (
    clip: ClipCandidate,
    quality: ExportQuality,
    onStage?: (stage: string) => void
  ) => Promise<ExportRecord | null>;
  onCancelExport?: () => Promise<void> | void;
  onReanalyzeProject: () => void;
  onSwitchVideoMode?: (mode: VideoMode) => void;
  exportsForProject: ExportRecord[];
  currentTime: number;
  onTimeUpdate: (t: number) => void;
  seekRequest: { time: number; seq: number } | null;
  onSeekTo: (time: number) => void;
  reanalyzing: boolean;
  aiModels?: AiModelOption[];
  aiModel?: string;
  onAiModelChange?: (modelId: string) => void;
  aiMode?: AiExecutionMode;
  onAiModeChange?: (mode: AiExecutionMode) => void;
  onProbeModels?: () => void;
  probingModels?: boolean;
  aiProviderStatus?: AiProviderStatus;
  onNavigateTab?: (tab: WorkspaceTab) => void;
  onBack?: () => void;
  backLabel?: string;
  onOpenAiEdit?: () => void;
  onOpenAiUsage?: () => void;
  campaigns?: CampaignProfile[];
}

function resizeWatermarkImageToPng(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('Empty image file.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image format.'));
      img.onload = () => {
        const maxDim = 640;
        const w = img.naturalWidth || 320;
        const h = img.naturalHeight || 320;
        const ratio = Math.min(1, maxDim / Math.max(w, h));
        const outW = Math.max(16, Math.round(w * ratio));
        const outH = Math.max(16, Math.round(h * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (file.type === 'image/svg+xml' || dataUrl.startsWith('data:image/svg+xml')) {
            reject(new Error('Could not convert SVG logo to PNG in this browser.'));
          } else {
            resolve(dataUrl);
          }
          return;
        }
        ctx.clearRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function StudioWorkspace({
  project,
  allProjects = [],
  onSwitchProject,
  selectedClipId,
  onSelectClip,
  onUpdateClip,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onApplyWatermarkToAll,
  onApplySignatureToAll,
  savedSignatures = [],
  onSaveSignature,
  onDeleteSavedSignature,
  authUser = null,
  onOpenAuth,
  savedPresets = [],
  onSavePreset,
  onImportPresets,
  onApplyPresetToClip,
  onApplyPresetToAllClips,
  onDeletePreset,
  customSkulls = [],
  activeCustomSkullId = '',
  onUploadCustomSkull,
  onSelectCustomSkull,
  onDeleteCustomSkull,
  onCreateCustomClip,
  onDuplicateClip,
  onSplitClipAtTime,
  onDeleteClip,
  onSyncCaptions,
  onAutoSubtitleAll,
  onGenerateOnScreenText,
  onAutoSfx,
  onRegenerateAllAi,
  onAiTrimClip,
  onAiRewriteClip,
  onAiEditClip,
  onAutoEditClip,
  onDetectProjectHooks,
  onDetectClipHook,
  onExportClip,
  onCancelExport,
  onReanalyzeProject,
  onSwitchVideoMode,
  exportsForProject,
  currentTime,
  onTimeUpdate,
  seekRequest,
  onSeekTo,
  reanalyzing,
  aiModels = [],
  aiModel = 'auto',
  onAiModelChange,
  aiMode = 'normal',
  onAiModeChange,
  onProbeModels,
  probingModels = false,
  aiProviderStatus,
  onNavigateTab,
  onBack,
  backLabel,
  onOpenAiEdit,
  onOpenAiUsage,
  campaigns = [],
}: StudioWorkspaceProps) {
  const [batchExportClipIds, setBatchExportClipIds] = useState<string[]>([]);
  const [batchExportOpen, setBatchExportOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (target.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (tag === 'INPUT') {
          const inputType = ((target as HTMLInputElement).type || 'text').toLowerCase();
          if (inputType !== 'range' && inputType !== 'button' && inputType !== 'checkbox' && inputType !== 'radio') {
            return;
          }
        }
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (canUndo && onUndo) {
          e.preventDefault();
          onUndo();
        }
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        if (canRedo && onRedo) {
          e.preventDefault();
          onRedo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canUndo, canRedo, onUndo, onRedo]);
  const videoMode: VideoMode =
    project.videoMode === 'streamer'
      ? 'streamer'
      : project.videoMode === 'gaming-hook'
      ? 'gaming-hook'
      : 'standard';
  const [sortBy, setSortBy] = useState<'hook' | 'score' | 'time'>('hook');
  const [searchQuery, setSearchQuery] = useState('');
  const [layoutMode, setLayoutMode] = useState<StudioLayoutMode>('default');
  const [leftCategory, setLeftCategory] = useState<StudioLeftCategory>('clips');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightTab, setRightTab] = useState<StudioRightTab>(
    videoMode === 'gaming-hook' ? 'effects' : 'video'
  );
  const [effectsSubFocus, setEffectsSubFocus] = useState<StudioEffectsSubFocus>(
    videoMode === 'gaming-hook' ? 'hook' : 'fx'
  );
  const [contentType, setContentType] = useState<StudioContentType>(
    videoMode === 'gaming-hook' || videoMode === 'streamer' ? 'gaming' : 'general'
  );
  const [showAllSpecialtyTools, setShowAllSpecialtyTools] = useState(false);
  const [previewQuality, setPreviewQuality] = useState<StudioPreviewQuality>('auto');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const saveTimerRef = useRef<number | null>(null);
  const [selectedElement, setSelectedElement] = useState<StudioSelectedElement>('none');
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [trackVisibility, setTrackVisibility] = useState<Record<StudioTimelineTrackId, boolean>>({
    V1: true,
    V2: true,
    T1: true,
    T2: true,
    A1: true,
    A2: true,
    A3: true,
  });
  const [trackLocks, setTrackLocks] = useState<Record<StudioTimelineTrackId, boolean>>({
    V1: false,
    V2: false,
    T1: false,
    T2: false,
    A1: false,
    A2: false,
    A3: false,
  });

  useEffect(() => {
    setRightTab(videoMode === 'gaming-hook' ? 'effects' : 'video');
    setEffectsSubFocus(videoMode === 'gaming-hook' ? 'hook' : 'fx');
    setContentType(videoMode === 'gaming-hook' || videoMode === 'streamer' ? 'gaming' : 'general');
    setSelectedElement('none');
  }, [project.id, videoMode]);

  const handleUpdateClipSaved = (clipId: string, patch: Partial<ClipCandidate>) => {
    setSaveStatus('saving');
    onUpdateClip(clipId, patch);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => setSaveStatus('saved'), 450);
  };

  const [cropModalTarget, setCropModalTarget] = useState<'top' | 'bottom' | null>(null);
  const [exportQuality, setExportQuality] = useState<ExportQuality>('720p');
  const [isExporting, setIsExporting] = useState(false);
  const [isStoppingExport, setIsStoppingExport] = useState(false);
  const [isDownloadingExport, setIsDownloadingExport] = useState(false);
  const [exportStage, setExportStage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isSyncingCaptions, setIsSyncingCaptions] = useState(false);
  const [captionSyncError, setCaptionSyncError] = useState<string | null>(null);
  const [captionSyncNotice, setCaptionSyncNotice] = useState<string | null>(null);
  const [isAutoSubtitlingAll, setIsAutoSubtitlingAll] = useState(false);
  const [subtitleLang, setSubtitleLang] = useState<SubtitleLanguage>('auto');
  const [isGeneratingOnScreen, setIsGeneratingOnScreen] = useState(false);
  const [onScreenAiMode, setOnScreenAiMode] = useState<OnScreenTextAiMode>('hook');
  const [onScreenPrompt, setOnScreenPrompt] = useState('');
  const [sfxIntensity, setSfxIntensity] = useState<SfxIntensity>('balanced');
  const [sfxSearch, setSfxSearch] = useState('');
  const [isGeneratingSfx, setIsGeneratingSfx] = useState(false);
  const [isRegeneratingAll, setIsRegeneratingAll] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const subtitleUploadInputRef = useRef<HTMLInputElement | null>(null);
  const skullFileInputRef = useRef<HTMLInputElement | null>(null);
  const [skullUploadBusy, setSkullUploadBusy] = useState(false);
  const [skullUploadError, setSkullUploadError] = useState<string | null>(null);
  const lastCaptionStyleRef = useRef<Record<string, CaptionStyle>>({});
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [lastExported, setLastExported] = useState<{
    record: ExportRecord;
    signature: string;
  } | null>(null);
  const [exportDownloadBlobUrl, setExportDownloadBlobUrl] = useState<{
    exportId: string;
    url: string;
  } | null>(null);
  const [downloadProgressPct, setDownloadProgressPct] = useState<number | null>(null);
  const [subtitleUploadTiming, setSubtitleUploadTiming] = useState<SubtitleUploadTimingMode>('clip');
  const [subtitleUploadStatus, setSubtitleUploadStatus] = useState<string | null>(null);
  const [subtitleUploadError, setSubtitleUploadError] = useState<string | null>(null);
  const [uploadedSrtCache, setUploadedSrtCache] = useState<
    Record<string, { rawCues: RawSubtitleCue[]; fileName: string; mode: SubtitleUploadTimingMode }>
  >({});
  const [isAiTrimming, setIsAiTrimming] = useState(false);
  const [aiTrimNote, setAiTrimNote] = useState<string | null>(null);
  const [isAiEditing, setIsAiEditing] = useState(false);
  const [aiEditNote, setAiEditNote] = useState<string | null>(null);
  const [aiEditPrompt, setAiEditPrompt] = useState('');
  const [aiRewriteTone, setAiRewriteTone] = useState<AiRewriteTone>('viral');
  const [isAiRewriting, setIsAiRewriting] = useState(false);
  const [aiRewriteOptions, setAiRewriteOptions] = useState<AiRewriteOption[]>([]);
  const [selectedAutoEditStyle, setSelectedAutoEditStyle] = useState<AiEditStyle>(
    videoMode === 'streamer' ? 'streamer-reaction' : 'viral-podcast'
  );
  const [isRunningAutoEdit, setIsRunningAutoEdit] = useState(false);
  const [autoEditStatusNote, setAutoEditStatusNote] = useState<string | null>(null);
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | null>(null);
  const [highlightedToolAnchor, setHighlightedToolAnchor] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const [isDetectingProjectHooks, setIsDetectingProjectHooks] = useState<
    'clips' | 'discover' | null
  >(null);
  const [isDetectingClipHook, setIsDetectingClipHook] = useState(false);
  const [hookDetectorNote, setHookDetectorNote] = useState<string | null>(null);
  const [hookDetectorError, setHookDetectorError] = useState<string | null>(null);

  const handleLayoutModeChange = (mode: StudioLayoutMode) => {
    setLayoutMode(mode);
    if (mode === 'default') {
      setLeftCollapsed(false);
    } else if (mode === 'wide-preview') {
      setLeftCollapsed(true);
    }
  };

  const handleSelectLeftCategory = (cat: StudioLeftCategory) => {
    setLeftCategory(cat);
    setLeftCollapsed(false);
    if (layoutMode === 'wide-preview' || layoutMode === 'cinema') {
      setLayoutMode('default');
    }
  };

  const handleOpenRightTab = (
    tab: StudioRightTab,
    subFocus?: 'captions' | 'onscreen' | 'hook'
  ) => {
    if (subFocus === 'captions') {
      setRightTab('captions');
    } else {
      setRightTab(tab);
      if (tab === 'effects' && (subFocus === 'onscreen' || subFocus === 'hook')) {
        setEffectsSubFocus(subFocus);
      }
    }
    if (layoutMode === 'cinema') {
      setLayoutMode('default');
    }
  };

  const handleSelectElement = (el: StudioSelectedElement) => {
    setSelectedElement(el);
    if (el === 'clip') {
      setRightTab('video');
    } else if (el === 'overlay') {
      setRightTab('effects');
      setEffectsSubFocus(activeClip?.gamingHookBanner?.enabled ? 'hook' : 'onscreen');
    } else if (el === 'audio') {
      setRightTab('audio');
    } else if (el === 'caption') {
      setRightTab('captions');
    }
  };

  const handleToggleTrackVisibility = (track: StudioTimelineTrackId) => {
    if (track === 'A1') {
      setIsMuted((prev) => !prev);
      return;
    }
    setTrackVisibility((prev) => ({
      ...prev,
      [track]: !prev[track],
    }));
  };

  const handleToggleTrackLock = (track: StudioTimelineTrackId) => {
    setTrackLocks((prev) => ({
      ...prev,
      [track]: !prev[track],
    }));
  };

  const handleSelectCatalogTool = (tool: StudioToolItem) => {
    if (tool.specialAction === 'settings-modal') {
      setSettingsOpen(true);
      return;
    }
    if (tool.specialAction === 'export-modal') {
      setExportModalOpen(true);
      return;
    }
    if (tool.specialAction === 'presets') {
      setLeftCategory('brand');
      setLeftCollapsed(false);
      if (layoutMode !== 'default') setLayoutMode('default');
    } else if (tool.leftCategory) {
      setLeftCategory(tool.leftCategory);
      setLeftCollapsed(false);
      if (layoutMode === 'wide-preview' || layoutMode === 'cinema') {
        setLayoutMode('default');
      }
    }
    if (tool.rightTab) {
      setRightTab(tool.rightTab);
      if (tool.rightTab === 'effects') {
        if (tool.id === 'tool-normal-hook' || tool.normalTab === 'hook') {
          setEffectsSubFocus('hook');
        } else if (tool.id === 'tool-normal-onscreen' || tool.normalTab === 'onscreen') {
          setEffectsSubFocus('onscreen');
        } else {
          setEffectsSubFocus('fx');
        }
      }
    }
    setHighlightedToolAnchor(tool.anchorId);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedToolAnchor(null);
    }, 2200);
    window.setTimeout(() => {
      const el = document.getElementById(tool.anchorId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
  };

  const sortedClips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = project.clips.filter(
      (c) =>
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.hook.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (c.hookType || '').toLowerCase().includes(q) ||
        (c.hookAnalysis?.openingTranscript || '').toLowerCase().includes(q)
    );
    if (sortBy === 'hook') {
      return rankClipsByHookPriority(filtered);
    }
    return [...filtered].sort((a, b) =>
      sortBy === 'score' ? b.viralityScore - a.viralityScore : a.startTime - b.startTime
    );
  }, [project.clips, sortBy, searchQuery]);

  const activeClip =
    project.clips.find((c) => c.id === selectedClipId) || sortedClips[0] || project.clips[0] || null;

  const activeClipExportSignature = useMemo(() => {
    if (!activeClip) return '';
    return JSON.stringify({
      id: activeClip.id,
      q: exportQuality,
      s: activeClip.startTime,
      e: activeClip.endTime,
      ar: activeClip.aspectRatio,
      cm: activeClip.cropMode,
      fx: activeClip.focusX,
      ss: activeClip.splitSource,
      sp: activeClip.splitSecondaryProjectId,
      sr: activeClip.splitRatio,
      sdir: activeClip.splitDirection,
      ssp: activeClip.splitSpacing,
      sd: activeClip.splitDivider,
      st: activeClip.splitTopCrop,
      sb: activeClip.splitBottomCrop,
      fcs: activeClip.facecamSize,
      fcx: activeClip.facecamCircleX,
      fcy: activeClip.facecamCircleY,
      fcd: activeClip.facecamCircleSize,
      mss: activeClip.mainScreenSize,
      msf: activeClip.mainScreenFit,
      msy: activeClip.mainScreenY,
      fcb: activeClip.facecamBorderWidth,
      fbc: activeClip.facecamBorderColor,
      fcr: activeClip.facecamCornerRadius,
      cg: activeClip.colorGrade,
      sh: activeClip.sharpness,
      she: activeClip.sharpnessEdge,
      cb: activeClip.ccBrightness,
      cc: activeClip.ccContrast,
      cs: activeClip.ccSaturation,
      cct: activeClip.ccTemperature,
      ccn: activeClip.ccTint,
      fy: activeClip.focusY,
      vz: activeClip.videoZoom,
      vo: activeClip.videoOpacity,
      vr: activeClip.videoRotation,
      vfh: activeClip.videoFlipH,
      vfv: activeClip.videoFlipV,
      cv: activeClip.clipVolume,
      afi: activeClip.audioFadeInSec,
      afo: activeClip.audioFadeOutSec,
      efps: activeClip.exportFps,
      bp: activeClip.beatPulse,
      is: activeClip.impactShake,
      if: activeClip.impactFlash,
      ifm: activeClip.impactFlashMode,
      ee: activeClip.endingEffect,
      emo: activeClip.endingEmoji,
      skf: activeClip.skullFraming,
      skc: activeClip.skullConfig,
      pt: activeClip.pinnedTag,
      wm: activeClip.watermark,
      cst: activeClip.captionStyle,
      can: activeClip.captionAnimation,
      cmd: activeClip.captionMode,
      cmw: activeClip.captionMaxWords,
      cof: activeClip.captionOffset,
      cps: activeClip.captionPosition,
      cpx: activeClip.captionX,
      cpy: activeClip.captionY,
      csz: activeClip.captionSize,
      noc: activeClip.neonOutlineConfig,
      cgc: activeClip.cinematicGlowConfig,
      caps: activeClip.captions,
      ose: activeClip.onScreenTextEnabled,
      oss: activeClip.onScreenTextStyle,
      osa: activeClip.onScreenTextAnimation,
      osp: activeClip.onScreenTextPosition,
      osx: activeClip.onScreenTextX,
      osy: activeClip.onScreenTextY,
      osz: activeClip.onScreenTextSize,
      osw: activeClip.onScreenTextBoxWidth,
      osh: activeClip.onScreenTextBoxHeight,
      ost: activeClip.onScreenTexts,
      ghb: activeClip.gamingHookBanner,
      sfe: activeClip.sfxEnabled,
      sfv: activeClip.sfxVolume,
      sfc: activeClip.sfxCues,
      bme: activeClip.backgroundMusicEnabled,
      bmt: activeClip.backgroundMusicTrack,
      bmv: activeClip.backgroundMusicVolume,
      bms: activeClip.backgroundMusicStartBoundSec,
      bmend: activeClip.backgroundMusicEndSec,
      nr: activeClip.noiseReduction,
      ve: activeClip.voiceEnhance,
      ala: activeClip.autoLevelAudio,
      vd: activeClip.voiceDucking,
      bse: activeClip.beatSyncEnabled,
      cbg: activeClip.captionBgEnabled,
      cbgo: activeClip.captionBgOpacity,
      aed: activeClip.aiEditDecisions,
    });
  }, [activeClip, exportQuality]);

  const latestExportForActive = useMemo(() => {
    if (!activeClip) return null;
    if (lastExported && lastExported.record.clipId === activeClip.id) {
      return {
        record: lastExported.record,
        isOutdated: lastExported.signature !== activeClipExportSignature,
      };
    }
    const existing = exportsForProject.find((e) => e.clipId === activeClip.id);
    if (existing) {
      return { record: existing, isOutdated: false };
    }
    return null;
  }, [activeClip?.id, activeClipExportSignature, exportsForProject, lastExported]);

  const activeCampaign = useMemo(() => {
    if (!project.campaignProfileId) return null;
    return campaigns.find((c) => c.id === project.campaignProfileId) || null;
  }, [campaigns, project.campaignProfileId]);

  const studioCampaignCompliance = useMemo(() => {
    if (!activeCampaign || !activeClip) return null;
    return evaluateCampaignCompliance({
      profile: activeCampaign,
      project,
      clip: activeClip,
      exportQuality,
      allProjects,
    });
  }, [activeCampaign, project, activeClip, exportQuality, allProjects]);

  const resolveVisibleCaptionStyle = (clip: ClipCandidate): CaptionStyle =>
    clip.captionStyle !== 'none'
      ? clip.captionStyle
      : lastCaptionStyleRef.current[clip.id] ||
        (clip.cropMode === 'split' ? 'reaction-pop' : 'hormozi');

  const handleDownloadRecord = async (record: ExportRecord) => {
    if (isDownloadingExport) return;
    if (exportDownloadBlobUrl && exportDownloadBlobUrl.exportId === record.id) {
      triggerAnchorDownload(exportDownloadBlobUrl.url, record.filename);
      return;
    }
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
      setExportDownloadBlobUrl({ exportId: record.id, url: blobUrl });
    } catch (err) {
      if (!isAbortError(err)) {
        setExportError(err instanceof Error ? err.message : 'Failed to download MP4 file.');
      }
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
      setIsDownloadingExport(false);
      setDownloadProgressPct(null);
    }
  };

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

  const handleExport = async () => {
    if (!activeClip || isExporting) return;
    const exportedClipSnapshot = activeClip;
    const exportedSig = activeClipExportSignature;
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    setIsExporting(true);
    setIsStoppingExport(false);
    setExportError(null);
    setExportStage('Preparing MP4 render...');
    try {
      const rec = await onExportClip(exportedClipSnapshot, exportQuality, (st) => setExportStage(st));
      if (rec && !controller.signal.aborted) {
        setLastExported({ record: rec, signature: exportedSig });
        setExportStage('Preparing MP4 download...');
        const blobUrl = await downloadExportFile(
          rec.previewUrl || rec.downloadUrl,
          rec.filename,
          (pct) => setExportStage(`Downloading MP4 (${pct}%)...`),
          controller.signal
        );
        setExportDownloadBlobUrl({ exportId: rec.id, url: blobUrl });
      }
    } catch (err) {
      if (!isAbortError(err)) {
        setExportError(err instanceof Error ? err.message : 'Failed to export edited clip.');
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

  const activeSubtitleLang: SubtitleLanguage = activeClip?.subtitleLanguage || subtitleLang;

  useEffect(() => {
    setCaptionSyncError(null);
    setCaptionSyncNotice(null);
  }, [activeClip?.id]);

  useEffect(() => {
    if (activeClip?.subtitleLanguage) {
      setSubtitleLang(activeClip.subtitleLanguage);
    }
  }, [activeClip?.id, activeClip?.subtitleLanguage]);

  const handleSyncCaptionsForClip = async (
    targetClip: ClipCandidate,
    langOverride?: SubtitleLanguage
  ) => {
    if (!targetClip || isSyncingCaptions) return;
    const chosenLang = langOverride || targetClip.subtitleLanguage || activeSubtitleLang || 'auto';
    setIsSyncingCaptions(true);
    setCaptionSyncError(null);
    setCaptionSyncNotice(null);
    setSubtitleUploadError(null);
    setSubtitleUploadStatus(null);
    try {
      await onSyncCaptions(targetClip, chosenLang);
      const labelMap: Record<SubtitleLanguage, string> = {
        auto: 'Auto',
        en: 'English',
        hinglish: 'Hinglish',
        hi: 'Hindi',
        es: 'Spanish',
        fr: 'French',
        de: 'German',
      };
      setCaptionSyncNotice(`Subtitles regenerated (${labelMap[chosenLang] || chosenLang}).`);
    } catch (err) {
      setCaptionSyncError(err instanceof Error ? err.message : 'Subtitle regeneration failed.');
    } finally {
      setIsSyncingCaptions(false);
    }
  };

  const handleSyncCaptions = async (langOverride?: SubtitleLanguage) => {
    if (!activeClip) return;
    await handleSyncCaptionsForClip(activeClip, langOverride || activeSubtitleLang);
  };

  const reapplyUploadedSubtitles = (
    targetClip: ClipCandidate,
    rawCues: RawSubtitleCue[],
    fileName: string,
    mode: SubtitleUploadTimingMode
  ) => {
    setSubtitleUploadError(null);
    try {
      const { captions: parsed, detectedMode } = mapRawCuesToClipTimeline(
        rawCues,
        targetClip.startTime,
        targetClip.endTime,
        mode
      );
      const nextStyle =
        targetClip.captionStyle === 'none'
          ? lastCaptionStyleRef.current[targetClip.id] || 'hormozi'
          : targetClip.captionStyle;
      onUpdateClip(targetClip.id, {
        captions: parsed,
        captionStyle: nextStyle,
        captionOffset: 0,
      });
      setUploadedSrtCache((prev) => ({
        ...prev,
        [targetClip.id]: { rawCues, fileName, mode },
      }));
      const modeLabel =
        detectedMode === 'clip'
          ? 'clip 0s'
          : detectedMode === 'fit'
          ? 'fit-to-clip'
          : 'video timeline';
      setSubtitleUploadStatus(
        `Loaded ${parsed.length} cues (${modeLabel} sync) from "${fileName}".`
      );
    } catch (err) {
      setSubtitleUploadError(
        err instanceof Error ? err.message : 'Could not align subtitle file to clip timeline.'
      );
    }
  };

  const handleSubtitleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeClip) return;
    setSubtitleUploadError(null);
    setSubtitleUploadStatus(null);
    try {
      const content = await file.text();
      const { captions: parsed, detectedMode, rawCues } = parseUploadedSubtitleFile(
        content,
        activeClip.startTime,
        activeClip.endTime,
        subtitleUploadTiming
      );
      if (parsed.length === 0) {
        setSubtitleUploadError('No readable subtitle lines matched this clip timeline.');
        return;
      }
      const nextStyle =
        activeClip.captionStyle === 'none'
          ? lastCaptionStyleRef.current[activeClip.id] || 'hormozi'
          : activeClip.captionStyle;
      onUpdateClip(activeClip.id, {
        captions: parsed,
        captionStyle: nextStyle,
        captionOffset: 0,
      });
      setUploadedSrtCache((prev) => ({
        ...prev,
        [activeClip.id]: { rawCues, fileName: file.name, mode: subtitleUploadTiming },
      }));
      const modeLabel =
        detectedMode === 'clip'
          ? 'clip 0s'
          : detectedMode === 'fit'
          ? 'fit-to-clip'
          : 'video timeline';
      setSubtitleUploadStatus(
        `Loaded ${parsed.length} cues (${modeLabel} sync) from "${file.name}".`
      );
    } catch (err) {
      setSubtitleUploadError(
        err instanceof Error ? err.message : 'Could not parse uploaded subtitle file.'
      );
    }
  };

  const handleAutoSubtitleAllClips = async (forceAll = false) => {
    if (!onAutoSubtitleAll || isAutoSubtitlingAll) return;
    setIsAutoSubtitlingAll(true);
    try {
      await onAutoSubtitleAll(activeSubtitleLang, forceAll);
    } finally {
      setIsAutoSubtitlingAll(false);
    }
  };

  const handleGenerateOnScreen = async (
    modeOverride?: OnScreenTextAiMode,
    opts?: { preserveExistingOverlayStyle?: boolean; language?: SubtitleLanguage }
  ) => {
    if (!activeClip || isGeneratingOnScreen) return;
    const effectiveMode = modeOverride || onScreenAiMode;
    setIsGeneratingOnScreen(true);
    try {
      await onGenerateOnScreenText(activeClip, effectiveMode, onScreenPrompt.trim(), {
        ...opts,
        language: opts?.language || activeSubtitleLang,
      });
    } finally {
      setIsGeneratingOnScreen(false);
    }
  };

  const handleAiSmartTrim = async () => {
    if (!activeClip || isAiTrimming) return;
    setIsAiTrimming(true);
    setAiTrimNote(null);
    try {
      const res = await onAiTrimClip(activeClip);
      if (res) setAiTrimNote(res.reason);
    } finally {
      setIsAiTrimming(false);
    }
  };

  const handleAiEditAction = async (mode: 'polish' | 'custom', customText?: string) => {
    if (!activeClip || isAiEditing) return;
    const promptVal = (customText ?? aiEditPrompt).trim();
    if (mode === 'custom' && !promptVal) return;
    setIsAiEditing(true);
    setAiEditNote(null);
    try {
      const summary = await onAiEditClip(activeClip, mode, promptVal);
      if (summary) {
        setAiEditNote(summary);
        if (mode === 'custom' && !customText) setAiEditPrompt('');
      }
    } finally {
      setIsAiEditing(false);
    }
  };

  const handleAiRewrite = async () => {
    if (!activeClip || isAiRewriting) return;
    setIsAiRewriting(true);
    try {
      const opts = await onAiRewriteClip(activeClip, aiRewriteTone, {
        language: activeSubtitleLang,
      });
      setAiRewriteOptions(opts);
    } finally {
      setIsAiRewriting(false);
    }
  };

  const previewSfx = (sfxId: SfxId) => {
    const asset = SFX_BY_ID[sfxId];
    if (!asset) return;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    const audio = new Audio(asset.url);
    const masterVol = typeof activeClip?.sfxVolume === 'number' ? activeClip.sfxVolume : 1;
    audio.volume = Math.min(1, Math.max(0, 0.85 * masterVol));
    previewAudioRef.current = audio;
    audio.play().catch(() => undefined);
  };

  const handleAutoSfxWithFeedback = async () => {
    if (!activeClip || isGeneratingSfx) return;
    setIsGeneratingSfx(true);
    try {
      await onAutoSfx(activeClip, sfxIntensity);
    } finally {
      setIsGeneratingSfx(false);
    }
  };

  const toggleCaptionsEnabled = () => {
    if (!activeClip) return;
    if (activeClip.captionStyle !== 'none') {
      lastCaptionStyleRef.current[activeClip.id] = activeClip.captionStyle;
      onUpdateClip(activeClip.id, { captionStyle: 'none' });
    } else {
      const fallbackStyle: CaptionStyle =
        lastCaptionStyleRef.current[activeClip.id] ||
        (activeClip.cropMode === 'split' ? 'reaction-pop' : 'hormozi');
      onUpdateClip(activeClip.id, { captionStyle: fallbackStyle });
    }
  };

  const toggleAllAiLayers = () => {
    if (!activeClip) return;
    const isAnyOn =
      Boolean(activeClip.sfxEnabled) ||
      Boolean(activeClip.onScreenTextEnabled) ||
      activeClip.captionStyle !== 'none';
    if (isAnyOn) {
      if (activeClip.captionStyle !== 'none') {
        lastCaptionStyleRef.current[activeClip.id] = activeClip.captionStyle;
      }
      onUpdateClip(activeClip.id, {
        captionStyle: 'none',
        onScreenTextEnabled: false,
        sfxEnabled: false,
      });
    } else {
      const fallbackStyle: CaptionStyle =
        lastCaptionStyleRef.current[activeClip.id] ||
        (activeClip.cropMode === 'split' ? 'reaction-pop' : 'hormozi');
      onUpdateClip(activeClip.id, {
        captionStyle:
          activeClip.captionStyle === 'none' ? fallbackStyle : activeClip.captionStyle,
        onScreenTextEnabled: true,
        sfxEnabled: true,
      });
    }
  };

  const handleRegenerateAllAiWithFeedback = async () => {
    if (!activeClip || isRegeneratingAll) return;
    setIsRegeneratingAll(true);
    try {
      await onRegenerateAllAi(activeClip, {
        language: activeSubtitleLang,
        intensity: sfxIntensity,
      });
    } finally {
      setIsRegeneratingAll(false);
    }
  };

  useEffect(() => {
    if (activeClip?.aiEditStyle) {
      setSelectedAutoEditStyle(activeClip.aiEditStyle);
    }
    setSelectedDecisionId(null);
  }, [activeClip?.id, activeClip?.aiEditStyle]);

  const handleRunAutoEdit = async (styleOverride?: AiEditStyle) => {
    if (!activeClip || !onAutoEditClip || isRunningAutoEdit) return;
    const style = styleOverride || selectedAutoEditStyle;
    setSelectedAutoEditStyle(style);
    setIsRunningAutoEdit(true);
    setAutoEditStatusNote(null);
    try {
      const res = await onAutoEditClip(activeClip, style);
      if (res) {
        setAutoEditStatusNote(
          `${res.decisionsCount} editing decisions applied. ${res.summary}`
        );
      }
    } finally {
      setIsRunningAutoEdit(false);
    }
  };

  const addSfxAtPlayhead = (sfxId: SfxId, explicitFlash?: FlashColor) => {
    if (!activeClip) return;
    previewSfx(sfxId);
    const t = Number(
      Math.max(
        activeClip.startTime,
        Math.min(activeClip.endTime - 0.1, currentTime || activeClip.startTime + 0.5)
      ).toFixed(2)
    );
    const resolvedFlash: FlashColor | undefined =
      explicitFlash ?? SFX_BY_ID[sfxId]?.defaultFlash;
    const nextCue: SfxCue = {
      id: `sfx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      sfxId,
      time: t,
      volume: 0.95,
      ...(resolvedFlash && resolvedFlash !== 'none' ? { flashColor: resolvedFlash } : {}),
    };
    const nextList = [...(activeClip.sfxCues || []), nextCue].sort((a, b) => a.time - b.time);
    onUpdateClip(activeClip.id, { sfxEnabled: true, sfxCues: nextList });
  };

  const updateSfxCue = (cueId: string, patch: Partial<SfxCue>) => {
    if (!activeClip) return;
    const nextList = (activeClip.sfxCues || [])
      .map((c) => (c.id === cueId ? { ...c, ...patch } : c))
      .sort((a, b) => a.time - b.time);
    onUpdateClip(activeClip.id, { sfxCues: nextList });
  };

  const removeSfxCue = (cueId: string) => {
    if (!activeClip) return;
    const nextList = (activeClip.sfxCues || []).filter((c) => c.id !== cueId);
    onUpdateClip(activeClip.id, { sfxCues: nextList });
  };

  if (!activeClip) {
    return (
      <div className="min-h-[calc(100vh-62px)] bg-[#F5F8FC]">
        <div className="border-b border-[#E3EAF1] bg-white px-4 py-3 sm:px-6">
          <div className="max-w-[960px] mx-auto flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => (onBack ? onBack() : onNavigateTab?.('library'))}
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E3EAF1] bg-white text-xs font-semibold text-[#172033] hover:border-[#1599D6] hover:text-[#1599D6] cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{backLabel || 'Back to Library'}</span>
            </button>
            <span className="truncate text-xs font-medium text-[#718096]">
              {project.originalName}
            </span>
          </div>
        </div>
        <div className="max-w-[960px] mx-auto px-6 py-16 text-center space-y-5 animate-ui-enter">
          <Film className="w-10 h-10 text-[#1599D6] mx-auto" aria-hidden="true" />
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold text-[#172033]">No clips generated for this video yet</h2>
            <p className="text-sm text-[#718096]">
              Run AI viral detection on {project.originalName} or create a custom clip from the timeline.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {onOpenAiEdit && (
              <button
                type="button"
                onClick={onOpenAiEdit}
                className="ui-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Open in AI Edit</span>
              </button>
            )}
            <button
              type="button"
              disabled={reanalyzing}
              onClick={onReanalyzeProject}
              className={`${onOpenAiEdit ? 'ui-btn-secondary border' : 'ui-btn-primary'} inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50`}
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{reanalyzing ? 'Analyzing Video...' : 'Find Viral Clips'}</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateCustomClip(0, Math.min(30, project.duration))}
              className="ui-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create Custom Clip</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleRunProjectHookScan = async (scanMode: 'clips' | 'discover') => {
    if (!onDetectProjectHooks || isDetectingProjectHooks) return;
    setIsDetectingProjectHooks(scanMode);
    setHookDetectorError(null);
    setHookDetectorNote(null);
    try {
      const result = await onDetectProjectHooks(scanMode);
      if (result) {
        setSortBy('hook');
        const parts: string[] = [];
        if (result.addedCount > 0) {
          parts.push(`Found ${result.addedCount} new 2s hook clip${result.addedCount === 1 ? '' : 's'}`);
        } else {
          parts.push(`Scanned ${result.scannedCount} clip${result.scannedCount === 1 ? '' : 's'}`);
        }
        parts.push(
          `${result.priorityCount} priority (>80)`
        );
        setHookDetectorNote(parts.join(' · '));
      }
    } catch (err) {
      setHookDetectorError(
        err instanceof Error ? err.message : 'Failed to run 2-second hook detection.'
      );
    } finally {
      setIsDetectingProjectHooks(null);
    }
  };

  const handleRunSingleClipHookScan = async () => {
    if (!onDetectClipHook || isDetectingClipHook) return;
    setIsDetectingClipHook(true);
    setHookDetectorError(null);
    setHookDetectorNote(null);
    try {
      const analysis = await onDetectClipHook(activeClip);
      if (analysis) {
        setHookDetectorNote(
          `2s Hook: ${analysis.hookScore}/100 · ${analysis.hookType}${
            analysis.isPriority ? ' (Priority 80+)' : ''
          }`
        );
      }
    } catch (err) {
      setHookDetectorError(
        err instanceof Error ? err.message : 'Failed to analyze this clip’s 2-second hook.'
      );
    } finally {
      setIsDetectingClipHook(false);
    }
  };

  const captionStyleChoices: Array<{ id: CaptionStyle; label: string }> = [
    { id: 'ae-crimson-halo', label: 'AE Crimson Halo' },
    { id: 'ae-white-halo', label: 'AE Soft White' },
    { id: 'ae-ember-red', label: 'AE Crimson Neon' },
    { id: 'speed-viral', label: 'Speed Multi-Color' },
    { id: 'hormozi', label: 'Hormozi Bold' },
    { id: 'reaction-pop', label: 'Reaction Pop' },
    { id: 'clean', label: 'Clean Box' },
    { id: 'neon', label: 'Amber Pop' },
    { id: 'serif', label: 'Editorial' },
    { id: 'none', label: 'Off' },
  ];

  const topCrop: SplitRegionConfig = activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 };
  const bottomCrop: SplitRegionConfig = activeClip.splitBottomCrop || { x: 0.5, y: 0.72, zoom: 1 };
  const splitRatio = typeof activeClip.splitRatio === 'number' ? activeClip.splitRatio : 0.42;

  const applyViralReactionPreset = () => {
    const patch: Partial<ClipCandidate> = {
      aspectRatio: '9:16',
      cropMode: 'split',
      splitSource: 'self',
      splitRatio: 0.44,
      splitDivider: false,
      splitTopCrop: { x: 0.5, y: 0.25, zoom: 1 },
      splitBottomCrop: { x: 0.5, y: 0.72, zoom: 1 },
      captionStyle: 'speed-viral',
      captionPosition: 'middle',
      captionX: undefined,
      captionY: undefined,
      captionAnimation: 'blur-slam',
      colorGrade: 'speed-crisp',
      sharpness: 65,
      ccBrightness: 2,
      ccContrast: 10,
      ccSaturation: 12,
      beatPulse: true,
      impactShake: true,
      impactFlash: true,
      endingEffect: 'busted',
      endingEmoji: '😂',
    };
    onUpdateClip(activeClip.id, patch);
    if (activeClip.captions.length === 0) {
      void handleSyncCaptionsForClip({ ...activeClip, ...patch }, activeSubtitleLang);
    }
    setAiEditNote(
      'Applied Speed Viral GTA Edit: Top/Bottom split, multi-color Blur Slam captions, Speed HDR + 65% Sharpness, Rage Flash, Shake & Busted ending.'
    );
  };

  const buildDisableSplitDecisions = (clip: ClipCandidate) => {
    if (!Array.isArray(clip.aiEditDecisions) || clip.aiEditDecisions.length === 0) {
      return undefined;
    }
    let changed = false;
    const next = clip.aiEditDecisions.map((d) => {
      if (d.type === 'split-screen' || d.cropMode === 'split') {
        changed = true;
        return {
          ...d,
          enabled: d.type === 'split-screen' ? false : d.enabled,
          cropMode: d.cropMode === 'split' ? ('fill' as CropMode) : d.cropMode,
        };
      }
      return d;
    });
    return changed ? next : undefined;
  };

  const handleTurnOffSplitScreen = () => {
    const nextDecisions = buildDisableSplitDecisions(activeClip);
    const patch: Partial<ClipCandidate> = {
      cropMode: 'fill',
      skullFraming: activeClip.skullFraming === 'split' ? 'fill' : activeClip.skullFraming,
    };
    if (nextDecisions) {
      patch.aiEditDecisions = nextDecisions;
    }
    onUpdateClip(activeClip.id, patch);
  };

  const resolvedSkullCfg = resolveSkullConfig(
    activeClip.skullConfig,
    activeClip.cropMode,
    activeClip.splitRatio
  );

  const updateSkullConfig = (patch: Partial<SkullConfig>) => {
    const existing = activeClip.skullConfig || {};
    const nextCfg: SkullConfig = {
      ...existing,
      ...patch,
    };
    if (patch.position !== undefined) {
      if (patch.position === 'split-line') {
        delete nextCfg.xPct;
        delete nextCfg.yPct;
      } else if (patch.position !== 'custom') {
        nextCfg.xPct = 50;
        nextCfg.yPct = getPresetDefaultYPct(
          patch.position,
          activeClip.cropMode,
          activeClip.splitRatio
        );
      }
    } else if (patch.xPct !== undefined || patch.yPct !== undefined) {
      nextCfg.position = 'custom';
    }
    onUpdateClip(activeClip.id, {
      skullConfig: nextCfg,
    });
  };

  const handleSkullFileUpload = async (file: File | null | undefined) => {
    if (!file) return;
    setSkullUploadError(null);
    setSkullUploadBusy(true);
    try {
      if (onUploadCustomSkull) {
        await onUploadCustomSkull(file, activeClip.id);
      } else {
        const asset = await normalizeCustomSkullFile(file);
        onUpdateClip(activeClip.id, {
          endingEffect: 'skull',
          skullConfig: {
            ...(activeClip.skullConfig || {}),
            customImageId: asset.id,
            customImageName: asset.name,
            customImageDataUrl: asset.dataUrl,
          },
        });
      }
    } catch (err) {
      setSkullUploadError(err instanceof Error ? err.message : 'Failed to load skull image.');
    } finally {
      setSkullUploadBusy(false);
      if (skullFileInputRef.current) {
        skullFileInputRef.current.value = '';
      }
    }
  };

  const handlePreviewSkullEnding = () => {
    const dur = Math.max(0.5, activeClip.endTime - activeClip.startTime);
    const timing = getSkullEndingTiming(dur, resolvedSkullCfg.freezeDurationSec);
    const seekTarget = timing.active
      ? Math.max(activeClip.startTime, activeClip.startTime + timing.startSec - 0.35)
      : Math.max(activeClip.startTime, activeClip.endTime - Math.min(2.5, dur * 0.6));
    onSeekTo(Number(seekTarget.toFixed(2)));
  };

  const renderSkullPackControls = (_compact = false) => {
    const hasCustomImg = Boolean(resolvedSkullCfg.customImageDataUrl);
    const activeSticker = resolveEndingSticker(activeClip.skullConfig, {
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
    const previewImgSrc = activeSticker.src;
    const isAutoMode = activeSticker.mode === 'auto';
    const glowSwatches = [
      { id: 'auto', label: 'Auto', color: '' },
      { id: '#FFFFFF', label: 'White', color: '#FFFFFF' },
      { id: '#EF4444', label: 'Red', color: '#EF4444' },
      { id: '#3B82F6', label: 'Blue', color: '#3B82F6' },
      { id: '#FACC15', label: 'Gold', color: '#FACC15' },
      { id: '#A855F7', label: 'Purple', color: '#A855F7' },
    ];
    const currentPickerHex = /^#[0-9a-fA-F]{6}$/.test(resolvedSkullCfg.glowColor)
      ? resolvedSkullCfg.glowColor
      : '#FFFFFF';

    return (
      <div className="rounded-lg border border-[#E3EAF1] bg-[#F0F5FA]/75 p-2.5 space-y-3 animate-ui-list">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold text-[#172033]">Skull Ending Animation</span>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={handlePreviewSkullEnding}
              className="ui-btn-primary inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer"
            >
              <Play className="w-2.5 h-2.5" aria-hidden="true" />
              Preview Ending
            </button>
            <button
              type="button"
              onClick={() => updateSkullConfig({ dropBoost: !resolvedSkullCfg.dropBoost })}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-all ${
                resolvedSkullCfg.dropBoost
                  ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
              }`}
            >
              {resolvedSkullCfg.dropBoost ? 'Drop Swell ON' : 'Drop Swell OFF'}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateClip(activeClip.id, { censorProfanity: !Boolean(activeClip.censorProfanity) })
              }
              className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-all ${
                activeClip.censorProfanity
                  ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
              }`}
            >
              {activeClip.censorProfanity ? 'Bleep Censor ON' : 'Bleep Censor OFF'}
            </button>
          </div>
        </div>

        {/* Built-in Auto Emoji Picker (14 deduplicated reaction stickers) */}
        <div className="rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold text-[#172033]">
                Ending Reaction Emoji
              </span>
              <span className="block text-[10px] text-[#718096] truncate">
                {activeSticker.mode === 'auto'
                  ? `Auto: ${activeSticker.name}${activeSticker.reason ? ` · ${activeSticker.reason}` : ''}`
                  : activeSticker.mode === 'manual'
                  ? `Pinned: ${activeSticker.name}`
                  : activeSticker.mode === 'custom'
                  ? `Custom: ${activeSticker.name}`
                  : 'Default Skull'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                const nextCfg = { ...(activeClip.skullConfig || {}) };
                delete nextCfg.customImageId;
                delete nextCfg.customImageName;
                delete nextCfg.customImageDataUrl;
                delete nextCfg.builtInAssetId;
                nextCfg.autoEmoji = true;
                onUpdateClip(activeClip.id, { skullConfig: nextCfg });
              }}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer shrink-0 transition-all ${
                isAutoMode
                  ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
                  : 'bg-[#F0F5FA] text-[#172033] border-[#E3EAF1] hover:border-[#1599D6]'
              }`}
            >
              {isAutoMode ? 'Auto ON' : 'Use Auto'}
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {BUILT_IN_ENDING_EMOJIS.map((em) => {
              const isSelected = !hasCustomImg && activeSticker.assetId === em.id;
              return (
                <button
                  key={em.id}
                  type="button"
                  title={`${em.name} (${em.mood})`}
                  aria-label={`Choose ${em.name} ending emoji`}
                  onClick={() => {
                    const nextCfg = { ...(activeClip.skullConfig || {}) };
                    delete nextCfg.customImageId;
                    delete nextCfg.customImageName;
                    delete nextCfg.customImageDataUrl;
                    nextCfg.autoEmoji = false;
                    nextCfg.builtInAssetId = em.id;
                    onUpdateClip(activeClip.id, { skullConfig: nextCfg });
                  }}
                  className={`aspect-square rounded-md border p-0.5 flex items-center justify-center cursor-pointer transition-all bg-[#F0F5FA] ${
                    isSelected
                      ? isAutoMode
                        ? 'border-emerald-400 ring-1 ring-emerald-400'
                        : 'border-[#1599D6] ring-1 ring-[#1599D6]/35'
                      : 'border-[#E3EAF1] hover:border-[#1599D6]'
                  }`}
                >
                  <img
                    src={em.src}
                    alt={em.name}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Dedicated Custom Skull Upload Section */}
        <div className="rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#172033]">Custom Upload (Optional)</span>
            <span className="text-[10px] text-[#718096]">Transparent PNG / WebP</span>
          </div>

          <input
            ref={skullFileInputRef}
            type="file"
            accept="image/png,image/webp,image/jpeg,image/jpg"
            className="hidden"
            onChange={(e) => handleSkullFileUpload(e.target.files?.[0])}
          />

          <div className="flex items-center gap-2.5">
            <div
              className="w-14 h-14 shrink-0 rounded-lg border border-[#E3EAF1] flex items-center justify-center p-1 overflow-hidden"
              style={{
                backgroundColor: '#111827',
                backgroundImage:
                  'linear-gradient(45deg, #1E293B 25%, transparent 25%), linear-gradient(-45deg, #1E293B 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1E293B 75%), linear-gradient(-45deg, transparent 75%, #1E293B 75%)',
                backgroundSize: '12px 12px',
                backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
              }}
            >
              <img
                src={previewImgSrc}
                alt={activeSticker.name || 'Ending emoji preview'}
                className="w-full h-full object-contain"
              />
            </div>

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-[#172033] truncate">
                  {activeSticker.name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={skullUploadBusy}
                  onClick={() => skullFileInputRef.current?.click()}
                  className="ui-btn-primary inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3 h-3" aria-hidden="true" />
                  {skullUploadBusy ? 'Loading...' : hasCustomImg ? 'Replace Image' : 'Upload PNG / WebP'}
                </button>
                {hasCustomImg && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectCustomSkull) {
                        onSelectCustomSkull(null, activeClip.id);
                      } else {
                        const nextCfg = { ...(activeClip.skullConfig || {}) };
                        delete nextCfg.customImageId;
                        delete nextCfg.customImageName;
                        delete nextCfg.customImageDataUrl;
                        onUpdateClip(activeClip.id, { skullConfig: nextCfg });
                      }
                    }}
                    className="ui-btn-secondary inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {skullUploadError && (
            <p className="text-[10px] text-red-700 font-medium">{skullUploadError}</p>
          )}

          {customSkulls.length > 0 && (
            <div className="pt-1.5 border-t border-[#E3EAF1] space-y-1">
              <span className="block text-[10px] font-medium text-[#718096]">
                Saved Across Projects ({customSkulls.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {customSkulls.map((asset) => {
                  const isActive =
                    resolvedSkullCfg.customImageId === asset.id ||
                    (!resolvedSkullCfg.customImageId && activeCustomSkullId === asset.id && hasCustomImg);
                  return (
                    <div key={asset.id} className="relative group">
                      <button
                        type="button"
                        onClick={() => {
                          if (onSelectCustomSkull) {
                            onSelectCustomSkull(asset, activeClip.id);
                          } else {
                            onUpdateClip(activeClip.id, {
                              skullConfig: {
                                ...(activeClip.skullConfig || {}),
                                customImageId: asset.id,
                                customImageName: asset.name,
                                customImageDataUrl: asset.dataUrl,
                              },
                            });
                          }
                        }}
                        title={`Use "${asset.name}"`}
                        className={`w-10 h-10 rounded-md border p-1 flex items-center justify-center cursor-pointer transition-all bg-[#F0F5FA] ${
                          isActive
                            ? 'border-[#1599D6] ring-1 ring-[#1599D6]/35'
                            : 'border-[#E3EAF1] hover:border-[#1599D6]'
                        }`}
                      >
                        <img
                          src={asset.dataUrl}
                          alt={asset.name}
                          className="w-full h-full object-contain"
                        />
                      </button>
                      {onDeleteCustomSkull && (
                        <button
                          type="button"
                          aria-label={`Delete saved skull ${asset.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomSkull(asset.id);
                          }}
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] leading-none flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer shadow"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Skull Look */}
        <div className="space-y-1">
          <span className="block text-[10px] font-medium text-[#718096]">Skull Look</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
            {(
              [
                { id: 'classic-phonk', label: 'Classic Phonk' },
                { id: 'gta-police', label: 'GTA Police' },
                { id: 'crimson-rage', label: 'Crimson Rage' },
                { id: 'manga-contrast', label: 'Manga Ink' },
              ] as Array<{ id: SkullVariant; label: string }>
            ).map((sv) => (
              <button
                key={sv.id}
                type="button"
                onClick={() => {
                  if (sv.id === 'gta-police') {
                    onUpdateClip(activeClip.id, {
                      impactFlash: true,
                      impactFlashMode: 'police',
                      skullConfig: { ...(activeClip.skullConfig || {}), variant: sv.id },
                    });
                  } else {
                    updateSkullConfig({ variant: sv.id });
                  }
                }}
                className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer whitespace-nowrap transition-all ${
                  resolvedSkullCfg.variant === sv.id
                    ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
                    : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                }`}
              >
                {sv.label}
              </button>
            ))}
          </div>
        </div>

        {/* Placement Presets & Ending Length */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="space-y-1">
            <span className="block text-[10px] font-medium text-[#718096]">
              Skull Placement {resolvedSkullCfg.position === 'custom' ? '(Custom XY)' : ''}
            </span>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'split-line', label: 'Split Seam' },
                  { id: 'center', label: 'Center' },
                  { id: 'top', label: 'Top' },
                  { id: 'bottom', label: 'Bottom' },
                ] as Array<{ id: SkullPosition; label: string }>
              ).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => updateSkullConfig({ position: sp.id })}
                  className={`py-1 px-1 rounded text-[10px] font-semibold border cursor-pointer whitespace-nowrap transition-all ${
                    resolvedSkullCfg.position === sp.id
                      ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
                      : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[10px] font-medium text-[#718096]">Ending Length</span>
            <div className="grid grid-cols-3 gap-1">
              {[
                { dur: 1.92, label: '1.9s Fast' },
                { dur: 2.6, label: '2.6s (2-3s)' },
                { dur: 3.2, label: '3.2s Long' },
              ].map((opt) => (
                <button
                  key={opt.dur}
                  type="button"
                  onClick={() => updateSkullConfig({ freezeDurationSec: opt.dur })}
                  className={`py-1 px-1.5 rounded text-[10px] font-mono font-semibold border cursor-pointer whitespace-nowrap transition-all ${
                    Math.abs(resolvedSkullCfg.freezeDurationSec - opt.dur) < 0.2
                      ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
                      : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Transform Sliders: Size, X, Y, Opacity */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-[#718096] w-12 shrink-0">Size</span>
            <input
              type="range"
              aria-label="Skull overlay size"
              min={0.3}
              max={2.2}
              step={0.05}
              value={resolvedSkullCfg.scale}
              onChange={(e) => updateSkullConfig({ scale: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-[#172033] tabular-nums w-9 text-right shrink-0">
              {resolvedSkullCfg.scale.toFixed(2)}x
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-[#718096] w-12 shrink-0">Opacity</span>
            <input
              type="range"
              aria-label="Skull overlay opacity"
              min={0.1}
              max={1.0}
              step={0.05}
              value={resolvedSkullCfg.opacity}
              onChange={(e) => updateSkullConfig({ opacity: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-[#172033] tabular-nums w-9 text-right shrink-0">
              {Math.round(resolvedSkullCfg.opacity * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-[#718096] w-12 shrink-0">X Pos</span>
            <input
              type="range"
              aria-label="Skull X position"
              min={10}
              max={90}
              step={1}
              value={Math.round(resolvedSkullCfg.xPct)}
              onChange={(e) => updateSkullConfig({ xPct: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-[#172033] tabular-nums w-9 text-right shrink-0">
              {Math.round(resolvedSkullCfg.xPct)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-[#718096] w-12 shrink-0">Y Pos</span>
            <input
              type="range"
              aria-label="Skull Y position"
              min={10}
              max={90}
              step={1}
              value={Math.round(resolvedSkullCfg.yPct)}
              onChange={(e) => updateSkullConfig({ yPct: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-[#172033] tabular-nums w-9 text-right shrink-0">
              {Math.round(resolvedSkullCfg.yPct)}%
            </span>
          </div>
        </div>

        {/* Glow & Shadow Controls */}
        <div className="space-y-2 pt-1 border-t border-[#E3EAF1]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-[#718096] w-12 shrink-0">Glow</span>
              <input
                type="range"
                aria-label="Skull glow intensity"
                min={0}
                max={100}
                step={5}
                value={Math.round(resolvedSkullCfg.glow)}
                onChange={(e) => updateSkullConfig({ glow: Number(e.target.value) })}
                className="w-full accent-[#1599D6] cursor-pointer"
              />
              <span className="text-[10px] font-mono text-[#172033] tabular-nums w-9 text-right shrink-0">
                {Math.round(resolvedSkullCfg.glow)}%
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-[#718096] w-12 shrink-0">Shadow</span>
              <input
                type="range"
                aria-label="Skull shadow intensity"
                min={0}
                max={100}
                step={5}
                value={Math.round(resolvedSkullCfg.shadow)}
                onChange={(e) => updateSkullConfig({ shadow: Number(e.target.value) })}
                className="w-full accent-[#1599D6] cursor-pointer"
              />
              <span className="text-[10px] font-mono text-[#172033] tabular-nums w-9 text-right shrink-0">
                {Math.round(resolvedSkullCfg.shadow)}%
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-medium text-[#718096] shrink-0">Glow Color</span>
            <div className="flex flex-wrap items-center gap-1">
              {glowSwatches.map((sw) => {
                const selected =
                  resolvedSkullCfg.glowColor.toUpperCase() === sw.id.toUpperCase();
                return (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => updateSkullConfig({ glowColor: sw.id })}
                    title={sw.label}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border cursor-pointer flex items-center gap-1 transition-all ${
                      selected
                        ? 'bg-[#1599D6] text-white border-[#1599D6] shadow-xs shadow-slate-200/60'
                        : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                    }`}
                  >
                    {sw.color && (
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-slate-600"
                        style={{ backgroundColor: sw.color }}
                      />
                    )}
                    {sw.label}
                  </button>
                );
              })}
              <input
                type="color"
                aria-label="Custom glow color"
                value={currentPickerHex}
                onChange={(e) =>
                  updateSkullConfig({ glowColor: e.target.value.toUpperCase() })
                }
                className="w-6 h-5 p-0 border border-[#E3EAF1] rounded cursor-pointer bg-[#F5F8FC]"
              />
            </div>
          </div>
        </div>
      </div>
    );
  };

  const captionAnimationChoices: Array<{ id: CaptionAnimation; label: string }> = [
    { id: 'ae-ember-type', label: 'AE Crimson-White' },
    { id: 'ae-crimson-split', label: 'AE Split Crimson' },
    { id: 'ae-word-blur', label: 'AE Word Blur' },
    { id: 'ae-glow-drift', label: 'AE Soft Halo' },
    { id: 'fade-in', label: 'Fade In' },
    { id: 'pop', label: 'Pop' },
    { id: 'glow', label: 'Glow' },
    { id: 'slide-up', label: 'Slide Up' },
    { id: 'zoom-slam', label: 'Zoom Slam' },
    { id: 'typewriter', label: 'Typewriter' },
    { id: 'word-pop', label: 'Word Pop' },
    { id: 'blur-slam', label: 'Blur Slam' },
    { id: 'word-pill', label: 'Active Pill' },
    { id: 'bounce', label: 'Bounce' },
    { id: 'karaoke', label: 'Karaoke' },
    { id: 'focus-blur', label: 'Focus Blur' },
    { id: 'glow-sweep', label: 'Neon Glow' },
    { id: 'flip-in', label: 'Snap Rise' },
    { id: 'neon-outline', label: 'Neon Outline Kinetic Typography' },
    { id: 'cinematic-neon', label: 'Cinematic Neon Dual-Line' },
    { id: 'cinematic-glow', label: 'Cinematic Glow Text Animation' },
    { id: 'none', label: 'Static (Off)' },
  ];

  const selectCaptionAnimation = (animId: CaptionAnimation) => {
    if (animId === 'cinematic-glow') {
      const keepExisting =
        activeClip.captionAnimation === 'cinematic-glow' &&
        activeClip.cinematicGlowConfig?.presetId !== 'mix-all' &&
        activeClip.cinematicGlowConfig?.presetId !== 'new-color-combos';
      onUpdateClip(activeClip.id, {
        captionAnimation: 'cinematic-glow',
        captionPosition: activeClip.captionAnimation === 'cinematic-glow' ? activeClip.captionPosition : 'middle',
        captionMode: 'phrase',
        cinematicGlowConfig: keepExisting
          ? activeClip.cinematicGlowConfig || getDefaultCinematicGlowConfig('emerald-cinematic')
          : getDefaultCinematicGlowConfig('emerald-cinematic'),
      });
    } else if (animId === 'cinematic-neon') {
      const keepExisting = activeClip.captionAnimation === 'cinematic-neon';
      onUpdateClip(activeClip.id, {
        captionAnimation: 'cinematic-neon',
        captionPosition: keepExisting ? activeClip.captionPosition : 'middle',
        captionMode: 'phrase',
        neonOutlineConfig: keepExisting
          ? resolveNeonOutlineConfig(activeClip.neonOutlineConfig, 'cinematic-neon')
          : { ...DEFAULT_CINEMATIC_NEON_CONFIG },
      });
    } else if (animId === 'neon-outline') {
      const comingFromCinematic = activeClip.captionAnimation === 'cinematic-neon';
      onUpdateClip(activeClip.id, {
        captionAnimation: 'neon-outline',
        captionPosition: 'middle',
        captionMode: 'phrase',
        neonOutlineConfig: comingFromCinematic
          ? { ...DEFAULT_NEON_OUTLINE_CONFIG }
          : {
              ...DEFAULT_NEON_OUTLINE_CONFIG,
              ...(activeClip.neonOutlineConfig || {}),
            },
      });
    } else {
      onUpdateClip(activeClip.id, { captionAnimation: animId });
    }
  };

  const selectCinematicGlowMixAll = () => {
    onUpdateClip(activeClip.id, {
      captionStyle:
        activeClip.captionStyle === 'none' ? 'hormozi' : activeClip.captionStyle,
      captionAnimation: 'cinematic-glow',
      captionPosition:
        activeClip.captionAnimation === 'cinematic-glow'
          ? activeClip.captionPosition
          : 'middle',
      captionMode: 'phrase',
      cinematicGlowConfig: createFreshCinematicGlowMixConfig(
        activeClip.cinematicGlowConfig?.colorSeed
      ),
    });
  };

  const selectNewColorCombosMix = () => {
    onUpdateClip(activeClip.id, {
      captionStyle:
        activeClip.captionStyle === 'none' ? 'hormozi' : activeClip.captionStyle,
      captionAnimation: 'cinematic-glow',
      captionPosition:
        activeClip.captionAnimation === 'cinematic-glow'
          ? activeClip.captionPosition
          : 'middle',
      captionMode: 'phrase',
      cinematicGlowConfig: createFreshNewColorCombosConfig(
        activeClip.cinematicGlowConfig?.colorSeed
      ),
    });
  };

  const shuffleCinematicGlowColors = () => {
    const baseCfg =
      activeClip.cinematicGlowConfig ||
      createFreshNewColorCombosConfig(0);
    onUpdateClip(activeClip.id, {
      cinematicGlowConfig: {
        ...baseCfg,
        dynamicTextColors: true,
        colorSeed: nextCinematicGlowColorSeed(baseCfg.colorSeed),
      },
    });
  };

  const isCinematicGlowMixActive =
    activeClip.captionAnimation === 'cinematic-glow' &&
    activeClip.cinematicGlowConfig?.presetId === 'mix-all';

  const isNewColorCombosActive =
    activeClip.captionAnimation === 'cinematic-glow' &&
    activeClip.cinematicGlowConfig?.presetId === 'new-color-combos';

  const updateNeonOutline = (patch: Partial<NeonOutlineConfig>) => {
    const preset =
      activeClip.captionAnimation === 'cinematic-neon' ? 'cinematic-neon' : 'neon-outline';
    const merged = resolveNeonOutlineConfig(
      {
        ...(activeClip.neonOutlineConfig || {}),
        ...patch,
      },
      preset
    );
    onUpdateClip(activeClip.id, { neonOutlineConfig: merged });
  };

  const renderNeonOutlineControls = () => {
    const isDualNeon =
      activeClip.captionAnimation === 'neon-outline' ||
      activeClip.captionAnimation === 'cinematic-neon';
    if (activeClip.captionStyle === 'none' || !isDualNeon) {
      return null;
    }
    const isCinematic = activeClip.captionAnimation === 'cinematic-neon';
    const presetKey = isCinematic ? 'cinematic-neon' : 'neon-outline';
    const presetDefaults = isCinematic
      ? DEFAULT_CINEMATIC_NEON_CONFIG
      : DEFAULT_NEON_OUTLINE_CONFIG;
    const cfg = resolveNeonOutlineConfig(activeClip.neonOutlineConfig, presetKey);
    return (
      <div className="rounded-lg border border-[#E3EAF1] bg-[#F0F5FA]/75 p-3 space-y-3 animate-ui-list">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#172033]">
            {isCinematic ? 'Cinematic Neon Dual-Line Settings' : 'Neon Outline Kinetic Settings'}
          </span>
          <button
            type="button"
            onClick={() => updateNeonOutline(presetDefaults)}
            className="text-[11px] font-medium text-[#1599D6] hover:text-[#1184BA] cursor-pointer"
          >
            Reset Defaults
          </button>
        </div>

        {/* Core Toggles */}
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { key: 'solidFirstLine', label: 'Solid First Line' },
              { key: 'outlinedSecondLine', label: isCinematic ? 'Outlined Line 2' : 'Outlined Second Line' },
              { key: 'progressiveReveal', label: isCinematic ? 'Word-by-Word Reveal' : 'Progressive Reveal' },
              { key: 'neonGlow', label: 'Neon Glow' },
            ] as const
          ).map((tg) => {
            const on = cfg[tg.key];
            return (
              <button
                key={tg.key}
                type="button"
                aria-pressed={on}
                onClick={() => updateNeonOutline({ [tg.key]: !on })}
                className={`py-1.5 px-2 rounded border text-[11px] font-medium flex items-center justify-between gap-1.5 cursor-pointer transition-all ${
                  on
                    ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold shadow-xs shadow-slate-200/60'
                    : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
                }`}
              >
                <span className="truncate">{tg.label}</span>
                <span className="font-mono text-[10px]">{on ? 'ON' : 'OFF'}</span>
              </button>
            );
          })}
          {isCinematic && (
            <button
              type="button"
              aria-pressed={cfg.cinematicBackdrop}
              onClick={() => updateNeonOutline({ cinematicBackdrop: !cfg.cinematicBackdrop })}
              className={`col-span-2 py-1.5 px-2 rounded border text-[11px] font-medium flex items-center justify-between gap-1.5 cursor-pointer transition-all ${
                cfg.cinematicBackdrop
                  ? 'bg-[#1599D6] text-white border-[#1599D6] font-semibold shadow-xs shadow-slate-200/60'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#E3EAF1] hover:border-[#1599D6]'
              }`}
            >
              <span className="truncate">Smoky Ember Backdrop &amp; Particles</span>
              <span className="font-mono text-[10px]">{cfg.cinematicBackdrop ? 'ON' : 'OFF'}</span>
            </button>
          )}
        </div>

        {/* Font Family & Weight */}
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#718096]">Font Family</span>
            <select
              value={cfg.fontFamily}
              onChange={(e) =>
                updateNeonOutline({ fontFamily: e.target.value as NeonOutlineFontFamily })
              }
              className="w-full rounded border border-[#E3EAF1] bg-[#F5F8FC] px-2 py-1 text-[11px] text-[#172033] focus:outline-none focus:border-[#1599D6]"
            >
              <option value="Liberation Sans">Geometric Sans (Helvetica/Arial)</option>
              <option value="Noto Sans">Noto Sans</option>
              <option value="DejaVu Sans">DejaVu Wide Sans</option>
              <option value="Liberation Serif">Editorial Serif</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#718096]">Font Weight</span>
            <select
              value={cfg.fontWeight}
              onChange={(e) =>
                updateNeonOutline({ fontWeight: e.target.value as NeonOutlineFontWeight })
              }
              className="w-full rounded border border-[#E3EAF1] bg-[#F5F8FC] px-2 py-1 text-[11px] text-[#172033] focus:outline-none focus:border-[#1599D6]"
            >
              <option value="medium">Medium (500)</option>
              <option value="bold">Bold (700)</option>
              <option value="extrabold">Extra Bold (800)</option>
            </select>
          </label>
        </div>

        {/* Caption Position & X/Y Sliders */}
        <CaptionPositionControls
          clip={activeClip}
          onUpdateClip={(patch: Partial<ClipCandidate>) => onUpdateClip(activeClip.id, patch)}
          compact
        />

        {/* Line 1 Color & Line 2 Color */}
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#718096]">
              {isCinematic ? 'Line 1 Color' : 'Text Color'}
            </span>
            <div className="flex items-center gap-1.5 rounded border border-[#E3EAF1] bg-[#F5F8FC] px-2 py-1">
              <input
                type="color"
                value={cfg.textColor}
                onChange={(e) => updateNeonOutline({ textColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
              />
              <span className="text-[11px] font-mono text-[#172033]">{cfg.textColor}</span>
            </div>
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#718096]">
              {isCinematic ? 'Line 2 Color' : 'Outline Color'}
            </span>
            <div className="flex items-center gap-1.5 rounded border border-[#E3EAF1] bg-[#F5F8FC] px-2 py-1">
              <input
                type="color"
                value={cfg.outlineColor}
                onChange={(e) => updateNeonOutline({ outlineColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
              />
              <span className="text-[11px] font-mono text-[#172033]">{cfg.outlineColor}</span>
            </div>
          </label>
        </div>

        {/* Typography & Timing Sliders */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[#334155]">
              <span>Font Size</span>
              <CompactNumberInput
                ariaLabel="Neon font size"
                value={cfg.fontSize}
                min={0.65}
                max={1.6}
                step={0.05}
                decimals={2}
                suffix="x"
                onChange={(v) => updateNeonOutline({ fontSize: v })}
              />
            </div>
            <input
              type="range"
              min={0.65}
              max={1.6}
              step={0.05}
              value={cfg.fontSize}
              onChange={(e) => updateNeonOutline({ fontSize: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[#334155]">
              <span>Letter Spacing</span>
              <CompactNumberInput
                ariaLabel="Neon letter spacing"
                value={cfg.letterSpacing}
                min={-0.02}
                max={0.25}
                step={0.01}
                decimals={2}
                suffix="em"
                onChange={(v) => updateNeonOutline({ letterSpacing: v })}
              />
            </div>
            <input
              type="range"
              min={-0.02}
              max={0.25}
              step={0.01}
              value={cfg.letterSpacing}
              onChange={(e) => updateNeonOutline({ letterSpacing: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[#334155]">
              <span>Outline Thickness</span>
              <CompactNumberInput
                ariaLabel="Neon outline thickness"
                value={cfg.outlineThickness}
                min={0.5}
                max={4.5}
                step={0.1}
                decimals={1}
                suffix="px"
                onChange={(v) => updateNeonOutline({ outlineThickness: v })}
              />
            </div>
            <input
              type="range"
              min={0.5}
              max={4.5}
              step={0.1}
              value={cfg.outlineThickness}
              onChange={(e) => updateNeonOutline({ outlineThickness: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[#334155]">
              <span>Line Spacing</span>
              <CompactNumberInput
                ariaLabel="Neon line spacing"
                value={cfg.lineSpacing}
                min={-4}
                max={36}
                step={1}
                decimals={0}
                suffix="px"
                onChange={(v) => updateNeonOutline({ lineSpacing: v })}
              />
            </div>
            <input
              type="range"
              min={-4}
              max={36}
              step={1}
              value={cfg.lineSpacing}
              onChange={(e) => updateNeonOutline({ lineSpacing: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[#334155]">
              <span>Glow Intensity</span>
              <CompactNumberInput
                ariaLabel="Neon glow intensity"
                value={cfg.glowIntensity}
                min={0}
                max={2.0}
                step={0.05}
                displayScale={100}
                decimals={0}
                suffix="%"
                onChange={(v) => updateNeonOutline({ glowIntensity: v })}
              />
            </div>
            <input
              type="range"
              min={0}
              max={2.0}
              step={0.05}
              value={cfg.glowIntensity}
              onChange={(e) => updateNeonOutline({ glowIntensity: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[#334155]">
              <span>Glow Radius</span>
              <CompactNumberInput
                ariaLabel="Neon glow radius"
                value={cfg.glowRadius}
                min={0}
                max={32}
                step={1}
                decimals={0}
                suffix="px"
                onChange={(v) => updateNeonOutline({ glowRadius: v })}
              />
            </div>
            <input
              type="range"
              min={0}
              max={32}
              step={1}
              value={cfg.glowRadius}
              onChange={(e) => updateNeonOutline({ glowRadius: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[#334155]">
              <span>{isCinematic ? 'Reveal Speed' : 'Anim Speed'}</span>
              <CompactNumberInput
                ariaLabel="Neon animation speed"
                value={cfg.animationSpeed}
                min={0.5}
                max={2.0}
                step={0.05}
                decimals={2}
                suffix="x"
                onChange={(v) => updateNeonOutline({ animationSpeed: v })}
              />
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={cfg.animationSpeed}
              onChange={(e) => updateNeonOutline({ animationSpeed: Number(e.target.value) })}
              className="w-full accent-[#1599D6] cursor-pointer"
            />
          </div>

          {isCinematic && cfg.cinematicBackdrop ? (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[#334155]">
                <span>Smoky Backdrop</span>
                <CompactNumberInput
                  ariaLabel="Smoky backdrop intensity"
                  value={cfg.backdropIntensity}
                  min={0.2}
                  max={1.0}
                  step={0.05}
                  displayScale={100}
                  decimals={0}
                  suffix="%"
                  onChange={(v) => updateNeonOutline({ backdropIntensity: v })}
                />
              </div>
              <input
                type="range"
                min={0.2}
                max={1.0}
                step={0.05}
                value={cfg.backdropIntensity}
                onChange={(e) => updateNeonOutline({ backdropIntensity: Number(e.target.value) })}
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[#334155]">
                <span>Anim Duration</span>
                <CompactNumberInput
                  ariaLabel="Neon animation duration"
                  value={cfg.animationDuration}
                  min={1.5}
                  max={6.0}
                  step={0.1}
                  decimals={1}
                  suffix="s"
                  onChange={(v) => updateNeonOutline({ animationDuration: v })}
                />
              </div>
              <input
                type="range"
                min={1.5}
                max={6.0}
                step={0.1}
                value={cfg.animationDuration}
                onChange={(e) => updateNeonOutline({ animationDuration: Number(e.target.value) })}
                className="w-full accent-[#1599D6] cursor-pointer"
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  const onScreenAnimationChoices: Array<{ id: OnScreenTextAnimation; label: string }> = [
    { id: 'none', label: 'Static (Off)' },
    { id: 'ae-ember-type', label: 'AE Crimson-White' },
    { id: 'ae-crimson-split', label: 'AE Split Crimson' },
    { id: 'ae-word-blur', label: 'AE Word Blur' },
    { id: 'ae-glow-drift', label: 'AE Soft Halo' },
    { id: 'fade-in', label: 'Fade In' },
    { id: 'slide-up', label: 'Slide Up' },
    { id: 'pop', label: 'Pop' },
    { id: 'zoom-slam', label: 'Zoom Slam' },
    { id: 'glow', label: 'Glow' },
    { id: 'typewriter', label: 'Typewriter' },
  ];

  const studioGridCols =
    layoutMode === 'cinema'
      ? 'lg:grid-cols-[1fr]'
      : layoutMode === 'wide-preview' || leftCollapsed
      ? 'lg:grid-cols-[56px_1fr_364px] xl:grid-cols-[60px_1fr_392px]'
      : 'lg:grid-cols-[308px_1fr_364px] xl:grid-cols-[324px_1fr_392px]';

  return (
    <>
      <ClipPlayer
        project={project}
        allProjects={allProjects}
        clip={activeClip}
        currentTime={currentTime}
        onTimeUpdate={onTimeUpdate}
        onUpdateClip={(patch) => handleUpdateClipSaved(activeClip.id, patch)}
        seekRequest={seekRequest}
        isRegeneratingAi={isRegeneratingAll || isRunningAutoEdit}
        playbackRate={playbackRate}
        onPlaybackRateChange={setPlaybackRate}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted((v) => !v)}
        selectedElement={selectedElement}
        onSelectElement={handleSelectElement}
        previewQuality={previewQuality}
        trackVisibility={{
          video: trackVisibility.V1,
          overlay: trackVisibility.T2,
          audio: trackVisibility.A1,
          captions: trackVisibility.T1,
        }}
        onToggleTrackVisibility={(tr) =>
          handleToggleTrackVisibility(
            tr === 'video' ? 'V1' : tr === 'overlay' ? 'T2' : tr === 'audio' ? 'A1' : 'T1'
          )
        }
        trackLocks={{
          video: trackLocks.V1,
          overlay: trackLocks.T2,
          audio: trackLocks.A1,
          captions: trackLocks.T1,
        }}
        onToggleTrackLock={(tr) =>
          handleToggleTrackLock(
            tr === 'video' ? 'V1' : tr === 'overlay' ? 'T2' : tr === 'audio' ? 'A1' : 'T1'
          )
        }
        customTimelineDock={(ctx) => (
          <UnifiedStudioTimeline
            project={project}
            clip={activeClip}
            currentTime={ctx.liveTime}
            clipDuration={ctx.clipDuration}
            isPlaying={ctx.isPlaying}
            onTogglePlay={ctx.togglePlay}
            onSeekTo={ctx.seekTo}
            onUpdateClip={(patch) => handleUpdateClipSaved(activeClip.id, patch)}
            onOpenExportModal={() => setExportModalOpen(true)}
            isExporting={isExporting}
            exportLabel={exportStage || 'Exporting...'}
            zoom={ctx.timelineZoom}
            onZoomChange={ctx.setTimelineZoom}
            snapEnabled={ctx.snapEnabled}
            onToggleSnap={() => ctx.setSnapEnabled(!ctx.snapEnabled)}
            audioWaveformBars={ctx.audioWaveformBars}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={() => onUndo?.()}
            onRedo={() => onRedo?.()}
            onDuplicate={() => onDuplicateClip(activeClip)}
            onSplitClipAtTime={
              onSplitClipAtTime
                ? (splitTime) => onSplitClipAtTime(activeClip, splitTime)
                : undefined
            }
            onDeleteClip={() => onDeleteClip(activeClip.id)}
            canDeleteClip={project.clips.length > 1}
            isMuted={isMuted}
            trackVisibility={trackVisibility}
            trackLocks={trackLocks}
            onToggleTrackVisibility={handleToggleTrackVisibility}
            onToggleTrackLock={handleToggleTrackLock}
            selectedElement={selectedElement}
            onSelectElement={handleSelectElement}
            selectedDecisionId={selectedDecisionId}
            onSelectDecision={setSelectedDecisionId}
            onPreviewSfx={previewSfx}
            onSyncCaptions={() => void handleSyncCaptions()}
            isSyncingCaptions={isSyncingCaptions}
            onTriggerSubtitleUpload={() => subtitleUploadInputRef.current?.click()}
          />
        )}
        renderFrame={({ previewStage, timelineDock }) => (
          <div className="min-h-screen lg:h-screen flex flex-col lg:overflow-hidden bg-[#F5F8FC] text-[#172033]">
            {/* TOP STUDIO TOOLBAR */}
            {layoutMode !== 'cinema' && (
              <StudioTopToolbar
                project={project}
                clip={activeClip}
                contentType={contentType}
                onContentTypeChange={setContentType}
                previewQuality={previewQuality}
                onPreviewQualityChange={setPreviewQuality}
                saveStatus={saveStatus}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={onUndo}
                onRedo={onRedo}
                onUpdateClipTitle={(title) =>
                  handleUpdateClipSaved(activeClip.id, { title })
                }
                layoutMode={layoutMode}
                onLayoutModeChange={handleLayoutModeChange}
                activeToolTabId={rightTab}
                onSelectCatalogTool={handleSelectCatalogTool}
                onNavigateTab={onNavigateTab}
                onBack={onBack}
                backLabel={backLabel}
                onOpenSettings={() => setSettingsOpen(true)}
                isExporting={isExporting}
                isStoppingExport={isStoppingExport}
                exportStage={exportStage}
                onOpenExportModal={() => setExportModalOpen(true)}
                onCancelExport={onCancelExport ? () => void handleCancelExportClick() : undefined}
              />
            )}

            {/* 3-PANEL MIDDLE EDITOR WORKSPACE */}
            <div className={`flex-1 min-h-0 flex flex-col lg:grid ${studioGridCols} lg:overflow-hidden`}>
              {layoutMode !== 'cinema' && (
                <StudioLeftSidebar
                  activeCategory={leftCategory}
                  onSelectCategory={handleSelectLeftCategory}
                  collapsed={leftCollapsed || layoutMode === 'wide-preview'}
                  onToggleCollapsed={() => setLeftCollapsed((v) => !v)}
                  project={project}
                  allProjects={allProjects}
                  onSwitchProject={onSwitchProject}
                  activeClip={activeClip}
                  sortedClips={sortedClips}
                  exportsForProject={exportsForProject}
                  videoMode={videoMode}
                  contentType={contentType}
                  showAllSpecialtyTools={showAllSpecialtyTools}
                  currentTime={currentTime}
                  onSelectClip={onSelectClip}
                  onSeekTo={onSeekTo}
                  onUpdateClip={handleUpdateClipSaved}
                  onCreateCustomClip={onCreateCustomClip}
                  onReanalyzeProject={onReanalyzeProject}
                  reanalyzing={reanalyzing}
                  sortBy={sortBy}
                  onSortByChange={setSortBy}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                  onDetectProjectHooks={onDetectProjectHooks}
                  isDetectingProjectHooks={isDetectingProjectHooks}
                  onNavigateTab={onNavigateTab}
                  onOpenRightTab={handleOpenRightTab}
                  previewSfx={previewSfx}
                  addSfxAtPlayhead={addSfxAtPlayhead}
                  sfxSearch={sfxSearch}
                  onSfxSearchChange={setSfxSearch}
                  captionStyleChoices={captionStyleChoices}
                  isNewColorCombosActive={isNewColorCombosActive}
                  isCinematicGlowMixActive={isCinematicGlowMixActive}
                  selectNewColorCombosMix={selectNewColorCombosMix}
                  selectCinematicGlowMixAll={selectCinematicGlowMixAll}
                  shuffleCinematicGlowColors={shuffleCinematicGlowColors}
                  resolveVisibleCaptionStyle={resolveVisibleCaptionStyle}
                  renderSkullPackControls={renderSkullPackControls}
                  buildDisableSplitDecisions={buildDisableSplitDecisions}
                  topCrop={topCrop}
                  bottomCrop={bottomCrop}
                  activeSubtitleLang={activeSubtitleLang}
                  onSyncCaptions={handleSyncCaptionsForClip}
                  selectedAutoEditStyle={selectedAutoEditStyle}
                  onSelectAutoEditStyle={setSelectedAutoEditStyle}
                  isRunningAutoEdit={isRunningAutoEdit}
                  onRunAutoEdit={handleRunAutoEdit}
                  authUser={authUser}
                  onOpenAuth={onOpenAuth}
                  onApplyWatermarkToAll={onApplyWatermarkToAll}
                  onApplySignatureToAll={onApplySignatureToAll}
                  savedSignatures={savedSignatures}
                  onSaveSignature={onSaveSignature}
                  onDeleteSavedSignature={onDeleteSavedSignature}
                  onOpenBatchExport={(ids) => {
                    setBatchExportClipIds(ids);
                    setBatchExportOpen(true);
                  }}
                  resizeWatermarkImageToPng={resizeWatermarkImageToPng}
                  savedPresets={savedPresets}
                  onSavePreset={onSavePreset}
                  onImportPresets={onImportPresets}
                  onApplyPresetToClip={onApplyPresetToClip}
                  onApplyPresetToAllClips={onApplyPresetToAllClips}
                  onDeletePreset={onDeletePreset}
                  highlightedToolAnchor={highlightedToolAnchor}
                />
              )}

              {/* CENTER VIDEO PREVIEW STAGE */}
              <main
                aria-label="Video preview canvas"
                className="studio-canvas-dark relative flex-1 min-h-[340px] lg:min-h-0 flex flex-col bg-[#111827] p-2 sm:p-3 overflow-hidden"
              >
                {layoutMode === 'cinema' && (
                  <button
                    type="button"
                    onClick={() => handleLayoutModeChange('default')}
                    className="absolute top-3 left-3 z-40 h-8 px-2.5 rounded-lg border border-slate-700 bg-[#1A2332]/90 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer hover:border-[#1599D6]"
                  >
                    <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Exit Cinema</span>
                  </button>
                )}
                {previewStage}
              </main>

              {/* RIGHT INSPECTOR (5 TABS: VIDEO, AUDIO, CAPTIONS, EFFECTS, AI) */}
              {layoutMode !== 'cinema' && (
                <StudioRightInspector
                  activeTab={rightTab}
                  onTabChange={setRightTab}
                  effectsSubFocus={effectsSubFocus}
                  contentType={contentType}
                  showAllSpecialtyTools={showAllSpecialtyTools}
                  selectedElement={selectedElement}
                  onClearSelectedElement={() => setSelectedElement('none')}
                  project={project}
                  allProjects={allProjects}
                  activeClip={activeClip}
                  videoMode={videoMode}
                  onSwitchVideoMode={onSwitchVideoMode}
                  onUpdateClip={handleUpdateClipSaved}
                  currentTime={currentTime}
                  onSeekTo={onSeekTo}
                  playbackRate={playbackRate}
                  onPlaybackRateChange={setPlaybackRate}
                  isMuted={isMuted}
                  onToggleMute={() => setIsMuted((v) => !v)}
                  setCropModalTarget={setCropModalTarget}
                  topCrop={topCrop}
                  bottomCrop={bottomCrop}
                  splitRatio={splitRatio}
                  handleTurnOffSplitScreen={handleTurnOffSplitScreen}
                  buildDisableSplitDecisions={buildDisableSplitDecisions}
                  previewSfx={previewSfx}
                  addSfxAtPlayhead={addSfxAtPlayhead}
                  updateSfxCue={updateSfxCue}
                  removeSfxCue={removeSfxCue}
                  sfxIntensity={sfxIntensity}
                  onSfxIntensityChange={setSfxIntensity}
                  sfxSearch={sfxSearch}
                  onSfxSearchChange={setSfxSearch}
                  isGeneratingSfx={isGeneratingSfx}
                  onAutoSfxWithFeedback={handleAutoSfxWithFeedback}
                  activeSubtitleLang={activeSubtitleLang}
                  onSubtitleLangChange={setSubtitleLang}
                  isSyncingCaptions={isSyncingCaptions}
                  captionSyncError={captionSyncError}
                  captionSyncNotice={captionSyncNotice}
                  onSyncCaptions={handleSyncCaptionsForClip}
                  isAutoSubtitlingAll={isAutoSubtitlingAll}
                  onAutoSubtitleAll={onAutoSubtitleAll}
                  onAutoSubtitleAllClips={handleAutoSubtitleAllClips}
                  toggleCaptionsEnabled={toggleCaptionsEnabled}
                  resolveVisibleCaptionStyle={resolveVisibleCaptionStyle}
                  captionStyleChoices={captionStyleChoices}
                  captionAnimationChoices={captionAnimationChoices}
                  selectCaptionAnimation={selectCaptionAnimation}
                  isCinematicGlowMixActive={isCinematicGlowMixActive}
                  isNewColorCombosActive={isNewColorCombosActive}
                  selectCinematicGlowMixAll={selectCinematicGlowMixAll}
                  selectNewColorCombosMix={selectNewColorCombosMix}
                  shuffleCinematicGlowColors={shuffleCinematicGlowColors}
                  renderNeonOutlineControls={renderNeonOutlineControls}
                  renderSkullPackControls={renderSkullPackControls}
                  subtitleUploadTiming={subtitleUploadTiming}
                  onSubtitleUploadTimingChange={setSubtitleUploadTiming}
                  subtitleUploadStatus={subtitleUploadStatus}
                  subtitleUploadError={subtitleUploadError}
                  uploadedSrtCache={uploadedSrtCache}
                  onReapplyUploadedSubtitles={reapplyUploadedSubtitles}
                  onTriggerSubtitleUpload={() => subtitleUploadInputRef.current?.click()}
                  onScreenAiMode={onScreenAiMode}
                  onOnScreenAiModeChange={setOnScreenAiMode}
                  onScreenPrompt={onScreenPrompt}
                  onOnScreenPromptChange={setOnScreenPrompt}
                  isGeneratingOnScreen={isGeneratingOnScreen}
                  onGenerateOnScreen={handleGenerateOnScreen}
                  onScreenAnimationChoices={onScreenAnimationChoices}
                  aiMode={aiMode}
                  onAiModeChange={onAiModeChange}
                  isRegeneratingAll={isRegeneratingAll}
                  onRegenerateAllAiWithFeedback={handleRegenerateAllAiWithFeedback}
                  toggleAllAiLayers={toggleAllAiLayers}
                  selectedAutoEditStyle={selectedAutoEditStyle}
                  onSelectAutoEditStyle={setSelectedAutoEditStyle}
                  isRunningAutoEdit={isRunningAutoEdit}
                  onAutoEditClip={onAutoEditClip}
                  onRunAutoEdit={handleRunAutoEdit}
                  autoEditStatusNote={autoEditStatusNote}
                  isAiTrimming={isAiTrimming}
                  onAiSmartTrim={handleAiSmartTrim}
                  aiTrimNote={aiTrimNote}
                  isAiEditing={isAiEditing}
                  onAiEditAction={handleAiEditAction}
                  aiEditPrompt={aiEditPrompt}
                  onAiEditPromptChange={setAiEditPrompt}
                  aiEditNote={aiEditNote}
                  applyViralReactionPreset={applyViralReactionPreset}
                  aiRewriteTone={aiRewriteTone}
                  onAiRewriteToneChange={setAiRewriteTone}
                  isAiRewriting={isAiRewriting}
                  onAiRewrite={handleAiRewrite}
                  aiRewriteOptions={aiRewriteOptions}
                  onAiRewriteClip={onAiRewriteClip}
                  onDetectClipHook={onDetectClipHook}
                  onDetectProjectHooks={onDetectProjectHooks}
                  isDetectingClipHook={isDetectingClipHook}
                  isDetectingProjectHooks={isDetectingProjectHooks}
                  onRunSingleClipHookScan={handleRunSingleClipHookScan}
                  onRunProjectHookScan={handleRunProjectHookScan}
                  hookDetectorError={hookDetectorError}
                  hookDetectorNote={hookDetectorNote}
                  onOpenSettings={() => setSettingsOpen(true)}
                  highlightedToolAnchor={highlightedToolAnchor}
                  canUndo={canUndo}
                  canRedo={canRedo}
                  onUndo={onUndo}
                  onRedo={onRedo}
                />
              )}
            </div>

            {/* FULL-WIDTH BOTTOM 7-TRACK TIMELINE DOCK */}
            <section
              aria-label="Multi-track timeline dock"
              className="shrink-0 border-t border-[#E3EAF1] bg-[#F5F8FC] px-2 sm:px-3 py-1.5 max-h-[310px] overflow-y-auto no-scrollbar"
            >
              {timelineDock}
            </section>
          </div>
        )}
      />

      <input
        ref={subtitleUploadInputRef}
        type="file"
        accept=".srt,.vtt,.txt"
        onChange={handleSubtitleFileUpload}
        className="hidden"
      />

      <StudioSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        aiMode={aiMode}
        onAiModeChange={onAiModeChange}
        aiModels={aiModels}
        aiModel={aiModel}
        onAiModelChange={onAiModelChange}
        aiProviderStatus={aiProviderStatus}
        onProbeModels={onProbeModels}
        probingModels={probingModels}
        onOpenAiUsage={onOpenAiUsage}
        videoMode={videoMode}
        onSwitchVideoMode={onSwitchVideoMode}
        contentType={contentType}
        onContentTypeChange={setContentType}
        showAllSpecialtyTools={showAllSpecialtyTools}
        onToggleShowAllSpecialtyTools={setShowAllSpecialtyTools}
        onReanalyzeProject={onReanalyzeProject}
        reanalyzing={reanalyzing}
      />

      <StudioExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        clip={activeClip}
        exportQuality={exportQuality}
        onExportQualityChange={setExportQuality}
        onUpdateClip={handleUpdateClipSaved}
        isExporting={isExporting}
        isStoppingExport={isStoppingExport}
        exportStage={exportStage}
        exportError={exportError}
        onStartExport={handleExport}
        onCancelExport={onCancelExport ? () => void handleCancelExportClick() : undefined}
        onDownloadSrt={() => downloadSrtFile(activeClip)}
        latestExportForActive={
          latestExportForActive
            ? {
                record: latestExportForActive.record,
                isUpToDate: !latestExportForActive.isOutdated,
              }
            : null
        }
        isDownloadingExport={isDownloadingExport}
        downloadProgressPct={downloadProgressPct}
        onDownloadExport={handleDownloadRecord}
        exportsForProject={exportsForProject}
        campaignReport={studioCampaignCompliance}
        onJumpToCampaignRules={() => onNavigateTab?.('quick-edit')}
        selectedPlatform={activeClip.targetPlatform}
        onSelectPlatform={(platform) => handleUpdateClipSaved(activeClip.id, { targetPlatform: platform })}
      />

      {cropModalTarget && (
        <AreaCropModal
          project={project}
          secondaryProject={
            activeClip.splitSource === 'project' && activeClip.splitSecondaryProjectId
              ? allProjects.find((p) => p.id === activeClip.splitSecondaryProjectId) || null
              : null
          }
          clip={activeClip}
          initialTarget={cropModalTarget}
          currentTime={currentTime}
          onApply={(patch) => handleUpdateClipSaved(activeClip.id, patch)}
          onClose={() => setCropModalTarget(null)}
        />
      )}

      <BatchExportModal
        isOpen={batchExportOpen}
        clips={project.clips.filter((c) => batchExportClipIds.includes(c.id))}
        projectName={project.originalName}
        onClose={() => setBatchExportOpen(false)}
        onExportSingleClip={(clip) => onExportClip(clip, exportQuality)}
      />
    </>
  );
}
