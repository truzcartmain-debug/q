import type {
  CaptionWord,
  PodcastAutoStyleId,
  PodcastBrollItem,
  PodcastDialogueTurn,
  PodcastFxTrackConfig,
  PodcastShortProject,
  PodcastShotSegment,
  PodcastSpeaker,
  PodcastSpeakerCutoutConfig,
  PodcastSubtitleConfig,
  PodcastWatermarkConfig,
} from '../types.ts';
import {
  resolveCinematicGlowBeatConfig,
  type ResolvedCinematicGlowConfig,
} from './cinematicGlow.ts';

export const PODCAST_HIGHLIGHT_PRESETS: Array<{
  id: 'yellow' | 'green' | 'cyan';
  label: string;
  hex: string;
}> = [
  { id: 'yellow', label: 'Yellow', hex: '#FACC15' },
  { id: 'green', label: 'Green', hex: '#22C55E' },
  { id: 'cyan', label: 'Cyan', hex: '#22D3EE' },
];

export const PODCAST_SUBTITLE_FONTS: Array<{
  id: PodcastSubtitleConfig['fontFamily'];
  label: string;
  cssStack: string;
}> = [
  { id: 'Noto Sans', label: 'Noto Sans (Bold Clean)', cssStack: '"Noto Sans", sans-serif' },
  { id: 'Poppins', label: 'Poppins (Modern Geometric)', cssStack: '"Poppins", sans-serif' },
  { id: 'Bebas Neue', label: 'Bebas Neue (Tall Condensed)', cssStack: '"Bebas Neue", sans-serif' },
  { id: 'Barlow Condensed', label: 'Barlow Condensed', cssStack: '"Barlow Condensed", sans-serif' },
  { id: 'Liberation Sans', label: 'Liberation Sans', cssStack: '"Liberation Sans", sans-serif' },
  { id: 'Liberation Serif', label: 'Liberation Serif', cssStack: '"Liberation Serif", serif' },
];

export const PODCAST_SPEAKER_COLORS = [
  '#FACC15',
  '#22D3EE',
  '#22C55E',
  '#FB7185',
  '#A855F7',
];

export function createDefaultSpeakerCutout(
  overrides: Partial<PodcastSpeakerCutoutConfig> = {}
): PodcastSpeakerCutoutConfig {
  return {
    backgroundRemoval: false,
    backgroundColor: '#000000',
    backgroundBlur: 0,
    subjectScale: 1.0,
    subjectOffsetX: 0,
    subjectOffsetY: 0.04,
    cropLeft: 0,
    cropRight: 0,
    cropTop: 0,
    cropBottom: 0,
    edgeRefinement: 0.58,
    edgeFeather: 2.4,
    shadowEnabled: true,
    shadowOpacity: 0.65,
    shadowBlur: 18,
    outlineEnabled: false,
    outlineColor: '#FFFFFF',
    outlineWidth: 2,
    quality: 'balanced',
    ...overrides,
  };
}

export function createDefaultSpeakers(count = 2): PodcastSpeaker[] {
  if (count <= 1) {
    return [
      {
        id: 'spk_1',
        label: 'Speaker 1',
        role: 'Host',
        accentColor: PODCAST_SPEAKER_COLORS[0],
        regionX: 0.5,
        regionY: 0.36,
        regionZoom: 1.35,
        cutout: createDefaultSpeakerCutout(),
      },
    ];
  }
  return [
    {
      id: 'spk_1',
      label: 'Speaker 1',
      role: 'Host',
      accentColor: PODCAST_SPEAKER_COLORS[0],
      regionX: 0.28,
      regionY: 0.36,
      regionZoom: 1.55,
      cutout: createDefaultSpeakerCutout(),
    },
    {
      id: 'spk_2',
      label: 'Speaker 2',
      role: 'Guest',
      accentColor: PODCAST_SPEAKER_COLORS[1],
      regionX: 0.72,
      regionY: 0.36,
      regionZoom: 1.55,
      cutout: createDefaultSpeakerCutout(),
    },
  ];
}

export function createDefaultPodcastSubtitles(
  overrides: Partial<PodcastSubtitleConfig> = {}
): PodcastSubtitleConfig {
  return {
    enabled: true,
    fontFamily: 'Noto Sans',
    fontSize: 56,
    fontWeight: 'extrabold',
    bold: true,
    letterSpacing: 0.03,
    lineSpacing: 1.12,
    uppercase: true,
    mainTextColor: '#FFFFFF',
    activeWordColor: '#FACC15',
    secondaryHighlightColor: '#22C55E',
    dynamicWordColors: false,
    cinematicGlowMix: false,
    newColorGlowMix: false,
    colorSeed: 1,
    karaokeEnabled: true,
    highlightSpeed: 1.0,
    timingOffsetSec: 0,
    highlightAnimation: 'karaoke-color',
    verticalPosPct: 79,
    horizontalAlign: 'center',
    maxWidthPct: 86,
    safeMarginPx: 64,
    maxLines: 2,
    shadowEnabled: true,
    shadowColor: '#000000',
    shadowOpacity: 0.92,
    shadowBlur: 14,
    strokeEnabled: true,
    strokeColor: '#000000',
    strokeWidth: 4.5,
    glowEnabled: false,
    glowColor: '#FACC15',
    glowIntensity: 0.95,
    backgroundOpacity: 0,
    backgroundColor: '#000000',
    ...overrides,
  };
}

export function createDefaultPodcastWatermark(
  overrides: Partial<PodcastWatermarkConfig> = {}
): PodcastWatermarkConfig {
  return {
    enabled: true,
    podcastName: 'THE PODCAST',
    watermarkText: '',
    socialHandle: '@podcastclips',
    logoDataUrl: undefined,
    color: '#FFFFFF',
    size: 1.0,
    opacity: 0.68,
    position: 'below-subtitles',
    ...overrides,
  };
}

export interface PodcastAutoStylePreset {
  id: PodcastAutoStyleId;
  label: string;
  tagline: string;
  removeSilenceDefault: boolean;
  autoBrollDefault: boolean;
  autoSfxDefault: boolean;
  bgmDefault: boolean;
}

