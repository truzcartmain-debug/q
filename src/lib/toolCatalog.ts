import type { StudioLeftCategory, StudioRightTab } from '../types.ts';

export type ToolCategoryId =
  | 'ai-tools'
  | 'video-editing'
  | 'audio-editing'
  | 'captions-subtitles'
  | 'speakers-camera'
  | 'broll-media'
  | 'effects-transitions'
  | 'branding-templates'
  | 'export-rendering';

export type ToolStudioScope = 'normal' | 'podcast' | 'both';

export type NormalInspectorTabId =
  | 'hook'
  | 'streamer'
  | 'sfx'
  | 'ai'
  | 'framing'
  | 'captions'
  | 'onscreen'
  | 'score';

export type PodcastInspectorTabId =
  | 'speakers'
  | 'camera'
  | 'audio'
  | 'broll'
  | 'subtitles'
  | 'branding';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
}

export interface StudioToolItem {
  id: string;
  name: string;
  category: ToolCategoryId;
  studio: ToolStudioScope;
  description: string;
  keywords: string[];
  normalTab?: NormalInspectorTabId;
  leftCategory?: StudioLeftCategory;
  rightTab?: StudioRightTab;
  podcastTab?: PodcastInspectorTabId;
  anchorId: string;
  frequent?: boolean;
  specialAction?:
    | 'auto-podcast-drawer'
    | 'ai-usage'
    | 'settings-modal'
    | 'presets'
    | 'export-modal'
    | 'export-dock'
    | 'timeline';
}

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'ai-tools',
    order: 1,
    label: 'AI Tools',
    shortLabel: 'AI',
    description: 'AI routing, auto-edit pipelines, virality scoring, and metadata copywriters.',
  },
  {
    id: 'video-editing',
    order: 2,
    label: 'Video Editing',
    shortLabel: 'Video',
    description: 'Aspect ratio, reframing, trim timeline, silence cutting, and color grading.',
  },
  {
    id: 'audio-editing',
    order: 3,
    label: 'Audio Editing',
    shortLabel: 'Audio',
    description: 'Voice polish, noise reduction, auto-leveling, SFX cues, and ducked BGM.',
  },
  {
    id: 'captions-subtitles',
    order: 4,
    label: 'Captions & Subtitles',
    shortLabel: 'Captions',
    description: 'Kinetic captions, karaoke word highlights, typography, positioning, and SRT import/export.',
  },
  {
    id: 'speakers-camera',
    order: 5,
    label: 'Speakers & Camera',
    shortLabel: 'Camera',
    description: 'Face detection, speaker stage framing, split-screen facecam, camera cuts, and push zoom.',
  },
  {
    id: 'broll-media',
    order: 6,
    label: 'B-Roll & Media',
    shortLabel: 'B-Roll',
    description: 'Stock video/photo search, custom cutaway uploads, and split secondary media clips.',
  },
  {
    id: 'effects-transitions',
    order: 7,
    label: 'Effects & Transitions',
    shortLabel: 'FX',
    description: 'Hook banners, beat zooms, impact shakes/flashes, transitions, smoke, and ending stamps.',
  },
  {
    id: 'branding-templates',
    order: 8,
    label: 'Branding & Templates',
    shortLabel: 'Branding',
    description: 'Saved Studio presets, portable JSON templates, on-screen text, and watermarks/logos.',
  },
  {
    id: 'export-rendering',
    order: 9,
    label: 'Export & Rendering',
    shortLabel: 'Export',
    description: 'Resolution, frame rate, FFmpeg MP4 rendering, and SRT subtitle downloads.',
  },
];

