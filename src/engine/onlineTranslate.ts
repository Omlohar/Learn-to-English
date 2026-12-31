import {
  SourceLangCode,
  TargetLangCode,
  getSourceLanguage,
  matchesLanguageScript,
} from './languages';
import { normalizeSourceLookupWord } from './foreignPhonetics';
import { devanagariToHinglish } from './hinglish';

/**
 * Keyless browser-side online translation (zero API keys, zero backend).
 * Tier 1 (Primary): Google Translate NMT (`client=it`, CORS `*`, dictionary `dt=bd` + romanization `dt=rm`).
 * Tier 2 (Backup Google): Google Translate (`client=gtx`, separate cooldown).
 * Tier 3 (Fallback): MyMemory public API (CORS `*`, MT! priority + wrapped single-word lookup).
 * Supports English + 14 Indian languages + Hinglish (hi-Latn) (16 source, 15 target).
 * Caches verified native-script results in localStorage for future offline reads.
 */

const HINDI_CACHE_KEY = 'padhoguide_online_hi_cache_v3';
const HINDI_WORD_CACHE_KEY = 'padhoguide_word_hi_cache_v3';
const HINGLISH_SPOKEN_HI_KEY = 'padhoguide_hinglish_spoken_hi_v1';
const MAX_CACHE_ENTRIES = 350;
const MAX_WORD_CACHE_ENTRIES = 1500;
const MAX_HINGLISH_SPOKEN_ENTRIES = 500;

const sentCaches = new Map<string, Map<string, string>>();
const wordCaches = new Map<string, Map<string, string>>();
const romanCache = new Map<string, string>();
let hinglishHindiMap: Map<string, string> | null = null;

function getHinglishHindiMap(): Map<string, string> {
  if (hinglishHindiMap) return hinglishHindiMap;
  const map = new Map<string, string>();
  hinglishHindiMap = map;
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(HINGLISH_SPOKEN_HI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.trim()) {
            map.set(k.trim().toLowerCase(), v.trim());
          }
        }
      }
    } catch {
      // ignore parse errors
    }
  }
  return map;
}

function recordHinglishCompanion(hinglish: string, hindi: string): void {
  const hl = hinglish.replace(/\s+/g, ' ').trim().toLowerCase();
  const hi = hindi.replace(/\s+/g, ' ').trim();
  if (!hl || !hi || !matchesLanguageScript(hi, 'hi')) return;
  const map = getHinglishHindiMap();
  map.set(hl, hi);
  if (typeof window !== 'undefined') {
    try {
      const entries = Array.from(map.entries()).slice(-MAX_HINGLISH_SPOKEN_ENTRIES);
      const obj: Record<string, string> = {};
      for (const [k, v] of entries) obj[k] = v;
      localStorage.setItem(HINGLISH_SPOKEN_HI_KEY, JSON.stringify(obj));
    } catch {
      // ignore storage quota errors
    }
  }
}