export const PODCAST_AUTO_EDIT_STYLES: PodcastAutoStylePreset[] = [
  {
    id: 'viral-interview',
    label: 'Viral Interview',
    tagline: 'Punchy word glow, face zoom, voice clarity & auto B-roll',
    removeSilenceDefault: true,
    autoBrollDefault: true,
    autoSfxDefault: true,
    bgmDefault: false,
  },
  {
    id: 'dynamic-debate',
    label: 'Dynamic Debate',
    tagline: 'Fast speaker switches, emphasis punch-ins, ducked beat & SFX',
    removeSilenceDefault: true,
    autoBrollDefault: true,
    autoSfxDefault: true,
    bgmDefault: true,
  },
  {
    id: 'cinematic-glow',
    label: 'Cinematic Glow',
    tagline: '3-style neon glow captions, dark studio grade & soft ambient BGM',
    removeSilenceDefault: false,
    autoBrollDefault: true,
    autoSfxDefault: false,
    bgmDefault: true,
  },
  {
    id: 'clean-doc',
    label: 'Clean Documentary',
    tagline: 'Broadcast voice polish, clean karaoke & smooth crossfades',
    removeSilenceDefault: true,
    autoBrollDefault: true,
    autoSfxDefault: false,
    bgmDefault: false,
  },
];

export function createDefaultPodcastFx(
  overrides: Partial<PodcastFxTrackConfig> = {}
): PodcastFxTrackConfig {
  return {
    backgroundColor: '#000000',
    studioVignette: 0.35,
    cameraAutoEdit: true,
    audioGain: 1.0,
    audioMuted: false,
    noiseReduction: 0.45,
    voiceEnhance: true,
    autoLevel: true,
    removeSilence: false,
    silenceThresholdDb: -32,
    minSilenceSec: 0.55,
    backgroundMusicEnabled: false,
    backgroundMusicTrack: 'none',
    backgroundMusicVolume: 0.22,
    bgmDucking: 0.72,
    sfxEnabled: false,
    sfxVolume: 0.85,
    sfxCues: [],
    colorGrade: 'none',
    sharpness: 15,
    ccBrightness: 0,
    ccContrast: 0,
    ccSaturation: 0,
    faceTrackingZoom: true,
    autoZoomIntensity: 0.12,
    ...overrides,
  };
}

export function applyAutoPodcastStyleToShort(
  short: PodcastShortProject,
  styleId: PodcastAutoStyleId
): PodcastShortProject {
  const baseFx = createDefaultPodcastFx(short.fx);
  const baseSubs = createDefaultPodcastSubtitles(short.subtitles);

  if (styleId === 'viral-interview') {
    return {
      ...short,
      autoStyleId: styleId,
      shots: short.shots.map((s, idx) => ({
        ...s,
        transition: idx === 0 ? 'cut' : idx % 3 === 0 ? 'zoom-in' : 'cut',
      })),
      subtitles: {
        ...baseSubs,
        newColorGlowMix: true,
        cinematicGlowMix: false,
        highlightAnimation: 'karaoke-pop',
        glowEnabled: true,
        glowIntensity: 0.9,
      },
      fx: {
        ...baseFx,
        studioVignette: 0.38,
        noiseReduction: 0.55,
        voiceEnhance: true,
        autoLevel: true,
        faceTrackingZoom: true,
        autoZoomIntensity: 0.15,
        colorGrade: 'studio-hd',
        sharpness: 28,
        sfxEnabled: (baseFx.sfxCues?.length ?? 0) > 0 || baseFx.sfxEnabled,
      },
    };
  }

  if (styleId === 'dynamic-debate') {
    return {
      ...short,
      autoStyleId: styleId,
      shots: short.shots.map((s, idx) => ({
        ...s,
        transition: idx % 2 === 1 ? 'zoom-in' : 'cut',
        transitionDuration: 0.18,
      })),
      subtitles: {
        ...baseSubs,
        newColorGlowMix: false,
        cinematicGlowMix: false,
        dynamicWordColors: true,
        highlightAnimation: 'karaoke-pop',
        fontFamily: 'Bebas Neue',
        fontSize: 62,
      },
      fx: {
        ...baseFx,
        studioVignette: 0.42,
        noiseReduction: 0.5,
        voiceEnhance: true,
        autoLevel: true,
        faceTrackingZoom: true,
        autoZoomIntensity: 0.2,
        colorGrade: 'high-contrast',
        sharpness: 35,
        backgroundMusicEnabled: true,
        backgroundMusicTrack: 'joyful-chess',
        backgroundMusicVolume: 0.2,
        bgmDucking: 0.82,
        sfxEnabled: true,
      },
    };
  }

  if (styleId === 'cinematic-glow') {
    return {
      ...short,
      autoStyleId: styleId,
      shots: short.shots.map((s, idx) => ({
        ...s,
        transition: idx === 0 ? 'cut' : 'crossfade',
        transitionDuration: 0.24,
      })),
      subtitles: {
        ...baseSubs,
        cinematicGlowMix: true,
        newColorGlowMix: false,
        glowEnabled: true,
        glowIntensity: 1.05,
        highlightAnimation: 'karaoke-glow',
      },
      fx: {
        ...baseFx,
        studioVignette: 0.55,
        noiseReduction: 0.5,
        voiceEnhance: true,
        autoLevel: true,
        faceTrackingZoom: true,
        autoZoomIntensity: 0.12,
        colorGrade: 'cinematic',
        sharpness: 20,
        backgroundMusicEnabled: true,
        backgroundMusicTrack: 'joyful-chess',
        backgroundMusicVolume: 0.22,
        bgmDucking: 0.78,
        sfxEnabled: false,
      },
    };
  }

  // 'clean-doc'
  return {
    ...short,
    autoStyleId: styleId,
    shots: short.shots.map((s, idx) => ({
      ...s,
      transition: idx === 0 ? 'cut' : 'crossfade',
      transitionDuration: 0.22,
    })),
    subtitles: {
      ...baseSubs,
      cinematicGlowMix: false,
      newColorGlowMix: false,
      dynamicWordColors: false,
      highlightAnimation: 'karaoke-color',
      fontFamily: 'Noto Sans',
      fontSize: 54,
      glowEnabled: false,
    },
    fx: {
      ...baseFx,
      studioVignette: 0.22,
      noiseReduction: 0.6,
      voiceEnhance: true,
      autoLevel: true,
      faceTrackingZoom: true,
      autoZoomIntensity: 0.08,
      colorGrade: 'none',
      sharpness: 18,
      backgroundMusicEnabled: false,
      backgroundMusicTrack: 'none',
      sfxEnabled: false,
    },
  };
}

