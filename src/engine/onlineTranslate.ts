/**
 * Keyless browser-side online Hindi enhancement (zero API keys, zero backend).
 * Works on GitHub Pages and standalone PadhoGuide.html when internet is available,
 * and falls back silently to the built-in offline engine whenever offline or blocked.
 */

const CACHE_KEY = 'padhoguide_online_hi_cache_v1';
const MAX_CACHE_ENTRIES = 250;

const memCache = new Map<string, string>();
let cacheLoaded = false;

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

export function getCachedOnlineHindi(englishSentence: string): string | null {
  loadCacheOnce();
  return memCache.get(englishSentence.trim()) || null;
}

async function fetchSingleTranslation(text: string, signal: AbortSignal): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const combined = data[0]
    .map((chunk: unknown) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
    .join('')
    .trim();
  return combined || null;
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
  const timeoutId = window.setTimeout(() => controller.abort(), 4500);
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
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onAbort);
  }

  return result;
}