export const STUDIO_TOOL_CATALOG: StudioToolItem[] = [
  // 1. AI Tools
  {
    id: 'ai-auto-kit',
    name: 'Master AI Auto-Kit & Regenerate',
    category: 'ai-tools',
    studio: 'normal',
    description: 'Toggle subtitles, hook text, and SFX together or regenerate all AI layers in one click.',
    keywords: ['ai', 'auto kit', 'regenerate', 'master', 'subtitles', 'hook', 'sfx'],
    normalTab: 'ai',
    leftCategory: 'clips',
    rightTab: 'ai',
    anchorId: 'tool-ai-auto-kit',
    frequent: true,
  },
  {
    id: 'ai-auto-edit-studio',
    name: 'AI Auto Edit Studio',
    category: 'ai-tools',
    studio: 'normal',
    description: 'Analyze scenes, faces, and audio peaks to auto-place zooms, punch-ins, and flashes.',
    keywords: ['auto edit', 'scenes', 'punch in', 'zoom', 'streamer', 'phonk', 'viral podcast'],
    normalTab: 'ai',
    leftCategory: 'elements',
    rightTab: 'ai',
    anchorId: 'tool-ai-auto-edit',
    frequent: true,
  },
  {
    id: 'ai-2s-hook-detector',
    name: 'AI 2-Second Hook Detector',
    category: 'ai-tools',
    studio: 'normal',
    description: 'Analyze opening 1-2s audio, frames & transcript, score hooks 0-100, and prioritize >80 clips.',
    keywords: ['hook', '2s', 'two second', 'opening', 'priority', '80', 'shock', 'curiosity', 'score'],
    normalTab: 'score',
    leftCategory: 'clips',
    rightTab: 'ai',
    anchorId: 'tool-ai-hook-detector',
    frequent: true,
  },
  {
    id: 'ai-virality-score',
    name: 'Virality Score & Hook Writer',
    category: 'ai-tools',
    studio: 'normal',
    description: 'Inspect hook/flow/value scores, send hooks to Hook Bar, and AI-rewrite titles.',
    keywords: ['score', 'virality', 'hook', 'rewrite', 'title', 'caption', 'why it works'],
    normalTab: 'score',
    leftCategory: 'clips',
    rightTab: 'ai',
    anchorId: 'tool-ai-score',
  },
  {
    id: 'ai-reanalyze-mode',
    name: 'AI Mode & Model Settings',
    category: 'ai-tools',
    studio: 'both',
    description: 'Switch between Normal, Pro, Smart Hybrid, and Offline modes or manage AI quota & models.',
    keywords: ['model', 'gemini', 'groq', 'openai', 'pro', 'hybrid', 'offline', 'quota', 'limits', 'settings'],
    normalTab: 'ai',
    leftCategory: 'clips',
    rightTab: 'ai',
    podcastTab: 'branding',
    anchorId: 'tool-ai-usage',
    specialAction: 'settings-modal',
  },
  {
    id: 'podcast-auto-editor',
    name: 'One-Click Auto Podcast Editor',
    category: 'ai-tools',
    studio: 'podcast',
    description: 'Pick an editing style to transcribe, diarize speakers, cut silence, add B-roll, SFX, and hooks.',
    keywords: ['auto podcast', 'one click', 'viral interview', 'debate', 'documentary', 'cinematic glow'],
    podcastTab: 'speakers',
    anchorId: 'tool-podcast-auto-editor',
    specialAction: 'auto-podcast-drawer',
    frequent: true,
  },
  {
    id: 'podcast-ai-copywriter',
    name: 'AI Title, Hook & Social Copy',
    category: 'ai-tools',
    studio: 'podcast',
    description: 'Generate a scroll-stopping headline, opening hook, social post caption, and hashtags.',
    keywords: ['title', 'hook', 'social caption', 'hashtags', 'copywriter', 'metadata'],
    podcastTab: 'branding',
    anchorId: 'tool-podcast-ai-copy',
    frequent: true,
  },

  // 2. Video Editing
  {
    id: 'normal-aspect-reframe',
    name: 'Aspect Ratio, Reframe & Pan/Zoom',
    category: 'video-editing',
    studio: 'normal',
    description: 'Set 9:16, 1:1, or 16:9 canvas, choose Fit/Fill/Split reframing, and adjust zoom & pan.',
    keywords: ['aspect', '9:16', '1:1', '16:9', 'reframe', 'fit', 'fill', 'zoom', 'pan', 'crop'],
    normalTab: 'framing',
    leftCategory: 'media',
    rightTab: 'video',
    anchorId: 'tool-normal-framing',
    frequent: true,
  },
  {
    id: 'normal-color-grading',
    name: 'Color Grading & Clarity',
    category: 'video-editing',
    studio: 'normal',
    description: 'Apply 4K Ultra, Studio HD, Speed HDR, Crisp, Cinema, or fine Brightness/Contrast/Saturation/Sharpness.',
    keywords: ['color', 'grade', 'lut', 'brightness', 'contrast', 'saturation', 'sharpness', 'hdr'],
    normalTab: 'framing',
    leftCategory: 'elements',
    rightTab: 'effects',
    anchorId: 'tool-normal-color',
    frequent: true,
  },
  {
    id: 'podcast-silence-removal',
    name: 'Silence & Pause Removal',
    category: 'video-editing',
    studio: 'podcast',
    description: 'Automatically trim long dead pauses during MP4 export while keeping captions, shots, and SFX synced.',
    keywords: ['silence', 'pause', 'dead air', 'trim', 'cut', 'jump cut'],
    podcastTab: 'audio',
    anchorId: 'tool-podcast-voice-polish',
    frequent: true,
  },
  {
    id: 'podcast-color-grading',
    name: 'Color Grading & Clarity',
    category: 'video-editing',
    studio: 'podcast',
    description: 'Shared studio color presets and Sharpness/Brightness/Contrast/Saturation sliders with live preview.',
    keywords: ['color', 'grade', 'lut', 'brightness', 'contrast', 'saturation', 'sharpness', 'hdr'],
    podcastTab: 'audio',
    anchorId: 'tool-podcast-color',
  },
  {
    id: 'podcast-range-trim',
    name: 'Short Start & End Trim Range',
    category: 'video-editing',
    studio: 'podcast',
    description: 'Fine-tune short start/end boundaries and scrub the multitrack timeline.',
    keywords: ['trim', 'start', 'end', 'range', 'duration', 'timeline'],
    podcastTab: 'camera',
    anchorId: 'tool-podcast-export',
    specialAction: 'export-dock',
  },

  // 3. Audio Editing
  {
    id: 'normal-voice-sfx',
    name: 'Voice SFX Cues & Meme Soundboard',
    category: 'audio-editing',
    studio: 'normal',
    description: 'Place timed SFX hits on words or timestamps and trigger flash reactions.',
    keywords: ['sfx', 'sound effect', 'ding', 'boom', 'meme', 'flash', 'audio'],
    normalTab: 'sfx',
    leftCategory: 'audio',
    rightTab: 'audio',
    anchorId: 'tool-normal-sfx',
    frequent: true,
  },
  {
    id: 'normal-audio-bgm',
    name: 'Audio Mix & Background Music',
    category: 'audio-editing',
    studio: 'normal',
    description: 'Mute or level original audio and mix looping background music tracks with custom time bounds.',
    keywords: ['music', 'bgm', 'background', 'volume', 'mute', 'audio', 'level'],
    normalTab: 'sfx',
    leftCategory: 'audio',
    rightTab: 'audio',
    anchorId: 'tool-normal-bgm',
  },
  {
    id: 'podcast-voice-polish',
    name: 'Voice Polish, Denoise & Leveling',
    category: 'audio-editing',
    studio: 'podcast',
    description: 'FFmpeg afftdn noise reduction, voice presence EQ, and broadcast loudness normalization.',
    keywords: ['noise', 'denoise', 'afftdn', 'voice eq', 'leveling', 'loudness', 'polish'],
    podcastTab: 'audio',
    anchorId: 'tool-podcast-voice-polish',
    frequent: true,
  },
  {
    id: 'podcast-bgm-ducking',
    name: 'Background Music & Voice Ducking',
    category: 'audio-editing',
    studio: 'podcast',
    description: 'Add podcast background music that automatically ducks volume whenever a speaker talks.',
    keywords: ['bgm', 'music', 'ducking', 'sidechain', 'track', 'volume'],
    podcastTab: 'audio',
    anchorId: 'tool-podcast-bgm',
  },
  {
    id: 'podcast-sfx-cues',
    name: 'Podcast Sound Effects Timeline',
    category: 'audio-editing',
    studio: 'podcast',
    description: 'Add, audition, and timestamp subtle transition and punchline SFX cues.',
    keywords: ['sfx', 'sound effect', 'cue', 'audition', 'play'],
    podcastTab: 'audio',
    anchorId: 'tool-podcast-sfx',
  },

  // 4. Captions & Subtitles
  {
    id: 'normal-captions-style',
    name: 'Kinetic Captions & Color Subtitles',
    category: 'captions-subtitles',
    studio: 'normal',
    description: 'Pick caption animations, Cinematic Glow AE presets, font family, size, colors, and Y position.',
    keywords: ['captions', 'subtitles', 'kinetic', 'glow', 'color', 'font', 'size', 'position'],
    normalTab: 'captions',
    leftCategory: 'text',
    rightTab: 'captions',
    anchorId: 'tool-normal-captions',
    frequent: true,
  },
  {
    id: 'normal-srt-timeline',
    name: 'Subtitle Timeline & SRT Upload',
    category: 'captions-subtitles',
    studio: 'normal',
    description: 'Edit word timing directly, import .srt/.vtt/.ass files, or download SRT.',
    keywords: ['srt', 'vtt', 'ass', 'upload', 'timeline', 'sync', 'words', 'phrase'],
    normalTab: 'captions',
    leftCategory: 'text',
    rightTab: 'captions',
    anchorId: 'tool-normal-captions-sync',
  },
  {
    id: 'podcast-karaoke-subtitles',
    name: 'Karaoke Word-Highlight Subtitles',
    category: 'captions-subtitles',
    studio: 'podcast',
    description: 'Customize active word highlight color, neon glow, words per line, and edit dialogue text.',
    keywords: ['karaoke', 'subtitles', 'captions', 'highlight', 'words', 'glow', 'dialogue'],
    podcastTab: 'subtitles',
    anchorId: 'tool-podcast-subtitles',
    frequent: true,
  },

  // 5. Speakers & Camera
  {
    id: 'normal-streamer-split',
    name: 'Facecam Split-Screen & Crop Areas',
    category: 'speakers-camera',
    studio: 'normal',
    description: 'Configure top/bottom facecam & gameplay regions, two-stage split transitions, and dual sources.',
    keywords: ['streamer', 'facecam', 'split', 'crop', 'gameplay', 'webcam', 'two stage'],
    normalTab: 'streamer',
    leftCategory: 'media',
    rightTab: 'video',
    anchorId: 'tool-normal-streamer',
    frequent: true,
  },
  {
    id: 'podcast-speakers-cutout',
    name: 'AI Speakers, Anchors & Framing',
    category: 'speakers-camera',
    studio: 'podcast',
    description: 'Detect speaker faces, tune close-up anchor X/Y/zoom, and adjust stage crop & framing.',
    keywords: ['speaker', 'face', 'detect', 'framing', 'crop', 'anchor', 'zoom'],
    podcastTab: 'speakers',
    anchorId: 'tool-podcast-speakers',
    frequent: true,
  },
  {
    id: 'podcast-camera-zoom',
    name: 'Auto Camera Cuts & Face-Track Zoom',
    category: 'speakers-camera',
    studio: 'podcast',
    description: 'Switch single close-up, two-speaker split, alternating cuts, transitions, and dynamic push zoom.',
    keywords: ['camera', 'shot', 'cut', 'two-speaker', 'zoom', 'face tracking', 'transition'],
    podcastTab: 'camera',
    anchorId: 'tool-podcast-camera',
    frequent: true,
  },

  // 6. B-Roll & Media
  {
    id: 'normal-secondary-media',
    name: 'Split Secondary Clip Source',
    category: 'broll-media',
    studio: 'normal',
    description: 'Pair a secondary uploaded project or area crop into the split-screen layout.',
    keywords: ['secondary', 'media', 'split', 'b-roll', 'clip', 'source'],
    normalTab: 'streamer',
    leftCategory: 'media',
    rightTab: 'video',
    anchorId: 'tool-normal-streamer',
  },
  {
    id: 'podcast-broll-search',
    name: 'Stock & Custom B-Roll Cutaways',
    category: 'broll-media',
    studio: 'podcast',
    description: 'Search Pexels, Pixabay, and Wikimedia stock media or upload custom B-roll clips and images.',
    keywords: ['b-roll', 'broll', 'stock', 'pexels', 'pixabay', 'wikimedia', 'upload', 'cutaway'],
    podcastTab: 'broll',
    anchorId: 'tool-podcast-broll',
    frequent: true,
  },

  // 7. Effects & Transitions
  {
    id: 'normal-hook-banner',
    name: 'Animated Gaming Hook Banner',
    category: 'effects-transitions',
    studio: 'normal',
    description: 'Top white or dark hook bar with custom multi-line text, icon, and pop-in motion.',
    keywords: ['hook bar', 'banner', 'gaming hook', 'top bar', 'animation'],
    normalTab: 'hook',
    leftCategory: 'text',
    rightTab: 'effects',
    anchorId: 'tool-normal-hook',
    frequent: true,
  },
  {
    id: 'normal-fx-smoke-ending',
    name: 'Beat Pulse, Shake, Flash & Skull Ending',
    category: 'effects-transitions',
    studio: 'normal',
    description: 'Enable audio-reactive beat zooms, impact shakes/flashes, smoke backdrop, and ending freeze stamps.',
    keywords: ['beat', 'pulse', 'shake', 'flash', 'smoke', 'ending', 'skull', 'phonk', 'freeze'],
    normalTab: 'framing',
    leftCategory: 'elements',
    rightTab: 'effects',
    anchorId: 'tool-normal-fx',
  },
  {
    id: 'podcast-shot-transitions',
    name: 'Shot Transitions & Vignette Backdrop',
    category: 'effects-transitions',
    studio: 'podcast',
    description: 'Configure hard cuts, crossfades, dynamic zoom-in transitions, and studio backdrop gradients.',
    keywords: ['transition', 'crossfade', 'zoom-in', 'vignette', 'backdrop'],
    podcastTab: 'camera',
    anchorId: 'tool-podcast-shot-edit',
  },

  // 8. Branding & Templates
  {
    id: 'normal-saved-presets',
    name: 'Saved Studio Presets (JSON)',
    category: 'branding-templates',
    studio: 'normal',
    description: 'Save, export, or upload portable .klipcut-preset.json setups to apply across clips and devices.',
    keywords: ['preset', 'template', 'json', 'save', 'upload', 'export', 'apply all'],
    normalTab: 'framing',
    leftCategory: 'brand',
    rightTab: 'video',
    anchorId: 'tool-normal-presets',
    specialAction: 'presets',
    frequent: true,
  },
  {
    id: 'normal-onscreen-text',
    name: 'On-Screen Hook & Timed Text',
    category: 'branding-templates',
    studio: 'normal',
    description: 'Add timed on-screen callout text with custom box styling, typography, and X/Y placement.',
    keywords: ['on-screen', 'text', 'overlay', 'callout', 'sticker', 'title'],
    normalTab: 'onscreen',
    leftCategory: 'text',
    rightTab: 'effects',
    anchorId: 'tool-normal-onscreen',
  },
  {
    id: 'podcast-watermark-presets',
    name: 'Watermark, Logo PNG & Brand Presets',
    category: 'branding-templates',
    studio: 'podcast',
    description: 'Overlay non-destructive show handle, custom PNG logo, and reusable branding presets.',
    keywords: ['watermark', 'logo', 'png', 'handle', 'branding', 'preset'],
    podcastTab: 'branding',
    anchorId: 'tool-podcast-watermark',
  },

  // 9. Export & Rendering
  {
    id: 'normal-export-render',
    name: 'Render MP4 Clip & Download SRT',
    category: 'export-rendering',
    studio: 'normal',
    description: 'Choose 720p/1080p quality, burn framing and captions into MP4 with FFmpeg, or export SRT.',
    keywords: ['export', 'render', 'mp4', '720p', '1080p', 'download', 'srt', 'ffmpeg'],
    normalTab: 'framing',
    rightTab: 'video',
    anchorId: 'tool-normal-export',
    specialAction: 'export-modal',
    frequent: true,
  },
  {
    id: 'podcast-export-render',
    name: 'Export 9:16 Podcast Short MP4',
    category: 'export-rendering',
    studio: 'podcast',
    description: 'Choose 1080p/720p and 24/30/60 FPS, then render final composite MP4 with FFmpeg.',
    keywords: ['export', 'render', 'mp4', '1080p', '720p', 'fps', 'download', 'ffmpeg'],
    podcastTab: 'branding',
    anchorId: 'tool-podcast-export',
    specialAction: 'export-dock',
    frequent: true,
  },
];

