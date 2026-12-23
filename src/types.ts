export type AspectRatio = '9:16' | '1:1' | '16:9';
export type CropMode = 'fill' | 'fit' | 'split';
export type CaptionStyle =
  | 'hormozi'
  | 'speed-viral'
  | 'reaction-pop'
  | 'ae-crimson-halo'
  | 'ae-white-halo'
  | 'ae-ember-red'
  | 'clean'
  | 'neon'
  | 'serif'
  | 'none';
export type CaptionAnimation =
  | 'word-pop'
  | 'pop'
  | 'word-pill'
  | 'zoom-slam'
  | 'blur-slam'
  | 'bounce'
  | 'karaoke'
  | 'focus-blur'
  | 'glow-sweep'
  | 'glow'
  | 'ae-ember-type'
  | 'ae-crimson-split'
  | 'ae-word-blur'
  | 'ae-glow-drift'
  | 'fade-in'
  | 'flip-in'
  | 'slide-up'
  | 'typewriter'
  | 'neon-outline'
  | 'cinematic-neon'
  | 'cinematic-glow'
  | 'none';
export type CaptionMode = 'phrase' | 'single-word';
export type CaptionPosition = 'bottom' | 'middle' | 'top';
export type CaptionSize = 'sm' | 'md' | 'lg';
export type OnScreenTextStyle =
  | 'white-box'
  | 'ae-crimson-halo'
  | 'ae-white-halo'
  | 'ae-ember-red'
  | 'banner'
  | 'bold-white'
  | 'lime-box'
  | 'minimal';
export type OnScreenTextAnimation =
  | 'pop'
  | 'slide-up'
  | 'zoom-slam'
  | 'glow'
  | 'ae-ember-type'
  | 'ae-crimson-split'
  | 'ae-word-blur'
  | 'ae-glow-drift'
  | 'fade-in'
  | 'typewriter'
  | 'none';
export type OnScreenTextPosition = 'top' | 'upper-middle' | 'lower-middle';
export type OnScreenTextAiMode = 'hook' | 'callouts' | 'full' | 'relatable';

export type GamingHookBannerFont =
  | 'Barlow Condensed'
  | 'Bebas Neue'
  | 'Poppins'
  | 'Noto Sans'
  | 'Liberation Sans';
export type GamingHookBannerWeight = 'semibold' | 'bold' | 'extrabold';
export type GamingHookBannerAlign = 'left' | 'center' | 'right';
export type GamingHookBannerAnimation =
  | 'slide-down'
  | 'pop-slam'
  | 'wipe-reveal'
  | 'fade-rise'
  | 'kinetic-pulse'
  | 'none';

export interface GamingHookBannerConfig {
  enabled?: boolean;
  text?: string;
  fontFamily?: GamingHookBannerFont;
  fontWeight?: GamingHookBannerWeight;
  fontSize?: number; // normalized scale 18 to 64 (default 35 => 3.5% of frame height)
  letterSpacing?: number; // em (-0.02 to 0.25, default 0.08)
  lineSpacing?: number; // line-height multiplier (0.90 to 1.60, default 1.12)
  textAlign?: GamingHookBannerAlign;
  textColor?: string; // hex default '#000000'
  backgroundColor?: string; // hex default '#FFFFFF'
  heightPct?: number; // % of frame height (4 to 40, default 11.5)
  widthPct?: number; // % of frame width (30 to 100, default 100)
  xPct?: number; // % of frame width (-50 to 50, default 0)
  yPct?: number; // % of frame height (0 to 85, default 0)
  startTime?: number; // clip-relative seconds (default 0)
  duration?: number; // seconds (<= 0 or undefined = full clip)
  uppercase?: boolean; // default true
  animation?: GamingHookBannerAnimation; // default 'slide-down'
  animationDuration?: number; // entrance seconds (0.15 to 1.2, default 0.38)
}
export type TargetDuration = 'auto' | '7-17s' | 'short' | 'medium' | 'long';
export type ExportQuality = '720p' | '1080p';
export type AiRewriteTone = 'viral' | 'curiosity' | 'bold' | 'educational' | 'relatable';
export type AiRewritePlatform = 'all' | 'shorts' | 'reels' | 'tiktok';
export type ColorGrade =
  | 'none'
  | 'ultra-4k'
  | 'studio-hd'
  | 'speed-crisp'
  | 'viral-hdr'
  | 'crisp-punch'
  | 'cinematic'
  | 'warm-glow'
  | 'cool-neon'
  | 'high-contrast';
export type EndingEffect = 'none' | 'busted' | 'wasted' | 'tbc' | 'skull';
export type SubtitleLanguage = 'auto' | 'en' | 'hinglish' | 'hi' | 'es' | 'fr' | 'de';
export type SfxIntensity = 'subtle' | 'balanced' | 'hype';
export type SfxId =
  | 'bruh'
  | 'faaah'
  | 'metal-gear-alert'
  | 'rizz'
  | 'camera-flash'
  | 'lego-die'
  | 'spongebob-fail'
  | 'bone-crack'
  | 'dry-fart'
  | 'anime-ahh'
  | 'ding'
  | 'boom'
  | 'core'
  | 'shocked'
  | 'heavenly-choir'
  | 'oh-my-gah'
  | 'ack-scream'
  | 'sicko-mode'
  | 'suspense-riser'
  | 'awkward-moment'
  | 'huh-cat'
  | 'cat-laugh'
  | 'spiderman-meme'
  | 'romance-swell'
  | 'explosion'
  | 'apple-pay'
  | 'ding-bright'
  | 'gunshot'
  | 'undertaker-bell'
  | 'anime-wow'
  | 'duck-squeak'
  | 'wrong-buzzer'
  | 'get-out'
  | 'screaming-chicken'
  | 'dexter-suspense'
  | 'among-us-reveal';

export type FlashColor =
  | 'none'
  | 'yellow-green'
  | 'red-blue'
  | 'yellow'
  | 'green'
  | 'red'
  | 'blue'
  | 'white'
  | 'police';
export type ImpactFlashMode =
  | 'auto'
  | 'yellow-green'
  | 'red-blue'
  | 'yellow'
  | 'green'
  | 'red'
  | 'blue'
  | 'white'
  | 'police';

export type SkullVariant = 'classic-phonk' | 'gta-police' | 'crimson-rage' | 'manga-contrast';
export type SkullPosition = 'center' | 'split-line' | 'top' | 'bottom' | 'custom';
export type SkullFramingMode = 'auto' | 'split' | 'fill';
export type SkullAnimationPreset =
  | 'zoom-impact'
  | 'cinematic-drop'
  | 'glitch-reveal'
  | 'smooth-fade';

export interface CustomSkullAsset {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  createdAt: string;
}

