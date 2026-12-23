import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Captions,
  Check,
  Crown,
  Download,
  Gem,
  Home,
  LayoutTemplate,
  LogIn,
  LogOut,
  Maximize2,
  Menu,
  Pause,
  Play,
  PlayCircle,
  Scissors,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  UploadCloud,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import alpineLakePreview from '../assets/images/alpine_lake_player_preview_1797412723128.jpg';
import { AiEditStyle, AuthUser, SavedClipPreset, VideoMode } from '../types';
import {
  detectPresetRequirements,
  listAllAvailablePresets,
} from '../lib/presetWorkflow';
import { HOPE_CLIPS_BUILT_IN_TEMPLATES } from '../lib/builtInTemplates';
import { UserAvatar } from './UserAvatar';

export type LandingSectionModal = 'demo' | 'templates' | 'pricing' | 'blog' | null;

export interface LandingTemplateSelection {
  presetId?: string;
  videoMode?: VideoMode;
  autoEditStyle?: AiEditStyle;
  openPodcast?: boolean;
}

interface HomeLandingPageProps {
  user: AuthUser | null;
  savedPresets: SavedClipPreset[];
  selectedUploadPresetId?: string;
  onSelectUploadPresetId?: (presetId: string) => void;
  projectCount: number;
  sampleLoading: boolean;
  onStartEditingFree: () => void;
  onTrySampleVideo: () => void;
  onSelectTemplate: (selection: LandingTemplateSelection) => void;
  onOpenAuth: () => void;
  onOpenAccountSettings?: () => void;
  onSignOut: () => void;
  onOpenRankings?: () => void;
}

interface DemoBeat {
  start: number;
  end: number;
  caption: string;
  highlight: string;
  hookTag: string;
}

const DEMO_DURATION_SEC = 30;

const DEMO_BEATS: DemoBeat[] = [
  {
    start: 0,
    end: 6,
    caption: 'STOP SCROLLING — LOOK AT THAT REFLECTION',
    highlight: 'REFLECTION',
    hookTag: '2s Hook · Score 94/100',
  },
  {
    start: 6,
    end: 13,
    caption: 'EVERY FRAME AUTO-REFRAMED FOR SHORTS & REELS',
    highlight: 'AUTO-REFRAMED',
    hookTag: 'Smart Crop · 9:16 Vertical',
  },
  {
    start: 13,
    end: 21,
    caption: 'WORD-SYNCED CAPTIONS APPLIED IN ONE CLICK',
    highlight: 'ONE CLICK',
    hookTag: 'Auto Captions · Hormozi Pop',
  },
  {
    start: 21,
    end: 30,
    caption: 'READY TO EXPORT CRISP 1080P MP4 ANYWHERE',
    highlight: '1080P MP4',
    hookTag: 'Export Ready · Zero Watermark',
  },
];

const CURATED_TEMPLATES: Array<{
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  selection: LandingTemplateSelection;
}> = [
  {
    id: 'tpl-voiceover',
    name: 'Viral Voiceover Reels',
    subtitle: '9:16 vertical crop, Hormozi captions, crisp HDR grade & automatic punchline SFX.',
    badge: 'Most Popular',
    selection: { videoMode: 'standard', autoEditStyle: 'viral-podcast' },
  },
  {
    id: 'tpl-streamer',
    name: 'Streamer Split-Screen',
    subtitle: 'Top facecam + bottom gameplay split framing with reaction pop captions.',
    badge: 'Creator Favorite',
    selection: { videoMode: 'streamer', autoEditStyle: 'streamer-reaction' },
  },
  {
    id: 'tpl-gaming-hook',
    name: 'Gaming Top Hook Bar',
    subtitle: 'Clean animated top white hook banner over full footage with zero zoom distortion.',
    badge: 'High Retention',
    selection: { videoMode: 'gaming-hook' },
  },
  {
    id: 'tpl-phonk',
    name: 'Phonk Skull Impact Pack',
    subtitle: 'Freeze-frame ending drops, beat pulse framing, and profanity censor bleeps.',
    badge: 'Viral Edit',
    selection: { videoMode: 'streamer', autoEditStyle: 'phonk-skull' },
  },
  {
    id: 'tpl-podcast',
    name: 'Multi-Cam Podcast Cut',
    subtitle: 'Speaker focus switching, clean voice leveling, and karaoke dual-color captions.',
    badge: 'Podcast Studio',
    selection: { openPodcast: true },
  },
];

