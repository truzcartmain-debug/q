import type { CaptionBeat, OnScreenTextItem, SubtitleLanguage } from '../types.ts';

export interface RelatableTextContext {
  startTime: number;
  endTime: number;
  title?: string;
  hook?: string;
  reason?: string;
  category?: string;
  customPrompt?: string;
  language?: SubtitleLanguage;
  captions?: CaptionBeat[];
}

export interface RelatableMomentWindow {
  start: number;
  end: number;
  cueText: string;
  tone: 'reaction' | 'struggle' | 'humor' | 'realization' | 'social';
}

const CLICKBAIT_PATTERNS: RegExp[] = [
  /\bwait\s+(for\s+(it|the\s+end|the\s+ending|this)|till|until)\b/i,
  /\b(?:watch|stay)\s+(?:this|till|until|to\s+the\s+end)\b/i,
  /\b(?:wait|watch)\s+(?:till|until)\s+(?:the\s+)?end(?:ing)?\b/i,
  /\byou\s+won'?t\s+believe\b/i,
  /\bnobody\s+expected\b/i,
  /\bno\s+one\s+expected\b/i,
  /\bshocking\b/i,
  /\bunbelievable\b/i,
  /\bmind\s*blown\b/i,
  /\bmust\s+watch\b/i,
  /\bgone\s+wrong\b/i,
  /\bkey\s+moment\b/i,
  /\bviral\s+(?:clip|moment|video)\b/i,
  /\bthis\s+is\s+(?:crazy|insane|wild)\b/i,
  /\bnew\s+caption\s+beat\b/i,
  /\badditional\s+highlight\s+window\b/i,
  /\bcustom\s+user\s+selection\b/i,
  /\bpart\s+\d+\b/i,
];