export interface SkullConfig {
  variant?: SkullVariant;
  position?: SkullPosition;
  xPct?: number; // 10 to 90 (default 50)
  yPct?: number; // 10 to 90 (defaults from position)
  scale?: number; // 0.3 to 2.2 (default 1.0)
  rotation?: number; // -180 to 180 degrees (default 0)
  opacity?: number; // 0.1 to 1.0 (default 1.0)
  glow?: number; // 0 to 100 (default 45)
  glowColor?: string; // 'auto' or #RRGGBB
  shadow?: number; // 0 to 100 (default 60)
  animationPreset?: SkullAnimationPreset; // default 'zoom-impact'
  animationDurationSec?: number; // 0.25 to 1.80 (default 0.55)
  freezeDurationSec?: number; // 1.2 to 4.0 (undefined/0 = auto)
  dropBoost?: boolean; // boost phonk beat drop on skull freeze (default true)
  autoEmoji?: boolean; // auto-pick best reaction emoji sticker from built-in pack (default true)
  builtInAssetId?: string; // pinned built-in emoji sticker id when autoEmoji is false
  customImageId?: string;
  customImageName?: string;
  customImageDataUrl?: string;
}

export interface SfxCue {
  id: string;
  sfxId: SfxId;
  time: number; // absolute video timeline timestamp in seconds
  volume?: number; // 0.2 to 1.4
  reason?: string;
  flashColor?: FlashColor;
}

export type SplitDirection = 'top-bottom' | 'bottom-top' | 'left-right' | 'right-left' | 'circle';

export interface SplitRegionConfig {
  x: number; // 0.0 to 1.0 center X
  y: number; // 0.0 to 1.0 center Y
  zoom: number; // 1.0 to 6.0
  width?: number; // optional normalized crop box width (0.04 to 1.0)
  height?: number; // optional normalized crop box height (0.04 to 1.0)
}

export interface SplitFacecamKeyframe {
  time: number; // absolute clip source timestamp in seconds
  x: number; // 0.0 to 1.0 center X
  y: number; // 0.0 to 1.0 center Y
  zoom: number; // 1.0 to 6.0
  width?: number;
  height?: number;
}

export interface SplitFacecamCandidate {
  id: string;
  label: string;
  x: number; // 0.0 to 1.0 center X
  y: number; // 0.0 to 1.0 center Y
  width: number; // 0.04 to 1.0 normalized width
  height: number; // 0.04 to 1.0 normalized height
  zoom: number;
  confidence: 'high' | 'medium' | 'low';
  reason?: string;
}

export interface AiRewriteOption {
  title: string;
  description?: string;
  socialCaption?: string;
  caption?: string;
  hashtags?: string[];
  hook: string;
  angle: string;
  onScreenBanner: string;
}

export interface OnScreenTextItem {
  id: string;
  text: string;
  start: number;
  end: number;
}

export interface CaptionWord {
  word: string;
  start: number;
  end: number;
}

export interface CaptionBeat {
  id: string;
  start: number;
  end: number;
  text: string;
  line1?: string;
  line2?: string;
  emphasisWord?: string;
  words?: CaptionWord[];
}

export type NeonOutlineFontFamily =
  | 'Liberation Sans'
  | 'Noto Sans'
  | 'DejaVu Sans'
  | 'Liberation Serif';

export type NeonOutlineFontWeight = 'medium' | 'bold' | 'extrabold';

export interface NeonOutlineConfig {
  fontFamily?: NeonOutlineFontFamily;
  fontSize?: number; // scale multiplier 0.65 to 1.6 (default 1.0)
  fontWeight?: NeonOutlineFontWeight; // default 'bold'
  letterSpacing?: number; // em (-0.02 to 0.25, default 0.08)
  textColor?: string; // hex default '#FFFFFF'
  outlineColor?: string; // hex default '#FFFFFF'
  outlineThickness?: number; // px at 1080p ref (0.5 to 4.5, default 1.8)
  glowIntensity?: number; // 0 to 2.0 (default 1.0)
  glowRadius?: number; // px at 1080p ref (0 to 32, default 14)
  lineSpacing?: number; // px at 1080p ref (-4 to 36, default 10)
  animationSpeed?: number; // 0.5 to 2.0 (default 1.0)
  animationDuration?: number; // seconds 1.5 to 6.0 (default 3.5)
  solidFirstLine?: boolean; // default true
  outlinedSecondLine?: boolean; // default true
  progressiveReveal?: boolean; // default true
  neonGlow?: boolean; // default true
  cinematicBackdrop?: boolean; // subtle dark smoky orange/red atmosphere + floating embers
  backdropIntensity?: number; // 0.2 to 1.0 (default 0.78)
}

export type CinematicGlowPresetId =
  | 'emerald-cinematic'
  | 'electric-thunder'
  | 'purple-monster'
  | 'mix-all'
  | 'new-color-combos';

export type CinematicGlowFontFamily =
  | 'Poppins'
  | 'Bebas Neue'
  | 'Barlow Condensed'
  | 'Metal Mania'
  | 'Pirata One'
  | 'New Rocker'
  | 'Cinzel Decorative'
  | 'Liberation Sans'
  | 'Noto Sans';

export type CinematicGlowFontWeight = 'medium' | 'semibold' | 'bold' | 'extrabold';

export type CinematicGlowTimingCurve = 'linear' | 'ease-out' | 'ease-in-out';

export interface CinematicGlowConfig {
  presetId?: CinematicGlowPresetId;
  // Font
  line1FontFamily?: CinematicGlowFontFamily;
  line2FontFamily?: CinematicGlowFontFamily;
  fontWeight?: CinematicGlowFontWeight;
  fontSize?: number; // global scale multiplier 0.65 to 1.65 (default ~1.0)
  line1Size?: number; // line 1 multiplier 0.6 to 1.5
  line2Size?: number; // line 2 multiplier 0.6 to 1.8
  letterSpacing?: number; // em (-0.02 to 0.25)
  lineSpacing?: number; // px at 1080p ref (-6 to 36)
  uppercase?: boolean; // default true
  // Glow
  glowEnabled?: boolean;
  separateGlowPerLine?: boolean;
  glowColor?: string;
  line1GlowColor?: string;
  line2GlowColor?: string;
  glowIntensity?: number; // 0 to 2.2
  glowRadius?: number; // px at 1080p ref (0 to 36)
  glowSpread?: number; // 0.3 to 2.0
  glowOpacity?: number; // 0 to 1.0
  glowBlur?: number; // px at 1080p ref (0 to 32)
  // Shadow
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowOpacity?: number; // 0 to 1.0
  shadowBlur?: number; // px at 1080p ref (0 to 24)
  shadowOffsetX?: number; // px at 1080p ref (-16 to 16)
  shadowOffsetY?: number; // px at 1080p ref (-16 to 16)
  // Stroke
  strokeEnabled?: boolean;
  strokeColor?: string;
  strokeThickness?: number; // px at 1080p ref (0 to 6)
  strokeOpacity?: number; // 0 to 1.0
  // Animation
  wordRevealSpeed?: number; // 0.4 to 2.2
  entranceDuration?: number; // seconds per word entrance (0.08 to 0.8)
  exitDuration?: number; // seconds fade-out (0.1 to 0.9)
  glowTransitionSpeed?: number; // 0.4 to 2.0
  animationTiming?: CinematicGlowTimingCurve;
  holdDuration?: number; // seconds target hold (0.15 to 2.5)
  lightningGraphicEnabled?: boolean; // optional Stormbreaker/lightning graphic
  lightningGraphicScale?: number; // 0.5 to 1.8
  lightningGraphicOffsetX?: number; // px at 1080p ref (-80 to 80)
  lightningGraphicOffsetY?: number; // px at 1080p ref (-80 to 80)
  // Color
  mainTextColor?: string;
  secondaryTextColor?: string;
  line1Color?: string;
  line2Color?: string;
  wordColors?: Record<string, string>; // key `${beatId}:${lineNum}:${wordIdx}` -> #RRGGBB
  dynamicTextColors?: boolean; // when true (default in 'mix-all'), rotates text & glow colors per beat
  colorSeed?: number; // non-repeating per-clip seed so dynamic text colors vary across clips/clicks
}

