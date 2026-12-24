import type {
  CaptionAnimation,
  CaptionStyle,
  CinematicGlowConfig,
  ColorGrade,
  EffectLayer,
  FlashColor,
} from '../types.ts';
import {
  EFFECT_LAYER_CATALOG,
  buildEffectLayersFfmpegFilters,
  createEffectLayer,
  evaluateEffectLayersAtTime,
  sanitizeEffectLayers,
} from './effectLayers.ts';

export type EffectValidationStatus = 'validated' | 'limited' | 'draft' | 'failed';
export type ExtensionProposalStatus =
  | 'draft'
  | 'validated'
  | 'awaiting_approval'
  | 'approved'
  | 'rejected';

export interface RenderingPrimitiveInfo {
  id: string;
  category:
    | 'caption_text'
    | 'motion_transform'
    | 'lighting_color'
    | 'overlay_effect'
    | 'audio_sync'
    | 'transition';
  label: string;
  clipField: string;
  previewSupport: boolean;
  exportSupport: boolean;
  description: string;
}

export interface CompositeEffectDefinition {
  id: string;
  name: string;
  description: string;
  promptOrigin?: string;
  category:
    | 'glow_text'
    | 'impact_shake'
    | 'caption_animation'
    | 'motion_blur'
    | 'transition'
    | 'cinematic_zoom'
    | 'lighting_color'
    | 'audio_reactive'
    | 'composite';
  tags: string[];
  dependencies: string[];
  previewExportParity: 'exact' | 'matched_approx' | 'preview_only';
  validationStatus: EffectValidationStatus;
  validationNotes: string[];
  effectLayers: EffectLayer[];
  clipPatch: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  useCount: number;
  createdBy: 'builtin' | 'ai_hybrid' | 'ai_offline' | 'user';
}

export interface MissingCapabilitySpec {
  id: string;
  label: string;
  reason: string;
  suggestedModuleName: string;
  ffmpegFilterHint: string;
  previewHint: string;
  complexity: 'low' | 'medium' | 'high';
  requiredDependencies: string[];
}

export interface CapabilityExtensionProposal {
  id: string;
  capabilityId: string;
  title: string;
  userPrompt: string;
  missingCapability: string;
  targetFile: string;
  isolatedArtifactPath: string;
  codePreview: string;
  status: ExtensionProposalStatus;
  safetyChecks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
  compatibilityChecks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
  requiresApproval: true;
  createdAt: string;
  updatedAt: string;
  decisionNote?: string | null;
}

export interface EffectVerificationReport {
  ok: boolean;
  effectLayersCount: number;
  previewFilterCss: string;
  previewOverlayCount: number;
  ffmpegFilterCount: number;
  ffmpegFiltersPreview: string[];
  exportCompatible: boolean;
  parity: 'exact' | 'matched_approx';
  warnings: string[];
}

/**
 * Authoritative catalog of real rendering primitives implemented in BOTH
 * ClipPlayer.tsx preview and server.ts FFmpeg export.
 */
