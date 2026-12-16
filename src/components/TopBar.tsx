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

export type WorkspaceTab = 'home' | 'library' | 'studio' | 'podcast' | 'transcript' | 'exports';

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
      <header className="sticky top-0 z-30 h-14 md:h-16 border-b border-[#242042]/90 bg-[#0A0916]/95 backdrop-blur-md px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onTabChange('home')}
          title="Return to KlipCut Home"
          className="group flex items-center gap-2 text-base md:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-lg px-1 cursor-pointer"
        >
          <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-br from-violet-500 via-purple-600 to-indigo-700 text-white flex items-center justify-center shrink-0 border border-white/15 shadow-[0_6px_18px_-2px_rgba(124,58,237,0.7)] group-hover:scale-105 transition-transform duration-150">
            <Scissors className="w-4 h-4 stroke-[2.3]" aria-hidden="true" />
          </span>
          <span className="font-display">KlipCut</span>
        </button>

        {/* Zone 2: Centered Pill Navigation (Desktop) */}
        <nav
          aria-label="Primary Workspace"
          className="hidden md:flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#131126]/90 p-1 shadow-[0_8px_28px_rgba(0,0,0,0.35)] overflow-x-auto min-w-0"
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
                className={`px-3 lg:px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs lg:text-[13px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 tabular-nums ${
                  item.disabled
                    ? 'text-slate-600 cursor-not-allowed'
                    : isActive
                    ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white font-semibold shadow-[0_4px_16px_-2px_rgba(124,58,237,0.7)] cursor-pointer'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06] cursor-pointer'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    item.disabled
                      ? 'text-slate-600'
                      : isActive
                      ? 'text-white'
                      : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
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
              className="ui-btn-secondary inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] md:min-h-0"
            >
              <Activity className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
              <span className="hidden lg:inline">AI Usage</span>
            </button>
          )}
          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                title={`Signed in as ${user.name}`}
                className="ui-btn-secondary inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer min-h-[36px] md:min-h-0"
              >
                <span className="w-5 h-5 rounded-md bg-violet-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {userInitial}
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate">{user.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              </button>

              {accountMenuOpen && (
                <div className="animate-ui-modal absolute right-0 mt-1.5 w-60 rounded-xl border border-[#312C56] bg-[#141226] shadow-2xl p-3 z-50 space-y-2.5">
                  <div className="space-y-0.5 border-b border-[#262344] pb-2">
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
              className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] md:min-h-0"
            >
              <LogIn className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={onUploadClick}
            title="Upload a new video from your device"
            className="ui-btn-primary inline-flex items-center gap-1.5 md:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 cursor-pointer min-h-[36px] md:min-h-0"
          >
            <Upload className="w-3.5 h-3.5 stroke-[2.3]" aria-hidden="true" />
            <span className="sm:hidden">Upload</span>
            <span className="hidden sm:inline">Upload Video</span>
          </button>
        </div>
      </header>

      {/* Mobile Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Mobile Workspace Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#0F0E1E]/95 backdrop-blur-md border-t border-[#262344]/90 grid grid-cols-5 items-center px-1"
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
                  ? 'bg-violet-600/20 text-violet-200 ring-1 ring-inset ring-violet-500/35 font-semibold'
                  : 'text-slate-400 active:bg-[#1B1833]'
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