export interface ScoreBreakdown {
  hook: number;
  flow: number;
  value: number;
  trend: number;
}

export type WatermarkPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'custom';

export interface WatermarkConfig {
  enabled: boolean;
  type: 'text' | 'image';
  text?: string;
  imageDataUrl?: string;
  position: WatermarkPosition;
  x?: number; // 0 to 100 horizontal %
  y?: number; // 0 to 100 vertical %
  opacity: number; // 0.1 to 1.0
  scale: number; // 0.2 to 3.5
}

export type SignatureFontStyle = 'script' | 'serif' | 'mono' | 'bold';

export interface SignatureConfig {
  enabled: boolean;
  type: 'text' | 'image';
  text?: string;
  fontStyle?: SignatureFontStyle;
  color?: string;
  imageDataUrl?: string; // supports transparent PNG
  position: WatermarkPosition;
  x?: number; // 0 to 100 horizontal %
  y?: number; // 0 to 100 vertical %
  opacity: number; // 0.1 to 1.0
  scale: number; // 0.2 to 3.0
  startTime?: number; // clip-relative seconds (default 0)
  duration?: number; // seconds (<= 0 or undefined = full clip)
  savedId?: string;
}

export interface SavedSignatureAsset {
  id: string;
  name: string;
  type: 'text' | 'image';
  text?: string;
  fontStyle?: SignatureFontStyle;
  color?: string;
  imageDataUrl?: string;
  defaultPosition?: WatermarkPosition;
  defaultX?: number;
  defaultY?: number;
  defaultOpacity?: number;
  defaultScale?: number;
  createdAt: string;
}

export type EffectLayerType =
  | 'color-grade'
  | 'glow-pulse'
  | 'zoom-punch'
  | 'camera-shake'
  | 'impact-flash'
  | 'vignette'
  | 'blur-focus'
  | 'sharpen'
  | 'warm-cinematic'
  | 'cool-neon';

export type EffectLayerPosition = 'full' | 'center' | 'top' | 'bottom';

export interface EffectLayer {
  id: string;
  type: EffectLayerType;
  label: string;
  enabled: boolean;
  startTime: number; // clip-relative seconds
  duration: number; // seconds (<= 0 means full clip)
  intensity: number; // 0 to 100
  position: EffectLayerPosition;
  params?: {
    color?: string;
    grade?: ColorGrade;
    zoomScale?: number;
    pulseHz?: number;
    flashColor?: FlashColor;
    blurPx?: number;
  };
}

export interface PresetOriginMeta {
  presetId: string;
  presetName: string;
  isBuiltIn: boolean;
  appliedAt: string;
  defaults: Partial<ClipPresetSettings>;
}

export type AiEditStyle =
  | 'streamer-reaction'
  | 'viral-podcast'
  | 'gaming-highlights'
  | 'phonk-skull';

export type AutoEditEventType =
  | 'scene'
  | 'zoom'
  | 'punch-in'
  | 'crop'
  | 'split-screen'
  | 'transition'
  | 'reaction'
  | 'caption-emphasis'
  | 'overlay'
  | 'unchanged';

export type AutoEditTransitionType =
  | 'flash-cut'
  | 'whip-zoom'
  | 'fade-black'
  | 'glitch'
  | 'cut';

export interface AiEditDecision {
  id: string;
  type: AutoEditEventType;
  startTime: number; // absolute timeline seconds
  endTime: number; // absolute timeline seconds
  label: string;
  reason: string;
  signal?: 'audio-peak' | 'scene-cut' | 'expression' | 'gameplay' | 'speech' | 'calm';
  enabled: boolean;
  zoomScale?: number; // 1.0 to 2.5
  targetX?: number; // 0.0 to 1.0
  targetY?: number; // 0.0 to 1.0
  targetPane?: 'stage' | 'top' | 'bottom';
  cropMode?: CropMode;
  splitRatio?: number;
  transitionType?: AutoEditTransitionType;
  captionScaleBoost?: number; // 1.0 to 1.35
  captionHighlightColor?: string;
  emphasisWord?: string;
  overlayText?: string;
  sfxId?: SfxId;
  flashColor?: 'auto' | 'yellow-green' | 'red-blue' | 'yellow' | 'green' | 'red' | 'blue' | 'white' | 'police';
  impactShake?: boolean;
}

export interface AiVideoUnderstanding {
  summary: string;
  hasFacecam: boolean;
  facecamRegion?: SplitRegionConfig;
  gameplayRegion?: SplitRegionConfig;
  speakerRegions?: Array<{ label: string; x: number; y: number }>;
  scenes: Array<{
    start: number;
    end: number;
    description: string;
    intensity: 'low' | 'medium' | 'high';
  }>;
  audioPeaks: Array<{ time: number; db: number; label: string }>;
  reactions: Array<{ time: number; emotion: string; intensity: number }>;
  gameplayEvents: Array<{ time: number; event: string }>;
}

export type HookType =
  | 'Shocking Statement'
  | 'Curiosity'
  | 'Strong Emotion'
  | 'Question'
  | 'Unexpected Moment'
  | 'Bold Claim'
  | 'Visual Contrast';

export interface HookAnalysis {
  hookScore: number; // 0 to 100
  hookType: HookType;
  hookTimestampStart: number; // absolute timeline seconds inside clip opening
  hookTimestampEnd: number; // absolute timeline seconds (typically 1-2s window)
  isPriority: boolean; // hookScore > 80
  openingTranscript?: string;
  audioSignal?: string;
  visualSignal?: string;
  reason: string;
  analysisMode?: 'multimodal-ai' | 'local-acoustic';
  analyzedAt?: string;
}