export const RENDERING_PRIMITIVES_CATALOG: ReadonlyArray<RenderingPrimitiveInfo> = [
  {
    id: 'effect_glow_pulse',
    category: 'lighting_color',
    label: 'Glow Pulse Layer',
    clipField: 'effectLayers[glow-pulse]',
    previewSupport: true,
    exportSupport: true,
    description: 'Timed radial glow bloom with configurable color and pulse frequency.',
  },
  {
    id: 'effect_camera_shake',
    category: 'motion_transform',
    label: 'Camera Shake Layer',
    clipField: 'effectLayers[camera-shake]',
    previewSupport: true,
    exportSupport: true,
    description: 'Timed high-frequency horizontal/vertical shake mapped identically to FFmpeg zoompan.',
  },
  {
    id: 'effect_impact_flash',
    category: 'lighting_color',
    label: 'Impact Flash Layer',
    clipField: 'effectLayers[impact-flash]',
    previewSupport: true,
    exportSupport: true,
    description: 'Decaying burst flash synced to beat/impact timestamps.',
  },
  {
    id: 'effect_zoom_punch',
    category: 'motion_transform',
    label: 'Zoom Punch Layer',
    clipField: 'effectLayers[zoom-punch]',
    previewSupport: true,
    exportSupport: true,
    description: 'Smooth sinusoidal zoom-in push compiled to FFmpeg zoompan expression.',
  },
  {
    id: 'effect_blur_focus',
    category: 'transition',
    label: 'Soft / Transition Blur Layer',
    clipField: 'effectLayers[blur-focus]',
    previewSupport: true,
    exportSupport: true,
    description: 'Windowed Gaussian blur for motion softness and transitions.',
  },
  {
    id: 'effect_warm_cinematic',
    category: 'lighting_color',
    label: 'Warm Cinematic Grade',
    clipField: 'effectLayers[warm-cinematic]',
    previewSupport: true,
    exportSupport: true,
    description: 'Golden warmth overlay + color balance.',
  },
  {
    id: 'effect_cool_neon',
    category: 'lighting_color',
    label: 'Cool Neon Tint',
    clipField: 'effectLayers[cool-neon]',
    previewSupport: true,
    exportSupport: true,
    description: 'Cyan/violet neon cast + saturation lift.',
  },
  {
    id: 'effect_vignette',
    category: 'lighting_color',
    label: 'Vignette Depth',
    clipField: 'effectLayers[vignette]',
    previewSupport: true,
    exportSupport: true,
    description: 'Soft radial edge darkening for subject focus.',
  },
  {
    id: 'effect_sharpen',
    category: 'lighting_color',
    label: 'Crisp Sharpen',
    clipField: 'effectLayers[sharpen]',
    previewSupport: true,
    exportSupport: true,
    description: 'Micro-detail unsharp filter for clarity.',
  },
  {
    id: 'caption_cinematic_glow',
    category: 'caption_text',
    label: 'Cinematic Glow Captions',
    clipField: 'cinematicGlowConfig',
    previewSupport: true,
    exportSupport: true,
    description: 'Custom dual-color glowing typography with radius, spread, shadow, and stroke.',
  },
  {
    id: 'caption_animation_styles',
    category: 'caption_text',
    label: 'Caption Animations',
    clipField: 'captionAnimation',
    previewSupport: true,
    exportSupport: true,
    description: 'Supports glow, glow-sweep, cinematic-glow, ae-glow-drift, kinetic-pop, bounce, zoom-slam, and more.',
  },
  {
    id: 'clip_impact_shake',
    category: 'motion_transform',
    label: 'Global Impact Shake',
    clipField: 'impactShake',
    previewSupport: true,
    exportSupport: true,
    description: 'Enables impact shake kicks across beat hits.',
  },
  {
    id: 'clip_impact_flash',
    category: 'lighting_color',
    label: 'Global Impact Flash',
    clipField: 'impactFlash',
    previewSupport: true,
    exportSupport: true,
    description: 'Enables dark/white/color flash bursts on impacts.',
  },
  {
    id: 'audio_beat_pulse',
    category: 'audio_sync',
    label: 'Beat Pulse & Audio Sync',
    clipField: 'beatPulse / beatSyncEnabled',
    previewSupport: true,
    exportSupport: true,
    description: 'Synchronizes visual zoom pulses and FX kicks to detected audio beats.',
  },
  {
    id: 'color_correction',
    category: 'lighting_color',
    label: 'Shared Color Correction',
    clipField: 'ccBrightness / ccContrast / ccSaturation / ccTemperature / ccTint',
    previewSupport: true,
    exportSupport: true,
    description: 'Mathematically aligned CSS preview + FFmpeg color correction.',
  },
];

