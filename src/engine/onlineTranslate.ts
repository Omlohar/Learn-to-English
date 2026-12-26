import {
  SourceLangCode,
  TargetLangCode,
  getTargetLanguage,
  matchesLanguageScript,
} from './languages';
import { normalizeSourceLookupWord } from './foreignPhonetics';

/**
 * Keyless browser-side online translation (zero API keys, zero backend).
 * Primary: Google Translate GTX endpoint (with automatic 429/error cooldown).
 * Fallback: MyMemory public API (CORS `*`).
 * Supports 17 source languages (English, Sanskrit, 15 World) -> 29 target languages (14 Indian + 15 World).
 * Caches verified native-script results in localStorage for future offline reads.
 */

const HINDI_CACHE_KEY = 'padhoguide_online_hi_cache_v1';
const HINDI_WORD_CACHE_KEY = 'padhoguide_word_hi_cache_v1';
const MAX_CACHE_ENTRIES = 350;
const MAX_WORD_CACHE_ENTRIES = 1500;

const sentCaches = new Map<string, Map<string, string>>();
const wordCaches = new Map<string, Map<string, string>>();
const romanCache = new Map<string, string>();

// Short cooldown if Google GTX rate-limits (HTTP 429) so we switch immediately to MyMemory
let gtxCooldownUntil = 0;

function sentenceCacheKey(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): string {
  if (sourceLang === 'en') {
    return lang === 'hi' ? HINDI_CACHE_KEY : `padhoguide_online_${lang}_cache_v1`;
  }
  return `padhoguide_online_${sourceLang}_${lang}_cache_v1`;
}

function wordCacheKey(lang: TargetLangCode, sourceLang: SourceLangCode = 'en'): string {
  if (sourceLang === 'en') {
    return lang === 'hi' ? HINDI_WORD_CACHE_KEY : `padhoguide_word_${lang}_cache_v1`;
  }
  return `padhoguide_word_${sourceLang}_${lang}_cache_v1`;
}

