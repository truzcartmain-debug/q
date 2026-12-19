import type {
  AspectRatio,
  CampaignAiCheckResult,
  CampaignComplianceReport,
  CampaignCustomRule,
  CampaignExtractedRule,
  CampaignMusicRule,
  CampaignPlatform,
  CampaignProfile,
  CampaignRuleAspectKey,
  CampaignRuleCheckItem,
  CampaignRuleConfidence,
  CampaignRuleGroup,
  CampaignRuleStatus,
  CampaignSuggestedFixKind,
  ClipCandidate,
  ExportQuality,
  VideoProject,
} from '../types.ts';

export const CAMPAIGN_LOCAL_STORAGE_KEY = 'klipcut_campaign_profiles_v1';

export const CAMPAIGN_GROUP_ORDER: CampaignRuleGroup[] = [
  'video',
  'content',
  'platform',
  'hashtags',
  'restrictions',
  'submission',
  'other',
];

export const CAMPAIGN_GROUP_LABELS: Record<CampaignRuleGroup, { title: string; subtitle: string }> = {
  video: {
    title: '1. Video Requirements',
    subtitle: 'Aspect ratio, clip duration & minimum resolution/quality',
  },
  content: {
    title: '2. Content Requirements',
    subtitle: 'Allowed sources/creators, required captions & intro/outro',
  },
  platform: {
    title: '3. Platform Requirements',
    subtitle: 'Permitted publishing platforms & formatting rules',
  },
  hashtags: {
    title: '4. Hashtags and Mentions',
    subtitle: 'Required hashtags, tags & creator/brand mentions',
  },
  restrictions: {
    title: '5. Restrictions',
    subtitle: 'Prohibited topics, copyright & background music rules',
  },
  submission: {
    title: '6. Submission Requirements',
    subtitle: 'Audience/geographic targeting & submission requirements',
  },
  other: {
    title: '7. Other Instructions',
    subtitle: 'Additional campaign-specific instructions & unclear items',
  },
};

export const CAMPAIGN_PLATFORM_LABELS: Record<CampaignPlatform, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
};

export const CAMPAIGN_DEFAULT_GROUP_FOR_ASPECT: Record<CampaignRuleAspectKey, CampaignRuleGroup> = {
  aspect_ratio: 'video',
  clip_duration: 'video',
  resolution_quality: 'video',
  allowed_sources: 'content',
  required_captions: 'content',
  required_intro_outro: 'content',
  required_hashtags: 'hashtags',
  required_mentions: 'hashtags',
  prohibited_content: 'restrictions',
  copyright_music: 'restrictions',
  platform_requirements: 'platform',
  audience_geography: 'submission',
  submission_requirements: 'submission',
  additional_instructions: 'other',
};

export function normalizeHashtag(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
}

export function normalizeMention(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
}

export function parseTokenList(raw: string, normalizer?: (val: string) => string): string[] {
  const parts = raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const val = normalizer ? normalizer(part) : part;
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
}

export function createBlankCampaignProfile(name = 'New Campaign'): CampaignProfile {
  const now = new Date().toISOString();
  const id = `cmp_${Math.random().toString(36).slice(2, 10)}`;
  return {
    id,
    name: name.trim() || 'New Campaign',
    originalInstructionsRaw: '',
    extractedRules: [],
    allowedSources: [],
    sourceRuleRequired: true,
    allowedPlatforms: [],
    platformRuleRequired: true,
    requiredAspectRatio: 'any',
    aspectRatioRequired: true,
    minDurationSec: 0,
    maxDurationSec: 0,
    durationRequired: true,
    requiredHashtags: [],
    hashtagsRequired: true,
    requiredOnScreenText: [],
    requiredTextRequired: true,
    requiredMentions: [],
    mentionsRequired: true,
    requiredIntroText: '',
    introRequired: true,
    requiredOutroText: '',
    requiredOutroAssetProjectId: '',
    outroRequired: true,
    prohibitedContent: [],
    prohibitedContentRequired: true,
    copyrightMusicRule: 'none',
    copyrightMusicNotes: '',
    musicRuleRequired: true,
    minQuality: 'any',
    minQualityRequired: true,
    audienceRequirements: [],
    submissionRequirements: [],
    customInstructions: [],
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeCampaignGroup(raw: unknown, aspect?: CampaignRuleAspectKey): CampaignRuleGroup {
  if (raw === 'prohibited') return 'restrictions';
  if (raw === 'custom') return 'other';
  if (
    raw === 'video' ||
    raw === 'content' ||
    raw === 'platform' ||
    raw === 'hashtags' ||
    raw === 'restrictions' ||
    raw === 'submission' ||
    raw === 'other'
  ) {
    return raw;
  }
  if (aspect && CAMPAIGN_DEFAULT_GROUP_FOR_ASPECT[aspect]) {
    return CAMPAIGN_DEFAULT_GROUP_FOR_ASPECT[aspect];
  }
  return 'other';
}

const VALID_ASPECT_KEYS = new Set<CampaignRuleAspectKey>([
  'aspect_ratio',
  'clip_duration',
  'resolution_quality',
  'allowed_sources',
  'required_captions',
  'required_intro_outro',
  'required_hashtags',
  'required_mentions',
  'prohibited_content',
  'copyright_music',
  'platform_requirements',
  'audience_geography',
  'submission_requirements',
  'additional_instructions',
]);

function sanitizeExtractedRulesList(raw: unknown): CampaignExtractedRule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: CampaignExtractedRule[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const requirement = typeof obj.requirement === 'string' ? obj.requirement.trim() : '';
    if (!requirement) continue;
    const aspectKey: CampaignRuleAspectKey = VALID_ASPECT_KEYS.has(obj.aspectKey as CampaignRuleAspectKey)
      ? (obj.aspectKey as CampaignRuleAspectKey)
      : 'additional_instructions';
    const rawConf = String(obj.confidence || '').toLowerCase();
    const confidence: CampaignRuleConfidence =
      rawConf === 'high' || rawConf === 'medium' || rawConf === 'low' || rawConf === 'unclear'
        ? (rawConf as CampaignRuleConfidence)
        : obj.isUnclear
        ? 'unclear'
        : 'medium';
    const name =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 96)
        : 'Campaign Rule';
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `ex_${i + 1}_${Math.random().toString(36).slice(2, 6)}`,
      group: normalizeCampaignGroup(obj.group, aspectKey),
      aspectKey,
      name,
      requirement: requirement.slice(0, 500),
      required: obj.required !== false,
      confidence,
      sourceText:
        typeof obj.sourceText === 'string' && obj.sourceText.trim()
          ? obj.sourceText.trim().slice(0, 320)
          : undefined,
      isUnclear: Boolean(obj.isUnclear || confidence === 'unclear'),
      structuredValue:
        obj.structuredValue && typeof obj.structuredValue === 'object' && !Array.isArray(obj.structuredValue)
          ? (obj.structuredValue as Record<string, unknown>)
          : undefined,
    });
    if (out.length >= 60) break;
  }
  return out;
}

/**
 * Rebuilds the typed auto-check fields on a CampaignProfile from its editable `extractedRules`
 * so editing, deleting, toggling Mandatory/Optional, or adding rules immediately updates live checks.
 */