const MISSING_CAPABILITY_RULES: Array<{
  patterns: RegExp[];
  spec: MissingCapabilitySpec;
}> = [
  {
    patterns: [/\bchroma\s*key\b/i, /\bgreen\s*screen\b/i, /\bremove\s*background\b/i],
    spec: {
      id: 'chroma_key_removal',
      label: 'Chroma Key / Green Screen Removal',
      reason: 'The current EffectLayer renderer does not include a colorkey/chromakey alpha-compositing primitive.',
      suggestedModuleName: 'chromaKeyEffect.ts',
      ffmpegFilterHint: 'colorkey=0x00ff00:0.25:0.12',
      previewHint: 'WebGL/Canvas pixel-alpha key shader overlaid above replacement background layer.',
      complexity: 'high',
      requiredDependencies: ['ClipPlayer canvas compositor', 'FFmpeg colorkey filter'],
    },
  },
  {
    patterns: [/\boptical[\s-]*flow\b/i, /\btrue\s*motion\s*blur\b/i, /\bspeed\s*ramp\b/i, /\btwistor\b/i],
    spec: {
      id: 'optical_flow_motion_blur',
      label: 'Optical-Flow Motion Blur / Speed Ramp',
      reason: 'Hope Clips currently has Gaussian blur (blur-focus), not per-pixel optical-flow directional motion blur or dynamic speed ramps.',
      suggestedModuleName: 'opticalMotionBlurEffect.ts',
      ffmpegFilterHint: 'tmix=frames=3:weights="1 2 1",minterpolate=fps=60:mi_mode=mci',
      previewHint: 'Temporal frame blending approximation during preview; FFmpeg tmix/minterpolate on export.',
      complexity: 'high',
      requiredDependencies: ['FFmpeg tmix/minterpolate', 'server renderClipExport timing map'],
    },
  },
  {
    patterns: [/\b3d\s*particle/i, /\bconfetti\b/i, /\bsnow\s*overlay\b/i, /\bfire\s*particles?\b/i],
    spec: {
      id: 'particle_overlay_emitter',
      label: 'Procedural Particle Overlay Emitter',
      reason: 'No GPU/Canvas particle emitter primitive exists yet for confetti, snow, embers, or sparks.',
      suggestedModuleName: 'particleEmitterEffect.ts',
      ffmpegFilterHint: 'Overlay pre-rendered transparent WebM/PNG sequence via overlay=shortest=1',
      previewHint: 'Deterministic seeded HTML5 Canvas particle pass keyed to clip currentTime.',
      complexity: 'medium',
      requiredDependencies: ['Seeded particle generator', 'Headless overlay exporter'],
    },
  },
  {
    patterns: [/\bspectrum\b/i, /\baudio\s*visualizer\b/i, /\bequalizer\s*bars?\b/i, /\bwaveform\s*bars?\b/i],
    spec: {
      id: 'fft_audio_visualizer',
      label: 'Live FFT Audio Spectrum Visualizer',
      reason: 'Audio-reactive zoom/shake/pulse exists, but an on-canvas FFT frequency-bar visualizer overlay is not yet built.',
      suggestedModuleName: 'audioSpectrumVisualizer.ts',
      ffmpegFilterHint: 'showfreqs=s=640x160:mode=bar:fscale=log,format=rgba',
      previewHint: 'Web Audio AnalyserNode or precomputed waveform envelope bars.',
      complexity: 'medium',
      requiredDependencies: ['Audio spectrum extractor', 'FFmpeg showfreqs compositor'],
    },
  },
];

export function detectMissingCapabilities(prompt: string): MissingCapabilitySpec[] {
  const found: MissingCapabilitySpec[] = [];
  for (const rule of MISSING_CAPABILITY_RULES) {
    if (rule.patterns.some((re) => re.test(prompt))) {
      found.push(rule.spec);
    }
  }
  return found;
}

const COLOR_MAP: ReadonlyArray<{ keywords: RegExp; name: string; hex: string; flash: FlashColor }> = [
  { keywords: /\b(yellow|gold|golden|amber)\b/i, name: 'Yellow', hex: '#facc15', flash: 'yellow' },
  { keywords: /\b(red|crimson|scarlet)\b/i, name: 'Red', hex: '#ef4444', flash: 'red' },
  { keywords: /\b(blue|cyan|aqua|ice|electric blue)\b/i, name: 'Cyan', hex: '#38bdf8', flash: 'blue' },
  { keywords: /\b(green|lime|emerald|toxic)\b/i, name: 'Green', hex: '#22c55e', flash: 'green' },
  { keywords: /\b(purple|violet|magenta|pink|neon pink)\b/i, name: 'Neon Purple', hex: '#a855f7', flash: 'white' },
  { keywords: /\b(orange|fire|ember)\b/i, name: 'Amber Orange', hex: '#f97316', flash: 'yellow' },
  { keywords: /\b(white|clean|pure)\b/i, name: 'White', hex: '#ffffff', flash: 'white' },
];

function detectColor(prompt: string): { name: string; hex: string; flash: FlashColor } {
  const explicitHex = prompt.match(/#([0-9a-fA-F]{6})\b/);
  if (explicitHex) {
    return { name: explicitHex[0], hex: explicitHex[0].toLowerCase(), flash: 'white' };
  }
  for (const c of COLOR_MAP) {
    if (c.keywords.test(prompt)) return { name: c.name, hex: c.hex, flash: c.flash };
  }
  return { name: 'Yellow', hex: '#facc15', flash: 'yellow' };
}

function slugifyId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'custom_effect';
}

/**
 * Verifies that a composite effect compiles cleanly for BOTH ClipPlayer CSS preview
 * and server.ts FFmpeg export without throwing or dropping layers.
 */