function normalizeSentenceKey(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function normalizeLookupWord(raw: string, sourceLang: SourceLangCode = 'en'): string {
  return normalizeSourceLookupWord(raw, sourceLang);
}

function isBadTranslationString(text: string): boolean {
  return /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE|PLEASE SELECT TWO|^\s*0\s*मी\s*\(/i.test(text);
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
  const trimmed = text.trim();
  if (!trimmed || isBadTranslationString(trimmed)) return false;
  const latinCount = (trimmed.match(/[A-Za-z]/g) || []).length;
  const devanagariCount = (trimmed.match(/[\u0900-\u097F]/g) || []).length;
  return latinCount >= 2 && latinCount > devanagariCount;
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
  const trimmed = text.trim();
  if (!trimmed || isBadTranslationString(trimmed)) return false;
  if (!matchesLanguageScript(trimmed, targetLang)) return false;
  if (sourceText) {
    const srcNorm = normalizeComparisonText(sourceText);
    const trNorm = normalizeComparisonText(trimmed);
    const isDiffLang = Boolean(sourceLang && (sourceLang as string) !== (targetLang as string));
    const wordCount = srcNorm ? srcNorm.split(/\s+/).length : 0;
    // Reject untranslated verbatim echoes for Latin targets (3+ words) or cross-language pairs (2+ words, e.g. sa -> hi)
    if (
      srcNorm &&
      srcNorm === trNorm &&
      ((isDiffLang && wordCount >= 2) ||
        (getTargetLanguage(targetLang).isLatinScript && wordCount >= 3))
    ) {
      return false;
    }
  }
  return true;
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

async function fetchGtxTranslation(
  text: string,
  targetLang: TargetLangCode | 'en',
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  if (Date.now() < gtxCooldownUntil) return null;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sourceLang
    )}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetchWithTimeout(url, 3200, externalSignal);
    const contentType = res.headers?.get?.('content-type') || '';
    if (
      res.status === 429 ||
      res.status === 403 ||
      (res.url && res.url.includes('/sorry')) ||
      contentType.includes('text/html')
    ) {
      gtxCooldownUntil = Date.now() + 60_000;
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const combined = data[0]
      .map((chunk: unknown) =>
        Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''
      )
      .join('')
      .trim();
    return combined || null;
  } catch {
    return null;
  }
}

/**
 * Fetches online romanization (`dt=rm`) for non-Latin scripts (Chinese, Japanese, Korean, Arabic, Russian, Thai, Persian)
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
  if (Date.now() < gtxCooldownUntil) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sourceLang
    )}&tl=en&dt=rm&q=${encodeURIComponent(clean)}`;
    const res = await fetchWithTimeout(url, 3000, externalSignal);
    if (res.status === 429 || res.status === 403) {
      gtxCooldownUntil = Date.now() + 60_000;
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    const row = Array.isArray(data?.[0]) ? data[0][0] : null;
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

async function fetchMyMemoryTranslation(
  text: string,
  targetLang: TargetLangCode | 'en',
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;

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
        responseData?: { translatedText?: string };
        matches?: Array<{
          translation?: string;
          match?: number | string;
          segment?: string;
        }>;
      };
      const status = Number(data?.responseStatus);
      if (status && status !== 200) {
        if (status === 429 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        return null;
      }
      const isSingleWord = !/\s/.test(clean);
      const primary = data?.responseData?.translatedText?.trim();

      if (isSingleWord && Array.isArray(data?.matches) && data.matches.length > 0) {
        const cleanLower = clean.toLowerCase();
        const validExact = data.matches
          .map((m) => ({
            text: (m?.translation || '').replace(/[।.]+$/g, '').trim(),
            score: Number(m?.match) || 0,
            seg: (m?.segment || '').trim().toLowerCase(),
          }))
          .filter(
            (c) =>
              c.seg === cleanLower &&
              c.score >= 0.9 &&
              isValidTargetOrPivotText(c.text, targetLang, clean, sourceLang) &&
              c.text.split(/\s+/).length <= 2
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

      if (isValidTargetOrPivotText(primary, targetLang, clean, sourceLang)) {
        return primary;
      }
      // Fallback: inspect data.matches[] for a clean native-script translation
      // (MyMemory sometimes puts Latin transliteration or wrong entries as translatedText)
      if (Array.isArray(data?.matches) && data.matches.length > 0) {
        const candidates = data.matches
          .map((m) => ({
            text: (m?.translation || '').trim(),
            score: Number(m?.match) || 0,
            segLen: (m?.segment || '').trim().length,
          }))
          .filter((c) => isValidTargetOrPivotText(c.text, targetLang, clean, sourceLang))
          .filter((c) => !isSingleWord || c.text.split(/\s+/).length <= 3)
          .sort((a, b) => {
            if (isSingleWord) {
              const aExact = a.segLen > 0 && Math.abs(a.segLen - clean.length) <= 2 ? 1 : 0;
              const bExact = b.segLen > 0 && Math.abs(b.segLen - clean.length) <= 2 ? 1 : 0;
              if (aExact !== bExact) return bExact - aExact;
              if (b.score !== a.score) return b.score - a.score;
              return a.text.length - b.text.length;
            }
            return b.score - a.score;
          });
        if (candidates.length > 0) {
          return candidates[0].text;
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

async function fetchDirectTranslationReliable(
  text: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;
  if ((sourceLang as string) === (targetLang as string)) return clean;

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

async function fetchSanskritToEnglishPivot(
  text: string,
  externalSignal?: AbortSignal
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;

  const gtx = await fetchGtxTranslation(clean, 'en', externalSignal, 'sa');
  if (isValidEnglishPivotText(gtx)) {
    return gtx.trim();
  }
  if (externalSignal?.aborted) return null;

  const mm = await fetchMyMemoryTranslation(clean, 'en', externalSignal, 'sa');
  if (isValidEnglishPivotText(mm)) {
    return mm.trim();
  }
  return null;
}

async function fetchSanskritPivotTranslation(
  text: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  singleWord = false
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean || targetLang === 'sa') return null;

  const enPivot = await fetchSanskritToEnglishPivot(clean, externalSignal);
  if (!enPivot || externalSignal?.aborted) return null;
  const cleanEn = singleWord ? enPivot.replace(/[।.,!?;:]+$/g, '').trim() : enPivot.trim();
  if (!cleanEn) return null;

  if (singleWord) {
    const wordTr = await fetchWordDictionaryMeaning(cleanEn, targetLang, externalSignal, 'en');
    if (isValidTargetText(wordTr, targetLang, clean, 'sa')) {
      return wordTr.trim();
    }
    return null;
  }

  const finalTr = await fetchDirectTranslationReliable(cleanEn, targetLang, externalSignal, 'en');
  if (isValidTargetText(finalTr, targetLang, clean, 'sa')) {
    return finalTr.trim();
  }
  return null;
}

async function fetchSingleTranslationReliable(
  text: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;
  if ((sourceLang as string) === (targetLang as string)) return clean;

  // Direct sa -> hi on public translators frequently echoes Sanskrit or gives poor literal output.
  // Pivoting sa -> en -> targetLang yields much more accurate natural meanings.
  if (sourceLang === 'sa') {
    const pivoted = await fetchSanskritPivotTranslation(clean, targetLang, externalSignal, false);
    if (pivoted) return pivoted;
    if (externalSignal?.aborted) return null;
  }

  return fetchDirectTranslationReliable(clean, targetLang, externalSignal, sourceLang);
}

async function fetchWordDictionaryMeaning(
  word: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal,
  sourceLang: SourceLangCode = 'en'
): Promise<string | null> {
  if ((sourceLang as string) === (targetLang as string)) return word;
  if (sourceLang === 'sa') {
    const pivoted = await fetchSanskritPivotTranslation(word, targetLang, externalSignal, true);
    if (pivoted) return pivoted;
    if (externalSignal?.aborted) return null;
  }
  if (Date.now() >= gtxCooldownUntil) {
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        sourceLang
      )}&tl=${encodeURIComponent(targetLang)}&dt=t&dt=bd&q=${encodeURIComponent(word)}`;
      const res = await fetchWithTimeout(url, 3200, externalSignal);
      if (res.status === 429 || res.status === 403) {
        gtxCooldownUntil = Date.now() + 60_000;
      } else if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const candidates: string[] = [];
          if (Array.isArray(data[0])) {
            const primary = data[0]
              .map((chunk: unknown) =>
                Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''
              )
              .join('')
              .replace(/\s+/g, ' ')
              .trim();
            if (isValidTargetText(primary, targetLang)) {
              candidates.push(primary);
            }
          }
          if (Array.isArray(data[1])) {
            for (const group of data[1]) {
              if (!Array.isArray(group) || !Array.isArray(group[1])) continue;
              for (const term of group[1]) {
                if (typeof term !== 'string') continue;
                const cleanTerm = term.replace(/\s+/g, ' ').trim();
                if (isValidTargetText(cleanTerm, targetLang) && !candidates.includes(cleanTerm)) {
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
      }
    } catch {
      // fall through to MyMemory
    }
  }

  if (externalSignal?.aborted) return null;

  // Fallback: MyMemory API for single word lookup
  const mm = await fetchMyMemoryTranslation(word, targetLang, externalSignal, sourceLang);
  if (isValidTargetText(mm, targetLang)) {
    return mm.replace(/[।.]+$/g, '').trim();
  }
  return null;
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
  if (cached && isValidTargetText(cached, targetLang)) return cached;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  try {
    const meaning = await fetchWordDictionaryMeaning(clean, targetLang, externalSignal, sourceLang);
    if (isValidTargetText(meaning, targetLang)) {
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
    if (cached && isValidTargetText(cached, targetLang)) {
      result[clean] = cached;
    } else if (!missing.includes(clean)) {
      missing.push(clean);
    }
  }

  if (missing.length === 0) return result;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }

  try {
    // For Sanskrit -> non-English, skip direct batch so each word uses the 2-step sa -> en -> targetLang pivot
    const remaining: string[] = [];
    const allowDirectWordBatch =
      Date.now() >= gtxCooldownUntil && sourceLang !== 'sa';
    if (allowDirectWordBatch) {
      const batchSize = 12;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (externalSignal?.aborted) break;
        const batch = missing.slice(i, i + batchSize);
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
              if (isValidTargetText(tr, targetLang)) {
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
        if (isValidTargetText(meaning, targetLang)) {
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
 * Translates an array of sentences from sourceLang (English, Sanskrit, or any of 15 World languages)
 * to the selected targetLang (14 Indian including Sanskrit + 15 World languages).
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
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }

  try {
    const remaining: string[] = [];

    // For Sanskrit -> non-English, skip direct batch and use the reliable 2-step sa -> en -> targetLang pivot
    const allowDirectGtxBatch =
      Date.now() >= gtxCooldownUntil && sourceLang !== 'sa';

    // Fast path: Google GTX batch (only if not in 429 cooldown)
    if (allowDirectGtxBatch) {
      const batchSize = 6;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (externalSignal?.aborted) break;
        const batch = missing.slice(i, i + batchSize);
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
