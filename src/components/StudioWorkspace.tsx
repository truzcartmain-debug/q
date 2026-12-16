import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  SavedClipPreset,
  SfxCue,
  SfxId,
  SfxIntensity,
  SkullConfig,
  SkullPosition,
  SkullVariant,
  SplitRegionConfig,
  StudioLeftCategory,
  StudioRightTab,
  StudioSelectedElement,
  SubtitleLanguage,
  VideoMode,
  VideoProject,
  WatermarkConfig,
} from '../types';
import {
  DEFAULT_CINEMATIC_NEON_CONFIG,
  DEFAULT_NEON_OUTLINE_CONFIG,
  resolveNeonOutlineConfig,
} from '../lib/neonOutline';
import {
  mapRawCuesToClipTimeline,
  parseUploadedSubtitleFile,
  RawSubtitleCue,
  SubtitleUploadTimingMode,
} from '../utils/format';
import {
  rankClipsByHookPriority,
} from '../lib/hookRanking';
import { ClipPlayer } from './ClipPlayer';
import { CaptionPositionControls } from './CaptionPositionControls';
import { CompactNumberInput } from './CompactNumberInput';
import { SubtitleTimeline } from './SubtitleTimeline';
import { AutoEditTimeline } from './AutoEditTimeline';
import { AreaCropModal } from './AreaCropModal';
import {
  createFreshCinematicGlowMixConfig,
  createFreshNewColorCombosConfig,
  getDefaultCinematicGlowConfig,
  nextCinematicGlowColorSeed,
} from '../lib/cinematicGlow';
import {
  downloadExportFile,
  triggerAnchorDownload,
} from '../lib/download';
import { AI_EDIT_STYLES } from '../lib/autoEditTimeline';
import { SFX_BY_ID } from '../data/sfxLibrary';
import {
  getPresetDefaultYPct,
  getSkullEndingTiming,
  normalizeCustomSkullFile,
  resolveSkullConfig,
} from '../lib/skullEnding';
import type { StudioToolItem } from '../lib/toolCatalog';
import { StudioTopToolbar, type StudioLayoutMode } from './studio/StudioTopToolbar';
import { StudioLeftSidebar } from './studio/StudioLeftSidebar';
import {
  StudioRightInspector,
  type StudioTextSubTab,
} from './studio/StudioRightInspector';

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
    customPrompt: string
  ) => Promise<void>;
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
      includeHashtags?: boolean;
      customFocus?: string;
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
  onOpenAiUsage?: () => void;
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
  onOpenAiUsage,
}: StudioWorkspaceProps) {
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
    videoMode === 'gaming-hook' ? 'text' : 'video'
  );
  const [textSubTab, setTextSubTab] = useState<StudioTextSubTab>(
    videoMode === 'gaming-hook' ? 'hook' : 'captions'
  );
  const [selectedElement, setSelectedElement] = useState<StudioSelectedElement>('none');
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [trackVisibility, setTrackVisibility] = useState<{
    video: boolean;
    overlay: boolean;
    audio: boolean;
    captions: boolean;
  }>({
    video: true,
    overlay: true,
    audio: true,
    captions: true,
  });
  const [trackLocks, setTrackLocks] = useState<{
    video: boolean;
    overlay: boolean;
    audio: boolean;
    captions: boolean;
  }>({
    video: false,
    overlay: false,
    audio: false,
    captions: false,
  });

  useEffect(() => {
    setRightTab(videoMode === 'gaming-hook' ? 'text' : 'video');
    setTextSubTab(videoMode === 'gaming-hook' ? 'hook' : 'captions');
    setSelectedElement('none');
  }, [project.id, videoMode]);

  const [cropModalTarget, setCropModalTarget] = useState<'top' | 'bottom' | null>(null);
  const [exportQuality, setExportQuality] = useState<ExportQuality>('720p');
  const [isExporting, setIsExporting] = useState(false);
  const [isDownloadingExport, setIsDownloadingExport] = useState(false);
  const [exportStage, setExportStage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isSyncingCaptions, setIsSyncingCaptions] = useState(false);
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
    subTab?: StudioTextSubTab
  ) => {
    setRightTab(tab);
    if (tab === 'text' && subTab) {
      setTextSubTab(subTab);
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
      setRightTab('text');
      setTextSubTab(activeClip?.gamingHookBanner?.enabled ? 'hook' : 'onscreen');
    } else if (el === 'audio') {
      setRightTab('audio');
    } else if (el === 'caption') {
      setRightTab('text');
      setTextSubTab('captions');
    }
  };

  const handleToggleTrackVisibility = (
    track: 'video' | 'overlay' | 'audio' | 'captions'
  ) => {
    if (track === 'audio') {
      setIsMuted((prev) => !prev);
      return;
    }
    setTrackVisibility((prev) => ({
      ...prev,
      [track]: !prev[track],
    }));
  };

  const handleToggleTrackLock = (
    track: 'video' | 'overlay' | 'audio' | 'captions'
  ) => {
    setTrackLocks((prev) => ({
      ...prev,
      [track]: !prev[track],
    }));
  };

  const handleSelectCatalogTool = (tool: StudioToolItem) => {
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
      if (tool.rightTab === 'text') {
        if (tool.id === 'tool-normal-hook' || tool.normalTab === 'hook') {
          setTextSubTab('hook');
        } else if (tool.id === 'tool-normal-onscreen' || tool.normalTab === 'onscreen') {
          setTextSubTab('onscreen');
        } else {
          setTextSubTab('captions');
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
      sd: activeClip.splitDivider,
      st: activeClip.splitTopCrop,
      sb: activeClip.splitBottomCrop,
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
    setIsDownloadingExport(true);
    setDownloadProgressPct(0);
    setExportError(null);
    try {
      const blobUrl = await downloadExportFile(
        record.previewUrl || record.downloadUrl,
        record.filename,
        (pct) => setDownloadProgressPct(pct)
      );
      setExportDownloadBlobUrl({ exportId: record.id, url: blobUrl });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to download MP4 file.');
    } finally {
      setIsDownloadingExport(false);
      setDownloadProgressPct(null);
    }
  };

  const handleExport = async () => {
    if (!activeClip || isExporting) return;
    const exportedClipSnapshot = activeClip;
    const exportedSig = activeClipExportSignature;
    setIsExporting(true);
    setExportError(null);
    setExportStage('Preparing MP4 render...');
    try {
      const rec = await onExportClip(exportedClipSnapshot, exportQuality, (st) => setExportStage(st));
      if (rec) {
        setLastExported({ record: rec, signature: exportedSig });
        setExportStage('Preparing MP4 download...');
        const blobUrl = await downloadExportFile(
          rec.previewUrl || rec.downloadUrl,
          rec.filename,
          (pct) => setExportStage(`Downloading MP4 (${pct}%)...`)
        );
        setExportDownloadBlobUrl({ exportId: rec.id, url: blobUrl });
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export edited clip.');
    } finally {
      setIsExporting(false);
      setExportStage(null);
    }
  };

  const activeSubtitleLang: SubtitleLanguage = activeClip?.subtitleLanguage || subtitleLang;

  const handleSyncCaptions = async (langOverride?: SubtitleLanguage) => {
    if (!activeClip || isSyncingCaptions) return;
    const chosenLang = langOverride || activeSubtitleLang;
    setIsSyncingCaptions(true);
    setSubtitleUploadError(null);
    setSubtitleUploadStatus(null);
    try {
      await onSyncCaptions(activeClip, chosenLang);
    } finally {
      setIsSyncingCaptions(false);
    }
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

  const handleGenerateOnScreen = async () => {
    if (!activeClip || isGeneratingOnScreen) return;
    setIsGeneratingOnScreen(true);
    try {
      await onGenerateOnScreenText(activeClip, onScreenAiMode, onScreenPrompt.trim());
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
      const opts = await onAiRewriteClip(activeClip, aiRewriteTone);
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
      <div className="max-w-[960px] mx-auto px-6 py-16 text-center space-y-5 animate-ui-enter">
        <Film className="w-10 h-10 text-violet-400 mx-auto" aria-hidden="true" />
        <div className="space-y-1.5">
          <h2 className="text-xl font-semibold text-slate-50">No clips generated for this video yet</h2>
          <p className="text-sm text-slate-400">
            Run AI viral detection on {project.originalName} or create a custom clip from the timeline.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={reanalyzing}
            onClick={onReanalyzeProject}
            className="ui-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50"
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
      onSyncCaptions({ ...activeClip, ...patch }, activeSubtitleLang);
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
    const previewImgSrc = resolvedSkullCfg.customImageDataUrl || '/assets/ending-skull.png';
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
      <div className="rounded-lg border border-[#262344] bg-[#1B1833]/75 p-2.5 space-y-3 animate-ui-list">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold text-slate-100">Skull Ending Animation</span>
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
                  ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                  : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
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
                  ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                  : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
              }`}
            >
              {activeClip.censorProfanity ? 'Bleep Censor ON' : 'Bleep Censor OFF'}
            </button>
          </div>
        </div>

        {/* Dedicated Custom Skull Upload Section */}
        <div className="rounded-lg border border-[#262344] bg-[#141226] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-100">Custom Skull Upload</span>
            <span className="text-[10px] text-slate-400">Transparent PNG / WebP</span>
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
              className="w-14 h-14 shrink-0 rounded-lg border border-[#312C56] flex items-center justify-center p-1 overflow-hidden"
              style={{
                backgroundColor: '#1B1833',
                backgroundImage:
                  'linear-gradient(45deg, #262344 25%, transparent 25%), linear-gradient(-45deg, #262344 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #262344 75%), linear-gradient(-45deg, transparent 75%, #262344 75%)',
                backgroundSize: '12px 12px',
                backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
              }}
            >
              <img
                src={previewImgSrc}
                alt={resolvedSkullCfg.customImageName || 'Ending skull preview'}
                className="w-full h-full object-contain"
              />
            </div>

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-200 truncate">
                  {hasCustomImg
                    ? resolvedSkullCfg.customImageName || 'Custom Skull Image'
                    : 'Default Skull Asset'}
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
            <p className="text-[10px] text-red-400 font-medium">{skullUploadError}</p>
          )}

          {customSkulls.length > 0 && (
            <div className="pt-1.5 border-t border-[#262344] space-y-1">
              <span className="block text-[10px] font-medium text-slate-400">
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
                        className={`w-10 h-10 rounded-md border p-1 flex items-center justify-center cursor-pointer transition-all bg-[#1B1833] ${
                          isActive
                            ? 'border-violet-500 ring-1 ring-violet-500'
                            : 'border-[#312C56] hover:border-violet-400/60'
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
          <span className="block text-[10px] font-medium text-slate-400">Skull Look</span>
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
                    ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                    : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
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
            <span className="block text-[10px] font-medium text-slate-400">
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
                      ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                      : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[10px] font-medium text-slate-400">Ending Length</span>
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
                      ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                      : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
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
            <span className="text-[10px] font-medium text-slate-400 w-12 shrink-0">Size</span>
            <input
              type="range"
              aria-label="Skull overlay size"
              min={0.3}
              max={2.2}
              step={0.05}
              value={resolvedSkullCfg.scale}
              onChange={(e) => updateSkullConfig({ scale: Number(e.target.value) })}
              className="w-full accent-violet-500 cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-200 tabular-nums w-9 text-right shrink-0">
              {resolvedSkullCfg.scale.toFixed(2)}x
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-400 w-12 shrink-0">Opacity</span>
            <input
              type="range"
              aria-label="Skull overlay opacity"
              min={0.1}
              max={1.0}
              step={0.05}
              value={resolvedSkullCfg.opacity}
              onChange={(e) => updateSkullConfig({ opacity: Number(e.target.value) })}
              className="w-full accent-violet-500 cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-200 tabular-nums w-9 text-right shrink-0">
              {Math.round(resolvedSkullCfg.opacity * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-400 w-12 shrink-0">X Pos</span>
            <input
              type="range"
              aria-label="Skull X position"
              min={10}
              max={90}
              step={1}
              value={Math.round(resolvedSkullCfg.xPct)}
              onChange={(e) => updateSkullConfig({ xPct: Number(e.target.value) })}
              className="w-full accent-violet-500 cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-200 tabular-nums w-9 text-right shrink-0">
              {Math.round(resolvedSkullCfg.xPct)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium text-slate-400 w-12 shrink-0">Y Pos</span>
            <input
              type="range"
              aria-label="Skull Y position"
              min={10}
              max={90}
              step={1}
              value={Math.round(resolvedSkullCfg.yPct)}
              onChange={(e) => updateSkullConfig({ yPct: Number(e.target.value) })}
              className="w-full accent-violet-500 cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-200 tabular-nums w-9 text-right shrink-0">
              {Math.round(resolvedSkullCfg.yPct)}%
            </span>
          </div>
        </div>

        {/* Glow & Shadow Controls */}
        <div className="space-y-2 pt-1 border-t border-[#262344]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-slate-400 w-12 shrink-0">Glow</span>
              <input
                type="range"
                aria-label="Skull glow intensity"
                min={0}
                max={100}
                step={5}
                value={Math.round(resolvedSkullCfg.glow)}
                onChange={(e) => updateSkullConfig({ glow: Number(e.target.value) })}
                className="w-full accent-violet-500 cursor-pointer"
              />
              <span className="text-[10px] font-mono text-slate-200 tabular-nums w-9 text-right shrink-0">
                {Math.round(resolvedSkullCfg.glow)}%
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-medium text-slate-400 w-12 shrink-0">Shadow</span>
              <input
                type="range"
                aria-label="Skull shadow intensity"
                min={0}
                max={100}
                step={5}
                value={Math.round(resolvedSkullCfg.shadow)}
                onChange={(e) => updateSkullConfig({ shadow: Number(e.target.value) })}
                className="w-full accent-violet-500 cursor-pointer"
              />
              <span className="text-[10px] font-mono text-slate-200 tabular-nums w-9 text-right shrink-0">
                {Math.round(resolvedSkullCfg.shadow)}%
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-medium text-slate-400 shrink-0">Glow Color</span>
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
                        ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                        : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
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
                className="w-6 h-5 p-0 border border-[#312C56] rounded cursor-pointer bg-[#0F0E1E]"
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
      <div className="rounded-lg border border-[#262344] bg-[#1B1833]/75 p-3 space-y-3 animate-ui-list">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-100">
            {isCinematic ? 'Cinematic Neon Dual-Line Settings' : 'Neon Outline Kinetic Settings'}
          </span>
          <button
            type="button"
            onClick={() => updateNeonOutline(presetDefaults)}
            className="text-[11px] font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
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
                    ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                    : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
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
                  ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                  : 'bg-[#141226] text-slate-300 border-[#312C56] hover:border-violet-400/50'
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
            <span className="block text-[11px] font-medium text-slate-400">Font Family</span>
            <select
              value={cfg.fontFamily}
              onChange={(e) =>
                updateNeonOutline({ fontFamily: e.target.value as NeonOutlineFontFamily })
              }
              className="w-full rounded border border-[#312C56] bg-[#0F0E1E] px-2 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-violet-500"
            >
              <option value="Liberation Sans">Geometric Sans (Helvetica/Arial)</option>
              <option value="Noto Sans">Noto Sans</option>
              <option value="DejaVu Sans">DejaVu Wide Sans</option>
              <option value="Liberation Serif">Editorial Serif</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-slate-400">Font Weight</span>
            <select
              value={cfg.fontWeight}
              onChange={(e) =>
                updateNeonOutline({ fontWeight: e.target.value as NeonOutlineFontWeight })
              }
              className="w-full rounded border border-[#312C56] bg-[#0F0E1E] px-2 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-violet-500"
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
            <span className="block text-[11px] font-medium text-slate-400">
              {isCinematic ? 'Line 1 Color' : 'Text Color'}
            </span>
            <div className="flex items-center gap-1.5 rounded border border-[#312C56] bg-[#0F0E1E] px-2 py-1">
              <input
                type="color"
                value={cfg.textColor}
                onChange={(e) => updateNeonOutline({ textColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
              />
              <span className="text-[11px] font-mono text-slate-200">{cfg.textColor}</span>
            </div>
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-slate-400">
              {isCinematic ? 'Line 2 Color' : 'Outline Color'}
            </span>
            <div className="flex items-center gap-1.5 rounded border border-[#312C56] bg-[#0F0E1E] px-2 py-1">
              <input
                type="color"
                value={cfg.outlineColor}
                onChange={(e) => updateNeonOutline({ outlineColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
              />
              <span className="text-[11px] font-mono text-slate-200">{cfg.outlineColor}</span>
            </div>
          </label>
        </div>

        {/* Typography & Timing Sliders */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-slate-300">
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
              className="w-full accent-violet-500 cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-slate-300">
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
              className="w-full accent-violet-500 cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-slate-300">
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
              className="w-full accent-violet-500 cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-slate-300">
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
              className="w-full accent-violet-500 cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-slate-300">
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
              className="w-full accent-violet-500 cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-slate-300">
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
              className="w-full accent-violet-500 cursor-pointer"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-slate-300">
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
              className="w-full accent-violet-500 cursor-pointer"
            />
          </div>

          {isCinematic && cfg.cinematicBackdrop ? (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-slate-300">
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
                className="w-full accent-violet-500 cursor-pointer"
              />
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-slate-300">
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
                className="w-full accent-violet-500 cursor-pointer"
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

  return (
    <>
      <ClipPlayer
        project={project}
        allProjects={allProjects}
        clip={activeClip}
        currentTime={currentTime}
        onTimeUpdate={onTimeUpdate}
        onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
        seekRequest={seekRequest}
        isRegeneratingAi={isRegeneratingAll || isRunningAutoEdit}
        timelineActions={{
          canUndo,
          canRedo,
          onUndo,
          onRedo,
          onDuplicate: () => onDuplicateClip(activeClip),
          onSplitAtPlayhead: onSplitClipAtTime
            ? (splitTime) => onSplitClipAtTime(activeClip, splitTime)
            : undefined,
          onDelete: () => onDeleteClip(activeClip.id),
          canDelete: project.clips.length > 1,
          onExport: handleExport,
          isExporting,
          exportLabel: exportStage || 'Exporting...',
        }}
        timelineCaptionSlot={
          <SubtitleTimeline
            embedded
            clip={activeClip}
            currentTime={currentTime}
            onSeekTo={(time) => onSeekTo(time)}
            onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
            onAutoSync={() => handleSyncCaptions()}
            isSyncing={isSyncingCaptions}
            uploadedRawCues={uploadedSrtCache[activeClip.id]?.rawCues}
            uploadTimingMode={
              uploadedSrtCache[activeClip.id]?.mode ?? subtitleUploadTiming
            }
            uploadedFileName={uploadedSrtCache[activeClip.id]?.fileName}
            onReapplyUploadedMode={(mode) => {
              setSubtitleUploadTiming(mode);
              const cached = uploadedSrtCache[activeClip.id];
              if (cached) {
                reapplyUploadedSubtitles(activeClip, cached.rawCues, cached.fileName, mode);
              }
            }}
          />
        }
        timelineFooterSlot={
          (activeClip.aiEditDecisions && activeClip.aiEditDecisions.length > 0) ||
          activeClip.aiVideoUnderstanding ? (
            <div className="p-2 bg-[#0B0A17] border-t border-[#201C3B]">
              <AutoEditTimeline
                clip={activeClip}
                currentTime={currentTime}
                onSeekTo={(time) => onSeekTo(time)}
                onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
                selectedDecisionId={selectedDecisionId}
                onSelectDecision={setSelectedDecisionId}
              />
            </div>
          ) : onAutoEditClip ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0E0C1D] border-t border-[#201C3B] px-3 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-100 truncate">
                  AI Auto Edit Studio
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {AI_EDIT_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    disabled={isRunningAutoEdit}
                    onClick={() => handleRunAutoEdit(st.id)}
                    className="px-2.5 py-1 rounded-lg border border-[#2B274B] bg-[#16132B] hover:bg-violet-600 hover:text-white hover:border-violet-500 text-[11px] font-medium text-slate-200 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isRunningAutoEdit && selectedAutoEditStyle === st.id
                      ? `Editing ${st.shortLabel}...`
                      : st.label}
                  </button>
                ))}
              </div>
            </div>
          ) : undefined
        }
        renderFrame={({ previewStage, timelineDock }) => (
          <div className="min-h-[calc(100dvh-7rem)] lg:h-[calc(100vh-3.5rem)] flex flex-col lg:overflow-hidden bg-[#080712] text-slate-100">
            {/* UPPER THREE-PANEL WORKSPACE + FAR-LEFT RAIL */}
            <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[268px_1fr_364px] xl:grid-cols-[68px_288px_1fr_392px] lg:overflow-hidden">
              {/* FAR-LEFT SLIM WORKSPACE RAIL (Desktop XL) */}
              <nav
                aria-label="Studio workspace rail"
                className="hidden xl:flex flex-col items-center justify-between py-3 px-2 border-r border-[#1E1A36] bg-[#0B0A16] shrink-0"
              >
                <div className="flex flex-col items-center gap-1.5 w-full">
                  <button
                    type="button"
                    aria-current="page"
                    title="Video Studio"
                    className="w-full py-2 px-1 rounded-xl bg-gradient-to-br from-violet-600 to-purple-600 text-white shadow-md shadow-violet-950/70 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <Film className="w-4 h-4" aria-hidden="true" />
                    <span className="text-[10px] font-semibold leading-none">Studio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('library')}
                    title="Projects & Library"
                    className="w-full py-2 px-1 rounded-xl text-slate-400 hover:text-white hover:bg-[#17142D] flex flex-col items-center gap-1 transition-colors cursor-pointer"
                  >
                    <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                    <span className="text-[10px] font-medium leading-none">Library</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenAiUsage?.()}
                    title="Analytics & AI Usage"
                    className="w-full py-2 px-1 rounded-xl text-slate-400 hover:text-white hover:bg-[#17142D] flex flex-col items-center gap-1 transition-colors cursor-pointer"
                  >
                    <BarChart3 className="w-4 h-4" aria-hidden="true" />
                    <span className="text-[10px] font-medium leading-none">Analytics</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const input = document.querySelector<HTMLInputElement>(
                        'input[aria-label="Search studio tools"]'
                      );
                      input?.focus();
                    }}
                    title="Quick Jump to Tools (/)"
                    className="w-full py-2 px-1 rounded-xl text-slate-400 hover:text-white hover:bg-[#17142D] flex flex-col items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Wrench className="w-4 h-4" aria-hidden="true" />
                    <span className="text-[10px] font-medium leading-none">Tools</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAiRoutingExpanded((v) => !v)}
                    title="AI Engine & Limits Settings"
                    className={`w-full py-2 px-1 rounded-xl flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                      aiRoutingExpanded
                        ? 'bg-[#17142D] text-violet-300'
                        : 'text-slate-400 hover:text-white hover:bg-[#17142D]'
                    }`}
                  >
                    <Settings className="w-4 h-4" aria-hidden="true" />
                    <span className="text-[10px] font-medium leading-none">Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('home')}
                    title="Home Overview"
                    className="w-full py-2 px-1 rounded-xl text-slate-400 hover:text-white hover:bg-[#17142D] flex flex-col items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Home className="w-4 h-4" aria-hidden="true" />
                    <span className="text-[10px] font-medium leading-none">Home</span>
                  </button>
                </div>

                <div className="flex flex-col items-center gap-2.5 w-full pt-3 border-t border-[#1E1A36]">
                  <button
                    type="button"
                    onClick={() => onOpenAiUsage?.()}
                    title="AI Usage & Model Status"
                    className="w-full py-2 px-1 rounded-xl border border-violet-500/35 bg-gradient-to-b from-violet-600/20 to-purple-700/20 hover:from-violet-600/35 hover:to-purple-700/35 text-violet-200 flex flex-col items-center gap-1 transition-all cursor-pointer"
                  >
                    <Crown className="w-4 h-4 text-violet-300" aria-hidden="true" />
                    <span className="text-[10px] font-semibold leading-tight text-center">
                      AI Engine
                    </span>
                  </button>

                  {onOpenAuth && (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      title={
                        authUser
                          ? `Signed in as ${authUser.name || authUser.email}`
                          : 'Sign in or create account'
                      }
                      className="w-9 h-9 rounded-full border border-violet-400/50 bg-[#1A1634] hover:border-violet-300 text-xs font-bold text-violet-200 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      {authUser?.name
                        ? authUser.name.charAt(0).toUpperCase()
                        : authUser?.email
                        ? authUser.email.charAt(0).toUpperCase()
                        : 'G'}
                    </button>
                  )}
                </div>
              </nav>

              {/* MOBILE CLIP SWITCHER BAR */}
              <div className="lg:hidden bg-[#141226] border-b border-[#262344] px-3 py-2.5 space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-100 shrink-0">
                      Clips ({project.clips.length})
                    </span>
                    {allProjects.length > 1 && onSwitchProject ? (
                      <select
                        aria-label="Switch uploaded video"
                        value={project.id}
                        onChange={(e) => onSwitchProject(e.target.value)}
                        className="text-[11px] text-slate-200 bg-[#0F0E1E] border border-[#312C56] rounded-md px-1.5 py-0.5 max-w-[160px] truncate focus:outline-none focus:border-violet-500"
                      >
                        {allProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.originalName} ({p.clips.length}c)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[11px] text-slate-400 truncate">
                        {project.originalName}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onDetectProjectHooks && (
                      <button
                        type="button"
                        disabled={Boolean(isDetectingProjectHooks)}
                        onClick={() => handleRunProjectHookScan('clips')}
                        className="ui-btn-secondary border inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Zap
                          className={`w-3 h-3 text-emerald-400 ${
                            isDetectingProjectHooks ? 'animate-pulse' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>{isDetectingProjectHooks ? 'Scanning...' : '2s Hooks'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={reanalyzing}
                      onClick={onReanalyzeProject}
                      className="ui-btn-secondary border inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${reanalyzing ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{reanalyzing ? 'Running...' : 'Refresh'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const start = Math.max(
                          0,
                          Math.min(currentTime, Math.max(0, project.duration - 15))
                        );
                        const end = Math.min(
                          project.duration,
                          start + Math.min(30, project.duration - start)
                        );
                        onCreateCustomClip(Number(start.toFixed(2)), Number(end.toFixed(2)));
                      }}
                      className="ui-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>New</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                  {sortedClips.map((clip, index) => {
                    const isActive = clip.id === activeClip.id;
                    const hookScore = getEffectiveHookScore(clip);
                    const hookTone = getHookScoreTone(hookScore);
                    const qualityBadge = getClipQualityBadge(clip, index === 0);
                    return (
                      <button
                        key={clip.id}
                        type="button"
                        onClick={() => onSelectClip(clip.id)}
                        className={`ui-card-hover min-w-[185px] max-w-[215px] text-left rounded-lg border px-2.5 py-2 shrink-0 transition-all cursor-pointer ${
                          isActive
                            ? 'border-violet-500 bg-violet-600/20 text-white shadow-xs shadow-violet-950/60'
                            : 'border-[#262344] bg-[#1B1833] text-slate-200 hover:border-violet-400/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                          <span
                            className={`px-1.5 py-0.5 rounded font-semibold ${
                              qualityBadge === 'Best'
                                ? 'bg-violet-600 text-white'
                                : 'bg-[#121024] text-slate-300 border border-[#312C56]'
                            }`}
                          >
                            {qualityBadge}
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 font-semibold shrink-0 ${
                              isActive ? 'text-white' : hookTone.textClass
                            }`}
                          >
                            {hookTone.isPriority && <Zap className="w-2.5 h-2.5" aria-hidden="true" />}
                            Hook {hookScore}
                          </span>
                        </div>
                        <p
                          className={`text-xs font-semibold truncate mt-1 ${
                            isActive ? 'text-white' : 'text-slate-100'
                          }`}
                        >
                          {clip.title}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
                          {formatTimecode(clip.startTime)} – {formatTimecode(clip.endTime)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* LEFT PANEL: DETECTED CLIPS */}
              <aside className="hidden lg:flex border-r border-[#1E1A36] bg-[#0D0B1B] flex-col min-h-0">
                <div className="p-3 border-b border-[#1E1A36] space-y-2.5 shrink-0 bg-[#110F22]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-semibold text-white">
                        Detected Clips{' '}
                        <span className="ml-1 text-xs font-mono text-slate-400">
                          {project.clips.length}
                        </span>
                      </h2>
                      {allProjects.length > 1 && onSwitchProject ? (
                        <select
                          aria-label="Switch uploaded video"
                          value={project.id}
                          onChange={(e) => onSwitchProject(e.target.value)}
                          className="w-full text-[11px] font-medium text-slate-300 bg-[#0B0A17] border border-[#2B274B] rounded-lg px-2 py-1 truncate cursor-pointer mt-1.5 focus:outline-none focus:border-violet-500"
                        >
                          {allProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.originalName} ({p.clips.length}{' '}
                              {p.clips.length === 1 ? 'clip' : 'clips'})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {project.originalName}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={reanalyzing}
                        onClick={onReanalyzeProject}
                        title={
                          aiMode === 'offline'
                            ? 'Create offline segments'
                            : 'Refresh AI clip detection'
                        }
                        className="h-8 px-2.5 rounded-lg border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 hover:text-white inline-flex items-center gap-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${reanalyzing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span className="hidden xl:inline">Refresh</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const start = Math.max(
                            0,
                            Math.min(currentTime, Math.max(0, project.duration - 15))
                          );
                          const end = Math.min(
                            project.duration,
                            start + Math.min(30, project.duration - start)
                          );
                          onCreateCustomClip(Number(start.toFixed(2)), Number(end.toFixed(2)));
                        }}
                        title="Create new custom clip at playhead"
                        className="h-8 px-2.5 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer shadow-sm shadow-violet-950/60"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>New</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter clips..."
                        className="w-full h-8 rounded-lg border border-[#2B274B] bg-[#0B0A17] pl-8 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 transition-colors"
                      />
                    </div>
                    <div className="flex items-center rounded-lg bg-[#17142D] p-0.5 border border-[#28244A] shrink-0">
                      {(
                        [
                          { id: 'hook', label: 'Hook' },
                          { id: 'score', label: 'Score' },
                          { id: 'time', label: 'Time' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSortBy(opt.id)}
                          className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                            sortBy === opt.id
                              ? 'bg-violet-600 text-white font-semibold'
                              : 'text-slate-400 hover:text-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {onDetectProjectHooks && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(isDetectingProjectHooks)}
                        onClick={() => handleRunProjectHookScan('clips')}
                        title="Analyze every clip's first 1–2 seconds with AI audio, visual frames & transcript and rank priority >80 hooks first"
                        className="flex-1 h-8 rounded-lg border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 px-2 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Zap
                          className={`w-3.5 h-3.5 text-emerald-400 ${
                            isDetectingProjectHooks === 'clips' ? 'animate-pulse' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>
                          {isDetectingProjectHooks === 'clips' ? 'Scanning...' : 'Scan 2s Hooks'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(isDetectingProjectHooks)}
                        onClick={() => handleRunProjectHookScan('discover')}
                        title="Scan full video to discover new clips opening with strong 1–2s hooks"
                        className="h-8 rounded-lg border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Sparkles
                          className={`w-3.5 h-3.5 text-violet-400 ${
                            isDetectingProjectHooks === 'discover' ? 'animate-pulse' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>
                          {isDetectingProjectHooks === 'discover' ? 'Finding...' : 'Find Hooks'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                  {sortedClips.map((clip, index) => {
                    const isActive = clip.id === activeClip.id;
                    const hookScore = getEffectiveHookScore(clip);
                    const hookTone = getHookScoreTone(hookScore);
                    const hookWin = getEffectiveHookWindow(clip);
                    const isClipExported = exportsForProject.some((e) => e.clipId === clip.id);
                    const qualityBadge = getClipQualityBadge(clip, index === 0);
                    return (
                      <div
                        key={clip.id}
                        onClick={() => onSelectClip(clip.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectClip(clip.id);
                          }
                        }}
                        className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2.5 ${
                          isActive
                            ? 'bg-[#191533] border-violet-500/85 ring-1 ring-violet-500/35'
                            : 'bg-[#131124] border-[#232040] hover:border-violet-400/50 hover:bg-[#17142E]'
                        }`}
                      >
                        {/* Checkbox / Active Indicator matching Studio Reference */}
                        <span
                          aria-hidden="true"
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                            isActive
                              ? 'bg-violet-600 border-violet-400 text-white'
                              : 'border-[#393363] bg-[#0B0A17]'
                          }`}
                        >
                          {isActive && <Check className="w-3 h-3" />}
                        </span>

                        <div className="w-16 h-12 rounded-lg overflow-hidden bg-[#080712] border border-[#2D2850] shrink-0 relative flex items-center justify-center">
                          <Film className="w-4 h-4 text-slate-600" aria-hidden="true" />
                          <img
                            src={apiUrl(clip.thumbnailUrl || `/api/videos/${project.id}/thumbnail/0`)}
                            alt={clip.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover relative z-10"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <span className="absolute bottom-0.5 right-0.5 z-20 px-1 py-0.5 rounded bg-black/85 font-mono text-[9px] text-white tabular-nums leading-none">
                            {formatDurationLabel(clip.endTime - clip.startTime)}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-[13px] font-semibold text-white truncate leading-snug">
                            {clip.title}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                            {formatTimecode(clip.startTime)} – {formatTimecode(clip.endTime)}
                          </p>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectClip(clip.id);
                                  onSeekTo(hookWin.hookTimestampStart);
                                }}
                                title="Jump to 2-second hook window"
                                className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold tabular-nums cursor-pointer ${
                                  hookTone.isPriority ? 'text-emerald-300' : 'text-violet-300'
                                }`}
                              >
                                {hookTone.isPriority && <Zap className="w-2.5 h-2.5" aria-hidden="true" />}
                                <span>Hook {hookScore}</span>
                              </button>
                              {isClipExported && (
                                <span className="text-[9px] font-mono text-emerald-400 truncate">
                                  · Exported
                                </span>
                              )}
                            </div>

                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                                qualityBadge === 'Best'
                                  ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white'
                                  : 'bg-[#1D1936] text-slate-300 border border-[#312C56]'
                              }`}
                            >
                              {qualityBadge}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Collapsible AI Mode & Model Routing Footer */}
                <div
                  id="tool-ai-usage"
                  data-tool-anchor="tool-ai-usage"
                  className={`border-t border-[#1E1A36] shrink-0 bg-[#0B0A17] transition-all duration-150 ${
                    highlightedToolAnchor === 'tool-ai-usage'
                      ? 'ring-2 ring-inset ring-violet-500'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setAiRoutingExpanded((v) => !v)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        AI Engine: <strong className="text-white uppercase">{aiMode}</strong>
                        {priorityHookCount > 0 ? ` · ${priorityHookCount} Priority >80` : ''}
                      </span>
                    </span>
                    {aiRoutingExpanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {(aiRoutingExpanded || highlightedToolAnchor === 'tool-ai-usage') && (
                    <div className="px-3.5 pb-3 pt-1 space-y-2.5 border-t border-[#1D1A36]">
                      {onAiModeChange && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                            <span>AI Execution Mode</span>
                            {aiMode !== 'offline' && onProbeModels && (
                              <button
                                type="button"
                                disabled={probingModels}
                                onClick={onProbeModels}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 hover:text-violet-200 cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${probingModels ? 'animate-spin' : ''}`}
                                  aria-hidden="true"
                                />
                                <span>{probingModels ? 'Checking...' : 'Check Limits'}</span>
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                { id: 'normal', label: 'Normal' },
                                { id: 'pro', label: 'Pro' },
                                { id: 'resilient', label: 'Hybrid' },
                                { id: 'offline', label: 'Offline' },
                              ] as Array<{ id: AiExecutionMode; label: string }>
                            ).map((mOpt) => {
                              const active = aiMode === mOpt.id;
                              return (
                                <button
                                  key={mOpt.id}
                                  type="button"
                                  onClick={() => onAiModeChange(mOpt.id)}
                                  className={`py-1 px-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer border ${
                                    active
                                      ? 'bg-violet-600 border-violet-500 text-white'
                                      : 'bg-[#17142D] border-[#2B274B] text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {mOpt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {aiMode === 'offline' ? (
                        <p className="text-[11px] text-slate-300 bg-[#141226] border border-[#262344] rounded-lg px-2.5 py-1.5 leading-snug">
                          Offline editing active — zero AI models called.
                        </p>
                      ) : (
                        onAiModelChange && (
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <label
                                htmlFor="studio-ai-model"
                                className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0"
                              >
                                AI Model
                              </label>
                              <select
                                id="studio-ai-model"
                                value={aiModel}
                                onChange={(e) => onAiModelChange(e.target.value)}
                                className="flex-1 min-w-0 rounded-lg border border-[#2B274B] bg-[#141226] px-2 py-1 text-[11px] font-medium text-slate-100 focus:outline-none focus:border-violet-500 cursor-pointer truncate"
                              >
                                <option value="auto">
                                  {aiMode === 'pro'
                                    ? 'Auto (Pro Best)'
                                    : aiMode === 'resilient'
                                    ? 'Auto (Hybrid Safe)'
                                    : 'Auto (Normal Healthy)'}
                                </option>
                                {aiModels
                                  .filter((m) => m.id !== 'auto')
                                  .map((m) => {
                                    const tag =
                                      m.status === 'limit_hit'
                                        ? ' [Limit]'
                                        : m.status === 'overloaded'
                                        ? ' [Busy]'
                                        : m.status === 'available'
                                        ? ' [OK]'
                                        : '';
                                    return (
                                      <option key={m.id} value={m.id}>
                                        {m.label}
                                        {tag}
                                      </option>
                                    );
                                  })}
                                {aiModel !== 'auto' && !aiModels.some((m) => m.id === aiModel) && (
                                  <option value={aiModel}>{aiModel}</option>
                                )}
                              </select>
                            </div>
                            {aiModel === 'auto' && aiProviderStatus?.activeBestModel && (
                              <p className="text-[10px] font-mono text-slate-400 truncate">
                                Active:{' '}
                                {aiModels.find((m) => m.id === aiProviderStatus.activeBestModel)
                                  ?.label || aiProviderStatus.activeBestModel}
                              </p>
                            )}
                          </div>
                        )
                      )}

                      <button
                        type="button"
                        disabled={reanalyzing}
                        onClick={onReanalyzeProject}
                        className="w-full h-8 rounded-lg border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 hover:text-white inline-flex items-center justify-center gap-2 px-3 text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${reanalyzing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>
                          {reanalyzing
                            ? aiMode === 'offline'
                              ? 'Segmenting Locally...'
                              : 'Re-analyzing Video...'
                            : aiMode === 'offline'
                            ? 'Create Offline Segments'
                            : 'Re-run AI Clip Detection'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </aside>

              {/* CENTER PANEL: VIDEO PREVIEW STAGE */}
              <main className="flex-1 min-w-0 min-h-0 bg-[#080712] p-2.5 sm:p-3.5 flex flex-col gap-2 overflow-hidden">
                <div className="flex items-center justify-between gap-2 sm:gap-3 px-1 shrink-0">
                  <input
                    type="text"
                    aria-label="Clip title"
                    value={activeClip.title}
                    onChange={(e) => onUpdateClip(activeClip.id, { title: e.target.value })}
                    className="flex-1 min-w-0 bg-transparent text-sm sm:text-base font-display font-semibold text-white focus:outline-none focus:ring-1 focus:ring-violet-500 rounded-lg px-2 py-1"
                  />
                  <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0 tabular-nums">
                    <span className="px-2 py-0.5 rounded-md border border-[#262344] bg-[#131124] font-mono text-[11px] text-slate-200">
                      {activeClip.aspectRatio}
                    </span>
                    <span className="font-mono text-slate-300">
                      {formatDurationLabel(activeClip.endTime - activeClip.startTime)}
                    </span>
                    {activeClip.captions.length === 0 && activeClip.captionStyle !== 'none' && (
                      <>
                        <button
                          type="button"
                          onClick={() => subtitleUploadInputRef.current?.click()}
                          className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#2B274B] bg-[#151329] hover:border-violet-400/50 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="w-3 h-3" aria-hidden="true" />
                          <span>.SRT</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSyncingCaptions}
                          onClick={() => handleSyncCaptions()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600/90 hover:bg-violet-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          <span>{isSyncingCaptions ? 'Syncing...' : 'AI Subtitles'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <input
                  ref={subtitleUploadInputRef}
                  type="file"
                  accept=".srt,.vtt,.ass,.txt"
                  className="hidden"
                  onChange={handleSubtitleFileUpload}
                />

                {previewStage}
              </main>

              {/* RIGHT PANEL: EDITING CONTROLS */}
              <aside className="border-t lg:border-t-0 lg:border-l border-[#1E1A36] bg-[#0D0B1B] flex flex-col lg:min-h-0">
                {/* Sticky Tool Search + Editing Tabs + Workflow Switcher */}
                <div className="p-3 border-b border-[#1E1A36] shrink-0 space-y-2.5 bg-[#110F22]">
                  <StudioToolSearchAndBrowser
                    studio="normal"
                    activeTabId={inspectorTab}
                    onSelectTool={handleSelectCatalogTool}
                  />

          {/* 4x2 Visual Icon Tool Tiles matching Studio Reference */}
          <div className="grid grid-cols-4 gap-1.5">
            {(videoMode === 'streamer' || activeClip.cropMode === 'split'
              ? activeClip.gamingHookBanner?.enabled
                ? (['streamer', 'hook', 'sfx', 'ai', 'framing', 'captions', 'onscreen', 'score'] as const)
                : (['streamer', 'sfx', 'ai', 'framing', 'captions', 'onscreen', 'score'] as const)
              : videoMode === 'gaming-hook'
              ? (['hook', 'framing', 'captions', 'onscreen', 'sfx', 'ai', 'score'] as const)
              : activeClip.gamingHookBanner?.enabled
              ? (['hook', 'sfx', 'ai', 'framing', 'captions', 'onscreen', 'score'] as const)
              : (['sfx', 'ai', 'framing', 'captions', 'onscreen', 'score'] as const)
            ).map((tab) => {
              const active = inspectorTab === tab;
              const label =
                tab === 'hook'
                  ? 'Hook Bar'
                  : tab === 'streamer'
                  ? 'Streamer'
                  : tab === 'sfx'
                  ? 'Voice SFX'
                  : tab === 'ai'
                  ? 'AI Edit'
                  : tab === 'framing'
                  ? 'Style & CC'
                  : tab === 'captions'
                  ? 'Captions'
                  : tab === 'onscreen'
                  ? 'Text'
                  : 'Score';
              const tabTooltip =
                tab === 'hook'
                  ? 'Animated top gaming hook banner controls'
                  : tab === 'streamer'
                  ? 'Facecam split-screen, crops, templates & streamer FX'
                  : tab === 'sfx'
                  ? 'Background music & AI voiceover sound effects'
                  : tab === 'ai'
                  ? 'AI Auto Edit Studio & headline rewriter'
                  : tab === 'framing'
                  ? 'Aspect ratio, reframe, color grading, motion FX & watermark'
                  : tab === 'captions'
                  ? 'Kinetic captions, glow styles, SRT upload & sync offset'
                  : tab === 'onscreen'
                  ? 'Timed on-screen hook & callout text'
                  : 'Virality score breakdown & AI copy generator';
              return (
                <button
                  key={tab}
                  type="button"
                  title={tabTooltip}
                  onClick={() => {
                    setInspectorTab(tab);
                    inspectorScrollRef.current?.scrollTo({ top: 0 });
                  }}
                  className={`py-2 px-1 rounded-xl text-[11px] font-medium transition-all cursor-pointer flex flex-col items-center justify-center gap-1 border ${
                    active
                      ? 'bg-gradient-to-br from-violet-600 to-purple-600 border-violet-400/60 text-white font-semibold shadow-md shadow-violet-950/60'
                      : 'bg-[#17142D] border-[#28244A] text-slate-300 hover:border-violet-400/50 hover:text-white'
                  }`}
                >
                  {tab === 'hook' && <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  {tab === 'streamer' && <Tv className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  {tab === 'sfx' && <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  {tab === 'ai' && <Wand2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  {tab === 'framing' && <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  {tab === 'captions' && <Subtitles className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  {tab === 'onscreen' && <Type className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  {tab === 'score' && <Zap className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  <span className="truncate max-w-full leading-none">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Workflow Mode Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B0A17] border border-[#242042]">
            <button
              type="button"
              title="Voiceover & Reels editing workspace"
              onClick={() => onSwitchVideoMode?.('standard')}
              className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                videoMode === 'standard'
                  ? 'bg-violet-600 text-white shadow-xs shadow-violet-950/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Mic className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Voiceover</span>
            </button>
            <button
              type="button"
              title="Split-screen facecam + gameplay streamer mode"
              onClick={() => onSwitchVideoMode?.('streamer')}
              className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                videoMode === 'streamer'
                  ? 'bg-violet-600 text-white shadow-xs shadow-violet-950/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Tv className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Streamer</span>
            </button>
            <button
              type="button"
              title="Gaming Hook clean top-banner mode"
              onClick={() => onSwitchVideoMode?.('gaming-hook')}
              className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                videoMode === 'gaming-hook'
                  ? 'bg-violet-600 text-white shadow-xs shadow-violet-950/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Gamepad2 className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Gaming Hook</span>
            </button>
          </div>
        </div>

        {/* Inspector Body (AI Auto-Kit + Saved Presets scroll smoothly with tab content) */}
        <div
          ref={inspectorScrollRef}
          className="lg:flex-1 lg:overflow-y-auto p-3.5 space-y-4 bg-[#0B0A17]"
        >

          {/* Master AI Auto-Kit ON/OFF + 1-Click Regenerate Bar */}
          {(() => {
            const subsOn = activeClip.captionStyle !== 'none';
            const hookOn = Boolean(activeClip.onScreenTextEnabled);
            const sfxOn = Boolean(activeClip.sfxEnabled);
            const anyAiOn = subsOn || hookOn || sfxOn;
            return (
              <div
                id="tool-ai-auto-kit"
                data-tool-anchor="tool-ai-auto-kit"
                className={`rounded-lg border bg-[#141226] px-2.5 py-2 space-y-1.5 transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-ai-auto-kit'
                    ? 'border-violet-500 ring-2 ring-violet-500/30'
                    : 'border-[#262344]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={toggleAllAiLayers}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap border ${
                      anyAiOn
                        ? 'bg-violet-600 text-white border-violet-500 hover:bg-violet-500 shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] border-[#312C56] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{anyAiOn ? 'All AI: ON' : 'All AI: OFF'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isRegeneratingAll}
                    onClick={handleRegenerateAllAiWithFeedback}
                    className="ui-btn-secondary border inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3 h-3 shrink-0 ${isRegeneratingAll ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{isRegeneratingAll ? 'Regenerating AI...' : 'Regenerate All AI'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={toggleCaptionsEnabled}
                    className={`py-1 px-1.5 rounded text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap border ${
                      subsOn
                        ? 'bg-violet-600 border-violet-500 text-white shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] border-[#312C56] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Subtitles: {subsOn ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, { onScreenTextEnabled: !hookOn })
                    }
                    className={`py-1 px-1.5 rounded text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap border ${
                      hookOn
                        ? 'bg-violet-600 border-violet-500 text-white shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] border-[#312C56] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Hook: {hookOn ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateClip(activeClip.id, { sfxEnabled: !sfxOn })}
                    className={`py-1 px-1.5 rounded text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap border ${
                      sfxOn
                        ? 'bg-violet-600 border-violet-500 text-white shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] border-[#312C56] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    SFX: {sfxOn ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Saved Setup Presets (Facecam, Text, Captions, Color, Watermark, SFX) */}
          <div
            id="tool-normal-presets"
            data-tool-anchor="tool-normal-presets"
            className={`rounded-lg border bg-[#141226] overflow-hidden transition-all duration-150 ${
              highlightedToolAnchor === 'tool-normal-presets'
                ? 'border-violet-500 ring-2 ring-violet-500/30'
                : 'border-[#262344]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
              <button
                type="button"
                title="Save, upload, or apply portable .klipcut-preset.json setups"
                onClick={() => setPresetsOpen((v) => !v)}
                className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer min-w-0 transition-colors"
              >
                <Bookmark className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Saved Presets{savedPresets.length > 0 ? ` (${savedPresets.length})` : ''}
                </span>
                {presetsOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )}
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {presetFeedback && (
                  <span className="text-[10px] font-semibold text-emerald-400">
                    {presetFeedback}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!presetsOpen) setPresetsOpen(true);
                  }}
                  className="ui-btn-secondary border px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  Save / Apply
                </button>
              </div>
            </div>

            {presetsOpen && (
              <div
                onDragOver={(e) => {
                  if (!onImportPresets) return;
                  e.preventDefault();
                  setPresetDragOver(true);
                }}
                onDragLeave={() => setPresetDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setPresetDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (!file || !onImportPresets) return;
                  setPresetImportError(null);
                  file
                    .text()
                    .then((text) => onImportPresets(text, file.name))
                    .then((res) => {
                      if (res.error || res.imported.length === 0) {
                        setPresetImportError(res.error || 'Could not import preset file.');
                        return;
                      }
                      setLastImportedPreset(res.imported[0]);
                      setPresetFeedback(
                        res.imported.length === 1
                          ? `Imported "${res.imported[0].name}"`
                          : `Imported ${res.imported.length} presets`
                      );
                      window.setTimeout(() => setPresetFeedback(null), 3000);
                    })
                    .catch(() => setPresetImportError('Failed to read dropped preset file.'));
                }}
                className={`animate-ui-list border-t border-[#262344] p-2.5 space-y-2.5 transition-colors ${
                  presetDragOver ? 'bg-violet-500/15' : 'bg-[#0F0E1E]'
                }`}
              >
                <input
                  ref={presetFileInputRef}
                  type="file"
                  accept=".json,.klipcut-preset.json,application/json"
                  className="hidden"
                  aria-label="Upload Studio Preset file"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file || !onImportPresets) return;
                    setPresetImportError(null);
                    try {
                      const text = await file.text();
                      const res = await onImportPresets(text, file.name);
                      if (res.error || res.imported.length === 0) {
                        setPresetImportError(res.error || 'Could not import preset file.');
                        return;
                      }
                      setLastImportedPreset(res.imported[0]);
                      setPresetFeedback(
                        res.imported.length === 1
                          ? `Imported "${res.imported[0].name}"`
                          : `Imported ${res.imported.length} presets`
                      );
                      window.setTimeout(() => setPresetFeedback(null), 3000);
                    } catch {
                      setPresetImportError('Failed to read uploaded preset file.');
                    }
                  }}
                />
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isSavingPreset && onSavePreset) {
                          e.preventDefault();
                          const fallbackName = `${
                            activeClip.cropMode === 'split' || videoMode === 'streamer'
                              ? 'Facecam Setup'
                              : 'Clip Setup'
                          } #${savedPresets.length + 1}`;
                          const finalName = presetNameInput.trim() || fallbackName;
                          setIsSavingPreset(true);
                          onSavePreset(finalName, activeClip, videoMode)
                            .then(() => {
                              setPresetNameInput('');
                              setPresetFeedback('Saved!');
                              window.setTimeout(() => setPresetFeedback(null), 2200);
                            })
                            .finally(() => setIsSavingPreset(false));
                        }
                      }}
                      placeholder={`Name (e.g. ${
                        activeClip.cropMode === 'split' ? 'My Facecam Setup' : 'My Reels Style'
                      })`}
                      className="flex-1 min-w-0 rounded border border-[#312C56] bg-[#141226] px-2 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                    />
                    <button
                      type="button"
                      disabled={isSavingPreset || !onSavePreset}
                      onClick={async () => {
                        if (!onSavePreset || isSavingPreset) return;
                        const fallbackName = `${
                          activeClip.cropMode === 'split' || videoMode === 'streamer'
                            ? 'Facecam Setup'
                            : 'Clip Setup'
                        } #${savedPresets.length + 1}`;
                        const finalName = presetNameInput.trim() || fallbackName;
                        setIsSavingPreset(true);
                        try {
                          await onSavePreset(finalName, activeClip, videoMode);
                          setPresetNameInput('');
                          setPresetFeedback('Saved!');
                          window.setTimeout(() => setPresetFeedback(null), 2200);
                        } finally {
                          setIsSavingPreset(false);
                        }
                      }}
                      className="ui-btn-primary px-2.5 py-1 rounded text-[10px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isSavingPreset ? 'Saving...' : 'Save Current'}
                    </button>
                  </div>

                  {/* Portable Export & Upload Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onImportPresets && (
                      <button
                        type="button"
                        onClick={() => {
                          setPresetImportError(null);
                          presetFileInputRef.current?.click();
                        }}
                        className="ui-btn-secondary border inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3 h-3" aria-hidden="true" />
                        <span>Upload Preset</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const exportName =
                          presetNameInput.trim() ||
                          activeClip.title ||
                          (activeClip.cropMode === 'split' ? 'Facecam Setup' : 'Studio Setup');
                        const portablePreset: SavedClipPreset = {
                          id: `preset_${Date.now().toString(36)}`,
                          name: exportName.slice(0, 60),
                          createdAt: new Date().toISOString(),
                          settings: extractPresetSettingsFromClip(activeClip, videoMode),
                        };
                        downloadPresetJsonFile(
                          buildPresetExportBundle([portablePreset]),
                          makePresetExportFilename(portablePreset.name)
                        );
                        setPresetFeedback('Exported current!');
                        window.setTimeout(() => setPresetFeedback(null), 2400);
                      }}
                      className="ui-btn-secondary border inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>Export Current</span>
                    </button>
                    {savedPresets.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadPresetJsonFile(
                            buildPresetExportBundle(savedPresets),
                            makePresetExportFilename(savedPresets.length)
                          );
                          setPresetFeedback(`Exported ${savedPresets.length}!`);
                          window.setTimeout(() => setPresetFeedback(null), 2400);
                        }}
                        className="ui-btn-secondary border inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>Export All ({savedPresets.length})</span>
                      </button>
                    )}
                  </div>

                  {presetImportError && (
                    <p role="alert" className="text-[10px] font-medium text-red-300">
                      {presetImportError}
                    </p>
                  )}

                  {lastImportedPreset && (
                    <div className="animate-ui-list rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold text-emerald-300 truncate">
                        Ready: {lastImportedPreset.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPresetToClip?.(activeClip.id, lastImportedPreset);
                            setPresetFeedback('Applied!');
                            setLastImportedPreset(null);
                            window.setTimeout(() => setPresetFeedback(null), 2000);
                          }}
                          className="ui-btn-primary px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Apply Now
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPresetToAllClips?.(lastImportedPreset);
                            setPresetFeedback('Applied to all');
                            setLastImportedPreset(null);
                            window.setTimeout(() => setPresetFeedback(null), 2000);
                          }}
                          className="ui-btn-secondary border px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          All ({project.clips.length})
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="text-[10px] text-slate-400 leading-snug">
                    Export any setup as a .json file or upload/drop a preset file here to reuse across any device or project.
                  </p>
                  {authUser ? (
                    <p className="text-[10px] font-medium text-emerald-400">
                      Signed in as {authUser.name} · Synced to your account
                    </p>
                  ) : (
                    onOpenAuth && (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="text-[10px] font-semibold text-violet-300 underline underline-offset-2 hover:text-violet-200 cursor-pointer"
                      >
                        Sign in to save presets &amp; settings to your account
                      </button>
                    )
                  )}
                </div>

                {savedPresets.length === 0 ? (
                  <div className="rounded border border-dashed border-[#312C56] bg-[#141226] px-2.5 py-2 text-[10px] text-slate-400 text-center">
                    No presets saved yet. Save Current, Export Current, or Upload Preset (.json) above.
                  </div>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-[#262344] border border-[#262344] rounded-md bg-[#141226]">
                    {savedPresets.map((preset) => (
                      <div key={preset.id} className="p-2 space-y-1.5 hover:bg-[#1B1833]/70 transition-colors">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-slate-100 truncate">
                              {preset.name}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {describePresetSettings(preset.settings)}
                            </p>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              aria-label={`Export preset ${preset.name}`}
                              title="Export preset (.json)"
                              onClick={() => {
                                downloadPresetJsonFile(
                                  buildPresetExportBundle([preset]),
                                  makePresetExportFilename(preset.name)
                                );
                                setPresetFeedback('Exported!');
                                window.setTimeout(() => setPresetFeedback(null), 2000);
                              }}
                              className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-[#1B1833] cursor-pointer shrink-0 transition-colors"
                            >
                              <Download className="w-3 h-3" aria-hidden="true" />
                            </button>
                            {onDeletePreset && (
                              <button
                                type="button"
                                title="Delete preset"
                                aria-label={`Delete preset ${preset.name}`}
                                onClick={() => onDeletePreset(preset.id)}
                                className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/15 cursor-pointer shrink-0 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onApplyPresetToClip?.(activeClip.id, preset);
                              setPresetFeedback('Applied to clip');
                              window.setTimeout(() => setPresetFeedback(null), 2000);
                            }}
                            className="ui-btn-secondary border py-1 px-2 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Apply to Clip
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApplyPresetToAllClips?.(preset);
                              setPresetFeedback('Applied to all');
                              window.setTimeout(() => setPresetFeedback(null), 2000);
                            }}
                            className="ui-btn-primary py-1 px-2 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Apply to All ({project.clips.length})
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {inspectorTab === 'hook' && (
            <div className="animate-ui-enter space-y-4">
              <div
                id="tool-normal-hook"
                data-tool-anchor="tool-normal-hook"
                className={`rounded-xl border bg-[#141226] p-3 space-y-2.5 transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-normal-hook'
                    ? 'border-violet-500 ring-2 ring-violet-500/30'
                    : 'border-[#262344]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                      <Gamepad2 className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                      <span>Gaming Hook Clean Mode</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      Animated full-width white top banner with natural unedited footage (no zoom, shake, or flash).
                    </p>
                  </div>
                </div>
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
              </div>

              <GamingHookBannerControls
                clip={activeClip}
                onUpdate={(patch) =>
                  onUpdateClip(activeClip.id, { gamingHookBanner: patch })
                }
              />

              {/* Quick Aspect Ratio, Reframe & Video Zoom */}
              <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-100">
                    Output Format &amp; Framing
                  </span>
                  <span className="text-[10px] text-slate-400">Proportional banner</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {aspectChoices.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateClip(activeClip.id, { aspectRatio: opt.id })}
                      className={`py-1.5 rounded-lg text-xs font-mono font-medium transition-all cursor-pointer border ${
                        activeClip.aspectRatio === opt.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {cropChoices.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.id === 'split') {
                          onUpdateClip(activeClip.id, {
                            cropMode: 'split',
                            splitSource: activeClip.splitSource || 'self',
                            splitRatio: activeClip.splitRatio ?? 0.42,
                            splitDivider: activeClip.splitDivider ?? true,
                            splitTopCrop: activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 },
                            splitBottomCrop: activeClip.splitBottomCrop || { x: 0.5, y: 0.72, zoom: 1 },
                          });
                          } else if (opt.id === 'fit') {
                            const curZoom = Number(activeClip.videoZoom ?? 1);
                            onUpdateClip(
                              activeClip.id,
                              curZoom > 1.02
                                ? { cropMode: 'fit', videoZoom: 1, focusX: 0.5, focusY: 0.5 }
                                : { cropMode: 'fit' }
                            );
                          } else {
                            onUpdateClip(activeClip.id, { cropMode: opt.id });
                          }
                      }}
                      className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium transition-all cursor-pointer border whitespace-nowrap ${
                        activeClip.cropMode === opt.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {activeClip.cropMode === 'split' && (
                  <div className="space-y-2.5 pt-2.5 border-t border-[#262344]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-200">
                        Split-Screen Panes
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleTurnOffSplitScreen}
                          className="ui-btn-secondary border inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <span>Split Screen Off</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateClip(activeClip.id, {
                              splitTopCrop: bottomCrop,
                              splitBottomCrop: topCrop,
                            })
                          }
                          className="ui-btn-secondary border inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer"
                        >
                          <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                          <span>Swap Panes</span>
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCropModalTarget('top')}
                        className="ui-btn-primary inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Crop className="w-3 h-3" aria-hidden="true" />
                        <span>Select Facecam</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCropModalTarget('bottom')}
                        className="ui-btn-secondary border inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Columns2 className="w-3 h-3" aria-hidden="true" />
                        <span>Select Main Area</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400 shrink-0">Top Ratio</span>
                      <input
                        type="range"
                        aria-label="Top split pane ratio"
                        min={0.25}
                        max={0.65}
                        step={0.01}
                        value={splitRatio}
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { splitRatio: Number(e.target.value) })
                        }
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-slate-200 tabular-nums shrink-0">
                        {Math.round(splitRatio * 100)}%
                      </span>
                    </div>
                  </div>
                )}

                {activeClip.cropMode !== 'split' && (() => {
                  const vidZoom = Number(activeClip.videoZoom ?? 1);
                  const fy = Number(activeClip.focusY ?? 0.5);
                  return (
                    <div className="space-y-2.5 pt-2.5 border-t border-[#262344]">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-200">Video Zoom &amp; Pan</span>
                        <div className="flex items-center gap-2">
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
                            className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer whitespace-nowrap transition-all ${
                              activeClip.cropMode === 'fit' && Math.abs(vidZoom - 1) <= 0.02
                                ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                            }`}
                          >
                            Whole Video
                          </button>
                          {(Math.abs(vidZoom - 1) > 0.01 ||
                            Math.abs(activeClip.focusX - 0.5) > 0.01 ||
                            Math.abs(fy - 0.5) > 0.01) && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, {
                                  videoZoom: 1,
                                  focusX: 0.5,
                                  focusY: 0.5,
                                })
                              }
                              className="text-[10px] font-semibold text-violet-300 hover:text-violet-200 underline cursor-pointer whitespace-nowrap"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">Zoom</span>
                          <div className="flex items-center gap-1.5">
                            <CompactNumberInput
                              ariaLabel="Video zoom"
                              value={vidZoom}
                              min={0.5}
                              max={3}
                              step={0.02}
                              decimals={2}
                              suffix="x"
                              onChange={(v) => onUpdateClip(activeClip.id, { videoZoom: v })}
                            />
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              ({Math.round(vidZoom * 100)}%)
                            </span>
                          </div>
                        </div>
                        <input
                          type="range"
                          aria-label="Video zoom"
                          min={0.5}
                          max={3}
                          step={0.02}
                          value={vidZoom}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, { videoZoom: Number(e.target.value) })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-400">Pan X</span>
                            <CompactNumberInput
                              ariaLabel="Video horizontal focus"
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
                            type="range"
                            aria-label="Video horizontal focus"
                            min={0}
                            max={1}
                            step={0.01}
                            value={activeClip.focusX}
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, { focusX: Number(e.target.value) })
                            }
                            className="w-full accent-violet-500 cursor-pointer"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-400">Pan Y</span>
                            <CompactNumberInput
                              ariaLabel="Video vertical focus"
                              value={fy}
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
                            type="range"
                            aria-label="Video vertical focus"
                            min={0}
                            max={1}
                            step={0.01}
                            value={fy}
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, { focusY: Number(e.target.value) })
                            }
                            className="w-full accent-violet-500 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {inspectorTab === 'streamer' && (
            <div className="animate-ui-enter space-y-5">
              {/* Facecam & Main Area Visual Crop Picker */}
              <div
                id="tool-normal-streamer"
                data-tool-anchor="tool-normal-streamer"
                className={`space-y-3 rounded-xl transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-normal-streamer'
                    ? 'border border-violet-500 ring-2 ring-violet-500/30 p-2 -m-2 bg-[#141226]'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                      <Crop className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                      <span>Crop &amp; Select Facecam Area</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      Drag &amp; resize boxes directly on your video frame for webcam + gameplay.
                    </p>
                  </div>
                  {activeClip.cropMode === 'split' ? (
                    <button
                      type="button"
                      onClick={handleTurnOffSplitScreen}
                      className="ui-btn-secondary border shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Split Screen Off
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(activeClip.id, {
                          aspectRatio: '9:16',
                          cropMode: 'split',
                          splitSource: activeClip.splitSource || 'self',
                          splitRatio: activeClip.splitRatio ?? 0.42,
                          splitDivider: activeClip.splitDivider ?? true,
                          splitTopCrop: topCrop,
                          splitBottomCrop: bottomCrop,
                        })
                      }
                      className="ui-btn-secondary border shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Enable Split
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeClip.cropMode !== 'split') {
                        onUpdateClip(activeClip.id, {
                          aspectRatio: '9:16',
                          cropMode: 'split',
                          splitSource: activeClip.splitSource || 'self',
                          splitRatio: activeClip.splitRatio ?? 0.42,
                          splitDivider: activeClip.splitDivider ?? true,
                          splitTopCrop: topCrop,
                          splitBottomCrop: bottomCrop,
                        });
                      }
                      setCropModalTarget('top');
                    }}
                    className="ui-btn-primary inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Select Facecam</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (activeClip.cropMode !== 'split') {
                        onUpdateClip(activeClip.id, {
                          aspectRatio: '9:16',
                          cropMode: 'split',
                          splitSource: activeClip.splitSource || 'self',
                          splitRatio: activeClip.splitRatio ?? 0.42,
                          splitDivider: activeClip.splitDivider ?? true,
                          splitTopCrop: topCrop,
                          splitBottomCrop: bottomCrop,
                        });
                      }
                      setCropModalTarget('bottom');
                    }}
                    className="ui-btn-secondary border inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Select Main Area</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-slate-300 tabular-nums bg-[#141226] rounded-lg border border-[#262344] px-2.5 py-1.5">
                  <div className="truncate">
                    <span className="font-sans font-semibold text-slate-100">Cam:</span>{' '}
                    {Math.round(topCrop.x * 100)}%, {Math.round(topCrop.y * 100)}% ({topCrop.zoom.toFixed(1)}x)
                  </div>
                  <div className="truncate">
                    <span className="font-sans font-semibold text-slate-100">Main:</span>{' '}
                    {Math.round(bottomCrop.x * 100)}%, {Math.round(bottomCrop.y * 100)}% ({bottomCrop.zoom.toFixed(1)}x)
                  </div>
                </div>

                {/* Quick Corner Cam Presets */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-300">
                      Quick Facecam Corner Snap
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(activeClip.id, {
                          cropMode: 'split',
                          splitTopCrop: bottomCrop,
                          splitBottomCrop: topCrop,
                        })
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      <span>Swap</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Top-Left Cam', cfg: { x: 0.16, y: 0.22, zoom: 2.6 } },
                      { label: 'Top-Right Cam', cfg: { x: 0.84, y: 0.22, zoom: 2.6 } },
                      { label: 'Bottom-Left Cam', cfg: { x: 0.16, y: 0.78, zoom: 2.6 } },
                      { label: 'Bottom-Right Cam', cfg: { x: 0.84, y: 0.78, zoom: 2.6 } },
                      { label: 'Top Half', cfg: { x: 0.5, y: 0.25, zoom: 1.0 } },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() =>
                          onUpdateClip(activeClip.id, {
                            aspectRatio: '9:16',
                            cropMode: 'split',
                            splitRatio: activeClip.splitRatio ?? 0.42,
                            splitTopCrop: p.cfg,
                          })
                        }
                        className="ui-card-hover px-2 py-1 rounded bg-[#1B1833] border border-[#312C56] hover:bg-violet-600 hover:text-white hover:border-violet-500 text-[11px] text-slate-200 font-medium cursor-pointer whitespace-nowrap transition-all"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Bottom Video Source + Split Ratio */}
                <div className="space-y-2.5 pt-3 border-t border-[#262344]">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'self', label: 'Same Video (Dual)' },
                        { id: 'project', label: '2nd Video Stack' },
                      ] as Array<{ id: 'self' | 'project'; label: string }>
                    ).map((srcOpt) => {
                      const isSelected = (activeClip.splitSource || 'self') === srcOpt.id;
                      return (
                        <button
                          key={srcOpt.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(activeClip.id, {
                              cropMode: 'split',
                              splitSource: srcOpt.id,
                              splitSecondaryProjectId:
                                srcOpt.id === 'project'
                                  ? activeClip.splitSecondaryProjectId ||
                                    otherLibraryProjects[0]?.id
                                  : activeClip.splitSecondaryProjectId,
                            })
                          }
                          className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                            isSelected
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {srcOpt.label}
                        </button>
                      );
                    })}
                  </div>

                  {activeClip.splitSource === 'project' && (
                    <div>
                      {otherLibraryProjects.length > 0 ? (
                        <select
                          aria-label="Secondary library video for bottom pane"
                          value={
                            activeClip.splitSecondaryProjectId || otherLibraryProjects[0]?.id || ''
                          }
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              splitSecondaryProjectId: e.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                        >
                          {otherLibraryProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.originalName} ({formatDurationLabel(p.duration)})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/35 rounded-lg px-2.5 py-1.5">
                          Upload a second video in your Library to stack two different videos.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-300">Cam / Gameplay Ratio</span>
                      <div className="flex items-center gap-1.5">
                        <CompactNumberInput
                          ariaLabel="Streamer split ratio"
                          value={splitRatio}
                          min={0.25}
                          max={0.75}
                          step={0.01}
                          displayScale={100}
                          decimals={0}
                          suffix="%"
                          onChange={(v) =>
                            onUpdateClip(activeClip.id, {
                              cropMode: 'split',
                              splitRatio: v,
                            })
                          }
                        />
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          / {Math.round((1 - splitRatio) * 100)}%
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label="Streamer split ratio"
                      min={0.25}
                      max={0.75}
                      step={0.01}
                      value={splitRatio}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, {
                          cropMode: 'split',
                          splitRatio: Number(e.target.value),
                        })
                      }
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Reference-Matched Static Hook Banner (Gaming Mode) */}
              <GamingHookBannerControls
                clip={activeClip}
                onUpdate={(patch) =>
                  onUpdateClip(activeClip.id, { gamingHookBanner: patch })
                }
              />

              {/* 1-Click Streamer Edit Templates */}
              <div className="space-y-2 pt-4 border-t border-[#262344]">
                <label className="block text-xs font-semibold text-slate-100">
                  Streamer Edit Templates
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      id: 'gta-rage',
                      title: 'Speed Viral GTA',
                      desc: 'Multi-Color + Flash + Busted',
                      patch: {
                        aspectRatio: '9:16' as AspectRatio,
                        cropMode: 'split' as CropMode,
                        splitRatio: 0.44,
                        splitDivider: false,
                        captionStyle: 'speed-viral' as CaptionStyle,
                        captionPosition: 'middle' as CaptionPosition,
                        captionX: undefined,
                        captionY: undefined,
                        captionAnimation: 'blur-slam' as CaptionAnimation,
                        colorGrade: 'speed-crisp' as ColorGrade,
                        sharpness: 65,
                        ccBrightness: 2,
                        ccContrast: 10,
                        ccSaturation: 12,
                        beatPulse: true,
                        impactShake: true,
                        impactFlash: true,
                        endingEffect: 'busted' as EndingEffect,
                        endingEmoji: '😂',
                      },
                    },
                    {
                      id: 'clutch',
                      title: 'Clutch Highlight',
                      desc: 'HDR + Beat Zoom + Wasted',
                      patch: {
                        aspectRatio: '9:16' as AspectRatio,
                        cropMode: 'split' as CropMode,
                        splitRatio: 0.38,
                        splitDivider: true,
                        captionStyle: 'hormozi' as CaptionStyle,
                        captionPosition: 'middle' as CaptionPosition,
                        captionX: undefined,
                        captionY: undefined,
                        captionAnimation: 'word-pop' as CaptionAnimation,
                        colorGrade: 'viral-hdr' as ColorGrade,
                        beatPulse: true,
                        impactShake: true,
                        impactFlash: false,
                        endingEffect: 'wasted' as EndingEffect,
                        endingEmoji: '💀',
                      },
                    },
                    {
                      id: 'podcast-react',
                      title: 'Clean React',
                      desc: 'Cinema + Seam Captions',
                      patch: {
                        aspectRatio: '9:16' as AspectRatio,
                        cropMode: 'split' as CropMode,
                        splitRatio: 0.48,
                        splitDivider: true,
                        captionStyle: 'reaction-pop' as CaptionStyle,
                        captionPosition: 'middle' as CaptionPosition,
                        captionX: undefined,
                        captionY: undefined,
                        captionAnimation: 'word-pop' as CaptionAnimation,
                        colorGrade: 'cinematic' as ColorGrade,
                        beatPulse: false,
                        impactShake: false,
                        impactFlash: false,
                        endingEffect: 'none' as EndingEffect,
                        endingEmoji: '',
                      },
                    },
                    {
                      id: 'tbc-cliffhanger',
                      title: 'Cliffhanger Cut',
                      desc: 'Gritty + To Be Cont.',
                      patch: {
                        aspectRatio: '9:16' as AspectRatio,
                        cropMode: 'split' as CropMode,
                        splitRatio: 0.42,
                        splitDivider: true,
                        captionStyle: 'reaction-pop' as CaptionStyle,
                        captionPosition: 'middle' as CaptionPosition,
                        captionX: undefined,
                        captionY: undefined,
                        captionAnimation: 'zoom-slam' as CaptionAnimation,
                        colorGrade: 'high-contrast' as ColorGrade,
                        beatPulse: true,
                        impactShake: false,
                        impactFlash: false,
                        endingEffect: 'tbc' as EndingEffect,
                        endingEmoji: '🤯',
                      },
                    },
                  ].map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        onUpdateClip(activeClip.id, tpl.patch);
                        if (activeClip.captions.length === 0) {
                          onSyncCaptions({ ...activeClip, ...tpl.patch }, activeSubtitleLang);
                        }
                      }}
                      className="ui-card-hover text-left rounded-lg border border-[#262344] bg-[#1B1833] hover:bg-violet-600 hover:border-violet-500 group/tpl p-2.5 transition-all cursor-pointer space-y-0.5"
                    >
                      <p className="text-xs font-semibold text-slate-100 group-hover/tpl:text-white leading-tight">
                        {tpl.title}
                      </p>
                      <p className="text-[10px] text-slate-400 group-hover/tpl:text-violet-100 leading-tight">
                        {tpl.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Streamer Color, Impact FX, Captions & Ending */}
              <div className="space-y-3.5 pt-4 border-t border-[#262344]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>Streamer FX &amp; Ending</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, {
                        captionStyle: 'speed-viral',
                        captionPosition: 'middle',
                        captionX: undefined,
                        captionY: undefined,
                        captionAnimation: 'blur-slam',
                      })
                    }
                    className="text-[11px] font-medium text-violet-300 hover:text-violet-200 underline cursor-pointer"
                  >
                    Center Seam Captions
                  </button>
                </div>

                {/* Color Grade & CC Presets */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-300">CC Preset</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, HIGH_QUALITY_CC_PATCH)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                          activeClip.colorGrade === 'ultra-4k' && (activeClip.sharpnessEdge ?? 0) >= 50
                            ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/50'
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
                          })
                        }
                        className="text-[10px] font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        Reset CC
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {COLOR_GRADE_PRESETS.filter(
                      (g) => g.id === 'ultra-4k' || g.id === 'studio-hd'
                    ).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { colorGrade: g.id })}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                          (activeClip.colorGrade || 'none') === g.id
                            ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/50 hover:text-white'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {COLOR_GRADE_PRESETS.filter(
                      (g) => g.id !== 'ultra-4k' && g.id !== 'studio-hd'
                    ).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { colorGrade: g.id })}
                        className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                          (activeClip.colorGrade || 'none') === g.id
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sharpness, Sharpness Edge & Fine CC Sliders */}
                <div className="space-y-2 rounded-lg border border-[#262344] bg-[#141226] p-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-300">Sharpness</span>
                      <CompactNumberInput
                        ariaLabel="Sharpness"
                        value={activeClip.sharpness ?? 0}
                        min={0}
                        max={100}
                        step={5}
                        decimals={0}
                        suffix="%"
                        onChange={(v) => onUpdateClip(activeClip.id, { sharpness: v })}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={activeClip.sharpness ?? 0}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { sharpness: Number(e.target.value) })
                      }
                      aria-label="Sharpness"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-300">Sharpness Edge</span>
                      <CompactNumberInput
                        ariaLabel="Sharpness Edge"
                        value={activeClip.sharpnessEdge ?? 0}
                        min={0}
                        max={100}
                        step={5}
                        decimals={0}
                        suffix="%"
                        onChange={(v) => onUpdateClip(activeClip.id, { sharpnessEdge: v })}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={activeClip.sharpnessEdge ?? 0}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { sharpnessEdge: Number(e.target.value) })
                      }
                      aria-label="Sharpness Edge"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400">Bright</span>
                        <CompactNumberInput
                          ariaLabel="CC Brightness"
                          value={activeClip.ccBrightness ?? 0}
                          min={-40}
                          max={40}
                          step={2}
                          decimals={0}
                          onChange={(v) => onUpdateClip(activeClip.id, { ccBrightness: v })}
                        />
                      </div>
                      <input
                        type="range"
                        min={-40}
                        max={40}
                        step={2}
                        value={activeClip.ccBrightness ?? 0}
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { ccBrightness: Number(e.target.value) })
                        }
                        aria-label="CC Brightness"
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400">Contrast</span>
                        <CompactNumberInput
                          ariaLabel="CC Contrast"
                          value={activeClip.ccContrast ?? 0}
                          min={-40}
                          max={40}
                          step={2}
                          decimals={0}
                          onChange={(v) => onUpdateClip(activeClip.id, { ccContrast: v })}
                        />
                      </div>
                      <input
                        type="range"
                        min={-40}
                        max={40}
                        step={2}
                        value={activeClip.ccContrast ?? 0}
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { ccContrast: Number(e.target.value) })
                        }
                        aria-label="CC Contrast"
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400">Color</span>
                        <CompactNumberInput
                          ariaLabel="CC Saturation"
                          value={activeClip.ccSaturation ?? 0}
                          min={-60}
                          max={60}
                          step={2}
                          decimals={0}
                          onChange={(v) => onUpdateClip(activeClip.id, { ccSaturation: v })}
                        />
                      </div>
                      <input
                        type="range"
                        min={-60}
                        max={60}
                        step={2}
                        value={activeClip.ccSaturation ?? 0}
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { ccSaturation: Number(e.target.value) })
                        }
                        aria-label="CC Saturation"
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* Motion Impact Toggles */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, { beatPulse: !activeClip.beatPulse })
                    }
                    className={`py-2 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                      activeClip.beatPulse
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                    }`}
                  >
                    Beat Zoom
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, { impactShake: !activeClip.impactShake })
                    }
                    className={`py-2 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                      activeClip.impactShake
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                    }`}
                  >
                    Impact Shake
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, { impactFlash: !activeClip.impactFlash })
                    }
                    className={`py-2 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                      activeClip.impactFlash
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                    }`}
                  >
                    Rage Flash
                  </button>
                </div>

                {activeClip.impactFlash && (
                  <div className="animate-ui-list grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'auto', label: 'Auto Gold/Red' },
                        { id: 'white', label: 'White Flash' },
                        { id: 'green', label: 'Green Flash' },
                        { id: 'red', label: 'Red Flash' },
                        { id: 'police', label: 'Police Strobe' },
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
                        className={`py-1.5 px-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer border whitespace-nowrap ${
                          (activeClip.impactFlashMode || 'auto') === fm.id
                            ? fm.id === 'green'
                              ? 'bg-emerald-600 text-white border-emerald-500'
                              : fm.id === 'red'
                              ? 'bg-red-600 text-white border-red-500'
                              : fm.id === 'police'
                              ? 'bg-blue-700 text-white border-blue-600'
                              : 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {fm.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Game / Streamer Tag */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="streamer-tag-input" className="text-xs font-medium text-slate-300">
                      Game / Stream Tag
                    </label>
                    {activeClip.pinnedTag && (
                      <button
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { pinnedTag: '' })}
                        className="text-[11px] text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    id="streamer-tag-input"
                    type="text"
                    maxLength={40}
                    value={activeClip.pinnedTag || ''}
                    onChange={(e) => onUpdateClip(activeClip.id, { pinnedTag: e.target.value })}
                    placeholder="e.g. GTA 6, VALORANT, LIVE CLIP"
                    className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {['GTA 6', 'VALORANT', 'CLUTCH', 'LIVE CLIP'].map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { pinnedTag: tag })}
                        className="ui-card-hover px-2 py-0.5 rounded bg-[#1B1833] border border-[#312C56] hover:bg-violet-600 hover:text-white hover:border-violet-500 text-[10px] font-medium text-slate-300 cursor-pointer transition-all"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Ending Stamp */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Ending Freeze Stamp
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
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
                        className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                          (activeClip.endingEffect || 'none') === ef.id
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {ef.label}
                      </button>
                    ))}
                  </div>

                  {activeClip.endingEffect && activeClip.endingEffect !== 'none' && (
                    <div className="space-y-2 pt-0.5">
                      {activeClip.endingEffect !== 'skull' && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400 shrink-0">Emoji</span>
                          <div className="flex items-center gap-1">
                            {['', '😂', '💀', '🔥', '🤯'].map((em) => (
                              <button
                                key={em || 'none'}
                                type="button"
                                onClick={() => onUpdateClip(activeClip.id, { endingEmoji: em })}
                                className={`px-2 py-1 rounded text-xs cursor-pointer border transition-all ${
                                  (activeClip.endingEmoji || '') === em
                                    ? 'bg-violet-600 border-violet-500 text-white font-semibold shadow-xs shadow-violet-950/60'
                                    : 'bg-[#1B1833] border-[#312C56] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                                }`}
                              >
                                {em || 'None'}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {activeClip.endingEffect === 'skull' && renderSkullPackControls(true)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'sfx' && (
            <div className="animate-ui-enter space-y-5">
              {/* Phonk Background Music Sync (joyful - chess · 0:46 -> 1:53) */}
              {(() => {
                const clipDur = Math.max(0.5, activeClip.endTime - activeClip.startTime);
                const musicOn = Boolean(
                  activeClip.backgroundMusicEnabled &&
                    activeClip.backgroundMusicTrack &&
                    activeClip.backgroundMusicTrack !== 'none'
                );
                const hitClipSec =
                  activeClip.endingEffect === 'skull'
                    ? (() => {
                        const t = getSkullEndingTiming(
                          clipDur,
                          activeClip.skullConfig?.freezeDurationSec
                        );
                        return t.active ? t.revealStartSec : undefined;
                      })()
                    : undefined;
                const plan = computeBackgroundMusicPlan(
                  clipDur,
                  'joyful-chess',
                  activeClip.backgroundMusicStartBoundSec ?? 46,
                  activeClip.backgroundMusicEndSec ?? 113,
                  hitClipSec
                );
                return (
                  <CollapsibleToolGroup
                    title="Phonk Music Sync"
                    summary={musicOn ? 'ON' : 'OFF'}
                    subtitle={
                      activeClip.endingEffect === 'skull'
                        ? 'joyful — chess (super slowed) · detected 1:50–1:53 drop locked to skull'
                        : 'joyful — chess (super slowed) · ends right at 1:53 drop'
                    }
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
                            backgroundMusicStartBoundSec:
                              activeClip.backgroundMusicStartBoundSec ?? 46,
                            backgroundMusicEndSec: activeClip.backgroundMusicEndSec ?? 113,
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer shrink-0 border transition-all ${
                          musicOn
                            ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] border-[#312C56] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {musicOn ? 'Music: ON' : 'Music: OFF'}
                      </button>
                    }
                  >
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {activeClip.endingEffect === 'skull'
                        ? 'joyful — chess (super slowed) · detected 1:50–1:53 drop locked to skull'
                        : 'joyful — chess (super slowed) · ends right at 1:53 drop'}
                    </p>

                    {musicOn && plan && (
                      <div className="space-y-2 pt-1 border-t border-[#262344]">
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-200 bg-[#0F0E1E] border border-[#262344] rounded-md px-2.5 py-1.5">
                          <span>
                            Track Slice: {formatMusicClock(plan.effectiveStartSec)} →{' '}
                            {formatMusicClock(plan.effectiveEndSec)}
                          </span>
                          <span className="text-slate-400">
                            {activeClip.endingEffect === 'skull'
                              ? `Drop: ${formatMusicClock(plan.hitTrackSec)}–1:53`
                              : 'Drop: 1:48–1:53'}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-slate-300">Music Volume</span>
                            <span className="font-mono text-slate-100 tabular-nums">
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
                              onUpdateClip(activeClip.id, {
                                backgroundMusicVolume: Number(e.target.value),
                              })
                            }
                            className="w-full accent-violet-500 cursor-pointer"
                          />
                        </div>
                      </div>
                    )}
                  </CollapsibleToolGroup>
                );
              })()}

              {/* Voiceover Audio AI Analyzer & Auto SFX */}
              <div
                id="tool-normal-sfx"
                data-tool-anchor="tool-normal-sfx"
                className={`space-y-3 rounded-xl transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-normal-sfx'
                    ? 'border border-violet-500 ring-2 ring-violet-500/30 p-2 -m-2 bg-[#141226]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                      <span>AI Voiceover SFX Analyzer</span>
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      Listens to voiceover tone, punchlines &amp; pauses to place matching SFX.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, { sfxEnabled: !activeClip.sfxEnabled })
                    }
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer shrink-0 border transition-all ${
                      activeClip.sfxEnabled
                        ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] border-[#312C56] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                    }`}
                  >
                    {activeClip.sfxEnabled ? 'SFX: ON' : 'SFX: OFF'}
                  </button>
                </div>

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
                      onClick={() => setSfxIntensity(mode.id)}
                      className={`py-1.5 px-2 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border transition-all ${
                        sfxIntensity === mode.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] border-[#312C56] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                {/* Single Master SFX Volume Slider */}
                <div className="rounded-lg border border-[#262344] bg-[#141226] px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                      <span>SFX Master Volume</span>
                    </span>
                    <div className="flex items-center gap-2">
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
                      {(activeClip.sfxVolume ?? 1) !== 1 && (
                        <button
                          type="button"
                          onClick={() => onUpdateClip(activeClip.id, { sfxVolume: 1 })}
                          className="text-[10px] text-violet-300 hover:text-violet-200 underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Master SFX volume"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={activeClip.sfxVolume ?? 1}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { sfxVolume: Number(e.target.value) })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </div>

                <button
                  type="button"
                  disabled={isGeneratingSfx}
                  onClick={handleAutoSfxWithFeedback}
                  className="ui-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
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

                {/* Placed SFX Cues with Voiceover Trigger Reasons */}
                {(activeClip.sfxCues?.length || 0) > 0 && (
                  <div className="animate-ui-list space-y-1.5 pt-3 border-t border-[#262344]">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-200">
                        Voiceover SFX Cues ({activeClip.sfxCues?.length || 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { sfxCues: [] })}
                        className="text-slate-400 hover:text-red-400 cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                      {(activeClip.sfxCues || []).map((cue) => (
                        <div
                          key={cue.id}
                          className="rounded-lg border border-[#262344] bg-[#141226] p-2 space-y-1.5"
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
                              className="flex-1 min-w-0 rounded border border-[#312C56] bg-[#0F0E1E] px-1.5 py-1 text-[11px] font-semibold text-slate-100 focus:outline-none focus:border-violet-500"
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
                              className="px-1.5 py-1 rounded bg-[#1B1833] border border-[#312C56] hover:border-violet-400/50 text-[10px] font-mono text-slate-200 tabular-nums cursor-pointer shrink-0"
                            >
                              {formatTimecode(cue.time, true)}
                            </button>
                            <button
                              type="button"
                              title="Remove SFX cue"
                              aria-label="Remove SFX cue"
                              onClick={() => removeSfxCue(cue.id)}
                              className="p-1 text-slate-400 hover:text-red-400 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>

                          {cue.reason && (
                            <p
                              className="text-[10px] text-slate-400 truncate"
                              title={cue.reason}
                            >
                              Trigger: {cue.reason}
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-slate-400">Nudge timing</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSfxCue(cue.id, {
                                    time: Number(
                                      Math.max(activeClip.startTime, cue.time - 0.15).toFixed(2)
                                    ),
                                  })
                                }
                                className="ui-btn-secondary border px-1.5 py-0.5 rounded font-mono cursor-pointer"
                              >
                                -0.15s
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSfxCue(cue.id, {
                                    time: Number(
                                      Math.min(activeClip.endTime - 0.1, cue.time + 0.15).toFixed(2)
                                    ),
                                  })
                                }
                                className="ui-btn-secondary border px-1.5 py-0.5 rounded font-mono cursor-pointer"
                              >
                                +0.15s
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-slate-400">Screen flash</span>
                            <div className="grid grid-cols-5 gap-1">
                              {(
                                [
                                  { id: 'none', label: 'None' },
                                  { id: 'white', label: 'White' },
                                  { id: 'green', label: 'Green' },
                                  { id: 'red', label: 'Red' },
                                  { id: 'police', label: 'Police' },
                                ] as Array<{ id: FlashColor; label: string }>
                              ).map((fc) => {
                                const activeFc = cue.flashColor || 'none';
                                return (
                                  <button
                                    key={fc.id}
                                    type="button"
                                    onClick={() => updateSfxCue(cue.id, { flashColor: fc.id })}
                                    className={`px-1.5 py-0.5 rounded font-semibold border cursor-pointer transition-all ${
                                      activeFc === fc.id
                                        ? fc.id === 'green'
                                          ? 'bg-emerald-600 text-white border-emerald-500'
                                          : fc.id === 'red'
                                          ? 'bg-red-600 text-white border-red-500'
                                          : fc.id === 'police'
                                          ? 'bg-blue-700 text-white border-blue-600'
                                          : 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                        : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                                    }`}
                                  >
                                    {fc.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quick Flash + Sound Combos (Add at Playhead) */}
                <div className="space-y-1.5 pt-3 border-t border-[#262344]">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-200">Flash + Sound Combos</span>
                    <span className="text-[10px] text-slate-400">Drops at playhead</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => addSfxAtPlayhead('ding', 'green')}
                      className="ui-card-hover flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-[11px] font-semibold transition-all cursor-pointer"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      <span className="truncate">Green + Ding</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addSfxAtPlayhead('boom', 'red')}
                      className="ui-card-hover flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-200 text-[11px] font-semibold transition-all cursor-pointer"
                    >
                      <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
                      <span className="truncate">Red + Boom</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addSfxAtPlayhead('bone-crack', 'red')}
                      className="ui-card-hover flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-200 text-[11px] font-semibold transition-all cursor-pointer"
                    >
                      <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
                      <span className="truncate">Red + Crack</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addSfxAtPlayhead('core', 'red')}
                      className="ui-card-hover flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-200 text-[11px] font-semibold transition-all cursor-pointer"
                    >
                      <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
                      <span className="truncate">Red + Core</span>
                    </button>
                  </div>
                </div>

                {/* Quick Drop & Audition Soundboard */}
                <div className="space-y-2 pt-3 border-t border-[#262344]">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Soundboard (add at playhead)</span>
                    <span className="font-mono tabular-nums">{SFX_CATALOG.length} sounds</span>
                  </div>
                  <div className="relative">
                    <Search className="w-3 h-3 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      type="text"
                      value={sfxSearch}
                      onChange={(e) => setSfxSearch(e.target.value)}
                      placeholder="Filter sounds (e.g. undertaker, choir, explosion)..."
                      className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] pl-7 pr-2.5 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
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
                        className="flex items-center rounded-lg border border-[#262344] bg-[#1B1833] overflow-hidden hover:border-violet-400/50 transition-colors"
                      >
                        <button
                          type="button"
                          title={`Preview ${sfx.label}`}
                          aria-label={`Preview ${sfx.label}`}
                          onClick={() => previewSfx(sfx.id)}
                          className="p-1.5 text-violet-300 hover:bg-violet-600 hover:text-white border-r border-[#262344] cursor-pointer shrink-0 transition-colors"
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => addSfxAtPlayhead(sfx.id)}
                          title={`${sfx.label} — ${sfx.vibe}`}
                          className="flex-1 text-left px-2 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-[#252145] truncate cursor-pointer transition-colors"
                        >
                          + {sfx.label}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* AI Auto Subtitles */}
              <div className="pt-4 border-t border-[#262344] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>AI Auto Subtitles</span>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      ({activeClip.captions.length})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={toggleCaptionsEnabled}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer border transition-all ${
                      activeClip.captionStyle !== 'none'
                        ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] border-[#312C56] text-slate-300 hover:border-violet-400/50'
                    }`}
                  >
                    {activeClip.captionStyle !== 'none' ? 'Captions: ON' : 'Captions: OFF'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'en', label: 'English' },
                      { id: 'hinglish', label: 'Hinglish' },
                      { id: 'hi', label: 'Hindi' },
                      { id: 'es', label: 'Spanish' },
                    ] as Array<{ id: SubtitleLanguage; label: string }>
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        setSubtitleLang(lang.id);
                        onUpdateClip(activeClip.id, { subtitleLanguage: lang.id });
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border transition-all ${
                        activeSubtitleLang === lang.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] border-[#312C56] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={isSyncingCaptions}
                  onClick={() => handleSyncCaptions()}
                  className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>
                    {isSyncingCaptions
                      ? 'Generating AI Subtitles...'
                      : activeClip.captions.length > 0
                      ? 'Regenerate AI Subtitles'
                      : 'Generate AI Subtitles'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {inspectorTab === 'ai' && (
            <div className="animate-ui-enter space-y-5">
              {aiMode === 'offline' && (
                <div className="rounded-lg border border-[#262344] bg-[#141226] px-3 py-2.5 text-[11px] text-slate-300 space-y-1.5">
                  <p className="leading-snug">
                    <span className="font-semibold text-slate-100">Offline Mode Active:</span>{' '}
                    Auto-Edit styles, Smart Trim, Hook Rewriter, Captions, On-Screen Text, and
                    Auto SFX run locally without AI APIs. Custom prompt editing requires Normal or
                    Pro mode.
                  </p>
                  {onAiModeChange && (
                    <button
                      type="button"
                      onClick={() => onAiModeChange('normal')}
                      className="ui-btn-secondary border px-2 py-1 rounded text-[10px] font-semibold cursor-pointer"
                    >
                      Switch to Normal Mode
                    </button>
                  )}
                </div>
              )}
              {/* AI Auto Edit Studio */}
              {onAutoEditClip && (
                <div
                  id="tool-ai-auto-edit"
                  data-tool-anchor="tool-ai-auto-edit"
                  className={`rounded-xl border bg-[#141226] p-3 space-y-3 transition-all duration-150 ${
                    highlightedToolAnchor === 'tool-ai-auto-edit'
                      ? 'border-violet-500 ring-2 ring-violet-500/30'
                      : 'border-[#262344]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                      <h3 className="text-xs font-semibold text-slate-100">AI Auto Edit Studio</h3>
                    </div>
                    {activeClip.aiEditDecisions && activeClip.aiEditDecisions.length > 0 && (
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {activeClip.aiEditDecisions.filter((d) => d.enabled !== false).length} decisions
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {AI_EDIT_STYLES.map((styleMeta) => {
                      const active = selectedAutoEditStyle === styleMeta.id;
                      return (
                        <button
                          key={styleMeta.id}
                          type="button"
                          onClick={() => {
                            setSelectedAutoEditStyle(styleMeta.id);
                            if (styleMeta.id === 'phonk-skull') {
                              const nextPatch: Partial<ClipCandidate> = {
                                skullFraming:
                                  activeClip.skullFraming ||
                                  (activeClip.cropMode === 'split' ? 'split' : 'auto'),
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
                                nextPatch.backgroundMusicVolume =
                                  activeClip.backgroundMusicVolume ?? 0.42;
                                nextPatch.backgroundMusicStartBoundSec = 46;
                                nextPatch.backgroundMusicEndSec = 113;
                              }
                              onUpdateClip(activeClip.id, nextPatch);
                            }
                          }}
                          className={`ui-card-hover w-full text-left rounded-lg border p-2.5 transition-all cursor-pointer ${
                            active
                              ? 'bg-violet-600 border-violet-500 text-white shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] border-[#312C56] text-slate-100 hover:border-violet-400/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{styleMeta.label}</span>
                            {activeClip.aiEditStyle === styleMeta.id && (
                              <span
                                className={`text-[10px] font-mono ${
                                  active ? 'text-violet-200' : 'text-emerald-400'
                                }`}
                              >
                                Applied
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-[11px] mt-1 leading-snug ${
                              active ? 'text-violet-100' : 'text-slate-400'
                            }`}
                          >
                            {styleMeta.summary}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {(selectedAutoEditStyle === 'phonk-skull' ||
                    activeClip.aiEditStyle === 'phonk-skull' ||
                    activeClip.endingEffect === 'skull') && (
                    <div className="animate-ui-list space-y-2">
                      <div className="rounded-lg border border-[#262344] bg-[#0F0E1E] p-2.5 space-y-2">
                        <span className="block text-[10px] font-medium text-slate-400">
                          Skull Edit Framing
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'auto', label: 'Auto' },
                              { id: 'split', label: 'Split Screen' },
                              { id: 'fill', label: 'Full Screen' },
                            ] as Array<{ id: SkullFramingMode; label: string }>
                          ).map((fr) => {
                            const curFr = activeClip.skullFraming || 'auto';
                            return (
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
                                className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer whitespace-nowrap transition-all ${
                                  curFr === fr.id
                                    ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                    : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                                }`}
                              >
                                {fr.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {renderSkullPackControls(false)}
                    </div>
                  )}

                  {(selectedAutoEditStyle === 'phonk-skull' ||
                    activeClip.aiEditStyle === 'phonk-skull' ||
                    activeClip.backgroundMusicEnabled) &&
                    (() => {
                      const clipDur = Math.max(0.5, activeClip.endTime - activeClip.startTime);
                      const musicOn = Boolean(
                        activeClip.backgroundMusicEnabled &&
                          activeClip.backgroundMusicTrack === 'joyful-chess'
                      );
                      const hitClipSec =
                        activeClip.endingEffect === 'skull'
                          ? (() => {
                              const t = getSkullEndingTiming(
                                clipDur,
                                activeClip.skullConfig?.freezeDurationSec
                              );
                              return t.active ? t.revealStartSec : undefined;
                            })()
                          : undefined;
                      const plan = computeBackgroundMusicPlan(
                        clipDur,
                        'joyful-chess',
                        activeClip.backgroundMusicStartBoundSec ?? 46,
                        activeClip.backgroundMusicEndSec ?? 113,
                        hitClipSec
                      );
                      return (
                        <div className="rounded-lg border border-[#262344] bg-[#0F0E1E] p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Music className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                              <span className="text-[11px] font-semibold text-slate-100 truncate">
                                Chess Phonk (0:46–1:53 Hit)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, {
                                  backgroundMusicEnabled: !musicOn,
                                  backgroundMusicTrack: !musicOn ? 'joyful-chess' : 'none',
                                  backgroundMusicVolume: activeClip.backgroundMusicVolume ?? 0.42,
                                  backgroundMusicStartBoundSec: 46,
                                  backgroundMusicEndSec: 113,
                                })
                              }
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer shrink-0 transition-all ${
                                musicOn
                                  ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                  : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50'
                              }`}
                            >
                              {musicOn ? 'Music ON' : 'Music OFF'}
                            </button>
                          </div>
                          {musicOn && plan && (
                            <>
                              <p className="text-[10px] font-mono text-slate-400">
                                Plays {formatMusicClock(plan.effectiveStartSec)} →{' '}
                                {formatMusicClock(plan.effectiveEndSec)} (calm buildup, 1:50–1:53
                                drop locked to skull)
                              </p>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-slate-400 shrink-0">Vol</span>
                                <input
                                  type="range"
                                  aria-label="Phonk music volume"
                                  min={0.05}
                                  max={1}
                                  step={0.02}
                                  value={activeClip.backgroundMusicVolume ?? 0.42}
                                  onChange={(e) =>
                                    onUpdateClip(activeClip.id, {
                                      backgroundMusicVolume: Number(e.target.value),
                                    })
                                  }
                                  className="w-full accent-violet-500 cursor-pointer"
                                />
                                <span className="text-[10px] font-mono text-slate-200 tabular-nums shrink-0">
                                  {Math.round((activeClip.backgroundMusicVolume ?? 0.42) * 100)}%
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()}

                  <button
                    type="button"
                    disabled={isRunningAutoEdit}
                    onClick={() => handleRunAutoEdit()}
                    className="ui-btn-primary w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isRunningAutoEdit
                        ? 'Analyzing Video, Audio & Building Edit...'
                        : 'Run AI Auto-Edit'}
                    </span>
                  </button>

                  {autoEditStatusNote && (
                    <p className="animate-ui-list text-[11px] text-slate-200 bg-[#0F0E1E] border border-[#262344] rounded-lg px-2.5 py-2 leading-snug">
                      {autoEditStatusNote}
                    </p>
                  )}

                  {activeClip.aiVideoUnderstanding && (
                    <div className="animate-ui-list rounded-lg border border-[#262344] bg-[#0F0E1E] p-2.5 space-y-1.5 text-[11px]">
                      <p className="font-medium text-slate-100 leading-snug">
                        {activeClip.aiVideoUnderstanding.summary}
                      </p>
                      <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-slate-400 tabular-nums pt-0.5">
                        <span>
                          Facecam: {activeClip.aiVideoUnderstanding.hasFacecam ? 'Yes' : 'No'}
                        </span>
                        <span>Scenes: {activeClip.aiVideoUnderstanding.scenes?.length || 0}</span>
                        <span>
                          Audio Peaks: {activeClip.aiVideoUnderstanding.audioPeaks?.length || 0}
                        </span>
                        <span>
                          Reactions: {activeClip.aiVideoUnderstanding.reactions?.length || 0}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quick 2-Second Hook Detector Shortcut */}
              <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Zap
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeHookTone.isPriority ? 'text-emerald-400' : 'text-violet-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      2-Second Hook Detector
                    </span>
                  </div>
                  <span className={`text-xs font-mono font-bold tabular-nums ${activeHookTone.textClass}`}>
                    {activeHookScore}/100
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="truncate">
                    {activeClip.hookType || activeClip.category} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatTimecode(activeHookWindow.hookTimestampStart, true)}–
                      {formatTimecode(activeHookWindow.hookTimestampEnd, true)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectorTab('score')}
                    className="text-violet-300 hover:text-violet-200 font-semibold shrink-0 cursor-pointer"
                  >
                    Open Report
                  </button>
                </div>
              </div>

              {videoMode === 'streamer' && (
                <div className="flex items-center justify-between rounded-lg border border-[#262344] bg-[#141226] px-3 py-2">
                  <div>
                    <p className="text-[11px] text-slate-400">Virality Potential</p>
                    <p className={`text-xs font-semibold ${scoreTone.textClass}`}>{scoreTone.label}</p>
                  </div>
                  <span className="text-xl font-mono font-bold text-slate-100 tabular-nums">
                    {activeClip.viralityScore}
                    <span className="text-xs text-slate-400 font-normal">/100</span>
                  </span>
                </div>
              )}
              {/* Quick 1-Click AI Actions */}
              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-slate-300">
                  One-Click AI Enhancers
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={isAiTrimming}
                    onClick={handleAiSmartTrim}
                    className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Scissors className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>{isAiTrimming ? 'Trimming Silence...' : 'AI Smart Trim Dead Air'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isAiEditing}
                    onClick={() => handleAiEditAction('polish')}
                    className="ui-btn-primary w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isAiEditing ? 'Polishing Clip...' : 'AI Auto-Style & Highlight Words'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={applyViralReactionPreset}
                    className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    <Columns2 className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>Viral Reaction Split (HDR + Pop + Busted)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSyncingCaptions}
                    onClick={() => handleSyncCaptions()}
                    className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>
                      {isSyncingCaptions ? 'Aligning Subtitles...' : 'Generate / Re-Sync AI Auto Subtitles'}
                    </span>
                  </button>
                </div>

                {aiTrimNote && (
                  <p className="animate-ui-list text-[11px] text-slate-200 bg-[#141226] border border-[#262344] rounded-lg px-2.5 py-2">
                    {aiTrimNote}
                  </p>
                )}
                {aiEditNote && (
                  <p className="animate-ui-list text-[11px] text-slate-100 bg-[#141226] border border-violet-500/40 rounded-lg px-2.5 py-2">
                    {aiEditNote}
                  </p>
                )}
              </div>

              {/* Custom AI Clip Editor */}
              <div className="space-y-2.5 pt-4 border-t border-[#262344]">
                <label htmlFor="ai-edit-prompt" className="block text-xs font-medium text-slate-300">
                  Ask AI to Edit This Clip
                </label>
                <textarea
                  id="ai-edit-prompt"
                  rows={2}
                  value={aiEditPrompt}
                  onChange={(e) => setAiEditPrompt(e.target.value)}
                  placeholder="e.g. Switch to single-word amber captions, center frame, and add a bold question hook"
                  className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 resize-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Reaction split with HDR pop & busted ending',
                    'Single-word Hormozi captions',
                    'Clean white box + hook banner',
                    'Square 1:1 with karaoke captions',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={isAiEditing}
                      onClick={() => handleAiEditAction('custom', preset)}
                      className="ui-card-hover px-2.5 py-1 rounded-md border border-[#312C56] bg-[#1B1833] hover:border-violet-400/50 hover:text-white text-[11px] text-slate-300 cursor-pointer transition-all"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={isAiEditing || !aiEditPrompt.trim()}
                  onClick={() => handleAiEditAction('custom')}
                  className="ui-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isAiEditing ? 'Applying AI Edits...' : 'Apply Custom AI Edit'}</span>
                </button>
              </div>

              {/* AI Hook & Title Rewriter */}
              <div className="space-y-2.5 pt-4 border-t border-[#262344]">
                <label className="block text-xs font-medium text-slate-300">
                  AI Viral Title &amp; Hook Rewriter
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'viral', label: 'Viral' },
                      { id: 'curiosity', label: 'Curiosity' },
                      { id: 'bold', label: 'Bold' },
                      { id: 'educational', label: 'How-To' },
                    ] as Array<{ id: AiRewriteTone; label: string }>
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAiRewriteTone(t.id)}
                      className={`py-1.5 px-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border transition-all ${
                        aiRewriteTone === t.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={isAiRewriting}
                  onClick={handleAiRewrite}
                  className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>
                    {isAiRewriting ? 'Generating Rewrites...' : 'Generate 3 Hook Variations'}
                  </span>
                </button>

                {aiRewriteOptions.length > 0 && (
                  <div className="animate-ui-list space-y-2">
                    {aiRewriteOptions.map((opt, idx) => {
                      const effectiveOnScreen = pickFullOnScreenText(
                        opt.onScreenBanner,
                        opt.title,
                        opt.hook
                      );
                      return (
                        <div
                          key={idx}
                          className="rounded-lg border border-[#262344] bg-[#141226] p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                            <span>{opt.angle}</span>
                            <span>Option {idx + 1}</span>
                          </div>
                          <p className="text-xs font-semibold text-slate-100 leading-snug">
                            {opt.title}
                          </p>
                          <p className="text-[11px] text-slate-200 leading-snug bg-[#0F0E1E] border border-[#262344] rounded px-2 py-1">
                            <span className="font-semibold text-violet-300 uppercase text-[9px] mr-1">
                              On-Screen:
                            </span>
                            {effectiveOnScreen}
                          </p>
                          <p className="text-[11px] text-slate-400 leading-snug">{opt.hook}</p>
                          <div className="flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, { title: opt.title, hook: opt.hook })
                              }
                              className="ui-btn-secondary border flex-1 py-1.5 px-2 rounded text-[11px] font-medium cursor-pointer"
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
                                  ...(typeof activeClip.onScreenTextSize === 'number'
                                    ? {}
                                    : { onScreenTextSize: 1.15 }),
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
                              className="ui-btn-primary flex-1 py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer"
                            >
                              + Hook Banner
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          {inspectorTab === 'framing' && (
            <div className="animate-ui-enter space-y-3.5">
              {/* Card: Aspect Ratio & Reframe Mode */}
              <div
                id="tool-normal-framing"
                data-tool-anchor="tool-normal-framing"
                className={`rounded-xl border bg-[#141226] p-3 space-y-3 transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-normal-framing'
                    ? 'border-violet-500 ring-2 ring-violet-500/30'
                    : 'border-[#262344]'
                }`}
              >
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-100">Aspect Ratio</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {aspectChoices.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { aspectRatio: opt.id })}
                        className={`py-1.5 rounded-lg text-xs font-mono font-medium transition-all cursor-pointer border ${
                          activeClip.aspectRatio === opt.id
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-[#262344]">
                  <label className="block text-xs font-semibold text-slate-100">Reframe Mode</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {cropChoices.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (opt.id === 'split') {
                            onUpdateClip(activeClip.id, {
                              cropMode: 'split',
                              splitSource: activeClip.splitSource || 'self',
                              splitRatio: activeClip.splitRatio ?? 0.42,
                              splitDivider: activeClip.splitDivider ?? true,
                              splitTopCrop: activeClip.splitTopCrop || { x: 0.5, y: 0.25, zoom: 1 },
                              splitBottomCrop: activeClip.splitBottomCrop || { x: 0.5, y: 0.72, zoom: 1 },
                            });
                          } else if (opt.id === 'fit') {
                            const curZoom = Number(activeClip.videoZoom ?? 1);
                            onUpdateClip(
                              activeClip.id,
                              curZoom > 1.02
                                ? { cropMode: 'fit', videoZoom: 1, focusX: 0.5, focusY: 0.5 }
                                : { cropMode: 'fit' }
                            );
                          } else {
                            onUpdateClip(activeClip.id, { cropMode: opt.id });
                          }
                        }}
                        className={`py-1.5 px-1.5 rounded-lg text-[11px] sm:text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                          activeClip.cropMode === opt.id
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Card: Full Video Zoom & Framing Adjustment (Fill & Fit modes) */}
              {activeClip.cropMode !== 'split' && (() => {
                const vidZoom = Number(activeClip.videoZoom ?? 1);
                const focusY = Number(activeClip.focusY ?? 0.5);
                const isModified =
                  Math.abs(vidZoom - 1) > 0.01 ||
                  Math.abs(activeClip.focusX - 0.5) > 0.01 ||
                  Math.abs(focusY - 0.5) > 0.01;
                return (
                  <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">
                        Video Zoom &amp; Framing
                      </span>
                      {isModified && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateClip(activeClip.id, {
                              videoZoom: 1,
                              focusX: 0.5,
                              focusY: 0.5,
                            })
                          }
                          className="text-[11px] font-semibold text-violet-300 hover:text-violet-200 underline cursor-pointer whitespace-nowrap"
                        >
                          Reset All
                        </button>
                      )}
                    </div>

                    {/* Whole Video Visibility Presets */}
                    <div className="rounded-lg border border-[#262344] bg-[#0F0E1E] p-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-300">
                          Whole Video Visible (Uncropped)
                        </span>
                        <span className="text-[10px] text-slate-400">Full width &amp; height</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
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
                          className={`py-1.5 px-2 rounded-md text-[11px] font-medium border transition-all whitespace-nowrap cursor-pointer ${
                            activeClip.cropMode === 'fit' && Math.abs(vidZoom - 1) <= 0.02
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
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
                          className={`py-1.5 px-2 rounded-md text-[11px] font-medium border transition-all whitespace-nowrap cursor-pointer ${
                            activeClip.cropMode === 'fill' && vidZoom <= 0.82
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          Black Frame (0.8x)
                        </button>
                      </div>
                    </div>

                    {/* Full Zoom Slider + Quick Multipliers */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-300">Zoom Level</span>
                        <div className="flex items-center gap-1.5">
                          <CompactNumberInput
                            ariaLabel="Zoom level"
                            value={vidZoom}
                            min={0.5}
                            max={3}
                            step={0.02}
                            decimals={2}
                            suffix="x"
                            onChange={(v) => onUpdateClip(activeClip.id, { videoZoom: v })}
                          />
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            ({Math.round(vidZoom * 100)}%)
                          </span>
                        </div>
                      </div>
                      <input
                        id="video-zoom-slider"
                        type="range"
                        min={0.5}
                        max={3}
                        step={0.02}
                        value={vidZoom}
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { videoZoom: Number(e.target.value) })
                        }
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                      <div className="grid grid-cols-5 gap-1 text-[10px] font-mono">
                        {[0.8, 1, 1.25, 1.5, 2].map((zOpt) => (
                          <button
                            key={zOpt}
                            type="button"
                            onClick={() => onUpdateClip(activeClip.id, { videoZoom: zOpt })}
                            className={`py-1 rounded border cursor-pointer transition-all whitespace-nowrap ${
                              Math.abs(vidZoom - zOpt) < 0.015
                                ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] border-[#312C56] hover:border-violet-400/50 text-slate-300 hover:text-slate-100'
                            }`}
                          >
                            {zOpt === 0.8 ? 'Full' : zOpt === 1 ? '1.0x' : `${zOpt}x`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Horizontal Focus X */}
                    <div className="space-y-1.5 pt-2 border-t border-[#262344]">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-300">Horizontal Focus (Pan X)</span>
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
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { focusX: Number(e.target.value) })
                        }
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        {[
                          { label: 'Left', val: 0.2 },
                          { label: 'Center', val: 0.5 },
                          { label: 'Right', val: 0.8 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => onUpdateClip(activeClip.id, { focusX: preset.val })}
                            className={`py-1 rounded border cursor-pointer transition-all ${
                              Math.abs(activeClip.focusX - preset.val) < 0.02
                                ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] border-[#312C56] hover:border-violet-400/50 text-slate-300 hover:text-slate-100'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Vertical Focus Y */}
                    <div className="space-y-1.5 pt-2 border-t border-[#262344]">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-300">Vertical Focus (Pan Y)</span>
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
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { focusY: Number(e.target.value) })
                        }
                        className="w-full accent-violet-500 cursor-pointer"
                      />
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        {[
                          { label: 'Top', val: 0.2 },
                          { label: 'Center', val: 0.5 },
                          { label: 'Bottom', val: 0.8 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => onUpdateClip(activeClip.id, { focusY: preset.val })}
                            className={`py-1 rounded border cursor-pointer transition-all ${
                              Math.abs(focusY - preset.val) < 0.02
                                ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] border-[#312C56] hover:border-violet-400/50 text-slate-300 hover:text-slate-100'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Split-Screen Framing Controls */}
              {activeClip.cropMode === 'split' && (
                <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">Split-Screen Framing</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleTurnOffSplitScreen}
                        className="ui-btn-secondary border inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <span>Split Screen Off</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateClip(activeClip.id, {
                            splitTopCrop: bottomCrop,
                            splitBottomCrop: topCrop,
                          })
                        }
                        className="ui-btn-secondary border inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                        <span>Swap Panes</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCropModalTarget('top')}
                    className="ui-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Crop &amp; Select Facecam Area Visually</span>
                  </button>

                  {/* Split Source Toggle */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-slate-400">
                      Bottom Video Source
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'self', label: 'Same Video (Dual Crop)' },
                          { id: 'project', label: '2nd Library Video' },
                        ] as Array<{ id: 'self' | 'project'; label: string }>
                      ).map((srcOpt) => {
                        const isSelected = (activeClip.splitSource || 'self') === srcOpt.id;
                        return (
                          <button
                            key={srcOpt.id}
                            type="button"
                            onClick={() =>
                              onUpdateClip(activeClip.id, {
                                splitSource: srcOpt.id,
                                splitSecondaryProjectId:
                                  srcOpt.id === 'project'
                                    ? activeClip.splitSecondaryProjectId ||
                                      otherLibraryProjects[0]?.id
                                    : activeClip.splitSecondaryProjectId,
                              })
                            }
                            className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                              isSelected
                                ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] text-slate-300 border-[#312C56] hover:border-violet-400/50 hover:text-slate-100'
                            }`}
                          >
                            {srcOpt.label}
                          </button>
                        );
                      })}
                    </div>

                    {activeClip.splitSource === 'project' && (
                      <div className="pt-1">
                        {otherLibraryProjects.length > 0 ? (
                          <select
                            aria-label="Secondary library video for bottom pane"
                            value={
                              activeClip.splitSecondaryProjectId || otherLibraryProjects[0]?.id || ''
                            }
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, {
                                splitSecondaryProjectId: e.target.value,
                              })
                            }
                            className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                          >
                            {otherLibraryProjects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.originalName} ({formatDurationLabel(p.duration)})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/35 rounded-lg px-2.5 py-1.5">
                            Upload a second video in your Library to stack two different videos.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Top Cam Quick Presets */}
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-slate-400">
                      Top Cam Preset
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: 'Top Half', cfg: { x: 0.5, y: 0.25, zoom: 1 } },
                        { label: 'Bottom-Left Cam', cfg: { x: 0.16, y: 0.78, zoom: 2.4 } },
                        { label: 'Top-Left Cam', cfg: { x: 0.16, y: 0.22, zoom: 2.4 } },
                        { label: 'Top-Right Cam', cfg: { x: 0.84, y: 0.22, zoom: 2.4 } },
                        { label: 'Bottom-Right Cam', cfg: { x: 0.84, y: 0.78, zoom: 2.4 } },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => onUpdateClip(activeClip.id, { splitTopCrop: p.cfg })}
                          className="ui-card-hover px-2 py-1 rounded bg-[#1B1833] border border-[#312C56] hover:border-violet-400/50 hover:text-white text-[11px] text-slate-300 font-medium cursor-pointer whitespace-nowrap transition-all"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Split Ratio + Divider Toggle */}
                  <div className="space-y-1.5 pt-2 border-t border-[#262344]">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-300">Split Ratio (Top / Bottom)</span>
                      <div className="flex items-center gap-1.5">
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
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          / {Math.round((1 - splitRatio) * 100)}%
                        </span>
                      </div>
                    </div>
                    <input
                      id="split-ratio-slider"
                      type="range"
                      min={0.25}
                      max={0.75}
                      step={0.01}
                      value={splitRatio}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { splitRatio: Number(e.target.value) })
                      }
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] font-medium text-slate-300">
                        Sleek Divider Line
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeClip.splitDivider !== false}
                        onClick={() =>
                          onUpdateClip(activeClip.id, {
                            splitDivider: !(activeClip.splitDivider !== false),
                          })
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
                          activeClip.splitDivider !== false
                            ? 'bg-violet-600 border-violet-500'
                            : 'bg-slate-700 border-slate-600'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full transition-transform mt-[1px] bg-white shadow-xs ${
                            activeClip.splitDivider !== false ? 'translate-x-4' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Top Cam Fine Sliders */}
                  <div className="space-y-2 pt-2 border-t border-[#262344]">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-100">
                      <span>Top Cam Crop</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-400">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span>Pan X</span>
                          <CompactNumberInput
                            ariaLabel="Top cam Pan X"
                            value={topCrop.x}
                            min={0}
                            max={1}
                            step={0.01}
                            displayScale={100}
                            decimals={0}
                            suffix="%"
                            onChange={(v) =>
                              onUpdateClip(activeClip.id, {
                                splitTopCrop: { ...topCrop, x: v },
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={topCrop.x}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              splitTopCrop: { ...topCrop, x: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span>Pan Y</span>
                          <CompactNumberInput
                            ariaLabel="Top cam Pan Y"
                            value={topCrop.y}
                            min={0}
                            max={1}
                            step={0.01}
                            displayScale={100}
                            decimals={0}
                            suffix="%"
                            onChange={(v) =>
                              onUpdateClip(activeClip.id, {
                                splitTopCrop: { ...topCrop, y: v },
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={topCrop.y}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              splitTopCrop: { ...topCrop, y: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span>Zoom</span>
                          <CompactNumberInput
                            ariaLabel="Top cam Zoom"
                            value={topCrop.zoom}
                            min={1}
                            max={6}
                            step={0.05}
                            decimals={2}
                            suffix="x"
                            onChange={(v) =>
                              onUpdateClip(activeClip.id, {
                                splitTopCrop: { ...topCrop, zoom: v },
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={6}
                          step={0.05}
                          value={topCrop.zoom}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              splitTopCrop: { ...topCrop, zoom: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bottom View Fine Sliders */}
                  <div className="space-y-2 pt-2 border-t border-[#262344]">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-100">
                      <span>Bottom View Crop</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-400">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span>Pan X</span>
                          <CompactNumberInput
                            ariaLabel="Bottom view Pan X"
                            value={bottomCrop.x}
                            min={0}
                            max={1}
                            step={0.01}
                            displayScale={100}
                            decimals={0}
                            suffix="%"
                            onChange={(v) =>
                              onUpdateClip(activeClip.id, {
                                splitBottomCrop: { ...bottomCrop, x: v },
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={bottomCrop.x}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              splitBottomCrop: { ...bottomCrop, x: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span>Pan Y</span>
                          <CompactNumberInput
                            ariaLabel="Bottom view Pan Y"
                            value={bottomCrop.y}
                            min={0}
                            max={1}
                            step={0.01}
                            displayScale={100}
                            decimals={0}
                            suffix="%"
                            onChange={(v) =>
                              onUpdateClip(activeClip.id, {
                                splitBottomCrop: { ...bottomCrop, y: v },
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={bottomCrop.y}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              splitBottomCrop: { ...bottomCrop, y: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span>Zoom</span>
                          <CompactNumberInput
                            ariaLabel="Bottom view Zoom"
                            value={bottomCrop.zoom}
                            min={1}
                            max={6}
                            step={0.05}
                            decimals={2}
                            suffix="x"
                            onChange={(v) =>
                              onUpdateClip(activeClip.id, {
                                splitBottomCrop: { ...bottomCrop, zoom: v },
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={6}
                          step={0.05}
                          value={bottomCrop.zoom}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              splitBottomCrop: { ...bottomCrop, zoom: Number(e.target.value) },
                            })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Card: Kinetic Caption Style, Layout & Animation */}
              <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-3">
              {/* Caption Style Presets */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-100">Kinetic Caption Style</label>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectNewColorCombosMix}
                      className={`flex-1 py-2 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer border flex items-center justify-center gap-2 ${
                        isNewColorCombosActive
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white font-semibold'
                      }`}
                    >
                      <span className="inline-flex items-center -space-x-1 shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FDE047]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#86EFAC]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FF6B6B]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FFA94D]" />
                      </span>
                      <span>New 5-Color Glow Subtitles</span>
                    </button>
                    {(isNewColorCombosActive || isCinematicGlowMixActive) && (
                      <button
                        type="button"
                        onClick={shuffleCinematicGlowColors}
                        className="ui-btn-secondary border py-2 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        New Colors
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={selectCinematicGlowMixAll}
                    className={`w-full py-2 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer border flex items-center justify-center gap-2 ${
                      isCinematicGlowMixActive
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white font-semibold'
                    }`}
                  >
                    <span className="inline-flex items-center -space-x-1 shrink-0">
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#6EE7B7]" />
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#A855F7]" />
                    </span>
                    <span>Mix 3 Cinematic Glow Subtitles</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {captionStyleChoices.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onUpdateClip(activeClip.id, { captionStyle: st.id })}
                      className={`py-2 px-3 rounded-lg text-xs font-medium text-left transition-all cursor-pointer border ${
                        activeClip.captionStyle === st.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Word / Phrase Controller (Phrase Max Words vs Single Word) */}
              {activeClip.captionStyle !== 'none' && (
                <WordPhraseController
                  clip={activeClip}
                  onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
                  compact
                />
              )}

              {/* Subtitle Animation */}
              {activeClip.captionStyle !== 'none' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-200">
                    Subtitle Animation
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {captionAnimationChoices.map((anim) => {
                      const currentAnim = activeClip.captionAnimation || 'word-pop';
                      const isSel =
                        anim.id === 'cinematic-glow'
                          ? currentAnim === 'cinematic-glow' &&
                            !isCinematicGlowMixActive &&
                            !isNewColorCombosActive
                          : currentAnim === anim.id;
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() => selectCaptionAnimation(anim.id)}
                          className={`py-2 px-2 rounded-lg text-xs font-medium text-center transition-all cursor-pointer whitespace-nowrap border ${
                            anim.id === 'neon-outline' ||
                            anim.id === 'cinematic-neon' ||
                            anim.id === 'cinematic-glow'
                              ? 'col-span-2 sm:col-span-3'
                              : ''
                          } ${
                            isSel
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {anim.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={selectNewColorCombosMix}
                      className={`col-span-2 sm:col-span-3 py-2 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer whitespace-nowrap border flex items-center justify-center gap-2 ${
                        isNewColorCombosActive
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-200 border-[#262344] hover:border-violet-400/50 hover:text-white font-medium'
                      }`}
                    >
                      <span className="inline-flex items-center -space-x-1 shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FDE047]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#86EFAC]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FF6B6B]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FFA94D]" />
                      </span>
                      <span>New 5-Color Glow (Gold/Cyan/Mint/Crimson/Amber)</span>
                    </button>
                    <button
                      type="button"
                      onClick={selectCinematicGlowMixAll}
                      className={`col-span-2 sm:col-span-3 py-2 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer whitespace-nowrap border flex items-center justify-center gap-2 ${
                        isCinematicGlowMixActive
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-200 border-[#262344] hover:border-violet-400/50 hover:text-white font-medium'
                      }`}
                    >
                      <span className="inline-flex items-center -space-x-1 shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#6EE7B7]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                        <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#A855F7]" />
                      </span>
                      <span>Cinematic Glow: Mix All 3 (Auto Varying Colors)</span>
                    </button>
                  </div>
                  {renderNeonOutlineControls()}
                  {activeClip.captionAnimation === 'cinematic-glow' && (
                    <CinematicGlowControls
                      clip={activeClip}
                      currentTime={currentTime}
                      onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
                    />
                  )}
                </div>
              )}

              {/* Caption Position (Presets + X/Y Sliders/Inputs) & Size */}
              {activeClip.captionStyle !== 'none' && (
                <div className="space-y-3 pt-1">
                  <CaptionPositionControls
                    clip={activeClip}
                    onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
                  />

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-200">Text Size</label>
                    <div className="grid grid-cols-3 gap-1">
                      {(['sm', 'md', 'lg'] as CaptionSize[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => onUpdateClip(activeClip.id, { captionSize: sz })}
                          className={`py-1.5 rounded text-[11px] uppercase cursor-pointer border transition-all ${
                            activeClip.captionSize === sz
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              </div>

              {/* Card: Viral Color Grade, Motion FX, Pinned Tag & Ending Stamp */}
              <div
                id="tool-normal-color"
                data-tool-anchor="tool-normal-color"
                className={`rounded-xl border bg-[#141226] p-3 space-y-3.5 transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-normal-color'
                    ? 'border-violet-500 ring-2 ring-violet-500/30'
                    : 'border-[#262344]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <Zap className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>Viral Color &amp; FX</span>
                </div>

                {/* Color Grade & CC */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-slate-300">
                      Color Correction (CC)
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, HIGH_QUALITY_CC_PATCH)}
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                          activeClip.colorGrade === 'ultra-4k' && (activeClip.sharpnessEdge ?? 0) >= 50
                            ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white'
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
                          })
                        }
                        className="text-[11px] font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                      >
                        Reset CC
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {COLOR_GRADE_PRESETS.filter(
                      (g) => g.id === 'ultra-4k' || g.id === 'studio-hd'
                    ).map((g) => {
                      const activeGrade = activeClip.colorGrade || 'none';
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => onUpdateClip(activeClip.id, { colorGrade: g.id })}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                            activeGrade === g.id
                              ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white'
                          }`}
                        >
                          {g.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {COLOR_GRADE_PRESETS.filter(
                      (g) => g.id !== 'ultra-4k' && g.id !== 'studio-hd'
                    ).map((g) => {
                      const activeGrade = activeClip.colorGrade || 'none';
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => onUpdateClip(activeClip.id, { colorGrade: g.id })}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                            activeGrade === g.id
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {g.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sharpness, Sharpness Edge & CC Sliders */}
                <div className="space-y-2.5 pt-2 border-t border-[#262344]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">Sharpness</span>
                      <CompactNumberInput
                        ariaLabel="Sharpness"
                        value={activeClip.sharpness ?? 0}
                        min={0}
                        max={100}
                        step={5}
                        decimals={0}
                        suffix="%"
                        onChange={(v) => onUpdateClip(activeClip.id, { sharpness: v })}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={activeClip.sharpness ?? 0}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { sharpness: Number(e.target.value) })
                      }
                      aria-label="Sharpness"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">Sharpness Edge</span>
                      <CompactNumberInput
                        ariaLabel="Sharpness Edge"
                        value={activeClip.sharpnessEdge ?? 0}
                        min={0}
                        max={100}
                        step={5}
                        decimals={0}
                        suffix="%"
                        onChange={(v) => onUpdateClip(activeClip.id, { sharpnessEdge: v })}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={activeClip.sharpnessEdge ?? 0}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { sharpnessEdge: Number(e.target.value) })
                      }
                      aria-label="Sharpness Edge"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">Brightness</span>
                      <CompactNumberInput
                        ariaLabel="Brightness"
                        value={activeClip.ccBrightness ?? 0}
                        min={-40}
                        max={40}
                        step={2}
                        decimals={0}
                        onChange={(v) => onUpdateClip(activeClip.id, { ccBrightness: v })}
                      />
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={2}
                      value={activeClip.ccBrightness ?? 0}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { ccBrightness: Number(e.target.value) })
                      }
                      aria-label="Brightness"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">Contrast</span>
                      <CompactNumberInput
                        ariaLabel="Contrast"
                        value={activeClip.ccContrast ?? 0}
                        min={-40}
                        max={40}
                        step={2}
                        decimals={0}
                        onChange={(v) => onUpdateClip(activeClip.id, { ccContrast: v })}
                      />
                    </div>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={2}
                      value={activeClip.ccContrast ?? 0}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { ccContrast: Number(e.target.value) })
                      }
                      aria-label="Contrast"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">Saturation</span>
                      <CompactNumberInput
                        ariaLabel="Saturation"
                        value={activeClip.ccSaturation ?? 0}
                        min={-60}
                        max={60}
                        step={2}
                        decimals={0}
                        onChange={(v) => onUpdateClip(activeClip.id, { ccSaturation: v })}
                      />
                    </div>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      step={2}
                      value={activeClip.ccSaturation ?? 0}
                      onChange={(e) =>
                        onUpdateClip(activeClip.id, { ccSaturation: Number(e.target.value) })
                      }
                      aria-label="Saturation"
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Motion Impact FX */}
                <div
                  id="tool-normal-fx"
                  data-tool-anchor="tool-normal-fx"
                  className={`space-y-1.5 rounded-lg transition-all duration-150 ${
                    highlightedToolAnchor === 'tool-normal-fx'
                      ? 'ring-2 ring-violet-500/30 p-1.5 -m-1.5 bg-[#0F0E1E]'
                      : ''
                  }`}
                >
                  <label className="block text-xs font-medium text-slate-300">
                    Motion Beat Effects
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(activeClip.id, { beatPulse: !activeClip.beatPulse })
                      }
                      className={`py-2 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                        activeClip.beatPulse
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      Beat Zoom
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(activeClip.id, { impactShake: !activeClip.impactShake })
                      }
                      className={`py-2 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                        activeClip.impactShake
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      Impact Shake
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(activeClip.id, { impactFlash: !activeClip.impactFlash })
                      }
                      className={`py-2 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                        activeClip.impactFlash
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      Rage Flash
                    </button>
                  </div>

                  {activeClip.impactFlash && (
                    <div className="animate-ui-list grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'auto', label: 'Auto Gold/Red' },
                          { id: 'white', label: 'White Flash' },
                          { id: 'green', label: 'Green Flash' },
                          { id: 'red', label: 'Red Flash' },
                          { id: 'police', label: 'Police Strobe' },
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
                          className={`py-1.5 px-1.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer border whitespace-nowrap ${
                            (activeClip.impactFlashMode || 'auto') === fm.id
                              ? fm.id === 'green'
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : fm.id === 'red'
                                ? 'bg-red-600 text-white border-red-500'
                                : fm.id === 'police'
                                ? 'bg-blue-700 text-white border-blue-600'
                                : 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {fm.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Pinned Bottom Tag */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="pinned-tag-input" className="text-xs font-medium text-slate-300">
                      Pinned Bottom Tag
                    </label>
                    {activeClip.pinnedTag && (
                      <button
                        type="button"
                        onClick={() => onUpdateClip(activeClip.id, { pinnedTag: '' })}
                        className="text-[11px] text-slate-400 hover:text-slate-100 cursor-pointer"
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
                    placeholder="e.g. GTA 6, Episode 12, Live Clip"
                    className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                  />
                </div>

                {/* Ending Stamp */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Ending Freeze Stamp
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'None' },
                        { id: 'busted', label: 'Busted' },
                        { id: 'wasted', label: 'Wasted' },
                        { id: 'tbc', label: 'To Be Cont.' },
                        { id: 'skull', label: 'Skull' },
                      ] as Array<{ id: EndingEffect; label: string }>
                    ).map((ef) => {
                      const activeEff = activeClip.endingEffect || 'none';
                      return (
                        <button
                          key={ef.id}
                          type="button"
                          onClick={() => onUpdateClip(activeClip.id, { endingEffect: ef.id })}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer border ${
                            activeEff === ef.id
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {ef.label}
                        </button>
                      );
                    })}
                  </div>

                  {(activeClip.endingEffect && activeClip.endingEffect !== 'none') && (
                    <div className="animate-ui-list space-y-2 pt-0.5">
                      {activeClip.endingEffect !== 'skull' && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-400 shrink-0">Stamp Emoji</span>
                          <div className="flex items-center gap-1">
                            {['', '😂', '💀', '🔥', '🤯'].map((em) => {
                              const selected = (activeClip.endingEmoji || '') === em;
                              return (
                                <button
                                  key={em || 'none'}
                                  type="button"
                                  onClick={() => onUpdateClip(activeClip.id, { endingEmoji: em })}
                                  className={`px-2 py-1 rounded text-xs cursor-pointer border transition-all ${
                                    selected
                                      ? 'bg-violet-600 border-violet-500 text-white font-semibold'
                                      : 'bg-[#1B1833] border-[#262344] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                                  }`}
                                >
                                  {em || 'None'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {activeClip.endingEffect === 'skull' && renderSkullPackControls(false)}
                    </div>
                  )}
                </div>
              </div>

              {/* Card: Watermark / Brand Logo (Full Position & Size Controls) */}
              {(() => {
                const wm: WatermarkConfig = activeClip.watermark || {
                  enabled: false,
                  type: 'image',
                  text: '',
                  position: 'bottom-right',
                  opacity: 0.75,
                  scale: 1,
                };
                const defaultCoordsForPos = (pos: WatermarkPosition): { x: number; y: number } => {
                  switch (pos) {
                    case 'top-left':
                      return { x: 0, y: 0 };
                    case 'top-right':
                      return { x: 100, y: 0 };
                    case 'bottom-left':
                      return { x: 0, y: 100 };
                    case 'center':
                      return { x: 50, y: 50 };
                    default:
                      return { x: 100, y: 100 };
                  }
                };
                const fallbackCoords = defaultCoordsForPos(wm.position);
                const resolvedWmX =
                  typeof wm.x === 'number' ? Math.max(0, Math.min(100, wm.x)) : fallbackCoords.x;
                const resolvedWmY =
                  typeof wm.y === 'number' ? Math.max(0, Math.min(100, wm.y)) : fallbackCoords.y;
                const updateWm = (patch: Partial<WatermarkConfig>) => {
                  onUpdateClip(activeClip.id, {
                    watermark: {
                      ...wm,
                      ...patch,
                    },
                  });
                };
                const handleWatermarkFile = async (file: File | undefined) => {
                  if (!file) return;
                  if (!file.type.startsWith('image/')) {
                    setWatermarkError('Please drop a PNG, JPG, WebP, or SVG image.');
                    return;
                  }
                  setWatermarkError(null);
                  try {
                    const pngDataUrl = await resizeWatermarkImageToPng(file);
                    updateWm({
                      enabled: true,
                      type: 'image',
                      imageDataUrl: pngDataUrl,
                    });
                  } catch (err) {
                    setWatermarkError(
                      err instanceof Error ? err.message : 'Could not load watermark image.'
                    );
                  }
                };
                const snapButtons: Array<{
                  id: string;
                  label: string;
                  pos: WatermarkPosition;
                  x: number;
                  y: number;
                }> = [
                  { id: 'tl', label: 'Top L', pos: 'top-left', x: 0, y: 0 },
                  { id: 'tc', label: 'Top C', pos: 'custom', x: 50, y: 0 },
                  { id: 'tr', label: 'Top R', pos: 'top-right', x: 100, y: 0 },
                  { id: 'cc', label: 'Center', pos: 'center', x: 50, y: 50 },
                  { id: 'bl', label: 'Bot L', pos: 'bottom-left', x: 0, y: 100 },
                  { id: 'bc', label: 'Bot C', pos: 'custom', x: 50, y: 100 },
                  { id: 'br', label: 'Bot R', pos: 'bottom-right', x: 100, y: 100 },
                ];
                return (
                  <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                        <ImageIcon className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                        <span>Watermark / Brand Logo</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateWm({ enabled: !wm.enabled })}
                        className={`px-2.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer border transition-all ${
                          wm.enabled
                            ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] border-[#312C56] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {wm.enabled ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {/* Type Switcher */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'image', label: 'Logo Image' },
                          { id: 'text', label: 'Text Handle' },
                        ] as const
                      ).map((tOpt) => (
                        <button
                          key={tOpt.id}
                          type="button"
                          onClick={() => updateWm({ type: tOpt.id, enabled: true })}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-all cursor-pointer border ${
                            wm.type === tOpt.id
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {tOpt.label}
                        </button>
                      ))}
                    </div>

                    {wm.type === 'image' ? (
                      <div className="space-y-2">
                        <input
                          ref={watermarkFileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="hidden"
                          onChange={(e) => {
                            void handleWatermarkFile(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setWatermarkDragOver(true);
                          }}
                          onDragLeave={() => setWatermarkDragOver(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setWatermarkDragOver(false);
                            void handleWatermarkFile(e.dataTransfer.files?.[0]);
                          }}
                          onClick={() => watermarkFileInputRef.current?.click()}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              watermarkFileInputRef.current?.click();
                            }
                          }}
                          className={`rounded-lg border border-dashed p-3 text-center cursor-pointer transition-colors ${
                            watermarkDragOver
                              ? 'border-violet-500 bg-violet-500/15'
                              : 'border-[#312C56] bg-[#0F0E1E] hover:border-violet-400/60'
                          }`}
                        >
                          {wm.imageDataUrl ? (
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-10 h-10 rounded bg-[#1B1833] border border-[#312C56] p-1 flex items-center justify-center shrink-0">
                                  <img
                                    src={wm.imageDataUrl}
                                    alt="Watermark preview"
                                    className="max-w-full max-h-full object-contain"
                                  />
                                </div>
                                <div className="text-left min-w-0">
                                  <p className="text-[11px] font-semibold text-slate-100 truncate">
                                    Logo uploaded
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    Drop new image or click to replace
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateWm({ imageDataUrl: undefined, enabled: false });
                                }}
                                className="px-2 py-1 rounded text-[10px] font-medium text-slate-300 hover:text-red-400 hover:bg-[#1B1833] border border-[#312C56] cursor-pointer shrink-0 transition-colors"
                              >
                                Remove
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-1 py-1">
                              <Upload className="w-4 h-4 text-slate-400" aria-hidden="true" />
                              <p className="text-[11px] font-medium text-slate-200">
                                Drop logo image here or click to upload
                              </p>
                              <p className="text-[10px] text-slate-500">
                                Transparent PNG, JPG, WebP, or SVG
                              </p>
                            </div>
                          )}
                        </div>
                        {watermarkError && (
                          <p className="text-[11px] text-red-400">{watermarkError}</p>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          maxLength={40}
                          aria-label="Watermark text"
                          value={wm.text || ''}
                          onChange={(e) =>
                            updateWm({
                              text: e.target.value,
                              enabled: e.target.value.trim().length > 0 ? true : wm.enabled,
                            })
                          }
                          placeholder="e.g. @yourchannel or BrandName"
                          className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                        />
                      </div>
                    )}

                    {/* Quick Snap Presets + Direct X/Y Number Coordinates */}
                    <div className="space-y-2 pt-2 border-t border-[#262344]">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-200">
                          Position (Drag or Type X / Y)
                        </span>
                        <button
                          type="button"
                          onClick={() => updateWm({ position: 'bottom-right', x: 100, y: 100 })}
                          className="text-[10px] font-medium text-slate-400 hover:text-slate-100 underline cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {snapButtons.map((snap) => {
                          const isSelected =
                            Math.abs(resolvedWmX - snap.x) < 1.5 &&
                            Math.abs(resolvedWmY - snap.y) < 1.5;
                          return (
                            <button
                              key={snap.id}
                              type="button"
                              onClick={() =>
                                updateWm({ position: snap.pos, x: snap.x, y: snap.y })
                              }
                              className={`py-1 px-1 rounded text-[10px] font-medium transition-all cursor-pointer border whitespace-nowrap ${
                                isSelected
                                  ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                                  : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                              }`}
                            >
                              {snap.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <div className="space-y-1">
                          <span className="block text-[10px] font-medium text-slate-400">
                            X Position (0–100%)
                          </span>
                          <CompactNumberInput
                            ariaLabel="Watermark horizontal position"
                            value={resolvedWmX}
                            min={0}
                            max={100}
                            step={0.5}
                            decimals={1}
                            suffix="%"
                            className="w-full"
                            inputClassName="flex-1 min-w-0 h-8 rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 text-left font-mono text-xs font-semibold text-slate-100 tabular-nums focus:bg-[#141226] focus:border-violet-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            onChange={(nextX) =>
                              updateWm({
                                position: 'custom',
                                x: nextX,
                                y: resolvedWmY,
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="block text-[10px] font-medium text-slate-400">
                            Y Position (0–100%)
                          </span>
                          <CompactNumberInput
                            ariaLabel="Watermark vertical position"
                            value={resolvedWmY}
                            min={0}
                            max={100}
                            step={0.5}
                            decimals={1}
                            suffix="%"
                            className="w-full"
                            inputClassName="flex-1 min-w-0 h-8 rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 text-left font-mono text-xs font-semibold text-slate-100 tabular-nums focus:bg-[#141226] focus:border-violet-500 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            onChange={(nextY) =>
                              updateWm({
                                position: 'custom',
                                x: resolvedWmX,
                                y: nextY,
                              })
                            }
                          />
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        0% = top/left edge, 100% = bottom/right edge. Or drag directly on preview.
                      </p>
                    </div>

                    {/* Full Size (20%–350%) & Opacity Sliders */}
                    <div className="space-y-2 pt-2 border-t border-[#262344]">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-200">Size</span>
                          <CompactNumberInput
                            ariaLabel="Watermark size"
                            value={wm.scale ?? 1}
                            min={0.2}
                            max={3.5}
                            step={0.05}
                            displayScale={100}
                            decimals={0}
                            suffix="%"
                            onChange={(v) => updateWm({ scale: v })}
                          />
                        </div>
                        <input
                          type="range"
                          aria-label="Watermark size"
                          min={0.2}
                          max={3.5}
                          step={0.05}
                          value={wm.scale ?? 1}
                          onChange={(e) => updateWm({ scale: Number(e.target.value) })}
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                        <div className="grid grid-cols-4 gap-1 text-[10px] font-mono">
                          {[0.5, 1, 1.75, 2.5].map((sOpt) => (
                            <button
                              key={sOpt}
                              type="button"
                              onClick={() => updateWm({ scale: sOpt })}
                              className={`py-0.5 rounded border cursor-pointer transition-all ${
                                Math.abs((wm.scale ?? 1) - sOpt) < 0.04
                                  ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                                  : 'bg-[#1B1833] border-[#262344] hover:border-violet-400/50 text-slate-300 hover:text-slate-100'
                              }`}
                            >
                              {Math.round(sOpt * 100)}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-200">Opacity</span>
                          <CompactNumberInput
                            ariaLabel="Watermark opacity"
                            value={wm.opacity ?? 0.75}
                            min={0.1}
                            max={1}
                            step={0.05}
                            displayScale={100}
                            decimals={0}
                            suffix="%"
                            onChange={(v) => updateWm({ opacity: v })}
                          />
                        </div>
                        <input
                          type="range"
                          aria-label="Watermark opacity"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={wm.opacity ?? 0.75}
                          onChange={(e) => updateWm({ opacity: Number(e.target.value) })}
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                      </div>
                    </div>

                    {onApplyWatermarkToAll && project.clips.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyWatermarkToAll(wm);
                          setWatermarkAppliedNote(true);
                          window.setTimeout(() => setWatermarkAppliedNote(false), 1800);
                        }}
                        className="ui-btn-secondary border w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        {watermarkAppliedNote
                          ? 'Applied to all clips!'
                          : `Apply Watermark to All ${project.clips.length} Clips`}
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {inspectorTab === 'captions' && (
            <div className="animate-ui-enter space-y-4">
              {/* AI Auto Subtitles Card */}
              <div
                id="tool-normal-captions"
                data-tool-anchor="tool-normal-captions"
                className={`space-y-2.5 rounded-xl transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-normal-captions'
                    ? 'ring-2 ring-violet-500/30 p-2 -m-2 bg-[#141226]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>AI Auto Subtitles</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {activeClip.captions.length} beats
                    </span>
                    <button
                      type="button"
                      onClick={toggleCaptionsEnabled}
                      className={`px-2.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer border transition-all ${
                        activeClip.captionStyle !== 'none'
                          ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] border-[#312C56] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {activeClip.captionStyle !== 'none' ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'en', label: 'English' },
                      { id: 'hinglish', label: 'Hinglish' },
                      { id: 'hi', label: 'Hindi' },
                      { id: 'es', label: 'Spanish' },
                    ] as Array<{ id: SubtitleLanguage; label: string }>
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        setSubtitleLang(lang.id);
                        onUpdateClip(activeClip.id, { subtitleLanguage: lang.id });
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border transition-all ${
                        activeSubtitleLang === lang.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                          : 'bg-[#1B1833] border-[#262344] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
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
                    onClick={() => handleSyncCaptions()}
                    className="ui-btn-primary flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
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
                      const clipDur = Math.max(0.5, activeClip.endTime - activeClip.startTime);
                      const start = Number(
                        Math.min(
                          Math.max(activeClip.startTime, currentTime),
                          Math.max(activeClip.startTime, activeClip.endTime - 0.6)
                        ).toFixed(2)
                      );
                      const end = Number(
                        Math.min(activeClip.endTime, start + Math.min(2.2, clipDur)).toFixed(2)
                      );
                      const newBeat: CaptionBeat = {
                        id: `cap_man_${Date.now().toString(36)}`,
                        start,
                        end,
                        text: 'New caption beat',
                      };
                      const next = [...activeClip.captions, newBeat].sort((a, b) => a.start - b.start);
                      onUpdateClip(activeClip.id, {
                        captions: next,
                        captionStyle: resolveVisibleCaptionStyle(activeClip),
                      });
                    }}
                    className="ui-btn-secondary border inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </div>

                {onAutoSubtitleAll && project.clips.length > 1 && (
                  <button
                    type="button"
                    disabled={isAutoSubtitlingAll}
                    onClick={() => handleAutoSubtitleAllClips(true)}
                    className="ui-btn-secondary border w-full py-1.5 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-50"
                  >
                    {isAutoSubtitlingAll
                      ? 'Auto-Subtitling All Clips...'
                      : `AI Auto-Subtitle All ${project.clips.length} Clips`}
                  </button>
                )}
              </div>

              {/* Quick New 5-Color Glow & Mix 3 Cinematic Glow Subtitles */}
              <div className="pt-4 border-t border-[#262344] space-y-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={selectNewColorCombosMix}
                    className={`flex-1 py-2 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer border flex items-center justify-center gap-2 ${
                      isNewColorCombosActive
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                        : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white font-semibold'
                    }`}
                  >
                    <span className="inline-flex items-center -space-x-1 shrink-0">
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FDE047]" />
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#86EFAC]" />
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FF6B6B]" />
                      <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FFA94D]" />
                    </span>
                    <span>New 5-Color Glow Subtitles</span>
                  </button>
                  {(isNewColorCombosActive || isCinematicGlowMixActive) && (
                    <button
                      type="button"
                      onClick={shuffleCinematicGlowColors}
                      className="ui-btn-secondary border py-2 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      New Colors
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={selectCinematicGlowMixAll}
                  className={`w-full py-2 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer border flex items-center justify-center gap-2 ${
                    isCinematicGlowMixActive
                      ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                      : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white font-semibold'
                  }`}
                >
                  <span className="inline-flex items-center -space-x-1 shrink-0">
                    <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#6EE7B7]" />
                    <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                    <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#A855F7]" />
                  </span>
                  <span>Mix 3 Cinematic Glow Subtitles</span>
                </button>
              </div>

              {/* Subtitle Style & Text Animations (right inside Subtitles tab) */}
              {activeClip.captionStyle !== 'none' && (
                <div className="pt-3 border-t border-[#262344] space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-200">
                      Subtitle Animation
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {captionAnimationChoices.map((anim) => {
                        const currentAnim = activeClip.captionAnimation || 'word-pop';
                        const isSel =
                          anim.id === 'cinematic-glow'
                            ? currentAnim === 'cinematic-glow' &&
                              !isCinematicGlowMixActive &&
                              !isNewColorCombosActive
                            : currentAnim === anim.id;
                        return (
                          <button
                            key={anim.id}
                            type="button"
                            onClick={() => selectCaptionAnimation(anim.id)}
                            className={`py-1.5 px-2 rounded-lg text-xs font-medium text-center transition-all cursor-pointer whitespace-nowrap border ${
                              anim.id === 'neon-outline' ||
                              anim.id === 'cinematic-neon' ||
                              anim.id === 'cinematic-glow'
                                ? 'col-span-2 sm:col-span-3'
                                : ''
                            } ${
                              isSel
                                ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                            }`}
                          >
                            {anim.label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={selectNewColorCombosMix}
                        className={`col-span-2 sm:col-span-3 py-1.5 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer whitespace-nowrap border flex items-center justify-center gap-2 ${
                          isNewColorCombosActive
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-200 border-[#262344] hover:border-violet-400/50 hover:text-white font-medium'
                        }`}
                      >
                        <span className="inline-flex items-center -space-x-1 shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FDE047]" />
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#86EFAC]" />
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FF6B6B]" />
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#FFA94D]" />
                        </span>
                        <span>New 5-Color Glow (Gold/Cyan/Mint/Crimson/Amber)</span>
                      </button>
                      <button
                        type="button"
                        onClick={selectCinematicGlowMixAll}
                        className={`col-span-2 sm:col-span-3 py-1.5 px-2.5 rounded-lg text-xs text-center transition-all cursor-pointer whitespace-nowrap border flex items-center justify-center gap-2 ${
                          isCinematicGlowMixActive
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-200 border-[#262344] hover:border-violet-400/50 hover:text-white font-medium'
                        }`}
                      >
                        <span className="inline-flex items-center -space-x-1 shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#6EE7B7]" />
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#22D3EE]" />
                          <span className="w-2.5 h-2.5 rounded-full border border-white/20 bg-[#A855F7]" />
                        </span>
                        <span>Cinematic Glow: Mix All 3 (Auto Varying Colors)</span>
                      </button>
                    </div>
                  </div>
                  {renderNeonOutlineControls()}
                  {activeClip.captionAnimation === 'cinematic-glow' && (
                    <CinematicGlowControls
                      clip={activeClip}
                      currentTime={currentTime}
                      onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
                    />
                  )}

                  <WordPhraseController
                    clip={activeClip}
                    onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
                  />
                </div>
              )}

              {/* Upload Subtitle File */}
              <CollapsibleToolGroup
                title="Upload Subtitle File & Timing Sync"
                summary=".srt .vtt .ass"
                subtitle="Import external subtitles matched from 0s or clip timestamps"
                icon={Upload}
                defaultOpen={true}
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
                        setSubtitleUploadTiming(mode.id);
                        const cached = uploadedSrtCache[activeClip.id];
                        if (cached) {
                          reapplyUploadedSubtitles(
                            activeClip,
                            cached.rawCues,
                            cached.fileName,
                            mode.id
                          );
                        }
                      }}
                      className={`py-1 px-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border transition-all ${
                        subtitleUploadTiming === mode.id
                          ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                          : 'bg-[#1B1833] border-[#262344] text-slate-300 hover:border-violet-400/50 hover:text-slate-100'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => subtitleUploadInputRef.current?.click()}
                  className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Choose Subtitle File (.srt / .vtt / .ass / .txt)</span>
                </button>

                {subtitleUploadStatus && (
                  <p className="text-[11px] text-emerald-400 font-medium">{subtitleUploadStatus}</p>
                )}
                {subtitleUploadError && (
                  <p className="text-[11px] text-red-400 font-medium">{subtitleUploadError}</p>
                )}
              </CollapsibleToolGroup>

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

                      // Character-weighted per-word timings across the transcript line
                      const lineWeights = words.map(
                        (w) => Math.max(2, w.replace(/[^a-z0-9]/gi, '').length) + 1.5
                      );
                      const totalLineWeight = Math.max(
                        1,
                        lineWeights.reduce((acc, v) => acc + v, 0)
                      );
                      let cursor = lStart;
                      const wordSpans = words.map((w, wi) => {
                        const dur =
                          wi === words.length - 1
                            ? Math.max(0.05, lEnd - cursor)
                            : (lineWeights[wi] / totalLineWeight) * (lEnd - lStart);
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
                      for (let c = 0; c < wordSpans.length; c += chunkSize) {
                        const chunkWords = wordSpans.slice(c, c + chunkSize);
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

              {/* Audio Sync Offset */}
              <div className="pt-4 border-t border-[#262344] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">Audio Sync Offset</span>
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
                  onChange={(e) =>
                    onUpdateClip(activeClip.id, { captionOffset: Number(e.target.value) })
                  }
                  className="w-full accent-violet-500 cursor-pointer"
                />
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, {
                        captionOffset: Number(
                          Math.max(-15, (activeClip.captionOffset || 0) - 0.5).toFixed(2)
                        ),
                      })
                    }
                    className="px-1.5 py-1 rounded bg-[#1B1833] border border-[#262344] hover:border-violet-400/50 font-mono text-slate-300 hover:text-slate-100 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, {
                        captionOffset: Number(
                          Math.max(-15, (activeClip.captionOffset || 0) - 0.05).toFixed(2)
                        ),
                      })
                    }
                    className="px-1.5 py-1 rounded bg-[#1B1833] border border-[#262344] hover:border-violet-400/50 font-mono text-slate-300 hover:text-slate-100 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    -0.05s
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateClip(activeClip.id, { captionOffset: 0 })}
                    className="px-2 py-1 rounded bg-[#1B1833] border border-[#262344] hover:border-violet-400/50 text-slate-400 hover:text-slate-100 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, {
                        captionOffset: Number(
                          Math.min(15, (activeClip.captionOffset || 0) + 0.05).toFixed(2)
                        ),
                      })
                    }
                    className="px-1.5 py-1 rounded bg-[#1B1833] border border-[#262344] hover:border-violet-400/50 font-mono text-slate-300 hover:text-slate-100 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    +0.05s
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(activeClip.id, {
                        captionOffset: Number(
                          Math.min(15, (activeClip.captionOffset || 0) + 0.5).toFixed(2)
                        ),
                      })
                    }
                    className="px-1.5 py-1 rounded bg-[#1B1833] border border-[#262344] hover:border-violet-400/50 font-mono text-slate-300 hover:text-slate-100 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    +0.5s
                  </button>
                </div>
              </div>

              {activeClip.captions.length === 0 ? (
                <div className="rounded-lg border border-[#262344] bg-[#141226] p-4 text-center space-y-2">
                  <p className="text-xs text-slate-400">No caption beats for this range yet.</p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={isSyncingCaptions}
                      onClick={() => handleSyncCaptions()}
                      className="ui-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Generate AI Captions
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const start = Number(activeClip.startTime.toFixed(2));
                        const end = Number(
                          Math.min(activeClip.endTime, start + 2.5).toFixed(2)
                        );
                        onUpdateClip(activeClip.id, {
                          captionStyle: resolveVisibleCaptionStyle(activeClip),
                          captions: [
                            {
                              id: `cap_man_${Date.now().toString(36)}`,
                              start,
                              end,
                              text: 'First caption beat',
                            },
                          ],
                        });
                      }}
                      className="ui-btn-secondary border px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      Add Manually
                    </button>
                  </div>
                </div>
              ) : (
                <div className="animate-ui-list space-y-2 pt-2 border-t border-[#262344]">
                  {activeClip.captions.map((beat, idx) => {
                    const adjTime = currentTime - (activeClip.captionOffset || 0);
                    const isCurrent = adjTime >= beat.start && adjTime <= beat.end;
                    const relStart = Number(Math.max(0, beat.start - activeClip.startTime).toFixed(1));
                    const relEnd = Number(Math.max(0, beat.end - activeClip.startTime).toFixed(1));
                    const maxRel = Number(
                      Math.max(0.5, activeClip.endTime - activeClip.startTime).toFixed(1)
                    );
                    return (
                      <div
                        key={beat.id}
                        className={`rounded-lg border p-2.5 space-y-1.5 transition-colors ${
                          isCurrent
                            ? 'border-violet-500/70 bg-violet-500/12'
                            : 'border-[#262344] bg-[#141226]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                          <button
                            type="button"
                            onClick={() => onSeekTo(beat.start)}
                            className="hover:text-violet-300 cursor-pointer transition-colors"
                          >
                            {formatTimecode(beat.start, true)} → {formatTimecode(beat.end, true)}
                          </button>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-sans text-slate-500">
                              {beat.words && beat.words.length > 0 ? 'Word-locked' : 'Weighted'}
                            </span>
                            <span>#{idx + 1}</span>
                            <button
                              type="button"
                              title={`Delete caption beat ${idx + 1}`}
                              aria-label={`Delete caption beat ${idx + 1}`}
                              onClick={() => {
                                const updated = activeClip.captions.filter((c) => c.id !== beat.id);
                                onUpdateClip(activeClip.id, { captions: updated });
                              }}
                              className="text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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
                          className="w-full bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                        />
                        {(activeClip.captionAnimation === 'neon-outline' ||
                          activeClip.captionAnimation === 'cinematic-neon' ||
                          activeClip.captionAnimation === 'cinematic-glow') &&
                          (() => {
                          const split = splitBeatIntoTwoLines(beat);
                          const isCinematicLineEdit =
                            activeClip.captionAnimation === 'cinematic-neon' ||
                            activeClip.captionAnimation === 'cinematic-glow';
                          return (
                            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                              <input
                                type="text"
                                value={beat.line1 ?? split.line1}
                                placeholder={
                                  activeClip.captionAnimation === 'cinematic-glow'
                                    ? 'Line 1 (Primary)'
                                    : isCinematicLineEdit
                                    ? 'Line 1 (White)'
                                    : 'Line 1 (Solid)'
                                }
                                aria-label={`Caption beat ${idx + 1} line 1`}
                                onChange={(e) => {
                                  const nextL1 = e.target.value;
                                  const curL2 = beat.line2 ?? split.line2;
                                  const joined = [nextL1.trim(), curL2.trim()].filter(Boolean).join(' ');
                                  const updated = activeClip.captions.map((c) =>
                                    c.id === beat.id
                                      ? { ...c, line1: nextL1, line2: curL2, text: joined || c.text }
                                      : c
                                  );
                                  onUpdateClip(activeClip.id, { captions: updated });
                                }}
                                className="w-full bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-[11px] font-medium text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                              />
                              <input
                                type="text"
                                value={beat.line2 ?? split.line2}
                                placeholder={
                                  activeClip.captionAnimation === 'cinematic-glow'
                                    ? 'Line 2 (Glow Accent)'
                                    : isCinematicLineEdit
                                    ? 'Line 2 (Neon Green)'
                                    : 'Line 2 (Outline)'
                                }
                                aria-label={`Caption beat ${idx + 1} line 2`}
                                onChange={(e) => {
                                  const nextL2 = e.target.value;
                                  const curL1 = beat.line1 ?? split.line1;
                                  const joined = [curL1.trim(), nextL2.trim()].filter(Boolean).join(' ');
                                  const updated = activeClip.captions.map((c) =>
                                    c.id === beat.id
                                      ? { ...c, line1: curL1, line2: nextL2, text: joined || c.text }
                                      : c
                                  );
                                  onUpdateClip(activeClip.id, { captions: updated });
                                }}
                                className="w-full bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-[11px] font-medium text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                              />
                            </div>
                          );
                        })()}
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <label className="flex items-center justify-between gap-1.5 bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-0.5 text-slate-400">
                            <span>In (s)</span>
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
                              className="w-12 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-1.5 bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-0.5 text-slate-400">
                            <span>Out (s)</span>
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
                              className="w-12 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none"
                            />
                          </label>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-400 shrink-0">Highlight:</span>
                          <input
                            type="text"
                            value={beat.emphasisWord || ''}
                            placeholder="word"
                            onChange={(e) => {
                              const updated = activeClip.captions.map((c) =>
                                c.id === beat.id ? { ...c, emphasisWord: e.target.value } : c
                              );
                              onUpdateClip(activeClip.id, { captions: updated });
                            }}
                            className="flex-1 bg-transparent border-b border-[#312C56] text-[11px] text-slate-100 placeholder:text-slate-500 font-medium focus:outline-none focus:border-violet-500 py-0.5"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {inspectorTab === 'onscreen' && (
            <div
              id="tool-normal-onscreen"
              data-tool-anchor="tool-normal-onscreen"
              className={`animate-ui-enter space-y-4 rounded-xl transition-all duration-150 ${
                highlightedToolAnchor === 'tool-normal-onscreen'
                  ? 'ring-2 ring-violet-500/30 p-2 -m-2 bg-[#141226]'
                  : ''
              }`}
            >
              {/* Toggle Switch */}
              <div className="flex items-center justify-between pb-3 border-b border-[#262344]">
                <div>
                  <p className="text-xs font-semibold text-slate-100">Show On-Screen Text</p>
                  <p className="text-[11px] text-slate-400">Hook headline & visual callouts</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(activeClip.onScreenTextEnabled)}
                  onClick={() =>
                    onUpdateClip(activeClip.id, {
                      onScreenTextEnabled: !activeClip.onScreenTextEnabled,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
                    activeClip.onScreenTextEnabled
                      ? 'bg-violet-600 border-violet-500'
                      : 'bg-slate-700 border-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform mt-[1px] bg-white shadow-xs ${
                      activeClip.onScreenTextEnabled ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* AI On-Screen Text Generator */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-200">
                    AI Text Mode
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'hook', label: 'Hook' },
                        { id: 'callouts', label: 'Callouts' },
                        { id: 'full', label: 'Full Title' },
                      ] as Array<{ id: OnScreenTextAiMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setOnScreenAiMode(m.id)}
                        className={`py-1.5 px-2 rounded-md text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                          onScreenAiMode === m.id
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                            : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="onscreen-ai-prompt" className="block text-xs font-medium text-slate-300">
                    Topic / Angle (Optional)
                  </label>
                  <input
                    id="onscreen-ai-prompt"
                    type="text"
                    value={onScreenPrompt}
                    onChange={(e) => setOnScreenPrompt(e.target.value)}
                    placeholder="e.g. Highlight the #1 mistake"
                    className="w-full rounded-lg border border-[#312C56] bg-[#0F0E1E] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={isGeneratingOnScreen}
                    onClick={handleGenerateOnScreen}
                    className="ui-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isGeneratingOnScreen
                        ? 'Generating Text...'
                        : (activeClip.onScreenTexts?.length || 0) > 0
                        ? 'Regenerate On-Screen Text'
                        : 'Generate AI On-Screen Text'}
                    </span>
                  </button>
                  {activeClip.hook && activeClip.hook.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const hookText = activeClip.hook.trim();
                        onUpdateClip(activeClip.id, {
                          onScreenTextEnabled: true,
                          onScreenTexts: [
                            {
                              id: `ost_hook_${Date.now().toString(36)}`,
                              text: hookText,
                              start: activeClip.startTime,
                              end: activeClip.endTime,
                            },
                          ],
                        });
                      }}
                      className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Type className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Use Score Opening Hook Line</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Style & Position Controls */}
              <div className="space-y-3 pt-4 border-t border-[#262344]">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-200">Overlay Style</label>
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
                    ).map((st) => {
                      const activeStyle = activeClip.onScreenTextStyle || 'white-box';
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(activeClip.id, { onScreenTextStyle: st.id })
                          }
                          className={`py-1.5 px-2.5 rounded-lg text-xs font-medium text-left transition-all whitespace-nowrap cursor-pointer border ${
                            activeStyle === st.id
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-200">
                      Overlay Animation
                    </label>
                    <span className="text-[10px] text-slate-500">Default: Static</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {onScreenAnimationChoices.map((anim) => {
                      const activeAnim = activeClip.onScreenTextAnimation || 'none';
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() =>
                            onUpdateClip(activeClip.id, { onScreenTextAnimation: anim.id })
                          }
                          className={`py-1.5 px-2 rounded-lg text-xs font-medium text-center transition-all whitespace-nowrap cursor-pointer border ${
                            activeAnim === anim.id
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {anim.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Text Size & Label Box Dimensions */}
                {(() => {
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
                  return (
                    <div className="space-y-3 pt-2 border-t border-[#262344]">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label className="font-semibold text-slate-200">On-Screen Text Size</label>
                          <div className="flex items-center gap-1.5">
                            <CompactNumberInput
                              ariaLabel="On-screen text size percentage"
                              value={curSize}
                              min={0.5}
                              max={2.5}
                              step={0.05}
                              displayScale={100}
                              decimals={0}
                              suffix="%"
                              onChange={(v) =>
                                onUpdateClip(activeClip.id, { onScreenTextSize: v })
                              }
                            />
                            {Math.abs(curSize - 1) > 0.01 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateClip(activeClip.id, { onScreenTextSize: 1 })
                                }
                                className="text-[10px] text-slate-400 hover:text-slate-100 cursor-pointer whitespace-nowrap"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          aria-label="On-screen text size"
                          min={0.5}
                          max={2.5}
                          step={0.05}
                          value={curSize}
                          onChange={(e) =>
                            onUpdateClip(activeClip.id, {
                              onScreenTextSize: Number(e.target.value),
                            })
                          }
                          className="w-full accent-violet-500 cursor-pointer"
                        />
                        <div className="grid grid-cols-5 gap-1 text-[10px] font-mono">
                          {[0.75, 1, 1.25, 1.5, 2].map((sOpt) => (
                            <button
                              key={sOpt}
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, { onScreenTextSize: sOpt })
                              }
                              className={`py-1 rounded border cursor-pointer transition-all whitespace-nowrap ${
                                Math.abs(curSize - sOpt) < 0.03
                                  ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                                  : 'bg-[#1B1833] border-[#262344] hover:border-violet-400/50 text-slate-300 hover:text-slate-100'
                              }`}
                            >
                              {Math.round(sOpt * 100)}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2 pt-1.5 border-t border-[#262344]">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-slate-200 block">
                              Label Box Size
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              Changes label box only (text stays unchanged)
                            </span>
                          </div>
                          {(curBoxW > 0 || curBoxH > 0) && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateClip(activeClip.id, {
                                  onScreenTextBoxWidth: undefined,
                                  onScreenTextBoxHeight: undefined,
                                })
                              }
                              className="text-[10px] font-medium text-slate-400 hover:text-slate-100 underline cursor-pointer whitespace-nowrap"
                            >
                              Auto Both
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-medium text-slate-300">Width</span>
                              <div className="flex items-center gap-1.5">
                                {curBoxW > 0 ? (
                                  <>
                                    <CompactNumberInput
                                      ariaLabel="Label box width percentage"
                                      value={curBoxW}
                                      min={1}
                                      max={Infinity}
                                      step={1}
                                      decimals={0}
                                      suffix="%"
                                      onChange={(v) =>
                                        onUpdateClip(activeClip.id, {
                                          onScreenTextBoxWidth: v,
                                        })
                                      }
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateClip(activeClip.id, {
                                          onScreenTextBoxWidth: undefined,
                                        })
                                      }
                                      className="text-[10px] text-slate-400 hover:text-slate-100 cursor-pointer"
                                    >
                                      Auto
                                    </button>
                                  </>
                                ) : (
                                  <span className="font-mono text-[10px] text-slate-500">Auto</span>
                                )}
                              </div>
                            </div>
                            <input
                              type="range"
                              aria-label="Label box width"
                              min={1}
                              max={250}
                              step={1}
                              value={curBoxW > 0 ? Math.min(250, curBoxW) : 64}
                              onChange={(e) =>
                                onUpdateClip(activeClip.id, {
                                  onScreenTextBoxWidth: Number(e.target.value),
                                })
                              }
                              className="w-full accent-violet-500 cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-medium text-slate-300">Height</span>
                              <div className="flex items-center gap-1.5">
                                {curBoxH > 0 ? (
                                  <>
                                    <CompactNumberInput
                                      ariaLabel="Label box height percentage"
                                      value={curBoxH}
                                      min={1}
                                      max={Infinity}
                                      step={1}
                                      decimals={0}
                                      suffix="%"
                                      onChange={(v) =>
                                        onUpdateClip(activeClip.id, {
                                          onScreenTextBoxHeight: v,
                                        })
                                      }
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateClip(activeClip.id, {
                                          onScreenTextBoxHeight: undefined,
                                        })
                                      }
                                      className="text-[10px] text-slate-400 hover:text-slate-100 cursor-pointer"
                                    >
                                      Auto
                                    </button>
                                  </>
                                ) : (
                                  <span className="font-mono text-[10px] text-slate-500">Auto</span>
                                )}
                              </div>
                            </div>
                            <input
                              type="range"
                              aria-label="Label box height"
                              min={1}
                              max={150}
                              step={1}
                              value={curBoxH > 0 ? Math.min(150, curBoxH) : 10}
                              onChange={(e) =>
                                onUpdateClip(activeClip.id, {
                                  onScreenTextBoxHeight: Number(e.target.value),
                                })
                              }
                              className="w-full accent-violet-500 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-200">Position</label>
                    <span className="text-[10px] text-slate-500">Drag on video or adjust sliders</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'top', label: 'Top', y: 12 },
                        { id: 'upper-middle', label: 'Upper Mid', y: 25 },
                        { id: 'lower-middle', label: 'Lower Mid', y: 72 },
                      ] as Array<{ id: OnScreenTextPosition; label: string; y: number }>
                    ).map((pos) => {
                      const activePos = activeClip.onScreenTextPosition || 'top';
                      const hasCustomXY =
                        typeof activeClip.onScreenTextX === 'number' ||
                        typeof activeClip.onScreenTextY === 'number';
                      const isPresetMatched =
                        !hasCustomXY && activePos === pos.id;
                      return (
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
                          className={`py-1.5 px-2 rounded-lg text-xs font-medium text-center transition-all whitespace-nowrap cursor-pointer border ${
                            isPresetMatched || (activePos === pos.id && activeClip.onScreenTextY === pos.y && (activeClip.onScreenTextX ?? 50) === 50)
                              ? 'bg-violet-600 text-white border-violet-500 font-semibold shadow-xs shadow-violet-950/60'
                              : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-slate-100'
                          }`}
                        >
                          {pos.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Fine X / Y Position Sliders */}
                  {(() => {
                    const activePos = activeClip.onScreenTextPosition || 'top';
                    const defaultY =
                      activePos === 'upper-middle' ? 25 : activePos === 'lower-middle' ? 72 : 12;
                    const curX =
                      typeof activeClip.onScreenTextX === 'number' ? activeClip.onScreenTextX : 50;
                    const curY =
                      typeof activeClip.onScreenTextY === 'number'
                        ? activeClip.onScreenTextY
                        : defaultY;
                    return (
                      <div className="pt-2 space-y-2">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-slate-300">Vertical Position (Y)</span>
                            <CompactNumberInput
                              ariaLabel="On-screen text vertical position"
                              value={curY}
                              min={5}
                              max={90}
                              step={1}
                              decimals={0}
                              suffix="%"
                              onChange={(v) =>
                                onUpdateClip(activeClip.id, { onScreenTextY: v })
                              }
                            />
                          </div>
                          <input
                            type="range"
                            aria-label="On-screen text vertical position"
                            min={5}
                            max={90}
                            step={1}
                            value={curY}
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, {
                                onScreenTextY: Number(e.target.value),
                              })
                            }
                            className="w-full accent-violet-500 cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-slate-300">Horizontal Position (X)</span>
                            <div className="flex items-center gap-2">
                              <CompactNumberInput
                                ariaLabel="On-screen text horizontal position"
                                value={curX}
                                min={10}
                                max={90}
                                step={1}
                                decimals={0}
                                suffix="%"
                                onChange={(v) =>
                                  onUpdateClip(activeClip.id, { onScreenTextX: v })
                                }
                              />
                              {curX !== 50 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateClip(activeClip.id, { onScreenTextX: 50 })
                                  }
                                  className="text-[10px] text-slate-400 hover:text-slate-100 cursor-pointer"
                                >
                                  Center
                                </button>
                              )}
                            </div>
                          </div>
                          <input
                            type="range"
                            aria-label="On-screen text horizontal position"
                            min={10}
                            max={90}
                            step={1}
                            value={curX}
                            onChange={(e) =>
                              onUpdateClip(activeClip.id, {
                                onScreenTextX: Number(e.target.value),
                              })
                            }
                            className="w-full accent-violet-500 cursor-pointer"
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Manual Add & Editable Overlay List */}
              <div className="space-y-2.5 pt-4 border-t border-[#262344]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Text Overlays ({activeClip.onScreenTexts?.length || 0})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const clipDur = Math.max(1, activeClip.endTime - activeClip.startTime);
                      const start = Number(
                        Math.min(
                          Math.max(activeClip.startTime, currentTime),
                          Math.max(activeClip.startTime, activeClip.endTime - 1)
                        ).toFixed(2)
                      );
                      const end = Number(
                        Math.min(activeClip.endTime, start + Math.min(4, clipDur)).toFixed(2)
                      );
                      const newItem: OnScreenTextItem = {
                        id: `os_${Date.now().toString(36)}`,
                        text: 'Watch till the end',
                        start,
                        end,
                      };
                      onUpdateClip(activeClip.id, {
                        onScreenTextEnabled: true,
                        onScreenTexts: [...(activeClip.onScreenTexts || []), newItem],
                      });
                    }}
                    className="ui-btn-secondary border inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Text Overlay</span>
                  </button>
                </div>

                {(!activeClip.onScreenTexts || activeClip.onScreenTexts.length === 0) ? (
                  <p className="text-xs text-slate-400 rounded-lg border border-[#262344] bg-[#141226] p-3 text-center">
                    Generate an AI hook/callout above or add a manual overlay.
                  </p>
                ) : (
                  <div className="animate-ui-list space-y-2">
                    {activeClip.onScreenTexts.map((item, idx) => {
                      const isCurrent = currentTime >= item.start && currentTime <= item.end;
                      const relStart = Number(Math.max(0, item.start - activeClip.startTime).toFixed(1));
                      const relEnd = Number(Math.max(0, item.end - activeClip.startTime).toFixed(1));
                      const maxRel = Number(
                        Math.max(0.5, activeClip.endTime - activeClip.startTime).toFixed(1)
                      );

                      return (
                        <div
                          key={item.id}
                          className={`rounded-lg border p-2.5 space-y-2 transition-colors ${
                            isCurrent
                              ? 'border-violet-500/70 bg-violet-500/12'
                              : 'border-[#262344] bg-[#141226]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                            <button
                              type="button"
                              onClick={() => onSeekTo(item.start)}
                              className="hover:text-violet-300 cursor-pointer transition-colors"
                            >
                              {formatTimecode(item.start, true)} → {formatTimecode(item.end, true)}
                            </button>
                            <div className="flex items-center gap-2">
                              <span>#{idx + 1}</span>
                              <button
                                type="button"
                                title={`Delete overlay ${idx + 1}`}
                                aria-label={`Delete overlay ${idx + 1}`}
                                onClick={() => {
                                  const next = (activeClip.onScreenTexts || []).filter(
                                    (t) => t.id !== item.id
                                  );
                                  onUpdateClip(activeClip.id, { onScreenTexts: next });
                                }}
                                className="text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <input
                            type="text"
                            value={item.text}
                            aria-label={`On-screen text ${idx + 1}`}
                            onChange={(e) => {
                              const next = (activeClip.onScreenTexts || []).map((t) =>
                                t.id === item.id ? { ...t, text: e.target.value } : t
                              );
                              onUpdateClip(activeClip.id, { onScreenTexts: next });
                            }}
                            className="w-full bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                          />

                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <label className="flex items-center justify-between gap-1.5 bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-slate-400">
                              <span>In (s)</span>
                              <input
                                type="number"
                                step={0.1}
                                min={0}
                                max={Math.max(0, Number((relEnd - 0.2).toFixed(1)))}
                                value={relStart}
                                onChange={(e) => {
                                  const v = Math.max(0, Math.min(relEnd - 0.2, Number(e.target.value) || 0));
                                  const absStart = Number((activeClip.startTime + v).toFixed(2));
                                  const next = (activeClip.onScreenTexts || []).map((t) =>
                                    t.id === item.id ? { ...t, start: absStart } : t
                                  );
                                  onUpdateClip(activeClip.id, { onScreenTexts: next });
                                }}
                                className="w-12 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none"
                              />
                            </label>
                            <label className="flex items-center justify-between gap-1.5 bg-[#0F0E1E] border border-[#312C56] rounded px-2 py-1 text-slate-400">
                              <span>Out (s)</span>
                              <input
                                type="number"
                                step={0.1}
                                min={Number((relStart + 0.2).toFixed(1))}
                                max={maxRel}
                                value={relEnd}
                                onChange={(e) => {
                                  const v = Math.max(relStart + 0.2, Math.min(maxRel, Number(e.target.value) || 0));
                                  const absEnd = Number((activeClip.startTime + v).toFixed(2));
                                  const next = (activeClip.onScreenTexts || []).map((t) =>
                                    t.id === item.id ? { ...t, end: absEnd } : t
                                  );
                                  onUpdateClip(activeClip.id, { onScreenTexts: next });
                                }}
                                className="w-12 bg-transparent text-right font-mono text-slate-100 tabular-nums focus:outline-none"
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {inspectorTab === 'score' && (
            <div
              id="tool-ai-score"
              data-tool-anchor="tool-ai-score"
              className={`animate-ui-enter space-y-5 rounded-xl transition-all duration-150 ${
                highlightedToolAnchor === 'tool-ai-score'
                  ? 'ring-2 ring-violet-500/30 p-2 -m-2 bg-[#141226]'
                  : ''
              }`}
            >
              {/* AI 2-Second Hook Detector Card */}
              <div
                id="tool-ai-hook-detector"
                data-tool-anchor="tool-ai-hook-detector"
                className={`rounded-xl border bg-[#0F0E1E] p-3.5 space-y-3 transition-all duration-150 ${
                  highlightedToolAnchor === 'tool-ai-hook-detector'
                    ? 'border-violet-500 ring-2 ring-violet-500/30'
                    : 'border-[#262344]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Zap
                        className={`w-4 h-4 shrink-0 ${
                          activeHookTone.isPriority ? 'text-emerald-400' : 'text-violet-400'
                        }`}
                        aria-hidden="true"
                      />
                      <h3 className="text-xs font-semibold text-slate-100">
                        AI 2-Second Hook Detector
                      </h3>
                    </div>
                    <p className={`text-xs font-semibold mt-1 ${activeHookTone.textClass}`}>
                      {activeHookTone.label} · {activeClip.hookType || activeClip.hookAnalysis?.hookType || 'Unscanned'}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                      Hook Window: {formatTimecode(activeHookWindow.hookTimestampStart, true)} –{' '}
                      {formatTimecode(activeHookWindow.hookTimestampEnd, true)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-2xl font-mono font-bold tabular-nums ${activeHookTone.textClass}`}>
                      {activeHookScore}
                      <span className="text-xs text-slate-500 font-normal">/100</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSeekTo(activeHookWindow.hookTimestampStart)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 hover:text-violet-200 cursor-pointer mt-0.5"
                    >
                      <Play className="w-3 h-3" aria-hidden="true" />
                      <span>Play 2s Hook</span>
                    </button>
                  </div>
                </div>

                <div className="h-1.5 rounded-full bg-[#1B1833] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${activeHookTone.barClass}`}
                    style={{ width: `${activeHookScore}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {onDetectClipHook && (
                    <button
                      type="button"
                      disabled={isDetectingClipHook || Boolean(isDetectingProjectHooks)}
                      onClick={handleRunSingleClipHookScan}
                      className="ui-btn-primary inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isDetectingClipHook ? 'Analyzing 2s...' : 'Analyze Clip 2s Hook'}
                      </span>
                    </button>
                  )}
                  {onDetectProjectHooks && (
                    <button
                      type="button"
                      disabled={Boolean(isDetectingProjectHooks) || isDetectingClipHook}
                      onClick={() => handleRunProjectHookScan('clips')}
                      className="ui-btn-secondary border inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                      <span>
                        {isDetectingProjectHooks === 'clips'
                          ? 'Scanning All...'
                          : 'Scan & Rank All'}
                      </span>
                    </button>
                  )}
                </div>

                {onDetectProjectHooks && (
                  <button
                    type="button"
                    disabled={Boolean(isDetectingProjectHooks) || isDetectingClipHook}
                    onClick={() => handleRunProjectHookScan('discover')}
                    className="ui-btn-secondary border w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                    <span>
                      {isDetectingProjectHooks === 'discover'
                        ? 'Discovering High-Hook Moments Across Video...'
                        : 'Discover New >80 Hook Clips in Video'}
                    </span>
                  </button>
                )}

                {hookDetectorError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-2 text-[11px] text-red-300 leading-snug"
                  >
                    {hookDetectorError}
                  </p>
                )}

                {hookDetectorNote && !hookDetectorError && (
                  <p className="animate-ui-list rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-200 leading-snug">
                    {hookDetectorNote}
                  </p>
                )}

                {activeClip.hookAnalysis ? (
                  <div className="space-y-2 pt-2 border-t border-[#262344]/80 text-[11px]">
                    {activeClip.hookAnalysis.openingTranscript && (
                      <div className="space-y-0.5">
                        <span className="font-semibold text-slate-300">First 2s Transcript:</span>
                        <p className="text-slate-100 leading-snug">
                          “{activeClip.hookAnalysis.openingTranscript}”
                        </p>
                      </div>
                    )}
                    {activeClip.hookAnalysis.audioSignal && (
                      <div className="space-y-0.5">
                        <span className="font-semibold text-slate-300">Audio Signal:</span>
                        <p className="text-slate-400 leading-snug">
                          {activeClip.hookAnalysis.audioSignal}
                        </p>
                      </div>
                    )}
                    {activeClip.hookAnalysis.visualSignal && (
                      <div className="space-y-0.5">
                        <span className="font-semibold text-slate-300">Visual Signal:</span>
                        <p className="text-slate-400 leading-snug">
                          {activeClip.hookAnalysis.visualSignal}
                        </p>
                      </div>
                    )}
                    {activeClip.hookAnalysis.reason && (
                      <div className="space-y-0.5">
                        <span className="font-semibold text-slate-300">Hook Verdict:</span>
                        <p className="text-slate-300 leading-snug">
                          {activeClip.hookAnalysis.reason}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 leading-snug pt-1">
                    Click “Analyze Clip 2s Hook” to inspect the first 2 seconds with real AI audio,
                    opening frames, and transcript analysis. Clips scoring above {HOOK_PRIORITY_THRESHOLD} are
                    automatically prioritized.
                  </p>
                )}
              </div>

              <div className="flex items-baseline justify-between border-b border-[#262344] pb-4">
                <div>
                  <p className="text-xs text-slate-400">Virality Potential</p>
                  <p className={`text-sm font-semibold mt-0.5 ${scoreTone.textClass}`}>
                    {scoreTone.label}
                  </p>
                </div>
                <div className="text-3xl font-mono font-bold text-slate-100 tabular-nums">
                  {activeClip.viralityScore}
                  <span className="text-sm text-slate-500 font-normal">/100</span>
                </div>
              </div>

              <div className="space-y-3">
                {(
                  [
                    { key: 'hook', label: 'Opening Hook', val: activeClip.scoreBreakdown.hook },
                    { key: 'flow', label: 'Story Flow', val: activeClip.scoreBreakdown.flow },
                    { key: 'value', label: 'Viewer Value', val: activeClip.scoreBreakdown.value },
                    { key: 'trend', label: 'Shareability', val: activeClip.scoreBreakdown.trend },
                  ] as const
                ).map((metric) => (
                  <div key={metric.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{metric.label}</span>
                      <span className="font-mono text-slate-100 tabular-nums">{metric.val}/100</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#1B1833] overflow-hidden">
                      <div
                        className="h-full bg-violet-500 rounded-full"
                        style={{ width: `${metric.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {activeClip.hook && (
                <div className="space-y-2 pt-3 border-t border-[#262344]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="text-xs font-semibold text-slate-200">Opening Hook Line</p>
                    {(() => {
                      const hookStr = activeClip.hook.trim();
                      const formattedHook = formatHookLinesFromText(hookStr);
                      const isActiveOnScreen =
                        Boolean(activeClip.onScreenTextEnabled) &&
                        Boolean(
                          activeClip.onScreenTexts?.some(
                            (t) => t.text.trim() === hookStr
                          )
                        );
                      const isInHookBar =
                        Boolean(activeClip.gamingHookBanner?.enabled) &&
                        (activeClip.gamingHookBanner?.text?.trim() === formattedHook.trim() ||
                          activeClip.gamingHookBanner?.text?.trim() === hookStr);
                      return (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateClip(activeClip.id, {
                                onScreenTextEnabled: true,
                                onScreenTexts: [
                                  {
                                    id: `ost_hook_${Date.now().toString(36)}`,
                                    text: hookStr,
                                    start: activeClip.startTime,
                                    end: activeClip.endTime,
                                  },
                                ],
                              });
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                              isActiveOnScreen
                                ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white'
                            }`}
                          >
                            <Type className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {isActiveOnScreen ? 'In On-Screen' : 'Use as On-Screen Text'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const baseBanner = resolveGamingHookBannerConfig(
                                activeClip.gamingHookBanner
                              );
                              onUpdateClip(activeClip.id, {
                                gamingHookBanner: {
                                  ...baseBanner,
                                  enabled: true,
                                  text: formattedHook,
                                },
                              });
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                              isInHookBar
                                ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white'
                            }`}
                          >
                            <Gamepad2 className="w-3 h-3" aria-hidden="true" />
                            <span>{isInHookBar ? 'In Hook Bar' : 'Put in Hook Bar'}</span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed bg-[#141226] border border-[#262344] rounded-lg p-3">
                    “{activeClip.hook}”
                  </p>
                </div>
              )}

              {activeClip.onScreenTexts?.some((t) => t.text.trim()) && (
                <div className="space-y-2 pt-3 border-t border-[#262344]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-200">
                      On-Screen Text → Hook Bar
                    </p>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('hook')}
                      className="text-[11px] font-medium text-violet-400 hover:text-violet-300 underline cursor-pointer"
                    >
                      Open Hook Bar
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {activeClip.onScreenTexts
                      .filter((t) => t.text.trim())
                      .map((item) => {
                        const formatted = formatHookLinesFromText(item.text);
                        const isActiveInHookBar =
                          Boolean(activeClip.gamingHookBanner?.enabled) &&
                          activeClip.gamingHookBanner?.text?.trim() === formatted.trim();
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#262344] bg-[#141226] px-2.5 py-2"
                          >
                            <span className="text-xs text-slate-200 truncate">{item.text}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const baseBanner = resolveGamingHookBannerConfig(
                                  activeClip.gamingHookBanner
                                );
                                onUpdateClip(activeClip.id, {
                                  gamingHookBanner: {
                                    ...baseBanner,
                                    enabled: true,
                                    text: formatted,
                                  },
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                                isActiveInHookBar
                                  ? 'bg-violet-600 text-white border-violet-500 shadow-xs shadow-violet-950/60'
                                  : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60 hover:text-white'
                              }`}
                            >
                              <Gamepad2 className="w-3 h-3" aria-hidden="true" />
                              <span>{isActiveInHookBar ? 'In Hook Bar' : 'Put in Hook Bar'}</span>
                            </button>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {activeClip.reason && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-200">Why It Works</p>
                  <p className="text-xs text-slate-400 leading-relaxed">{activeClip.reason}</p>
                </div>
              )}

              <ScoreTitleCaptionGenerator
                clip={activeClip}
                onUpdateClip={(patch) => onUpdateClip(activeClip.id, patch)}
                onGenerateTitleAndCaption={onAiRewriteClip}
                onOpenHookBar={() => setInspectorTab('hook')}
              />
            </div>
          )}
        </div>

        {/* Pinned Export Footer */}
        <div
          id="tool-normal-export"
          data-tool-anchor="tool-normal-export"
          className={`p-3.5 border-t border-[#201C3B] bg-[#0E0C1D] space-y-3 shrink-0 transition-all duration-150 ${
            highlightedToolAnchor === 'tool-normal-export'
              ? 'ring-2 ring-inset ring-violet-500/40'
              : ''
          }`}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">Render Quality</span>
            <div className="flex items-center gap-1 rounded-lg bg-[#17142D] p-0.5 border border-[#28244A]">
              {(['720p', '1080p'] as ExportQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setExportQuality(q)}
                  className={`px-2.5 py-1 sm:py-0.5 rounded-md font-mono text-[11px] cursor-pointer transition-all ${
                    exportQuality === q
                      ? 'bg-violet-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {exportError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-300"
            >
              {exportError}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleExport}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shadow-md shadow-violet-950/60 transition-all"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{isExporting ? exportStage || 'Rendering MP4...' : 'Export MP4 Clip'}</span>
            </button>

            <button
              type="button"
              title="Download SRT subtitle file"
              onClick={() => downloadSrtFile(activeClip)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 hover:text-white text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>SRT</span>
            </button>
          </div>

          {latestExportForActive && !isExporting && (() => {
            const rec = latestExportForActive.record;
            const directHref =
              exportDownloadBlobUrl?.exportId === rec.id ? exportDownloadBlobUrl.url : null;

            if (directHref) {
              return (
                <a
                  href={directHref}
                  download={rec.filename}
                  className="animate-ui-list w-full flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-2.5 sm:py-2 text-xs text-emerald-200 hover:bg-emerald-500/20 transition-colors cursor-pointer text-left"
                >
                  <span className="truncate font-medium">
                    {latestExportForActive.isOutdated ? 'Previous: ' : 'Ready: '}
                    {rec.filename}
                  </span>
                  <span className="font-semibold underline shrink-0 ml-2">Download MP4</span>
                </a>
              );
            }

            return (
              <button
                type="button"
                disabled={isDownloadingExport}
                onClick={() => handleDownloadRecord(rec)}
                className="animate-ui-list w-full flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-2.5 sm:py-2 text-xs text-emerald-200 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-60 text-left"
              >
                <span className="truncate font-medium">
                  {latestExportForActive.isOutdated ? 'Previous: ' : 'Ready: '}
                  {rec.filename}
                </span>
                <span className="font-semibold underline shrink-0 ml-2">
                  {isDownloadingExport
                    ? `Saving${downloadProgressPct !== null ? ` (${downloadProgressPct}%)` : ''}...`
                    : 'Download MP4'}
                </span>
              </button>
            );
          })()}
        </div>
      </aside>
            </div>

            {/* FULL-WIDTH BOTTOM MULTI-TRACK TIMELINE DOCK */}
            <section
              aria-label="Multi-track timeline dock"
              className="shrink-0 border-t border-[#1E1A36] bg-[#0B0A16] px-2 sm:px-3 py-1.5 max-h-[305px] overflow-y-auto no-scrollbar"
            >
              {timelineDock}
            </section>
          </div>
        )}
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
          onApply={(patch) => onUpdateClip(activeClip.id, patch)}
          onClose={() => setCropModalTarget(null)}
        />
      )}
    </>
  );
}
