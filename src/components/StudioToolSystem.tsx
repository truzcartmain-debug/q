import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Film,
  FolderOpen,
  Layers,
  Mic,
  Palette,
  Search,
  Sparkles,
  Subtitles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  TOOL_CATEGORIES,
  getFrequentToolsForStudio,
  groupStudioToolsByCategory,
  searchStudioTools,
  type StudioToolItem,
  type ToolCategoryId,
} from '../lib/toolCatalog';

export function getCategoryIcon(categoryId: ToolCategoryId) {
  switch (categoryId) {
    case 'ai-tools':
      return Sparkles;
    case 'video-editing':
      return Film;
    case 'audio-editing':
      return Mic;
    case 'captions-subtitles':
      return Subtitles;
    case 'speakers-camera':
      return Users;
    case 'broll-media':
      return Layers;
    case 'effects-transitions':
      return Wand2;
    case 'branding-templates':
      return Palette;
    case 'export-rendering':
      return Download;
    default:
      return FolderOpen;
  }
}

interface StudioToolSearchAndBrowserProps {
  studio: 'normal' | 'podcast';
  onSelectTool: (tool: StudioToolItem) => void;
  activeTabId?: string;
}

export const StudioToolSearchAndBrowser: React.FC<StudioToolSearchAndBrowserProps> = ({
  studio,
  onSelectTool,
  activeTabId,
}) => {
  const [query, setQuery] = useState('');
  const [browserOpen, setBrowserOpen] = useState(false);
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({
    'ai-tools': true,
    'video-editing': true,
  });
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const frequentTools = useMemo(() => getFrequentToolsForStudio(studio), [studio]);
  const searchResults = useMemo(
    () => (query.trim() ? searchStudioTools(studio, query) : []),
    [studio, query]
  );
  const groupedAll = useMemo(
    () => groupStudioToolsByCategory(searchStudioTools(studio, '')),
    [studio]
  );

  // Keyboard shortcut: press '/' when not inside an input/textarea/select to focus Tool Search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleCat = (catId: string) => {
    setExpandedCats((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  return (
    <div className="space-y-2">
      {/* Search + All Categories Toggle Row */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find any tool (silence, zoom, LUT, hook, SRT...)"
            aria-label="Search studio tools"
            className="w-full h-8 rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-12 text-xs text-zinc-950 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:bg-white transition-colors"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear tool search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-zinc-400 hover:text-zinc-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span
              aria-hidden="true"
              className="hidden sm:inline-block absolute right-2 top-1/2 -translate-y-1/2 px-1 py-0.5 rounded border border-zinc-200 bg-white font-mono text-[10px] leading-none text-zinc-400"
            >
              /
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setBrowserOpen((v) => !v)}
          aria-expanded={browserOpen}
          title="Browse all tools organized into 9 categories"
          className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            browserOpen
              ? 'bg-zinc-950 border-zinc-950 text-white'
              : 'bg-white border-zinc-200 text-zinc-800 hover:bg-zinc-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>All Tools ({TOOL_CATEGORIES.length})</span>
        </button>
      </div>

      {/* Live Search Dropdown Results */}
      {query.trim().length > 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white shadow-sm divide-y divide-zinc-100 max-h-60 overflow-y-auto">
          {searchResults.length === 0 ? (
            <div className="px-3 py-3 text-xs text-zinc-500 text-center">
              No tools matching “{query.trim()}”. Try “color”, “captions”, “silence”, or “export”.
            </div>
          ) : (
            searchResults.map((tool) => {
              const cat = TOOL_CATEGORIES.find((c) => c.id === tool.category);
              const CatIcon = getCategoryIcon(tool.category);
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    onSelectTool(tool);
                    setQuery('');
                    setBrowserOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-zinc-50 transition-colors flex items-start gap-2.5 cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-md border border-zinc-200 bg-zinc-50 flex items-center justify-center shrink-0 mt-0.5">
                    <CatIcon className="w-3.5 h-3.5 text-zinc-700" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-950 truncate">
                        {tool.name}
                      </span>
                      <span className="text-[10px] font-medium text-zinc-500 whitespace-nowrap shrink-0">
                        {cat?.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 line-clamp-1 mt-0.5">
                      {tool.description}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Frequently Used Tools Quick Access Bar */}
      {!query.trim() && (
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-semibold text-zinc-400 whitespace-nowrap shrink-0 pr-1">
            Quick:
          </span>
          {frequentTools.map((tool) => {
            const tabMatch =
              studio === 'normal'
                ? tool.normalTab === activeTabId && !tool.specialAction
                : tool.podcastTab === activeTabId && !tool.specialAction;
            return (
              <button
                key={tool.id}
                type="button"
                title={tool.description}
                onClick={() => onSelectTool(tool)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  tabMatch
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                }`}
              >
                {tool.name.split('&')[0].trim()}
              </button>
            );
          })}
        </div>
      )}

      {/* Categorized 9-Group Collapsible Directory */}
      {browserOpen && !query.trim() && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-2 space-y-1.5 max-h-72 overflow-y-auto">
          {groupedAll.map(({ category, tools }) => {
            const CatIcon = getCategoryIcon(category.id);
            const isOpen = Boolean(expandedCats[category.id]);
            return (
              <div
                key={category.id}
                className="rounded-lg border border-zinc-200 bg-white overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleCat(category.id)}
                  className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <CatIcon className="w-3.5 h-3.5 text-zinc-700 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-zinc-950 truncate">
                      {category.order}. {category.label}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 shrink-0 tabular-nums">
                    <span>{tools.length}</span>
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-zinc-100 divide-y divide-zinc-100">
                    {tools.map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        title={tool.description}
                        onClick={() => {
                          onSelectTool(tool);
                          setBrowserOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-zinc-50 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-zinc-900 truncate">
                            {tool.name}
                          </p>
                          <p className="text-[10px] text-zinc-500 truncate">{tool.description}</p>
                        </div>
                        <ChevronRight
                          className="w-3.5 h-3.5 text-zinc-400 shrink-0"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface CollapsibleToolGroupProps {
  title: string;
  subtitle?: string;
  summary?: string;
  categoryLabel?: string;
  tooltip?: string;
  icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  toolAnchorId?: string;
  isHighlighted?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export const CollapsibleToolGroup: React.FC<CollapsibleToolGroupProps> = ({
  title,
  subtitle,
  summary,
  tooltip,
  icon: Icon,
  defaultOpen = true,
  forceOpen = false,
  toolAnchorId,
  isHighlighted = false,
  headerRight,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (forceOpen) setOpen(true);
  }, [forceOpen]);

  return (
    <section
      id={toolAnchorId}
      data-tool-anchor={toolAnchorId}
      className={`rounded-xl border bg-white transition-all duration-150 ${
        isHighlighted
          ? 'border-zinc-950 ring-2 ring-zinc-950/20'
          : 'border-zinc-200'
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <button
          type="button"
          aria-expanded={open}
          title={tooltip || subtitle}
          onClick={() => setOpen((v) => !v)}
          className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-950 rounded"
        >
          {Icon && (
            <span className="w-6 h-6 rounded-md bg-zinc-100 border border-zinc-200 flex items-center justify-center shrink-0">
              <Icon className="w-3.5 h-3.5 text-zinc-800" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-zinc-950 truncate">{title}</h3>
              {summary && (
                <span className="text-[11px] font-mono text-zinc-500 truncate tabular-nums">
                  · {summary}
                </span>
              )}
            </div>
            {subtitle && !open && (
              <p className="text-[11px] text-zinc-500 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
          )}
        </button>

        {headerRight && (
          <div className="shrink-0 flex items-center gap-1.5">{headerRight}</div>
        )}
      </div>

      {open && (
        <div className="px-3 pb-3 pt-2 border-t border-zinc-100 space-y-3">
          {children}
        </div>
      )}
    </section>
  );
};