/** Returns the Devanagari Hindi companion string for speaking Hinglish naturally with a Hindi voice. */
export function getHinglishSpokenHindi(hinglishText: string): string | null {
  const key = hinglishText.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!key) return null;
  const map = getHinglishHindiMap();
  const exact = map.get(key);
  if (exact) return exact;
  // Also try stripping trailing punctuation for word/phrase lookups
  const stripped = key.replace(/[.,!?;:'"()[\]{}]+$/g, '').trim();
  if (stripped && stripped !== key) {
    return map.get(stripped) || null;
  }
  return null;
}

type GoogleClient = 'it' | 'gtx';
const GOOGLE_CLIENTS: GoogleClient[] = ['it', 'gtx'];
const googleCooldownUntil: Record<GoogleClient, number> = { it: 0, gtx: 0 };
// Cooldown if MyMemory returns daily-quota 429 so we stop wasting retries on every sentence/word
let myMemoryCooldownUntil = 0;

function hasAvailableGoogleClient(): boolean {
  const now = Date.now();
  return GOOGLE_CLIENTS.some((c) => now >= googleCooldownUntil[c]);
}

function sentenceCacheKey(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): string {
  if (sourceLang === 'en') {
    return lang === 'hi' ? HINDI_CACHE_KEY : `padhoguide_online_${lang}_cache_v3`;
  }
  return `padhoguide_online_${sourceLang}_${lang}_cache_v3`;
}

function wordCacheKey(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): string {
  if (sourceLang === 'en') {
    return lang === 'hi' ? HINDI_WORD_CACHE_KEY : `padhoguide_word_${lang}_cache_v3`;
  }
  return `padhoguide_word_${sourceLang}_${lang}_cache_v3`;
}

function normalizeSentenceKey(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function normalizeLookupWord(raw: string, sourceLang: SourceLangCode = 'en'): string {
  return normalizeSourceLookupWord(raw, sourceLang);
}

function decodeHtmlEntities(raw: string, preserveNewlines = false): string {
  if (!raw) return '';
  const decoded = raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    // Strip stray trailing ZWNJ/ZWJ sometimes appended by Google Translate on Sanskrit words (e.g. "जलम्‌")
    .replace(/[\u200C\u200D]+(?=\s|$|[.,!?;:|।॥])/g, '');
  if (preserveNewlines) {
    return decoded
      .split(/\r?\n/)
      .map((line) => line.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim())
      .join('\n')
      .trim();
  }
  return decoded.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function polishTargetOutput(text: string, targetLang: TargetLangCode | 'en'): string {
  const cleaned = decodeHtmlEntities(text);
  // Google Translate sometimes emits ASCII pipe "|" instead of danda "।" for Odia sentence endings
  if (targetLang === 'or') {
    return cleaned.replace(/\s*\|\s*$/g, '।').replace(/\s+\|\s+/g, '। ');
  }
  return cleaned;
}

function isBadTranslationString(text: string): boolean {
  return /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE|PLEASE SELECT TWO|NO QUERY|my\s*memory\s*translate|zodiac\s+symbol\s+for|essay\s+on\b|^\s*0\s*मी\s*\(|<[^>]+>|à´|àµ|â€™|â€œ|â€\x9d/i.test(
    text
  );
}

/** Rejects obvious cross-Indic script mixing (e.g. Bengali virama leaked into Sanskrit/Hindi). */
function hasForeignIndicMix(text: string, targetLang: TargetLangCode): boolean {
  if (targetLang === 'hi-Latn') return false;
  const family = getSourceLanguage(targetLang).scriptFamily;
  const blockRanges: Array<[string, RegExp]> = [
    ['devanagari', /[\u0900-\u0963\u0966-\u097F]/],
    ['bengali', /[\u0980-\u09FF]/],
    ['gurmukhi', /[\u0A00-\u0A7F]/],
    ['gujarati', /[\u0A80-\u0AFF]/],
    ['odia', /[\u0B00-\u0B7F]/],
    ['tamil', /[\u0B80-\u0BFF]/],
    ['telugu', /[\u0C00-\u0C7F]/],
    ['kannada', /[\u0C80-\u0CFF]/],
    ['malayalam', /[\u0D00-\u0D7F]/],
  ];
  // Only guard Indic script families (skip Urdu Arabic script)
  if (!blockRanges.some(([f]) => f === family)) return false;
  for (const [f, re] of blockRanges) {
    if (f !== family && re.test(text)) {
      return true;
    }
  }
  return false;
}

function normalizeComparisonText(raw: string): string {
  return raw
    .replace(/[।॥,.!?;:'"()[\]{}\-–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isValidEnglishPivotText(text: string | null | undefined): text is string {
  if (!text) return false;
  const trimmed = decodeHtmlEntities(text);
  if (!trimmed || isBadTranslationString(trimmed)) return false;
  const latinCount = (trimmed.match(/[A-Za-z]/g) || []).length;
  const nonLatinIndicCount = (trimmed.match(/[\u0900-\u0D7F\u0600-\u06FF]/g) || []).length;
  return latinCount >= 2 && latinCount > nonLatinIndicCount;
}

function isValidTargetOrPivotText(
  text: string | null | undefined,
  targetLang: TargetLangCode | 'en',
  sourceText?: string,
  sourceLang?: SourceLangCode
): text is string {
  if (targetLang === 'en') {
    return isValidEnglishPivotText(text);
  }
  return isValidTargetText(text, targetLang, sourceText, sourceLang);
}

function isValidTargetText(
  text: string | null | undefined,
  targetLang: TargetLangCode,
  sourceText?: string,
  sourceLang?: SourceLangCode
): text is string {
  if (!text) return false;
  const trimmed = decodeHtmlEntities(text);
  if (!trimmed || isBadTranslationString(trimmed)) return false;
  if (!matchesLanguageScript(trimmed, targetLang)) return false;
  if (hasForeignIndicMix(trimmed, targetLang)) return false;
  if (sourceText) {
    const srcNorm = normalizeComparisonText(sourceText);
    const trNorm = normalizeComparisonText(trimmed);
    const isDiffLang = Boolean(sourceLang && (sourceLang as string) !== (targetLang as string));
    const wordCount = srcNorm ? srcNorm.split(/\s+/).length : 0;
    // Reject untranslated verbatim echoes for cross-language pairs (2+ words, e.g. sa -> hi)
    if (srcNorm && srcNorm === trNorm && isDiffLang && wordCount >= 2) {
      return false;
    }
  }
  return true;
}

/** Rejects MyMemory sentence translations that clearly dropped half the clause. */
function isSuspiciouslyTruncated(sourceText: string, translatedText: string): boolean {
  const srcWords = sourceText.trim().split(/\s+/).filter(Boolean).length;
  const trWords = translatedText.trim().split(/\s+/).filter(Boolean).length;
  if (srcWords >= 6 && trWords <= Math.max(2, Math.floor(srcWords * 0.35))) {
    return true;
  }
  if (sourceText.length >= 28 && translatedText.length < sourceText.length * 0.32) {
    return true;
  }
  return false;
}

/** Strips the leading wrapper label returned by MyMemory for `word: X` / `Meaning: X` queries. */
function stripWordWrapperPrefix(raw: string): string {
  let clean = decodeHtmlEntities(raw).replace(/^["""'']+|["""'']+$/g, '').trim();
  const colonIdx = clean.search(/[:：]/);
  if (colonIdx > 0 && colonIdx <= 18) {
    const after = clean.slice(colonIdx + 1).trim();
    if (after) clean = after;
  } else {
    clean = clean.replace(
      /^(?:word|meaning|शब्द|अर्थ|उत्तर|ଉତ୍ତର|ଶବ୍ଦ|ଅର୍ଥ)[ःଃ]\s+/i,
      ''
    );
  }
  return clean
    .replace(/^["""'']+|["""'']+$/g, '')
    .replace(/[।.!,;:]+$/g, '')
    .trim();
}

function getSentCache(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): Map<string, string> {
  const mapId = `${sourceLang}->${lang}`;
  const existing = sentCaches.get(mapId);
  if (existing) return existing;
  const map = new Map<string, string>();
  sentCaches.set(mapId, map);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(sentenceCacheKey(lang, sourceLang));
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && isValidTargetText(v, lang)) {
            map.set(normalizeSentenceKey(k), v.trim());
          }
        }
      }
    } catch {
      // ignore cache parse errors
    }
  }
  return map;
}

function saveSentCache(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): void {
  if (typeof window === 'undefined') return;
  const map = sentCaches.get(`${sourceLang}->${lang}`);
  if (!map) return;
  try {
    const entries = Array.from(map.entries()).slice(-MAX_CACHE_ENTRIES);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(sentenceCacheKey(lang, sourceLang), JSON.stringify(obj));
  } catch {
    // ignore storage quota errors
  }
}

function getWordCache(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): Map<string, string> {
  const mapId = `${sourceLang}->${lang}`;
  const existing = wordCaches.get(mapId);
  if (existing) return existing;
  const map = new Map<string, string>();
  wordCaches.set(mapId, map);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(wordCacheKey(lang, sourceLang));
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && isValidTargetText(v, lang)) {
            map.set(normalizeLookupWord(k, sourceLang), v.trim());
          }
        }
      }
    } catch {
      // ignore cache parse errors
    }
  }
  return map;
}

