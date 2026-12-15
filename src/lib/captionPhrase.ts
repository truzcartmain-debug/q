import type {
  AiRewritePlatform,
  AiRewriteTone,
  CaptionBeat,
  CaptionMode,
  CaptionWord,
} from '../types.ts';

export const MIN_CAPTION_MAX_WORDS = 1;
export const MAX_CAPTION_MAX_WORDS = 8;
export const DEFAULT_CAPTION_MAX_WORDS = 4;

export function clampCaptionMaxWords(
  value: unknown,
  fallback = DEFAULT_CAPTION_MAX_WORDS
): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_CAPTION_MAX_WORDS, Math.min(MAX_CAPTION_MAX_WORDS, Math.round(num)));
}

export function resolveEffectiveMaxWords(
  captionMode?: CaptionMode,
  captionMaxWords?: number
): number {
  if (captionMode === 'single-word') return 1;
  return clampCaptionMaxWords(captionMaxWords, DEFAULT_CAPTION_MAX_WORDS);
}

/**
 * Generates character-weighted per-word timings across [start, end]
 * when beat.words is absent or doesn't match the beat's word count.
 */
export function resolveWordSpansForBeat(beat: CaptionBeat): CaptionWord[] {
  const text = String(beat.text || '')
    .replace(/\s+/g, ' ')
    .trim();
  const rawWords = text ? text.split(' ').filter(Boolean) : [];
  if (rawWords.length === 0) return [];

  const safeStart = Number.isFinite(beat.start) ? beat.start : 0;
  const safeEnd = Math.max(safeStart + 0.06, Number.isFinite(beat.end) ? beat.end : safeStart + 0.5);

  if (Array.isArray(beat.words) && beat.words.length === rawWords.length) {
    const firstStart = Number(beat.words[0]?.start);
    const lastEnd = Number(beat.words[beat.words.length - 1]?.end);
    if (
      Number.isFinite(firstStart) &&
      Number.isFinite(lastEnd) &&
      lastEnd > safeStart - 0.5 &&
      firstStart < safeEnd + 0.5
    ) {
      let cursor = safeStart;
      const mapped = rawWords.map((w, idx) => {
        const rw = beat.words![idx];
        const wStart = Math.max(cursor, Math.min(safeEnd - 0.04, Number(rw.start)));
        const wEnd = Math.max(wStart + 0.04, Math.min(safeEnd, Number(rw.end)));
        cursor = wEnd;
        return {
          word: w,
          start: Number(wStart.toFixed(3)),
          end: Number(wEnd.toFixed(3)),
        };
      });
      const span = (mapped[mapped.length - 1]?.end ?? 0) - (mapped[0]?.start ?? 0);
      if (span >= Math.min(0.12, (safeEnd - safeStart) * 0.45)) {
        return mapped;
      }
    }
  }

  const totalDur = Math.max(0.06 * rawWords.length, safeEnd - safeStart);
  const weights = rawWords.map((w) => Math.max(2, w.replace(/[^a-z0-9]/gi, '').length) + 1.5);
  const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));

  let cursor = safeStart;
  return rawWords.map((word, idx) => {
    const wDur =
      idx === rawWords.length - 1
        ? Math.max(0.04, safeEnd - cursor)
        : (weights[idx] / totalWeight) * totalDur;
    const wEnd = Math.min(safeEnd, Math.max(cursor + 0.04, cursor + wDur));
    const item: CaptionWord = {
      word,
      start: Number(cursor.toFixed(3)),
      end: Number(wEnd.toFixed(3)),
    };
    cursor = wEnd;
    return item;
  });
}

function splitWordListBalanced(words: CaptionWord[], maxWords: number): CaptionWord[][] {
  if (words.length === 0) return [];
  if (maxWords <= 1) return words.map((w) => [w]);
  if (words.length <= maxWords) return [words];

  const chunkCount = Math.ceil(words.length / maxWords);
  const baseSize = Math.floor(words.length / chunkCount);
  const remainder = words.length % chunkCount;

  const chunks: CaptionWord[][] = [];
  let offset = 0;
  for (let i = 0; i < chunkCount; i++) {
    const size = baseSize + (i < remainder ? 1 : 0);
    chunks.push(words.slice(offset, offset + size));
    offset += size;
  }
  return chunks;
}

