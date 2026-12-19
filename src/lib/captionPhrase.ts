import type {
  AiRewritePlatform,
  AiRewriteTone,
  CaptionBeat,
  CaptionMode,
  CaptionWord,
  SubtitleLanguage,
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
  language?: SubtitleLanguage;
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
    language = 'auto',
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

  const langTags = (extra: string[]) =>
    includeHashtags ? Array.from(new Set([...tags.slice(0, 3), ...extra])).slice(0, 6) : [];

  if (language === 'fr') {
    const frTemplates =
      tone === 'relatable'
        ? [
            {
              title: `POV : quand ${shortBase} arrive vraiment`,
              caption: `Avoue que ça t'est déjà arrivé au moins une fois. Identifie la personne concernée en commentaire.`,
              hook: hook || `On est d'accord que ${shortBase} nous représente tous ?`,
              angle: `${anglePrefix} · Relatable`,
              onScreenBanner: `Quand tu essaies de rester calme mais ${shortBase}`,
            },
            {
              title: `Tout le monde vit exactement ça : ${shortBase}`,
              caption: `Pourquoi c'est tellement réel ? Dis-moi que je ne suis pas seul dans les commentaires.`,
              hook: `Le moment exact où ${shortBase} devient beaucoup trop réel.`,
              angle: 'POV Réel',
              onScreenBanner: `Personne n'en parle mais ${shortBase} est trop réel`,
            },
            {
              title: `Ma réaction honnête face à ${shortBase}`,
              caption: `Enregistre ce clip pour la prochaine fois que ça t'arrive. Tu aurais réagi comment ?`,
              hook: `On ne peut même pas inventer une réaction pareille.`,
              angle: 'Humour Vécu',
              onScreenBanner: `Mon cerveau à 2h du matin devant ${shortBase}`,
            },
          ]
        : tone === 'curiosity'
        ? [
            {
              title: `Personne ne s'attendait à ça : ${shortBase}`,
              caption: `Attends la suite juste après ce moment. Tu l'avais vu venir ?`,
              hook: hook || `Regarde bien comment ${shortBase} a vraiment tourné.`,
              angle: `${anglePrefix} · Curiosité`,
              onScreenBanner: `Le détail que presque tout le monde a raté dans ${shortBase}`,
            },
            {
              title: `Le détail caché dans ${shortBase}`,
              caption: `Revois les 3 premières secondes attentivement. Commente si tu l'as repéré.`,
              hook: `Revois la première seconde : tout se joue ici.`,
              angle: 'Détail Caché',
              onScreenBanner: `Ce que personne n'avait remarqué dans ${shortBase}`,
            },
            {
              title: `Pourquoi tout le monde rejoue ${shortBase}`,
              caption: `Cette réaction à la fin dit tout. Donne ton avis en commentaire.`,
              hook: `Regarde l'instant précis où tout bascule.`,
              angle: 'Boucle Ouverte',
              onScreenBanner: `Attends la fin avant de juger ${shortBase}`,
            },
          ]
        : [
            {
              title: `${shortBase} (attends la fin)`,
              caption: `Regarde jusqu'à la dernière seconde — ce moment devait absolument être clippé. Note sur 10 en commentaire !`,
              hook: hook || `Regarde ce qui se passe pendant ${shortBase}.`,
              angle: `${anglePrefix} · ${tone === 'bold' ? 'Audacieux' : tone === 'educational' ? 'Astuce' : 'Viral'}`,
              onScreenBanner: `Le moment le plus fou de ${shortBase} à ne pas rater`,
            },
            {
              title: `Le meilleur moment de ${shortBase}`,
              caption: `Clairement l'extrait le plus marquant de la session. Enregistre et partage à un ami.`,
              hook: `Donne 5 secondes à ce clip — la chute vaut le détour.`,
              angle: 'Temps Fort',
              onScreenBanner: `Pourquoi tout le monde parle de ${shortBase}`,
            },
            {
              title: `À retenir de ${shortBase}`,
              caption: `Un extrait court mais efficace. Quel passage t'a le plus marqué ?`,
              hook: `Voici ce qu'il faut absolument voir dans ${shortBase}.`,
              angle: 'Impact Rapide',
              onScreenBanner: `Le moment exact qui change tout dans ${shortBase}`,
            },
          ];
    return frTemplates.map((t) => ({
      ...t,
      hashtags: langTags(['#shorts', '#viral']),
    }));
  }

  if (language === 'de') {
    const deTemplates =
      tone === 'relatable'
        ? [
            {
              title: `POV: wenn ${shortBase} einfach zu real ist`,
              caption: `Sei ehrlich, das ist dir auch schon passiert. Markiere jemanden, der genau so reagiert.`,
              hook: hook || `Warum fühlt sich ${shortBase} für uns alle gleich an?`,
              angle: `${anglePrefix} · Relatable`,
              onScreenBanner: `Wenn man normal bleiben will aber ${shortBase} passiert`,
            },
            {
              title: `Jeder kennt diesen Moment: ${shortBase}`,
              caption: `Sag mir bitte, dass ich nicht der Einzige bin. Schreib es in die Kommentare.`,
              hook: `Genau dieser Augenblick, in dem ${shortBase} viel zu real wird.`,
              angle: 'Alltag POV',
              onScreenBanner: `Niemand gibt es zu aber ${shortBase} kennt jeder`,
            },
            {
              title: `Meine ehrliche Reaktion auf ${shortBase}`,
              caption: `Speicher dir den Clip für genau so eine Situation. Wie hättest du reagiert?`,
              hook: `So eine Reaktion kann man nicht mal planen.`,
              angle: 'Echte Reaktion',
              onScreenBanner: `Mein Kopf um 2 Uhr nachts bei ${shortBase}`,
            },
          ]
        : tone === 'curiosity'
        ? [
            {
              title: `Damit hat niemand gerechnet: ${shortBase}`,
              caption: `Warte auf die Wendung direkt danach. Hättest du das kommen sehen?`,
              hook: hook || `Warte ab, wie ${shortBase} tatsächlich ausgegangen ist.`,
              angle: `${anglePrefix} · Neugier`,
              onScreenBanner: `Das Detail, das fast jeder bei ${shortBase} übersehen hat`,
            },
            {
              title: `Das versteckte Detail in ${shortBase}`,
              caption: `Schau dir die ersten 3 Sekunden noch einmal genau an. Hast du es entdeckt?`,
              hook: `Achte auf die erste Sekunde — hier passiert alles.`,
              angle: 'Verstecktes Detail',
              onScreenBanner: `Warum alle diesen Moment aus ${shortBase} zurückspulen`,
            },
            {
              title: `Warum alle ${shortBase} immer wieder schauen`,
              caption: `Die Reaktion am Ende sagt alles. Schreib deine Meinung in die Kommentare.`,
              hook: `Beobachte den exakten Moment, in dem sich alles dreht.`,
              angle: 'Open Loop',
              onScreenBanner: `Erst bis zum Ende schauen bevor du ${shortBase} bewertest`,
            },
          ]
        : [
            {
              title: `${shortBase} (warte bis zum Ende)`,
              caption: `Schau bis zur letzten Sekunde — dieser Moment musste einfach geclippt werden. Wie findest du ihn von 1 bis 10?`,
              hook: hook || `Schau dir an, was bei ${shortBase} passiert ist.`,
              angle: `${anglePrefix} · ${tone === 'bold' ? 'Klartext' : tone === 'educational' ? 'Tipp' : 'Viral'}`,
              onScreenBanner: `Dieser Moment in ${shortBase} hat einfach alles verändert`,
            },
            {
              title: `Das beste Highlight aus ${shortBase}`,
              caption: `Ohne Frage der stärkste Clip der ganzen Session. Speicher ihn für später.`,
              hook: `Gib dem Clip 5 Sekunden — das Ende überrascht jeden.`,
              angle: 'Top Highlight',
              onScreenBanner: `Warum gerade alle über ${shortBase} sprechen`,
            },
            {
              title: `Das solltest du aus ${shortBase} mitnehmen`,
              caption: `Kurz, direkt und auf den Punkt. Welcher Teil hat dich am meisten gecatcht?`,
              hook: `Hier siehst du das Wichtigste aus ${shortBase} auf einen Blick.`,
              angle: 'Schneller Wert',
              onScreenBanner: `Der entscheidende Augenblick in ${shortBase}`,
            },
          ];
    return deTemplates.map((t) => ({
      ...t,
      hashtags: langTags(['#shorts', '#viral']),
    }));
  }

  if (language === 'es') {
    const esTemplates =
      tone === 'relatable'
        ? [
            {
              title: `POV: cuando ${shortBase} pasa de verdad`,
              caption: `Admítelo, a ti también te ha pasado. Etiqueta a quien reaccionaría igual.`,
              hook: hook || `Todos hemos vivido exactamente ${shortBase} al menos una vez.`,
              angle: `${anglePrefix} · Relatable`,
              onScreenBanner: `Cuando intentas disimular pero ${shortBase} te delata`,
            },
            {
              title: `Nadie lo dice pero ${shortBase} es muy real`,
              caption: `Dime en los comentarios que no soy el único al que le pasa esto.`,
              hook: `El instante exacto en que ${shortBase} se vuelve demasiado real.`,
              angle: 'POV Real',
              onScreenBanner: `Mi cerebro a las 2am pensando en ${shortBase}`,
            },
            {
              title: `Mi reacción real frente a ${shortBase}`,
              caption: `Guarda este clip para la próxima vez que te ocurra. ¿Cómo habrías reaccionado?`,
              hook: `No hay forma de fingir una reacción así.`,
              angle: 'Humor Real',
              onScreenBanner: `Literalmente yo cada vez que pasa ${shortBase}`,
            },
          ]
        : [
            {
              title: `${shortBase} (mira hasta el final)`,
              caption: `Quédate hasta el último segundo — este momento valía totalmente el clip. ¿Qué nota le das del 1 al 10?`,
              hook: hook || `Mira lo que pasó justo durante ${shortBase}.`,
              angle: `${anglePrefix} · Viral`,
              onScreenBanner: `Nadie vio venir este giro en ${shortBase}`,
            },
            {
              title: `El detalle que todos pasaron por alto: ${shortBase}`,
              caption: `Vuelve a ver los primeros 3 segundos con atención. Comenta si lo viste.`,
              hook: `Todo cambia en el primer segundo de este clip.`,
              angle: 'Curiosidad',
              onScreenBanner: `El mejor momento de ${shortBase} que verás hoy`,
            },
            {
              title: `Lo mejor de ${shortBase} en segundos`,
              caption: `Sin relleno, directo al punto. Compártelo con alguien que deba verlo.`,
              hook: `Dale 5 segundos a este clip y verás por qué se volvió viral.`,
              angle: 'Impacto',
              onScreenBanner: `Por qué todos están hablando de ${shortBase}`,
            },
          ];
    return esTemplates.map((t) => ({
      ...t,
      hashtags: langTags(['#shorts', '#viral']),
    }));
  }

  if (language === 'hinglish') {
    const hiEnTemplates =
      tone === 'relatable'
        ? [
            {
              title: `POV: jab ${shortBase} sach mein ho jata hai`,
              caption: `Sach batao, tumhare sath bhi aisa hua hai na? Us dost ko tag karo jo bilkul aise react karta hai.`,
              hook: hook || `Har kisi ne ${shortBase} wala ye moment kabhi na kabhi feel kiya hai.`,
              angle: `${anglePrefix} · Relatable`,
              onScreenBanner: `Jab normal act karna ho par ${shortBase} ho jaye`,
            },
            {
              title: `Literally me every time: ${shortBase}`,
              caption: `Comments mein batao sirf mere sath hota hai ya sabke sath? Save karke rakh lo.`,
              hook: `Ye moment itna zyada relatable kyun lag raha hai bhai.`,
              angle: 'POV Moment',
              onScreenBanner: `Mera dimaag raat 2 baje jab ${shortBase} yaad aaye`,
            },
            {
              title: `Sabke sath hota hai par koi bolta nahi: ${shortBase}`,
              caption: `End tak dekho reaction bilkul asli hai. Tum kya karte is situation mein?`,
              hook: `Aisi situation mein koi bhi control nahi rakh sakta.`,
              angle: 'Desi Relatable',
              onScreenBanner: `Real life mein ${shortBase} ka sabse honest reaction`,
            },
          ]
        : [
            {
              title: `${shortBase} (end tak zaroor dekhna)`,
              caption: `Last second tak rukna bhai — ye moment miss karne layak nahi tha. 10 mein se kya score doge?`,
              hook: hook || `Dekho ${shortBase} ke dauran achanak kya ho gaya.`,
              angle: `${anglePrefix} · Viral`,
              onScreenBanner: `Kisi ne nahi socha tha ${shortBase} mein aisa twist aayega`,
            },
            {
              title: `Ye chhoti si cheez sabne miss kar di: ${shortBase}`,
              caption: `Shuru ke 3 second dubara dekho, comment karo agar tumne notice kiya.`,
              hook: `Asli khel pehle 2 second mein hi shuru ho jata hai.`,
              angle: 'Curiosity',
              onScreenBanner: `Log bar bar ${shortBase} ka ye moment kyun dekh rahe hain`,
            },
            {
              title: `Best highlight from ${shortBase}`,
              caption: `Seedha point par, full energy clip. Share karo us dost ko jise ye dekhna chahiye.`,
              hook: `Bas 5 second do, ending sabko shock kar degi.`,
              angle: 'Highlight',
              onScreenBanner: `${shortBase} ka sabse yaadgar aur viral moment`,
            },
          ];
    return hiEnTemplates.map((t) => ({
      ...t,
      hashtags: langTags(['#shorts', '#hinglish']),
    }));
  }

  if (language === 'hi') {
    const hiTemplates =
      tone === 'relatable'
        ? [
            {
              title: `POV: जब ${shortBase} सच में हो जाता है`,
              caption: `सच बताओ, आपके साथ भी ऐसा हुआ है न? उस दोस्त को टैग करो जो बिल्कुल ऐसा रिएक्ट करता है।`,
              hook: hook || `हर किसी ने ${shortBase} वाला यह पल कभी न कभी महसूस किया है।`,
              angle: `${anglePrefix} · रिलेटेबल`,
              onScreenBanner: `जब शांत रहना चाहो लेकिन ${shortBase} हो जाए`,
            },
            {
              title: `यह बिल्कुल मेरी कहानी है: ${shortBase}`,
              caption: `कमेंट में बताओ कि क्या सिर्फ मेरे साथ ऐसा होता है? इसे सेव करके रख लो।`,
              hook: `यह पल हर किसी को अपना जैसा क्यों लग रहा है?`,
              angle: 'असली रिएक्शन',
              onScreenBanner: `सबके साथ होता है लेकिन कोई मानता नहीं: ${shortBase}`,
            },
            {
              title: `${shortBase} पर सबसे ईमानदार रिएक्शन`,
              caption: `अंत तक देखो और बताओ कि इस स्थिति में आप क्या करते।`,
              hook: `ऐसा रिएक्शन कोई पहले से सोच भी नहीं सकता।`,
              angle: 'POV पल',
              onScreenBanner: `मेरा दिमाग रात 2 बजे जब ${shortBase} याद आए`,
            },
          ]
        : [
            {
              title: `${shortBase} (अंत तक जरूर देखें)`,
              caption: `आखिरी सेकंड तक देखें — यह पल वाकई कमाल का था। 10 में से कितने नंबर देंगे?`,
              hook: hook || `देखिए ${shortBase} के दौरान अचानक क्या हुआ।`,
              angle: `${anglePrefix} · वायरल`,
              onScreenBanner: `किसी ने नहीं सोचा था कि ${shortBase} का अंत ऐसा होगा`,
            },
            {
              title: `यह खास बात ज्यादातर लोग मिस कर गए: ${shortBase}`,
              caption: `शुरुआत के 3 सेकंड दोबारा देखिए। कमेंट करें अगर आपने पकड़ लिया।`,
              hook: `असली मोड़ पहली ही सेकंड में छिपा है।`,
              angle: 'जिज्ञासा',
              onScreenBanner: `लोग बार-बार ${shortBase} का यह हिस्सा क्यों देख रहे हैं`,
            },
            {
              title: `${shortBase} का सबसे बेहतरीन हिस्सा`,
              caption: `बिना किसी फालतू बात के सीधा सबसे बढ़िया पल। इसे शेयर करें।`,
              hook: `बस 5 सेकंड दीजिए, अंत आपको हैरान कर देगा।`,
              angle: 'हाइलाइट',
              onScreenBanner: `${shortBase} का सबसे चर्चित और यादगार पल`,
            },
          ];
    return hiTemplates.map((t) => ({
      ...t,
      hashtags: langTags(['#shorts', '#hindi']),
    }));
  }

  const templates =
    tone === 'relatable'
      ? [
          {
            title: `POV: when ${shortBase} actually happens to you`,
            caption: `Be honest — this hits a little too close to home. Tag the person who reacts like this every single time.`,
            hook: hook || `Why does ${shortBase} feel way too relatable right now?`,
            angle: `${anglePrefix} · Relatable`,
            onScreenBanner: `Trying to act completely normal while ${shortBase} happens`,
          },
          {
            title: `Nobody talks about how real ${shortBase} is`,
            caption: `Please tell me I am not the only one who does this. Drop a comment if this is literally you.`,
            hook: `That exact second when ${shortBase} becomes way too real.`,
            angle: 'POV Moment',
            onScreenBanner: `My brain every single time ${shortBase} catches me off guard`,
          },
          {
            title: `Everyone has been through ${shortBase} at least once`,
            caption: `Save this for the next time it happens to you. How would you have handled it?`,
            hook: `You cannot even fake a reaction like this.`,
            angle: 'Shared Moment',
            onScreenBanner: `Not me trying to pretend ${shortBase} did not just happen`,
          },
        ]
      : tone === 'curiosity'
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