const BLOG_ARTICLES = [
  {
    id: 'hook-2s',
    tag: 'Retention',
    readTime: '3 min read',
    title: 'Why the First 2 Seconds Decide Whether a Clip Goes Viral',
    summary:
      'Data across thousands of short-form clips shows viewer drop-off spikes in frames 1–48. Open with tension, an unexpected visual, or a sharp question.',
    actionLabel: 'Open Hook Detector in Library',
    selection: { videoMode: 'standard' as VideoMode },
  },
  {
    id: 'captions-pace',
    tag: 'Captions',
    readTime: '4 min read',
    title: 'Kinetic Captions: Keeping Silent Scrollers Locked In',
    summary:
      'Over half of mobile viewers start watching muted. High-contrast 2-line phrase pops and highlighted keywords hold focus through the middle dip.',
    actionLabel: 'Try Viral Captions Workflow',
    selection: { videoMode: 'standard' as VideoMode, autoEditStyle: 'viral-podcast' as AiEditStyle },
  },
  {
    id: 'podcast-clips',
    tag: 'Podcasts',
    readTime: '3 min read',
    title: 'Turning 60-Minute Interviews into 10 Daily Shorts',
    summary:
      'Use automated speaker camera cuts and tight silence removal to convert long conversations into crisp, dynamic vertical segments.',
    actionLabel: 'Launch Podcast Studio',
    selection: { openPodcast: true },
  },
];

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HomeLandingPage({
  user,
  savedPresets,
  selectedUploadPresetId = '',
  onSelectUploadPresetId,
  projectCount,
  sampleLoading,
  onStartEditingFree,
  onTrySampleVideo,
  onSelectTemplate,
  onOpenAuth,
  onOpenAccountSettings,
  onSignOut,
  onOpenRankings,
}: HomeLandingPageProps) {
  const allPresets = listAllAvailablePresets(savedPresets);
  const activeHomePreset = allPresets.find((p) => p.id === selectedUploadPresetId) || null;
  const activeHomeReqs = detectPresetRequirements(activeHomePreset);
  const [activeModal, setActiveModal] = useState<LandingSectionModal>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  // Inline 3D player interactive state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);

  // Subtle 3D tilt following cursor on the player container
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 4, ry: -11 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setPlayheadSec((prev) => {
        const next = prev + 0.1;
        return next >= DEMO_DURATION_SEC ? 0 : Number(next.toFixed(1));
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!activeModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveModal(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [activeModal]);

  const currentBeat = useMemo(() => {
    return (
      DEMO_BEATS.find((b) => playheadSec >= b.start && playheadSec < b.end) || DEMO_BEATS[0]
    );
  }, [playheadSec]);

  const progressPct = Math.min(100, Math.max(0, (playheadSec / DEMO_DURATION_SEC) * 100));

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((4 - ny * 7).toFixed(2)),
      ry: Number((-11 + nx * 9).toFixed(2)),
    });
  };

  const handleStageMouseLeave = () => {
    setTilt({ rx: 4, ry: -11 });
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setPlayheadSec(Number((ratio * DEMO_DURATION_SEC).toFixed(1)));
  };

  const userInitial = (user?.name?.trim()?.[0] || user?.email?.[0] || 'U').toUpperCase();

  const navItems: Array<{
    id: 'home' | 'templates' | 'pricing' | 'blog';
    label: string;
    icon: typeof Home;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'templates', label: 'Templates', icon: LayoutTemplate },
    { id: 'pricing', label: 'Pricing', icon: Gem },
    { id: 'blog', label: 'Blog', icon: BookOpen },
  ];

  const handleNavClick = (id: 'home' | 'templates' | 'pricing' | 'blog') => {
    setMobileMenuOpen(false);
    if (id === 'home') {
      setActiveModal(null);
      return;
    }
    setActiveModal(id);
  };

  const featuresStrip = [
    {
      title: 'AI Clipping',
      desc: 'Find the best moments',
      icon: Zap,
    },
    {
      title: 'Auto Captions',
      desc: 'Add subtitles instantly',
      icon: Captions,
    },
    {
      title: 'Smart Editing',
      desc: 'Trim, enhance & customize',
      icon: SlidersHorizontal,
    },
    {
      title: 'Export Anywhere',
      desc: 'Download in high quality',
      icon: Download,
    },
  ];

  return (
    <div className="relative min-h-screen bg-[#F4F6F9] text-slate-900 flex flex-col overflow-x-clip selection:bg-sky-500/25 selection:text-sky-900">
      {/* Subtle Ambient Light-Blue Backdrops */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-36 -left-32 w-[520px] h-[520px] rounded-full bg-sky-300/25 blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-12 -right-24 w-[620px] h-[620px] rounded-full bg-blue-200/30 blur-[140px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-1/3 w-[480px] h-[260px] rounded-full bg-sky-200/25 blur-[120px]"
      />

      {/* Top Minimal SaaS Navbar */}
      <header className="relative z-30 w-full max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4 shrink-0">
        {/* Brand Logo */}
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="group inline-flex items-center gap-2.5 text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-lg px-1"
        >
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 via-sky-600 to-blue-700 text-white flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(2,132,199,0.5)] group-hover:scale-105 transition-transform duration-150">
            <Sparkles className="w-4 h-4 stroke-[2.3]" aria-hidden="true" />
          </span>
          <span className="font-display tracking-tight">Hope Clips</span>
        </button>

        {/* Center Glass Navigation */}
        <nav
          aria-label="Homepage Navigation"
          className="hidden md:flex items-center gap-1 rounded-full border border-slate-200 bg-white/90 backdrop-blur-md p-1 shadow-sm"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              (item.id === 'home' && activeModal === null) ||
              (item.id !== 'home' && activeModal === item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs lg:text-[13px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-sky-600 text-white font-semibold shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Actions: AI Rankings + Sign In + Upgrade */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {onOpenRankings && (
            <button
              type="button"
              onClick={onOpenRankings}
              title="Open AI Model Rankings Leaderboard"
              className="rankings-glow-btn inline-flex items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-2 text-xs sm:text-[13px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1599D6]"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-200 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">AI Rankings</span>
              <span className="sm:hidden">Rankings</span>
            </button>
          )}
          {user ? (
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-full border border-[#E3EAF1] bg-white hover:border-[#B9E0F4] px-2 py-1 pr-3 text-xs font-semibold text-[#172033] whitespace-nowrap cursor-pointer transition-colors shadow-xs"
              >
                <UserAvatar user={user} size="xs" />
                <span className="hidden sm:inline max-w-[100px] truncate">{user.name}</span>
              </button>
              {accountMenuOpen && (
                <div className="animate-ui-modal absolute right-0 mt-2 w-56 rounded-xl border border-[#E3EAF1] bg-white shadow-xl p-2.5 z-50 space-y-1.5">
                  <div className="px-2 py-1.5 border-b border-[#E3EAF1]">
                    <p className="text-xs font-semibold text-[#172033] truncate">{user.name}</p>
                    <p className="text-[11px] text-[#718096] truncate">{user.email}</p>
                  </div>
                  {onOpenAccountSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenAccountSettings();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#172033] hover:bg-[#E5F4FC] hover:text-[#1599D6] cursor-pointer transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                      <span>Account Settings</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onStartEditingFree();
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#172033] hover:bg-[#E5F4FC] hover:text-[#1599D6] cursor-pointer transition-colors"
                  >
                    Open Library ({projectCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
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
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-400 px-3.5 sm:px-4 py-2 text-xs sm:text-[13px] font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-xs"
            >
              <span>Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveModal('pricing')}
            className="hidden sm:inline-flex ui-btn-primary items-center gap-1.5 rounded-full px-3.5 sm:px-4 py-2 text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upgrade</span>
          </button>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate-300 bg-white text-slate-700 cursor-pointer shadow-xs"
          >
            {mobileMenuOpen ? (
              <X className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Menu className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden relative z-30 mx-4 mb-2 rounded-2xl border border-[#E3EAF1] bg-white/95 backdrop-blur-md shadow-md p-2 grid grid-cols-2 gap-1.5 animate-ui-enter">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              (item.id === 'home' && activeModal === null) ||
              (item.id !== 'home' && activeModal === item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  isActive
                    ? 'bg-[#1599D6] text-white'
                    : 'text-[#172033] hover:bg-[#E5F4FC] hover:text-[#1599D6]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
          {onOpenRankings && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenRankings();
              }}
              className="col-span-2 rankings-glow-btn flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-200 shrink-0" aria-hidden="true" />
              <span>AI Rankings Leaderboard</span>
            </button>
          )}
        </div>
      )}

      {/* Main Single-Screen Focused Hero */}
      <main className="relative z-10 flex-1 flex flex-col justify-between max-w-[1260px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-8 lg:pt-10 pb-6 sm:pb-8">
        <section className="my-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center py-4 lg:py-6">
          {/* Left Column: Clean Typographic Hierarchy + 2 CTAs */}
          <div className="lg:col-span-6 space-y-6 max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-semibold text-sky-700 shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />
              <span>AI-Powered Video Editing</span>
            </div>

            <h1 className="font-display font-bold tracking-tight text-slate-900 leading-[1.07] text-[clamp(2.45rem,4.7vw,3.95rem)]">
              Turn Long Videos
              <br />
              into{' '}
              <span className="relative inline-block">
                <span className="bg-gradient-to-r from-sky-600 via-sky-500 to-blue-600 bg-clip-text text-transparent">
                  Viral Clips
                </span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 260 18"
                  fill="none"
                  className="absolute -bottom-2 left-0 w-full h-3.5 pointer-events-none"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M3 13C66 4 176 3 257 9"
                    stroke="url(#viralUnderlineGrad)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient id="viralUnderlineGrad" x1="0" y1="0" x2="260" y2="0" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#0284C7" />
                      <stop offset="0.55" stopColor="#0EA5E9" />
                      <stop offset="1" stopColor="#2563EB" />
                    </linearGradient>
                  </defs>
                </svg>
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-[465px]">
              Upload once, edit manually or with AI, apply official or community templates, and publish everywhere with Hope Clips.
            </p>

            {/* Primary CTA Buttons */}
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={onStartEditingFree}
                className="ui-btn-primary inline-flex items-center justify-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <UploadCloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Start Editing Free</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsPlaying(true);
                  setActiveModal('demo');
                }}
                className="inline-flex items-center justify-center gap-2.5 rounded-full border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-400 px-6 py-3.5 text-sm font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 shadow-xs"
              >
                <PlayCircle className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
                <span>Watch Demo</span>
              </button>
            </div>

            {onSelectUploadPresetId && (
              <div className="max-w-[465px] rounded-2xl border border-slate-200 bg-white/95 shadow-xs p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-sky-700 uppercase tracking-wide">
                    Default Editing Template (Optional)
                  </span>
                  {activeHomePreset && (
                    <span className="text-[10px] text-emerald-600 font-semibold">
                      Selected
                    </span>
                  )}
                </div>
                <select
                  aria-label="Choose template before uploading"
                  value={selectedUploadPresetId}
                  onChange={(e) => onSelectUploadPresetId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-sky-500 cursor-pointer"
                >
                  <option value="">No template locked — decide after upload</option>
                  {allPresets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.isBuiltIn ? `★ ${p.name}` : p.name} ({p.tags.join(' · ')})
                    </option>
                  ))}
                </select>
                {activeHomePreset && (
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {activeHomeReqs.requiresSplitScreen && (
                      <span className="px-2 py-0.5 rounded bg-[#E5F4FC] text-[#1599D6] font-medium">
                        Split-Screen
                      </span>
                    )}
                    {activeHomeReqs.requiresFacecamDetection && (
                      <span className="px-2 py-0.5 rounded bg-[#E5F4FC] text-[#0E709F] font-medium">
                        Auto Facecam Detect
                      </span>
                    )}
                    {activeHomeReqs.requiresContinuousOnScreenText && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                        Continuous Text
                      </span>
                    )}
                    {activeHomeReqs.hasEffects && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[#172033] font-medium">
                        FX Preset
                      </span>
                    )}
                    {activeHomeReqs.hasSfx && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-medium">
                        SFX
                      </span>
                    )}
                    {activeHomeReqs.hasSignature && (
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-medium">
                        Signature
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Floating 3D Perspective Video Player */}
          <div className="lg:col-span-6 flex items-center justify-center lg:justify-end">
            <div
              ref={stageRef}
              onMouseMove={handleStageMouseMove}
              onMouseLeave={handleStageMouseLeave}
              className="relative w-full max-w-[570px] py-6 sm:py-8"
              style={{ perspective: '1350px' }}
            >
              {/* Subtle Orbital Halo Behind Player */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 h-[72%] rounded-[100%] border border-sky-400/35 -rotate-6"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 rounded-full bg-radial from-sky-300/20 via-sky-200/10 to-transparent blur-2xl"
              />

              {/* 3D Floating Player Container */}
              <div
                className="klip-3d-float relative transition-transform duration-300 ease-out"
                style={{
                  transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                  transformStyle: 'preserve-3d',
                }}
              >
                {/* Floating 3D Scissors Tile (Top-Left) */}
                <div
                  aria-hidden="true"
                  className="klip-3d-chip-float hidden sm:flex absolute -top-5 -left-4 z-20 w-13 h-13 md:w-14 md:h-14 rounded-2xl bg-[#1599D6] border border-white/40 shadow-[0_14px_28px_-6px_rgba(21,153,214,0.4)] items-center justify-center -rotate-12"
                  style={{ transform: 'translateZ(36px) rotate(-12deg)' }}
                >
                  <Scissors className="w-6 h-6 text-white stroke-[2.2]" />
                </div>

                {/* Floating 3D Captions Tile (Bottom-Right) */}
                <div
                  aria-hidden="true"
                  className="klip-3d-chip-float-delayed hidden sm:flex absolute -bottom-7 -right-5 z-20 w-12 h-12 md:w-13 md:h-13 rounded-2xl bg-[#1599D6] border border-white/40 shadow-[0_14px_28px_-6px_rgba(21,153,214,0.4)] items-center justify-center rotate-12"
                  style={{ transform: 'translateZ(36px) rotate(12deg)' }}
                >
                  <span className="inline-flex items-center justify-center rounded-md bg-white px-2 py-0.5 text-xs font-extrabold tracking-tight text-[#1599D6] shadow-xs">
                    CC
                  </span>
                </div>

                {/* Sleek Dark Charcoal Player Bezel */}
                <div className="relative rounded-2xl bg-[#111827] p-2.5 sm:p-3 border border-slate-700/80 shadow-[0_24px_60px_-16px_rgba(23,32,51,0.32)]">
                  <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#0B111E]">
                    {!imageFailed && (
                      <img
                        src={alpineLakePreview}
                        alt="Hope Clips AI Video Preview"
                        referrerPolicy="no-referrer"
                        onError={() => setImageFailed(true)}
                        className={`w-full h-full object-cover transition-transform duration-700 ${
                          isPlaying ? 'scale-[1.06]' : 'scale-100'
                        }`}
                      />
                    )}

                    {/* Fallback scenic gradient if thumbnail fails */}
                    {imageFailed && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-b from-slate-800 via-slate-900 to-[#111827]"
                      />
                    )}

                    {/* Subtle Cinematic Vignette */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/20"
                    />

                    {/* Live Demo Overlay Only When Playing */}
                    {isPlaying && (
                      <div className="absolute inset-x-0 bottom-14 px-4 flex flex-col items-center gap-1.5 text-center pointer-events-none animate-ui-enter">
                        <span className="text-[10px] font-semibold tracking-wide uppercase text-sky-100 bg-[#1599D6]/85 border border-sky-300/40 px-2.5 py-0.5 rounded-full backdrop-blur-sm">
                          {currentBeat.hookTag}
                        </span>
                        <p className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] bg-black/55 px-3 py-1 rounded-lg backdrop-blur-xs">
                          {currentBeat.caption}
                        </p>
                      </div>
                    )}

                    {/* Central Circular Frosted Play / Pause Button */}
                    <button
                      type="button"
                      onClick={() => setIsPlaying((v) => !v)}
                      aria-label={isPlaying ? 'Pause video preview' : 'Play video preview'}
                      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/20 hover:bg-white/30 border border-white/35 backdrop-blur-md flex items-center justify-center text-white shadow-[0_8px_28px_rgba(0,0,0,0.35)] transition-all duration-200 cursor-pointer ${
                        isPlaying ? 'opacity-0 hover:opacity-100 focus:opacity-100' : 'opacity-100'
                      }`}
                    >
                      {isPlaying ? (
                        <Pause className="w-6 h-6 fill-white" aria-hidden="true" />
                      ) : (
                        <Play className="w-6 h-6 fill-white translate-x-[1px]" aria-hidden="true" />
                      )}
                    </button>

                    {/* Embedded Bottom Scrubber Control Bar */}
                    <div className="absolute inset-x-0 bottom-0 px-3.5 py-2.5 bg-gradient-to-t from-black/85 via-black/55 to-transparent flex items-center gap-2.5 sm:gap-3">
                      <button
                        type="button"
                        onClick={() => setIsPlaying((v) => !v)}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="text-white hover:text-sky-300 transition-colors cursor-pointer shrink-0"
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        )}
                      </button>

                      <span className="font-mono text-[11px] text-slate-200 tabular-nums whitespace-nowrap shrink-0">
                        {formatClock(playheadSec)} / {formatClock(DEMO_DURATION_SEC)}
                      </span>

                      <div
                        role="slider"
                        tabIndex={0}
                        aria-label="Preview timeline"
                        aria-valuemin={0}
                        aria-valuemax={DEMO_DURATION_SEC}
                        aria-valuenow={Math.round(playheadSec)}
                        onClick={handleScrub}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowRight') {
                            setPlayheadSec((p) => Math.min(DEMO_DURATION_SEC, p + 2));
                          } else if (e.key === 'ArrowLeft') {
                            setPlayheadSec((p) => Math.max(0, p - 2));
                          }
                        }}
                        className="relative flex-1 h-1.5 rounded-full bg-white/25 cursor-pointer group/bar"
                      >
                        <div
                          className="h-full rounded-full bg-[#1599D6] transition-all duration-100"
                          style={{ width: `${progressPct}%` }}
                        />
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-sm opacity-90 group-hover/bar:scale-125 transition-transform"
                          style={{ left: `${progressPct}%` }}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsMuted((m) => !m)}
                        aria-label={isMuted ? 'Unmute preview' : 'Mute preview'}
                        className="text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        {isMuted ? (
                          <VolumeX className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveModal('demo')}
                        aria-label="Expand demo preview"
                        className="text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Feature Strip (Single Clean 4-Item Horizontal Row) */}
        <section
          aria-label="Core Capabilities"
          className="mt-4 lg:mt-6 pt-6 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200"
        >
          {featuresStrip.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="flex flex-col items-center text-center px-4 py-3.5 sm:py-3 gap-1.5"
              >
                <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600 mb-0.5 shadow-xs">
                  <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                </div>
                <h2 className="text-sm font-bold text-slate-900 tracking-tight">{feat.title}</h2>
                <p className="text-xs text-slate-600">{feat.desc}</p>
              </div>
            );
          })}
        </section>
      </main>

      {/* Connected Interactive Modals (Demo / Templates / Pricing / Blog) */}
      {activeModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="animate-ui-backdrop fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-ui-modal w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#E3EAF1] bg-white shadow-2xl p-5 sm:p-6 space-y-5"
          >
            {/* DEMO MODAL */}
            {activeModal === 'demo' && (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#E3EAF1] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1599D6]">
                      Interactive Walkthrough
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-[#172033] font-display">
                      How Hope Clips Turns Long Videos into Viral Clips
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close demo"
                    onClick={() => setActiveModal(null)}
                    className="p-2 rounded-lg text-[#718096] hover:text-[#172033] hover:bg-[#F5F8FC] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="relative aspect-video rounded-xl overflow-hidden border border-[#E3EAF1] bg-[#111827]">
                  {!imageFailed && (
                    <img
                      src={alpineLakePreview}
                      alt="Hope Clips Interactive Demo"
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover transition-transform duration-700 ${
                        isPlaying ? 'scale-105' : 'scale-100'
                      }`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/30" />

                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-md bg-[#1599D6] text-white text-[11px] font-semibold">
                      {currentBeat.hookTag}
                    </span>
                  </div>

                  <div className="absolute inset-x-4 bottom-14 text-center space-y-2">
                    <p className="inline-block px-4 py-1.5 rounded-lg bg-black/70 border border-white/10 text-sm sm:text-base font-extrabold text-white tracking-wide">
                      {currentBeat.caption}
                    </p>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 px-4 py-3 bg-black/75 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((v) => !v)}
                      className="text-white hover:text-sky-300 cursor-pointer"
                      aria-label={isPlaying ? 'Pause demo' : 'Play demo'}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      )}
                    </button>
                    <span className="font-mono text-xs text-slate-200 tabular-nums">
                      {formatClock(playheadSec)} / {formatClock(DEMO_DURATION_SEC)}
                    </span>
                    <div
                      onClick={handleScrub}
                      className="flex-1 h-1.5 rounded-full bg-white/20 cursor-pointer"
                    >
                      <div
                        className="h-full rounded-full bg-[#1599D6]"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-[#718096]">
                    Load a built-in sample clip right inside Studio, or upload your own MP4/MOV.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={sampleLoading}
                      onClick={() => {
                        setActiveModal(null);
                        onTrySampleVideo();
                      }}
                      className="ui-btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5 text-[#1599D6]" aria-hidden="true" />
                      <span>{sampleLoading ? 'Creating Sample...' : 'Try Sample in Studio'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onStartEditingFree();
                      }}
                      className="ui-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Start Editing Free</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* TEMPLATES MODAL */}
            {activeModal === 'templates' && (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#E3EAF1] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1599D6]">
                      Workflows &amp; Saved Presets
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-[#172033] font-display">
                      Choose a Clipping Template
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close templates"
                    onClick={() => setActiveModal(null)}
                    className="p-2 rounded-lg text-[#718096] hover:text-[#172033] hover:bg-[#F5F8FC] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1599D6]">
                      Official Hope Clips Templates
                    </h3>
                    <span className="text-[11px] text-[#718096]">
                      Personal presets live privately in My Templates inside the Templates tab.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {HOPE_CLIPS_BUILT_IN_TEMPLATES.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-4 flex flex-col justify-between gap-3 hover:border-[#B9E0F4] transition-colors"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-sm font-semibold text-[#172033]">{tpl.name}</h4>
                            <span className="text-[10px] font-semibold text-[#1599D6] bg-[#E5F4FC] border border-[#B9E0F4] px-2 py-0.5 rounded-full shrink-0">
                              {tpl.badge}
                            </span>
                          </div>
                          <p className="text-xs text-[#718096] leading-relaxed">{tpl.subtitle}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveModal(null);
                            onSelectTemplate({
                              videoMode: tpl.videoMode,
                              autoEditStyle: tpl.autoEditStyle,
                              openPodcast: tpl.openPodcast,
                            });
                          }}
                          className="ui-btn-primary w-full py-2 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Use Official Template
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* PRICING MODAL */}
            {activeModal === 'pricing' && (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#E3EAF1] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1599D6]">
                      Simple Plans
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-[#172033] font-display">
                      Start Free, Upgrade Anytime
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close pricing"
                    onClick={() => setActiveModal(null)}
                    className="p-2 rounded-lg text-[#718096] hover:text-[#172033] hover:bg-[#F5F8FC] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Free Plan */}
                  <div className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-5 flex flex-col justify-between gap-5">
                    <div className="space-y-3">
                      <div>
                        <h3 className="text-base font-bold text-[#172033]">Starter</h3>
                        <p className="text-xs text-[#718096] mt-0.5">
                          Everything needed to clip &amp; post immediately.
                        </p>
                      </div>
                      <p className="text-3xl font-bold text-[#172033] font-display">
                        $0 <span className="text-xs font-normal text-[#718096]">/ forever</span>
                      </p>
                      <ul className="space-y-2 text-xs text-[#172033]">
                        {[
                          'AI viral clip detection & 2-second hook scoring',
                          'Synced word-pop & karaoke captions',
                          '9:16, 1:1, and 16:9 smart reframing',
                          '720p & 1080p MP4 + SRT export',
                        ].map((line) => (
                          <li key={line} className="flex items-center gap-2">
                            <Check className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        onStartEditingFree();
                      }}
                      className="ui-btn-secondary w-full py-2.5 rounded-lg border text-xs font-semibold cursor-pointer"
                    >
                      Start Editing Free
                    </button>
                  </div>

                  {/* Pro Plan */}
                  <div className="rounded-xl border border-[#1599D6] bg-[#E5F4FC]/50 p-5 flex flex-col justify-between gap-5 shadow-xs">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-[#172033]">Hope Clips Pro</h3>
                        <span className="text-[10px] font-semibold text-white bg-[#1599D6] px-2.5 py-0.5 rounded-full">
                          Recommended
                        </span>
                      </div>
                      <p className="text-xs text-[#718096]">
                        Built for daily creators, podcasts &amp; editing teams.
                      </p>
                      <p className="text-3xl font-bold text-[#172033] font-display">
                        $19 <span className="text-xs font-normal text-[#718096]">/ month</span>
                      </p>
                      <ul className="space-y-2 text-xs text-[#172033]">
                        {[
                          'Cross-device cloud preset & watermark sync',
                          'Pro & Smart Hybrid multi-model AI routing',
                          'Multi-cam Podcast Studio + auto B-roll',
                          'Batch export top viral clips in 1080p',
                        ].map((line) => (
                          <li key={line} className="flex items-center gap-2">
                            <Check className="w-3.5 h-3.5 text-[#1599D6] shrink-0" aria-hidden="true" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModal(null);
                        if (user) {
                          onStartEditingFree();
                        } else {
                          onOpenAuth();
                        }
                      }}
                      className="ui-btn-primary w-full py-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{user ? 'Open Pro Workspace' : 'Sign In & Upgrade'}</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* BLOG MODAL */}
            {activeModal === 'blog' && (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-[#E3EAF1] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1599D6]">
                      Creator Playbook
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-[#172033] font-display">
                      Hope Clips Guides &amp; Insights
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close blog"
                    onClick={() => setActiveModal(null)}
                    className="p-2 rounded-lg text-[#718096] hover:text-[#172033] hover:bg-[#F5F8FC] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-3">
                  {BLOG_ARTICLES.map((post) => (
                    <article
                      key={post.id}
                      className="rounded-xl border border-[#E3EAF1] bg-[#F5F8FC] p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#718096]">
                        <span className="font-semibold text-[#1599D6]">{post.tag}</span>
                        <span>{post.readTime}</span>
                      </div>
                      <h3 className="text-sm sm:text-base font-semibold text-[#172033]">
                        {post.title}
                      </h3>
                      <p className="text-xs text-[#718096] leading-relaxed">{post.summary}</p>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveModal(null);
                            onSelectTemplate(post.selection);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1599D6] hover:text-[#1184BA] cursor-pointer"
                        >
                          <span>{post.actionLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
