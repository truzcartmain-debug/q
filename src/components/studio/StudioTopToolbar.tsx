import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Columns3,
  Download,
  Gamepad2,
  Loader2,
  Maximize2,
  Mic2,
  PanelLeft,
  Redo2,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  UserSquare2,
} from 'lucide-react';
import type { WorkspaceTab } from '../TopBar';
import type {
  ClipCandidate,
  StudioContentType,
  StudioPreviewQuality,
  VideoProject,
} from '../../types';
import { formatDurationLabel } from '../../utils/format';
import { StudioToolSearchAndBrowser } from '../StudioToolSystem';
import type { StudioToolItem } from '../../lib/toolCatalog';

export type StudioLayoutMode = 'default' | 'wide-preview' | 'cinema';

const CONTENT_TYPE_OPTIONS: Array<{
  id: StudioContentType;
  label: string;
  icon: React.FC<{ className?: string }>;
  tooltip: string;
}> = [
  {
    id: 'gaming',
    label: 'Gaming',
    icon: Gamepad2,
    tooltip: 'Gaming & stream highlights (Hook banners, rage flash, beat zoom, skull ending)',
  },
  {
    id: 'podcast',
    label: 'Podcast',
    icon: Mic2,
    tooltip: 'Podcast & interview clips (Speaker framing, B-roll, voice polish & ducking)',
  },
  {
    id: 'talking-head',
    label: 'Talking Head',
    icon: UserSquare2,
    tooltip: 'Solo creator & commentary (Face framing, captions, voice clarity)',
  },
  {
    id: 'general',
    label: 'General',
    icon: SlidersHorizontal,
    tooltip: 'Universal NLE workspace showing all editing controls',
  },
];

interface StudioTopToolbarProps {
  project: VideoProject;
  clip: ClipCandidate;
  contentType: StudioContentType;
  onContentTypeChange: (next: StudioContentType) => void;
  previewQuality: StudioPreviewQuality;
  onPreviewQualityChange: (q: StudioPreviewQuality) => void;
  saveStatus?: 'saved' | 'saving';
  canUndo: boolean;
  canRedo: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onUpdateClipTitle: (title: string) => void;
  layoutMode: StudioLayoutMode;
  onLayoutModeChange: (mode: StudioLayoutMode) => void;
  activeToolTabId: string;
  onSelectCatalogTool: (tool: StudioToolItem) => void;
  onNavigateTab?: (tab: WorkspaceTab) => void;
  onBack?: () => void;
  backLabel?: string;
  onOpenSettings: () => void;
  isExporting: boolean;
  isStoppingExport?: boolean;
  exportStage: string | null;
  onOpenExportModal: () => void;
  onCancelExport?: () => void;
}

