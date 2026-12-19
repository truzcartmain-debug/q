import type { CaptionBeat, EndingEffect, SkullConfig } from '../types.ts';

export interface BuiltInEndingEmoji {
  id: string;
  name: string;
  mood: string;
  src: string;
  /** Relative path from workspace root for FFmpeg server-side export */
  filePath: string;
  /** Matching unicode fallback for Stamp Emoji (Busted/Wasted/TBC) */
  unicode: string;
  keywords: string[];
  /** Ending effect affinity bonus */
  effects?: EndingEffect[];
}

export const BUILT_IN_ENDING_EMOJIS: BuiltInEndingEmoji[] = [
  {
    id: 'king-skull',
    name: 'King Skull',
    mood: 'Cold / Savage',
    src: '/assets/aistudio/skull-troll-face-king-crown-purple-glow-eyes-png-transparent_d2ba60ab.webp',
    filePath: 'public/assets/aistudio/skull-troll-face-king-crown-purple-glow-eyes-png-transparent_d2ba60ab.webp',
    unicode: '💀',
    keywords: [
      'skull', 'dead', 'cold', 'savage', 'brutal', 'destroyed', 'cooked', 'aura',
      'king', 'goat', 'legend', 'legendary', 'phonk', 'dark', 'sigma', 'clutch',
      'final', 'boss', 'destroy', 'rip', 'khatam', 'tabahi', 'op', 'insane',
      'epic', 'victory', 'win', 'dominated', 'wasted', 'busted', 'edit', 'transition',
    ],
    effects: ['skull', 'wasted'],
  },
  {
    id: 'pointing-laugh',
    name: 'Point & Laugh',
    mood: 'Roast / Hilarious',
    src: '/assets/aistudio/pointing-and-laughing-in-tears-blue-emoji-blue_bb18dc19.png',
    filePath: 'public/assets/aistudio/pointing-and-laughing-in-tears-blue-emoji-blue_bb18dc19.png',
    unicode: '😂',
    keywords: [
      'laugh', 'laughing', 'lol', 'lmao', 'roast', 'roasted', 'clown', 'funny',
      'hilarious', 'joke', 'comedy', 'meme', 'hasi', 'hans', 'mazak', 'pagal',
      'tears', 'crying laughing', 'ratio', 'embarrassing', 'silly', 'goofy',
      'haha', 'bakchodi', 'comeback', 'karma', 'busted',
    ],
    effects: ['busted'],
  },
  {
    id: 'holding-laugh',
    name: 'Holding It In',
    mood: 'Awkward / Try Not To Laugh',
    src: '/assets/aistudio/holding-it-in-blue-emoji-blue_dbcafa1e.png',
    filePath: 'public/assets/aistudio/holding-it-in-blue-emoji-blue_dbcafa1e.png',
    unicode: '🤭',
    keywords: [
      'holding', 'awkward', 'try not to laugh', 'suppress', 'burst', 'serious',
      'trying', 'normal', 'act normal', 'giggle', 'smirk', 'chup', 'rok',
      'hasi rok', 'weird', 'cringe', 'uncomfortable', 'reaction', 'live',
      'stream', 'streamer', 'caught', 'stare', 'pause',
    ],
  },
  {
    id: 'shock',
    name: 'Jaw Drop Shock',
    mood: 'Shock / OMG',
    src: '/assets/aistudio/shock-blue-emoji-blue_d29d7cb8.png',
    filePath: 'public/assets/aistudio/shock-blue-emoji-blue_d29d7cb8.png',
    unicode: '😱',
    keywords: [
      'shock', 'shocked', 'omg', 'whoa', 'woah', 'what', 'unreal', 'unbelievable',
      'insane', 'wild', 'crazy', 'twist', 'plot twist', 'revealed', 'reveal',
      'sudden', 'jumpscare', 'scared', 'alert', 'kya', 'arey', 'sach', 'scream',
      'wow', 'stunned', 'jaw', 'drop', 'freak', 'panic',
    ],
  },
  {
    id: 'in-shock',
    name: 'In Shock Gasp',
    mood: 'Disbelief / Speechless',
    src: '/assets/aistudio/in-shock-blue-emoji-blue_9e8840ab.png',
    filePath: 'public/assets/aistudio/in-shock-blue-emoji-blue_9e8840ab.png',
    unicode: '😨',
    keywords: [
      'disbelief', 'speechless', 'no way', 'gasp', 'horrified', 'frozen', 'nah',
      'ain\'t no way', 'nahi', 'bhagwan', 'oh no', 'realize', 'realized',
      'discovered', 'secret', 'caught in 4k', 'exposed', 'wait what', 'trauma',
      'nightmare', 'fear', 'scary', 'horror', 'ghost', 'terrified',
    ],
  },
  {
    id: 'instant-regret',
    name: 'Instant Regret',
    mood: 'Fail / Oof / Mistake',
    src: '/assets/aistudio/instant-regret-with-hands-on-head-blue-emoji-blue_cfabca37.png',
    filePath: 'public/assets/aistudio/instant-regret-with-hands-on-head-blue-emoji-blue_cfabca37.png',
    unicode: '🤦',
    keywords: [
      'regret', 'instant regret', 'fail', 'failed', 'mistake', 'oops', 'mess',
      'messed up', 'lost', 'loss', 'choke', 'choked', 'miss', 'missed', 'bug',
      'error', 'broke', 'crash', 'crashed', 'wrong', 'disaster', 'rip', 'oof',
      'bruh', 'galti', 'barbad', 'fas gaya', 'ruined', 'forgot', 'late', 'deadline',
      'stress', 'headache', 'panic', 'gameover', 'over', 'eliminated', 'fumble',
    ],
    effects: ['wasted', 'busted'],
  },
  {
    id: 'thinking',
    name: 'Thinking Hmm',
    mood: 'Curious / Skeptical',
    src: '/assets/aistudio/thinking-blue-face-blue_a83ed8ba.png',
    filePath: 'public/assets/aistudio/thinking-blue-face-blue_a83ed8ba.png',
    unicode: '🤔',
    keywords: [
      'think', 'thinking', 'hmm', 'why', 'how', 'question', 'wonder', 'curious',
      'sus', 'suspicious', 'doubt', 'explain', 'theory', 'fact', 'truth', 'idea',
      'brain', 'logic', 'sense', 'wait', 'meaning', 'understand', 'kyun', 'kaise',
      'soch', 'socho', 'actually', 'science', 'mystery', 'puzzle', 'clue',
    ],
    effects: ['tbc'],
  },
  {
    id: 'shrug',
    name: 'Uncertain Shrug',
    mood: 'Confused / Idk',
    src: '/assets/aistudio/uncertain-_-shrug-blue-emoji-blue_e958ffa7.png',
    filePath: 'public/assets/aistudio/uncertain-_-shrug-blue-emoji-blue_e958ffa7.png',
    unicode: '🤷',
    keywords: [
      'idk', 'shrug', 'confused', 'confusion', 'uncertain', 'maybe', 'guess',
      'random', 'whatever', 'who knows', 'lost', 'pata nahi', 'samajh nahi',
      'kya karun', 'happens', 'normal', 'eh', 'weird', 'awkward', 'blank',
      'helpless', 'buffer', 'buffering', 'no clue', 'didn\'t know',
    ],
  },
  {
    id: 'secret-hush',
    name: 'Secret Hush',
    mood: 'Quiet / Secret / Plot',
    src: '/assets/aistudio/secret-keep-quiet-hush-mewing-blue-emoji-blue_cd5add3f.png',
    filePath: 'public/assets/aistudio/secret-keep-quiet-hush-mewing-blue-emoji-blue_cd5add3f.png',
    unicode: '🤫',
    keywords: [
      'secret', 'quiet', 'hush', 'shush', 'shh', 'silent', 'silence', 'whisper',
      'nobody', 'tell anyone', 'hide', 'hidden', 'stealth', 'sneaky', 'hack',
      'trick', 'tip', 'cheat', 'glitch', 'raaz', 'chupke', 'gatekeep', 'private',
      'underrated', 'leaked', 'leak', 'don\'t tell', 'listen', 'rule',
    ],
  },
  {
    id: 'mewing',
    name: 'Mewing Locked In',
    mood: 'Sigma / Flex / Smooth',
    src: '/assets/aistudio/mewing-blue-emoji-blue_6e786090.png',
    filePath: 'public/assets/aistudio/mewing-blue-emoji-blue_6e786090.png',
    unicode: '🗿',
    keywords: [
      'mewing', 'mew', 'jawline', 'locked in', 'lock in', 'focus', 'focused',
      'sigma', 'chad', 'alpha', 'mog', 'mogging', 'flex', 'gym', 'workout',
      'grind', 'discipline', 'confidence', 'confident', 'boss', 'money', 'rich',
      'ceo', 'success', 'winner', 'comeback', 'unbothered', 'chill', 'calm',
      'silent move', 'glow up', 'looksmax', 'respect', 'dominant', 'attitude',
    ],
  },
  {
    id: 'troll-face',
    name: 'Troll Grin',
    mood: 'Smug / Prank / Gotcha',
    src: '/assets/aistudio/troll-face-blue-emoji-blue_57fd789a.png',
    filePath: 'public/assets/aistudio/troll-face-blue-emoji-blue_57fd789a.png',
    unicode: '😈',
    keywords: [
      'troll', 'trolling', 'prank', 'gotcha', 'smug', 'evil', 'grin', 'tricked',
      'trick', 'baited', 'bait', 'jebaited', 'smart', 'genius', 'outplay',
      'outplayed', 'sly', 'cunning', 'cheeky', 'mischief', 'setup', 'trap',
      'planned', 'plan', 'scam', 'fooled', 'played', 'finesse', 'chaos',
    ],
  },
  {
    id: 'ok-sign',
    name: 'Unimpressed OK',
    mood: 'Sarcastic / Done / Meh',
    src: '/assets/aistudio/ok-sign-blue-emoji-blue_b0559dc1.png',
    filePath: 'public/assets/aistudio/ok-sign-blue-emoji-blue_b0559dc1.png',
    unicode: '👌',
    keywords: [
      'ok', 'okay', 'sure', 'fine', 'whatever', 'meh', 'boring', 'unimpressed',
      'sarcastic', 'sarcasm', 'done', 'over it', 'tired', 'sleep', 'mood',
      'yeah right', 'cool story', 'alright', 'theek hai', 'accha', 'bas',
      'mid', 'basic', 'nothing', 'typical', 'everyday', 'same', 'again',
    ],
  },
  {
    id: 'rose-rizz',
    name: 'Rose Rizz',
    mood: 'Flirt / Smooth / Love',
    src: '/assets/aistudio/rose-in-teeth-blue-emoji-blue_394dec4b.png',
    filePath: 'public/assets/aistudio/rose-in-teeth-blue-emoji-blue_394dec4b.png',
    unicode: '🌹',
    keywords: [
      'rizz', 'love', 'rose', 'romantic', 'romance', 'flirt', 'flirting', 'cute',
      'charm', 'charming', 'crush', 'date', 'dating', 'girlfriend', 'boyfriend',
      'wife', 'husband', 'couple', 'relationship', 'sweet', 'handsome', 'pretty',
      'beautiful', 'pyar', 'ishq', 'mohabbat', 'dil', 'smooth', 'pickup', 'kiss',
      'compliment', 'marry', 'wedding', 'valentine', 'adorable',
    ],
  },
  {
    id: 'bandaged-heart',
    name: 'Bandaged Heart',
    mood: 'Emotional / Hurt / Healing',
    src: '/assets/aistudio/c6ef7ee1fb9ad051481b3c7d36f5af8f_edb167c1.png',
    filePath: 'public/assets/aistudio/c6ef7ee1fb9ad051481b3c7d36f5af8f_edb167c1.png',
    unicode: '❤️‍🩹',
    keywords: [
      'heartbreak', 'broken', 'broken heart', 'hurt', 'pain', 'sad', 'cry',
      'crying', 'emotional', 'miss you', 'missed', 'alone', 'lonely', 'healing',
      'heal', 'recovery', 'sorry', 'goodbye', 'bye', 'leave', 'left', 'betray',
      'betrayal', 'trust', 'fake', 'dukh', 'dard', 'rona', 'yaad', 'breakup',
      'depressed', 'mental', 'struggle', 'deep', 'hit hard', 'reality', 'life',
      'regretful', 'tears', 'feelings', 'friendzone', 'rejected', 'rejection',
    ],
  },
];

