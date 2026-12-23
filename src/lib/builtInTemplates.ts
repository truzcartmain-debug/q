import type { AiEditStyle, AspectRatio, VideoMode } from '../types';

export interface BuiltInHopeTemplate {
  id: string;
  name: string;
  subtitle: string;
  category: 'gaming' | 'podcast' | 'streamer' | 'cinematic' | 'relatable' | 'captions';
  badge: string;
  aspectRatio: AspectRatio;
  videoMode: VideoMode;
  autoEditStyle?: AiEditStyle;
  openPodcast?: boolean;
  highlights: string[];
  settings: {
    captionStyle: string;
    captionAnimation: string;
    captionColor: string;
    captionFontSizePct?: number;
    captionYPct?: number;
    colorGrade: string;
    cropMode?: string;
    autoZoomEnabled?: boolean;
    impactFlash?: boolean;
    shakeEnabled?: boolean;
    sfxIntensity?: 'subtle' | 'medium' | 'high';
    gamingHookBanner?: boolean;
    relatableText?: boolean;
  };
}

/**
 * Official Hope Clips built-in starter templates.
 * Strictly separated from personal user-saved presets and public community marketplace items.
 */
export const HOPE_CLIPS_BUILT_IN_TEMPLATES: BuiltInHopeTemplate[] = [
  {
    id: 'hc-builtin-viral-voiceover',
    name: 'Viral Voiceover Reels',
    subtitle: '9:16 smart reframe, bold kinetic captions, crisp contrast & balanced punchline SFX.',
    category: 'captions',
    badge: 'Most Popular',
    aspectRatio: '9:16',
    videoMode: 'standard',
    autoEditStyle: 'viral-podcast',
    highlights: ['9:16 vertical', 'Bold pop captions', 'Auto SFX'],
    settings: {
      captionStyle: 'hormozi-pop',
      captionAnimation: 'pop',
      captionColor: '#facc15',
      captionFontSizePct: 100,
      captionYPct: 72,
      colorGrade: 'vibrant-hdr',
      autoZoomEnabled: true,
      sfxIntensity: 'medium',
    },
  },
  {
    id: 'hc-builtin-streamer-split',
    name: 'Streamer Split-Screen',
    subtitle: 'Clean top facecam and bottom gameplay framing with crisp reaction captions.',
    category: 'streamer',
    badge: 'Creator Pick',
    aspectRatio: '9:16',
    videoMode: 'streamer',
    autoEditStyle: 'streamer-reaction',
    highlights: ['9:16 split', 'Facecam detect', 'Zero stretch'],
    settings: {
      captionStyle: 'bold-impact',
      captionAnimation: 'pop',
      captionColor: '#ffffff',
      captionFontSizePct: 96,
      captionYPct: 50,
      colorGrade: 'cinematic-crisp',
      cropMode: 'split',
      autoZoomEnabled: true,
      sfxIntensity: 'medium',
    },
  },
  {
    id: 'hc-builtin-gaming-hook',
    name: 'Gaming Top Hook Bar',
    subtitle: 'Clean high-contrast top hook banner over full gameplay footage with smooth framing.',
    category: 'gaming',
    badge: 'High Retention',
    aspectRatio: '9:16',
    videoMode: 'gaming-hook',
    highlights: ['Top hook banner', 'Full frame', 'No zoom distortion'],
    settings: {
      captionStyle: 'clean-modern',
      captionAnimation: 'fade',
      captionColor: '#38bdf8',
      captionFontSizePct: 92,
      captionYPct: 76,
      colorGrade: 'vibrant-hdr',
      gamingHookBanner: true,
      sfxIntensity: 'subtle',
    },
  },
  {
    id: 'hc-builtin-cinematic-impact',
    name: 'Cinematic Speed Impact',
    subtitle: 'Low-opacity dark impact flashes, damped smooth shakes, and dramatic contrast.',
    category: 'cinematic',
    badge: 'Pro Look',
    aspectRatio: '9:16',
    videoMode: 'standard',
    autoEditStyle: 'phonk-skull',
    highlights: ['Dark impact flash', 'Damped shake', 'Crisp grade'],
    settings: {
      captionStyle: 'minimal-clean',
      captionAnimation: 'fade',
      captionColor: '#ffffff',
      captionFontSizePct: 88,
      captionYPct: 78,
      colorGrade: 'cinematic-moody',
      autoZoomEnabled: true,
      impactFlash: true,
      shakeEnabled: true,
      sfxIntensity: 'high',
    },
  },
  {
    id: 'hc-builtin-relatable-pov',
    name: 'Relatable On-Screen POV',
    subtitle: 'Natural, conversational on-screen text timed to emotional or humorous moments.',
    category: 'relatable',
    badge: 'Trending',
    aspectRatio: '9:16',
    videoMode: 'standard',
    highlights: ['Relatable POV text', 'Natural tone', 'Clean framing'],
    settings: {
      captionStyle: 'clean-modern',
      captionAnimation: 'slide-up',
      captionColor: '#ffffff',
      captionFontSizePct: 94,
      captionYPct: 74,
      colorGrade: 'natural-clean',
      relatableText: true,
      sfxIntensity: 'subtle',
    },
  },
  {
    id: 'hc-builtin-podcast-multicam',
    name: 'Multi-Cam Podcast Cut',
    subtitle: 'Speaker-focused camera switching, clean voice leveling, and dual-color subtitles.',
    category: 'podcast',
    badge: 'Podcast Studio',
    aspectRatio: '9:16',
    videoMode: 'standard',
    openPodcast: true,
    highlights: ['Speaker focus', 'Voice leveling', 'Dual-color captions'],
    settings: {
      captionStyle: 'karaoke-box',
      captionAnimation: 'pop',
      captionColor: '#38bdf8',
      captionFontSizePct: 96,
      captionYPct: 72,
      colorGrade: 'natural-clean',
      sfxIntensity: 'subtle',
    },
  },
];