export function syncProfileFromExtractedRules(profile: CampaignProfile): CampaignProfile {
  const rules = profile.extractedRules;
  if (!Array.isArray(rules)) return profile;

  const allowedSources: string[] = [];
  let sourceRuleRequired = true;
  const allowedPlatforms: CampaignPlatform[] = [];
  let platformRuleRequired = true;
  let requiredAspectRatio: AspectRatio | 'any' = 'any';
  let aspectRatioRequired = true;
  let minDurationSec = 0;
  let maxDurationSec = 0;
  let durationRequired = true;
  const requiredHashtags: string[] = [];
  let hashtagsRequired = true;
  const requiredOnScreenText: string[] = [];
  let requiredTextRequired = true;
  const requiredMentions: string[] = [];
  let mentionsRequired = true;
  let requiredIntroText = '';
  let introRequired = true;
  let requiredOutroText = '';
  let outroRequired = true;
  const prohibitedContent: string[] = [];
  let prohibitedContentRequired = true;
  let copyrightMusicRule: CampaignMusicRule = 'none';
  let copyrightMusicNotes = '';
  let musicRuleRequired = true;
  let minQuality: ExportQuality | 'any' = 'any';
  let minQualityRequired = true;
  const audienceRequirements: string[] = [];
  const submissionRequirements: string[] = [];
  const customInstructions: CampaignCustomRule[] = [];

  for (const r of rules) {
    const unclear = Boolean(r.isUnclear || r.confidence === 'unclear');
    const reqLower = r.requirement.toLowerCase();
    const sv = r.structuredValue || {};

    // Unclear rules remain as explicit custom/unclear rules rather than auto-enforcing guessed constraints
    if (unclear) {
      customInstructions.push({ id: r.id, text: r.requirement, required: r.required });
      continue;
    }

    switch (r.aspectKey) {
      case 'aspect_ratio': {
        const val = String(sv.aspectRatio || '');
        if (val === '9:16' || /\b9:16\b|vertical|portrait|shorts|reels/i.test(reqLower)) {
          requiredAspectRatio = '9:16';
        } else if (val === '16:9' || /\b16:9\b|landscape|horizontal/i.test(reqLower)) {
          requiredAspectRatio = '16:9';
        } else if (val === '1:1' || /\b1:1\b|square/i.test(reqLower)) {
          requiredAspectRatio = '1:1';
        }
        aspectRatioRequired = r.required;
        break;
      }
      case 'clip_duration': {
        const svMin = Number(sv.minDurationSec);
        const svMax = Number(sv.maxDurationSec);
        if (Number.isFinite(svMin) && svMin > 0) minDurationSec = Math.max(minDurationSec, svMin);
        if (Number.isFinite(svMax) && svMax > 0) maxDurationSec = Math.max(maxDurationSec, svMax);
        if (!Number.isFinite(svMin) && !Number.isFinite(svMax)) {
          const rangeMatch = reqLower.match(/(\d+)\s*[-–to]+\s*(\d+)\s*(?:s|sec|seconds)/i);
          if (rangeMatch) {
            minDurationSec = Math.max(minDurationSec, Number(rangeMatch[1]) || 0);
            maxDurationSec = Math.max(maxDurationSec, Number(rangeMatch[2]) || 0);
          } else {
            const minMatch = reqLower.match(/(?:min(?:imum)?|at least)\s*(\d+)\s*(?:s|sec|seconds)/i);
            const maxMatch = reqLower.match(/(?:max(?:imum)?|under|up to|less than)\s*(\d+)\s*(?:s|sec|seconds)/i);
            if (minMatch) minDurationSec = Math.max(minDurationSec, Number(minMatch[1]) || 0);
            if (maxMatch) maxDurationSec = Math.max(maxDurationSec, Number(maxMatch[1]) || 0);
          }
        }
        durationRequired = r.required;
        break;
      }
      case 'resolution_quality': {
        const q = String(sv.minQuality || '');
        if (q === '1080p' || /\b1080p\b|\bfull\s*hd\b|\b4k\b/i.test(reqLower)) {
          minQuality = '1080p';
        } else if (q === '720p' || /\b720p\b|\bhd\b/i.test(reqLower)) {
          minQuality = minQuality === '1080p' ? '1080p' : '720p';
        }
        minQualityRequired = r.required;
        break;
      }
      case 'allowed_sources': {
        const arr = Array.isArray(sv.sources) ? sv.sources : [];
        for (const s of arr) {
          if (typeof s === 'string' && s.trim()) allowedSources.push(s.trim());
        }
        if (arr.length === 0) allowedSources.push(r.requirement);
        sourceRuleRequired = r.required;
        break;
      }
      case 'required_captions': {
        const phrases = Array.isArray(sv.phrases) ? sv.phrases : [];
        for (const p of phrases) {
          if (typeof p === 'string' && p.trim()) requiredOnScreenText.push(p.trim());
        }
        if (phrases.length === 0) {
          const quoted = Array.from(r.requirement.matchAll(/"([^"]+)"|'([^']+)'/g))
            .map((m) => (m[1] || m[2] || '').trim())
            .filter(Boolean);
          if (quoted.length > 0) requiredOnScreenText.push(...quoted);
          else customInstructions.push({ id: r.id, text: r.requirement, required: r.required });
        }
        requiredTextRequired = r.required;
        break;
      }
      case 'required_intro_outro': {
        const intro = typeof sv.introText === 'string' ? sv.introText.trim() : '';
        const outro = typeof sv.outroText === 'string' ? sv.outroText.trim() : '';
        if (intro) {
          requiredIntroText = intro;
          introRequired = r.required;
        }
        if (outro) {
          requiredOutroText = outro;
          outroRequired = r.required;
        }
        if (!intro && !outro) {
          if (/intro|first\s+\d|opening/i.test(reqLower)) {
            requiredIntroText = r.requirement;
            introRequired = r.required;
          } else if (/outro|end\s*card|ending/i.test(reqLower)) {
            requiredOutroText = r.requirement;
            outroRequired = r.required;
          } else {
            customInstructions.push({ id: r.id, text: r.requirement, required: r.required });
          }
        }
        break;
      }
      case 'required_hashtags': {
        const tagsFromSv = Array.isArray(sv.hashtags)
          ? sv.hashtags.filter((t): t is string => typeof t === 'string')
          : [];
        const tagsFromText = Array.from(r.requirement.matchAll(/#[A-Za-z0-9_]+/g)).map((m) => m[0]);
        const merged = [...tagsFromSv, ...tagsFromText].map(normalizeHashtag).filter(Boolean);
        for (const t of merged) {
          if (!requiredHashtags.some((e) => e.toLowerCase() === t.toLowerCase())) {
            requiredHashtags.push(t);
          }
        }
        hashtagsRequired = r.required;
        break;
      }
      case 'required_mentions': {
        const mentionsFromSv = Array.isArray(sv.mentions)
          ? sv.mentions.filter((m): m is string => typeof m === 'string')
          : [];
        const mentionsFromText = Array.from(r.requirement.matchAll(/@[A-Za-z0-9_.]+/g)).map((m) => m[0]);
        const merged = [...mentionsFromSv, ...mentionsFromText].map(normalizeMention).filter(Boolean);
        for (const m of merged) {
          if (!requiredMentions.some((e) => e.toLowerCase() === m.toLowerCase())) {
            requiredMentions.push(m);
          }
        }
        mentionsRequired = r.required;
        break;
      }
      case 'prohibited_content': {
        const terms = Array.isArray(sv.terms)
          ? sv.terms.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          : [];
        if (terms.length > 0) prohibitedContent.push(...terms);
        else prohibitedContent.push(r.requirement);
        prohibitedContentRequired = r.required;
        break;
      }
      case 'copyright_music': {
        const mode = String(sv.musicRule || '');
        if (mode === 'no-bgm' || /no\s*(background\s*)?music|no\s*bgm|ban.*music/i.test(reqLower)) {
          copyrightMusicRule = 'no-bgm';
        } else if (mode === 'original-only' || /original\s*audio\s*only/i.test(reqLower)) {
          copyrightMusicRule = 'original-only';
        } else if (mode === 'royalty-free-only' || /royalty[\s-]*free|non[\s-]*copyright|dmca[\s-]*safe/i.test(reqLower)) {
          copyrightMusicRule = 'royalty-free-only';
        } else {
          copyrightMusicRule = 'custom';
        }
        copyrightMusicNotes = r.requirement;
        musicRuleRequired = r.required;
        break;
      }
      case 'platform_requirements': {
        const plats = Array.isArray(sv.platforms) ? sv.platforms : [];
        const addPlat = (p: CampaignPlatform) => {
          if (!allowedPlatforms.includes(p)) allowedPlatforms.push(p);
        };
        for (const p of plats) {
          if (p === 'tiktok' || p === 'instagram' || p === 'youtube') addPlat(p);
        }
        if (/tiktok/i.test(reqLower)) addPlat('tiktok');
        if (/instagram|reels|\big\b/i.test(reqLower)) addPlat('instagram');
        if (/youtube|shorts|\byt\b/i.test(reqLower)) addPlat('youtube');
        platformRuleRequired = r.required;
        break;
      }
      case 'audience_geography': {
        audienceRequirements.push(r.requirement);
        break;
      }
      case 'submission_requirements': {
        submissionRequirements.push(r.requirement);
        break;
      }
      default: {
        customInstructions.push({ id: r.id, text: r.requirement, required: r.required });
        break;
      }
    }
  }

  return sanitizeCampaignProfile({
    ...profile,
    allowedSources,
    sourceRuleRequired,
    allowedPlatforms,
    platformRuleRequired,
    requiredAspectRatio,
    aspectRatioRequired,
    minDurationSec,
    maxDurationSec,
    durationRequired,
    requiredHashtags,
    hashtagsRequired,
    requiredOnScreenText,
    requiredTextRequired,
    requiredMentions,
    mentionsRequired,
    requiredIntroText,
    introRequired,
    requiredOutroText,
    outroRequired,
    prohibitedContent,
    prohibitedContentRequired,
    copyrightMusicRule,
    copyrightMusicNotes,
    musicRuleRequired,
    minQuality,
    minQualityRequired,
    audienceRequirements,
    submissionRequirements,
    customInstructions,
  }) || profile;
}

export function sanitizeCampaignProfile(raw: unknown): CampaignProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;

  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().slice(0, 64)
      : `cmp_${Math.random().toString(36).slice(2, 10)}`;

  const validPlatforms = new Set<CampaignPlatform>(['tiktok', 'instagram', 'youtube']);
  const allowedPlatforms: CampaignPlatform[] = Array.isArray(obj.allowedPlatforms)
    ? Array.from(
        new Set(
          obj.allowedPlatforms.filter(
            (p): p is CampaignPlatform =>
              typeof p === 'string' && validPlatforms.has(p as CampaignPlatform)
          )
        )
      )
    : [];

  const arRaw = obj.requiredAspectRatio;
  const requiredAspectRatio: AspectRatio | 'any' =
    arRaw === '9:16' || arRaw === '1:1' || arRaw === '16:9' || arRaw === 'any' ? arRaw : 'any';

  const minQualityRaw = obj.minQuality;
  const minQuality: ExportQuality | 'any' =
    minQualityRaw === '720p' || minQualityRaw === '1080p' || minQualityRaw === 'any'
      ? minQualityRaw
      : 'any';

  const musicRaw = obj.copyrightMusicRule;
  const copyrightMusicRule: CampaignMusicRule =
    musicRaw === 'none' ||
    musicRaw === 'no-bgm' ||
    musicRaw === 'royalty-free-only' ||
    musicRaw === 'original-only' ||
    musicRaw === 'custom'
      ? musicRaw
      : 'none';

  const minDurationSec =
    typeof obj.minDurationSec === 'number' && Number.isFinite(obj.minDurationSec)
      ? Math.max(0, Math.min(600, Math.round(obj.minDurationSec * 10) / 10))
      : 0;
  const maxDurationSec =
    typeof obj.maxDurationSec === 'number' && Number.isFinite(obj.maxDurationSec)
      ? Math.max(0, Math.min(600, Math.round(obj.maxDurationSec * 10) / 10))
      : 0;

  const normalizeStringArr = (val: unknown, norm?: (v: string) => string): string[] => {
    if (!Array.isArray(val)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of val) {
      if (typeof item !== 'string') continue;
      const trimmed = norm ? norm(item) : item.trim();
      if (!trimmed) continue;
      const k = trimmed.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(trimmed.slice(0, 200));
      if (out.length >= 25) break;
    }
    return out;
  };

  const customInstructions: CampaignCustomRule[] = Array.isArray(obj.customInstructions)
    ? obj.customInstructions
        .map((r, idx): CampaignCustomRule | null => {
          if (!r || typeof r !== 'object') return null;
          const rec = r as Record<string, unknown>;
          const text = typeof rec.text === 'string' ? rec.text.trim() : '';
          if (!text) return null;
          return {
            id:
              typeof rec.id === 'string' && rec.id.trim()
                ? rec.id.trim().slice(0, 48)
                : `rule_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
            text: text.slice(0, 320),
            required: rec.required !== false,
          };
        })
        .filter((r): r is CampaignCustomRule => Boolean(r))
        .slice(0, 25)
    : [];

  const extractedRules = sanitizeExtractedRulesList(obj.extractedRules);
  const originalInstructionsRaw =
    typeof obj.originalInstructionsRaw === 'string'
      ? obj.originalInstructionsRaw.slice(0, 20_000)
      : undefined;

  const now = new Date().toISOString();

  return {
    id,
    name: name.slice(0, 96),
    ...(originalInstructionsRaw !== undefined ? { originalInstructionsRaw } : {}),
    ...(extractedRules !== undefined ? { extractedRules } : {}),
    allowedSources: normalizeStringArr(obj.allowedSources),
    sourceRuleRequired: obj.sourceRuleRequired !== false,
    allowedPlatforms,
    platformRuleRequired: obj.platformRuleRequired !== false,
    requiredAspectRatio,
    aspectRatioRequired: obj.aspectRatioRequired !== false,
    minDurationSec,
    maxDurationSec:
      maxDurationSec > 0 && minDurationSec > 0 && maxDurationSec < minDurationSec
        ? minDurationSec
        : maxDurationSec,
    durationRequired: obj.durationRequired !== false,
    requiredHashtags: normalizeStringArr(obj.requiredHashtags, normalizeHashtag),
    hashtagsRequired: obj.hashtagsRequired !== false,
    requiredOnScreenText: normalizeStringArr(obj.requiredOnScreenText),
    requiredTextRequired: obj.requiredTextRequired !== false,
    requiredMentions: normalizeStringArr(obj.requiredMentions, normalizeMention),
    mentionsRequired: obj.mentionsRequired !== false,
    requiredIntroText:
      typeof obj.requiredIntroText === 'string' ? obj.requiredIntroText.trim().slice(0, 160) : '',
    introRequired: obj.introRequired !== false,
    requiredOutroText:
      typeof obj.requiredOutroText === 'string' ? obj.requiredOutroText.trim().slice(0, 160) : '',
    requiredOutroAssetProjectId:
      typeof obj.requiredOutroAssetProjectId === 'string'
        ? obj.requiredOutroAssetProjectId.trim().slice(0, 64)
        : '',
    outroRequired: obj.outroRequired !== false,
    prohibitedContent: normalizeStringArr(obj.prohibitedContent),
    prohibitedContentRequired: obj.prohibitedContentRequired !== false,
    copyrightMusicRule,
    copyrightMusicNotes:
      typeof obj.copyrightMusicNotes === 'string'
        ? obj.copyrightMusicNotes.trim().slice(0, 220)
        : '',
    musicRuleRequired: obj.musicRuleRequired !== false,
    minQuality,
    minQualityRequired: obj.minQualityRequired !== false,
    audienceRequirements: normalizeStringArr(obj.audienceRequirements),
    submissionRequirements: normalizeStringArr(obj.submissionRequirements),
    customInstructions,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
  };
}

export function duplicateCampaignProfile(profile: CampaignProfile): CampaignProfile {
  const now = new Date().toISOString();
  return {
    ...profile,
    id: `cmp_${Math.random().toString(36).slice(2, 10)}`,
    name: `${profile.name} (Copy)`,
    allowedSources: [...profile.allowedSources],
    allowedPlatforms: [...profile.allowedPlatforms],
    requiredHashtags: [...profile.requiredHashtags],
    requiredOnScreenText: [...profile.requiredOnScreenText],
    requiredMentions: [...profile.requiredMentions],
    prohibitedContent: [...profile.prohibitedContent],
    audienceRequirements: [...(profile.audienceRequirements || [])],
    submissionRequirements: [...(profile.submissionRequirements || [])],
    extractedRules: profile.extractedRules
      ? profile.extractedRules.map((r) => ({ ...r }))
      : undefined,
    customInstructions: profile.customInstructions.map((r) => ({
      ...r,
      id: `rule_${Math.random().toString(36).slice(2, 8)}`,
    })),
    createdAt: now,
    updatedAt: now,
  };
}

export function loadLocalCampaigns(): CampaignProfile[] {
  try {
    const raw = localStorage.getItem(CAMPAIGN_LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeCampaignProfile)
      .filter((c): c is CampaignProfile => Boolean(c));
  } catch {
    return [];
  }
}

export function saveLocalCampaigns(campaigns: CampaignProfile[]): void {
  try {
    localStorage.setItem(CAMPAIGN_LOCAL_STORAGE_KEY, JSON.stringify(campaigns.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
}

function stableHashString(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function collectClipTextSources(project: VideoProject, clip: ClipCandidate): {
  transcriptWindowText: string;
  captionsText: string;
  onScreenText: string;
  socialCaptionText: string;
  combinedContentText: string;
} {
  const transcriptLines = project.transcript
    .filter((line) => line.end >= clip.startTime - 0.5 && line.start <= clip.endTime + 0.5)
    .map((line) => line.text)
    .join(' ');
  const captionsText =
    clip.captionStyle !== 'none' ? clip.captions.map((c) => c.text).join(' ') : '';
  const overlayItems =
    clip.onScreenTextEnabled !== false
      ? (clip.onScreenTexts || []).map((o) => o.text).join(' ')
      : '';
  const hookBannerText = clip.gamingHookBanner?.enabled ? clip.gamingHookBanner.text || '' : '';
  const onScreenText = [overlayItems, hookBannerText].filter(Boolean).join(' ').trim();
  const socialCaptionText = [clip.socialCaption || '', clip.pinnedTag || '']
    .filter(Boolean)
    .join(' ')
    .trim();

  const combinedContentText = [
    clip.title,
    clip.hook,
    transcriptLines,
    clip.captions.map((c) => c.text).join(' '),
    onScreenText,
    socialCaptionText,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    transcriptWindowText: transcriptLines,
    captionsText,
    onScreenText,
    socialCaptionText,
    combinedContentText,
  };
}

export function computeCampaignCheckInputHash(
  profile: CampaignProfile,
  project: VideoProject,
  clip: ClipCandidate
): string {
  const texts = collectClipTextSources(project, clip);
  const payload = JSON.stringify({
    campaignId: profile.id,
    prohibited: profile.prohibitedContent,
    custom: profile.customInstructions.map((r) => ({ id: r.id, text: r.text })),
    musicRule: profile.copyrightMusicRule,
    aspectRatio: clip.aspectRatio,
    startTime: Math.round(clip.startTime * 10) / 10,
    endTime: Math.round(clip.endTime * 10) / 10,
    captionStyle: clip.captionStyle,
    censorProfanity: Boolean(clip.censorProfanity),
    bgm: Boolean(clip.backgroundMusicEnabled),
    sfx: Boolean(clip.sfxEnabled),
    targetPlatform: clip.targetPlatform || '',
    combined: texts.combinedContentText,
  });
  return stableHashString(payload);
}

function normalizeForMatch(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function evaluateCampaignCompliance(params: {
  profile: CampaignProfile;
  project: VideoProject;
  clip: ClipCandidate;
  exportQuality: ExportQuality;
  allProjects?: VideoProject[];
  aiCheck?: CampaignAiCheckResult | null;
}): CampaignComplianceReport {
  const { profile, project, clip, exportQuality, allProjects = [] } = params;
  const aiCheck = params.aiCheck ?? clip.campaignAiCheck ?? null;
  const currentHash = computeCampaignCheckInputHash(profile, project, clip);
  const hasFreshAiCheck = Boolean(
    aiCheck && aiCheck.campaignId === profile.id && aiCheck.inputHash === currentHash
  );
  const manualMarks = clip.campaignManualRuleMarks || {};

  const rules: CampaignRuleCheckItem[] = [];
  const textSources = collectClipTextSources(project, clip);
  const clipDuration = Math.max(0.1, Math.round((clip.endTime - clip.startTime) * 10) / 10);

  // ---------------- 1. CONTENT REQUIREMENTS ----------------
  if (profile.allowedSources.length > 0) {
    const required = profile.sourceRuleRequired !== false;
    const sourceHaystack = normalizeForMatch(
      [project.originalName, project.summary || '', clip.title, textSources.transcriptWindowText].join(' ')
    );
    const matched = profile.allowedSources.find((src) =>
      sourceHaystack.includes(normalizeForMatch(src))
    );
    const manualStatus = manualMarks['source-allowed'];
    let status: CampaignRuleStatus;
    let detail: string;
    if (matched) {
      status = 'passed';
      detail = `Matched allowed source "${matched}" in project "${project.originalName}".`;
    } else if (manualStatus === 'passed') {
      status = 'passed';
      detail = `Manually confirmed by creator for source "${project.originalName}".`;
    } else if (manualStatus === 'failed') {
      status = 'failed';
      detail = `Flagged as not matching allowed sources (${profile.allowedSources.join(', ')}).`;
    } else {
      status = required ? 'failed' : 'warning';
      detail = `Source "${project.originalName}" does not match listed sources (${profile.allowedSources.join(', ')}). Confirm creator rights if renamed.`;
    }
    rules.push({
      id: 'source-allowed',
      group: 'content',
      name: 'Allowed Source Videos / Creators',
      description: `Must originate from: ${profile.allowedSources.join(', ')}`,
      required,
      status,
      detail,
      manualConfirmable: !matched,
    });
  }

  if (profile.requiredOnScreenText.length > 0) {
    const required = profile.requiredTextRequired !== false;
    const searchableOnScreen = normalizeForMatch(
      [
        textSources.onScreenText,
        textSources.captionsText,
        clip.socialCaption || '',
      ].join(' ')
    );
    const missingTexts = profile.requiredOnScreenText.filter(
      (phrase) => !searchableOnScreen.includes(normalizeForMatch(phrase))
    );
    const status: CampaignRuleStatus =
      missingTexts.length === 0 ? 'passed' : required ? 'failed' : 'warning';
    rules.push({
      id: 'required-text',
      group: 'content',
      name: 'Required Captions / On-Screen Text',
      description: `Must include: ${profile.requiredOnScreenText.map((t) => `"${t}"`).join(', ')}`,
      required,
      status,
      detail:
        missingTexts.length === 0
          ? 'All required text/caption phrases found in the active clip.'
          : `Missing text: ${missingTexts.map((t) => `"${t}"`).join(', ')}.`,
      suggestedFix:
        missingTexts.length > 0
          ? {
              kind: 'insert-required-text',
              label: `Insert "${missingTexts[0]}"`,
              confirmMessage: `Insert required on-screen text (${missingTexts.join(', ')}) onto the clip?`,
              significant: true,
            }
          : undefined,
    });
  }

  if (profile.requiredIntroText && profile.requiredIntroText.trim()) {
    const required = profile.introRequired !== false;
    const introPhrase = profile.requiredIntroText.trim();
    const introWindowEnd = clip.startTime + 4.0;
    const openingOverlays =
      clip.onScreenTextEnabled !== false
        ? (clip.onScreenTexts || [])
            .filter((item) => item.start <= introWindowEnd)
            .map((item) => item.text)
            .join(' ')
        : '';
    const openingBanner =
      clip.gamingHookBanner?.enabled && (clip.gamingHookBanner.startTime ?? 0) <= 2.5
        ? clip.gamingHookBanner.text || ''
        : '';
    const openingCaptions =
      clip.captionStyle !== 'none'
        ? clip.captions
            .filter((c) => c.start <= introWindowEnd)
            .map((c) => c.text)
            .join(' ')
        : '';
    const introHaystack = normalizeForMatch([openingOverlays, openingBanner, openingCaptions].join(' '));
    const hasIntro = introHaystack.includes(normalizeForMatch(introPhrase));
    rules.push({
      id: 'required-intro',
      group: 'content',
      name: 'Required Intro',
      description: `Opening (first 3–4s) must include "${introPhrase}"`,
      required,
      status: hasIntro ? 'passed' : required ? 'failed' : 'warning',
      detail: hasIntro
        ? `Intro "${introPhrase}" appears in clip opening.`
        : `Opening hook/intro text "${introPhrase}" not detected in first 4s.`,
      suggestedFix: !hasIntro
        ? {
            kind: 'insert-intro',
            label: 'Insert Opening Intro',
            confirmMessage: `Add opening intro overlay "${introPhrase}" to the first 3 seconds of the clip?`,
            significant: true,
          }
        : undefined,
    });
  }

  if (
    (profile.requiredOutroText && profile.requiredOutroText.trim()) ||
    (profile.requiredOutroAssetProjectId && profile.requiredOutroAssetProjectId.trim())
  ) {
    const required = profile.outroRequired !== false;
    const outroPhrase = (profile.requiredOutroText || '').trim();
    const outroAssetId = (profile.requiredOutroAssetProjectId || '').trim();
    const outroWindowStart = Math.max(clip.startTime, clip.endTime - 4.0);

    const trailingOverlays =
      clip.onScreenTextEnabled !== false
        ? (clip.onScreenTexts || [])
            .filter((item) => item.end >= outroWindowStart)
            .map((item) => item.text)
            .join(' ')
        : '';
    const trailingCaptions =
      clip.captionStyle !== 'none'
        ? clip.captions
            .filter((c) => c.end >= outroWindowStart)
            .map((c) => c.text)
            .join(' ')
        : '';
    const hasOutroText = outroPhrase
      ? normalizeForMatch([trailingOverlays, trailingCaptions].join(' ')).includes(
          normalizeForMatch(outroPhrase)
        )
      : true;
    const hasOutroAsset = outroAssetId
      ? clip.splitSource === 'project' && clip.splitSecondaryProjectId === outroAssetId
      : true;
    const outroAssetAvailable = outroAssetId
      ? allProjects.some((p) => p.id === outroAssetId)
      : false;
    const passed = hasOutroText && hasOutroAsset;

    const requirementParts: string[] = [];
    if (outroPhrase) requirementParts.push(`Outro text "${outroPhrase}"`);
    if (outroAssetId) {
      const assetProj = allProjects.find((p) => p.id === outroAssetId);
      requirementParts.push(
        `Outro media (${assetProj ? assetProj.originalName : outroAssetId})`
      );
    }

    let detail = 'Required outro is present at clip ending.';
    if (!passed) {
      const missingParts: string[] = [];
      if (!hasOutroText) missingParts.push(`ending text "${outroPhrase}" not found in final 4s`);
      if (!hasOutroAsset) {
        missingParts.push(
          outroAssetAvailable
            ? 'outro asset is not attached to this clip'
            : 'required outro asset is not attached (and asset was not found in current library)'
        );
      }
      detail = `Missing outro: ${missingParts.join('; ')}.`;
    }

    const canOfferFix = !passed && (Boolean(outroPhrase) || outroAssetAvailable);
    rules.push({
      id: 'required-outro',
      group: 'content',
      name: 'Required Outro',
      description: requirementParts.join(' + '),
      required,
      status: passed ? 'passed' : required ? 'failed' : 'warning',
      detail,
      suggestedFix: canOfferFix
        ? {
            kind: 'insert-outro',
            label: outroAssetAvailable ? 'Attach Outro Asset' : 'Add Outro Overlay',
            confirmMessage: outroAssetAvailable
              ? `Attach the required outro asset${outroPhrase ? ` and ending text "${outroPhrase}"` : ''} to this clip?`
              : `Insert required outro overlay "${outroPhrase}" on the final 3 seconds of the clip?`,
            significant: true,
          }
        : undefined,
    });
  }

  // ---------------- 2. VIDEO REQUIREMENTS ----------------
  if (profile.requiredAspectRatio !== 'any') {
    const required = profile.aspectRatioRequired !== false;
    const matches = clip.aspectRatio === profile.requiredAspectRatio;
    rules.push({
      id: 'aspect-ratio',
      group: 'video',
      name: 'Required Aspect Ratio',
      description: `Export aspect ratio must be ${profile.requiredAspectRatio}`,
      required,
      status: matches ? 'passed' : required ? 'failed' : 'warning',
      detail: matches
        ? `Clip aspect ratio is ${clip.aspectRatio}.`
        : `Clip is ${clip.aspectRatio}, but campaign requires ${profile.requiredAspectRatio}.`,
      suggestedFix: !matches
        ? {
            kind: 'set-aspect-ratio',
            label: `Change to ${profile.requiredAspectRatio}`,
            confirmMessage: `Change clip aspect ratio from ${clip.aspectRatio} to ${profile.requiredAspectRatio}?`,
            significant: true,
          }
        : undefined,
    });
  }

  if (profile.minDurationSec > 0 || profile.maxDurationSec > 0) {
    const required = profile.durationRequired !== false;
    const tooShort = profile.minDurationSec > 0 && clipDuration < profile.minDurationSec - 0.05;
    const tooLong = profile.maxDurationSec > 0 && clipDuration > profile.maxDurationSec + 0.05;

    const rangeLabel =
      profile.minDurationSec > 0 && profile.maxDurationSec > 0
        ? `${profile.minDurationSec}s – ${profile.maxDurationSec}s`
        : profile.minDurationSec > 0
        ? `Minimum ${profile.minDurationSec}s`
        : `Maximum ${profile.maxDurationSec}s`;

    let status: CampaignRuleStatus = 'passed';
    let detail = `Clip duration is ${clipDuration.toFixed(1)}s (within ${rangeLabel}).`;
    let suggestedFix: CampaignRuleCheckItem['suggestedFix'];

    if (tooShort) {
      status = required ? 'failed' : 'warning';
      detail = `Clip is ${clipDuration.toFixed(1)}s — shorter than minimum ${profile.minDurationSec}s.`;
      const canExtend = project.duration >= profile.minDurationSec;
      if (canExtend) {
        suggestedFix = {
          kind: 'extend-to-min',
          label: `Extend to ${profile.minDurationSec}s`,
          confirmMessage: `Extend clip length from ${clipDuration.toFixed(1)}s to ${profile.minDurationSec}s using surrounding video footage?`,
          significant: true,
        };
      }
    } else if (tooLong) {
      status = required ? 'failed' : 'warning';
      detail = `Clip is ${clipDuration.toFixed(1)}s — exceeds maximum ${profile.maxDurationSec}s.`;
      suggestedFix = {
        kind: 'trim-to-max',
        label: `Trim to ${profile.maxDurationSec}s`,
        confirmMessage: `Trim clip end time from ${clipDuration.toFixed(1)}s down to ${profile.maxDurationSec}s? This cuts the last ${(clipDuration - profile.maxDurationSec).toFixed(1)}s.`,
        significant: true,
      };
    }

    rules.push({
      id: 'clip-duration',
      group: 'video',
      name: 'Clip Duration Range',
      description: `Allowed length: ${rangeLabel}`,
      required,
      status,
      detail,
      suggestedFix,
    });
  }

  if (profile.minQuality !== 'any') {
    const required = profile.minQualityRequired !== false;
    const sourceMaxDim = Math.max(project.width || 0, project.height || 0);
    const is1080Required = profile.minQuality === '1080p';
    let status: CampaignRuleStatus = 'passed';
    let detail = `Export quality (${exportQuality}) meets ${profile.minQuality} minimum.`;
    let suggestedFix: CampaignRuleCheckItem['suggestedFix'];

    if (is1080Required && exportQuality !== '1080p') {
      status = required ? 'failed' : 'warning';
      detail = `Export quality is set to ${exportQuality}, but campaign requires ${profile.minQuality}.`;
      suggestedFix = {
        kind: 'set-min-quality',
        label: 'Switch Export to 1080p',
        confirmMessage: 'Switch export resolution preset to 1080p?',
        significant: false,
      };
    } else if (sourceMaxDim > 0) {
      const minSourceDim = is1080Required ? 1080 : 720;
      if (sourceMaxDim < minSourceDim) {
        status = 'warning';
        detail = `Export is ${exportQuality}, but source video resolution (${project.width}x${project.height}) is below ${profile.minQuality}.`;
      }
    }

    rules.push({
      id: 'min-quality',
      group: 'video',
      name: 'Minimum Quality / Resolution',
      description: `Minimum export resolution: ${profile.minQuality}`,
      required,
      status,
      detail,
      suggestedFix,
    });
  }

  // ---------------- 3. PLATFORM REQUIREMENTS ----------------
  if (profile.allowedPlatforms.length > 0) {
    const required = profile.platformRuleRequired !== false;
    const platformListLabel = profile.allowedPlatforms
      .map((p) => CAMPAIGN_PLATFORM_LABELS[p])
      .join(', ');
    const selected = clip.targetPlatform;
    let status: CampaignRuleStatus;
    let detail: string;
    let suggestedFix: CampaignRuleCheckItem['suggestedFix'];

    if (!selected) {
      status = 'not_checked';
      detail = `Select a target export platform (${platformListLabel}) above to verify eligibility.`;
    } else if (profile.allowedPlatforms.includes(selected)) {
      status = 'passed';
      detail = `Selected platform ${CAMPAIGN_PLATFORM_LABELS[selected]} is approved.`;
    } else {
      status = required ? 'failed' : 'warning';
      const firstAllowed = profile.allowedPlatforms[0];
      detail = `Selected platform ${CAMPAIGN_PLATFORM_LABELS[selected]} is not in allowed platforms (${platformListLabel}).`;
      suggestedFix = {
        kind: 'set-target-platform',
        label: `Switch to ${CAMPAIGN_PLATFORM_LABELS[firstAllowed]}`,
        confirmMessage: `Switch clip target platform from ${CAMPAIGN_PLATFORM_LABELS[selected]} to ${CAMPAIGN_PLATFORM_LABELS[firstAllowed]}?`,
        significant: false,
      };
    }

    rules.push({
      id: 'allowed-platforms',
      group: 'platform',
      name: 'Allowed Platforms',
      description: `Permitted channels: ${platformListLabel}`,
      required,
      status,
      detail,
      suggestedFix,
    });
  }

  // ---------------- 4. HASHTAGS & MENTIONS ----------------
  if (profile.requiredHashtags.length > 0) {
    const required = profile.hashtagsRequired !== false;
    const captionNorm = normalizeForMatch(clip.socialCaption || '');
    const missingTags = profile.requiredHashtags.filter(
      (tag) => !captionNorm.includes(normalizeHashtag(tag).toLowerCase())
    );
    const status: CampaignRuleStatus =
      missingTags.length === 0 ? 'passed' : required ? 'failed' : 'warning';

    rules.push({
      id: 'required-hashtags',
      group: 'hashtags',
      name: 'Required Hashtags',
      description: `Post caption must contain: ${profile.requiredHashtags.join(' ')}`,
      required,
      status,
      detail:
        missingTags.length === 0
          ? 'All required hashtags are included in the clip post caption.'
          : `Missing hashtags in post caption: ${missingTags.join(', ')}.`,
      suggestedFix:
        missingTags.length > 0
          ? {
              kind: 'add-hashtags',
              label: `Add ${missingTags.length === 1 ? missingTags[0] : `${missingTags.length} Hashtags`}`,
              confirmMessage: `Append missing hashtags (${missingTags.join(' ')}) to your clip post caption?`,
              significant: false,
            }
          : undefined,
    });
  }

  if (profile.requiredMentions.length > 0) {
    const required = profile.mentionsRequired !== false;
    const mentionHaystack = normalizeForMatch(
      [clip.socialCaption || '', clip.watermark?.text || '', clip.pinnedTag || ''].join(' ')
    );
    const missingMentions = profile.requiredMentions.filter(
      (m) => !mentionHaystack.includes(normalizeMention(m).toLowerCase())
    );
    const status: CampaignRuleStatus =
      missingMentions.length === 0 ? 'passed' : required ? 'failed' : 'warning';

    rules.push({
      id: 'required-mentions',
      group: 'hashtags',
      name: 'Required Tags / Mentions',
      description: `Must tag/mention: ${profile.requiredMentions.join(' ')}`,
      required,
      status,
      detail:
        missingMentions.length === 0
          ? 'All required mentions are present.'
          : `Missing mentions: ${missingMentions.join(', ')}.`,
      suggestedFix:
        missingMentions.length > 0
          ? {
              kind: 'add-mentions',
              label: `Add ${missingMentions.length === 1 ? missingMentions[0] : `${missingMentions.length} Mentions`}`,
              confirmMessage: `Append required mentions (${missingMentions.join(' ')}) to your clip post caption?`,
              significant: false,
            }
          : undefined,
    });
  }

  // ---------------- 5. PROHIBITED CONTENT & MUSIC ----------------
  if (profile.prohibitedContent.length > 0) {
    const required = profile.prohibitedContentRequired !== false;
    const combinedLower = normalizeForMatch(textSources.combinedContentText);
    const matchedTerm = profile.prohibitedContent.find((term) => {
      const t = normalizeForMatch(term);
      return t.length >= 2 && combinedLower.includes(t);
    });

    const manualStatus = manualMarks['prohibited-content'];
    let status: CampaignRuleStatus;
    let detail: string;
    let aiAssisted = false;
    let suggestedFix: CampaignRuleCheckItem['suggestedFix'];

    if (matchedTerm) {
      status = required ? 'failed' : 'warning';
      detail = `Detected restricted phrase "${matchedTerm}" inside clip speech, captions, or overlays.`;
      if (!clip.censorProfanity) {
        suggestedFix = {
          kind: 'enable-profanity-censor',
          label: 'Enable Profanity Censor',
          confirmMessage: 'Enable automatic audio/caption profanity censoring on this clip?',
          significant: true,
        };
      }
    } else if (manualStatus === 'passed' || manualStatus === 'failed' || manualStatus === 'warning') {
      status = manualStatus;
      detail =
        manualStatus === 'passed'
          ? 'Manually reviewed and confirmed clear by creator.'
          : manualStatus === 'failed'
          ? 'Manually flagged as violating prohibited content rules.'
          : 'Manually marked with a warning for prohibited content review.';
    } else if (hasFreshAiCheck && aiCheck?.prohibitedVerdict) {
      aiAssisted = true;
      status = aiCheck.prohibitedVerdict.status;
      detail = `AI-assisted (${aiCheck.modelLabel}): ${aiCheck.prohibitedVerdict.explanation} (Not guaranteed — creator review required.)`;
    } else {
      status = 'not_checked';
      detail =
        'Not checked yet — run "AI Content Check" or manually verify captions, visuals & speech against prohibited topics.';
    }

    rules.push({
      id: 'prohibited-content',
      group: 'restrictions',
      name: 'Prohibited Content Screening',
      description: `Forbidden: ${profile.prohibitedContent.join(', ')}`,
      required,
      status,
      detail,
      aiAssisted,
      manualConfirmable: !matchedTerm,
      suggestedFix,
    });
  }

  if (profile.copyrightMusicRule !== 'none') {
    const required = profile.musicRuleRequired !== false;
    const hasAddedBgm = Boolean(
      clip.backgroundMusicEnabled &&
        clip.backgroundMusicTrack &&
        clip.backgroundMusicTrack !== 'none'
    );
    const hasCustomAudio = Boolean(clip.uploadedAudioUrl || clip.uploadedAudioName);
    const hasSfx = Boolean(clip.sfxEnabled && (clip.sfxCues?.length ?? 0) > 0);
    const manualStatus = manualMarks['copyright-music'];

    let status: CampaignRuleStatus = 'warning';
    let detail = '';
    let suggestedFix: CampaignRuleCheckItem['suggestedFix'];

    if (profile.copyrightMusicRule === 'no-bgm') {
      if (hasAddedBgm || hasCustomAudio) {
        status = required ? 'failed' : 'warning';
        detail = 'Background music or custom audio track is currently enabled; campaign bans added BGM.';
        suggestedFix = {
          kind: 'mute-bgm-sfx',
          label: 'Remove Added BGM',
          confirmMessage: 'Disable background music and uploaded custom audio on this clip?',
          significant: true,
        };
      } else if (manualStatus === 'passed') {
        status = 'passed';
        detail = 'Added BGM disabled & creator confirmed source clip audio is music-free.';
      } else {
        status = 'warning';
        detail =
          'App BGM is off, but source video audio may still contain music. Confirm source audio has no background music.';
      }
    } else if (profile.copyrightMusicRule === 'original-only') {
      if (hasAddedBgm || hasCustomAudio || hasSfx) {
        status = required ? 'failed' : 'warning';
        detail = 'Added BGM, custom audio, or SFX is active; campaign allows original audio only.';
        suggestedFix = {
          kind: 'mute-bgm-sfx',
          label: 'Use Original Audio Only',
          confirmMessage: 'Disable all added background music, custom audio, and SFX cues?',
          significant: true,
        };
      } else {
        status = 'passed';
        detail = 'Only original source audio is enabled.';
      }
    } else if (profile.copyrightMusicRule === 'royalty-free-only') {
      if (hasCustomAudio) {
        status = manualStatus === 'passed' ? 'passed' : 'warning';
        detail =
          manualStatus === 'passed'
            ? `Custom track "${clip.uploadedAudioName || 'Uploaded Audio'}" license confirmed by creator.`
            : `Custom audio "${clip.uploadedAudioName || 'Uploaded Audio'}" is attached — verify royalty-free license.`;
      } else if (hasAddedBgm && clip.backgroundMusicTrack === 'joyful-chess') {
        status = 'passed';
        detail = 'Using built-in royalty-free background track.';
      } else if (manualStatus === 'passed') {
        status = 'passed';
        detail = 'Creator confirmed original/clip audio complies with royalty-free requirement.';
      } else {
        status = 'warning';
        detail = 'No custom music added; verify original video contains only royalty-free audio.';
      }
    } else {
      status =
        manualStatus === 'passed' || manualStatus === 'failed' || manualStatus === 'warning'
          ? manualStatus
          : 'not_checked';
      detail =
        manualStatus === 'passed'
          ? 'Manually confirmed music compliance.'
          : 'Custom music policy requires manual verification.';
    }

    const musicDescMap: Record<CampaignMusicRule, string> = {
      none: 'None',
      'no-bgm': 'No background music allowed',
      'royalty-free-only': 'Royalty-free music only',
      'original-only': 'Original video audio only (no BGM or SFX)',
      custom: profile.copyrightMusicNotes || 'Custom copyright / music rule',
    };

    rules.push({
      id: 'copyright-music',
      group: 'restrictions',
      name: 'Copyright & Music Restrictions',
      description:
        profile.copyrightMusicNotes && profile.copyrightMusicRule !== 'custom'
          ? `${musicDescMap[profile.copyrightMusicRule]} — ${profile.copyrightMusicNotes}`
          : musicDescMap[profile.copyrightMusicRule],
      required,
      status,
      detail,
      manualConfirmable: true,
      suggestedFix,
    });
  }

  // ---------------- 6. SUBMISSION & AUDIENCE REQUIREMENTS ----------------
  for (let i = 0; i < (profile.audienceRequirements || []).length; i += 1) {
    const reqText = profile.audienceRequirements![i];
    const manualKey = `audience:${i}`;
    const manualStatus = manualMarks[manualKey];
    let status: CampaignRuleStatus = 'not_checked';
    let detail = 'Geographic or audience requirement cannot be auto-verified from video frames; confirm before submitting.';
    if (manualStatus === 'passed' || manualStatus === 'failed' || manualStatus === 'warning') {
      status = manualStatus;
      detail =
        manualStatus === 'passed'
          ? 'Manually confirmed by creator.'
          : manualStatus === 'failed'
          ? 'Marked as not meeting audience requirement.'
          : 'Marked with warning for manual verification.';
    }
    rules.push({
      id: manualKey,
      group: 'submission',
      name: 'Audience & Geographic Requirement',
      description: reqText,
      required: true,
      status,
      detail,
      manualConfirmable: true,
    });
  }

  for (let i = 0; i < (profile.submissionRequirements || []).length; i += 1) {
    const subText = profile.submissionRequirements![i];
    const manualKey = `submission:${i}`;
    const manualStatus = manualMarks[manualKey];
    let status: CampaignRuleStatus = 'not_checked';
    let detail = 'Submission step happens outside the editor; confirm once you are ready to submit.';
    if (manualStatus === 'passed' || manualStatus === 'failed' || manualStatus === 'warning') {
      status = manualStatus;
      detail =
        manualStatus === 'passed'
          ? 'Submission step confirmed by creator.'
          : manualStatus === 'failed'
          ? 'Marked as not meeting submission requirement.'
          : 'Marked with warning.';
    }
    rules.push({
      id: manualKey,
      group: 'submission',
      name: 'Submission Requirement',
      description: subText,
      required: true,
      status,
      detail,
      manualConfirmable: true,
    });
  }

  // ---------------- 7. OTHER / CUSTOM / UNCLEAR INSTRUCTIONS ----------------
  const extractedById = new Map((profile.extractedRules || []).map((r) => [r.id, r]));

  for (const customRule of profile.customInstructions) {
    const manualKey = `custom:${customRule.id}`;
    const manualStatus = manualMarks[manualKey];
    const extractedMeta = extractedById.get(customRule.id);
    const isUnclearRule = Boolean(extractedMeta?.isUnclear || extractedMeta?.confidence === 'unclear');
    const aiVerdict = hasFreshAiCheck ? aiCheck?.customRuleVerdicts?.[customRule.id] : undefined;

    let status: CampaignRuleStatus = isUnclearRule ? 'unclear' : 'not_checked';
    let detail = isUnclearRule
      ? 'Marked Unclear during rule analysis — review original campaign text and confirm manually.'
      : 'Not checked yet — verify manually or run AI Content Check.';
    let aiAssisted = false;

    if (manualStatus === 'passed' || manualStatus === 'failed' || manualStatus === 'warning') {
      status = manualStatus;
      detail =
        manualStatus === 'passed'
          ? 'Marked as compliant by creator.'
          : manualStatus === 'failed'
          ? 'Marked as failing by creator.'
          : 'Marked with warning by creator.';
    } else if (aiVerdict && !isUnclearRule) {
      status = aiVerdict.status;
      aiAssisted = true;
      detail = `AI-assisted (${aiCheck?.modelLabel || 'AI'}): ${aiVerdict.explanation} (Not guaranteed.)`;
    }

    rules.push({
      id: manualKey,
      group: extractedMeta?.group || 'other',
      name: extractedMeta?.name || (isUnclearRule ? 'Unclear Campaign Rule' : 'Campaign Instruction'),
      description: customRule.text,
      required: customRule.required,
      status,
      detail,
      confidence: extractedMeta?.confidence,
      sourceText: extractedMeta?.sourceText,
      aiAssisted,
      manualConfirmable: true,
    });
  }

  const counts = {
    total: rules.length,
    passed: rules.filter((r) => r.status === 'passed').length,
    failed: rules.filter((r) => r.status === 'failed').length,
    warnings: rules.filter((r) => r.status === 'warning').length,
    notChecked: rules.filter((r) => r.status === 'not_checked').length,
    unclear: rules.filter((r) => r.status === 'unclear').length,
    failedMandatory: rules.filter((r) => r.required && r.status === 'failed').length,
  };

  return {
    campaignId: profile.id,
    campaignName: profile.name,
    rules,
    counts,
    disclaimer:
      'Self-check summary based on extracted/configured rules. Unclear or unchecked rules require creator verification and do not guarantee campaign approval.',
  };
}

export function buildCampaignFixPatch(params: {
  fixKind: CampaignSuggestedFixKind;
  profile: CampaignProfile;
  project: VideoProject;
  clip: ClipCandidate;
  allProjects?: VideoProject[];
}): {
  clipPatch?: Partial<ClipCandidate>;
  nextExportQuality?: ExportQuality;
  summary: string;
} {
  const { fixKind, profile, project, clip, allProjects = [] } = params;

  switch (fixKind) {
    case 'set-aspect-ratio': {
      const targetAr = profile.requiredAspectRatio === 'any' ? '9:16' : profile.requiredAspectRatio;
      return {
        clipPatch: { aspectRatio: targetAr },
        summary: `Updated aspect ratio to ${targetAr}`,
      };
    }

    case 'trim-to-max': {
      const maxDur = Math.max(1, profile.maxDurationSec || 60);
      const nextEnd = Math.min(clip.endTime, Math.round((clip.startTime + maxDur) * 10) / 10);
      return {
        clipPatch: { endTime: Math.max(clip.startTime + 1, nextEnd) },
        summary: `Trimmed clip duration to ${maxDur}s`,
      };
    }

    case 'extend-to-min': {
      const minDur = Math.max(1, profile.minDurationSec || 10);
      let nextStart = clip.startTime;
      let nextEnd = Math.min(project.duration, Math.round((clip.startTime + minDur) * 10) / 10);
      if (nextEnd - nextStart < minDur) {
        nextStart = Math.max(0, Math.round((nextEnd - minDur) * 10) / 10);
      }
      return {
        clipPatch: { startTime: nextStart, endTime: nextEnd },
        summary: `Extended clip duration to ${(nextEnd - nextStart).toFixed(1)}s`,
      };
    }

    case 'set-min-quality': {
      const targetQ: ExportQuality = profile.minQuality === '720p' ? '720p' : '1080p';
      return {
        nextExportQuality: targetQ,
        summary: `Set export quality to ${targetQ}`,
      };
    }

    case 'set-target-platform': {
      const firstAllowed = profile.allowedPlatforms[0] || 'tiktok';
      return {
        clipPatch: { targetPlatform: firstAllowed },
        summary: `Selected target platform ${CAMPAIGN_PLATFORM_LABELS[firstAllowed]}`,
      };
    }

    case 'add-hashtags': {
      const existing = clip.socialCaption || '';
      const norm = normalizeForMatch(existing);
      const missing = profile.requiredHashtags.filter(
        (tag) => !norm.includes(normalizeHashtag(tag).toLowerCase())
      );
      const nextCaption = [existing.trim(), missing.join(' ')].filter(Boolean).join('\n');
      return {
        clipPatch: { socialCaption: nextCaption },
        summary: `Added ${missing.join(' ')} to post caption`,
      };
    }

    case 'add-mentions': {
      const existing = clip.socialCaption || '';
      const norm = normalizeForMatch(existing);
      const missing = profile.requiredMentions.filter(
        (m) => !norm.includes(normalizeMention(m).toLowerCase())
      );
      const nextCaption = [existing.trim(), missing.join(' ')].filter(Boolean).join(' ');
      return {
        clipPatch: { socialCaption: nextCaption },
        summary: `Added ${missing.join(' ')} to post caption`,
      };
    }

    case 'insert-required-text': {
      const combined = normalizeForMatch(
        [
          ...(clip.onScreenTexts || []).map((o) => o.text),
          clip.gamingHookBanner?.enabled ? clip.gamingHookBanner.text || '' : '',
          ...(clip.captionStyle !== 'none' ? clip.captions.map((c) => c.text) : []),
        ].join(' ')
      );
      const missing = profile.requiredOnScreenText.filter(
        (phrase) => !combined.includes(normalizeForMatch(phrase))
      );
      const phraseToInsert = missing.join(' · ') || profile.requiredOnScreenText[0] || '';
      const newItem = {
        id: `cmp_txt_${Math.random().toString(36).slice(2, 8)}`,
        text: phraseToInsert,
        start: Math.round(clip.startTime * 10) / 10,
        end: Math.round(Math.min(clip.endTime, clip.startTime + 4.5) * 10) / 10,
      };
      return {
        clipPatch: {
          onScreenTextEnabled: true,
          onScreenTexts: [...(clip.onScreenTexts || []), newItem],
        },
        summary: `Inserted required on-screen text "${phraseToInsert}"`,
      };
    }

    case 'insert-intro': {
      const introText = (profile.requiredIntroText || '').trim();
      const newItem = {
        id: `cmp_intro_${Math.random().toString(36).slice(2, 8)}`,
        text: introText,
        start: Math.round(clip.startTime * 10) / 10,
        end: Math.round(Math.min(clip.endTime, clip.startTime + 3.2) * 10) / 10,
      };
      return {
        clipPatch: {
          onScreenTextEnabled: true,
          onScreenTexts: [newItem, ...(clip.onScreenTexts || [])],
        },
        summary: `Inserted intro "${introText}"`,
      };
    }

    case 'insert-outro': {
      const outroText = (profile.requiredOutroText || '').trim();
      const outroAssetId = (profile.requiredOutroAssetProjectId || '').trim();
      const assetAvailable = outroAssetId
        ? allProjects.some((p) => p.id === outroAssetId)
        : false;
      const patch: Partial<ClipCandidate> = {};
      if (outroText) {
        const outroStart = Math.max(clip.startTime, Math.round((clip.endTime - 3.0) * 10) / 10);
        patch.onScreenTextEnabled = true;
        patch.onScreenTexts = [
          ...(clip.onScreenTexts || []),
          {
            id: `cmp_outro_${Math.random().toString(36).slice(2, 8)}`,
            text: outroText,
            start: outroStart,
            end: Math.round(clip.endTime * 10) / 10,
          },
        ];
      }
      if (assetAvailable) {
        patch.cropMode = 'split';
        patch.splitSource = 'project';
        patch.splitSecondaryProjectId = outroAssetId;
      }
      return {
        clipPatch: patch,
        summary: assetAvailable
          ? `Attached required outro asset${outroText ? ` & text "${outroText}"` : ''}`
          : `Inserted outro "${outroText}"`,
      };
    }

    case 'mute-bgm-sfx': {
      const patch: Partial<ClipCandidate> = {
        backgroundMusicEnabled: false,
        backgroundMusicTrack: 'none',
        uploadedAudioUrl: undefined,
        uploadedAudioName: undefined,
      };
      if (profile.copyrightMusicRule === 'original-only') {
        patch.sfxEnabled = false;
      }
      return {
        clipPatch: patch,
        summary:
          profile.copyrightMusicRule === 'original-only'
            ? 'Disabled BGM, uploaded audio, and SFX'
            : 'Disabled added background music and custom audio',
      };
    }

    case 'enable-captions': {
      return {
        clipPatch: {
          captionStyle: clip.captionStyle === 'none' ? 'clean' : clip.captionStyle,
        },
        summary: 'Enabled clip captions',
      };
    }

    case 'enable-profanity-censor': {
      return {
        clipPatch: { censorProfanity: true },
        summary: 'Enabled profanity censor',
      };
    }

    default:
      return { summary: 'No changes applied' };
  }
}