const UPPERCASE_KEEP_WORDS = new Set([
  'POV',
  'POV:',
  'I',
  "I'M",
  "I'D",
  "I'LL",
  "I'VE",
  'IRL',
  'NPC',
  'AI',
  'UI',
  'UX',
  'PC',
  'TV',
  'FPS',
  'DM',
  'DMs',
  'HR',
  'CEO',
  'W',
  'L',
  'OMG',
  'LOL',
  'SMH',
  'RN',
  'AF',
  'IDK',
  'TBH',
  'NGL',
  'FR',
  'GG',
  'GTA',
  '2AM',
  '3AM',
]);

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function normalizeComparable(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGenericClickbaitText(rawText: string): boolean {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return true;
  const comparable = normalizeComparable(trimmed);
  if (!comparable || comparable.split(/\s+/).filter(Boolean).length < 2) {
    return true;
  }
  if (CLICKBAIT_PATTERNS.some((re) => re.test(trimmed))) {
    return true;
  }
  const words = comparable.split(/\s+/);
  if (words.length <= 2 && /^(wait|watch|look|crazy|insane|omg|wow|epic|clip)\b/i.test(comparable)) {
    return true;
  }
  return false;
}

export function normalizeRelatableOverlayText(rawText: string): string {
  let text = String(rawText || '')
    .replace(/^["'`“”]+|["'`“”]+$/g, '')
    .replace(/^(?:hook|callout|overlay|caption|title)\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';

  // Remove clickbait lead-ins if a real sentence follows
  const withoutLeadIn = text
    .replace(/^(?:wait for it|watch till the end|you won't believe this)[,:\s-]+/i, '')
    .replace(/!{2,}/g, '!')
    .replace(/\?{2,}/g, '?')
    .trim();

  if (!withoutLeadIn) return '';
  text =
    withoutLeadIn.length !== text.length && /^[a-z]/.test(withoutLeadIn)
      ? withoutLeadIn.charAt(0).toUpperCase() + withoutLeadIn.slice(1)
      : withoutLeadIn;

  // Soften all-caps shouting into natural conversational casing while keeping POV / I / acronyms
  const letters = text.replace(/[^a-zA-Z]/g, '');
  const upperCount = (text.match(/[A-Z]/g) || []).length;
  const isAllCapsShouting = letters.length >= 6 && upperCount / letters.length > 0.72;

  if (isAllCapsShouting) {
    const tokens = text.split(/\s+/);
    text = tokens
      .map((tok, idx) => {
        const bare = tok.replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '');
        const upperBare = bare.toUpperCase();
        if (UPPERCASE_KEEP_WORDS.has(upperBare)) {
          return tok.toUpperCase();
        }
        const lower = tok.toLowerCase();
        if (idx === 0) {
          return lower.charAt(0).toUpperCase() + lower.slice(1);
        }
        return lower;
      })
      .join(' ');
  }

  // Normalize POV prefix cleanly
  text = text.replace(/^pov\s*:\s*/i, 'POV: ');

  // Keep short-form text scannable: max 10 words / 62 chars
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 10) {
    text = words.slice(0, 10).join(' ');
  }
  if (text.length > 62) {
    const clipped = text.slice(0, 59);
    const lastSpace = clipped.lastIndexOf(' ');
    text = (lastSpace > 24 ? clipped.slice(0, lastSpace) : clipped).trim();
  }

  return text.replace(/[,;:\-]+$/g, '').trim();
}

function classifyMomentTone(text: string): RelatableMomentWindow['tone'] {
  const lower = text.toLowerCase();
  if (
    /\b(fail|mistake|forgot|missed|late|lost|broke|tired|overthink|sleep|struggle|panic|stress|oops|mess|stuck|error|bug)\b/.test(
      lower
    )
  ) {
    return 'struggle';
  }
  if (
    /\b(wait|realize|actually|never knew|turns out|plot twist|meaning|finally|oh no|aha|makes sense)\b/.test(
      lower
    )
  ) {
    return 'realization';
  }
  if (
    /\b(laugh|lol|funny|bruh|literally|honestly|me|why|bro|dude|clown|unserious|kidding)\b/.test(
      lower
    )
  ) {
    return 'humor';
  }
  if (/\b(everyone|friend|people|they|we|someone|nobody|conversation|group|team)\b/.test(lower)) {
    return 'social';
  }
  return 'reaction';
}

function scoreCaptionForRelatableMoment(caption: CaptionBeat, clipStart: number, clipDur: number): number {
  const text = (caption.text || '').trim();
  if (!text) return 0;
  let score = 1;
  const lower = text.toLowerCase();
  if (/[?!]/.test(text)) score += 2.2;
  if (
    /\b(i|me|my|we|you|bro|dude|literally|honestly|actually|always|never|every time|why|wait|sorry|oops|no way|oh no)\b/.test(
      lower
    )
  ) {
    score += 2.4;
  }
  if (
    /\b(forgot|mistake|fail|tired|sleep|work|money|boss|friend|awkward|brain|panic|clutch|late|focus|overthink)\b/.test(
      lower
    )
  ) {
    score += 2.0;
  }
  const relPos = (caption.start - clipStart) / Math.max(1, clipDur);
  // Slight preference for opening hook beat or late payoff beat
  if (relPos <= 0.28 || (relPos >= 0.45 && relPos <= 0.85)) {
    score += 0.8;
  }
  return score;
}

export function pickBestMomentWindows(params: {
  startTime: number;
  endTime: number;
  captions?: CaptionBeat[];
  preferredCount?: number;
}): RelatableMomentWindow[] {
  const clipStart = Number.isFinite(params.startTime) ? params.startTime : 0;
  const clipEnd = Math.max(clipStart + 1, Number.isFinite(params.endTime) ? params.endTime : clipStart + 10);
  const clipDur = Math.max(1, clipEnd - clipStart);
  const targetCount = clampNum(
    params.preferredCount ?? 1,
    1,
    3
  );

  const validCaptions = (params.captions || [])
    .filter((c) => c && typeof c.text === 'string' && c.text.trim() && c.end > clipStart && c.start < clipEnd)
    .map((c) => ({
      ...c,
      start: clampNum(c.start, clipStart, clipEnd - 0.5),
      end: clampNum(c.end, clipStart + 0.5, clipEnd),
    }))
    .sort((a, b) => a.start - b.start);

  if (validCaptions.length === 0) {
    if (targetCount === 1 || clipDur < 9) {
      return [
        {
          start: Number(clipStart.toFixed(2)),
          end: Number(Math.min(clipEnd, clipStart + Math.min(4.2, clipDur)).toFixed(2)),
          cueText: '',
          tone: 'reaction',
        },
      ];
    }
    const w1End = Number(Math.min(clipEnd, clipStart + Math.min(3.8, clipDur * 0.36)).toFixed(2));
    const w2Start = Number(Math.max(w1End + 0.6, clipStart + clipDur * 0.52).toFixed(2));
    const w2End = Number(Math.min(clipEnd, w2Start + Math.min(3.8, clipEnd - w2Start)).toFixed(2));
    return [
      { start: Number(clipStart.toFixed(2)), end: w1End, cueText: '', tone: 'humor' },
      { start: w2Start, end: w2End, cueText: '', tone: 'realization' },
    ];
  }

  // Group neighboring captions or score individual anchors separated by >= 3.6s
  const scored = validCaptions
    .map((c) => ({
      cap: c,
      score: scoreCaptionForRelatableMoment(c, clipStart, clipDur),
    }))
    .sort((a, b) => b.score - a.score || a.cap.start - b.cap.start);

  const chosen: typeof scored = [];
  for (const cand of scored) {
    if (chosen.length >= targetCount) break;
    const tooClose = chosen.some((picked) => Math.abs(picked.cap.start - cand.cap.start) < 3.8);
    if (!tooClose) {
      chosen.push(cand);
    }
  }

  if (chosen.length === 0) {
    chosen.push(scored[0]);
  }

  chosen.sort((a, b) => a.cap.start - b.cap.start);

  const windows: RelatableMomentWindow[] = [];
  for (let i = 0; i < chosen.length; i++) {
    const cap = chosen[i].cap;
    const nextStart = chosen[i + 1]?.cap.start ?? clipEnd;
    const prevEnd = windows[i - 1]?.end ?? clipStart;
    // Start slightly at or just before the spoken beat so viewers read it naturally as the moment hits
    const rawStart = i === 0 && cap.start - clipStart <= 1.2 ? clipStart : Math.max(prevEnd + 0.35, cap.start - 0.25);
    const start = clampNum(rawStart, clipStart, Math.max(clipStart, clipEnd - 1.5));
    const idealHold = clampNum(Math.max(2.6, cap.end - cap.start + 1.4), 2.4, 4.4);
    const maxAllowedEnd = i < chosen.length - 1 ? Math.max(start + 1.8, nextStart - 0.35) : clipEnd;
    const end = clampNum(start + idealHold, Math.min(clipEnd, start + 1.5), Math.min(clipEnd, maxAllowedEnd));
    if (end - start >= 1.2) {
      windows.push({
        start: Number(start.toFixed(2)),
        end: Number(end.toFixed(2)),
        cueText: cap.text.trim(),
        tone: classifyMomentTone(cap.text),
      });
    }
  }

  return windows.length > 0
    ? windows
    : [
        {
          start: Number(clipStart.toFixed(2)),
          end: Number(Math.min(clipEnd, clipStart + Math.min(4.0, clipDur)).toFixed(2)),
          cueText: validCaptions[0].text.trim(),
          tone: classifyMomentTone(validCaptions[0].text),
        },
      ];
}

function extractCleanTopicSnippet(text: string): string {
  const cleaned = normalizeRelatableOverlayText(text)
    .replace(/^(?:pov:\s*|when\s+|me\s+)/i, '')
    .replace(/[.!?]+$/g, '')
    .trim();
  if (!cleaned || isGenericClickbaitText(cleaned)) return '';
  const words = cleaned.split(/\s+/).filter((w) => w.length > 1);
  if (words.length < 2) return '';
  return words.slice(0, 5).join(' ').toLowerCase();
}

function buildRelatableLineForTone(
  tone: RelatableMomentWindow['tone'],
  fullContext: string,
  cueText: string,
  category: string,
  slotIdx: number
): string {
  const lowerAll = `${fullContext} ${cueText} ${category}`.toLowerCase();

  if (/\b(gaming|clutch|game|stream|lobby|rank|fps|boss fight|respawn|match)\b/.test(lowerAll)) {
    if (tone === 'struggle') return 'Me locking in after saying one more game';
    if (slotIdx > 0 || tone === 'realization') return 'Heart rate at 180 over a pixel';
    return 'POV: telling yourself you are totally calm';
  }
  if (/\b(code|coding|bug|deploy|dev|software|work|meeting|email|deadline|office|boss|job)\b/.test(lowerAll)) {
    if (tone === 'struggle') return "Me calling it a quick 5-minute fix";
    if (slotIdx > 0 || tone === 'realization') return 'Why does this happen right before logging off';
    return 'My last two brain cells during the workday';
  }
  if (/\b(gym|workout|run|diet|sleep|morning|coffee|tired|2am|3am|study|exam|class|school)\b/.test(lowerAll)) {
    if (tone === 'struggle') return 'Me running on zero sleep and pure confidence';
    if (slotIdx > 0 || tone === 'realization') return 'When reality hits five minutes later';
    return 'POV: promising yourself an early night';
  }
  if (/\b(podcast|relationship|dating|friend|friends|awkward|family|money|rent|cook|food)\b/.test(lowerAll)) {
    if (tone === 'social' || slotIdx === 0) return 'Why is this literally every group chat';
    return 'Saying what everyone else was thinking';
  }

  const topic = extractCleanTopicSnippet(cueText) || extractCleanTopicSnippet(fullContext);
  if (topic && topic.split(/\s+/).length >= 2 && topic.length <= 28 && !/\b(clip|video|test|sample)\b/.test(topic)) {
    if (slotIdx === 0) {
      return normalizeRelatableOverlayText(`POV: ${topic}`);
    }
    if (tone === 'struggle') {
      return 'Me pretending I meant to do that';
    }
    return 'That silent pause hit way too hard';
  }

  if (tone === 'struggle') {
    return slotIdx === 0
      ? 'Me pretending everything is under control'
      : 'My brain buffering at the worst moment';
  }
  if (tone === 'realization') {
    return slotIdx === 0
      ? 'Wait why does this make so much sense'
      : 'The exact second reality kicked in';
  }
  if (tone === 'social') {
    return slotIdx === 0
      ? 'Why do we all share one brain cell'
      : 'Nobody admits it until someone says this';
  }
  if (tone === 'humor') {
    return slotIdx === 0
      ? 'Trying so hard not to laugh right here'
      : 'Why is this actually so accurate';
  }
  return slotIdx === 0
    ? 'Me trying to act normal on camera'
    : 'That split second of pure disbelief';
}

function buildLocalizedRelatableLine(
  language: SubtitleLanguage | undefined,
  tone: RelatableMomentWindow['tone'],
  slotIdx: number
): string | null {
  if (!language || language === 'auto' || language === 'en') return null;
  if (language === 'fr') {
    if (tone === 'struggle') {
      return slotIdx === 0
        ? 'Moi qui essaie de garder mon calme'
        : 'Mon cerveau qui bug au pire moment';
    }
    if (tone === 'realization') {
      return slotIdx === 0
        ? 'Le moment exact où tu comprends tout'
        : 'Quand la réalité frappe cinq secondes plus tard';
    }
    if (tone === 'humor') {
      return slotIdx === 0
        ? 'Essayer de ne pas rire ici'
        : 'Pourquoi c’est tellement réel';
    }
    return slotIdx === 0
      ? 'POV : agir normalement devant tout le monde'
      : 'Personne n’ose le dire mais c’est vécu';
  }
  if (language === 'de') {
    if (tone === 'struggle') {
      return slotIdx === 0
        ? 'Ich, wie ich ruhig bleiben will'
        : 'Mein Kopf lädt genau jetzt nicht';
    }
    if (tone === 'realization') {
      return slotIdx === 0
        ? 'Der Moment, in dem alles Sinn ergibt'
        : 'Wenn die Realität plötzlich reinkickt';
    }
    if (tone === 'humor') {
      return slotIdx === 0
        ? 'Versuchen, hier nicht zu lachen'
        : 'Warum ist das so unangenehm real';
    }
    return slotIdx === 0
      ? 'POV: einfach ganz normal tun'
      : 'Jeder kennt genau diesen Blick';
  }
  if (language === 'es') {
    if (tone === 'struggle') {
      return slotIdx === 0
        ? 'Yo fingiendo que todo está bajo control'
        : 'Mi cerebro trabándose en el peor segundo';
    }
    if (tone === 'realization') {
      return slotIdx === 0
        ? 'El segundo exacto en que todo encaja'
        : 'Cuando la realidad te golpea de golpe';
    }
    if (tone === 'humor') {
      return slotIdx === 0
        ? 'Intentando no reírme en este momento'
        : 'Por qué esto es demasiado real';
    }
    return slotIdx === 0
      ? 'POV: intentando actuar normal'
      : 'Nadie lo admite pero nos pasa a todos';
  }
  if (language === 'hinglish') {
    if (tone === 'struggle') {
      return slotIdx === 0
        ? 'Main pretend kar raha hoon sab control mein hai'
        : 'Galat time pe dimaag hang ho gaya';
    }
    if (tone === 'realization') {
      return slotIdx === 0
        ? 'Wo exact second jab sab samajh aa gaya'
        : 'Reality hit kar gayi bhai';
    }
    if (tone === 'humor') {
      return slotIdx === 0
        ? 'Hasi rokne ki poori koshish'
        : 'Ye itna real kyun lag raha hai';
    }
    return slotIdx === 0
      ? 'POV: bilkul normal act karne ki koshish'
      : 'Sabke sath hota hai par koi bolta nahi';
  }
  if (language === 'hi') {
    if (tone === 'struggle') {
      return slotIdx === 0
        ? 'जब सब कंट्रोल में होने का नाटक करो'
        : 'गलत वक्त पर दिमाग ने काम छोड़ दिया';
    }
    if (tone === 'realization') {
      return slotIdx === 0
        ? 'वो पल जब अचानक सब समझ आ जाए'
        : 'जब सच्चाई एक सेकंड में सामने आ जाए';
    }
    if (tone === 'humor') {
      return slotIdx === 0
        ? 'यहाँ हँसी रोकने की पूरी कोशिश'
        : 'ये इतना असली क्यों लग रहा है';
    }
    return slotIdx === 0
      ? 'POV: बिल्कुल नॉर्मल दिखने की कोशिश'
      : 'होता सबके साथ है पर बोलता कोई नहीं';
  }
  return null;
}

const CONTINUOUS_RELATABLE_POOL: Record<RelatableMomentWindow['tone'], string[]> = {
  reaction: [
    'Me trying to act normal on camera',
    'Wait why did that just happen',
    'That split second of pure disbelief',
    'My honest reaction watching this back',
    'Nobody was ready for that switch',
    'The silence right after said everything',
  ],
  struggle: [
    'Me pretending everything is under control',
    'My brain buffering at the worst moment',
    'When confidence leaves the chat immediately',
    'Me thinking this would be easy',
    'Trying to stay calm while panicking inside',
    'One tiny mistake turning into chaos',
  ],
  humor: [
    'Trying so hard not to laugh right here',
    'Why is this actually so accurate',
    'Unserious energy at maximum level',
    'Bro really thought nobody noticed',
    'This deserves a replay honestly',
    'My last two brain cells working overtime',
  ],
  realization: [
    'Wait why does this make so much sense',
    'The exact second reality kicked in',
    'Oh now everything clicks together',
    'When the plot twist catches up late',
    'Suddenly rethinking every life choice',
    'That look when you realize it too late',
  ],
  social: [
    'Why do we all share one brain cell',
    'Nobody admits it until someone says this',
    'Literally every group chat ever',
    'Sending this to the friend who does this',
    'We have all been in this exact spot',
    'Saying what everyone else was thinking',
  ],
};

function pickUniqueContinuousLine(
  tone: RelatableMomentWindow['tone'],
  fullContext: string,
  cueText: string,
  category: string,
  slotIdx: number,
  usedComparable: Set<string>,
  language?: SubtitleLanguage
): string {
  const candidates: string[] = [];
  const localized = buildLocalizedRelatableLine(language, tone, slotIdx);
  if (localized) candidates.push(localized);

  const primary = buildRelatableLineForTone(tone, fullContext, cueText, category, slotIdx);
  if (primary) candidates.push(primary);

  const pool = CONTINUOUS_RELATABLE_POOL[tone] || CONTINUOUS_RELATABLE_POOL.reaction;
  for (let offset = 0; offset < pool.length; offset++) {
    candidates.push(pool[(slotIdx + offset) % pool.length]);
  }
  // Cross-tone fallback so long clips never repeat
  for (const altTone of ['reaction', 'humor', 'realization', 'social', 'struggle'] as const) {
    for (const line of CONTINUOUS_RELATABLE_POOL[altTone]) {
      candidates.push(line);
    }
  }

  for (const raw of candidates) {
    const clean = normalizeRelatableOverlayText(raw);
    const comp = normalizeComparable(clean);
    if (clean && comp && !usedComparable.has(comp) && !isGenericClickbaitText(clean)) {
      usedComparable.add(comp);
      return clean;
    }
  }
  return 'Me watching this moment unfold';
}

/**
 * Generates varied, relatable on-screen text segments that cover the ENTIRE clip
 * from startTime to endTime with zero blank gaps and zero repeated lines.
 */
export function buildContinuousRelatableOnScreenTexts(
  context: RelatableTextContext
): OnScreenTextItem[] {
  const clipStart = Number.isFinite(context.startTime) ? context.startTime : 0;
  const clipEnd = Math.max(
    clipStart + 1.5,
    Number.isFinite(context.endTime) ? context.endTime : clipStart + 12
  );
  const clipDur = clipEnd - clipStart;
  const targetSegDur = clampNum(clipDur / Math.max(2, Math.round(clipDur / 3.8)), 2.8, 4.8);
  const segCount = Math.max(1, Math.min(12, Math.round(clipDur / targetSegDur)));

  const validCaptions = (context.captions || [])
    .filter((c) => c && c.text?.trim() && c.end > clipStart && c.start < clipEnd)
    .sort((a, b) => a.start - b.start);

  const combinedContext = [context.customPrompt, context.reason, context.title, context.hook]
    .filter(Boolean)
    .join(' ');
  const category = context.category || '';
  const usedComparable = new Set<string>();
  const out: OnScreenTextItem[] = [];

  for (let i = 0; i < segCount; i++) {
    const segStart = Number((clipStart + (clipDur * i) / segCount).toFixed(2));
    const segEnd = Number(
      (i === segCount - 1 ? clipEnd : clipStart + (clipDur * (i + 1)) / segCount).toFixed(2)
    );
    const overlapping = validCaptions.filter((c) => c.end > segStart && c.start < segEnd);
    const cueText = overlapping.map((c) => c.text.trim()).join(' ').slice(0, 140);
    const toneCycle: RelatableMomentWindow['tone'][] = [
      'humor',
      'reaction',
      'realization',
      'struggle',
      'social',
    ];
    const tone = cueText ? classifyMomentTone(cueText) : toneCycle[i % toneCycle.length];
    const text = pickUniqueContinuousLine(
      tone,
      combinedContext,
      cueText,
      category,
      i,
      usedComparable,
      context.language
    );
    out.push({
      id: `ost_rel_c_${i}`,
      text,
      start: segStart,
      end: Math.max(Number((segStart + 0.8).toFixed(2)), segEnd),
    });
  }

  return out;
}

export function buildContextAwareRelatableFallback(
  context: RelatableTextContext,
  options?: { continuous?: boolean }
): OnScreenTextItem[] {
  if (options?.continuous) {
    return buildContinuousRelatableOnScreenTexts(context);
  }
  const preferredCount = 1;
  const windows = pickBestMomentWindows({
    startTime: context.startTime,
    endTime: context.endTime,
    captions: context.captions,
    preferredCount,
  });

  const combinedContext = [context.customPrompt, context.reason, context.title, context.hook]
    .filter(Boolean)
    .join(' ');
  const category = context.category || '';

  const usedLines = new Set<string>();
  return windows.map((win, idx) => {
    const localized = buildLocalizedRelatableLine(context.language, win.tone, idx);
    let line =
      localized ||
      buildRelatableLineForTone(win.tone, combinedContext, win.cueText, category, idx);
    line = normalizeRelatableOverlayText(line);
    const key = normalizeComparable(line);
    if (!line || usedLines.has(key) || isGenericClickbaitText(line)) {
      line =
        buildLocalizedRelatableLine(context.language, idx === 0 ? 'reaction' : 'humor', idx) ||
        (idx === 0
          ? 'Me trying to act normal right here'
          : 'Why is this actually so accurate');
    }
    usedLines.add(normalizeComparable(line));
    return {
      id: `ost_rel_${idx}`,
      text: line,
      start: win.start,
      end: Number(Math.max(win.start + 1.0, win.end).toFixed(2)),
    };
  });
}

export function sanitizeRelatableOnScreenTexts(
  rawItems: Array<{ id?: string; text: string; start: number; end: number }>,
  context: RelatableTextContext,
  options?: { timestampsAreRelativeToZero?: boolean; continuous?: boolean }
): OnScreenTextItem[] {
  const clipStart = Number.isFinite(context.startTime) ? context.startTime : 0;
  const clipEnd = Math.max(clipStart + 1, Number.isFinite(context.endTime) ? context.endTime : clipStart + 10);
  const clipDur = Math.max(1, clipEnd - clipStart);
  const relativeMode = Boolean(options?.timestampsAreRelativeToZero);
  const continuousMode = Boolean(options?.continuous);
  const maxItems = continuousMode ? Math.max(2, Math.min(12, Math.ceil(clipDur / 2.6))) : 1;

  const spokenSet = new Set(
    (context.captions || [])
      .map((c) => normalizeComparable(c.text || ''))
      .filter(Boolean)
  );

  const normalized: OnScreenTextItem[] = [];
  const seenText = new Set<string>();

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    const cleanText = normalizeRelatableOverlayText(raw?.text || '');
    if (!cleanText) continue;
    if (isGenericClickbaitText(cleanText)) continue;

    const comp = normalizeComparable(cleanText);
    if (!comp || seenText.has(comp)) continue;
    // Avoid duplicating spoken subtitles verbatim
    if (spokenSet.has(comp)) continue;

    const rawStart = Number(raw.start);
    const rawEnd = Number(raw.end);
    let absStart = relativeMode
      ? clipStart + (Number.isFinite(rawStart) ? rawStart : 0)
      : Number.isFinite(rawStart)
      ? rawStart
      : clipStart;
    let absEnd = relativeMode
      ? clipStart + (Number.isFinite(rawEnd) ? rawEnd : Math.min(clipDur, 3.8))
      : Number.isFinite(rawEnd)
      ? rawEnd
      : absStart + Math.min(clipDur, 3.8);

    absStart = clampNum(absStart, clipStart, Math.max(clipStart, clipEnd - 1.0));
    if (normalized.length === 0 && (continuousMode || absStart - clipStart <= 0.85)) {
      absStart = clipStart;
    }
    const minDur = Math.min(clipDur, 1.8);
    const maxDur = Math.min(clipDur, continuousMode ? 6.5 : 5.5);
    absEnd = clampNum(absEnd, Math.min(clipEnd, absStart + minDur), Math.min(clipEnd, absStart + maxDur));

    if (normalized.length > 0) {
      const prev = normalized[normalized.length - 1];
      if (continuousMode) {
        // Close gaps cleanly so continuous mode covers start-to-end without blank flashes
        if (absStart < prev.end) {
          absStart = prev.end;
        } else if (absStart > prev.end + 0.05) {
          prev.end = Number(absStart.toFixed(2));
        }
        absEnd = clampNum(
          absEnd,
          Math.min(clipEnd, absStart + Math.min(1.5, Math.max(0.5, clipEnd - absStart))),
          clipEnd
        );
      } else if (absStart < prev.end + 0.2) {
        if (prev.end - prev.start >= 2.2 && absStart - prev.start >= 1.8) {
          prev.end = Number(Math.max(prev.start + 1.5, absStart - 0.2).toFixed(2));
        } else {
          absStart = Number(Math.min(clipEnd - 1.0, prev.end + 0.25).toFixed(2));
          absEnd = Number(clampNum(absEnd, Math.min(clipEnd, absStart + minDur), Math.min(clipEnd, absStart + maxDur)).toFixed(2));
        }
      }
    }

    if (absEnd - absStart < 0.9) continue;

    seenText.add(comp);
    normalized.push({
      id: raw.id && raw.id.trim() ? raw.id : `ost_rel_${Date.now()}_${normalized.length}`,
      text: cleanText,
      start: Number(absStart.toFixed(2)),
      end: Number(absEnd.toFixed(2)),
    });

    if (normalized.length >= maxItems) break;
  }

  if (normalized.length === 0) {
    return buildContextAwareRelatableFallback(context, { continuous: continuousMode });
  }

  // In continuous mode, stretch final segment to clip end and fill any remaining large gap
  if (continuousMode) {
    const gapTail = clipEnd - normalized[normalized.length - 1].end;
    if (gapTail > 4.2) {
      const filler = buildContinuousRelatableOnScreenTexts({
        ...context,
        startTime: normalized[normalized.length - 1].end,
        endTime: clipEnd,
      });
      for (const f of filler) {
        const comp = normalizeComparable(f.text);
        if (!seenText.has(comp)) {
          seenText.add(comp);
          normalized.push({ ...f, id: `ost_rel_fill_${normalized.length}` });
        }
      }
    }
    normalized[0].start = Number(clipStart.toFixed(2));
    normalized[normalized.length - 1].end = Number(clipEnd.toFixed(2));
  }

  return normalized;
}