export interface ClipCandidate {
  id: string;
  title: string;
  hook: string;
  viralityScore: number;
  scoreBreakdown: ScoreBreakdown;
  hookScore?: number;
  hookType?: HookType;
  hookTimestampStart?: number;
  hookTimestampEnd?: number;
  hookAnalysis?: HookAnalysis;
  category: string;
  startTime: number;
  endTime: number;
  reason: string;
  focusX: number; // 0.0 to 1.0
  focusY?: number; // 0.0 to 1.0 (default 0.5)
  videoZoom?: number; // 0.5 to 3.0 (default 1.0)
  aspectRatio: AspectRatio;
  cropMode: CropMode;
  splitSource?: 'self' | 'project';
  splitSecondaryProjectId?: string;
  splitDirection?: SplitDirection;
  splitRatio?: number; // 0.25 to 0.75 (default 0.42 facecam / 0.58 gameplay)
  splitSpacing?: number; // 0 to 40 px section spacing at 1080p reference
  splitDivider?: boolean;
  splitTopCrop?: SplitRegionConfig;
  splitBottomCrop?: SplitRegionConfig;
  facecamSize?: number; // 0.4 to 1.0 scale inside facecam pane
  facecamCircleX?: number; // 0 to 100 horizontal % center for circle mode (default 50)
  facecamCircleY?: number; // 0 to 100 vertical % center for circle mode (default 18)
  facecamCircleSize?: number; // 15 to 85 diameter % of min canvas dim for circle mode (default 38)
  mainScreenSize?: number; // 0.3 to 1.0 scale of main gameplay pane in split/circle mode (default 1.0)
  mainScreenFit?: 'cover' | 'contain'; // 'cover' fills slot, 'contain' keeps full frame inside slot
  mainScreenY?: number; // 0 to 100 vertical placement % of main gameplay box when smaller than slot (default 50)
  facecamBorderWidth?: number; // 0 to 16 px stroke width
  facecamBorderColor?: string; // hex color
  facecamCornerRadius?: number; // 0 to 48 px
  facecamManualOverride?: boolean;
  facecamAutoDetected?: boolean;
  facecamDetectionStatus?: 'idle' | 'detected' | 'uncertain' | 'failed' | 'manual';
  facecamDetectionWarning?: string;
  facecamDetectionConfidence?: 'high' | 'medium' | 'low';
  facecamCandidates?: SplitFacecamCandidate[];
  facecamKeyframes?: SplitFacecamKeyframe[];
  colorGrade?: ColorGrade;
  sharpness?: number; // 0 to 100
  sharpnessEdge?: number; // 0 to 100 (edge-adaptive sharpening)
  ccBrightness?: number; // -40 to 40
  ccContrast?: number; // -40 to 40
  ccSaturation?: number; // -60 to 60
  ccTemperature?: number; // -50 to 50 (warm/cool cast)
  ccTint?: number; // -50 to 50 (green/magenta tint)
  videoOpacity?: number; // 0.1 to 1.0 (default 1.0)
  videoRotation?: number; // -180 to 180 degrees (default 0)
  videoFlipH?: boolean; // mirror video horizontally
  videoFlipV?: boolean; // flip video vertically
  clipVolume?: number; // 0 to 1.5 (default 1.0)
  audioFadeInSec?: number; // 0 to 3.0 seconds
  audioFadeOutSec?: number; // 0 to 3.0 seconds
  exportFps?: number; // optional export FPS override (24 | 30 | 60)
  beatPulse?: boolean;
  impactShake?: boolean;
  impactFlash?: boolean;
  impactFlashMode?: ImpactFlashMode;
  endingEffect?: EndingEffect;
  endingEmoji?: string;
  skullFraming?: SkullFramingMode;
  skullConfig?: SkullConfig;
  censorProfanity?: boolean;
  pinnedTag?: string;
  watermark?: WatermarkConfig;
  signature?: SignatureConfig;
  effectLayers?: EffectLayer[];
  presetOrigin?: PresetOriginMeta;
  userOverrides?: string[];
  captionStyle: CaptionStyle;
  captionAnimation?: CaptionAnimation;
  neonOutlineConfig?: NeonOutlineConfig;
  cinematicGlowConfig?: CinematicGlowConfig;
  socialCaption?: string;
  captionMode?: CaptionMode;
  captionMaxWords?: number; // maximum words per subtitle phrase (1 to 8, default 4)
  captionOffset?: number;
  captionPosition: CaptionPosition;
  captionX?: number; // 5 to 95 horizontal %, default 50
  captionY?: number; // 5 to 95 vertical %, default mapped from preset
  captionSize: CaptionSize;
  subtitleLanguage?: SubtitleLanguage;
  onScreenTextEnabled?: boolean;
  onScreenTextStyle?: OnScreenTextStyle;
  onScreenTextAnimation?: OnScreenTextAnimation;
  onScreenTextPosition?: OnScreenTextPosition;
  onScreenTextX?: number; // 8 to 92 horizontal %, default 50
  onScreenTextY?: number; // 5 to 90 vertical %, default mapped from preset
  onScreenTextSize?: number; // scale multiplier 0.5 to 2.5 (default 1.0)
  onScreenTextBoxWidth?: number; // label box width % (0 = auto, 25 to 96)
  onScreenTextBoxHeight?: number; // label box height % (0 = auto, 4 to 35)
  onScreenTexts?: OnScreenTextItem[];
  gamingHookBanner?: GamingHookBannerConfig;
  sfxEnabled?: boolean;
  sfxVolume?: number; // Master SFX multiplier (0.0 to 1.5, default 1.0)
  sfxCues?: SfxCue[];
  backgroundMusicEnabled?: boolean;
  backgroundMusicTrack?: 'none' | 'joyful-chess';
  backgroundMusicVolume?: number; // 0.05 to 1.0 (default 0.42)
  backgroundMusicStartBoundSec?: number; // earliest start in track (default 46s = 0:46)
  backgroundMusicEndSec?: number; // hard stop/end-align target in track (default 113s = 1:53)
  captions: CaptionBeat[];
  noiseReduction?: number; // 0 to 1
  voiceEnhance?: boolean;
  autoLevelAudio?: boolean;
  voiceDucking?: number; // 0 to 1
  beatSyncEnabled?: boolean;
  uploadedAudioName?: string;
  uploadedAudioUrl?: string;
  captionBgEnabled?: boolean;
  captionBgOpacity?: number; // 0 to 1
  contentType?: StudioContentType;
  aiEditStyle?: AiEditStyle;
  aiEditDecisions?: AiEditDecision[];
  aiVideoUnderstanding?: AiVideoUnderstanding;
  quickEditPresetId?: string;
  targetPlatform?: CampaignPlatform;
  campaignAiCheck?: CampaignAiCheckResult;
  campaignManualRuleMarks?: Record<string, CampaignRuleStatus>;
  thumbnailUrl?: string;
  isCustom?: boolean;
  /** Phase 1: Automated editing decision validation & refinement report */
  qualityReport?: {
    score: number;
    passed: boolean;
    issues: string[];
    refinementsApplied: string[];
    validatedAt: string;
  };
  /** Phase 2: Dedicated platform-aware social content generated from actual clip transcript */
  socialContent?: {
    videoTitle: string;
    videoDescription: string;
    socialCaption: string;
    hashtags: string[];
    platform: 'youtube' | 'instagram' | 'tiktok';
    strongestMoment?: string;
    emotionalContext?: string;
    generatedAt: string;
    modelUsed?: string;
  };
}