const EMOJI_BY_ID = new Map<string, BuiltInEndingEmoji>(
  BUILT_IN_ENDING_EMOJIS.map((item) => [item.id, item])
);

const EMOJI_BY_SRC = new Map<string, BuiltInEndingEmoji>(
  BUILT_IN_ENDING_EMOJIS.map((item) => [item.src, item])
);

export function getBuiltInEndingEmojiById(id?: string | null): BuiltInEndingEmoji | null {
  if (!id) return null;
  return EMOJI_BY_ID.get(id) || null;
}

export function getBuiltInEndingEmojiBySrc(src?: string | null): BuiltInEndingEmoji | null {
  if (!src) return null;
  return EMOJI_BY_SRC.get(src) || null;
}

export function resolveBuiltInEndingStickerFilePath(idOrSrc?: string | null): string | null {
  if (!idOrSrc) return null;
  const hit = EMOJI_BY_ID.get(idOrSrc) || EMOJI_BY_SRC.get(idOrSrc);
  return hit ? hit.filePath : null;
}

export interface AutoEndingEmojiContext {
  id?: string;
  title?: string;
  hook?: string;
  reason?: string;
  category?: string;
  endingEffect?: EndingEffect;
  onScreenTexts?: Array<{ text?: string }>;
  captions?: CaptionBeat[];
  reactions?: Array<{ emotion?: string; time?: number }>;
  startTime?: number;
  endTime?: number;
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function countKeywordHits(haystack: string, keyword: string): number {
  if (!haystack || !keyword) return 0;
  const lowerKw = keyword.toLowerCase();
  if (lowerKw.includes(' ') || lowerKw.includes("'")) {
    return haystack.includes(lowerKw) ? 1 : 0;
  }
  const escaped = lowerKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b${escaped}\\b`, 'i');
  return re.test(haystack) ? 1 : 0;
}

/**
 * Automatically selects the best matching reaction sticker from the 14 built-in
 * emojis based on the clip's ending beat, captions, reactions, title, and mood.
 */
export function pickAutoEndingEmoji(ctx: AutoEndingEmojiContext): {
  emoji: BuiltInEndingEmoji;
  reason: string;
} {
  const safeStart = Number.isFinite(ctx.startTime) ? Number(ctx.startTime) : 0;
  const safeEnd = Number.isFinite(ctx.endTime) ? Number(ctx.endTime) : safeStart + 10;
  const dur = Math.max(1, safeEnd - safeStart);
  const lateThreshold = safeStart + dur * 0.62;

  const captions = Array.isArray(ctx.captions) ? ctx.captions : [];
  const lateCaptionsText = captions
    .filter((c) => c && typeof c.text === 'string' && c.end >= lateThreshold)
    .map((c) => c.text)
    .join(' ')
    .toLowerCase();
  const fullCaptionsText = captions
    .map((c) => (c?.text || ''))
    .join(' ')
    .toLowerCase();
  const overlayText = (ctx.onScreenTexts || [])
    .map((o) => o?.text || '')
    .join(' ')
    .toLowerCase();
  const metaText = [ctx.title, ctx.hook, ctx.reason, ctx.category]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const reactionText = (ctx.reactions || [])
    .map((r) => r?.emotion || '')
    .join(' ')
    .toLowerCase();

  let best: BuiltInEndingEmoji = BUILT_IN_ENDING_EMOJIS[0];
  let bestScore = -1;
  let bestMatchedWord = '';

  for (const emoji of BUILT_IN_ENDING_EMOJIS) {
    let score = 0;
    let matchedWord = '';

    if (ctx.endingEffect && emoji.effects?.includes(ctx.endingEffect)) {
      score += 1.4;
    }

    for (const kw of emoji.keywords) {
      const lateHit = countKeywordHits(lateCaptionsText, kw);
      const reactHit = countKeywordHits(reactionText, kw);
      const overlayHit = countKeywordHits(overlayText, kw);
      const metaHit = countKeywordHits(metaText, kw);
      const capHit = countKeywordHits(fullCaptionsText, kw);

      if (lateHit) {
        score += 3.2;
        if (!matchedWord) matchedWord = kw;
      }
      if (reactHit) {
        score += 2.8;
        if (!matchedWord) matchedWord = kw;
      }
      if (overlayHit) {
        score += 2.2;
        if (!matchedWord) matchedWord = kw;
      }
      if (metaHit) {
        score += 2.0;
        if (!matchedWord) matchedWord = kw;
      }
      if (capHit && !lateHit) {
        score += 1.0;
        if (!matchedWord) matchedWord = kw;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = emoji;
      bestMatchedWord = matchedWord;
    }
  }

  // If no strong keyword match, fall back deterministically by endingEffect or content hash
  if (bestScore <= 1.5) {
    if (ctx.endingEffect === 'busted') {
      return { emoji: EMOJI_BY_ID.get('pointing-laugh')!, reason: 'Matched Busted vibe' };
    }
    if (ctx.endingEffect === 'wasted') {
      return { emoji: EMOJI_BY_ID.get('instant-regret')!, reason: 'Matched Wasted vibe' };
    }
    if (ctx.endingEffect === 'tbc') {
      return { emoji: EMOJI_BY_ID.get('thinking')!, reason: 'Matched suspense ending' };
    }
    const seedText = `${ctx.id || ''}|${ctx.title || ''}|${ctx.hook || ''}|${fullCaptionsText.slice(0, 60)}`;
    if (seedText.replace(/\|/g, '').trim()) {
      const pool = [
        'king-skull',
        'pointing-laugh',
        'shock',
        'holding-laugh',
        'thinking',
        'mewing',
        'troll-face',
        'instant-regret',
      ];
      const pickId = pool[stableHash(seedText) % pool.length];
      return {
        emoji: EMOJI_BY_ID.get(pickId) || BUILT_IN_ENDING_EMOJIS[0],
        reason: 'Auto-matched for clip',
      };
    }
  }

  return {
    emoji: best,
    reason: bestMatchedWord ? `Matched "${bestMatchedWord}"` : `Matched ${best.mood.toLowerCase()} vibe`,
  };
}

export function resolveEndingSticker(
  skullConfig: SkullConfig | null | undefined,
  ctx: AutoEndingEmojiContext
): {
  mode: 'custom' | 'manual' | 'auto' | 'default';
  src: string;
  filePath?: string;
  name: string;
  assetId?: string;
  reason?: string;
} {
  if (
    skullConfig?.customImageDataUrl &&
    /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(skullConfig.customImageDataUrl)
  ) {
    return {
      mode: 'custom',
      src: skullConfig.customImageDataUrl,
      name: skullConfig.customImageName || 'Custom Image',
      assetId: skullConfig.customImageId,
    };
  }

  // Explicitly pinned built-in emoji sticker
  if (skullConfig?.autoEmoji === false && skullConfig?.builtInAssetId) {
    const manual = getBuiltInEndingEmojiById(skullConfig.builtInAssetId);
    if (manual) {
      return {
        mode: 'manual',
        src: manual.src,
        filePath: manual.filePath,
        name: manual.name,
        assetId: manual.id,
        reason: manual.mood,
      };
    }
  }

  // Auto-choose from the 14 built-in emojis by default (unless explicitly disabled)
  if (skullConfig?.autoEmoji !== false) {
    const picked = pickAutoEndingEmoji(ctx);
    return {
      mode: 'auto',
      src: picked.emoji.src,
      filePath: picked.emoji.filePath,
      name: picked.emoji.name,
      assetId: picked.emoji.id,
      reason: picked.reason,
    };
  }

  if (skullConfig?.builtInAssetId) {
    const manual = getBuiltInEndingEmojiById(skullConfig.builtInAssetId);
    if (manual) {
      return {
        mode: 'manual',
        src: manual.src,
        filePath: manual.filePath,
        name: manual.name,
        assetId: manual.id,
        reason: manual.mood,
      };
    }
  }

  return {
    mode: 'default',
    src: '/assets/ending-skull.png',
    filePath: 'public/assets/ending-skull.png',
    name: 'Default Skull Asset',
  };
}
