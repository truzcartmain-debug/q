import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Download,
  FileText,
  FolderOpen,
  LogIn,
  LogOut,
  Mic,
  Scissors,
  Upload,
} from 'lucide-react';
import { AuthUser } from '../types';

export type WorkspaceTab = 'library' | 'studio' | 'podcast' | 'transcript' | 'exports';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  hasActiveProject: boolean;
  exportCount: number;
  clipCount: number;
  onUploadClick: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenAiUsage?: () => void;
}

export function TopBar({
  activeTab,
  onTabChange,
  hasActiveProject,
  exportCount,
  clipCount,
  onUploadClick,
  user,
  onOpenAuth,
  onSignOut,
  onOpenAiUsage,
}: TopBarProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [accountMenuOpen]);

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    shortLabel: string;
    title: string;
    icon: typeof FolderOpen;
    disabled?: boolean;
  }> = [
    {
      id: 'library',
      label: 'Library',
      shortLabel: 'Library',
      title: 'Upload videos, configure AI clipping presets, and manage projects',
      icon: FolderOpen,
    },
    {
      id: 'studio',
      label: clipCount > 0 ? `Studio (${clipCount})` : 'Studio',
      shortLabel: clipCount > 0 ? `Studio (${clipCount})` : 'Studio',
      title: hasActiveProject
        ? 'Edit viral clips, reframing, kinetic captions, SFX, and render MP4s'
        : 'Select or upload a video in Library first',
      icon: Scissors,
      disabled: !hasActiveProject,
    },
    {
      id: 'podcast',
      label: 'Podcast Studio',
      shortLabel: 'Podcast',
      title: 'Multi-speaker podcast editor with camera switching, face framing, B-roll & voice polish',
      icon: Mic,
    },
    {
      id: 'transcript',
      label: 'Transcript',
      shortLabel: 'Transcript',
      title: hasActiveProject
        ? 'Search spoken dialogue and turn any moment into a new clip'
        : 'Select or upload a video in Library first',
      icon: FileText,
      disabled: !hasActiveProject,
    },
    {
      id: 'exports',
      label: exportCount > 0 ? `Exports (${exportCount})` : 'Exports',
      shortLabel: exportCount > 0 ? `Exports (${exportCount})` : 'Exports',
      title: 'Preview and download rendered MP4 exports',
      icon: Download,
    },
  ];

  const userInitial = (user?.name?.trim()?.[0] || user?.email?.[0] || 'U').toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-30 h-12 md:h-14 border-b border-slate-800/90 bg-[#0E1420]/95 backdrop-blur-md px-2 sm:px-4 md:px-6 flex items-center justify-between gap-1.5 sm:gap-3 md:gap-4 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onTabChange('library')}
          title="Return to KlipCut Library"
          className="group flex items-center gap-1.5 sm:gap-2 text-sm sm:text-base md:text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-md px-0.5 cursor-pointer"
        >
          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_-2px_rgba(79,70,229,0.65)] group-hover:scale-105 transition-transform duration-150">
            <Scissors className="w-3.5 h-3.5 stroke-[2.4]" aria-hidden="true" />
          </span>
          <span className="font-display">KlipCut</span>
        </button>

        {/* Zone 2: Clean single-line nav links (Desktop) */}
        <nav aria-label="Primary Workspace" className="hidden md:flex items-center gap-0.5 lg:gap-1.5 overflow-x-auto min-w-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                title={item.title}
                onClick={() => onTabChange(item.id)}
                className={`relative h-12 md:h-14 px-2.5 lg:px-3 inline-flex items-center gap-1.5 text-xs lg:text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 tabular-nums ${
                  item.disabled
                    ? 'text-slate-600 cursor-not-allowed'
                    : isActive
                    ? 'text-white font-semibold cursor-pointer'
                    : 'text-slate-400 hover:text-slate-100 cursor-pointer'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    item.disabled
                      ? 'text-slate-600'
                      : isActive
                      ? 'text-indigo-400 scale-105'
                      : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-0.5 bg-gradient-to-r from-indigo-500 via-indigo-400 to-sky-400 rounded-t animate-ui-enter"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: AI Usage + Account + Primary Upload CTA */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenAiUsage && (
            <button
              type="button"
              onClick={onOpenAiUsage}
              title="Open AI Usage & Quota Dashboard"
              aria-label="Open AI Usage & Quota Dashboard"
              className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 md:py-2 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] sm:min-h-[36px] md:min-h-0"
            >
              <Activity className="w-3.5 h-3.5 text-indigo-400" aria-hidden="true" />
              <span className="hidden lg:inline">AI Usage</span>
            </button>
          )}
          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                title={`Signed in as ${user.name}`}
                className="ui-btn-secondary inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer min-h-[34px] sm:min-h-[36px] md:min-h-0"
              >
                <span className="w-5 h-5 rounded-md bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {userInitial}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate">{user.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              </button>

              {accountMenuOpen && (
                <div className="animate-ui-modal absolute right-0 mt-1.5 w-60 rounded-xl border border-slate-700/80 bg-[#141C2B] shadow-2xl p-3 z-50 space-y-2.5">
                  <div className="space-y-0.5 border-b border-slate-800 pb-2">
                    <p className="text-xs font-semibold text-white truncate">{user.name}</p>
                    <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                    <p className="text-[10px] font-medium text-emerald-400 pt-0.5">
                      Presets &amp; settings saved to account
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              title="Sign in to sync your saved presets and settings"
              aria-label="Sign In"
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 md:py-2 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] sm:min-h-[36px] md:min-h-0"
            >
              <LogIn className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={onUploadClick}
            title="Upload a new video from your device"
            className="ui-btn-primary inline-flex items-center gap-1 sm:gap-1.5 md:gap-2 px-2.5 sm:px-3.5 md:px-4 py-1.5 md:py-2 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 cursor-pointer min-h-[34px] sm:min-h-[36px] md:min-h-0"
          >
            <Upload className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[2.3]" aria-hidden="true" />
            <span className="sm:hidden">Upload</span>
            <span className="hidden sm:inline">Upload Video</span>
          </button>
        </div>
      </header>

      {/* Mobile Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Mobile Workspace Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#0E1420]/95 backdrop-blur-md border-t border-slate-800/90 grid grid-cols-5 items-center px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              title={item.title}
              onClick={() => onTabChange(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                item.disabled
                  ? 'text-slate-600 cursor-not-allowed'
                  : isActive
                  ? 'text-white font-semibold bg-indigo-500/15 text-indigo-300'
                  : 'text-slate-400 active:bg-slate-800/70'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] leading-none tracking-tight">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