function saveWordCache(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): void {
  if (typeof window === 'undefined') return;
  const map = wordCaches.get(`${sourceLang}->${lang}`);
  if (!map) return;
  try {
    const entries = Array.from(map.entries()).slice(-MAX_WORD_CACHE_ENTRIES);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(wordCacheKey(lang, sourceLang), JSON.stringify(obj));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedOnlineTranslation(
  englishSentence: string,
  targetLang: TargetLangCode = 'hi',
  sourceLang: SourceLangCode = 'en'
): string | null {
  const key = normalizeSentenceKey(englishSentence);
  if (!key) return null;
  return getSentCache(targetLang, sourceLang).get(key) || null;
}

export function getCachedOnlineHindi(englishSentence: string): string | null {
  return getCachedOnlineTranslation(englishSentence, 'hi', 'en');
}

export function getCachedOnlineWordTranslation(
  word: string,
  targetLang: TargetLangCode = 'hi',
  sourceLang: SourceLangCode = 'en'
): string | null {
  const clean = normalizeLookupWord(word, sourceLang);
  if (!clean) return null;
  return getWordCache(targetLang, sourceLang).get(clean) || null;
}

export function getCachedOnlineWordHindi(word: string): string | null {
  return getCachedOnlineWordTranslation(word, 'hi', 'en');
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer =
    typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort);
  try {
    return await fetch(url, { signal: controller.signal, referrerPolicy: 'no-referrer' });
  } finally {
    if (timer !== null && typeof window !== 'undefined') window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

function isGoogleBlockedResponse(res: Response, client: GoogleClient): boolean {
  const contentType = res.headers?.get?.('content-type') || '';
  if (
    res.status === 429 ||
    res.status === 403 ||
    (res.url && res.url.includes('/sorry')) ||
    contentType.includes('text/html')
  ) {
    googleCooldownUntil[client] = Date.now() + 60_000;
    return true;
  }
  return false;
}

async function fetchGoogleJson(
  text: string,
  targetLang: TargetLangCode | 'en',
  sourceLang: SourceLangCode,
  extraDt: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<unknown | null> {
  const now = Date.now();
  for (const client of GOOGLE_CLIENTS) {
    if (externalSignal?.aborted) return null;
    if (now < googleCooldownUntil[client]) continue;
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=${client}&sl=${encodeURIComponent(
        sourceLang
      )}&tl=${encodeURIComponent(targetLang)}${extraDt}&q=${encodeURIComponent(text)}`;
      const res = await fetchWithTimeout(url, timeoutMs, externalSignal);
      if (isGoogleBlockedResponse(res, client)) continue;
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data)) return data;
    } catch {
      // Try next Google client
    }
  }
  return null;
}

async function fetchGtxTranslation(
  text: string,
  targetLang: TargetLangCode | 'en',
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  if (!hasAvailableGoogleClient()) return null;
  const data = await fetchGoogleJson(text, targetLang, sourceLang, '&dt=t', 4000, externalSignal);
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const combined = data[0]
    .map((chunk: unknown) =>
      Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''
    )
    .join('')
    .trim();
  if (!combined) return null;
  const decoded = decodeHtmlEntities(combined, true);
  if (targetLang === 'or') {
    return decoded
      .split('\n')
      .map((line) => line.replace(/\s*\|\s*$/g, '।').replace(/\s+\|\s+/g, '। '))
      .join('\n');
  }
  return decoded;
}

/**
 * Fetches online romanization (`dt=rm`) for non-Latin Indian scripts
 * so we can render readable Indian-script pronunciation.
 */
export async function fetchWordRomanizationOnline(
  word: string,
  sourceLang: SourceLangCode,
  externalSignal?: AbortSignal
): Promise<string | null> {
  const clean = normalizeLookupWord(word, sourceLang);
  if (!clean) return null;
  const cacheKey = `${sourceLang}:${clean}`;
  if (romanCache.has(cacheKey)) return romanCache.get(cacheKey) || null;
  if (!hasAvailableGoogleClient()) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  try {
    const data = await fetchGoogleJson(clean, 'en', sourceLang, '&dt=rm', 3200, externalSignal);
    const row = Array.isArray(data) && Array.isArray(data[0]) ? data[0][0] : null;
    const rm =
      Array.isArray(row) && typeof row[3] === 'string'
        ? row[3].trim()
        : Array.isArray(row) && typeof row[2] === 'string'
          ? row[2].trim()
          : '';
    if (rm) {
      romanCache.set(cacheKey, rm);
      return rm;
    }
  } catch {
    // Silent fallback to local script transliterator
  }
  return null;
}

function extractGoogleRomanization(data: unknown, preserveNewlines = false): string | null {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const parts: string[] = [];
  for (const chunk of data[0]) {
    if (
      Array.isArray(chunk) &&
      chunk[0] === null &&
      chunk[1] === null &&
      typeof chunk[2] === 'string' &&
      chunk[2].trim()
    ) {
      parts.push(chunk[2]);
    }
  }
  if (parts.length > 0) {
    const joined = preserveNewlines ? parts.join('\n') : parts.join(' ');
    return decodeHtmlEntities(joined, preserveNewlines).trim() || null;
  }
  return null;
}

/**
 * Batches `batch.join('\n')` in ONE Google `tl=hi&dt=t&dt=rm` request.
 * Uses Google's romanization line-by-line when line counts match, otherwise falls back
 * to the local offline Devanagari -> Hinglish converter — recording Hindi voice companions for all.
 */
async function fetchHindiAndHinglishBatch(
  batch: string[],
  sourceLang: SourceLangCode,
  externalSignal?: AbortSignal,
  isSingleWord = false
): Promise<Array<{ hinglish: string; hindi: string } | null> | null> {
  if (batch.length === 0 || !hasAvailableGoogleClient()) return null;
  const query = isSingleWord && sourceLang === 'en' ? batch.map((w) => w.toLowerCase()) : batch;
  const data = await fetchGoogleJson(
    query.join('\n'),
    'hi',
    sourceLang,
    '&dt=t&dt=rm',
    4500,
    externalSignal
  );
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;

  const rawHindi = data[0]
    .map((chunk: unknown) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
    .join('');
  const decodedHindi = decodeHtmlEntities(rawHindi, true);
  const hindiLines = decodedHindi
    .split(/\n+/)
    .map((l) => polishTargetOutput(l, 'hi'))
    .filter(Boolean);
  if (hindiLines.length !== batch.length) return null;

  const rawRoman = extractGoogleRomanization(data, true);
  const romanLines = rawRoman
    ? rawRoman
        .split(/\n+/)
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
    : [];
  const hasAlignedRoman = romanLines.length === batch.length;

  return batch.map((src, idx) => {
    const hiLine = hindiLines[idx];
    if (!isValidTargetText(hiLine, 'hi', src, sourceLang)) return null;
    if (hasAlignedRoman) {
      const rmLine = romanLines[idx];
      if (isValidTargetText(rmLine, 'hi-Latn', src, sourceLang)) {
        return { hinglish: rmLine, hindi: hiLine };
      }
    }
    const localHl = devanagariToHinglish(hiLine);
    if (localHl && isValidTargetText(localHl, 'hi-Latn', src, sourceLang)) {
      return { hinglish: localHl, hindi: hiLine };
    }
    return null;
  });
}

async function fetchHindiAndHinglish(
  text: string,
  sourceLang: SourceLangCode,
  externalSignal?: AbortSignal,
  isSingleWord = false
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;

  // Instant, 100% offline conversion when source is already Devanagari Hindi
  if (sourceLang === 'hi') {
    const hl = devanagariToHinglish(clean);
    if (hl) recordHinglishCompanion(hl, clean);
    return hl || null;
  }

  const queryText = isSingleWord && sourceLang === 'en' ? clean.toLowerCase() : clean;

  // Tier 1 & 2: Google Translate `tl=hi&dt=t&dt=rm` returns BOTH Devanagari Hindi and natural Roman Hinglish
  if (hasAvailableGoogleClient()) {
    try {
      const data = await fetchGoogleJson(
        queryText,
        'hi',
        sourceLang,
        '&dt=t&dt=rm',
        4000,
        externalSignal
      );
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const hindiText = polishTargetOutput(
          data[0]
            .map((chunk: unknown) =>
              Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''
            )
            .join(''),
          'hi'
        );
        const romanText = extractGoogleRomanization(data);
        const validHindi = isValidTargetText(hindiText, 'hi', clean, sourceLang) ? hindiText : null;

        if (romanText && isValidTargetText(romanText, 'hi-Latn', clean, sourceLang)) {
          const cleanedRoman = romanText.replace(/\s+/g, ' ').trim();
          if (validHindi) recordHinglishCompanion(cleanedRoman, validHindi);
          return cleanedRoman;
        }
        if (validHindi) {
          const hl = devanagariToHinglish(validHindi);
          if (isValidTargetText(hl, 'hi-Latn', clean, sourceLang)) {
            recordHinglishCompanion(hl, validHindi);
            return hl;
          }
        }
      }
    } catch {
      // Fall through to Hindi fallback + local converter
    }
  }

  if (externalSignal?.aborted) return null;

  // Fallback: translate to Devanagari Hindi via normal reliable path, then convert locally
  const fallbackHi = isSingleWord
    ? await fetchWordDictionaryMeaning(clean, 'hi', externalSignal, sourceLang)
    : await fetchSingleTranslationReliable(clean, 'hi', externalSignal, sourceLang);
  if (fallbackHi && isValidTargetText(fallbackHi, 'hi', clean, sourceLang)) {
    // Keep only the first synonym for single words so Hinglish stays crisp
    const primaryHi = isSingleWord ? fallbackHi.split(',')[0].trim() : fallbackHi;
    const hl = devanagariToHinglish(primaryHi);
    if (isValidTargetText(hl, 'hi-Latn', clean, sourceLang)) {
      recordHinglishCompanion(hl, primaryHi);
      return hl;
    }
  }

  return null;
}

async function fetchMyMemoryTranslation(
  text: string,
  targetLang: TargetLangCode | 'en',
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;
  // MyMemory does not support hi-Latn as target, though it DOES support hi-Latn -> Indic sources
  if (targetLang === 'hi-Latn') return null;
  if (Date.now() < myMemoryCooldownUntil) return null;

  // MyMemory enforces a ~500 char query limit; split long text at natural boundaries
  if (clean.length > 440) {
    const chunks: string[] = [];
    let buf = '';
    for (const word of clean.split(' ')) {
      if ((buf ? `${buf} ${word}` : word).length <= 420) {
        buf = buf ? `${buf} ${word}` : word;
      } else {
        if (buf) chunks.push(buf);
        buf = word;
      }
    }
    if (buf) chunks.push(buf);
    const out: string[] = [];
    for (const chunk of chunks) {
      if (externalSignal?.aborted) return null;
      const part = await fetchMyMemoryTranslation(chunk, targetLang, externalSignal, sourceLang);
      if (!part) return null;
      out.push(part);
    }
    return out.join(' ').trim() || null;
  }

  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    clean
  )}&langpair=${encodeURIComponent(sourceLang)}|${encodeURIComponent(targetLang)}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (externalSignal?.aborted) return null;
    try {
      const res = await fetchWithTimeout(url, 7500, externalSignal);
      if (res.status === 429 || res.status === 403) {
        const bodyText = await res.text().catch(() => '');
        if (/YOU USED ALL AVAILABLE|QUOTA|DAILY|24 HOURS/i.test(bodyText)) {
          myMemoryCooldownUntil = Date.now() + 5 * 60_000;
          return null;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        return null;
      }
      if (!res.ok) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return null;
      }
      const data = (await res.json()) as {
        responseStatus?: number | string;
        quotaFinished?: boolean | null;
        responseData?: { translatedText?: string };
        matches?: Array<{
          translation?: string;
          match?: number | string;
          segment?: string;
          'created-by'?: string;
        }>;
      };
      if (data?.quotaFinished === true) {
        myMemoryCooldownUntil = Date.now() + 5 * 60_000;
        return null;
      }
      const status = Number(data?.responseStatus);
      if (status && status !== 200) {
        const msg = String(data?.responseData?.translatedText || '');
        if (/YOU USED ALL AVAILABLE|QUOTA|DAILY|24 HOURS/i.test(msg)) {
          myMemoryCooldownUntil = Date.now() + 5 * 60_000;
          return null;
        }
        if (status === 429 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        return null;
      }
      const isSingleWord = !/\s/.test(clean);
      const rawPrimary = decodeHtmlEntities(data?.responseData?.translatedText || '');
      const matches = Array.isArray(data?.matches)
        ? data.matches.map((m) => ({
            text: decodeHtmlEntities(m?.translation || ''),
            score: Number(m?.match) || 0,
            seg: decodeHtmlEntities(m?.segment || '').toLowerCase(),
            isMt: m?.['created-by'] === 'MT!',
          }))
        : [];

      // 1. Strongly prefer MyMemory neural MT! entries (avoids crowdsourced spam in MateCat/Public Web)
      const validMt = matches
        .filter((c) => c.isMt && isValidTargetOrPivotText(c.text, targetLang, clean, sourceLang))
        .filter((c) => !isSingleWord || (c.text.split(/\s+/).length <= 3 && c.text.length <= 40))
        .sort((a, b) => b.score - a.score);
      if (validMt.length > 0) {
        const picked = validMt[0].text;
        return isSingleWord ? picked.replace(/[।.]+$/g, '').trim() : picked;
      }

      // 2. For single words when no MT! entry exists, prefer consensus short exact-segment matches
      if (isSingleWord && matches.length > 0) {
        const cleanLower = clean.toLowerCase();
        const validExact = matches
          .map((c) => ({ ...c, text: c.text.replace(/[।.]+$/g, '').trim() }))
          .filter(
            (c) =>
              c.seg === cleanLower &&
              c.score >= 0.9 &&
              isValidTargetOrPivotText(c.text, targetLang, clean, sourceLang) &&
              c.text.split(/\s+/).length <= 2 &&
              c.text.length <= 36
          );
        if (validExact.length > 0) {
          const counts = new Map<string, number>();
          for (const c of validExact) {
            const k = c.text.toLowerCase();
            counts.set(k, (counts.get(k) || 0) + 1);
          }
          validExact.sort((a, b) => {
            const countDiff =
              (counts.get(b.text.toLowerCase()) || 0) -
              (counts.get(a.text.toLowerCase()) || 0);
            if (countDiff !== 0) return countDiff;
            const aSingle = !/\s/.test(a.text) ? 1 : 0;
            const bSingle = !/\s/.test(b.text) ? 1 : 0;
            if (aSingle !== bSingle) return bSingle - aSingle;
            if (b.score !== a.score) return b.score - a.score;
            return a.text.length - b.text.length;
          });
          return validExact[0].text;
        }
      }

      // 3. Primary translatedText (when clean and appropriately sized)
      if (
        isValidTargetOrPivotText(rawPrimary, targetLang, clean, sourceLang) &&
        (!isSingleWord || (rawPrimary.split(/\s+/).length <= 3 && rawPrimary.length <= 40))
      ) {
        return isSingleWord ? rawPrimary.replace(/[।.]+$/g, '').trim() : rawPrimary;
      }

      // 4. Fallback: highest-scoring clean candidate from data.matches[]
      if (matches.length > 0) {
        const candidates = matches
          .filter((c) => isValidTargetOrPivotText(c.text, targetLang, clean, sourceLang))
          .filter((c) => !isSingleWord || (c.text.split(/\s+/).length <= 3 && c.text.length <= 40))
          .sort((a, b) => {
            if (isSingleWord) {
              const aExact = a.seg.length > 0 && Math.abs(a.seg.length - clean.length) <= 2 ? 1 : 0;
              const bExact = b.seg.length > 0 && Math.abs(b.seg.length - clean.length) <= 2 ? 1 : 0;
              if (aExact !== bExact) return bExact - aExact;
              if (b.score !== a.score) return b.score - a.score;
              return a.text.length - b.text.length;
            }
            return b.score - a.score;
          });
        if (candidates.length > 0) {
          const picked = candidates[0].text;
          return isSingleWord ? picked.replace(/[।.]+$/g, '').trim() : picked;
        }
      }
      return null;
    } catch {
      if (attempt === 0 && !externalSignal?.aborted) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      return null;
    }
  }
  return null;
}

/**
 * Forces MyMemory to invoke its clean neural MT! engine for single words instead of returning
 * polluted crowdsourced single-word entries (e.g. "zodiac symbol for Pices", "chittappa", sentences).
 */
async function fetchMyMemoryWordMeaning(
  word: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeSentenceKey(word);
  if (!clean) return null;
  const queryWord = sourceLang === 'en' ? clean.toLowerCase() : clean;
  const wrapped = sourceLang === 'en' ? `word: ${queryWord}` : `Meaning: ${queryWord}`;
  const rawWrapped = await fetchMyMemoryTranslation(wrapped, targetLang, externalSignal, sourceLang);
  if (rawWrapped) {
    const stripped = stripWordWrapperPrefix(rawWrapped);
    if (
      stripped &&
      stripped.split(/\s+/).length <= 3 &&
      stripped.length <= 36 &&
      isValidTargetText(stripped, targetLang, clean, sourceLang)
    ) {
      return stripped;
    }
  }
  if (externalSignal?.aborted) return null;
  const plain = await fetchMyMemoryTranslation(clean, targetLang, externalSignal, sourceLang);
  if (plain) {
    const cleaned = plain.replace(/[।.]+$/g, '').trim();
    if (
      cleaned &&
      cleaned.split(/\s+/).length <= 3 &&
      cleaned.length <= 36 &&
      isValidTargetText(cleaned, targetLang, clean, sourceLang)
    ) {
      return cleaned;
    }
  }
  return null;
}

async function fetchDirectTranslationReliable(
  text: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;
  if ((sourceLang as string) === (targetLang as string)) return clean;
  if (targetLang === 'hi-Latn') {
    return fetchHindiAndHinglish(clean, sourceLang, externalSignal, false);
  }

  const gtx = await fetchGtxTranslation(clean, targetLang, externalSignal, sourceLang);
  if (isValidTargetText(gtx, targetLang, clean, sourceLang)) {
    return gtx.trim();
  }
  if (externalSignal?.aborted) return null;

  const mm = await fetchMyMemoryTranslation(clean, targetLang, externalSignal, sourceLang);
  if (isValidTargetText(mm, targetLang, clean, sourceLang)) {
    return mm.trim();
  }
  return null;
}

async function fetchSourceToEnglishPivot(
  text: string,
  sourceLang: SourceLangCode,
  externalSignal?: AbortSignal
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;

  const gtx = await fetchGtxTranslation(clean, 'en', externalSignal, sourceLang);
  if (isValidEnglishPivotText(gtx)) {
    return gtx.trim();
  }
  if (externalSignal?.aborted) return null;

  const mm = await fetchMyMemoryTranslation(clean, 'en', externalSignal, sourceLang);
  if (isValidEnglishPivotText(mm)) {
    return mm.trim();
  }
  return null;
}

async function fetchPivotViaEnglish(
  text: string,
  sourceLang: SourceLangCode,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  singleWord = false
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean || sourceLang === 'en' || (sourceLang as string) === (targetLang as string)) {
    return null;
  }

  const enPivot = await fetchSourceToEnglishPivot(clean, sourceLang, externalSignal);
  if (!enPivot || externalSignal?.aborted) return null;
  const cleanEn = singleWord
    ? stripWordWrapperPrefix(enPivot).toLowerCase()
    : enPivot.trim();
  if (!cleanEn) return null;

  if (singleWord) {
    const wordTr = await fetchWordDictionaryMeaning(cleanEn, targetLang, externalSignal, 'en');
    if (isValidTargetText(wordTr, targetLang, clean, sourceLang)) {
      return wordTr.trim();
    }
    return null;
  }

  const finalTr = await fetchDirectTranslationReliable(cleanEn, targetLang, externalSignal, 'en');
  if (isValidTargetText(finalTr, targetLang, clean, sourceLang)) {
    return finalTr.trim();
  }
  return null;
}

// MyMemory direct pairs for these source languages frequently drop clauses or return poor literal Hindi.
const MYMEMORY_PIVOT_SOURCES = new Set<SourceLangCode>(['sa', 'as', 'or', 'kn']);

async function fetchSingleTranslationReliable(
  text: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;
  if ((sourceLang as string) === (targetLang as string)) return clean;

  // Target Hinglish (hi-Latn): Google `tl=hi&dt=t&dt=rm` + local converter + Hindi voice companion
  if (targetLang === 'hi-Latn') {
    return fetchHindiAndHinglish(clean, sourceLang, externalSignal, false);
  }

  // Source Hinglish -> Target Hindi: Google echoes `sl=hi-Latn&tl=hi`, so pivot via English first,
  // and if Google/English pivot is unavailable (e.g. 429), pivot via Gujarati on MyMemory
  if (sourceLang === 'hi-Latn' && targetLang === 'hi') {
    const pivoted = await fetchPivotViaEnglish(clean, 'hi-Latn', 'hi', externalSignal, false);
    if (pivoted) return polishTargetOutput(pivoted, 'hi');
    if (externalSignal?.aborted) return null;
    const guPivot = await fetchMyMemoryTranslation(clean, 'gu', externalSignal, 'hi-Latn');
    if (guPivot && isValidTargetText(guPivot, 'gu', clean, 'hi-Latn')) {
      const hiFromGu = await fetchMyMemoryTranslation(guPivot, 'hi', externalSignal, 'gu');
      if (hiFromGu && isValidTargetText(hiFromGu, 'hi', clean, 'hi-Latn')) {
        return polishTargetOutput(hiFromGu, 'hi');
      }
    }
    return null;
  }

  // Tier 1 & 2: Real Google Translate NMT (client=it -> client=gtx) handles all other pairs directly
  const gtx = await fetchGtxTranslation(clean, targetLang, externalSignal, sourceLang);
  if (isValidTargetText(gtx, targetLang, clean, sourceLang)) {
    return polishTargetOutput(gtx, targetLang);
  }
  if (externalSignal?.aborted) return null;

  // Tier 3 (MyMemory fallback): pivot weak cross-Indian pairs (sa/as/or/kn) via English first
  const isCrossIndian = sourceLang !== 'en';
  if (isCrossIndian && MYMEMORY_PIVOT_SOURCES.has(sourceLang)) {
    const pivoted = await fetchPivotViaEnglish(clean, sourceLang, targetLang, externalSignal, false);
    if (pivoted) return polishTargetOutput(pivoted, targetLang);
    if (externalSignal?.aborted) return null;
  }

  // Try MyMemory direct
  const mm = await fetchMyMemoryTranslation(clean, targetLang, externalSignal, sourceLang);
  const mmValid = isValidTargetText(mm, targetLang, clean, sourceLang);
  if (mmValid && (!isCrossIndian || !isSuspiciouslyTruncated(clean, mm))) {
    return polishTargetOutput(mm, targetLang);
  }
  if (externalSignal?.aborted) return null;

  // If cross-Indian MyMemory direct failed or dropped clauses, rescue via English pivot
  if (isCrossIndian && !MYMEMORY_PIVOT_SOURCES.has(sourceLang)) {
    const pivoted = await fetchPivotViaEnglish(clean, sourceLang, targetLang, externalSignal, false);
    if (pivoted) return polishTargetOutput(pivoted, targetLang);
  }

  return mmValid ? polishTargetOutput(mm, targetLang) : null;
}

async function fetchWordDictionaryMeaning(
  word: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  if ((sourceLang as string) === (targetLang as string)) return word;
  if (targetLang === 'hi-Latn') {
    return fetchHindiAndHinglish(word, sourceLang, externalSignal, true);
  }
  if (sourceLang === 'hi-Latn' && targetLang === 'hi') {
    const pivoted = await fetchPivotViaEnglish(word, 'hi-Latn', 'hi', externalSignal, true);
    if (pivoted) return polishTargetOutput(pivoted, 'hi');
    if (externalSignal?.aborted) return null;
    const guWord = await fetchMyMemoryWordMeaning(word, 'gu', externalSignal, 'hi-Latn');
    if (guWord && isValidTargetText(guWord, 'gu', word, 'hi-Latn')) {
      const hiFromGu = await fetchMyMemoryWordMeaning(guWord, 'hi', externalSignal, 'gu');
      if (hiFromGu && isValidTargetText(hiFromGu, 'hi', word, 'hi-Latn')) {
        return polishTargetOutput(hiFromGu, 'hi');
      }
    }
    return null;
  }
  const queryWord = sourceLang === 'en' ? word.toLowerCase() : word;

  // Tier 1 & 2: Real Google Translate dictionary (client=it -> client=gtx) with synonyms (dt=bd)
  if (hasAvailableGoogleClient()) {
    try {
      const data = await fetchGoogleJson(
        queryWord,
        targetLang,
        sourceLang,
        '&dt=t&dt=bd',
        4000,
        externalSignal
      );
      if (Array.isArray(data)) {
        const candidates: string[] = [];
        if (Array.isArray(data[0])) {
          const primary = polishTargetOutput(
            data[0]
              .map((chunk: unknown) =>
                Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''
              )
              .join(''),
            targetLang
          );
          if (isValidTargetText(primary, targetLang, word, sourceLang)) {
            candidates.push(primary);
          }
        }
        if (Array.isArray(data[1])) {
          for (const group of data[1]) {
            if (!Array.isArray(group) || !Array.isArray(group[1])) continue;
            for (const term of group[1]) {
              if (typeof term !== 'string') continue;
              const cleanTerm = polishTargetOutput(term, targetLang);
              if (
                isValidTargetText(cleanTerm, targetLang, word, sourceLang) &&
                !candidates.includes(cleanTerm)
              ) {
                candidates.push(cleanTerm);
                if (candidates.length >= 3) break;
              }
            }
            if (candidates.length >= 3) break;
          }
        }
        if (candidates.length > 0) {
          const first = candidates[0];
          const second = candidates.find(
            (c) => c !== first && !c.includes(first) && !first.includes(c)
          );
          return second && `${first}, ${second}`.length <= 36 ? `${first}, ${second}` : first;
        }
      }
    } catch {
      // fall through to pivot / MyMemory
    }
  }

  if (externalSignal?.aborted) return null;

  // For Sanskrit words, if direct Google lookup returned empty, pivot sa -> en -> targetLang
  if (sourceLang === 'sa') {
    const pivoted = await fetchPivotViaEnglish(word, 'sa', targetLang, externalSignal, true);
    if (pivoted) return polishTargetOutput(pivoted, targetLang);
    if (externalSignal?.aborted) return null;
  }

  // Tier 3 Fallback: MyMemory wrapped MT lookup for clean single-word meaning
  const mmWord = await fetchMyMemoryWordMeaning(word, targetLang, externalSignal, sourceLang);
  return mmWord ? polishTargetOutput(mmWord, targetLang) : null;
}

/**
 * Fetches rich meaning for a single word in the selected target language when online
 * and stores it in localStorage so future offline reads also know the word.
 */
export async function translateWordOnline(
  word: string,
  externalSignal?: AbortSignal,
  targetLang: TargetLangCode = 'hi',
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeLookupWord(word, sourceLang);
  if (!clean) return null;
  if ((sourceLang as string) === (targetLang as string)) return clean;

  const cache = getWordCache(targetLang, sourceLang);
  const cached = cache.get(clean);
  if (cached && isValidTargetText(cached, targetLang, clean, sourceLang)) return cached;

  // Offline-safe instant Hindi -> Hinglish conversion
  if (sourceLang === 'hi' && targetLang === 'hi-Latn') {
    const hl = devanagariToHinglish(clean);
    if (hl && isValidTargetText(hl, 'hi-Latn', clean, 'hi')) {
      recordHinglishCompanion(hl, clean);
      cache.set(clean, hl);
      saveWordCache('hi-Latn', 'hi');
      return hl;
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  try {
    const meaning = await fetchWordDictionaryMeaning(clean, targetLang, externalSignal, sourceLang);
    if (isValidTargetText(meaning, targetLang, clean, sourceLang)) {
      cache.set(clean, meaning.trim());
      saveWordCache(targetLang, sourceLang);
      return meaning.trim();
    }
  } catch {
    // Silent fallback
  }

  return null;
}

/**
 * Batch-fetches meanings for words on a scanned page in the selected target language when online
 * and caches them permanently in localStorage for future offline use.
 */
export async function translateWordsOnline(
  words: string[],
  externalSignal?: AbortSignal,
  targetLang: TargetLangCode = 'hi',
  sourceLang: SourceLangCode = 'en'
): Promise<Record<string, string>> {
  const cache = getWordCache(targetLang, sourceLang);
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const raw of words) {
    const clean = normalizeLookupWord(raw, sourceLang);
    if (!clean || (sourceLang === 'en' && clean.length < 2) || /^\d+$/.test(clean)) continue;
    if ((sourceLang as string) === (targetLang as string)) {
      result[clean] = clean;
      continue;
    }
    const cached = cache.get(clean);
    if (cached && isValidTargetText(cached, targetLang, clean, sourceLang)) {
      result[clean] = cached;
    } else if (!missing.includes(clean)) {
      missing.push(clean);
    }
  }

  if (missing.length === 0) return result;

  // Instant offline conversion for Hindi -> Hinglish words
  if (sourceLang === 'hi' && targetLang === 'hi-Latn') {
    for (const src of missing) {
      const hl = devanagariToHinglish(src);
      if (hl && isValidTargetText(hl, 'hi-Latn', src, 'hi')) {
        recordHinglishCompanion(hl, src);
        cache.set(src, hl);
        result[src] = hl;
      }
    }
    saveWordCache('hi-Latn', 'hi');
    return result;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }

  try {
    // Fast path: Google Translate NMT batch (1 request per 20 words — incl. Hinglish & hi-Latn->hi pivot)
    const remaining: string[] = [];
    if (hasAvailableGoogleClient()) {
      const batchSize = 20;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (externalSignal?.aborted) break;
        const batch = missing.slice(i, i + batchSize);

        if (targetLang === 'hi-Latn') {
          const hlBatch = await fetchHindiAndHinglishBatch(batch, sourceLang, externalSignal, true);
          if (hlBatch) {
            batch.forEach((src, idx) => {
              const pair = hlBatch[idx];
              if (pair && isValidTargetText(pair.hinglish, 'hi-Latn', src, sourceLang)) {
                recordHinglishCompanion(pair.hinglish, pair.hindi);
                cache.set(src, pair.hinglish);
                result[src] = pair.hinglish;
              } else {
                remaining.push(src);
              }
            });
            continue;
          }
          remaining.push(...batch);
          continue;
        }

        if (sourceLang === 'hi-Latn' && targetLang === 'hi') {
          const enBlock = await fetchGtxTranslation(batch.join('\n'), 'en', externalSignal, 'hi-Latn');
          const enLines = enBlock
            ? enBlock
                .split(/\n+/)
                .map((l) => decodeHtmlEntities(l).toLowerCase())
                .filter(Boolean)
            : [];
          if (enLines.length === batch.length) {
            const hiBlock = await fetchGtxTranslation(enLines.join('\n'), 'hi', externalSignal, 'en');
            const hiLines = hiBlock
              ? hiBlock
                  .split(/\n+/)
                  .map((l) => decodeHtmlEntities(l))
                  .filter(Boolean)
              : [];
            if (hiLines.length === batch.length) {
              batch.forEach((src, idx) => {
                const tr = hiLines[idx];
                if (isValidTargetText(tr, 'hi', src, 'hi-Latn')) {
                  cache.set(src, tr);
                  result[src] = tr;
                } else {
                  remaining.push(src);
                }
              });
              continue;
            }
          }
          remaining.push(...batch);
          continue;
        }

        const translatedBlock = await fetchGtxTranslation(
          batch.join('\n'),
          targetLang,
          externalSignal,
          sourceLang
        );
        if (translatedBlock) {
          const lines = translatedBlock
            .split(/\n+/)
            .map((l) => decodeHtmlEntities(l))
            .filter(Boolean);
          if (lines.length === batch.length) {
            batch.forEach((src, idx) => {
              const tr = lines[idx];
              if (isValidTargetText(tr, targetLang, src, sourceLang)) {
                cache.set(src, tr);
                result[src] = tr;
              } else {
                remaining.push(src);
              }
            });
            continue;
          }
        }
        remaining.push(...batch);
      }
    } else {
      remaining.push(...missing);
    }

    // Fill remaining words politely via MyMemory fallback (capped to keep quota healthy)
    const toFetchIndividually = remaining.slice(0, 20);
    const concurrency = 2;
    for (let i = 0; i < toFetchIndividually.length; i += concurrency) {
      if (externalSignal?.aborted) break;
      const slice = toFetchIndividually.slice(i, i + concurrency);
      const settled = await Promise.all(
        slice.map(async (src) => ({
          src,
          meaning: await fetchWordDictionaryMeaning(src, targetLang, externalSignal, sourceLang),
        }))
      );
      for (const { src, meaning } of settled) {
        if (isValidTargetText(meaning, targetLang, src, sourceLang)) {
          cache.set(src, meaning.trim());
          result[src] = meaning.trim();
        }
      }
    }

    saveWordCache(targetLang, sourceLang);
  } catch {
    // Silent fallback
  }

  return result;
}

/**
 * Translates an array of sentences from sourceLang (English + 14 Indian languages)
 * to the selected targetLang (14 Indian languages).
 */
export async function translateSentencesOnline(
  sentences: string[],
  externalSignal?: AbortSignal,
  targetLang: TargetLangCode = 'hi',
  sourceLang: SourceLangCode = 'en'
): Promise<Record<string, string>> {
  const cache = getSentCache(targetLang, sourceLang);
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const raw of sentences) {
    const clean = normalizeSentenceKey(raw);
    if (!clean) continue;
    if ((sourceLang as string) === (targetLang as string)) {
      result[clean] = clean;
      continue;
    }
    const cached = cache.get(clean);
    if (cached && isValidTargetText(cached, targetLang, clean, sourceLang)) {
      result[clean] = cached;
    } else if (!missing.includes(clean)) {
      missing.push(clean);
    }
  }

  if (missing.length === 0) return result;

  // Instant offline conversion for Hindi -> Hinglish sentences
  if (sourceLang === 'hi' && targetLang === 'hi-Latn') {
    for (const src of missing) {
      const hl = devanagariToHinglish(src);
      if (hl && isValidTargetText(hl, 'hi-Latn', src, 'hi')) {
        recordHinglishCompanion(hl, src);
        cache.set(src, hl);
        result[src] = hl;
      }
    }
    saveSentCache('hi-Latn', 'hi');
    return result;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }

  try {
    const remaining: string[] = [];

    // Fast path: Google Translate NMT batch (1 request per 10 sentences — incl. Hinglish & hi-Latn->hi pivot)
    if (hasAvailableGoogleClient()) {
      const batchSize = 10;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (externalSignal?.aborted) break;
        const batch = missing.slice(i, i + batchSize);

        if (targetLang === 'hi-Latn') {
          const hlBatch = await fetchHindiAndHinglishBatch(batch, sourceLang, externalSignal, false);
          if (hlBatch) {
            batch.forEach((src, idx) => {
              const pair = hlBatch[idx];
              if (pair && isValidTargetText(pair.hinglish, 'hi-Latn', src, sourceLang)) {
                recordHinglishCompanion(pair.hinglish, pair.hindi);
                cache.set(src, pair.hinglish);
                result[src] = pair.hinglish;
              } else {
                remaining.push(src);
              }
            });
            continue;
          }
          remaining.push(...batch);
          continue;
        }

        if (sourceLang === 'hi-Latn' && targetLang === 'hi') {
          const enBlock = await fetchGtxTranslation(batch.join('\n'), 'en', externalSignal, 'hi-Latn');
          const enLines = enBlock
            ? enBlock
                .split(/\n+/)
                .map((l) => l.trim())
                .filter(Boolean)
            : [];
          if (enLines.length === batch.length) {
            const hiBlock = await fetchGtxTranslation(enLines.join('\n'), 'hi', externalSignal, 'en');
            const hiLines = hiBlock
              ? hiBlock
                  .split(/\n+/)
                  .map((l) => l.trim())
                  .filter(Boolean)
              : [];
            if (hiLines.length === batch.length) {
              batch.forEach((src, idx) => {
                const tr = hiLines[idx];
                if (isValidTargetText(tr, 'hi', src, 'hi-Latn')) {
                  cache.set(src, tr);
                  result[src] = tr;
                } else {
                  remaining.push(src);
                }
              });
              continue;
            }
          }
          remaining.push(...batch);
          continue;
        }

        const translatedBlock = await fetchGtxTranslation(
          batch.join('\n'),
          targetLang,
          externalSignal,
          sourceLang
        );
        if (translatedBlock) {
          const lines = translatedBlock
            .split(/\n+/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length === batch.length) {
            batch.forEach((src, idx) => {
              const tr = lines[idx];
              if (isValidTargetText(tr, targetLang, src, sourceLang)) {
                cache.set(src, tr);
                result[src] = tr;
              } else {
                remaining.push(src);
              }
            });
            continue;
          }
        }
        remaining.push(...batch);
      }
    } else {
      remaining.push(...missing);
    }

    // Reliable fallback (and primary path for sa -> non-English pivot): concurrency 3
    const concurrency = 3;
    for (let i = 0; i < remaining.length; i += concurrency) {
      if (externalSignal?.aborted) break;
      const slice = remaining.slice(i, i + concurrency);
      const settled = await Promise.all(
        slice.map(async (src) => ({
          src,
          translated: await fetchSingleTranslationReliable(
            src,
            targetLang,
            externalSignal,
            sourceLang
          ),
        }))
      );
      for (const { src, translated } of settled) {
        if (isValidTargetText(translated, targetLang, src, sourceLang)) {
          cache.set(src, translated.trim());
          result[src] = translated.trim();
        }
      }
    }

    saveSentCache(targetLang, sourceLang);
  } catch {
    // Silent fallback
  }

  return result;
}