function findMatchingEmphasisInWords(
  words: CaptionWord[],
  emphasisWord?: string
): string | undefined {
  const emp = String(emphasisWord || '').trim();
  if (!emp) return undefined;
  const empLower = emp.toLowerCase();
  const empClean = empLower.replace(/[^a-z0-9']/gi, '');
  const hit = words.find((w) => {
    const raw = w.word.toLowerCase();
    const clean = raw.replace(/[^a-z0-9']/gi, '');
    return clean === empClean || raw.includes(empLower);
  });
  return hit ? emp : undefined;
}

/**
 * Non-destructively regroups CaptionBeat[] so no rendered beat exceeds `maxWords`.
 * - Preserves exact beat IDs when a beat is unchanged (1:1 mapping), keeping per-word custom color maps intact.
 * - Splits beats longer than `maxWords` into balanced chunks while preserving accurate per-word timestamps.
 * - Optionally merges closely adjacent short beats when `maxWords >= 2` so raising maxWords above existing beat size visibly forms longer phrases.
 */
export function applyMaxWordsToCaptionBeats(
  beats: CaptionBeat[],
  opts?: {
    captionMode?: CaptionMode;
    captionMaxWords?: number;
    splitSingleWordBeats?: boolean;
  }
): CaptionBeat[] {
  if (!Array.isArray(beats) || beats.length === 0) return [];

  const effectiveMax = resolveEffectiveMaxWords(opts?.captionMode, opts?.captionMaxWords);

  // For standard single-word animations, ClipPlayer & buildAssContent already step word-by-word
  // across wordTimings within each beat; only split down to 1-word beats when requested (e.g. dual-line or SRT).
  if (opts?.captionMode === 'single-word' && !opts?.splitSingleWordBeats) {
    return beats;
  }

  // Step 1: Optionally merge consecutive short beats when effectiveMax >= 2
  // so sliding Max Words UP (e.g. from 3 to 5 or 6) combines short segments cleanly.
  const mergedInput: Array<{ beat: CaptionBeat; words: CaptionWord[]; wasMerged: boolean }> = [];

  for (const beat of beats) {
    const words = resolveWordSpansForBeat(beat);
    if (words.length === 0) continue;

    const prev = mergedInput[mergedInput.length - 1];
    const hasManualLines =
      beat.line1 !== undefined ||
      beat.line2 !== undefined ||
      (prev?.beat.line1 !== undefined || prev?.beat.line2 !== undefined);

    if (
      prev &&
      effectiveMax >= 2 &&
      !hasManualLines &&
      prev.words.length + words.length <= effectiveMax
    ) {
      const prevEnd = prev.words[prev.words.length - 1].end;
      const curStart = words[0].start;
      const curEnd = words[words.length - 1].end;
      const prevStart = prev.words[0].start;
      const gapSec = curStart - prevEnd;
      const combinedSpanSec = curEnd - prevStart;
      const prevEndsSentence = /[.!?]$/.test(prev.words[prev.words.length - 1].word.trim());

      if (gapSec >= -0.05 && gapSec <= 0.35 && combinedSpanSec <= 4.6 && !prevEndsSentence) {
        const combinedWords = [...prev.words, ...words];
        prev.words = combinedWords;
        prev.wasMerged = true;
        prev.beat = {
          id: `${prev.beat.id}__m`,
          start: combinedWords[0].start,
          end: combinedWords[combinedWords.length - 1].end,
          text: combinedWords.map((w) => w.word).join(' '),
          emphasisWord: prev.beat.emphasisWord || beat.emphasisWord,
          words: combinedWords,
        };
        continue;
      }
    }

    mergedInput.push({ beat, words, wasMerged: false });
  }

  // Step 2: Split any beat exceeding effectiveMax into balanced <= effectiveMax chunks
  const result: CaptionBeat[] = [];
  for (const entry of mergedInput) {
    const { beat, words, wasMerged } = entry;
    if (words.length <= effectiveMax) {
      if (!wasMerged) {
        result.push(beat);
      } else {
        result.push({
          ...beat,
          emphasisWord: findMatchingEmphasisInWords(words, beat.emphasisWord),
        });
      }
      continue;
    }

    const chunks = splitWordListBalanced(words, effectiveMax);
    chunks.forEach((chunk, chunkIdx) => {
      if (chunk.length === 0) return;
      result.push({
        id: `${beat.id}__w${chunkIdx}`,
        start: chunk[0].start,
        end: chunk[chunk.length - 1].end,
        text: chunk.map((w) => w.word).join(' '),
        emphasisWord: findMatchingEmphasisInWords(chunk, beat.emphasisWord),
        words: chunk,
      });
    });
  }

  return result;
}

export function buildHashtagListFromTopic(
  title: string,
  speech: string,
  platform: AiRewritePlatform = 'all',
  customFocus = ''
): string[] {
  const stopWords = new Set([
    'this',
    'that',
    'with',
    'from',
    'what',
    'when',
    'where',
    'which',
    'about',
    'there',
    'their',
    'they',
    'them',
    'have',
    'just',
    'your',
    'youre',
    'until',
    'watch',
    'must',
    'here',
    'clip',
    'moment',
  ]);
  const tokens = `${customFocus} ${title} ${speech}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));

  const uniqueTopicTags: string[] = [];
  for (const tok of tokens) {
    const tag = `#${tok}`;
    if (!uniqueTopicTags.includes(tag)) {
      uniqueTopicTags.push(tag);
    }
    if (uniqueTopicTags.length >= 3) break;
  }

  const platformTags =
    platform === 'shorts'
      ? ['#shorts', '#youtubeshorts', '#viral']
      : platform === 'reels'
      ? ['#reels', '#instagramreels', '#viral']
      : platform === 'tiktok'
      ? ['#fyp', '#tiktok', '#viral']
      : ['#shorts', '#reels', '#fyp'];

  const combined = [...uniqueTopicTags, ...platformTags];
  return Array.from(new Set(combined)).slice(0, 5);
}

export function formatSocialCaptionWithHashtags(
  caption: string,
  hashtags?: string[],
  includeHashtags = true
): string {
  const cleanCaption = String(caption || '').trim();
  if (!includeHashtags || !Array.isArray(hashtags) || hashtags.length === 0) {
    return cleanCaption;
  }
  const missingTags = hashtags
    .map((h) => {
      const t = String(h || '').trim();
      if (!t) return '';
      return t.startsWith('#') ? t : `#${t.replace(/^#+/, '')}`;
    })
    .filter((t) => t.length > 1 && !cleanCaption.toLowerCase().includes(t.toLowerCase()));

  if (missingTags.length === 0) return cleanCaption;
  return cleanCaption ? `${cleanCaption}\n\n${missingTags.join(' ')}` : missingTags.join(' ');
}

const GENERIC_SHORT_ONSCREEN_CLICHES = new Set([
  'watch this',
  'wait for it',
  'wait for the twist',
  'wait for the end',
  'look closely',
  'nobody expected this',
  'hot take',
  'stop scrolling',
  '0 to 100 real quick',
  'save this tip',
  'do this instead',
  'stop making this mistake',
  "don't miss this",
  'dont miss this',
]);

export function pickFullOnScreenText(
  onScreenBanner?: string,
  title?: string,
  hook?: string
): string {
  const cleanBanner = String(onScreenBanner || '').replace(/\s+/g, ' ').trim();
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
  const cleanHook = String(hook || '').replace(/\s+/g, ' ').trim();

  const bannerWords = cleanBanner ? cleanBanner.split(' ').filter(Boolean) : [];
  const titleWords = cleanTitle ? cleanTitle.split(' ').filter(Boolean) : [];
  const normalizedBanner = cleanBanner.toLowerCase().replace(/[!?.]+$/g, '').trim();

  const isWeakOrGeneric =
    !cleanBanner ||
    GENERIC_SHORT_ONSCREEN_CLICHES.has(normalizedBanner) ||
    (bannerWords.length < 5 && titleWords.length >= 4);

  if (isWeakOrGeneric) {
    if (cleanTitle) return cleanTitle;
    if (cleanHook) return cleanHook;
  }

  return cleanBanner || cleanTitle || cleanHook || 'Wait Until You See How This Plays Out';
}

export function buildLocalTitleAndCaptionOptions(params: {
  title: string;
  hook: string;
  speech: string;
  tone: AiRewriteTone;
  platform?: AiRewritePlatform;
  includeHashtags?: boolean;
  customFocus?: string;
  anglePrefix: string;
}) {
  const {
    title,
    hook,
    speech,
    tone,
    platform = 'all',
    includeHashtags = true,
    customFocus = '',
    anglePrefix,
  } = params;

  const base = (customFocus || title || 'This Moment')
    .replace(/·.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const shortBase = base.slice(0, 48) || 'This Moment';
  const tags = includeHashtags ? buildHashtagListFromTopic(title, speech, platform, customFocus) : [];
  const speechSnippet = speech ? speech.split(/\s+/).slice(0, 12).join(' ') : '';

  const templates =
    tone === 'curiosity'
      ? [
          {
            title: `Nobody Expected What Happened Next: ${shortBase}`,
            caption: `Wait for the turn right after "${speechSnippet || shortBase}" — would you have seen this coming?`,
            hook: hook || `Wait until you hear how ${shortBase} actually played out.`,
            angle: `${anglePrefix} · Curiosity`,
            onScreenBanner: `Nobody Saw The Real Twist Coming In ${shortBase}`,
          },
          {
            title: `The Hidden Detail in ${shortBase}`,
            caption: `Rewatch the first 3 seconds closely. Most people completely miss why this moment blew up.`,
            hook: 'Rewatch the opening second — here is what almost everyone misses.',
            angle: 'Secret Detail',
            onScreenBanner: `The Hidden Detail Almost Everyone Missed In ${shortBase}`,
          },
          {
            title: `Why Everyone Is Replaying ${shortBase}`,
            caption: `That reaction at the end says it all. Drop a comment if you spotted the switch-up early.`,
            hook: `Watch the exact second everything shifts during ${shortBase}.`,
            angle: 'Open Loop',
            onScreenBanner: `Why You Should Never Judge ${shortBase} Too Fast`,
          },
        ]
      : tone === 'bold'
      ? [
          {
            title: `Unpopular Opinion About ${shortBase}`,
            caption: `Someone finally had to say it out loud. Agree or disagree in the comments.`,
            hook: hook || `Most people get ${shortBase} completely backwards.`,
            angle: `${anglePrefix} · Bold Take`,
            onScreenBanner: `Why Most People Get ${shortBase} Completely Wrong`,
          },
          {
            title: `Stop Scrolling — ${shortBase} Changes Everything`,
            caption: `No filter, no holding back. Save this before it disappears from your feed.`,
            hook: 'Zero fluff — watch this breakdown from start to finish.',
            angle: 'Pattern Interrupt',
            onScreenBanner: `This ${shortBase} Moment Completely Changes Everything You Thought`,
          },
          {
            title: `This ${shortBase} Moment Went 0 to 100`,
            caption: `The energy shift halfway through is unreal. Share this with someone who needs to see it.`,
            hook: 'Watch how fast the tension spikes right here.',
            angle: 'High Tension',
            onScreenBanner: `How ${shortBase} Went From Zero To Unbelievable`,
          },
        ]
      : tone === 'educational'
      ? [
          {
            title: `3 Things to Learn From ${shortBase}`,
            caption: `Quick breakdown you can apply immediately. Save this clip so you do not forget the takeaway.`,
            hook: hook || `Here is the exact breakdown behind ${shortBase}.`,
            angle: `${anglePrefix} · Value`,
            onScreenBanner: `Three Smart Lessons You Can Take From ${shortBase}`,
          },
          {
            title: `How ${shortBase} Actually Works (In Under 30s)`,
            caption: `Simple breakdown without the fluff. Which part helped you the most?`,
            hook: 'Here is the step most people skip when trying this.',
            angle: 'Quick Breakdown',
            onScreenBanner: `The Exact Breakdown Behind How ${shortBase} Really Works`,
          },
          {
            title: `Avoid This Common Mistake With ${shortBase}`,
            caption: `Once you notice this pattern, you cannot unsee it. Bookmark for later.`,
            hook: 'Stop doing it the hard way — watch this 10-second fix.',
            angle: 'Mistake Fix',
            onScreenBanner: `Stop Making This One Costly Mistake With ${shortBase}`,
          },
        ]
      : [
          {
            title: `${shortBase} (Wait For the Ending)`,
            caption: `Watch all the way to the final second — this moment was too good not to clip.`,
            hook: hook || `Watch what happens right here during ${shortBase}.`,
            angle: `${anglePrefix} · Viral`,
            onScreenBanner: `The Most Unpredictable ${shortBase} Moment You Will Watch`,
          },
          {
            title: `Wait Until The End: ${shortBase}`,
            caption: `Hold on till the end, the payoff is worth every second. Tag a friend who needs to see this.`,
            hook: 'Give this 5 seconds — the ending catches everyone off guard.',
            angle: 'Retention Hook',
            onScreenBanner: `You Will Not Believe How ${shortBase} Ends Here`,
          },
          {
            title: `Best Moment From ${shortBase}`,
            caption: `Hands down the cleanest highlight from the whole session. Rate this 1–10 below.`,
            hook: 'This single moment stole the entire clip.',
            angle: 'Viral Highlight',
            onScreenBanner: `Why Everyone Is Still Talking About This ${shortBase} Clip`,
          },
        ];

  return templates.map((t) => ({
    title: t.title,
    caption: t.caption,
    hashtags: tags,
    hook: t.hook,
    angle: t.angle,
    onScreenBanner: t.onScreenBanner,
  }));
}