export function StudioTopToolbar({
  project,
  clip,
  contentType,
  onContentTypeChange,
  previewQuality,
  onPreviewQualityChange,
  saveStatus = 'saved',
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onUpdateClipTitle,
  layoutMode,
  onLayoutModeChange,
  activeToolTabId,
  onSelectCatalogTool,
  onNavigateTab,
  onBack,
  backLabel,
  onOpenSettings,
  isExporting,
  isStoppingExport = false,
  exportStage,
  onOpenExportModal,
  onCancelExport,
}: StudioTopToolbarProps) {
  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);

  return (
    <header
      aria-label="Studio workspace toolbar"
      className="relative h-auto lg:h-12 border-b border-[#E3EAF1] bg-[#F5F8FC] px-2.5 sm:px-3.5 py-2 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 shrink-0 z-40"
    >
      {/* Back & Quick Edit Buttons */}
      <div className="order-1 flex items-center gap-1.5 shrink-0 lg:order-none">
        {(onNavigateTab || onBack) && (
          <>
            <button
              type="button"
              onClick={() => (onBack ? onBack() : onNavigateTab?.('library'))}
              title={backLabel || 'Back to previous screen'}
              className="h-8 px-2.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[#172033] hover:text-[#172033] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{backLabel || 'Back'}</span>
            </button>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('quick-edit')}
                title="Send this video to Quick Edit"
                className="h-8 px-2.5 rounded-lg border border-[#B9E0F4] bg-[#E5F4FC] hover:bg-[#D4ECFA] text-[#1599D6] hover:text-[#172033] inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Quick Edit</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Project Name + Active Clip Title (drops cleanly to full-width row 2 below sm) */}
      <div className="order-4 basis-full sm:order-2 sm:basis-auto sm:flex-1 sm:min-w-[110px] sm:max-w-[260px] lg:order-none flex items-center gap-1.5 min-w-0">
        <span
          title={project.originalName}
          className="hidden md:inline-block text-xs font-semibold text-[#334155] truncate max-w-[140px]"
        >
          {project.originalName}
        </span>
        <span className="hidden md:inline text-slate-600 text-xs shrink-0" aria-hidden="true">
          /
        </span>
        <input
          type="text"
          aria-label="Active clip title"
          value={clip.title}
          onChange={(e) => onUpdateClipTitle(e.target.value)}
          className="w-full min-w-0 sm:min-w-[110px] sm:max-w-[200px] bg-[#FFFFFF]/80 hover:bg-[#FFFFFF] focus:bg-[#FFFFFF] border border-[#E3EAF1] focus:border-[#1599D6] rounded-md px-2 py-1 text-xs font-semibold text-[#172033] truncate focus:outline-none transition-colors"
        />
        <span className="sm:hidden text-[11px] font-mono tabular-nums text-[#718096] whitespace-nowrap shrink-0">
          {clip.aspectRatio} · {formatDurationLabel(clipDuration)}
        </span>
      </div>

      {/* Undo/Redo + Save Status */}
      <div className="order-2 sm:order-3 lg:order-none flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-0.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-0.5 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => onUndo?.()}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="p-1.5 rounded-md text-[#334155] hover:text-[#172033] hover:bg-[#F0F5FA] disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => onRedo?.()}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="p-1.5 rounded-md text-[#334155] hover:text-[#172033] hover:bg-[#F0F5FA] disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div
          title={saveStatus === 'saving' ? 'Saving changes...' : 'All project edits saved'}
          className="hidden sm:inline-flex items-center gap-1.5 px-2 h-7 rounded-md border border-[#E3EAF1] bg-[#F5F8FC] text-[11px] font-medium text-[#334155] shrink-0 whitespace-nowrap"
        >
          {saveStatus === 'saving' ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin text-[#1599D6]" aria-hidden="true" />
              <span className="text-[#334155]">Saving</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3 h-3 text-emerald-700" aria-hidden="true" />
              <span className="text-[#334155]">Saved</span>
            </>
          )}
        </div>

        <span className="hidden 2xl:inline text-[11px] font-mono tabular-nums text-[#718096] whitespace-nowrap shrink-0">
          {clip.aspectRatio} · {formatDurationLabel(clipDuration)}
        </span>
      </div>

      {/* Center Zone: Content-Type Context + Workspace Layout */}
      <div className="hidden lg:flex lg:order-none items-center gap-2 shrink-0">
        <div
          role="group"
          aria-label="Content workflow preset"
          className="flex items-center gap-0.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-0.5"
        >
          {CONTENT_TYPE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = contentType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onContentTypeChange(opt.id)}
                title={opt.tooltip}
                aria-pressed={active}
                className={`px-2 py-1 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1599D6] text-white'
                    : 'text-[#718096] hover:text-[#172033]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Editor workspace layout"
          className="flex items-center gap-0.5 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] p-0.5"
        >
          <button
            type="button"
            onClick={() => onLayoutModeChange('default')}
            title="Standard 3-panel layout (Assets · Preview · Inspector)"
            aria-pressed={layoutMode === 'default'}
            className={`p-1.5 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
              layoutMode === 'default'
                ? 'bg-[#1599D6] text-white'
                : 'text-[#718096] hover:text-[#172033]'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onLayoutModeChange('wide-preview')}
            title="Wide Preview (Collapse left asset sidebar)"
            aria-pressed={layoutMode === 'wide-preview'}
            className={`p-1.5 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
              layoutMode === 'wide-preview'
                ? 'bg-[#1599D6] text-white'
                : 'text-[#718096] hover:text-[#172033]'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onLayoutModeChange('cinema')}
            title="Focus Preview (Hide left and right panels)"
            aria-pressed={layoutMode === 'cinema'}
            className={`p-1.5 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
              layoutMode === 'cinema'
                ? 'bg-[#1599D6] text-white'
                : 'text-[#718096] hover:text-[#172033]'
            }`}
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Right Zone: Tool Search, Preview Quality, Settings, Export */}
      <div className="order-3 sm:order-5 lg:order-none ml-auto lg:ml-0 flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="hidden md:block w-52 xl:w-64">
          <StudioToolSearchAndBrowser
            studio="normal"
            compact
            activeTabId={activeToolTabId}
            onSelectTool={onSelectCatalogTool}
          />
        </div>

        <select
          aria-label="Preview playback quality"
          title="Canvas preview render quality"
          value={previewQuality}
          onChange={(e) => onPreviewQualityChange(e.target.value as StudioPreviewQuality)}
          className="h-8 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] px-2 text-xs font-mono text-[#172033] focus:outline-none focus:border-[#1599D6] cursor-pointer shrink-0"
        >
          <option value="auto">Preview: Auto</option>
          <option value="720p">Preview: 720p</option>
          <option value="1080p">Preview: 1080p</option>
        </select>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Studio & AI Settings"
          aria-label="Studio & AI Settings"
          className="w-8 h-8 rounded-lg border border-[#E3EAF1] bg-[#FFFFFF] hover:border-[#1599D6] text-[#334155] hover:text-[#172033] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
        >
          <Settings className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenExportModal}
          className="h-8 px-3.5 rounded-lg bg-[#1599D6] hover:bg-[#1184BA] text-white inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 shadow-sm shadow-slate-200/60 transition-all"
        >
          {isExporting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{isExporting ? exportStage || 'Exporting...' : 'Export'}</span>
        </button>
        {isExporting && onCancelExport && (
          <button
            type="button"
            disabled={isStoppingExport}
            onClick={onCancelExport}
            aria-label="Stop export"
            title="Stop export mid-render"
            className="h-8 px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-rose-900/70 text-red-700 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>{isStoppingExport ? 'Stopping...' : 'Stop'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