export function computeFaceTrackingZoomMultiplier(params: {
  timeSec: number;
  shotStart: number;
  shotEnd: number;
  transition?: PodcastShotSegment['transition'];
  transitionDuration?: number;
  faceTrackingZoom?: boolean;
  autoZoomIntensity?: number;
}): number {
  const intensity = clampNum(params.autoZoomIntensity ?? 0.12, 0, 0.28);
  const shotDur = Math.max(0.2, params.shotEnd - params.shotStart);
  const elapsed = Math.max(0, params.timeSec - params.shotStart);
  const tNorm = clampNum(elapsed / shotDur, 0, 1);

  let zoom = 1.0;
  if (params.transition === 'zoom-in') {
    const trDur = Math.min(shotDur * 0.6, clampNum(params.transitionDuration ?? 0.22, 0.08, 0.7));
    const entryP = clampNum(elapsed / trDur, 0, 1);
    const eased = 1 - Math.pow(1 - entryP, 3);
    zoom = 1.0 + eased * Math.max(0.06, intensity * 0.9);
  }
  if (params.faceTrackingZoom) {
    // Smooth documentary push-in across speaking turn
    zoom = Math.max(zoom, 1.0 + tNorm * intensity * 0.72);
  }
  return Number(clampNum(zoom, 1.0, 1.32).toFixed(4));
}

export function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
}

export interface PodcastRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PodcastDrawInstruction {
  speakerId: string;
  srcRect: PodcastRect;
  dstRect: PodcastRect;
  cutout: PodcastSpeakerCutoutConfig;
}

function makeEven(n: number): number {
  const r = Math.round(n);
  return r % 2 === 0 ? r : r + 1;
}

/**
 * Computes exact source crop and destination rectangle in output space (e.g. 1080x1920)
 * for a single speaker close-up shot with face/upper-body centering and user crop/scale offsets.
 */
export function computeSingleSpeakerPlacement(params: {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  speaker: PodcastSpeaker;
  zoomMultiplier?: number;
}): PodcastDrawInstruction {
  const { srcW, srcH, outW, outH, speaker, zoomMultiplier = 1 } = params;
  const safeSrcW = Math.max(32, srcW);
  const safeSrcH = Math.max(32, srcH);
  const cutout = speaker.cutout;

  // Target portrait pane aspect inside 9:16
  const scale = clampNum(cutout.subjectScale, 0.55, 2.0) * zoomMultiplier;
  const targetW = clampNum(outW * 0.96 * scale, outW * 0.45, outW * 1.45);
  const targetH = clampNum(outH * 0.78 * scale, outH * 0.38, outH * 1.08);
  const dstAR = targetW / targetH;

  // Compute source crop preserving upper-body framing around (regionX, regionY)
  const zoom = clampNum(speaker.regionZoom, 1.0, 3.2);
  let cropH = safeSrcH / zoom;
  let cropW = cropH * dstAR;
  if (cropW > safeSrcW) {
    cropW = safeSrcW;
    cropH = cropW / dstAR;
  }
  if (cropH > safeSrcH) {
    cropH = safeSrcH;
    cropW = cropH * dstAR;
  }

  // Apply explicit crop trims
  const trimL = clampNum(cutout.cropLeft, 0, 0.35);
  const trimR = clampNum(cutout.cropRight, 0, 0.35);
  const trimT = clampNum(cutout.cropTop, 0, 0.35);
  const trimB = clampNum(cutout.cropBottom, 0, 0.35);

  const usableWFrac = Math.max(0.25, 1 - trimL - trimR);
  const usableHFrac = Math.max(0.25, 1 - trimT - trimB);

  const cx = clampNum(speaker.regionX, 0.08, 0.92) * safeSrcW;
  // Slightly bias vertical crop down from face center so shoulders & upper body stay framed
  const cy = clampNum(speaker.regionY + 0.1, 0.12, 0.88) * safeSrcH;

  const baseSx = clampNum(cx - cropW / 2, 0, Math.max(0, safeSrcW - cropW));
  const baseSy = clampNum(cy - cropH / 2, 0, Math.max(0, safeSrcH - cropH));

  const sx = baseSx + cropW * trimL;
  const sy = baseSy + cropH * trimT;
  const sw = Math.max(16, cropW * usableWFrac);
  const sh = Math.max(16, cropH * usableHFrac);

  const dstW = makeEven(targetW * usableWFrac);
  const dstH = makeEven(targetH * usableHFrac);
  const centerX = outW * 0.5 + cutout.subjectOffsetX * outW;
  const centerY = outH * 0.45 + cutout.subjectOffsetY * outH;
  const dx = Math.round(centerX - dstW / 2);
  const dy = Math.round(centerY - dstH / 2);

  return {
    speakerId: speaker.id,
    srcRect: { x: sx, y: sy, w: sw, h: sh },
    dstRect: { x: dx, y: dy, w: dstW, h: dstH },
    cutout,
  };
}

/**
 * Computes two non-overlapping speaker placements (stacked vertical or side-by-side)
 * preserving natural proportions over the cinematic black background.
 */