export interface TranscriptLine {
  id: string;
  start: number;
  end: number;
  text: string;
}

export type VideoMode = 'standard' | 'streamer' | 'gaming-hook';

export type AiExecutionMode =
  | 'normal'
  | 'hybrid'
  | 'pro'
  | 'offline'
  | 'resilient'
  | 'free_only'
  | 'cheapest'
  | 'fastest'
  | 'best_quality'
  | 'ai_hunt';

export type AiModelLiveStatus =
  | 'available'
  | 'untested'
  | 'limit_hit'
  | 'overloaded'
  | 'unavailable';

export interface AiModelOption {
  id: string;
  label: string;
  provider: 'auto' | 'gemini' | 'openai' | 'groq' | 'openrouter';
  description: string;
  supportsAudio: boolean;
  supportsVision?: boolean;
  supportsVideo?: boolean;
  supportsJson?: boolean;
  isFree?: boolean;
  promptPricePerMillion?: number | null;
  completionPricePerMillion?: number | null;
  contextLength?: number | null;
  tier?: 'flagship' | 'fast' | 'specialized';
  status?: AiModelLiveStatus;
  cooldownRemainingSec?: number;
  limitHit?: boolean;
}

export interface OpenRouterModelSummary {
  id: string;
  name: string;
  contextLength: number;
  inputModalities: string[];
  outputModalities: string[];
  supportsVision: boolean;
  supportsVideo: boolean;
  supportsAudioInput: boolean;
  supportsJson: boolean;
  supportsStructuredOutputs: boolean;
  supportsTools: boolean;
  supportsReasoning: boolean;
  isFree: boolean;
  promptPricePerMillion: number;
  completionPricePerMillion: number;
  qualityScore: number;
  speedScore: number;
  candidateFamily: string | null;
}

export interface OpenRouterCatalogSummary {
  fetchedAt: string | null;
  source: 'live' | 'cache' | 'empty';
  stale: boolean;
  lastError: string | null;
  totalCatalogCount: number;
  usableCount: number;
  freeCount: number;
  paidCuratedCount: number;
  dynamicFreeRouterAvailable: boolean;
  freeModels: OpenRouterModelSummary[];
  paidModels: OpenRouterModelSummary[];
}

export interface AiRequestLogEntry {
  id: string;
  timestamp: string;
  provider: string;
  model: string;
  task: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  isFree: boolean;
  durationMs: number;
  ok: boolean;
  fallbackUsed: boolean;
  fallbackFrom?: string;
  error?: string;
}

export interface AiFailureAttempt {
  model: string;
  provider: string;
  ok: boolean;
  status?: number;
  errorKind?: string;
  error?: string;
}

export interface AiProviderStatus {
  hasGeminiKey: boolean;
  hasOpenAiKey?: boolean;
  hasGroqKey?: boolean;
  hasOpenRouterKey?: boolean;
  activeBestModel?: string | null;
  probedAt?: string;
}

export type AiProvider = 'gemini' | 'openai' | 'groq' | 'openrouter';

export interface AiTaskRoutingEntry {
  activeBest: string | null;
  healthyCount: number;
  limitHitCount: number;
  priorityOrder: string[];
}

export interface AiProviderUsageSummary {
  provider: AiProvider;
  label: string;
  configured: boolean;
  keyFingerprint: string;
  accountScope: string;
  health: 'healthy' | 'degraded' | 'limit_hit' | 'unavailable';
  rpmUsed: number;
  rpdUsed: number;
  tpmUsed: number;
  totalTokensToday: number;
  cooldownRemainingSec: number;
  estimatedResetAt: string | null;
  lastError: string | null;
  activeModels: number;
  totalModels: number;
}

export interface AiModelQuotaSummary {
  id: string;
  label: string;
  provider: AiProvider;
  tier: 'flagship' | 'fast' | 'specialized';
  tasks: string[];
  supportsVision: boolean;
  supportsVideo?: boolean;
  supportsAudioInput: boolean;
  supportsAudioTranscription: boolean;
  supportsJson?: boolean;
  supportsTts: boolean;
  isFree?: boolean;
  promptPricePerMillion?: number | null;
  completionPricePerMillion?: number | null;
  contextLength?: number | null;
  status: AiModelLiveStatus;
  limitHit: boolean;
  configured: boolean;
  keyFingerprint: string;
  accountScope: string;
  rpmUsed: number;
  rpmLimit: number;
  rpdUsed: number;
  rpdLimit: number;
  tpmUsed: number;
  tpmLimit: number;
  rpdTokens: number;
  totalRequestsLifetime: number;
  totalTokensLifetime: number;
  remainingRequestsHeader: number | null;
  remainingTokensHeader: number | null;
  estimatedResetAt: string | null;
  cooldownRemainingSec: number;
  lastErrorKind: string | null;
  lastError: string | null;
  lastStatus: number | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
}

export interface EmergencySpendCapSummary {
  dailySpendUsd: number;
  dailyCapUsd: number;
  monthlySpendUsd: number;
  monthlyCapUsd: number;
  capReached: boolean;
}

export interface AiUsageSnapshot {
  generatedAt: string;
  selectedMode: AiExecutionMode;
  selectedModel: string;
  activeBestModel: string | null;
  providers: AiProviderUsageSummary[];
  taskRouting: Record<string, AiTaskRoutingEntry>;
  models: AiModelQuotaSummary[];
  openRouterCatalog?: OpenRouterCatalogSummary;
  recentRequests?: AiRequestLogEntry[];
  stats: {
    cacheHits: number;
    dedupHits: number;
    cacheEntries: number;
    inFlightRequests: number;
  };
  emergencySpendCap?: EmergencySpendCapSummary;
}

