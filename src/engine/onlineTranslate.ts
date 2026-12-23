import { TargetLangCode, getTargetLanguage, matchesLanguageScript } from './languages';

/**
 * Keyless browser-side online translation (zero API keys, zero backend).
 * Primary: Google Translate GTX endpoint (with automatic 429/error cooldown).
 * Fallback: MyMemory public API (CORS `*`, verified HTTP 200 across all 28 languages).
 * Caches verified native-script results in localStorage for future offline reads.
 */

const HINDI_CACHE_KEY = 'padhoguide_online_hi_cache_v1';
const HINDI_WORD_CACHE_KEY = 'padhoguide_word_hi_cache_v1';
const MAX_CACHE_ENTRIES = 350;
const MAX_WORD_CACHE_ENTRIES = 1500;

const sentCaches = new Map<TargetLangCode, Map<string, string>>();
const wordCaches = new Map<TargetLangCode, Map<string, string>>();

// Short cooldown if Google GTX rate-limits (HTTP 429) so we switch immediately to MyMemory
let gtxCooldownUntil = 0;

function sentenceCacheKey(lang: TargetLangCode): string {
  return lang === 'hi' ? HINDI_CACHE_KEY : `padhoguide_online_${lang}_cache_v1`;
}

function wordCacheKey(lang: TargetLangCode): string {
  return lang === 'hi' ? HINDI_WORD_CACHE_KEY : `padhoguide_word_${lang}_cache_v1`;
}

function normalizeSentenceKey(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function normalizeLookupWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/g, '');
}

function isBadTranslationString(text: string): boolean {
  return /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE|PLEASE SELECT TWO/i.test(text);
}

function isValidTargetText(
  text: string | null | undefined,
  targetLang: TargetLangCode,
  sourceText?: string
): text is string {
  if (!text) return false;
  const trimmed = text.trim();
  if (!trimmed || isBadTranslationString(trimmed)) return false;
  if (!matchesLanguageScript(trimmed, targetLang)) return false;
  // For Latin-script world languages (es, fr, de, etc.), reject exact untranslated English sentences
  if (sourceText && getTargetLanguage(targetLang).isLatinScript) {
    const srcNorm = normalizeSentenceKey(sourceText).toLowerCase();
    const trNorm = normalizeSentenceKey(trimmed).toLowerCase();
    if (srcNorm.split(/\s+/).length >= 3 && srcNorm === trNorm) {
      return false;
    }
  }
  return true;
}

function getSentCache(lang: TargetLangCode): Map<string, string> {
  const existing = sentCaches.get(lang);
  if (existing) return existing;
  const map = new Map<string, string>();
  sentCaches.set(lang, map);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(sentenceCacheKey(lang));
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

function saveSentCache(lang: TargetLangCode): void {
  if (typeof window === 'undefined') return;
  const map = sentCaches.get(lang);
  if (!map) return;
  try {
    const entries = Array.from(map.entries()).slice(-MAX_CACHE_ENTRIES);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(sentenceCacheKey(lang), JSON.stringify(obj));
  } catch {
    // ignore storage quota errors
  }
}

function getWordCache(lang: TargetLangCode): Map<string, string> {
  const existing = wordCaches.get(lang);
  if (existing) return existing;
  const map = new Map<string, string>();
  wordCaches.set(lang, map);
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(wordCacheKey(lang));
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && isValidTargetText(v, lang)) {
            map.set(normalizeLookupWord(k), v.trim());
          }
        }
      }
    } catch {
      // ignore cache parse errors
    }
  }
  return map;
}

function saveWordCache(lang: TargetLangCode): void {
  if (typeof window === 'undefined') return;
  const map = wordCaches.get(lang);
  if (!map) return;
  try {
    const entries = Array.from(map.entries()).slice(-MAX_WORD_CACHE_ENTRIES);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(wordCacheKey(lang), JSON.stringify(obj));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedOnlineTranslation(
  englishSentence: string,
  targetLang: TargetLangCode = 'hi'
): string | null {
  const key = normalizeSentenceKey(englishSentence);
  if (!key) return null;
  return getSentCache(targetLang).get(key) || null;
}

export function getCachedOnlineHindi(englishSentence: string): string | null {
  return getCachedOnlineTranslation(englishSentence, 'hi');
}

export function getCachedOnlineWordTranslation(
  word: string,
  targetLang: TargetLangCode = 'hi'
): string | null {
  const clean = normalizeLookupWord(word);
  if (!clean) return null;
  return getWordCache(targetLang).get(clean) || null;
}

export function getCachedOnlineWordHindi(word: string): string | null {
  return getCachedOnlineWordTranslation(word, 'hi');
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
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal
): Promise<string | null> {
  if (Date.now() < gtxCooldownUntil) return null;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetchWithTimeout(url, 3200, externalSignal);
    if (res.status === 429 || res.status === 403) {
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

async function fetchMyMemoryTranslation(
  text: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal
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
      const part = await fetchMyMemoryTranslation(chunk, targetLang, externalSignal);
      if (!part) return null;
      out.push(part);
    }
    return out.join(' ').trim() || null;
  }

  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    clean
  )}&langpair=en|${encodeURIComponent(targetLang)}`;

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
              isValidTargetText(c.text, targetLang, clean) &&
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

      if (isValidTargetText(primary, targetLang, clean)) {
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
          .filter((c) => isValidTargetText(c.text, targetLang, clean))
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

async function fetchSingleTranslationReliable(
  text: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal
): Promise<string | null> {
  const clean = normalizeSentenceKey(text);
  if (!clean) return null;

  const gtx = await fetchGtxTranslation(clean, targetLang, externalSignal);
  if (isValidTargetText(gtx, targetLang, clean)) {
    return gtx.trim();
  }
  if (externalSignal?.aborted) return null;

  const mm = await fetchMyMemoryTranslation(clean, targetLang, externalSignal);
  if (isValidTargetText(mm, targetLang, clean)) {
    return mm.trim();
  }
  return null;
}

async function fetchWordDictionaryMeaning(
  word: string,
  targetLang: TargetLangCode,
  externalSignal?: AbortSignal
): Promise<string | null> {
  if (Date.now() >= gtxCooldownUntil) {
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
        targetLang
      )}&dt=t&dt=bd&q=${encodeURIComponent(word)}`;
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
  const mm = await fetchMyMemoryTranslation(word, targetLang, externalSignal);
  if (isValidTargetText(mm, targetLang)) {
    return mm.replace(/[।.]+$/g, '').trim();
  }
  return null;
}

