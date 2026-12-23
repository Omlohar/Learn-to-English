/**
 * Keyless browser-side online Hindi enhancement (zero API keys, zero backend).
 * Works on GitHub Pages, PWA, and standalone PadhoGuide.html when internet is available,
 * and falls back silently to the built-in offline engine whenever offline or blocked.
 */

const CACHE_KEY = 'padhoguide_online_hi_cache_v1';
const WORD_CACHE_KEY = 'padhoguide_word_hi_cache_v1';
const MAX_CACHE_ENTRIES = 250;
const MAX_WORD_CACHE_ENTRIES = 1200;

const memCache = new Map<string, string>();
const wordMemCache = new Map<string, string>();
let cacheLoaded = false;
let wordCacheLoaded = false;

function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function normalizeLookupWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/g, '');
}

function loadCacheOnce(): void {
  if (cacheLoaded || typeof window === 'undefined') return;
  cacheLoaded = true;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        memCache.set(k, v);
      }
    }
  } catch {
    // ignore cache parse errors
  }
}

function saveCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(memCache.entries()).slice(-MAX_CACHE_ENTRIES);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage quota errors
  }
}

function loadWordCacheOnce(): void {
  if (wordCacheLoaded || typeof window === 'undefined') return;
  wordCacheLoaded = true;
  try {
    const raw = localStorage.getItem(WORD_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim() && hasDevanagari(v)) {
        wordMemCache.set(k.toLowerCase(), v.trim());
      }
    }
  } catch {
    // ignore cache parse errors
  }
}

function saveWordCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(wordMemCache.entries()).slice(-MAX_WORD_CACHE_ENTRIES);
    const obj: Record<string, string> = {};
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(WORD_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedOnlineHindi(englishSentence: string): string | null {
  loadCacheOnce();
  return memCache.get(englishSentence.trim()) || null;
}

export function getCachedOnlineWordHindi(word: string): string | null {
  loadWordCacheOnce();
  const clean = normalizeLookupWord(word);
  if (!clean) return null;
  return wordMemCache.get(clean) || null;
}

async function fetchSingleTranslation(text: string, signal: AbortSignal): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const combined = data[0]
    .map((chunk: unknown) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
    .join('')
    .trim();
  return combined || null;
}

async function fetchWordDictionaryMeaning(word: string, signal: AbortSignal): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&dt=bd&q=${encodeURIComponent(word)}`;
  const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data)) return null;

  const candidates: string[] = [];

  if (Array.isArray(data[0])) {
    const primary = data[0]
      .map((chunk: unknown) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (primary && hasDevanagari(primary)) {
      candidates.push(primary);
    }
  }

  // Also check dictionary sense groups (data[1]) for clear Hindi meanings
  if (Array.isArray(data[1])) {
    for (const group of data[1]) {
      if (!Array.isArray(group) || !Array.isArray(group[1])) continue;
      for (const term of group[1]) {
        if (typeof term !== 'string') continue;
        const cleanTerm = term.replace(/\s+/g, ' ').trim();
        if (cleanTerm && hasDevanagari(cleanTerm) && !candidates.includes(cleanTerm)) {
          candidates.push(cleanTerm);
          if (candidates.length >= 3) break;
        }
      }
      if (candidates.length >= 3) break;
    }
  }

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  // Combine up to 2 distinct meanings cleanly if short enough
  const first = candidates[0];
  const second = candidates.find((c) => c !== first && !c.includes(first) && !first.includes(c));
  if (second && `${first}, ${second}`.length <= 36) {
    return `${first}, ${second}`;
  }
  return first;
}

/**
 * Fetches rich Hindi meaning for a single English word when online and stores it in local cache
 * so future offline reads also know the word.
 */
export async function translateWordOnline(
  word: string,
  externalSignal?: AbortSignal
): Promise<string | null> {
  loadWordCacheOnce();
  const clean = normalizeLookupWord(word);
  if (!clean) return null;

  const cached = wordMemCache.get(clean);
  if (cached) return cached;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 3500) : null;
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort);

  try {
    const meaning = await fetchWordDictionaryMeaning(clean, controller.signal);
    if (meaning && hasDevanagari(meaning)) {
      wordMemCache.set(clean, meaning);
      saveWordCache();
      return meaning;
    }
  } catch {
    // Silent fallback
  } finally {
    if (timeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    }
    externalSignal?.removeEventListener('abort', onAbort);
  }

  return null;
}

/**
 * Batch-fetches Hindi meanings for unknown words on a scanned page when online
 * and caches them permanently in localStorage for future offline use.
 */
export async function translateWordsOnline(
  words: string[],
  externalSignal?: AbortSignal
): Promise<Record<string, string>> {
  loadWordCacheOnce();
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const raw of words) {
    const clean = normalizeLookupWord(raw);
    if (!clean || clean.length < 2 || /^\d+$/.test(clean)) continue;
    const cached = wordMemCache.get(clean);
    if (cached) {
      result[clean] = cached;
    } else if (!missing.includes(clean)) {
      missing.push(clean);
    }
  }

  if (missing.length === 0) return result;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }

  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 6000) : null;
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort);

  try {
    const batchSize = 12;
    for (let i = 0; i < missing.length; i += batchSize) {
      if (controller.signal.aborted) break;
      const batch = missing.slice(i, i + batchSize);
      const joined = batch.join('\n');
      const translatedBlock = await fetchSingleTranslation(joined, controller.signal);

      if (translatedBlock) {
        const lines = translatedBlock
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);

        if (lines.length === batch.length) {
          let allValid = true;
          batch.forEach((src, idx) => {
            const hi = lines[idx];
            if (hi && hasDevanagari(hi)) {
              wordMemCache.set(src, hi);
              result[src] = hi;
            } else {
              allValid = false;
            }
          });
          if (allValid) continue;
        }
      }

      // Per-word dictionary fallback for any remaining words in batch
      for (const src of batch) {
        if (controller.signal.aborted) break;
        if (result[src]) continue;
        const meaning = await fetchWordDictionaryMeaning(src, controller.signal);
        if (meaning && hasDevanagari(meaning)) {
          wordMemCache.set(src, meaning);
          result[src] = meaning;
        }
      }
    }

    saveWordCache();
  } catch {
    // Silent fallback
  } finally {
    if (timeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    }
    externalSignal?.removeEventListener('abort', onAbort);
  }

  return result;
}

/**
 * Translates an array of English sentences to natural Hindi when online.
 * Returns a map of `englishSentence -> hindiSentence`, or empty map on offline/failure.
 */
export async function translateSentencesOnline(
  sentences: string[],
  externalSignal?: AbortSignal
): Promise<Record<string, string>> {
  loadCacheOnce();
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const raw of sentences) {
    const clean = raw.trim();
    if (!clean) continue;
    const cached = memCache.get(clean);
    if (cached) {
      result[clean] = cached;
    } else if (!missing.includes(clean)) {
      missing.push(clean);
    }
  }

  if (missing.length === 0) return result;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return result;
  }

  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 4500) : null;
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort);

  try {
    // Translate in small batches joined by newline for speed while preserving 1-to-1 line alignment
    const batchSize = 8;
    for (let i = 0; i < missing.length; i += batchSize) {
      if (controller.signal.aborted) break;
      const batch = missing.slice(i, i + batchSize);
      const joined = batch.join('\n');
      const translatedBlock = await fetchSingleTranslation(joined, controller.signal);

      if (translatedBlock) {
        const lines = translatedBlock
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);

        if (lines.length === batch.length) {
          batch.forEach((src, idx) => {
            const hi = lines[idx];
            if (hi) {
              memCache.set(src, hi);
              result[src] = hi;
            }
          });
          continue;
        }
      }

      // Fallback per-sentence if newline count differed
      for (const src of batch) {
        if (controller.signal.aborted) break;
        const single = await fetchSingleTranslation(src, controller.signal);
        if (single) {
          memCache.set(src, single);
          result[src] = single;
        }
      }
    }

    saveCache();
  } catch {
    // Silent fallback to built-in offline translator
  } finally {
    if (timeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    }
    externalSignal?.removeEventListener('abort', onAbort);
  }

  return result;
}