export function computeTwoSpeakerPlacements(params: {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  speaker1: PodcastSpeaker;
  speaker2: PodcastSpeaker;
  layout?: 'stacked' | 'side-by-side';
}): PodcastDrawInstruction[] {
  const { srcW, srcH, outW, outH, speaker1, speaker2, layout = 'stacked' } = params;
  const safeSrcW = Math.max(32, srcW);
  const safeSrcH = Math.max(32, srcH);

  const slots: Array<{
    speaker: PodcastSpeaker;
    box: PodcastRect;
  }> =
    layout === 'side-by-side'
      ? [
          {
            speaker: speaker1,
            box: {
              x: Math.round(outW * 0.03),
              y: Math.round(outH * 0.14),
              w: makeEven(outW * 0.455),
              h: makeEven(outH * 0.58),
            },
          },
          {
            speaker: speaker2,
            box: {
              x: Math.round(outW * 0.515),
              y: Math.round(outH * 0.14),
              w: makeEven(outW * 0.455),
              h: makeEven(outH * 0.58),
            },
          },
        ]
      : [
          {
            speaker: speaker1,
            box: {
              x: Math.round(outW * 0.06),
              y: Math.round(outH * 0.05),
              w: makeEven(outW * 0.88),
              h: makeEven(outH * 0.355),
            },
          },
          {
            speaker: speaker2,
            box: {
              x: Math.round(outW * 0.06),
              y: Math.round(outH * 0.42),
              w: makeEven(outW * 0.88),
              h: makeEven(outH * 0.355),
            },
          },
        ];

  return slots.map(({ speaker, box }) => {
    const cutout = speaker.cutout;
    const scale = clampNum(cutout.subjectScale, 0.7, 1.45);
    const slotAR = box.w / box.h;
    const zoom = clampNum(speaker.regionZoom, 1.15, 2.8);
    let cropH = safeSrcH / zoom;
    let cropW = cropH * slotAR;
    if (cropW > safeSrcW) {
      cropW = safeSrcW;
      cropH = cropW / slotAR;
    }

    const trimL = clampNum(cutout.cropLeft, 0, 0.3);
    const trimR = clampNum(cutout.cropRight, 0, 0.3);
    const trimT = clampNum(cutout.cropTop, 0, 0.3);
    const trimB = clampNum(cutout.cropBottom, 0, 0.3);
    const uw = Math.max(0.3, 1 - trimL - trimR);
    const uh = Math.max(0.3, 1 - trimT - trimB);

    const cx = clampNum(speaker.regionX, 0.08, 0.92) * safeSrcW;
    const cy = clampNum(speaker.regionY + 0.08, 0.12, 0.88) * safeSrcH;
    const bx = clampNum(cx - cropW / 2, 0, Math.max(0, safeSrcW - cropW));
    const by = clampNum(cy - cropH / 2, 0, Math.max(0, safeSrcH - cropH));

    const dw = makeEven(box.w * scale * uw);
    const dh = makeEven(box.h * scale * uh);
    const dx = Math.round(box.x + (box.w - dw) / 2 + cutout.subjectOffsetX * box.w * 0.5);
    const dy = Math.round(box.y + (box.h - dh) / 2 + cutout.subjectOffsetY * box.h * 0.5);

    return {
      speakerId: speaker.id,
      srcRect: {
        x: bx + cropW * trimL,
        y: by + cropH * trimT,
        w: Math.max(16, cropW * uw),
        h: Math.max(16, cropH * uh),
      },
      dstRect: { x: dx, y: dy, w: dw, h: dh },
      cutout,
    };
  });
}

export function computeFullFramePlacement(params: {
  srcW: number;
  srcH: number;
  outW: number;
  outH: number;
  fitMode?: 'contain' | 'cover';
}): { srcRect: PodcastRect; dstRect: PodcastRect } {
  const { srcW, srcH, outW, outH, fitMode = 'contain' } = params;
  const safeSrcW = Math.max(32, srcW);
  const safeSrcH = Math.max(32, srcH);
  const srcAR = safeSrcW / safeSrcH;
  const outAR = outW / outH;

  if (fitMode === 'cover') {
    const sw = srcAR > outAR ? safeSrcH * outAR : safeSrcW;
    const sh = srcAR > outAR ? safeSrcH : safeSrcW / outAR;
    return {
      srcRect: {
        x: (safeSrcW - sw) / 2,
        y: (safeSrcH - sh) / 2,
        w: sw,
        h: sh,
      },
      dstRect: { x: 0, y: 0, w: outW, h: outH },
    };
  }

  const dw = srcAR > outAR ? outW : makeEven(outH * srcAR);
  const dh = srcAR > outAR ? makeEven(outW / srcAR) : outH;
  return {
    srcRect: { x: 0, y: 0, w: safeSrcW, h: safeSrcH },
    dstRect: {
      x: Math.round((outW - dw) / 2),
      y: Math.round((outH - dh) / 2),
      w: dw,
      h: dh,
    },
  };
}

/**
 * Generates clean non-overlapping camera shot segments across [clipStart, clipEnd]
 * following speaker dialogue turns, adding periodic two-speaker reaction beats when >=2 speakers exist.
 */
export function buildAutoCameraShots(params: {
  clipStart: number;
  clipEnd: number;
  dialogue: PodcastDialogueTurn[];
  speakers: PodcastSpeaker[];
  autoEdit?: boolean;
}): PodcastShotSegment[] {
  const { clipStart, clipEnd, dialogue, speakers, autoEdit = true } = params;
  const s1 = speakers[0]?.id || 'spk_1';
  const s2 = speakers[1]?.id;

  const inRange = dialogue
    .filter((d) => d.end > clipStart + 0.05 && d.start < clipEnd - 0.05)
    .map((d) => ({
      ...d,
      start: Math.max(clipStart, d.start),
      end: Math.min(clipEnd, d.end),
    }))
    .sort((a, b) => a.start - b.start);

  if (!autoEdit || inRange.length === 0) {
    return [
      {
        id: `shot_1_${Math.round(clipStart * 10)}`,
        start: Number(clipStart.toFixed(2)),
        end: Number(clipEnd.toFixed(2)),
        shotType: s2 && !autoEdit ? 'two-speaker' : 'single-closeup',
        primarySpeakerId: s1,
        secondarySpeakerId: s2,
        transition: 'cut',
        transitionDuration: 0.16,
        twoPersonLayout: 'stacked',
      },
    ];
  }

  // Merge adjacent turns by the same speaker if gap <= 0.45s so cuts aren't frantic
  const merged: Array<{ speakerId: string; start: number; end: number }> = [];
  for (const turn of inRange) {
    const prev = merged[merged.length - 1];
    if (prev && prev.speakerId === turn.speakerId && turn.start - prev.end <= 0.45) {
      prev.end = Math.max(prev.end, turn.end);
    } else {
      merged.push({ speakerId: turn.speakerId, start: turn.start, end: turn.end });
    }
  }

  // Ensure continuous timeline coverage [clipStart, clipEnd] with zero black gaps
  if (merged.length > 0) {
    merged[0].start = clipStart;
    for (let i = 0; i < merged.length - 1; i++) {
      const mid = (merged[i].end + merged[i + 1].start) / 2;
      merged[i].end = mid;
      merged[i + 1].start = mid;
    }
    merged[merged.length - 1].end = clipEnd;
  }

  const shots: PodcastShotSegment[] = [];
  merged.forEach((m, idx) => {
    const dur = m.end - m.start;
    const otherSpeaker = speakers.find((sp) => sp.id !== m.speakerId)?.id;
    // Insert a natural two-speaker split reaction beat at the tail of long (>7.5s) monologues
    if (s2 && otherSpeaker && dur >= 7.5) {
      const splitPoint = Number((m.end - 2.6).toFixed(2));
      shots.push({
        id: `shot_${idx}_a`,
        start: Number(m.start.toFixed(2)),
        end: splitPoint,
        shotType: 'single-closeup',
        primarySpeakerId: m.speakerId,
        secondarySpeakerId: otherSpeaker,
        transition: idx === 0 ? 'cut' : 'crossfade',
        transitionDuration: 0.14,
        twoPersonLayout: 'stacked',
      });
      shots.push({
        id: `shot_${idx}_b`,
        start: splitPoint,
        end: Number(m.end.toFixed(2)),
        shotType: 'two-speaker',
        primarySpeakerId: m.speakerId,
        secondarySpeakerId: otherSpeaker,
        transition: 'crossfade',
        transitionDuration: 0.18,
        twoPersonLayout: 'stacked',
      });
    } else {
      shots.push({
        id: `shot_${idx}`,
        start: Number(m.start.toFixed(2)),
        end: Number(m.end.toFixed(2)),
        shotType: 'single-closeup',
        primarySpeakerId: m.speakerId,
        secondarySpeakerId: otherSpeaker,
        transition: idx === 0 ? 'cut' : 'crossfade',
        transitionDuration: 0.12,
        twoPersonLayout: 'stacked',
      });
    }
  });

  return shots;
}

