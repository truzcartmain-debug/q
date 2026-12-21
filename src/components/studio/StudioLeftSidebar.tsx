import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Music,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sticker,
  Subtitles,
  Trash2,
  Type,
  Upload,
  Video,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { WorkspaceTab } from '../TopBar';
import {
  AiEditStyle,
  AspectRatio,
  AuthUser,
  CaptionAnimation,
  CaptionBeat,
  CaptionPosition,
  CaptionStyle,
  ClipCandidate,
  ColorGrade,
  CropMode,
  EndingEffect,
  ExportRecord,
  FlashColor,
  ImpactFlashMode,
  OnScreenTextItem,
  OnScreenTextStyle,
  SavedClipPreset,
  SavedSignatureAsset,
  SignatureConfig,
  SfxId,
  SkullFramingMode,
  SplitRegionConfig,
  StudioContentType,
  StudioLeftCategory,
  StudioRightTab,
  SubtitleLanguage,
  VideoMode,
  VideoProject,
  WatermarkConfig,
  WatermarkPosition,
} from '../../types';
import { SignaturePanel } from '../SignaturePanel';
import { apiFetch, apiUrl } from '../../lib/api';
import { AI_EDIT_STYLES } from '../../lib/autoEditTimeline';
import { computeBackgroundMusicPlan, formatMusicClock } from '../../lib/backgroundMusic';
import { DEFAULT_GAMING_HOOK_BANNER, formatHookLinesFromText } from '../../lib/gamingHookBanner';
import { pickAutoEndingEmoji } from '../../lib/endingEmojis';
import {
  getClipQualityBadge,
  getEffectiveHookScore,
  getEffectiveHookWindow,
  getHookScoreTone,
} from '../../lib/hookRanking';
import {
  buildPresetExportBundle,
  describePresetSettings,
  downloadPresetJsonFile,
  extractPresetSettingsFromClip,
  makePresetExportFilename,
} from '../../lib/presets';
import { getSkullEndingTiming } from '../../lib/skullEnding';
import { SFX_CATALOG } from '../../data/sfxLibrary';
import { formatDurationLabel, formatTimecode } from '../../utils/format';
import { CompactNumberInput } from '../CompactNumberInput';

interface StockMediaItem {
  id: string;
  provider: string;
  mediaKind: 'video' | 'image';
  title?: string;
  thumbUrl: string;
  downloadUrl: string;
  attribution?: string;
}

const LEFT_CATEGORIES: Array<{
  id: StudioLeftCategory;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'media', label: 'Media', shortLabel: 'Media', icon: FolderOpen },
  { id: 'clips', label: 'Clips', shortLabel: 'Clips', icon: Film },
  { id: 'audio', label: 'Audio', shortLabel: 'Audio', icon: Music },
  { id: 'text', label: 'Text', shortLabel: 'Text', icon: Type },
  { id: 'elements', label: 'Elements', shortLabel: 'Elements', icon: Layers },
  { id: 'brand', label: 'Brand Kit', shortLabel: 'Brand', icon: Crown },
];

export type MediaSubTab = 'assets' | 'stock' | 'broll';

export interface StudioLeftSidebarProps {
  activeCategory: StudioLeftCategory;
  onSelectCategory: (cat: StudioLeftCategory) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  project: VideoProject;
  allProjects: VideoProject[];
  onSwitchProject?: (projectId: string) => void;
  activeClip: ClipCandidate;
  sortedClips: ClipCandidate[];
  exportsForProject: ExportRecord[];
  videoMode: VideoMode;
  contentType: StudioContentType;
  showAllSpecialtyTools: boolean;
  currentTime: number;
  onSelectClip: (clipId: string) => void;
  onSeekTo: (time: number) => void;
  onUpdateClip: (clipId: string, patch: Partial<ClipCandidate>) => void;
  onCreateCustomClip: (startTime: number, endTime: number) => void;
  onReanalyzeProject: () => void;
  reanalyzing: boolean;
  sortBy: 'hook' | 'score' | 'time';
  onSortByChange: (s: 'hook' | 'score' | 'time') => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onDetectProjectHooks?: (scanMode: 'clips' | 'discover') => Promise<unknown>;
  isDetectingProjectHooks: 'clips' | 'discover' | null;
  onNavigateTab?: (tab: WorkspaceTab) => void;
  onOpenRightTab: (tab: StudioRightTab, subFocus?: 'captions' | 'onscreen' | 'hook') => void;
  previewSfx: (sfxId: SfxId) => void;
  addSfxAtPlayhead: (sfxId: SfxId, explicitFlash?: FlashColor) => void;
  sfxSearch: string;
  onSfxSearchChange: (q: string) => void;
  captionStyleChoices: Array<{ id: CaptionStyle; label: string }>;
  isNewColorCombosActive: boolean;
  isCinematicGlowMixActive: boolean;
  selectNewColorCombosMix: () => void;
  selectCinematicGlowMixAll: () => void;
  shuffleCinematicGlowColors: () => void;
  resolveVisibleCaptionStyle: (clip: ClipCandidate) => CaptionStyle;
  renderSkullPackControls: (compact?: boolean) => React.ReactNode;
  buildDisableSplitDecisions: (clip: ClipCandidate) => ClipCandidate['aiEditDecisions'];
  topCrop: SplitRegionConfig;
  bottomCrop: SplitRegionConfig;
  activeSubtitleLang: SubtitleLanguage;
  onSyncCaptions: (clip: ClipCandidate, language?: SubtitleLanguage) => Promise<void>;
  selectedAutoEditStyle: AiEditStyle;
  onSelectAutoEditStyle: (style: AiEditStyle) => void;
  isRunningAutoEdit: boolean;
  onRunAutoEdit?: (styleOverride?: AiEditStyle) => Promise<void>;
  authUser: AuthUser | null;
  onOpenAuth?: () => void;
  onApplyWatermarkToAll?: (watermark: WatermarkConfig | undefined) => void;
  onApplySignatureToAll?: (signature: SignatureConfig | undefined) => void;
  savedSignatures?: SavedSignatureAsset[];
  onSaveSignature?: (asset: SavedSignatureAsset) => void;
  onDeleteSavedSignature?: (id: string) => void;
  onOpenBatchExport?: (clipIds: string[]) => void;
  resizeWatermarkImageToPng: (file: File) => Promise<string>;
  savedPresets: SavedClipPreset[];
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
  highlightedToolAnchor: string | null;
}

const STICKER_QUICK_ITEMS = ['🔥', '💀', '🤯', '😂', '⚡', '🚨', '💯', '👀'];