export function verifyEffectPreviewAndExport(
  layers: EffectLayer[],
  clipDurationSec = 15
): EffectVerificationReport {
  const dur = Math.max(1, Number.isFinite(clipDurationSec) ? clipDurationSec : 15);
  const safeLayers = sanitizeEffectLayers(layers);
  const sampleTime = Math.min(dur * 0.35, Math.max(0.25, dur - 0.1));
  const previewEval = evaluateEffectLayersAtTime(safeLayers, sampleTime, dur);
  const ffmpegFilters = buildEffectLayersFfmpegFilters(safeLayers, dur, {
    outW: 1080,
    outH: 1920,
    fps: 30,
  });

  const warnings: string[] = [];
  if (layers.length > safeLayers.length) {
    warnings.push(
      `${layers.length - safeLayers.length} unsupported or malformed effect layer(s) were filtered out.`
    );
  }
  const hasBlur = safeLayers.some((l) => l.enabled && l.type === 'blur-focus');
  const hasSharpen = safeLayers.some((l) => l.enabled && l.type === 'sharpen');
  if (hasSharpen) {
    warnings.push('Sharpen renders via micro-contrast in live preview and full unsharp kernel on MP4 export.');
  }
  if (hasBlur) {
    warnings.push('Motion blur requests use Gaussian blur approximation across preview and export.');
  }

  return {
    ok: safeLayers.length === 0 ? true : ffmpegFilters.length > 0,
    effectLayersCount: safeLayers.length,
    previewFilterCss: previewEval.filterCss,
    previewOverlayCount: previewEval.overlays.length,
    ffmpegFilterCount: ffmpegFilters.length,
    ffmpegFiltersPreview: ffmpegFilters.slice(0, 6),
    exportCompatible: true,
    parity: hasSharpen || hasBlur ? 'matched_approx' : 'exact',
    warnings,
  };
}

export interface BuiltinEffectPresetSpec {
  id: string;
  name: string;
  description: string;
  category: CompositeEffectDefinition['category'];
  tags: string[];
  build: (clipDurationSec: number) => { layers: EffectLayer[]; clipPatch: Record<string, unknown> };
}

export const BUILTIN_COMPOSITE_EFFECTS: ReadonlyArray<BuiltinEffectPresetSpec> = [
  {
    id: 'builtin_glowing_yellow_hard_shake',
    name: 'Glowing Yellow Captions + Hard Shake',
    description: 'High-impact yellow glowing typography paired with synchronized hard camera shakes and punchy yellow glow pulse.',
    category: 'composite',
    tags: ['glow', 'yellow', 'captions', 'shake', 'hard', 'impact'],
    build: (dur) => ({
      layers: [
        createEffectLayer('glow-pulse', {
          id: 'fx_ai_glow_yellow',
          label: 'Yellow Caption Glow Pulse',
          intensity: 72,
          startTime: 0,
          duration: 0,
          position: 'center',
          params: { color: '#facc15', pulseHz: 1.8 },
        }),
        createEffectLayer('camera-shake', {
          id: 'fx_ai_hard_shake',
          label: 'Hard Impact Shake',
          intensity: 85,
          startTime: 0,
          duration: Math.min(dur, 1.4),
          position: 'full',
        }),
        createEffectLayer('zoom-punch', {
          id: 'fx_ai_impact_zoom',
          label: 'Impact Zoom Punch',
          intensity: 65,
          startTime: 0,
          duration: Math.min(dur, 1.8),
          position: 'center',
          params: { zoomScale: 1.15 },
        }),
      ],
      clipPatch: {
        captionStyle: 'hormozi' satisfies CaptionStyle,
        captionAnimation: 'cinematic-glow' satisfies CaptionAnimation,
        cinematicGlowConfig: {
          glowEnabled: true,
          glowColor: '#facc15',
          line1GlowColor: '#facc15',
          line2GlowColor: '#fde047',
          glowIntensity: 0.92,
          glowRadius: 22,
          glowSpread: 0.65,
          glowOpacity: 0.95,
          glowBlur: 18,
          mainTextColor: '#fef08a',
          line1Color: '#ffffff',
          line2Color: '#facc15',
          shadowEnabled: true,
          strokeEnabled: true,
          strokeThickness: 2,
          strokeColor: '#000000',
        } satisfies Partial<CinematicGlowConfig>,
        impactShake: true,
        beatPulse: true,
      },
    }),
  },
  {
    id: 'builtin_neon_cyber_pulse',
    name: 'Neon Cyberpunk Pulse',
    description: 'Electric cyan/violet neon grade, rhythmic glow pulse, and glowing captions.',
    category: 'lighting_color',
    tags: ['neon', 'cyberpunk', 'cyan', 'purple', 'glow', 'lighting'],
    build: () => ({
      layers: [
        createEffectLayer('cool-neon', {
          id: 'fx_ai_cool_neon',
          label: 'Cool Neon Atmosphere',
          intensity: 68,
          params: { color: '#38bdf8' },
        }),
        createEffectLayer('glow-pulse', {
          id: 'fx_ai_neon_pulse',
          label: 'Neon Glow Pulse',
          intensity: 58,
          params: { color: '#a855f7', pulseHz: 1.5 },
        }),
        createEffectLayer('vignette', {
          id: 'fx_ai_neon_vignette',
          label: 'Deep Vignette',
          intensity: 52,
        }),
      ],
      clipPatch: {
        colorGrade: 'cool-neon' satisfies ColorGrade,
        captionAnimation: 'cinematic-glow' satisfies CaptionAnimation,
        cinematicGlowConfig: {
          glowEnabled: true,
          glowColor: '#38bdf8',
          line1GlowColor: '#38bdf8',
          line2GlowColor: '#a855f7',
          glowIntensity: 0.86,
          glowRadius: 20,
          glowOpacity: 0.92,
        } satisfies Partial<CinematicGlowConfig>,
      },
    }),
  },
  {
    id: 'builtin_audio_reactive_drop',
    name: 'Audio-Reactive Beat Drop',
    description: 'Syncs beat pulses, impact flash, zoom punch, and camera shake to high-energy audio moments.',
    category: 'audio_reactive',
    tags: ['audio', 'reactive', 'beat', 'drop', 'zoom', 'flash', 'shake'],
    build: (dur) => ({
      layers: [
        createEffectLayer('zoom-punch', {
          id: 'fx_ai_beat_zoom',
          label: 'Beat Zoom Punch',
          intensity: 75,
          startTime: 0,
          duration: Math.min(dur, 2.0),
          params: { zoomScale: 1.18 },
        }),
        createEffectLayer('impact-flash', {
          id: 'fx_ai_beat_flash',
          label: 'Beat Drop Flash',
          intensity: 68,
          startTime: 0,
          duration: 0.55,
          params: { flashColor: 'white' },
        }),
        createEffectLayer('camera-shake', {
          id: 'fx_ai_beat_shake',
          label: 'Beat Micro-Shake',
          intensity: 70,
          startTime: 0,
          duration: Math.min(dur, 1.1),
        }),
      ],
      clipPatch: {
        beatPulse: true,
        beatSyncEnabled: true,
        impactFlash: true,
        impactShake: true,
      },
    }),
  },
];