export interface PodcastKaraokeWordState {
  text: string;
  start: number;
  end: number;
  isActive: boolean;
  isSpoken: boolean;
  highlightHex: string;
  scale: number;
}

export interface PodcastKaraokeLineState {
  words: PodcastKaraokeWordState[];
}

export interface PodcastKaraokeFrame {
  turnId: string;
  speakerId: string;
  lines: PodcastKaraokeLineState[];
  cinematicGlowCfg?: ResolvedCinematicGlowConfig;
}

export function resolveTurnWordTimings(turn: PodcastDialogueTurn): CaptionWord[] {
  if (Array.isArray(turn.words) && turn.words.length > 0) {
    return turn.words;
  }
  const tokens = turn.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const weights = tokens.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, '').length) + 1.5);
  const totalW = weights.reduce((a, b) => a + b, 0);
  const span = Math.max(0.2, turn.end - turn.start);
  let cursor = turn.start;
  return tokens.map((word, idx) => {
    const dur = (weights[idx] / totalW) * span;
    const s = cursor;
    const e = idx === tokens.length - 1 ? turn.end : Math.min(turn.end, s + dur);
    cursor = e;
    return { word, start: Number(s.toFixed(3)), end: Number(e.toFixed(3)) };
  });
}

/**
 * Splits a dialogue turn into compact 1-2 line karaoke chunks (max ~4-6 words per visual beat)
 * and computes exact real-time word-by-word highlight state at `timeSec`.
 */