export function StudioLeftSidebar({
  activeCategory,
  onSelectCategory,
  collapsed,
  onToggleCollapsed,
  project,
  allProjects,
  onSwitchProject,
  activeClip,
  sortedClips,
  exportsForProject,
  videoMode,
  contentType,
  showAllSpecialtyTools,
  currentTime,
  onSelectClip,
  onSeekTo,
  onUpdateClip,
  onCreateCustomClip,
  onReanalyzeProject,
  reanalyzing,
  sortBy,
  onSortByChange,
  searchQuery,
  onSearchQueryChange,
  onDetectProjectHooks,
  isDetectingProjectHooks,
  onNavigateTab,
  onOpenRightTab,
  previewSfx,
  addSfxAtPlayhead,
  sfxSearch,
  onSfxSearchChange,
  captionStyleChoices,
  isNewColorCombosActive,
  isCinematicGlowMixActive,
  selectNewColorCombosMix,
  selectCinematicGlowMixAll,
  shuffleCinematicGlowColors,
  resolveVisibleCaptionStyle,
  renderSkullPackControls,
  buildDisableSplitDecisions,
  topCrop,
  bottomCrop,
  activeSubtitleLang,
  onSyncCaptions,
  selectedAutoEditStyle,
  onSelectAutoEditStyle,
  isRunningAutoEdit,
  onRunAutoEdit,
  authUser,
  onOpenAuth,
  onApplyWatermarkToAll,
  onApplySignatureToAll,
  savedSignatures = [],
  onSaveSignature,
  onDeleteSavedSignature,
  onOpenBatchExport,
  resizeWatermarkImageToPng,
  savedPresets,
  onSavePreset,
  onImportPresets,
  onApplyPresetToClip,
  onApplyPresetToAllClips,
  onDeletePreset,
  highlightedToolAnchor,
}: StudioLeftSidebarProps) {
  const [mediaSubTab, setMediaSubTab] = useState<MediaSubTab>('assets');
  const [stockQuery, setStockQuery] = useState('cinematic nature');
  const [stockResults, setStockResults] = useState<StockMediaItem[]>([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockNotice, setStockNotice] = useState<string | null>(null);
  const [previewStockItem, setPreviewStockItem] = useState<StockMediaItem | null>(null);
  const [copiedStockId, setCopiedStockId] = useState<string | null>(null);
  const stockBootstrappedRef = useRef(false);

  const localImageInputRef = useRef<HTMLInputElement | null>(null);
  const localAudioInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedAudioElRef = useRef<HTMLAudioElement | null>(null);
  const [uploadedAudioPlaying, setUploadedAudioPlaying] = useState(false);

  const watermarkFileInputRef = useRef<HTMLInputElement | null>(null);
  const [watermarkDragOver, setWatermarkDragOver] = useState(false);
  const [watermarkAppliedNote, setWatermarkAppliedNote] = useState(false);
  const [watermarkError, setWatermarkError] = useState<string | null>(null);
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const [presetFeedback, setPresetFeedback] = useState<string | null>(null);
  const [presetImportError, setPresetImportError] = useState<string | null>(null);
  const [lastImportedPreset, setLastImportedPreset] = useState<SavedClipPreset | null>(null);
  const [presetDragOver, setPresetDragOver] = useState(false);
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);

  const isGamingContext =
    showAllSpecialtyTools || contentType === 'gaming' || contentType === 'general';

  const runStockSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? stockQuery).trim();
    if (!q) return;
    setStockQuery(q);
    setStockLoading(true);
    setStockError(null);
    setStockNotice(null);
    try {
      const res = await apiFetch(`/api/podcast/broll/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Stock search failed.');
      setStockResults(Array.isArray(data.results) ? data.results : []);
      if (data.notice) setStockNotice(String(data.notice));
    } catch (err) {
      setStockError(err instanceof Error ? err.message : 'Stock search failed.');
    } finally {
      setStockLoading(false);
    }
  };

  useEffect(() => {
    if (
      activeCategory === 'media' &&
      mediaSubTab === 'stock' &&
      !stockBootstrappedRef.current &&
      stockResults.length === 0
    ) {
      stockBootstrappedRef.current = true;
      void runStockSearch('cinematic mountain');
    }
  }, [activeCategory, mediaSubTab, stockResults.length]);

  const otherLibraryProjects = allProjects.filter((p) => p.id !== project.id);
  const activeCategoryMeta =
    LEFT_CATEGORIES.find((c) => c.id === activeCategory) || LEFT_CATEGORIES[1];

  const handleUploadImageAsset = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const pngDataUrl = await resizeWatermarkImageToPng(file);
      onUpdateClip(activeClip.id, {
        watermark: {
          enabled: true,
          type: 'image',
          imageDataUrl: pngDataUrl,
          position: activeClip.watermark?.position || 'top-right',
          opacity: activeClip.watermark?.opacity ?? 0.9,
          scale: activeClip.watermark?.scale ?? 1,
        },
      });
    } catch {
      // Ignore invalid image files
    }
  };

  const handleUploadAudioFile = (file: File | undefined) => {
    if (!file) return;
    const objUrl = URL.createObjectURL(file);
    onUpdateClip(activeClip.id, {
      uploadedAudioName: file.name,
      uploadedAudioUrl: objUrl,
    });
    setUploadedAudioPlaying(false);
  };

  const addStickerAsOverlay = (emoji: string) => {
    const clipDur = Math.max(1, activeClip.endTime - activeClip.startTime);
    const start = Number(
      Math.min(
        Math.max(activeClip.startTime, currentTime),
        Math.max(activeClip.startTime, activeClip.endTime - 1)
      ).toFixed(2)
    );
    const end = Number(Math.min(activeClip.endTime, start + Math.min(3, clipDur)).toFixed(2));
    const item: OnScreenTextItem = {
      id: `os_st_${Date.now().toString(36)}`,
      text: emoji,
      start,
      end,
    };
    onUpdateClip(activeClip.id, {
      onScreenTextEnabled: true,
      onScreenTexts: [...(activeClip.onScreenTexts || []), item],
    });
    onOpenRightTab('effects', 'onscreen');
  };

  const renderCategoryContent = () => {
    switch (activeCategory) {
      case 'media': {
        return (
          <div className="space-y-3">
            {/* Internal Media Tabs: Assets · Stock Media · B-Roll */}
            <div
              role="tablist"
              aria-label="Media source sections"
              className="grid grid-cols-3 gap-1 rounded-lg border border-[#242042] bg-[#131124] p-0.5"
            >
              {(
                [
                  { id: 'assets', label: 'Assets' },
                  { id: 'stock', label: 'Stock' },
                  { id: 'broll', label: 'B-Roll' },
                ] as Array<{ id: MediaSubTab; label: string }>
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  role="tab"
                  aria-selected={mediaSubTab === sub.id}
                  onClick={() => setMediaSubTab(sub.id)}
                  className={`py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    mediaSubTab === sub.id
                      ? 'bg-violet-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {mediaSubTab === 'assets' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">Uploaded Video</span>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      {formatDurationLabel(project.duration)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-[#2D2850] bg-[#0B0A17] overflow-hidden">
                    <div className="aspect-video bg-[#080712] relative flex items-center justify-center">
                      <img
                        src={apiUrl(
                          activeClip.thumbnailUrl || `/api/videos/${project.id}/thumbnail/0`
                        )}
                        alt={project.originalName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 font-mono text-[10px] text-white tabular-nums">
                        {project.clips.length} clips
                      </span>
                    </div>
                    <div className="p-2.5 space-y-1">
                      <p className="text-xs font-semibold text-white truncate">
                        {project.originalName}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {project.transcript.length} transcript lines · {activeClip.aspectRatio}
                      </p>
                    </div>
                  </div>

                  {allProjects.length > 1 && onSwitchProject && (
                    <div className="space-y-1">
                      <label
                        htmlFor="left-media-project-switch"
                        className="block text-[11px] font-medium text-slate-300"
                      >
                        Switch Project Asset
                      </label>
                      <select
                        id="left-media-project-switch"
                        value={project.id}
                        onChange={(e) => onSwitchProject(e.target.value)}
                        className="w-full rounded-lg border border-[#312C56] bg-[#0B0A17] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-violet-500 cursor-pointer"
                      >
                        {allProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.originalName} ({p.clips.length} clips)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    {onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('library')}
                        className="ui-btn-primary py-2 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Upload Video</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => localImageInputRef.current?.click()}
                      className="ui-btn-secondary border py-2 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                      <span>Add Image</span>
                    </button>
                    <input
                      ref={localImageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleUploadImageAsset(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                {/* Project Assets Summary */}
                <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Project Assets</span>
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
                      className="text-[11px] font-semibold text-violet-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>New Clip</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
                    <div className="rounded-lg border border-[#262344] bg-[#0E0C1D] px-2.5 py-2">
                      <span className="block text-[10px] text-slate-400">Source Frames</span>
                      <span className="font-mono font-semibold text-white">
                        {project.width}×{project.height}
                      </span>
                    </div>
                    <div className="rounded-lg border border-[#262344] bg-[#0E0C1D] px-2.5 py-2">
                      <span className="block text-[10px] text-slate-400">Exports Ready</span>
                      <span className="font-mono font-semibold text-white">
                        {exportsForProject.length}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {mediaSubTab === 'stock' && (
              <div className="space-y-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runStockSearch();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      aria-label="Search stock footage and photos"
                      value={stockQuery}
                      onChange={(e) => setStockQuery(e.target.value)}
                      placeholder="Search stock videos & photos..."
                      className="w-full h-8 rounded-lg border border-[#2B274B] bg-[#0B0A17] pl-8 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={stockLoading}
                    className="ui-btn-primary h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {stockLoading ? '...' : 'Search'}
                  </button>
                </form>

                <div className="flex flex-wrap gap-1">
                  {['Nature', 'Gaming', 'City Night', 'Tech', 'Podcast Studio'].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => void runStockSearch(tag)}
                      className="px-2 py-1 rounded-md border border-[#28244A] bg-[#141226] hover:border-violet-400/60 hover:text-white text-[11px] font-medium text-slate-300 cursor-pointer transition-colors"
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                {stockNotice && (
                  <p className="text-[11px] text-slate-400 leading-snug">{stockNotice}</p>
                )}
                {stockError && (
                  <p
                    role="alert"
                    className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-2.5 py-2"
                  >
                    {stockError}
                  </p>
                )}

                {previewStockItem && (
                  <div className="rounded-xl border border-violet-500/50 bg-[#141226] p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-white truncate">
                        {previewStockItem.title || previewStockItem.provider}
                      </span>
                      <button
                        type="button"
                        aria-label="Close stock preview"
                        onClick={() => setPreviewStockItem(null)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="aspect-video rounded-lg overflow-hidden bg-black">
                      {previewStockItem.mediaKind === 'video' ? (
                        <video
                          src={previewStockItem.downloadUrl}
                          controls
                          autoPlay
                          loop
                          muted
                          playsInline
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <img
                          src={previewStockItem.downloadUrl || previewStockItem.thumbUrl}
                          alt={previewStockItem.title || 'Stock preview'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard
                            ?.writeText(previewStockItem.downloadUrl)
                            .catch(() => undefined);
                          setCopiedStockId(previewStockItem.id);
                          window.setTimeout(() => setCopiedStockId(null), 1500);
                        }}
                        className="ui-btn-secondary border flex-1 py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {copiedStockId === previewStockItem.id ? 'Copied URL' : 'Copy URL'}
                        </span>
                      </button>
                      <a
                        href={previewStockItem.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="ui-btn-secondary border py-1.5 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        <span>Open</span>
                      </a>
                    </div>
                  </div>
                )}

                {stockLoading && stockResults.length === 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="aspect-video rounded-lg bg-[#141226] border border-[#232040] animate-pulse"
                      />
                    ))}
                  </div>
                ) : stockResults.length === 0 ? (
                  <div className="rounded-xl border border-[#262344] bg-[#141226] p-4 text-center space-y-2">
                    <Video className="w-6 h-6 text-violet-400 mx-auto" aria-hidden="true" />
                    <p className="text-xs text-slate-300">
                      Search royalty-free stock clips &amp; photos above.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {stockResults.map((item) => (
                      <div
                        key={item.id}
                        className="group relative rounded-lg border border-[#232040] bg-[#141226] overflow-hidden hover:border-violet-500/70 transition-all"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewStockItem(item)}
                          className="block w-full aspect-video relative bg-[#080712] cursor-pointer"
                        >
                          <img
                            src={item.thumbUrl}
                            alt={item.title || 'Stock media'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-white uppercase">
                            {item.mediaKind === 'video' ? 'VID' : 'IMG'}
                          </span>
                        </button>
                        <div className="px-2 py-1.5 flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-slate-300 truncate">{item.provider}</span>
                          {onNavigateTab && (
                            <button
                              type="button"
                              onClick={() => onNavigateTab('podcast')}
                              title="Use B-Roll inside Podcast Studio"
                              className="text-violet-300 hover:text-white font-semibold shrink-0 cursor-pointer"
                            >
                              B-Roll
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {mediaSubTab === 'broll' && (
              <div className="space-y-3">
                {/* Dual-Video Split-Screen Stack */}
                <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">Dual-Video Split Stack</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeClip.cropMode === 'split') {
                          onUpdateClip(activeClip.id, { cropMode: 'fill' });
                        } else {
                          onUpdateClip(activeClip.id, {
                            aspectRatio: '9:16',
                            cropMode: 'split',
                            splitSource: activeClip.splitSource || 'self',
                            splitRatio: activeClip.splitRatio ?? 0.42,
                            splitTopCrop: topCrop,
                            splitBottomCrop: bottomCrop,
                          });
                        }
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                        activeClip.cropMode === 'split'
                          ? 'bg-violet-600 text-white border-violet-500'
                          : 'bg-[#1B1833] text-slate-300 border-[#312C56]'
                      }`}
                    >
                      {activeClip.cropMode === 'split' ? 'Split ON' : 'Enable Split'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Pair gameplay, podcast cameras, or a secondary video in top/bottom split mode.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['self', 'project'] as const).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() =>
                          onUpdateClip(activeClip.id, {
                            cropMode: 'split',
                            splitSource: src,
                            splitSecondaryProjectId:
                              src === 'project'
                                ? activeClip.splitSecondaryProjectId || otherLibraryProjects[0]?.id
                                : activeClip.splitSecondaryProjectId,
                          })
                        }
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          (activeClip.splitSource || 'self') === src &&
                          activeClip.cropMode === 'split'
                            ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                            : 'bg-[#1B1833] text-slate-300 border-[#312C56]'
                        }`}
                      >
                        {src === 'self' ? 'Same Video' : '2nd Video'}
                      </button>
                    ))}
                  </div>
                  {activeClip.cropMode === 'split' && activeClip.splitSource === 'project' && (
                    otherLibraryProjects.length > 0 ? (
                      <select
                        aria-label="Secondary library video"
                        value={
                          activeClip.splitSecondaryProjectId || otherLibraryProjects[0]?.id || ''
                        }
                        onChange={(e) =>
                          onUpdateClip(activeClip.id, { splitSecondaryProjectId: e.target.value })
                        }
                        className="w-full rounded-lg border border-[#312C56] bg-[#0B0A17] px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-violet-500"
                      >
                        {otherLibraryProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.originalName} ({formatDurationLabel(p.duration)})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-2">
                        Upload another video in Library to stack a secondary stream.
                      </p>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenRightTab('video')}
                    className="w-full py-1.5 px-2.5 rounded-lg border border-[#312C56] bg-[#1B1833] hover:border-violet-400/60 text-[11px] font-medium text-violet-200 cursor-pointer"
                  >
                    Open Full Transform &amp; Split Inspector →
                  </button>
                </div>

                {onNavigateTab && (
                  <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
                    <span className="block text-xs font-semibold text-white">
                      Podcast Cutaway B-Roll
                    </span>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      Open the multi-camera Podcast Studio to auto-insert synced B-roll cutaways across dialogue.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('podcast')}
                      className="ui-btn-secondary border w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      Open Podcast Studio →
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      }

      case 'clips': {
        return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-white">
                AI Clips{' '}
                <span className="font-mono text-slate-400 ml-1 tabular-nums">
                  {project.clips.length}
                </span>
              </h2>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={reanalyzing}
                  onClick={onReanalyzeProject}
                  title="AI Auto Clipping — Re-detect clips across full video"
                  className="h-7 px-2 rounded-lg border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${reanalyzing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Auto Clip</span>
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
                  title="Create custom clip starting at playhead"
                  className="h-7 px-2 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 text-white inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>New</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder="Search clips or hooks..."
                  className="w-full h-8 rounded-lg border border-[#2B274B] bg-[#0B0A17] pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="flex items-center rounded-lg bg-[#17142D] p-0.5 border border-[#28244A] shrink-0">
                {(['hook', 'score', 'time'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => onSortByChange(opt)}
                    className={`px-1.5 py-1 text-[10px] font-medium rounded-md cursor-pointer capitalize ${
                      sortBy === opt
                        ? 'bg-violet-600 text-white font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {onDetectProjectHooks && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={Boolean(isDetectingProjectHooks)}
                  onClick={() => void onDetectProjectHooks('clips')}
                  className="flex-1 h-7 rounded-lg border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 inline-flex items-center justify-center gap-1 px-2 text-[11px] font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Zap className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                  <span>
                    {isDetectingProjectHooks === 'clips' ? 'Scanning...' : 'Scan 2s Hooks'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(isDetectingProjectHooks)}
                  onClick={() => void onDetectProjectHooks('discover')}
                  className="h-7 rounded-lg border border-[#2B274B] bg-[#17142D] hover:border-violet-400/50 text-slate-200 inline-flex items-center justify-center gap-1 px-2 text-[11px] font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3 text-violet-400" aria-hidden="true" />
                  <span>
                    {isDetectingProjectHooks === 'discover' ? 'Finding...' : 'Find >80'}
                  </span>
                </button>
              </div>
            )}

            {sortedClips.length === 0 ? (
              <div className="rounded-xl border border-[#262344] bg-[#141226] p-4 text-center space-y-2">
                <Film className="w-5 h-5 text-slate-500 mx-auto" aria-hidden="true" />
                <p className="text-xs text-slate-300">No clips match your filter.</p>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchQueryChange('')}
                    className="text-[11px] text-violet-300 hover:text-white underline cursor-pointer"
                  >
                    Clear search filter
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {onOpenBatchExport && sortedClips.length > 0 && (
                  <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[#232040] bg-[#0B0A17] px-2 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBatchSelectedIds(project.clips.map((c) => c.id))}
                        className="text-[10px] font-medium text-slate-300 hover:text-white cursor-pointer"
                      >
                        Select All
                      </button>
                      {batchSelectedIds.length > 0 && (
                        <>
                          <span className="text-slate-600">·</span>
                          <button
                            type="button"
                            onClick={() => setBatchSelectedIds([])}
                            className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                          >
                            Clear
                          </button>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={batchSelectedIds.length === 0}
                      onClick={() => onOpenBatchExport(batchSelectedIds)}
                      className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-[10px] font-semibold text-white cursor-pointer"
                    >
                      Export ({batchSelectedIds.length})
                    </button>
                  </div>
                )}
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
                      className={`group p-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
                        isActive
                          ? 'bg-[#191533] border-violet-500/85 ring-1 ring-violet-500/35'
                          : 'bg-[#131124] border-[#232040] hover:border-violet-400/50 hover:bg-[#17142E]'
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Select ${clip.title} for batch export`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setBatchSelectedIds((prev) =>
                            prev.includes(clip.id)
                              ? prev.filter((id) => id !== clip.id)
                              : [...prev, clip.id]
                          );
                        }}
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border cursor-pointer ${
                          batchSelectedIds.includes(clip.id) || isActive
                            ? batchSelectedIds.includes(clip.id)
                              ? 'bg-emerald-600 border-emerald-400 text-white'
                              : 'bg-violet-600/40 border-violet-400 text-white'
                            : 'border-[#393363] bg-[#0B0A17]'
                        }`}
                      >
                        {(batchSelectedIds.includes(clip.id) || isActive) && (
                          <Check className="w-3 h-3" />
                        )}
                      </button>

                      <div className="w-14 h-11 rounded-lg overflow-hidden bg-[#080712] border border-[#2D2850] shrink-0 relative flex items-center justify-center">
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
                        <button
                          type="button"
                          title="Preview clip from start"
                          aria-label={`Preview ${clip.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectClip(clip.id);
                            onSeekTo(clip.startTime);
                          }}
                          className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 text-white" aria-hidden="true" />
                        </button>
                        <span className="absolute bottom-0.5 right-0.5 z-20 px-1 py-0.5 rounded bg-black/85 font-mono text-[9px] text-white tabular-nums leading-none pointer-events-none">
                          {formatDurationLabel(clip.endTime - clip.startTime)}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-semibold text-white truncate">{clip.title}</p>
                        <p className="text-[10px] text-slate-400 font-mono tabular-nums">
                          {formatTimecode(clip.startTime)} – {formatTimecode(clip.endTime)}
                        </p>
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                onSeekTo(hookWin.hookTimestampStart);
                              }}
                              className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold tabular-nums cursor-pointer ${
                                hookTone.isPriority ? 'text-emerald-300' : 'text-violet-300'
                              }`}
                            >
                              {hookTone.isPriority && <Zap className="w-2.5 h-2.5" aria-hidden="true" />}
                              <span>Hook {hookScore}</span>
                            </button>
                            {isClipExported && (
                              <span className="text-[9px] font-mono text-emerald-400">
                                · Exported
                              </span>
                            )}
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold shrink-0 ${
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
            )}
          </div>
        );
      }

      case 'audio': {
        const clipDur = Math.max(0.5, activeClip.endTime - activeClip.startTime);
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
        const plan = computeBackgroundMusicPlan(
          clipDur,
          'joyful-chess',
          activeClip.backgroundMusicStartBoundSec ?? 46,
          activeClip.backgroundMusicEndSec ?? 113,
          hitClipSec
        );
        return (
          <div className="space-y-4">
            {/* Uploaded Audio Track */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>Uploaded Audio</span>
                </span>
                <button
                  type="button"
                  onClick={() => localAudioInputRef.current?.click()}
                  className="h-6 px-2 rounded border border-[#312C56] bg-[#1B1833] hover:border-violet-400/50 text-[10px] font-semibold text-slate-200 cursor-pointer"
                >
                  Upload Audio
                </button>
                <input
                  ref={localAudioInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadAudioFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              {activeClip.uploadedAudioUrl ? (
                <div className="rounded-lg border border-[#2B274B] bg-[#0B0A17] p-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-white truncate">
                      {activeClip.uploadedAudioName || 'Custom Audio Track'}
                    </p>
                    <p className="text-[10px] text-slate-400">Custom audio attached</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const el = uploadedAudioElRef.current;
                        if (!el) return;
                        if (uploadedAudioPlaying) {
                          el.pause();
                          setUploadedAudioPlaying(false);
                        } else {
                          void el.play();
                          setUploadedAudioPlaying(true);
                        }
                      }}
                      className="px-2 py-1 rounded bg-violet-600 text-white text-[10px] font-semibold cursor-pointer"
                    >
                      {uploadedAudioPlaying ? 'Pause' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        uploadedAudioElRef.current?.pause();
                        setUploadedAudioPlaying(false);
                        onUpdateClip(activeClip.id, {
                          uploadedAudioName: undefined,
                          uploadedAudioUrl: undefined,
                        });
                      }}
                      aria-label="Remove uploaded audio"
                      className="p-1 text-slate-400 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <audio
                    ref={uploadedAudioElRef}
                    src={activeClip.uploadedAudioUrl}
                    onEnded={() => setUploadedAudioPlaying(false)}
                    className="hidden"
                  />
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Import MP3, WAV, or voiceover stems for preview alongside project audio.
                </p>
              )}
            </div>

            {/* Background Music Library */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Music className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-white truncate">
                    Background Music Library
                  </span>
                </div>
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
                  className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                    musicOn
                      ? 'bg-violet-600 text-white border-violet-500'
                      : 'bg-[#1B1833] text-slate-300 border-[#312C56]'
                  }`}
                >
                  {musicOn ? 'ON' : 'OFF'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                joyful — chess (super slowed) · ends synced at 1:53 drop
              </p>
              {musicOn && plan && (
                <div className="space-y-1.5 pt-1 border-t border-[#262344]">
                  <div className="text-[10px] font-mono text-slate-300 tabular-nums">
                    Slice: {formatMusicClock(plan.effectiveStartSec)} →{' '}
                    {formatMusicClock(plan.effectiveEndSec)}
                  </div>
                  <input
                    type="range"
                    aria-label="Music volume"
                    min={0.05}
                    max={1}
                    step={0.02}
                    value={activeClip.backgroundMusicVolume ?? 0.42}
                    onChange={(e) =>
                      onUpdateClip(activeClip.id, { backgroundMusicVolume: Number(e.target.value) })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Searchable Sound Effects Library */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Sound Effects Library</span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {SFX_CATALOG.length} sounds
                </span>
              </div>

              {isGamingContext && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => addSfxAtPlayhead('ding', 'green')}
                    className="px-2 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-[11px] font-semibold cursor-pointer text-left truncate"
                  >
                    + Green + Ding
                  </button>
                  <button
                    type="button"
                    onClick={() => addSfxAtPlayhead('boom', 'red')}
                    className="px-2 py-1.5 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-200 text-[11px] font-semibold cursor-pointer text-left truncate"
                  >
                    + Red + Boom
                  </button>
                </div>
              )}

              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={sfxSearch}
                  onChange={(e) => onSfxSearchChange(e.target.value)}
                  placeholder="Filter SFX (undertaker, boom, swoosh)..."
                  className="w-full h-8 rounded-lg border border-[#312C56] bg-[#0B0A17] pl-8 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="space-y-1 max-h-64 overflow-y-auto pr-0.5">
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
                    className="flex items-center rounded-lg border border-[#262344] bg-[#1B1833] overflow-hidden hover:border-violet-400/50"
                  >
                    <button
                      type="button"
                      title={`Preview ${sfx.label}`}
                      aria-label={`Preview ${sfx.label}`}
                      onClick={() => previewSfx(sfx.id)}
                      className="p-2 text-violet-300 hover:bg-violet-600 hover:text-white border-r border-[#262344] cursor-pointer shrink-0"
                    >
                      <Play className="w-3 h-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => addSfxAtPlayhead(sfx.id)}
                      className="flex-1 text-left px-2.5 py-1.5 min-w-0 cursor-pointer hover:bg-[#231F42]"
                    >
                      <p className="text-xs font-medium text-white truncate">+ {sfx.label}</p>
                      <p className="text-[10px] text-slate-400 truncate">{sfx.vibe}</p>
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onOpenRightTab('audio')}
                className="w-full py-1.5 px-2.5 rounded-lg border border-[#312C56] bg-[#1B1833] hover:border-violet-400/60 text-[11px] font-medium text-violet-200 cursor-pointer"
              >
                Open Audio Polish &amp; Cues ({activeClip.sfxCues?.length || 0}) →
              </button>
            </div>
          </div>
        );
      }

      case 'text': {
        return (
          <div className="space-y-4">
            {/* Quick Text & Caption Actions */}
            <div className="grid grid-cols-2 gap-1.5">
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
                  const item: OnScreenTextItem = {
                    id: `os_${Date.now().toString(36)}`,
                    text: 'POV: trying to act normal',
                    start,
                    end,
                  };
                  onUpdateClip(activeClip.id, {
                    onScreenTextEnabled: true,
                    onScreenTexts: [...(activeClip.onScreenTexts || []), item],
                  });
                  onOpenRightTab('effects', 'onscreen');
                }}
                className="ui-btn-primary py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>On-Screen Text</span>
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
                  const beat: CaptionBeat = {
                    id: `cap_man_${Date.now().toString(36)}`,
                    start,
                    end,
                    text: 'New caption beat',
                  };
                  onUpdateClip(activeClip.id, {
                    captions: [...activeClip.captions, beat].sort((a, b) => a.start - b.start),
                    captionStyle: resolveVisibleCaptionStyle(activeClip),
                  });
                  onOpenRightTab('captions');
                }}
                className="ui-btn-secondary border py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Subtitles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Caption</span>
              </button>
            </div>

            {/* Glow Mix Presets */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
              <span className="block text-xs font-semibold text-white">Cinematic Glow Combos</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    selectNewColorCombosMix();
                    onOpenRightTab('captions');
                  }}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs border cursor-pointer font-semibold flex items-center justify-center gap-1.5 ${
                    isNewColorCombosActive
                      ? 'bg-violet-600 text-white border-violet-500'
                      : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60'
                  }`}
                >
                  <span>5-Color Glow</span>
                </button>
                {(isNewColorCombosActive || isCinematicGlowMixActive) && (
                  <button
                    type="button"
                    onClick={shuffleCinematicGlowColors}
                    className="ui-btn-secondary border py-2 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    Shuffle
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  selectCinematicGlowMixAll();
                  onOpenRightTab('captions');
                }}
                className={`w-full py-2 px-2.5 rounded-lg text-xs border cursor-pointer font-semibold ${
                  isCinematicGlowMixActive
                    ? 'bg-violet-600 text-white border-violet-500'
                    : 'bg-[#1B1833] text-slate-200 border-[#312C56] hover:border-violet-400/60'
                }`}
              >
                Mix 3 Cinematic Glow Subtitles
              </button>
            </div>

            {/* Kinetic Caption Presets */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
              <span className="block text-xs font-semibold text-white">Caption Style Presets</span>
              <div className="grid grid-cols-2 gap-1.5">
                {captionStyleChoices.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onUpdateClip(activeClip.id, { captionStyle: st.id });
                      onOpenRightTab('captions');
                    }}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-medium text-left border cursor-pointer truncate ${
                      activeClip.captionStyle === st.id
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                        : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* On-Screen Overlay Styles */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
              <span className="block text-xs font-semibold text-white">
                On-Screen Text Styles
              </span>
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
                    onClick={() => {
                      onUpdateClip(activeClip.id, {
                        onScreenTextEnabled: true,
                        onScreenTextStyle: st.id,
                      });
                      onOpenRightTab('effects', 'onscreen');
                    }}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-medium text-left border cursor-pointer truncate ${
                      (activeClip.onScreenTextStyle || 'white-box') === st.id &&
                      activeClip.onScreenTextEnabled
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                        : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Hook Banners */}
            {(isGamingContext || activeClip.gamingHookBanner?.enabled) && (
              <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">Hook Banner</span>
                  <button
                    type="button"
                    onClick={() => {
                      const enabled = !activeClip.gamingHookBanner?.enabled;
                      onUpdateClip(activeClip.id, {
                        gamingHookBanner: {
                          ...DEFAULT_GAMING_HOOK_BANNER,
                          ...(activeClip.gamingHookBanner || {}),
                          enabled,
                          text:
                            activeClip.gamingHookBanner?.text?.trim() ||
                            formatHookLinesFromText(
                              activeClip.hook || activeClip.title || DEFAULT_GAMING_HOOK_BANNER.text
                            ),
                        },
                      });
                      if (enabled) onOpenRightTab('effects', 'hook');
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
                      activeClip.gamingHookBanner?.enabled
                        ? 'bg-violet-600 text-white border-violet-500'
                        : 'bg-[#1B1833] text-slate-300 border-[#312C56]'
                    }`}
                  >
                    {activeClip.gamingHookBanner?.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenRightTab('effects', 'hook')}
                  className="w-full py-1.5 px-2.5 rounded-lg border border-[#312C56] bg-[#1B1833] hover:border-violet-400/60 text-[11px] font-medium text-violet-200 cursor-pointer"
                >
                  Customize Hook Banner →
                </button>
              </div>
            )}
          </div>
        );
      }

      case 'elements': {
        return (
          <div className="space-y-4">
            {/* Stickers Quick Insert */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                  <Sticker className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>Stickers &amp; Reactions</span>
                </span>
                <span className="text-[10px] text-slate-400">Insert at playhead</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {STICKER_QUICK_ITEMS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => addStickerAsOverlay(em)}
                    className="h-9 rounded-lg border border-[#28244A] bg-[#1B1833] hover:border-violet-400/60 text-lg flex items-center justify-center cursor-pointer transition-colors"
                    title={`Insert ${em} sticker at playhead`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            {/* Overlays & Pinned Badge */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="elements-pinned-tag" className="text-xs font-semibold text-white">
                  Pinned Overlay Tag
                </label>
                {activeClip.pinnedTag && (
                  <button
                    type="button"
                    onClick={() => onUpdateClip(activeClip.id, { pinnedTag: '' })}
                    className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                id="elements-pinned-tag"
                type="text"
                maxLength={40}
                value={activeClip.pinnedTag || ''}
                onChange={(e) => onUpdateClip(activeClip.id, { pinnedTag: e.target.value })}
                placeholder="e.g. GTA 6, PODCAST, LIVE CLIP"
                className="w-full rounded-lg border border-[#312C56] bg-[#0B0A17] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
              />
              <div className="flex flex-wrap gap-1.5">
                {['GTA 6', 'VALORANT', 'CLUTCH', 'PODCAST'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onUpdateClip(activeClip.id, { pinnedTag: tag })}
                    className="px-2 py-0.5 rounded bg-[#1B1833] border border-[#312C56] hover:bg-violet-600 hover:text-white text-[10px] font-medium text-slate-300 cursor-pointer"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Visual Elements & Skull Ending Assets */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2.5">
              <span className="block text-xs font-semibold text-white">
                Ending Graphics &amp; Skull Assets
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'none', label: 'None' },
                    { id: 'busted', label: 'Busted' },
                    { id: 'wasted', label: 'Wasted' },
                    { id: 'tbc', label: 'To Be Cont.' },
                    { id: 'skull', label: 'Skull Pack' },
                  ] as Array<{ id: EndingEffect; label: string }>
                ).map((ef) => (
                  <button
                    key={ef.id}
                    type="button"
                    onClick={() => onUpdateClip(activeClip.id, { endingEffect: ef.id })}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer truncate ${
                      ef.id === 'none' ? 'col-span-2' : ''
                    } ${
                      (activeClip.endingEffect || 'none') === ef.id
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                        : 'bg-[#1B1833] text-slate-300 border-[#262344] hover:border-violet-400/50 hover:text-white'
                    }`}
                  >
                    {ef.label}
                  </button>
                ))}
              </div>

              {activeClip.endingEffect && activeClip.endingEffect !== 'none' && (
                <div className="space-y-2 pt-2 border-t border-[#262344]">
                  {activeClip.endingEffect !== 'skull' ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">Stamp Emoji</span>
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
                          className="px-2 py-1 rounded text-[10px] font-semibold cursor-pointer border bg-violet-600/25 border-violet-500/60 text-violet-100 hover:bg-violet-600 hover:text-white"
                        >
                          Auto
                        </button>
                        {['', '😂', '💀', '🔥', '🤯'].map((em) => (
                          <button
                            key={em || 'none'}
                            type="button"
                            onClick={() => onUpdateClip(activeClip.id, { endingEmoji: em })}
                            className={`px-2 py-1 rounded text-xs cursor-pointer border ${
                              (activeClip.endingEmoji || '') === em
                                ? 'bg-violet-600 border-violet-500 text-white font-semibold'
                                : 'bg-[#1B1833] border-[#262344] text-slate-300'
                            }`}
                          >
                            {em || 'None'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <span className="block text-[10px] font-medium text-slate-400">
                          Skull Framing
                        </span>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'auto', label: 'Auto' },
                              { id: 'split', label: 'Split' },
                              { id: 'fill', label: 'Full' },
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
                                  ? 'bg-violet-600 text-white border-violet-500'
                                  : 'bg-[#1B1833] text-slate-300 border-[#312C56]'
                              }`}
                            >
                              {fr.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      {renderSkullPackControls(false)}
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => onOpenRightTab('effects')}
                className="w-full py-1.5 px-2.5 rounded-lg border border-[#312C56] bg-[#1B1833] hover:border-violet-400/60 text-[11px] font-medium text-violet-200 cursor-pointer"
              >
                Open Full Effects, Transitions &amp; Color →
              </button>
            </div>

            {/* Streamer / Edit Presets */}
            {isGamingContext && (
              <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-2">
                <span className="block text-xs font-semibold text-white">
                  Quick Visual Element Kits
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    {
                      id: 'gta-rage',
                      title: 'Speed Viral GTA',
                      desc: 'Flash + Busted',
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
                      desc: 'Beat Zoom + Wasted',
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
                  ].map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        onUpdateClip(activeClip.id, tpl.patch);
                        if (activeClip.captions.length === 0) {
                          void onSyncCaptions({ ...activeClip, ...tpl.patch }, activeSubtitleLang);
                        }
                      }}
                      className="text-left rounded-lg border border-[#262344] bg-[#1B1833] hover:bg-violet-600 hover:border-violet-500 group/tpl p-2 transition-all cursor-pointer"
                    >
                      <p className="text-[11px] font-semibold text-white">{tpl.title}</p>
                      <p className="text-[10px] text-slate-400 group-hover/tpl:text-violet-100">
                        {tpl.desc}
                      </p>
                    </button>
                  ))}
                </div>

                {onRunAutoEdit && (
                  <div className="pt-2 border-t border-[#262344] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-200">
                        Auto Scene Cuts
                      </span>
                      <select
                        aria-label="Scene cut preset"
                        value={selectedAutoEditStyle}
                        onChange={(e) => onSelectAutoEditStyle(e.target.value as AiEditStyle)}
                        className="rounded border border-[#312C56] bg-[#0B0A17] px-1.5 py-0.5 text-[10px] text-slate-200"
                      >
                        {AI_EDIT_STYLES.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={isRunningAutoEdit}
                      onClick={() => void onRunAutoEdit()}
                      className="ui-btn-primary w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isRunningAutoEdit ? 'Building Cuts...' : 'Apply Scene Transitions'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      }

      case 'brand':
      default: {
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
          onUpdateClip(activeClip.id, { watermark: { ...wm, ...patch } });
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
            updateWm({ enabled: true, type: 'image', imageDataUrl: pngDataUrl });
          } catch (err) {
            setWatermarkError(err instanceof Error ? err.message : 'Could not load watermark image.');
          }
        };

        return (
          <div className="space-y-4">
            {/* Logo & Watermark */}
            <div className="rounded-xl border border-[#262344] bg-[#141226] p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <ImageIcon className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>Logo &amp; Watermark</span>
                </div>
                <button
                  type="button"
                  onClick={() => updateWm({ enabled: !wm.enabled })}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-semibold cursor-pointer border ${
                    wm.enabled
                      ? 'bg-violet-600 text-white border-violet-500'
                      : 'bg-[#1B1833] border-[#312C56] text-slate-400'
                  }`}
                >
                  {wm.enabled ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(['image', 'text'] as const).map((tOpt) => (
                  <button
                    key={tOpt}
                    type="button"
                    onClick={() => updateWm({ type: tOpt, enabled: true })}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      wm.type === tOpt
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                        : 'bg-[#1B1833] text-slate-300 border-[#262344]'
                    }`}
                  >
                    {tOpt === 'image' ? 'Logo Image' : 'Text Watermark'}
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
                    className={`rounded-lg border border-dashed p-3 text-center cursor-pointer ${
                      watermarkDragOver
                        ? 'border-violet-500 bg-violet-500/15'
                        : 'border-[#312C56] bg-[#0B0A17]'
                    }`}
                  >
                    {wm.imageDataUrl ? (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={wm.imageDataUrl}
                            alt="Watermark preview"
                            className="w-9 h-9 object-contain rounded bg-[#1B1833] p-1 border border-[#312C56]"
                          />
                          <span className="text-[11px] font-semibold text-white truncate">
                            Logo ready
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateWm({ imageDataUrl: undefined, enabled: false });
                          }}
                          className="px-2 py-1 rounded text-[10px] border border-[#312C56] text-slate-300 hover:text-red-400 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="py-1 space-y-1">
                        <Upload className="w-4 h-4 text-slate-400 mx-auto" aria-hidden="true" />
                        <p className="text-[11px] text-slate-200">
                          Drop logo or click to upload
                        </p>
                      </div>
                    )}
                  </div>
                  {watermarkError && <p className="text-[11px] text-red-400">{watermarkError}</p>}
                </div>
              ) : (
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
                  placeholder="@yourchannel or Brand"
                  className="w-full rounded-lg border border-[#312C56] bg-[#0B0A17] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                />
              )}

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'tl', label: 'Top L', pos: 'top-left', x: 0, y: 0 },
                    { id: 'tr', label: 'Top R', pos: 'top-right', x: 100, y: 0 },
                    { id: 'cc', label: 'Center', pos: 'center', x: 50, y: 50 },
                    { id: 'br', label: 'Bot R', pos: 'bottom-right', x: 100, y: 100 },
                  ] as Array<{
                    id: string;
                    label: string;
                    pos: WatermarkPosition;
                    x: number;
                    y: number;
                  }>
                ).map((snap) => (
                  <button
                    key={snap.id}
                    type="button"
                    onClick={() => updateWm({ position: snap.pos, x: snap.x, y: snap.y })}
                    className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                      Math.abs(resolvedWmX - snap.x) < 1.5 && Math.abs(resolvedWmY - snap.y) < 1.5
                        ? 'bg-violet-600 text-white border-violet-500 font-semibold'
                        : 'bg-[#1B1833] text-slate-300 border-[#262344]'
                    }`}
                  >
                    {snap.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="text-slate-400">Position X</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {Math.round(resolvedWmX)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Logo horizontal position X"
                    min={0}
                    max={100}
                    step={0.5}
                    value={resolvedWmX}
                    onChange={(e) =>
                      updateWm({
                        position: 'custom',
                        x: Number(e.target.value),
                        y: resolvedWmY,
                      })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <CompactNumberInput
                    ariaLabel="Logo X coordinate percent"
                    value={resolvedWmX}
                    min={0}
                    max={100}
                    step={0.5}
                    decimals={1}
                    suffix="%"
                    onChange={(v) =>
                      updateWm({
                        position: 'custom',
                        x: Math.max(0, Math.min(100, v)),
                        y: resolvedWmY,
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="text-slate-400">Position Y</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {Math.round(resolvedWmY)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Logo vertical position Y"
                    min={0}
                    max={100}
                    step={0.5}
                    value={resolvedWmY}
                    onChange={(e) =>
                      updateWm({
                        position: 'custom',
                        x: resolvedWmX,
                        y: Number(e.target.value),
                      })
                    }
                    className="w-full accent-violet-500 cursor-pointer"
                  />
                  <CompactNumberInput
                    ariaLabel="Logo Y coordinate percent"
                    value={resolvedWmY}
                    min={0}
                    max={100}
                    step={0.5}
                    decimals={1}
                    suffix="%"
                    onChange={(v) =>
                      updateWm({
                        position: 'custom',
                        x: resolvedWmX,
                        y: Math.max(0, Math.min(100, v)),
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="text-[10px] text-slate-400">Size</span>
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
                <div className="space-y-1">
                  <span className="text-[10px] text-slate-400">Opacity</span>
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

            {/* Independent Creator Signature / Sign Overlay */}
            <div className="rounded-xl border border-[#242042] bg-[#0F0D1F] p-3">
              <SignaturePanel
                signature={activeClip.signature}
                clipDuration={Math.max(1, activeClip.endTime - activeClip.startTime)}
                savedSignatures={savedSignatures}
                onChange={(nextSig) => onUpdateClip(activeClip.id, { signature: nextSig })}
                onSaveSignature={onSaveSignature || (() => undefined)}
                onDeleteSavedSignature={onDeleteSavedSignature || (() => undefined)}
                onApplyToAll={onApplySignatureToAll}
              />
            </div>

            {/* Saved Branding Presets */}
            <div
              id="tool-normal-presets"
              data-tool-anchor="tool-normal-presets"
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
                    setPresetFeedback(`Imported "${res.imported[0].name}"`);
                    window.setTimeout(() => setPresetFeedback(null), 2500);
                  })
                  .catch(() => setPresetImportError('Failed to read preset file.'));
              }}
              className={`rounded-xl border p-3 space-y-2.5 ${
                highlightedToolAnchor === 'tool-normal-presets'
                  ? 'border-violet-500 ring-2 ring-violet-500/30 bg-[#141226]'
                  : presetDragOver
                  ? 'border-violet-500 bg-violet-500/15'
                  : 'border-[#262344] bg-[#141226]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                  <span>Branding Presets ({savedPresets.length})</span>
                </span>
                {presetFeedback && (
                  <span className="text-[10px] font-semibold text-emerald-400">
                    {presetFeedback}
                  </span>
                )}
              </div>

              <input
                ref={presetFileInputRef}
                type="file"
                accept=".json,.klipcut-preset.json,application/json"
                className="hidden"
                aria-label="Upload Branding Preset file"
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
                    setPresetFeedback(`Imported "${res.imported[0].name}"`);
                    window.setTimeout(() => setPresetFeedback(null), 2500);
                  } catch {
                    setPresetImportError('Failed to read uploaded preset file.');
                  }
                }}
              />

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="Preset name..."
                  className="flex-1 min-w-0 rounded-lg border border-[#312C56] bg-[#0B0A17] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  disabled={isSavingPreset || !onSavePreset}
                  onClick={async () => {
                    if (!onSavePreset || isSavingPreset) return;
                    const finalName =
                      presetNameInput.trim() || `Brand Kit #${savedPresets.length + 1}`;
                    setIsSavingPreset(true);
                    try {
                      await onSavePreset(finalName, activeClip, videoMode);
                      setPresetNameInput('');
                      setPresetFeedback('Saved!');
                      window.setTimeout(() => setPresetFeedback(null), 2000);
                    } finally {
                      setIsSavingPreset(false);
                    }
                  }}
                  className="ui-btn-primary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  Save
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {onImportPresets && (
                  <button
                    type="button"
                    onClick={() => presetFileInputRef.current?.click()}
                    className="ui-btn-secondary border px-2 py-1 rounded text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" aria-hidden="true" />
                    <span>Import</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const p: SavedClipPreset = {
                      id: `preset_${Date.now().toString(36)}`,
                      name: (presetNameInput.trim() || activeClip.title || 'Studio Setup').slice(
                        0,
                        60
                      ),
                      createdAt: new Date().toISOString(),
                      settings: extractPresetSettingsFromClip(activeClip, videoMode),
                    };
                    downloadPresetJsonFile(
                      buildPresetExportBundle([p]),
                      makePresetExportFilename(p.name)
                    );
                  }}
                  className="ui-btn-secondary border px-2 py-1 rounded text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>Export Current</span>
                </button>
              </div>

              {presetImportError && <p className="text-[10px] text-red-300">{presetImportError}</p>}

              {lastImportedPreset && (
                <div className="rounded border border-emerald-500/35 bg-emerald-500/10 p-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-emerald-300 truncate">
                    {lastImportedPreset.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyPresetToClip?.(activeClip.id, lastImportedPreset);
                      setLastImportedPreset(null);
                    }}
                    className="ui-btn-primary px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}

              {savedPresets.length > 0 && (
                <div className="max-h-40 overflow-y-auto divide-y divide-[#262344] border border-[#262344] rounded-lg bg-[#0B0A17]">
                  {savedPresets.map((preset) => (
                    <div key={preset.id} className="p-2 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-white truncate">
                          {preset.name}
                        </span>
                        {onDeletePreset && (
                          <button
                            type="button"
                            onClick={() => onDeletePreset(preset.id)}
                            className="text-slate-400 hover:text-red-400 cursor-pointer"
                            aria-label={`Delete preset ${preset.name}`}
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 truncate">
                        {describePresetSettings(preset.settings)}
                      </p>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => onApplyPresetToClip?.(activeClip.id, preset)}
                          className="ui-btn-secondary border py-1 rounded text-[10px] font-semibold cursor-pointer"
                        >
                          Apply Clip
                        </button>
                        <button
                          type="button"
                          onClick={() => onApplyPresetToAllClips?.(preset)}
                          className="ui-btn-primary py-1 rounded text-[10px] font-semibold cursor-pointer"
                        >
                          All ({project.clips.length})
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {!authUser && onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="text-[10px] font-semibold text-violet-300 underline cursor-pointer"
                >
                  Sign in to sync brand &amp; presets across devices
                </button>
              )}
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div className="flex flex-col lg:flex-row lg:h-full lg:w-full min-w-0 min-h-0 overflow-hidden shrink-0 bg-[#0B0A16] border-b lg:border-b-0 lg:border-r border-[#1E1A36]">
      {/* Exact 6-Category Left Rail */}
      <nav
        aria-label="Editor asset categories"
        className="flex lg:flex-col items-center justify-start gap-1 p-1.5 border-b lg:border-b-0 lg:border-r border-[#1E1A36] bg-[#090813] overflow-x-auto lg:overflow-y-auto no-scrollbar lg:w-[68px] shrink-0"
      >
        {LEFT_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                if (active && collapsed) {
                  onToggleCollapsed();
                } else if (!active) {
                  onSelectCategory(cat.id);
                  if (collapsed) onToggleCollapsed();
                }
              }}
              aria-pressed={active}
              title={cat.label}
              className={`px-2.5 lg:px-1 py-2 rounded-xl flex flex-col items-center justify-center gap-1 cursor-pointer transition-all shrink-0 lg:w-full ${
                active
                  ? 'bg-gradient-to-br from-violet-600 to-purple-600 text-white shadow-md shadow-violet-950/60'
                  : 'text-slate-400 hover:text-white hover:bg-[#17142D]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                {cat.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Asset Browser Panel */}
      {!collapsed && (
        <aside
          aria-label={`${activeCategoryMeta.label} workspace`}
          className="w-full lg:flex-1 lg:min-w-0 flex flex-col min-h-0 max-h-[320px] lg:max-h-none bg-[#0D0B1B] overflow-hidden"
        >
          <div className="px-3 py-2.5 border-b border-[#1E1A36] bg-[#110F22] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <activeCategoryMeta.icon
                className="w-4 h-4 text-violet-400 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-xs font-semibold text-white truncate">
                {activeCategoryMeta.label}
              </h2>
            </div>
            <button
              type="button"
              onClick={onToggleCollapsed}
              title="Collapse asset browser"
              aria-label="Collapse asset browser"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#1D1936] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden p-3">
            {renderCategoryContent()}
          </div>
        </aside>
      )}

      {collapsed && (
        <button
          type="button"
          onClick={onToggleCollapsed}
          title={`Expand ${activeCategoryMeta.label}`}
          aria-label={`Expand ${activeCategoryMeta.label}`}
          className="hidden lg:flex w-6 items-center justify-center bg-[#0D0B1B] hover:bg-[#16132C] text-slate-400 hover:text-white border-r border-[#1E1A36] cursor-pointer shrink-0"
        >
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