export function getToolsForStudio(studio: 'normal' | 'podcast'): StudioToolItem[] {
  return STUDIO_TOOL_CATALOG.filter((t) => t.studio === studio || t.studio === 'both');
}

export function getFrequentToolsForStudio(studio: 'normal' | 'podcast'): StudioToolItem[] {
  return getToolsForStudio(studio).filter((t) => Boolean(t.frequent));
}

export function searchStudioTools(
  studio: 'normal' | 'podcast',
  rawQuery: string
): StudioToolItem[] {
  const q = rawQuery.trim().toLowerCase();
  const scoped = getToolsForStudio(studio);
  if (!q) return scoped;
  const terms = q.split(/\s+/).filter(Boolean);
  return scoped.filter((tool) => {
    const cat = TOOL_CATEGORIES.find((c) => c.id === tool.category);
    const haystack = [
      tool.name,
      tool.description,
      cat?.label || '',
      ...tool.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function groupStudioToolsByCategory(
  tools: StudioToolItem[]
): Array<{ category: ToolCategoryMeta; tools: StudioToolItem[] }> {
  const byCat = new Map<ToolCategoryId, StudioToolItem[]>();
  for (const t of tools) {
    const list = byCat.get(t.category) || [];
    list.push(t);
    byCat.set(t.category, list);
  }
  return TOOL_CATEGORIES.map((category) => ({
    category,
    tools: byCat.get(category.id) || [],
  })).filter((g) => g.tools.length > 0);
}