export function evaluatePodcastKaraokeAtTime(params: {
  dialogue: PodcastDialogueTurn[];
  timeSec: number;
  cfg: PodcastSubtitleConfig;
}): PodcastKaraokeFrame | null {
  const { dialogue, timeSec, cfg } = params;
  if (!cfg.enabled || dialogue.length === 0) return null;

  const evalTime = timeSec - cfg.timingOffsetSec;
  const activeTurn = dialogue.find((t) => evalTime >= t.start && evalTime <= t.end + 0.08);
  if (!activeTurn) return null;

  const allWords = resolveTurnWordTimings(activeTurn);
  if (allWords.length === 0) return null;

  // Group turn words into short scannable phrases (4-6 words or max ~28 chars) so subtitles stay 1-2 compact lines
  const phrases: CaptionWord[][] = [];
  let bucket: CaptionWord[] = [];
  let charCount = 0;
  for (const w of allWords) {
    const projectedChars = charCount + (bucket.length > 0 ? 1 : 0) + w.word.length;
    if (bucket.length > 0 && (bucket.length >= (cfg.maxLines === 1 ? 3 : 6) || projectedChars > (cfg.maxLines === 1 ? 18 : 34))) {
      phrases.push(bucket);
      bucket = [w];
      charCount = w.word.length;
    } else {
      bucket.push(w);
      charCount = projectedChars;
    }
  }
  if (bucket.length > 0) phrases.push(bucket);

  // Pick the phrase active at evalTime
  let activePhraseIdx = 0;
  let activePhrase = phrases[0];
  for (let i = 0; i < phrases.length; i++) {
    const p = phrases[i];
    const pStart = p[0].start;
    const nextStart = phrases[i + 1]?.[0]?.start ?? p[p.length - 1].end + 0.12;
    if (evalTime >= pStart && evalTime < nextStart) {
      activePhrase = p;
      activePhraseIdx = i;
      break;
    }
    if (evalTime >= pStart) {
      activePhrase = p;
      activePhraseIdx = i;
    }
  }

  // Split activePhrase into 1 or 2 balanced lines
  const linesWords: CaptionWord[][] =
    cfg.maxLines === 2 && activePhrase.length >= 4
      ? (() => {
          const mid = Math.ceil(activePhrase.length / 2);
          return [activePhrase.slice(0, mid), activePhrase.slice(mid)];
        })()
      : [activePhrase];

  const speed = clampNum(cfg.highlightSpeed, 0.5, 2.0);
  const emphasisLower = activeTurn.emphasisWord?.trim().toLowerCase();

  // Pick one active word cleanly matching exact audio timestamp
  let activeWordFlatIdx = -1;
  for (let i = 0; i < activePhrase.length; i++) {
    const w = activePhrase[i];
    const dur = Math.max(0.05, w.end - w.start);
    const effEnd = w.start + dur / speed;
    if (evalTime >= w.start && evalTime <= effEnd + 0.04) {
      activeWordFlatIdx = i;
      break;
    }
  }
  if (activeWordFlatIdx === -1 && activePhrase.length > 0) {
    for (let i = activePhrase.length - 1; i >= 0; i--) {
      if (evalTime >= activePhrase[i].start) {
        activeWordFlatIdx = i;
        break;
      }
    }
    if (activeWordFlatIdx === -1) activeWordFlatIdx = 0;
  }

  const turnIdx = Math.max(0, dialogue.findIndex((d) => d.id === activeTurn.id));
  const phraseOrder = turnIdx * 3 + activePhraseIdx;
  const seed = Math.max(0, Math.floor(Number(cfg.colorSeed || 0)));

  const cgBeatCfg = cfg.newColorGlowMix
    ? resolveCinematicGlowBeatConfig(
        {
          presetId: 'new-color-combos',
          dynamicTextColors: true,
          colorSeed: seed || 1,
          uppercase: cfg.uppercase,
        },
        phraseOrder
      )
    : cfg.cinematicGlowMix
    ? resolveCinematicGlowBeatConfig(
        {
          presetId: 'mix-all',
          dynamicTextColors: true,
          colorSeed: seed || 1,
          uppercase: cfg.uppercase,
        },
        phraseOrder
      )
    : undefined;

  const dynamicCyclePalette = [
    '#FDE047',
    '#22D3EE',
    '#86EFAC',
    '#FF6B6B',
    '#FFA94D',
  ];
  const dynamicMainPalette = [
    '#FFFFFF',
  ];
  const coprimeSteps = [1, 2, 3, 4];
  const dynStep = coprimeSteps[seed % coprimeSteps.length];
  const dynIdx = (seed + phraseOrder * dynStep) % dynamicCyclePalette.length;
  const effActiveColor = cgBeatCfg
    ? cgBeatCfg.line2Color
    : cfg.dynamicWordColors
    ? dynamicCyclePalette[dynIdx]
    : cfg.activeWordColor;
  const effSecondaryColor = cgBeatCfg
    ? cgBeatCfg.line1Color
    : cfg.dynamicWordColors
    ? dynamicCyclePalette[(dynIdx + 3) % dynamicCyclePalette.length]
    : cfg.secondaryHighlightColor;
  const effMainColor = cgBeatCfg
    ? cgBeatCfg.line1Color
    : cfg.dynamicWordColors
    ? dynamicMainPalette[(seed + phraseOrder) % dynamicMainPalette.length]
    : cfg.mainTextColor;

  let runningIdx = 0;
  const lines: PodcastKaraokeLineState[] = linesWords.map((lineArr, lineIdx) => ({
    words: lineArr.map((w) => {
      const idx = runningIdx++;
      const display = (cgBeatCfg ? cgBeatCfg.uppercase : cfg.uppercase)
        ? w.word.toUpperCase()
        : w.word;
      const isAct = cfg.karaokeEnabled && idx === activeWordFlatIdx;
      const isSpoken = cfg.karaokeEnabled && evalTime >= w.start;
      const cleanToken = w.word.replace(/[^a-z0-9']/gi, '').toLowerCase();
      const isEmphasis = Boolean(emphasisLower && cleanToken === emphasisLower);
      const lineBaseHex = cgBeatCfg
        ? lineIdx === 0
          ? cgBeatCfg.line1Color
          : cgBeatCfg.line2Color
        : effMainColor;
      const highlightHex = cgBeatCfg
        ? lineBaseHex
        : isAct
        ? effActiveColor
        : isEmphasis && cfg.karaokeEnabled && isSpoken
        ? effSecondaryColor
        : effMainColor;
      const scale =
        isAct && (cfg.highlightAnimation === 'karaoke-pop' || Boolean(cgBeatCfg))
          ? 1.07
          : isAct && cfg.highlightAnimation === 'karaoke-glow'
          ? 1.03
          : 1.0;

      return {
        text: display,
        start: w.start,
        end: w.end,
        isActive: isAct,
        isSpoken,
        highlightHex,
        scale,
      };
    }),
  }));

  return {
    turnId: activeTurn.id,
    speakerId: activeTurn.speakerId,
    lines,
    cinematicGlowCfg: cgBeatCfg,
  };
}

export function findActiveBrollAtTime(
  broll: PodcastBrollItem[],
  timeSec: number
): { item: PodcastBrollItem; alpha: number } | null {
  for (const item of broll) {
    if (!item.enabled || !item.mediaUrl) continue;
    if (timeSec >= item.start && timeSec <= item.end) {
      const td = clampNum(item.transitionDuration ?? 0.25, 0.02, Math.max(0.05, (item.end - item.start) / 2.5));
      const inAlpha = clampNum((timeSec - item.start) / td, 0, 1);
      const outAlpha = clampNum((item.end - timeSec) / td, 0, 1);
      return { item, alpha: Math.min(inAlpha, outAlpha) };
    }
  }
  return null;
}

export function findActiveShotAtTime(
  shots: PodcastShotSegment[],
  timeSec: number
): PodcastShotSegment | null {
  if (shots.length === 0) return null;
  const exact = shots.find((s) => timeSec >= s.start && timeSec <= s.end);
  if (exact) return exact;
  if (timeSec < shots[0].start) return shots[0];
  return shots[shots.length - 1];
}

export interface SentenceBoundaryTurn {
  start: number;
  end: number;
  text: string;
  speakerId?: string;
  words?: Array<{ word: string; start: number; end: number }>;
}

interface ResolvedSentenceUnit {
  start: number;
  end: number;
  text: string;
  speakerId?: string;
  endsSentence: boolean;
}

const TERMINAL_SENTENCE_RE = /[.!?।…]["'”’)\]]*$/;

function extractSentenceUnits(turns: SentenceBoundaryTurn[]): ResolvedSentenceUnit[] {
  const sorted = [...turns]
    .filter((t) => Number.isFinite(t.start) && Number.isFinite(t.end) && t.end > t.start)
    .sort((a, b) => a.start - b.start);
  if (sorted.length === 0) return [];

  const rawUnits: Array<{ start: number; end: number; text: string; speakerId?: string }> = [];

  for (const turn of sorted) {
    const words = Array.isArray(turn.words)
      ? turn.words.filter((w) => w && typeof w.word === 'string' && w.word.trim().length > 0)
      : [];

    if (words.length > 0) {
      let bufWords: Array<{ word: string; start: number; end: number }> = [];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const prev = bufWords[bufWords.length - 1];
        if (prev && w.start - prev.end >= 0.55 && bufWords.length >= 2) {
          rawUnits.push({
            start: bufWords[0].start,
            end: bufWords[bufWords.length - 1].end,
            text: bufWords.map((bw) => bw.word.trim()).join(' '),
            speakerId: turn.speakerId,
          });
          bufWords = [];
        }
        bufWords.push(w);
        if (TERMINAL_SENTENCE_RE.test(w.word.trim())) {
          rawUnits.push({
            start: bufWords[0].start,
            end: bufWords[bufWords.length - 1].end,
            text: bufWords.map((bw) => bw.word.trim()).join(' '),
            speakerId: turn.speakerId,
          });
          bufWords = [];
        }
      }
      if (bufWords.length > 0) {
        rawUnits.push({
          start: bufWords[0].start,
          end: bufWords[bufWords.length - 1].end,
          text: bufWords.map((bw) => bw.word.trim()).join(' '),
          speakerId: turn.speakerId,
        });
      }
      continue;
    }

    const txt = String(turn.text || '').trim();
    const parts = txt
      .split(/(?<=[.!?।…]["'”’)\]]*)\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length <= 1) {
      rawUnits.push({
        start: turn.start,
        end: turn.end,
        text: txt,
        speakerId: turn.speakerId,
      });
    } else {
      const totalChars = Math.max(
        1,
        parts.reduce((acc, p) => acc + p.length, 0)
      );
      let cursor = turn.start;
      const span = turn.end - turn.start;
      for (let idx = 0; idx < parts.length; idx++) {
        const p = parts[idx];
        const share = (p.length / totalChars) * span;
        const nextEnd = idx === parts.length - 1 ? turn.end : Math.min(turn.end, cursor + share);
        rawUnits.push({
          start: cursor,
          end: Math.max(cursor + 0.15, nextEnd),
          text: p,
          speakerId: turn.speakerId,
        });
        cursor = nextEnd;
      }
    }
  }

  const hasAnyTerminalPunct = rawUnits.some((u) => TERMINAL_SENTENCE_RE.test(u.text.trim()));

  return rawUnits.map((u, idx) => {
    const next = rawUnits[idx + 1];
    const hasPunct = TERMINAL_SENTENCE_RE.test(u.text.trim());
    const speakerSwitches = Boolean(
      next && u.speakerId && next.speakerId && u.speakerId !== next.speakerId
    );
    const hasPauseAfter = !next || next.start - u.end >= (hasAnyTerminalPunct ? 0.48 : 0.24);
    const endsSentence = hasPunct || speakerSwitches || hasPauseAfter || idx === rawUnits.length - 1;
    return {
      ...u,
      endsSentence,
    };
  });
}

/**
 * Aligns clip start & end cleanly onto complete sentence boundaries and natural
 * acoustic pause gaps so clips never start or end mid-sentence.
 */
export function snapClipToCompleteBoundaries(params: {
  rawStart: number;
  rawEnd: number;
  totalDuration: number;
  turns: SentenceBoundaryTurn[];
  speechWindows?: Array<{ start: number; end: number }>;
  minDuration?: number;
  maxDuration?: number;
}): { startTime: number; endTime: number } {
  const totalDur = Math.max(1, Number(params.totalDuration) || 1);
  const minDur = clampNum(params.minDuration ?? 4, 1.5, totalDur);
  const maxDur = params.maxDuration && params.maxDuration > 0 ? Math.max(minDur, params.maxDuration) : 0;

  let rawStart = clampNum(Number(params.rawStart) || 0, 0, Math.max(0, totalDur - Math.min(2, totalDur)));
  let rawEnd = clampNum(Number(params.rawEnd) || Math.min(totalDur, rawStart + minDur), Math.min(totalDur, rawStart + 1.5), totalDur);

  const units = extractSentenceUnits(params.turns);
  const sortedSpeech = [...(params.speechWindows || [])]
    .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start)
    .sort((a, b) => a.start - b.start);

  // 1. Align start cleanly onto sentence/clause opening
  let startIdx = -1;
  if (units.length > 0) {
    const insideIdx = units.findIndex((u) => rawStart >= u.start - 0.15 && rawStart <= u.end + 0.15);
    if (insideIdx !== -1) {
      const u = units[insideIdx];
      if (rawStart > u.start + 0.22 && rawStart < u.end - 0.12) {
        const nextU = units[insideIdx + 1];
        if (
          rawStart - u.start > 3.5 &&
          nextU &&
          nextU.start - rawStart <= 4.0 &&
          rawEnd - nextU.start >= Math.max(4, minDur * 0.75)
        ) {
          startIdx = insideIdx + 1;
        } else {
          startIdx = insideIdx;
        }
      } else {
        startIdx = insideIdx;
      }
    } else {
      const nextAfter = units.findIndex((u) => u.start >= rawStart);
      if (nextAfter !== -1 && units[nextAfter].start - rawStart <= 4.0) {
        startIdx = nextAfter;
      } else if (nextAfter > 0) {
        startIdx = nextAfter - 1;
      } else {
        startIdx = units.length - 1;
      }
    }

    // Walk back slightly if startIdx begins mid-sentence right after an unpunctuated clause
    let stepsBack = 0;
    while (
      startIdx > 0 &&
      stepsBack < 2 &&
      !units[startIdx - 1].endsSentence &&
      units[startIdx].start - units[startIdx - 1].end < 0.35 &&
      units[startIdx].start - units[startIdx - 1].start <= 4.5
    ) {
      startIdx -= 1;
      stepsBack += 1;
    }

    const startUnit = units[startIdx];
    const prevUnit = startIdx > 0 ? units[startIdx - 1] : null;
    let candidateStart = Math.max(0, startUnit.start - 0.12);
    if (prevUnit) {
      candidateStart = Math.max(prevUnit.end + 0.04, candidateStart);
    }

    // Check acoustic window so we never clip a soft breath/consonant right at opening
    if (sortedSpeech.length > 0) {
      const sw = sortedSpeech.find(
        (w) => startUnit.start >= w.start - 0.05 && startUnit.start <= w.end
      );
      if (sw && startUnit.start - sw.start <= 0.45) {
        const swPadStart = Math.max(0, sw.start - 0.1);
        candidateStart = prevUnit
          ? Math.max(prevUnit.end + 0.04, swPadStart)
          : swPadStart;
      }
    }
    rawStart = clampNum(candidateStart, 0, Math.max(0, totalDur - 1.5));
  } else if (sortedSpeech.length > 0) {
    const insideSwIdx = sortedSpeech.findIndex(
      (w) => rawStart >= w.start - 0.12 && rawStart <= w.end + 0.12
    );
    if (insideSwIdx !== -1) {
      const w = sortedSpeech[insideSwIdx];
      const nextW = sortedSpeech[insideSwIdx + 1];
      if (rawStart > w.start + 0.25 && rawStart - w.start > 4.0 && nextW && nextW.start - rawStart <= 4.0) {
        rawStart = Math.max(w.end + 0.04, nextW.start - 0.1);
      } else {
        const prevW = insideSwIdx > 0 ? sortedSpeech[insideSwIdx - 1] : null;
        rawStart = prevW
          ? Math.max(prevW.end + 0.04, w.start - 0.1)
          : Math.max(0, w.start - 0.1);
      }
    } else {
      const nextW = sortedSpeech.find((w) => w.start >= rawStart && w.start - rawStart <= 4.0);
      if (nextW) {
        rawStart = Math.max(0, nextW.start - 0.1);
      }
    }
  }

  // 2. Align end strictly onto a complete sentence ending + natural trailing pause
  const maxAllowedEnd = maxDur > 0 ? Math.min(totalDur, rawStart + maxDur) : totalDur;
  const maxGraceEnd = maxDur > 0 ? Math.min(totalDur, rawStart + maxDur + 4.5) : totalDur;

  if (units.length > 0) {
    let endIdx = -1;
    for (let i = units.length - 1; i >= 0; i--) {
      if (units[i].start < rawEnd - 0.08) {
        endIdx = i;
        break;
      }
    }
    if (endIdx < Math.max(0, startIdx)) {
      endIdx = Math.max(0, startIdx);
    }

    const activeUnit = units[endIdx];
    const cutsInsideUnit = rawEnd < activeUnit.end - 0.06;
    const needsCompletion = cutsInsideUnit || !activeUnit.endsSentence;

    let chosenIdx = endIdx;
    if (needsCompletion) {
      let fwdIdx = -1;
      for (let i = endIdx; i < units.length; i++) {
        if (units[i].end - rawEnd > 14) break;
        if (units[i].end > maxGraceEnd && i > endIdx) break;
        if (units[i].endsSentence) {
          fwdIdx = i;
          break;
        }
      }

      let backIdx = -1;
      for (let i = endIdx; i >= Math.max(0, startIdx); i--) {
        if (units[i].endsSentence && units[i].end - rawStart >= Math.max(4, minDur * 0.8)) {
          backIdx = i;
          break;
        }
      }

      if (
        fwdIdx !== -1 &&
        units[fwdIdx].end - rawEnd <= 11 &&
        units[fwdIdx].end <= maxGraceEnd
      ) {
        chosenIdx = fwdIdx;
      } else if (
        backIdx !== -1 &&
        (rawEnd - units[backIdx].end <= 11 || activeUnit.end - rawEnd > 6 || activeUnit.end > maxGraceEnd)
      ) {
        chosenIdx = backIdx;
      } else if (fwdIdx !== -1 && units[fwdIdx].end <= maxGraceEnd) {
        chosenIdx = fwdIdx;
      } else if (activeUnit.end <= maxGraceEnd) {
        chosenIdx = endIdx;
      } else if (backIdx !== -1) {
        chosenIdx = backIdx;
      }
    }

    const chosenUnit = units[chosenIdx];
    const nextAfterEnd = units[chosenIdx + 1];
    let sentenceEnd = chosenUnit.end;

    // Preserve trailing breath/acoustic tail if speech window extends briefly past last timestamped word
    if (sortedSpeech.length > 0) {
      const sw = sortedSpeech.find(
        (w) => sentenceEnd >= w.start - 0.15 && sentenceEnd <= w.end + 0.15
      );
      if (sw && sw.end > sentenceEnd && sw.end - sentenceEnd <= 1.2) {
        const upperLimit = nextAfterEnd ? nextAfterEnd.start - 0.05 : totalDur;
        sentenceEnd = Math.min(sw.end, upperLimit);
      }
    }

    const trailingCap = nextAfterEnd
      ? Math.max(sentenceEnd + 0.04, nextAfterEnd.start - 0.05)
      : totalDur;
    rawEnd = Math.min(totalDur, trailingCap, sentenceEnd + 0.30);
  } else if (sortedSpeech.length > 0) {
    const insideIdx = sortedSpeech.findIndex(
      (w) => rawEnd >= w.start + 0.12 && rawEnd <= w.end - 0.05
    );
    if (insideIdx !== -1) {
      const w = sortedSpeech[insideIdx];
      const nextW = sortedSpeech[insideIdx + 1];
      if (w.end - rawEnd <= 8.5 && w.end <= maxGraceEnd) {
        const cap = nextW ? Math.max(w.end + 0.04, nextW.start - 0.05) : totalDur;
        rawEnd = Math.min(totalDur, cap, w.end + 0.25);
      } else if (insideIdx > 0) {
        const prevW = sortedSpeech[insideIdx - 1];
        if (prevW.end - rawStart >= Math.max(4, minDur * 0.75)) {
          rawEnd = Math.min(totalDur, w.start - 0.05, prevW.end + 0.25);
        }
      }
    } else {
      let lastEndedIdx = -1;
      for (let i = sortedSpeech.length - 1; i >= 0; i--) {
        if (sortedSpeech[i].end <= rawEnd + 0.15) {
          lastEndedIdx = i;
          break;
        }
      }
      if (lastEndedIdx !== -1) {
        const w = sortedSpeech[lastEndedIdx];
        const nextW = sortedSpeech[lastEndedIdx + 1];
        const cap = nextW ? Math.max(w.end + 0.04, nextW.start - 0.05) : totalDur;
        rawEnd = Math.min(totalDur, cap, w.end + 0.25);
      }
    }
  }

  // Respect strict maxDur only if it doesn't shorten below valid minimum
  if (maxDur > 0 && rawEnd - rawStart > maxDur + 4.5 && maxAllowedEnd > rawStart + minDur) {
    rawEnd = maxAllowedEnd;
  }

  if (rawEnd <= rawStart + 1.5) {
    rawEnd = Math.min(totalDur, rawStart + Math.min(totalDur - rawStart, minDur));
  }
  if (rawEnd > totalDur) {
    rawEnd = totalDur;
  }

  return {
    startTime: Number(clampNum(rawStart, 0, Math.max(0, totalDur - 1.5)).toFixed(2)),
    endTime: Number(clampNum(rawEnd, Math.min(totalDur, rawStart + 1.5), totalDur).toFixed(2)),
  };
}

