import { useEffect, useRef, useState } from 'react';
import {
  BrainCircuit,
  ChevronDown,
  FolderOpen,
  Home,
  LayoutTemplate,
  LogIn,
  LogOut,
  Play,
  Send,
  Settings,
  Sparkles,
  Upload,
} from 'lucide-react';
import { AuthUser } from '../types';
import { UserAvatar } from './UserAvatar';

export type WorkspaceTab =
  | 'home'
  | 'library'
  | 'quick-edit'
  | 'studio'
  | 'ai-edit'
  | 'templates'
  | 'publish'
  | 'ai-hub'
  | 'podcast'
  | 'transcript'
  | 'ai-hunt'
  | 'ai-rankings'
  | 'find-viral-clips'
  | 'exports';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  hasActiveProject: boolean;
  exportCount: number;
  clipCount: number;
  onUploadClick: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onOpenAccountSettings?: () => void;
  onSignOut: () => void;
  onOpenAiUsage?: () => void;
  aiUsageOpen?: boolean;
}

function resolvePrimaryActive(activeTab: WorkspaceTab): WorkspaceTab {
  if (activeTab === 'ai-hunt' || activeTab === 'ai-rankings') return 'ai-hub';
  if (activeTab === 'find-viral-clips') return 'library';
  if (activeTab === 'exports') return 'publish';
  if (
    activeTab === 'quick-edit' ||
    activeTab === 'transcript' ||
    activeTab === 'podcast' ||
    activeTab === 'ai-edit'
  ) {
    return 'studio';
  }
  return activeTab;
}

export function TopBar({
  activeTab,
  onTabChange,
  exportCount,
  onUploadClick,
  user,
  onOpenAuth,
  onOpenAccountSettings,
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

  const highlighted = resolvePrimaryActive(activeTab);

  // Clean 6-tab primary Hope Clips navigation (Studio is ALWAYS enabled)
  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    shortLabel: string;
    title: string;
    icon: typeof Home;
  }> = [
    {
      id: 'home',
      label: 'Home',
      shortLabel: 'Home',
      title: 'Hope Clips Home',
      icon: Home,
    },
    {
      id: 'library',
      label: 'Library',
      shortLabel: 'Library',
      title: 'Upload videos, manage projects, and launch Studio, Quick Edit, or AI Edit',
      icon: FolderOpen,
    },
    {
      id: 'studio',
      label: 'Studio',
      shortLabel: 'Studio',
      title: 'Always-open editing Studio with dark canvas, multi-track timeline, and AI Assistant',
      icon: Play,
    },
    {
      id: 'templates',
      label: 'Templates',
      shortLabel: 'Templates',
      title: 'Community Marketplace, official built-in templates, your presets, and AI Template Creator',
      icon: LayoutTemplate,
    },
    {
      id: 'publish',
      label: exportCount > 0 ? `Publish (${exportCount})` : 'Publish',
      shortLabel: 'Publish',
      title: 'Exports and official OAuth social publishing',
      icon: Send,
    },
    {
      id: 'ai-hub',
      label: 'AI Hub',
      shortLabel: 'AI Hub',
      title: 'AI Hunt discovery, AI Rankings leaderboard, model routing, and storage health',
      icon: BrainCircuit,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#E3EAF1] bg-white/95 px-3 backdrop-blur-md sm:gap-4 sm:px-5 md:h-[62px] lg:px-6">
        {/* Brand Mark */}
        <button
          type="button"
          onClick={() => onTabChange('home')}
          title="Return to Hope Clips Home"
          className="group flex shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-lg px-1 text-base font-bold tracking-tight text-[#172033] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1599D6] md:text-lg"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1599D6] text-white shadow-xs transition-transform duration-150 group-hover:scale-105">
            <Sparkles className="h-4 w-4 stroke-[2.3]" aria-hidden="true" />
          </span>
          <span className="font-display">Hope Clips</span>
        </button>

        {/* Simplified 6-Tab Navigation (Desktop) */}
        <nav
          aria-label="Primary Workspace"
          className="hidden min-w-0 items-center gap-1 overflow-x-auto rounded-full border border-[#E3EAF1] bg-[#F5F8FC] p-1 md:flex"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = highlighted === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.title}
                onClick={() => onTabChange(item.id)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1599D6] ${
                  isActive
                    ? 'bg-[#1599D6] text-white shadow-xs'
                    : 'text-[#718096] hover:bg-white hover:text-[#172033]'
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-white' : 'text-[#718096]'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Upload CTA + Account */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onUploadClick}
            title="Upload a video to your Library"
            className="ui-btn-primary inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1599D6] sm:px-3.5 md:min-h-0"
          >
            <Upload className="h-3.5 w-3.5 stroke-[2.3]" aria-hidden="true" />
            <span className="sm:hidden">Upload</span>
            <span className="hidden sm:inline">Upload Video</span>
          </button>

          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                aria-label={`Account menu for ${user.name}`}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-full border border-[#E3EAF1] bg-white p-1 pr-2 text-xs font-semibold text-[#172033] transition-colors hover:border-[#B9E0F4] md:min-h-0"
              >
                <UserAvatar user={user} size="sm" />
                <span className="hidden max-w-[100px] truncate xl:inline">{user.name}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#718096]" aria-hidden="true" />
              </button>

              {accountMenuOpen && (
                <div className="animate-ui-modal absolute right-0 z-50 mt-1.5 w-60 space-y-2 rounded-xl border border-[#E3EAF1] bg-white p-3 shadow-lg">
                  <div className="space-y-0.5 border-b border-[#E3EAF1] pb-2">
                    <p className="truncate text-xs font-semibold text-[#172033]">{user.name}</p>
                    <p className="truncate text-[11px] text-[#718096]">{user.email}</p>
                    <p className="pt-0.5 text-[10px] font-medium text-emerald-700">
                      {user.googleLinked ? 'Google linked · Synced' : 'Templates & settings synced'}
                    </p>
                  </div>
                  {onOpenAccountSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenAccountSettings();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#172033] transition-colors hover:bg-[#E5F4FC] hover:text-[#1599D6]"
                    >
                      <Settings className="h-3.5 w-3.5 text-[#1599D6]" aria-hidden="true" />
                      <span>Account Settings</span>
                    </button>
                  )}
                  {onOpenAiUsage && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenAiUsage();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#172033] transition-colors hover:bg-[#E5F4FC] hover:text-[#1599D6]"
                    >
                      <BrainCircuit className="h-3.5 w-3.5 text-[#1599D6]" aria-hidden="true" />
                      <span>AI Usage &amp; Status</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onSignOut();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#718096] transition-colors hover:bg-red-50 hover:text-red-700"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              aria-label="Sign In"
              className="ui-btn-secondary inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold md:min-h-0"
            >
              <LogIn className="h-3.5 w-3.5 text-[#718096]" aria-hidden="true" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Workspace Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 flex h-16 items-stretch gap-0.5 overflow-x-auto border-t border-[#E3EAF1] bg-white/95 px-1 backdrop-blur-md md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = highlighted === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.title}
              onClick={() => onTabChange(item.id)}
              className={`flex min-h-[48px] min-w-[54px] flex-1 shrink-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 transition-colors ${
                isActive
                  ? 'bg-[#E5F4FC] font-semibold text-[#1599D6] ring-1 ring-inset ring-[#B9E0F4]'
                  : 'text-[#718096] active:bg-[#F5F8FC]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="text-[10px] leading-none tracking-tight">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