export interface AnalysisSettings {
  videoMode?: VideoMode;
  autoEditStyle?: AiEditStyle;
  skullFraming?: SkullFramingMode;
  skullVariant?: SkullVariant;
  censorProfanity?: boolean;
  targetDuration: TargetDuration;
  minDuration: number; // seconds, 0 = auto/no minimum
  maxDuration?: number; // seconds, 0 = auto/no maximum
  minClips: number;
  maxClips: number;
  aspectRatio: AspectRatio;
  focusTopic: string;
  aiMode?: AiExecutionMode;
  aiModel?: string;
  autoApplyAiEdits?: boolean;
  autoSfx?: boolean;
  includeCaptions?: boolean;
  includeSmartZoom?: boolean;
  generateTitleDescriptionOnce?: boolean;
  maxCostPerTaskUsd?: number;
  presetId?: string;
  presetName?: string;
  presetConfig?: Partial<ClipPresetSettings>;
}

export interface VideoProject {
  id: string;
  videoMode?: VideoMode;
  autoEditStyle?: AiEditStyle;
  originalName: string;
  sizeBytes: number;
  contentSignature?: string;
  sharedSourceProjectId?: string;
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasVideo?: boolean;
  hasAudio: boolean;
  createdAt: string;
  sourceUrl: string;
  thumbnailCount: number;
  summary?: string;
  analyzedAt?: string;
  analysisSettings?: AnalysisSettings;
  clips: ClipCandidate[];
  transcript: TranscriptLine[];
  campaignProfileId?: string | null;
}

export interface ExportRecord {
  id: string;
  projectId: string;
  projectTitle: string;
  clipId: string;
  clipTitle: string;
  filename: string;
  downloadUrl: string;
  previewUrl: string;
  aspectRatio: AspectRatio;
  cropMode: CropMode;
  captionStyle: CaptionStyle;
  quality: ExportQuality;
  duration: number;
  sizeBytes: number;
  createdAt: string;
}

export interface ClipPresetSettings {
  videoMode?: VideoMode;
  aspectRatio: AspectRatio;
  cropMode: CropMode;
  focusX: number;
  focusY?: number;
  videoZoom?: number;
  splitSource?: 'self' | 'project';
  splitDirection?: SplitDirection;
  splitRatio?: number;
  splitSpacing?: number;
  splitDivider?: boolean;
  splitTopCrop?: SplitRegionConfig;
  splitBottomCrop?: SplitRegionConfig;
  facecamSize?: number;
  facecamCircleX?: number;
  facecamCircleY?: number;
  facecamCircleSize?: number;
  mainScreenSize?: number;
  mainScreenFit?: 'cover' | 'contain';
  mainScreenY?: number;
  facecamBorderWidth?: number;
  facecamBorderColor?: string;
  facecamCornerRadius?: number;
  colorGrade?: ColorGrade;
  sharpness?: number;
  sharpnessEdge?: number;
  ccBrightness?: number;
  ccContrast?: number;
  ccSaturation?: number;
  ccTemperature?: number;
  ccTint?: number;
  videoOpacity?: number;
  videoRotation?: number;
  videoFlipH?: boolean;
  videoFlipV?: boolean;
  beatPulse?: boolean;
  impactShake?: boolean;
  impactFlash?: boolean;
  impactFlashMode?: ImpactFlashMode;
  endingEffect?: EndingEffect;
  endingEmoji?: string;
  skullFraming?: SkullFramingMode;
  skullConfig?: SkullConfig;
  censorProfanity?: boolean;
  pinnedTag?: string;
  watermark?: WatermarkConfig;
  signature?: SignatureConfig;
  effectLayers?: EffectLayer[];
  captionStyle: CaptionStyle;
  captionAnimation?: CaptionAnimation;
  neonOutlineConfig?: NeonOutlineConfig;
  cinematicGlowConfig?: CinematicGlowConfig;
  captionMode?: CaptionMode;
  captionMaxWords?: number;
  captionOffset?: number;
  captionPosition: CaptionPosition;
  captionX?: number;
  captionY?: number;
  captionSize: CaptionSize;
  subtitleLanguage?: SubtitleLanguage;
  onScreenTextEnabled?: boolean;
  onScreenTextStyle?: OnScreenTextStyle;
  onScreenTextAnimation?: OnScreenTextAnimation;
  onScreenTextPosition?: OnScreenTextPosition;
  onScreenTextX?: number;
  onScreenTextY?: number;
  onScreenTextSize?: number;
  onScreenTextBoxWidth?: number;
  onScreenTextBoxHeight?: number;
  gamingHookBanner?: GamingHookBannerConfig;
  sfxEnabled?: boolean;
  sfxVolume?: number;
  backgroundMusicEnabled?: boolean;
  backgroundMusicTrack?: 'none' | 'joyful-chess';
  backgroundMusicVolume?: number;
  backgroundMusicStartBoundSec?: number;
  backgroundMusicEndSec?: number;
  clipVolume?: number;
  noiseReduction?: number;
  voiceEnhance?: boolean;
  autoLevelAudio?: boolean;
  voiceDucking?: number;
  beatSyncEnabled?: boolean;
  captionBgEnabled?: boolean;
  captionBgOpacity?: number;
  contentType?: StudioContentType;
  aiEditStyle?: AiEditStyle;
}

export interface SavedClipPreset {
  id: string;
  name: string;
  createdAt: string;
  settings: ClipPresetSettings;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt?: string;
  picture?: string;
  customPicture?: string;
  googleLinked?: boolean;
  googleEmail?: string;
  googlePicture?: string;
  googleEmailVerified?: boolean;
  hasPassword?: boolean;
  authProviders?: Array<'password' | 'google'>;
}

export interface UserSavedData {
  presets: SavedClipPreset[];
  campaigns?: CampaignProfile[];
  settings?: AnalysisSettings;
  autoAnalyze?: boolean;
  selectedUploadPresetId?: string;
  customSkulls?: CustomSkullAsset[];
  activeCustomSkullId?: string;
  savedSignatures?: SavedSignatureAsset[];
  updatedAt?: string;
}

// ---------- Podcast Studio Types ----------

export type PodcastCameraShotType =
  | 'single-closeup'
  | 'two-speaker'
  | 'alternating'
  | 'full-frame';

export type PodcastTransitionType = 'cut' | 'crossfade' | 'zoom-in';

export type PodcastCutoutQuality = 'fast' | 'balanced' | 'ultra';