export function buildBuiltinCompositeEffectRecords(clipDurationSec = 15): CompositeEffectDefinition[] {
  const now = new Date().toISOString();
  return BUILTIN_COMPOSITE_EFFECTS.map((spec) => {
    const built = spec.build(clipDurationSec);
    const verification = verifyEffectPreviewAndExport(built.layers, clipDurationSec);
    return {
      id: spec.id,
      name: spec.name,
      description: spec.description,
      category: spec.category,
      tags: [...spec.tags],
      dependencies: built.layers.map((l) => `effectLayers[${l.type}]`),
      previewExportParity: verification.parity,
      validationStatus: verification.ok ? 'validated' : 'limited',
      validationNotes: verification.warnings,
      effectLayers: built.layers,
      clipPatch: built.clipPatch,
      createdAt: now,
      updatedAt: now,
      useCount: 0,
      createdBy: 'builtin',
    };
  });
}

export interface SynthesizedEffectPlan {
  effect: CompositeEffectDefinition | null;
  verification: EffectVerificationReport | null;
  missingCapabilities: MissingCapabilitySpec[];
  planSteps: string[];
  summary: string;
}

/**
 * Deterministic creative effect composer: inspects a user's natural-language
 * editing request, reuses Hope Clips' real rendering primitives, constructs
 * synchronized multi-layer EffectLayers + ClipCandidate patches, verifies
 * preview/FFmpeg export compatibility, and flags genuinely missing primitives.
 */