/**
 * Fetches rich meaning for a single English word in the selected Indian language when online
 * and stores it in localStorage so future offline reads also know the word.
 */
export async function translateWordOnline(
  word: string,
  externalSignal?: AbortSignal,
  targetLang: TargetLangCode = 'hi'
): Promise<string | null> {
  const clean = normalizeLookupWord(word);
  if (!clean) return null;

  const cache = getWordCache(targetLang);
  const cached = cache.get(clean);
  if (cached && isValidTargetText(cached, targetLang)) return cached;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  try {
    const meaning = await fetchWordDictionaryMeaning(clean, targetLang, externalSignal);
    if (isValidTargetText(meaning, targetLang)) {
      cache.set(clean, meaning.trim());
      saveWordCache(targetLang);
      return meaning.trim();
    }
  } catch {
    // Silent fallback
  }

  return null;
}

/**
 * Batch-fetches meanings for words on a scanned page in the selected Indian language when online
 * and caches them permanently in localStorage for future offline use.
 */
export async function translateWordsOnline(
  words: string[],
  externalSignal?: AbortSignal,
  targetLang: TargetLangCode = 'hi'
): Promise<Record<string, string>> {
  const cache = getWordCache(targetLang);
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const raw of words) {
    const clean = normalizeLookupWord(raw);
    if (!clean || clean.length < 2 || /^\d+$/.test(clean)) continue;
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
    // Try Google GTX newline batch first when not rate-limited
    const remaining: string[] = [];
    if (Date.now() >= gtxCooldownUntil) {
      const batchSize = 12;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (externalSignal?.aborted) break;
        const batch = missing.slice(i, i + batchSize);
        const translatedBlock = await fetchGtxTranslation(
          batch.join('\n'),
          targetLang,
          externalSignal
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
          meaning: await fetchWordDictionaryMeaning(src, targetLang, externalSignal),
        }))
      );
      for (const { src, meaning } of settled) {
        if (isValidTargetText(meaning, targetLang)) {
          cache.set(src, meaning.trim());
          result[src] = meaning.trim();
        }
      }
    }

    saveWordCache(targetLang);
  } catch {
    // Silent fallback
  }

  return result;
}

/**
 * Translates an array of English sentences to the selected Indian language when online.
 * Normalizes internal newlines so multi-line scanned photo paragraphs never break alignment.
 * Primary: Google GTX, automatic fallback: MyMemory API (verified HTTP 200 for all 13 languages).
 */
export async function translateSentencesOnline(
  sentences: string[],
  externalSignal?: AbortSignal,
  targetLang: TargetLangCode = 'hi'
): Promise<Record<string, string>> {
  const cache = getSentCache(targetLang);
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const raw of sentences) {
    const clean = normalizeSentenceKey(raw);
    if (!clean) continue;
    const cached = cache.get(clean);
    if (cached && isValidTargetText(cached, targetLang, clean)) {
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

    // Fast path: Google GTX batch (only if not in 429 cooldown)
    if (Date.now() >= gtxCooldownUntil) {
      const batchSize = 6;
      for (let i = 0; i < missing.length; i += batchSize) {
        if (externalSignal?.aborted) break;
        const batch = missing.slice(i, i + batchSize);
        const translatedBlock = await fetchGtxTranslation(
          batch.join('\n'),
          targetLang,
          externalSignal
        );
        if (translatedBlock) {
          const lines = translatedBlock
            .split(/\n+/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length === batch.length) {
            batch.forEach((src, idx) => {
              const tr = lines[idx];
              if (isValidTargetText(tr, targetLang, src)) {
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

    // Reliable fallback: per-sentence MyMemory API (concurrency 3) with zero newline corruption
    const concurrency = 3;
    for (let i = 0; i < remaining.length; i += concurrency) {
      if (externalSignal?.aborted) break;
      const slice = remaining.slice(i, i + concurrency);
      const settled = await Promise.all(
        slice.map(async (src) => ({
          src,
          translated: await fetchSingleTranslationReliable(src, targetLang, externalSignal),
        }))
      );
      for (const { src, translated } of settled) {
        if (isValidTargetText(translated, targetLang, src)) {
          cache.set(src, translated.trim());
          result[src] = translated.trim();
        }
      }
    }

    saveSentCache(targetLang);
  } catch {
    // Silent fallback
  }

  return result;
}