export interface PodcastSpeakerCutoutConfig {
  backgroundRemoval: boolean;
  backgroundColor: string; // default '#000000'
  backgroundBlur: number; // 0 to 24 px when bg removal is off or translucent
  subjectScale: number; // 0.65 to 1.85
  subjectOffsetX: number; // -0.35 to 0.35 normalized width
  subjectOffsetY: number; // -0.35 to 0.35 normalized height
  cropLeft: number; // 0 to 0.35
  cropRight: number; // 0 to 0.35
  cropTop: number; // 0 to 0.35
  cropBottom: number; // 0 to 0.35
  edgeRefinement: number; // 0 to 1.0 (threshold tightening + soft feather)
  edgeFeather: number; // 0 to 12 px
  shadowEnabled: boolean;
  shadowOpacity: number; // 0 to 1
  shadowBlur: number; // 0 to 36 px
  outlineEnabled: boolean;
  outlineColor: string; // hex
  outlineWidth: number; // 0 to 8 px
  quality: PodcastCutoutQuality;
}

export interface PodcastSpeaker {
  id: string; // 'spk_1', 'spk_2', 'spk_3'
  label: string; // e.g. 'Speaker 1' or custom name
  role?: string; // e.g. 'Host', 'Guest'
  accentColor: string;
  avatarUrl?: string;
  // Normalized anchor center in source video [0..1]
  regionX: number;
  regionY: number;
  regionZoom: number; // 1.0 to 3.2 close-up framing zoom
  cutout: PodcastSpeakerCutoutConfig;
}

export interface PodcastDialogueTurn {
  id: string;
  speakerId: string;
  start: number;
  end: number;
  text: string;
  emphasisWord?: string;
  words: CaptionWord[];
  confidence?: number;
}

export interface PodcastShotSegment {
  id: string;
  start: number;
  end: number;
  shotType: PodcastCameraShotType;
  primarySpeakerId: string;
  secondarySpeakerId?: string;
  transition: PodcastTransitionType;
  transitionDuration: number; // seconds 0 to 0.6
  twoPersonLayout?: 'stacked' | 'side-by-side';
}

export type PodcastBrollSourceType = 'suggested' | 'uploaded' | 'stock' | 'ai-image';

export interface PodcastBrollItem {
  id: string;
  start: number;
  end: number;
  topic: string;
  query: string;
  reason: string;
  sourceType: PodcastBrollSourceType;
  mediaUrl?: string; // local server URL or uploaded B-roll path
  mediaKind?: 'video' | 'image';
  previewThumbUrl?: string;
  stockProvider?: string;
  attribution?: string;
  transitionDuration: number; // 0.15 to 0.6s
  enabled: boolean;
}

export type PodcastHighlightAnimation =
  | 'karaoke-color'
  | 'karaoke-pop'
  | 'karaoke-glow'
  | 'word-fill';

export type PodcastSubtitleFontFamily =
  | 'Noto Sans'
  | 'Poppins'
  | 'Bebas Neue'
  | 'Barlow Condensed'
  | 'Liberation Sans'
  | 'Liberation Serif';

export interface PodcastSubtitleConfig {
  enabled: boolean;
  fontFamily: PodcastSubtitleFontFamily;
  fontSize: number; // 34 to 84 (at 1080p ref, default 54)
  fontWeight: 'medium' | 'semibold' | 'bold' | 'extrabold';
  bold: boolean;
  letterSpacing: number; // -0.02 to 0.18 em
  lineSpacing: number; // 0.9 to 1.45 line height multiplier
  uppercase: boolean;
  mainTextColor: string; // default '#FFFFFF'
  activeWordColor: string; // default '#FACC15' (yellow)
  secondaryHighlightColor: string; // default '#22C55E' (green)
  dynamicWordColors?: boolean; // rotate active highlight color per phrase/turn
  cinematicGlowMix?: boolean; // cycle all 3 Cinematic Glow subtitle styles across podcast turns
  newColorGlowMix?: boolean; // cycle the 5 new dual-color combos (Yellow/Cyan/Green/Red/Orange + White) without old Cinematic Glow colors
  colorSeed?: number; // non-repeating seed so text colors vary across clips/clicks
  karaokeEnabled: boolean;
  highlightSpeed: number; // 0.6 to 1.5
  timingOffsetSec: number; // -0.5 to 0.5
  highlightAnimation: PodcastHighlightAnimation;
  verticalPosPct: number; // 12 to 90 (default 78)
  horizontalAlign: 'left' | 'center' | 'right';
  maxWidthPct: number; // 55 to 94 (default 84)
  safeMarginPx: number; // 24 to 120 (at 1080p ref, default 64)
  maxLines: 1 | 2;
  shadowEnabled: boolean;
  shadowColor: string;
  shadowOpacity: number;
  shadowBlur: number;
  strokeEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;
  glowEnabled: boolean;
  glowColor: string;
  glowIntensity: number;
  backgroundOpacity: number; // default 0 (no unnecessary box)
  backgroundColor: string;
}

export type PodcastWatermarkPlacement =
  | 'above-subtitles'
  | 'below-subtitles'
  | 'bottom-center'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'custom';

export interface PodcastWatermarkConfig {
  enabled: boolean;
  podcastName: string;
  watermarkText: string;
  socialHandle: string;
  logoDataUrl?: string;
  color: string;
  size: number; // 0.6 to 1.8
  opacity: number; // 0.1 to 1.0
  position: PodcastWatermarkPlacement;
  x?: number; // 0 to 100 horizontal %
  y?: number; // 0 to 100 vertical %
}

export interface PodcastBrandingPreset {
  id: string;
  name: string;
  createdAt: string;
  watermark: PodcastWatermarkConfig;
}

export type PodcastAutoStyleId =
  | 'viral-interview'
  | 'dynamic-debate'
  | 'cinematic-glow'
  | 'clean-doc';

export interface PodcastAudioSfxCue {
  id: string;
  sfxId: string;
  name: string;
  start: number;
  duration?: number;
  volume?: number;
  reason?: string;
}

export interface PodcastFxTrackConfig {
  backgroundColor: string; // '#000000' default
  studioVignette: number; // 0 to 1
  cameraAutoEdit: boolean;
  audioGain: number; // 0.2 to 2.0 (default 1.0)
  audioMuted: boolean;
  // Upgraded audio, silence, color & camera motion FX
  noiseReduction?: number; // 0 to 1
  voiceEnhance?: boolean;
  autoLevel?: boolean;
  removeSilence?: boolean;
  silenceThresholdDb?: number; // -42 to -20, default -32
  minSilenceSec?: number; // 0.35 to 1.5, default 0.55
  backgroundMusicEnabled?: boolean;
  backgroundMusicTrack?: 'none' | 'joyful-chess';
  backgroundMusicVolume?: number; // 0.05 to 0.8
  bgmDucking?: number; // 0 to 1
  sfxEnabled?: boolean;
  sfxVolume?: number; // 0 to 1.5
  sfxCues?: PodcastAudioSfxCue[];
  colorGrade?: ColorGrade;
  sharpness?: number;
  ccBrightness?: number;
  ccContrast?: number;
  ccSaturation?: number;
  faceTrackingZoom?: boolean;
  autoZoomIntensity?: number; // 0 to 0.28
}