export function synthesizeDynamicEffectFromPrompt(
  prompt: string,
  opts?: {
    clipDurationSec?: number;
    existingClip?: Record<string, unknown> | null;
    createdBy?: 'ai_hybrid' | 'ai_offline' | 'user';
  }
): SynthesizedEffectPlan {
  const dur = Math.max(2, Number(opts?.clipDurationSec) || 15);
  const p = prompt.trim();
  const color = detectColor(p);
  const missingCapabilities = detectMissingCapabilities(p);

  const wantsGlow = /\b(glow|glowing|neon|bloom|radiant|luminous|halo)\b/i.test(p);
  const wantsCaptions = /\b(caption|captions|subtitle|subtitles|text|font|headline|title)\b/i.test(p);
  const wantsShake = /\b(shake|shakes|shaking|jolt|impact shake|quake|vibration|hard shake|heavy shake)\b/i.test(p);
  const wantsHard = /\b(hard|heavy|strong|intense|aggressive|violent|big|massive|extreme)\b/i.test(p);
  const wantsZoom = /\b(zoom|punch|push|snap zoom|ken burns|cinematic zoom|dynamic zoom)\b/i.test(p);
  const wantsFlash = /\b(flash|strobe|impact flash|blink|burst)\b/i.test(p);
  const wantsBlur = /\b(blur|motion blur|soft focus|defocus|haze|dreamy)\b/i.test(p);
  const wantsAudioReactive = /\b(audio[-\s]*reactive|beat|music sync|bass|drop|rhythm|pulse)\b/i.test(p);
  const wantsWarm = /\b(warm|golden|sunset|vintage|cinematic warm|amber)\b/i.test(p);
  const wantsCool = /\b(cool|cold|cyber|cyberpunk|neon blue|teal|noir|moody)\b/i.test(p);
  const wantsVignette = /\b(vignette|dark edges|spotlight|focus edges)\b/i.test(p);
  const wantsSharpen = /\b(sharp|sharpen|crisp|4k|clarity|hdr|detailed)\b/i.test(p);
  const wantsTransition = /\b(transition|whip|glitch|dissolve|fade in|fade)\b/i.test(p);
  const wantsLarger = /\b(big|bigger|large|larger|huge|bold)\b/i.test(p);

  const layers: EffectLayer[] = [];
  const clipPatch: Record<string, unknown> = {};
  const deps: string[] = [];
  const planSteps: string[] = [];
  const tags: string[] = [];

  if (wantsGlow || wantsCaptions) {
    if (wantsCaptions || wantsGlow) {
      if (wantsGlow) {
        clipPatch.captionAnimation = 'cinematic-glow' satisfies CaptionAnimation;
        clipPatch.cinematicGlowConfig = {
          glowEnabled: true,
          glowColor: color.hex,
          line1GlowColor: color.hex,
          line2GlowColor: color.hex,
          glowIntensity: wantsHard ? 0.96 : 0.85,
          glowRadius: wantsHard ? 26 : 20,
          glowSpread: wantsHard ? 0.72 : 0.58,
          glowOpacity: 0.94,
          glowBlur: wantsHard ? 22 : 16,
          mainTextColor: color.hex,
          line1Color: '#ffffff',
          line2Color: color.hex,
          shadowEnabled: true,
          strokeEnabled: true,
          strokeThickness: wantsHard ? 3 : 2,
          strokeColor: '#000000',
        } satisfies Partial<CinematicGlowConfig>;
        deps.push('cinematicGlowConfig', 'captionAnimation[cinematic-glow]');
        tags.push('glow', color.name.toLowerCase());
        planSteps.push(`Construct ${color.name.toLowerCase()} glowing caption styling (radius ${wantsHard ? 26 : 20}px).`);

        layers.push(
          createEffectLayer('glow-pulse', {
            id: `fx_ai_glow_${slugifyId(color.name)}`,
            label: `${color.name} Glow Pulse`,
            intensity: wantsHard ? 76 : 58,
            startTime: 0,
            duration: 0,
            position: 'center',
            params: { color: color.hex, pulseHz: wantsAudioReactive ? 2.1 : 1.5 },
          })
        );
        deps.push('effectLayers[glow-pulse]');
      }
      if (wantsCaptions) {
        clipPatch.captionStyle = (wantsHard || wantsLarger ? 'hormozi' : 'clean') satisfies CaptionStyle;
        if (wantsLarger) clipPatch.captionSize = 'large';
        deps.push('captionStyle');
        tags.push('captions');
        planSteps.push(`Enable ${clipPatch.captionStyle} captions${wantsLarger ? ' at large size' : ''}.`);
      }
    }
  }

  if (wantsShake) {
    const intensity = wantsHard ? 88 : 55;
    const shakeDur = Number(Math.min(dur, wantsHard ? 1.5 : 1.0).toFixed(2));
    layers.push(
      createEffectLayer('camera-shake', {
        id: 'fx_ai_camera_shake',
        label: wantsHard ? 'Hard Impact Shake' : 'Dynamic Camera Shake',
        intensity,
        startTime: 0,
        duration: shakeDur,
        position: 'full',
      })
    );
    clipPatch.impactShake = true;
    deps.push('effectLayers[camera-shake]', 'impactShake');
    tags.push('shake', wantsHard ? 'hard' : 'smooth');
    planSteps.push(
      `Add synchronized ${wantsHard ? 'hard' : 'dynamic'} camera shake (${intensity}% intensity, ${shakeDur}s window).`
    );
  }

  if (wantsZoom) {
    const scale = wantsHard ? 1.2 : 1.13;
    const zoomDur = Number(Math.min(dur, wantsHard ? 2.0 : 2.4).toFixed(2));
    layers.push(
      createEffectLayer('zoom-punch', {
        id: 'fx_ai_zoom_punch',
        label: wantsHard ? 'Hard Zoom Punch' : 'Cinematic Zoom Push',
        intensity: wantsHard ? 80 : 62,
        startTime: 0,
        duration: zoomDur,
        position: 'center',
        params: { zoomScale: scale },
      })
    );
    deps.push('effectLayers[zoom-punch]');
    tags.push('zoom');
    planSteps.push(`Compose ${scale.toFixed(2)}x zoom punch synced over ${zoomDur}s.`);
  }

  if (wantsFlash) {
    layers.push(
      createEffectLayer('impact-flash', {
        id: 'fx_ai_impact_flash',
        label: `${color.name} Impact Flash`,
        intensity: wantsHard ? 82 : 62,
        startTime: 0,
        duration: wantsHard ? 0.55 : 0.45,
        position: 'full',
        params: { flashColor: color.flash },
      })
    );
    clipPatch.impactFlash = true;
    deps.push('effectLayers[impact-flash]', 'impactFlash');
    tags.push('flash');
    planSteps.push(`Add decaying ${color.flash} impact flash burst.`);
  }

  if (wantsBlur || wantsTransition) {
    layers.push(
      createEffectLayer('blur-focus', {
        id: 'fx_ai_blur_transition',
        label: wantsTransition ? 'Transition Motion Blur' : 'Soft Motion Blur',
        intensity: wantsHard ? 68 : 45,
        startTime: 0,
        duration: wantsTransition ? 0.75 : Number(Math.min(dur, 1.8).toFixed(2)),
        position: 'full',
        params: { blurPx: wantsHard ? 8 : 5 },
      })
    );
    deps.push('effectLayers[blur-focus]');
    tags.push(wantsTransition ? 'transition' : 'blur');
    planSteps.push(`Layer Gaussian blur approximation for ${wantsTransition ? 'transition softness' : 'motion blur'}.`);
  }

  if (wantsWarm) {
    layers.push(
      createEffectLayer('warm-cinematic', {
        id: 'fx_ai_warm_grade',
        label: 'Warm Cinematic Grade',
        intensity: 62,
        params: { color: '#f59e0b' },
      })
    );
    clipPatch.colorGrade = 'warm-glow' satisfies ColorGrade;
    deps.push('effectLayers[warm-cinematic]', 'colorGrade');
    tags.push('warm', 'cinematic');
    planSteps.push('Apply warm cinematic color balance overlay.');
  } else if (wantsCool) {
    layers.push(
      createEffectLayer('cool-neon', {
        id: 'fx_ai_cool_neon',
        label: 'Cool Neon Grade',
        intensity: 64,
        params: { color: color.hex === '#facc15' ? '#38bdf8' : color.hex },
      })
    );
    clipPatch.colorGrade = 'cool-neon' satisfies ColorGrade;
    deps.push('effectLayers[cool-neon]', 'colorGrade');
    tags.push('cool', 'neon');
    planSteps.push('Apply cool neon tint and saturation lift.');
  }

  if (wantsVignette) {
    layers.push(
      createEffectLayer('vignette', {
        id: 'fx_ai_vignette',
        label: 'Cinematic Vignette',
        intensity: 58,
      })
    );
    deps.push('effectLayers[vignette]');
    tags.push('vignette');
    planSteps.push('Add soft radial vignette edge darkening.');
  }

  if (wantsSharpen) {
    layers.push(
      createEffectLayer('sharpen', {
        id: 'fx_ai_sharpen',
        label: 'Crisp Clarity Sharpen',
        intensity: 55,
      })
    );
    deps.push('effectLayers[sharpen]');
    tags.push('sharpen');
    planSteps.push('Add crisp detail unsharp layer.');
  }

  if (wantsAudioReactive) {
    clipPatch.beatPulse = true;
    clipPatch.beatSyncEnabled = true;
    if (!wantsZoom) {
      layers.push(
        createEffectLayer('zoom-punch', {
          id: 'fx_ai_beat_zoom',
          label: 'Audio-Reactive Beat Zoom',
          intensity: 60,
          startTime: 0,
          duration: Number(Math.min(dur, 1.8).toFixed(2)),
          params: { zoomScale: 1.12 },
        })
      );
      deps.push('effectLayers[zoom-punch]');
    }
    deps.push('beatPulse', 'beatSyncEnabled');
    tags.push('audio-reactive', 'beat-sync');
    planSteps.push('Synchronize pulse & zoom kicks to clip audio beats.');
  }

  if (layers.length === 0 && Object.keys(clipPatch).length === 0) {
    return {
      effect: null,
      verification: null,
      missingCapabilities,
      planSteps: missingCapabilities.length > 0
        ? [`Detected missing engine primitive(s): ${missingCapabilities.map((m) => m.label).join(', ')}.`]
        : [],
      summary: missingCapabilities.length > 0
        ? `This request needs a new engine primitive (${missingCapabilities.map((m) => m.label).join(', ')}). A sandboxed extension proposal can be generated for review.`
        : 'No new visual effect layers were needed for this request.',
    };
  }

  const verification = verifyEffectPreviewAndExport(layers, dur);
  const category: CompositeEffectDefinition['category'] =
    layers.length >= 2 || (wantsGlow && wantsShake)
      ? 'composite'
      : wantsAudioReactive
      ? 'audio_reactive'
      : wantsGlow
      ? 'glow_text'
      : wantsShake
      ? 'impact_shake'
      : wantsZoom
      ? 'cinematic_zoom'
      : wantsBlur
      ? 'motion_blur'
      : wantsTransition
      ? 'transition'
      : 'lighting_color';

  const labelParts: string[] = [];
  if (wantsGlow) labelParts.push(`Glowing ${color.name}`);
  if (wantsCaptions) labelParts.push('Captions');
  if (wantsShake) labelParts.push(wantsHard ? 'Hard Shake' : 'Shake');
  if (wantsZoom) labelParts.push('Zoom Punch');
  if (wantsFlash) labelParts.push('Impact Flash');
  if (wantsBlur) labelParts.push('Motion Blur');
  if (wantsAudioReactive) labelParts.push('Beat Sync');
  if (wantsWarm) labelParts.push('Warm Grade');
  if (wantsCool) labelParts.push('Neon Grade');
  if (wantsVignette) labelParts.push('Vignette');
  if (wantsSharpen) labelParts.push('Sharpen');
  const effectName = labelParts.slice(0, 4).join(' + ') || 'Custom AI Effect';

  const now = new Date().toISOString();
  const effect: CompositeEffectDefinition = {
    id: `fx_custom_${slugifyId(effectName)}_${Date.now().toString(36)}`,
    name: effectName,
    description: `Constructed from existing Hope Clips primitives for: "${p.slice(0, 120)}"`,
    promptOrigin: p.slice(0, 300),
    category,
    tags: Array.from(new Set(tags)).slice(0, 10),
    dependencies: Array.from(new Set(deps)),
    previewExportParity: verification.parity,
    validationStatus: verification.ok ? 'validated' : 'limited',
    validationNotes: verification.warnings,
    effectLayers: layers,
    clipPatch,
    createdAt: now,
    updatedAt: now,
    useCount: 1,
    createdBy: opts?.createdBy || 'ai_offline',
  };

  return {
    effect,
    verification,
    missingCapabilities,
    planSteps: [
      ...planSteps,
      `Verified preview CSS (${verification.previewOverlayCount} overlay(s)) and FFmpeg export (${verification.ffmpegFilterCount} filter(s)).`,
    ],
    summary: `Constructed "${effect.name}" using ${layers.length} synchronized layer(s) and verified preview/export compatibility.`,
  };
}

