import React from 'react';
import {
  Cloud,
  Columns3,
  Crown,
  Download,
  Film,
  FolderOpen,
  Maximize2,
  PanelLeft,
  Redo2,
  Undo2,
} from 'lucide-react';
import type { WorkspaceTab } from '../TopBar';
import type { AiExecutionMode, ClipCandidate, VideoMode, VideoProject } from '../../types';
import { formatDurationLabel } from '../../utils/format';
import { StudioToolSearchAndBrowser } from '../StudioToolSystem';
import type { StudioToolItem } from '../../lib/toolCatalog';

export type StudioLayoutMode = 'default' | 'wide-preview' | 'cinema';

interface StudioTopToolbarProps {
  project: VideoProject;
  clip: ClipCandidate;
  videoMode: VideoMode;
  canUndo: boolean;
  canRedo: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onUpdateClipTitle: (title: string) => void;
  layoutMode: StudioLayoutMode;
  onLayoutModeChange: (mode: StudioLayoutMode) => void;
  activeToolTabId: string;
  onSelectCatalogTool: (tool: StudioToolItem) => void;
  aiMode: AiExecutionMode;
  onOpenAiUsage?: () => void;
  onNavigateTab?: (tab: WorkspaceTab) => void;
  isExporting: boolean;
  exportStage: string | null;
  onExport: () => void;
}

export function StudioTopToolbar({
  project,
  clip,
  videoMode,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onUpdateClipTitle,
  layoutMode,
  onLayoutModeChange,
  activeToolTabId,
  onSelectCatalogTool,
  aiMode,
  onOpenAiUsage,
  onNavigateTab,
  isExporting,
  exportStage,
  onExport,
}: StudioTopToolbarProps) {
  const clipDuration = Math.max(0.5, clip.endTime - clip.startTime);

  const modeLabel =
    videoMode === 'streamer'
      ? 'Streamer Split'
      : videoMode === 'gaming-hook'
      ? 'Gaming Hook'
      : 'Voiceover';

  return (
    <header
      aria-label="Studio workspace bar"
      className="relative h-auto lg:h-12 border-b border-[#1E1A36] bg-[#0B0A16] px-2.5 sm:px-3.5 py-2 lg:py-0 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0 z-30"
    >
      {/* Left Zone: Undo / Redo + Cloud Status + Inline Editable Clip Title */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
        <div className="flex items-center gap-1 rounded-lg border border-[#242042] bg-[#131124] p-0.5 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => onUndo?.()}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-[#1E1A39] disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={() => onRedo?.()}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-[#1E1A39] disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <span
          title={`Project synced (${project.originalName})`}
          className="hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-lg border border-[#242042] bg-[#131124] text-emerald-400 shrink-0"
        >
          <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1 max-w-[340px] flex items-center gap-2">
          <input
            type="text"
            aria-label="Clip title"
            value={clip.title}
            onChange={(e) => onUpdateClipTitle(e.target.value)}
            className="w-full min-w-0 bg-transparent hover:bg-[#131124] focus:bg-[#131124] border border-transparent focus:border-violet-500 rounded-lg px-2 py-1 text-xs sm:text-sm font-semibold text-white truncate focus:outline-none transition-colors"
          />
        </div>

        <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums shrink-0 whitespace-nowrap">
          <span>{clip.aspectRatio}</span>
          <span aria-hidden="true">·</span>
          <span>{formatDurationLabel(clipDuration)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-sans text-slate-300">{modeLabel}</span>
        </div>
      </div>

      {/* Center Zone: Layout Switcher (Default 3-Panel, Wide Preview, Cinema Focus) */}
      <div
        role="group"
        aria-label="Editor workspace layout"
        className="hidden lg:flex items-center gap-0.5 rounded-lg border border-[#242042] bg-[#131124] p-0.5 shrink-0"
      >
        <button
          type="button"
          onClick={() => onLayoutModeChange('default')}
          title="Standard 3-panel layout (Assets · Preview · Inspector)"
          aria-pressed={layoutMode === 'default'}
          className={`px-2 py-1 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            layoutMode === 'default'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden 2xl:inline">Standard</span>
        </button>
        <button
          type="button"
          onClick={() => onLayoutModeChange('wide-preview')}
          title="Expand preview & hide left asset browser"
          aria-pressed={layoutMode === 'wide-preview'}
          className={`px-2 py-1 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            layoutMode === 'wide-preview'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden 2xl:inline">Wide</span>
        </button>
        <button
          type="button"
          onClick={() => onLayoutModeChange('cinema')}
          title="Preview Focus (Hide side panels)"
          aria-pressed={layoutMode === 'cinema'}
          className={`px-2 py-1 rounded-md inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            layoutMode === 'cinema'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden 2xl:inline">Focus</span>
        </button>
      </div>

      {/* Right Zone: Quick Tool Jump, AI Engine, Library/Exports, Primary Export */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="hidden md:block w-52 xl:w-60">
          <StudioToolSearchAndBrowser
            studio="normal"
            compact
            activeTabId={activeToolTabId}
            onSelectTool={onSelectCatalogTool}
          />
        </div>

        {onOpenAiUsage && (
          <button
            type="button"
            onClick={onOpenAiUsage}
            title={`AI Engine (${aiMode.toUpperCase()})`}
            className="h-8 px-2.5 rounded-lg border border-[#2B274B] bg-[#151228] hover:border-violet-400/60 text-violet-200 hover:text-white inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Crown className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline uppercase text-[11px] font-mono">{aiMode}</span>
          </button>
        )}

        {onNavigateTab && (
          <div className="hidden xl:flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNavigateTab('library')}
              title="Back to Media Library"
              className="h-8 px-2.5 rounded-lg border border-[#242042] bg-[#131124] hover:border-violet-400/50 text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Library</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('exports')}
              title="View Exports"
              className="h-8 px-2.5 rounded-lg border border-[#242042] bg-[#131124] hover:border-violet-400/50 text-slate-300 hover:text-white inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Film className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exports</span>
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={isExporting}
          onClick={onExport}
          className="h-8 px-3.5 rounded-lg bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 shadow-sm shadow-violet-950/60 transition-all"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isExporting ? exportStage || 'Exporting...' : 'Export'}</span>
        </button>
      </div>
    </header>
  );
}