export interface PodcastShortProject {
  id: string;
  title: string;
  hook?: string;
  socialCaption?: string;
  hashtags?: string[];
  autoStyleId?: PodcastAutoStyleId;
  reason: string;
  viralityScore: number;
  startTime: number;
  endTime: number;
  aspectRatio: AspectRatio;
  fps: 24 | 30 | 60;
  quality: ExportQuality;
  shots: PodcastShotSegment[];
  broll: PodcastBrollItem[];
  dialogue: PodcastDialogueTurn[];
  subtitles: PodcastSubtitleConfig;
  watermark: PodcastWatermarkConfig;
  fx: PodcastFxTrackConfig;
}

export interface PodcastWorkspaceSession {
  projectId: string;
  speakers: PodcastSpeaker[];
  fullDialogue: PodcastDialogueTurn[];
  shorts: PodcastShortProject[];
  activeShortId: string | null;
  waveformPeaks: number[]; // normalized [0..1] amplitude envelope
  analyzedAt?: string;
  notes?: string;
  aiRoutingSummary?: {
    asrModel?: string;
    reasoningModel?: string;
    visionModel?: string;
    usedLocalFallback?: boolean;
  };
}

export type StudioContentType = 'gaming' | 'podcast' | 'talking-head' | 'general';

export type StudioPreviewQuality = 'auto' | '720p' | '1080p';

export type StudioLeftCategory =
  | 'media'
  | 'clips'
  | 'audio'
  | 'text'
  | 'elements'
  | 'brand';

export type StudioRightTab =
  | 'video'
  | 'audio'
  | 'captions'
  | 'effects'
  | 'ai';

export type StudioTimelineTrackId = 'V1' | 'V2' | 'T1' | 'T2' | 'A1' | 'A2' | 'A3';

export interface StudioTimelineItemRef {
  track: StudioTimelineTrackId;
  id: string;
}

export type StudioSelectedElement =
  | 'clip'
  | 'broll'
  | 'caption'
  | 'overlay'
  | 'audio'
  | 'music'
  | 'sfx'
  | 'none';

// ---------- Campaign Rules System ----------

export type CampaignPlatform = 'tiktok' | 'instagram' | 'youtube';

export type CampaignRuleStatus = 'passed' | 'warning' | 'failed' | 'not_checked' | 'unclear';

export type CampaignRuleGroup =
  | 'video'
  | 'content'
  | 'platform'
  | 'hashtags'
  | 'restrictions'
  | 'submission'
  | 'other';

export type CampaignRuleConfidence = 'high' | 'medium' | 'low' | 'unclear';

export type CampaignRuleAspectKey =
  | 'aspect_ratio'
  | 'clip_duration'
  | 'resolution_quality'
  | 'allowed_sources'
  | 'required_captions'
  | 'required_intro_outro'
  | 'required_hashtags'
  | 'required_mentions'
  | 'prohibited_content'
  | 'copyright_music'
  | 'platform_requirements'
  | 'audience_geography'
  | 'submission_requirements'
  | 'additional_instructions';

export interface CampaignExtractedRule {
  id: string;
  group: CampaignRuleGroup;
  aspectKey: CampaignRuleAspectKey;
  name: string;
  requirement: string;
  required: boolean;
  confidence: CampaignRuleConfidence;
  sourceText?: string;
  isUnclear?: boolean;
  structuredValue?: Record<string, unknown>;
}

export type CampaignMusicRule =
  | 'none'
  | 'no-bgm'
  | 'royalty-free-only'
  | 'original-only'
  | 'custom';

export interface CampaignCustomRule {
  id: string;
  text: string;
  required: boolean;
}

export interface CampaignProfile {
  id: string;
  name: string;
  originalInstructionsRaw?: string;
  extractedRules?: CampaignExtractedRule[];
  allowedSources: string[];
  sourceRuleRequired?: boolean;
  allowedPlatforms: CampaignPlatform[];
  platformRuleRequired?: boolean;
  requiredAspectRatio: AspectRatio | 'any';
  aspectRatioRequired?: boolean;
  minDurationSec: number; // 0 = no min
  maxDurationSec: number; // 0 = no max
  durationRequired?: boolean;
  requiredHashtags: string[];
  hashtagsRequired?: boolean;
  requiredOnScreenText: string[];
  requiredTextRequired?: boolean;
  requiredMentions: string[];
  mentionsRequired?: boolean;
  requiredIntroText?: string;
  introRequired?: boolean;
  requiredOutroText?: string;
  requiredOutroAssetProjectId?: string;
  outroRequired?: boolean;
  prohibitedContent: string[];
  prohibitedContentRequired?: boolean;
  copyrightMusicRule: CampaignMusicRule;
  copyrightMusicNotes?: string;
  musicRuleRequired?: boolean;
  minQuality: ExportQuality | 'any';
  minQualityRequired?: boolean;
  audienceRequirements?: string[];
  submissionRequirements?: string[];
  customInstructions: CampaignCustomRule[];
  createdAt: string;
  updatedAt: string;
}

export interface CampaignAiRuleVerdict {
  status: 'passed' | 'warning' | 'failed';
  explanation: string;
}

export interface CampaignAiCheckResult {
  checkedAt: string;
  campaignId: string;
  inputHash: string;
  modelLabel: string;
  isOfflineHeuristic: boolean;
  prohibitedVerdict?: CampaignAiRuleVerdict;
  customRuleVerdicts: Record<string, CampaignAiRuleVerdict>;
}

export type CampaignSuggestedFixKind =
  | 'set-aspect-ratio'
  | 'trim-to-max'
  | 'extend-to-min'
  | 'set-min-quality'
  | 'set-target-platform'
  | 'add-hashtags'
  | 'add-mentions'
  | 'insert-required-text'
  | 'insert-intro'
  | 'insert-outro'
  | 'mute-bgm-sfx'
  | 'enable-captions'
  | 'enable-profanity-censor';

export interface CampaignSuggestedFix {
  kind: CampaignSuggestedFixKind;
  label: string;
  confirmMessage: string;
  significant: boolean;
}

export interface CampaignRuleCheckItem {
  id: string;
  group: CampaignRuleGroup;
  name: string;
  description: string;
  required: boolean;
  status: CampaignRuleStatus;
  detail: string;
  confidence?: CampaignRuleConfidence;
  sourceText?: string;
  aiAssisted?: boolean;
  manualConfirmable?: boolean;
  suggestedFix?: CampaignSuggestedFix;
}

export interface CampaignComplianceReport {
  campaignId: string;
  campaignName: string;
  rules: CampaignRuleCheckItem[];
  counts: {
    total: number;
    passed: number;
    failed: number;
    warnings: number;
    notChecked: number;
    unclear: number;
    failedMandatory: number;
  };
  disclaimer: string;
}