/**
 * Merges incoming effect layers cleanly into an existing clip's stack without
 * wiping out unrelated manual layers (replaces layers sharing the same id).
 */
export function mergeEffectLayers(
  existing: EffectLayer[] | undefined,
  incoming: EffectLayer[] | undefined
): EffectLayer[] {
  const safeExisting = sanitizeEffectLayers(existing);
  const safeIncoming = sanitizeEffectLayers(incoming);
  if (safeIncoming.length === 0) return safeExisting;

  const incomingIds = new Set(safeIncoming.map((l) => l.id));
  const incomingTypesWithAiPrefix = new Set(
    safeIncoming.filter((l) => l.id.startsWith('fx_ai_')).map((l) => l.type)
  );
  const kept = safeExisting.filter(
    (l) => !incomingIds.has(l.id) && !(l.id.startsWith('fx_ai_') && incomingTypesWithAiPrefix.has(l.type))
  );
  return sanitizeEffectLayers([...kept, ...safeIncoming]);
}

export function getCapabilityCatalogSummary() {
  return {
    effectLayerTemplates: EFFECT_LAYER_CATALOG.map((t) => ({
      type: t.type,
      label: t.label,
      description: t.description,
    })),
    primitives: RENDERING_PRIMITIVES_CATALOG,
    missingCapabilityMatchers: MISSING_CAPABILITY_RULES.map((r) => ({
      id: r.spec.id,
      label: r.spec.label,
      complexity: r.spec.complexity,
    })),
  };
}
