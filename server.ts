import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_TTS_LANGS = new Set([
  'en-IN', 'en-US', 'en',
  'hi', 'mr', 'bn', 'gu', 'pa', 'te', 'ta', 'kn', 'ml', 'ur', 'ne',
  'es', 'fr', 'de', 'pt', 'ru', 'ar', 'tr', 'it', 'zh-CN', 'zh-TW',
  'ja', 'ko', 'id', 'vi', 'th',
]);

const MAX_TTS_QUERY_LEN = 200;
const TTS_TIMEOUT_MS = 8000;
const MAX_TTS_AUDIO_BYTES = 2 * 1024 * 1024;

// Light per-IP burst limiter to keep the public TTS proxy healthy
const rateHits = new Map<string, number[]>();
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_REQ = 40;

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const prev = rateHits.get(clientKey) || [];
  const fresh = prev.filter((t) => now - t < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_REQ) {
    rateHits.set(clientKey, fresh);
    return true;
  }
  fresh.push(now);
  rateHits.set(clientKey, fresh);
  if (rateHits.size > 500) {
    for (const [k, times] of rateHits) {
      if (times.every((t) => now - t >= RATE_WINDOW_MS)) {
        rateHits.delete(k);
      }
    }
  }
  return false;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self' https: data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https: wss: data: blob:; worker-src 'self' blob:;"
    );
    next();
  });

  // Direct one-click file download for standalone single-file PadhoGuide.html
  app.get('/api/download-html', (_req, res) => {
    const candidates = [
      path.join(__dirname, 'dist', 'PadhoGuide.html'),
      path.join(__dirname, 'public', 'PadhoGuide.html'),
    ];
    const filePath = candidates.find((p) => fs.existsSync(p));
    if (!filePath) {
      res.status(404).json({ error: 'PadhoGuide.html is not built yet' });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="PadhoGuide.html"');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(filePath);
  });

  // Same-origin TTS audio relay so Web Audio Voice Booster works without CORS blocking
  app.get('/api/tts', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many audio requests' });
      return;
    }

    const rawLang = typeof req.query.tl === 'string' ? req.query.tl.trim() : '';
    const rawText = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    if (!ALLOWED_TTS_LANGS.has(rawLang)) {
      res.status(400).json({ error: 'Unsupported language code' });
      return;
    }
    if (!rawText || rawText.length > MAX_TTS_QUERY_LEN) {
      res.status(400).json({ error: 'Invalid text length' });
      return;
    }

    const upstreamUrl = new URL('https://translate.google.com/translate_tts');
    upstreamUrl.searchParams.set('ie', 'UTF-8');
    upstreamUrl.searchParams.set('client', 'tw-ob');
    upstreamUrl.searchParams.set('tl', rawLang);
    upstreamUrl.searchParams.set('q', rawText);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_TIMEOUT_MS);

    try {
      const upstream = await fetch(upstreamUrl.href, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: 'https://translate.google.com/',
        },
      });

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (!upstream.ok || !contentType.startsWith('audio/')) {
        res.status(502).json({ error: 'Audio stream unavailable' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MAX_TTS_AUDIO_BYTES) {
        res.status(502).json({ error: 'Audio payload too large' });
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_TTS_AUDIO_BYTES) {
        res.status(502).json({ error: 'Invalid audio payload' });
        return;
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(buf);
    } catch {
      res.status(502).json({ error: 'Failed to reach audio service' });
    } finally {
      clearTimeout(timer);
    }
  });

  // ========================================================================
  // 100% Free Public Library Proxy (/api/library/search & /api/library/text)
  // Strict source + host + ID allowlists, timeouts, size caps, plain text only
  // ========================================================================
  const ALLOWED_WIKI_LANGS = new Set([
    'en', 'hi', 'sa', 'gu', 'mr', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'ur', 'ne',
    'es', 'fr', 'de', 'pt', 'it', 'ru', 'ar', 'ja', 'zh',
  ]);
  const ARCHIVE_LANG_FILTERS: Record<string, string> = {
    en: '(eng OR english)',
    hi: '(hin OR hindi)',
    sa: '(san OR sanskrit)',
    mr: '(mar OR marathi)',
    ne: '(nep OR nepali)',
    es: '(spa OR spanish)',
    fr: '(fre OR french)',
    de: '(ger OR german)',
    ru: '(rus OR russian)',
    ar: '(ara OR arabic)',
    ja: '(jpn OR japanese)',
  };
  const LIB_TIMEOUT_MS = 10_000;
  const MAX_LIB_BYTES = 2 * 1024 * 1024;
  const MAX_LIB_RETURN_CHARS = 450_000;
  const LIB_USER_AGENT = 'ReadMaster/1.0 (educational language reader; mailto:om100.lohar@gmail.com)';

  // Lightweight in-memory cache to avoid hammering free public APIs on repeated lookups
  const libCache = new Map<string, { expiresAt: number; payload: unknown }>();
  function getLibCache<T>(key: string): T | null {
    const hit = libCache.get(key);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      libCache.delete(key);
      return null;
    }
    return hit.payload as T;
  }
  function setLibCache(key: string, payload: unknown, ttlMs: number): void {
    if (libCache.size > 120) {
      const oldestKey = libCache.keys().next().value;
      if (oldestKey) libCache.delete(oldestKey);
    }
    libCache.set(key, { expiresAt: Date.now() + ttlMs, payload });
  }

  function decodeXmlEntities(s: string): string {
    return s
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'");
  }

  function parseGutenbergOpdsEntries(xml: string, fallbackLang: string) {
    const items: Array<{ id: string; source: string; title: string; author: string; lang: string; meta: string }> = [];
    const entryRe = /<entry>([\s\S]*?)<\/entry>/gi;
    let match: RegExpExecArray | null;
    while ((match = entryRe.exec(xml)) !== null && items.length < 18) {
      const block = match[1];
      const idMatch = block.match(/<id>[^<]*\/ebooks\/(\d+)\.opds<\/id>/i);
      if (!idMatch) continue;
      const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const authorMatch = block.match(/<content[^>]*>([\s\S]*?)<\/content>/i);
      const title = decodeXmlEntities((titleMatch?.[1] || '').replace(/<[^>]+>/g, '').trim()).slice(0, 140);
      if (!title) continue;
      const author = decodeXmlEntities((authorMatch?.[1] || '').replace(/<[^>]+>/g, '').trim()).slice(0, 100);
      items.push({
        id: idMatch[1],
        source: 'gutenberg',
        title,
        author: author || 'Project Gutenberg',
        lang: fallbackLang || 'en',
        meta: 'Public Domain eBook',
      });
    }
    return items;
  }

  function isAllowedHost(hostname: string, suffixes: string[]): boolean {
    const h = hostname.toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return false;
    return suffixes.some((s) => h === s || h.endsWith(`.${s}`));
  }

  async function safeFetchUpstream(
    initialUrl: string,
    allowedSuffixes: string[],
    maxBytes = MAX_LIB_BYTES,
    timeoutMs = LIB_TIMEOUT_MS
  ): Promise<{ ok: true; text: string; contentType: string } | { ok: false; status: number }> {
    let currentUrl = initialUrl;
    for (let hop = 0; hop < 4; hop++) {
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
      } catch {
        return { ok: false, status: 400 };
      }
      if (parsed.protocol !== 'https:' || !isAllowedHost(parsed.hostname, allowedSuffixes)) {
        return { ok: false, status: 403 };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(parsed.href, {
          signal: controller.signal,
          redirect: 'manual',
          headers: {
            'User-Agent': LIB_USER_AGENT,
            Accept: 'application/json, application/atom+xml;q=0.9, text/plain;q=0.9, */*;q=0.1',
          },
        });

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (!loc) return { ok: false, status: 502 };
          currentUrl = new URL(loc, parsed.href).href;
          continue;
        }

        if (!resp.ok) {
          return { ok: false, status: resp.status };
        }

        const reader = resp.body?.getReader();
        if (!reader) {
          const txt = await resp.text();
          return {
            ok: true,
            text: txt.slice(0, maxBytes),
            contentType: (resp.headers.get('content-type') || '').toLowerCase(),
          };
        }

        const chunks: Uint8Array[] = [];
        let total = 0;
        while (total < maxBytes) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            const room = maxBytes - total;
            chunks.push(value.byteLength > room ? value.subarray(0, room) : value);
            total += Math.min(value.byteLength, room);
          }
        }
        try {
          await reader.cancel();
        } catch {
          // ignore cancel errors
        }
        const merged = Buffer.concat(chunks);
        return {
          ok: true,
          text: merged.toString('utf8'),
          contentType: (resp.headers.get('content-type') || '').toLowerCase(),
        };
      } catch {
        return { ok: false, status: 502 };
      } finally {
        clearTimeout(timer);
      }
    }
    return { ok: false, status: 502 };
  }

  function stripGutenbergBoilerplate(raw: string): string {
    const startMatch = raw.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
    let body = startMatch && startMatch.index !== undefined
      ? raw.slice(startMatch.index + startMatch[0].length)
      : raw;
    const endMatch = body.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i);
    if (endMatch && endMatch.index !== undefined) {
      body = body.slice(0, endMatch.index);
    }
    return body.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function cleanPlainText(raw: string): string {
    return raw
      .replace(/\r\n/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_LIB_RETURN_CHARS);
  }

  function cleanWikiParsedHtml(html: string): string {
    const stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<div[^>]*id=["']headerContainer["'][\s\S]*?<\/div>\s*<\/div>/gi, ' ')
      .replace(/<table[\s\S]*?<\/table>/gi, ' ')
      .replace(/<sup[^>]*class=["'][^"']*reference[^"']*["'][\s\S]*?<\/sup>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' ');
    return cleanPlainText(decodeXmlEntities(stripped));
  }

  app.get('/api/library/search', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many requests' });
      return;
    }

    const source = typeof req.query.source === 'string' ? req.query.source.trim() : '';
    const lang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'en';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';

    const cacheKey = `search:${source}:${lang}:${q}`;
    const cached = getLibCache<{ items: unknown[] }>(cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.status(200).json(cached);
      return;
    }

    if (source === 'gutenberg') {
      // For non-English browsing with empty query, prefer Gutendex language filter first
      // (OPDS query="hi" / "mr" matches English substrings like "Mr.")
      const tryOpdsFirst = lang === 'en' || q.length > 0;
      if (tryOpdsFirst) {
        const opdsUrl = new URL('https://www.gutenberg.org/ebooks/search.opds/');
        opdsUrl.searchParams.set('query', q || 'stories');
        const opdsFetched = await safeFetchUpstream(opdsUrl.href, ['gutenberg.org'], 1024 * 1024, 6500);
        if (opdsFetched.ok) {
          const items = parseGutenbergOpdsEntries(opdsFetched.text, lang);
          if (items.length > 0) {
            setLibCache(cacheKey, { items }, 5 * 60_000);
            res.setHeader('Cache-Control', 'public, max-age=300');
            res.status(200).json({ items });
            return;
          }
        }
      }

      // Fallback: Gutendex catalog API
      const apiUrl = new URL('https://gutendex.com/books/');
      if (q) apiUrl.searchParams.set('search', q);
      if (ALLOWED_WIKI_LANGS.has(lang)) {
        apiUrl.searchParams.set('languages', lang);
      }
      const fetched = await safeFetchUpstream(apiUrl.href, ['gutendex.com'], MAX_LIB_BYTES, 4500);
      if (!fetched.ok) {
        const LANG_NAMES: Record<string, string> = {
          hi: 'hindi',
          sa: 'sanskrit',
          mr: 'marathi',
          gu: 'gujarati',
          ne: 'nepali',
          es: 'spanish',
          fr: 'french',
          de: 'german',
          ru: 'russian',
          ar: 'arabic',
          ja: 'japanese',
        };
        if (LANG_NAMES[lang] && !q) {
          const opdsLangUrl = new URL('https://www.gutenberg.org/ebooks/search.opds/');
          opdsLangUrl.searchParams.set('query', LANG_NAMES[lang]);
          const opdsLangResp = await safeFetchUpstream(opdsLangUrl.href, ['gutenberg.org'], 1024 * 1024, 6500);
          if (opdsLangResp.ok) {
            const items = parseGutenbergOpdsEntries(opdsLangResp.text, lang);
            if (items.length > 0) {
              setLibCache(cacheKey, { items }, 5 * 60_000);
            }
            res.setHeader('Cache-Control', 'public, max-age=300');
            res.status(200).json({ items });
            return;
          }
        }
        res.status(502).json({ error: 'Project Gutenberg unavailable right now' });
        return;
      }
      try {
        const data = JSON.parse(fetched.text) as {
          results?: Array<{
            id: number;
            title: string;
            authors?: Array<{ name: string }>;
            languages?: string[];
            subjects?: string[];
            formats?: Record<string, string>;
          }>;
        };
        const items = (data.results || [])
          .filter((b) => {
            const fmts = b.formats || {};
            return Object.keys(fmts).some((k) => k.startsWith('text/plain'));
          })
          .slice(0, 18)
          .map((b) => ({
            id: String(b.id),
            source: 'gutenberg',
            title: String(b.title || '').slice(0, 140),
            author: (b.authors || []).map((a) => a.name).slice(0, 2).join(', '),
            lang: b.languages?.[0] || lang,
            meta: (b.subjects || []).slice(0, 2).join(' · ').slice(0, 100),
          }));
        if (items.length > 0) {
          setLibCache(cacheKey, { items }, 5 * 60_000);
        }
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.status(200).json({ items });
      } catch {
        res.status(502).json({ error: 'Invalid response from Gutenberg' });
      }
      return;
    }

    if (source === 'wikisource' || source === 'wikipedia') {
      if (!ALLOWED_WIKI_LANGS.has(lang)) {
        res.status(400).json({ error: 'Unsupported language' });
        return;
      }
      const searchQuery = q || (source === 'wikisource'
        ? (lang === 'sa' ? 'गीता' : lang === 'hi' ? 'कहानी' : lang === 'gu' ? 'વાર્તા' : 'story')
        : (lang === 'sa' ? 'संस्कृतम्' : lang === 'hi' ? 'विज्ञान' : lang === 'gu' ? 'વિજ્ઞાન' : 'science'));
      const domain = source === 'wikisource' ? `${lang}.wikisource.org` : `${lang}.wikipedia.org`;
      const apiUrl = new URL(`https://${domain}/w/api.php`);
      apiUrl.searchParams.set('action', 'query');
      apiUrl.searchParams.set('list', 'search');
      apiUrl.searchParams.set('srsearch', searchQuery);
      apiUrl.searchParams.set('srlimit', '16');
      apiUrl.searchParams.set('srnamespace', '0');
      apiUrl.searchParams.set('format', 'json');
      apiUrl.searchParams.set('utf8', '1');

      const fetched = await safeFetchUpstream(apiUrl.href, ['wikisource.org', 'wikipedia.org']);
      if (!fetched.ok) {
        res.status(502).json({ error: `${source} unavailable right now` });
        return;
      }
      try {
        const data = JSON.parse(fetched.text) as {
          error?: { code?: string; info?: string };
          query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
        };
        if (data.error) {
          res.status(502).json({ error: `${source} is busy right now` });
          return;
        }
        const items = (data.query?.search || []).slice(0, 16).map((row) => ({
          id: row.title,
          source,
          title: row.title.slice(0, 140),
          author: source === 'wikisource' ? 'Wikisource' : 'Wikipedia',
          lang,
          meta: (row.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').slice(0, 120),
        }));
        if (items.length > 0) {
          setLibCache(cacheKey, { items }, 5 * 60_000);
        }
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.status(200).json({ items });
      } catch {
        res.status(502).json({ error: 'Invalid response from Wiki' });
      }
      return;
    }

    if (source === 'openlibrary') {
      const searchQuery = q || 'classic stories';
      const apiUrl = new URL('https://openlibrary.org/search.json');
      apiUrl.searchParams.set('q', searchQuery);
      apiUrl.searchParams.set('has_fulltext', 'true');
      apiUrl.searchParams.set('public_scan_b', 'true');
      apiUrl.searchParams.set('limit', '18');
      apiUrl.searchParams.set('fields', 'key,title,author_name,ia,language,first_publish_year');

      const fetched = await safeFetchUpstream(apiUrl.href, ['openlibrary.org']);
      if (!fetched.ok) {
        res.status(502).json({ error: 'Open Library unavailable right now' });
        return;
      }
      try {
        const data = JSON.parse(fetched.text) as {
          docs?: Array<{
            title?: string;
            author_name?: string[];
            ia?: string[];
            language?: string[];
            first_publish_year?: number;
          }>;
        };
        const items = (data.docs || [])
          .filter((d) => Array.isArray(d.ia) && d.ia.length > 0 && /^[A-Za-z0-9._-]{2,120}$/.test(d.ia[0]))
          .slice(0, 15)
          .map((d) => ({
            id: d.ia![0],
            source: 'openlibrary',
            title: String(d.title || 'Untitled').slice(0, 140),
            author: (d.author_name || []).slice(0, 2).join(', '),
            lang: lang || 'en',
            meta: d.first_publish_year ? String(d.first_publish_year) : 'Public Domain',
          }));
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.status(200).json({ items });
      } catch {
        res.status(502).json({ error: 'Invalid response from Open Library' });
      }
      return;
    }

    if (source === 'archive') {
      const cleanQ = q.replace(/["'():\\{}[\]^~*?!]/g, ' ').replace(/\s+/g, ' ').trim();
      const langClause = ARCHIVE_LANG_FILTERS[lang] || '';
      const clauses = [
        'mediatype:texts',
        'format:DjVuTXT',
        '-collection:inlibrary',
        '-collection:printdisabled',
        '-collection:stream_only',
      ];
      if (langClause) clauses.push(`language:${langClause}`);
      if (cleanQ) clauses.push(`(${cleanQ})`);

      const apiUrl = new URL('https://archive.org/advancedsearch.php');
      apiUrl.searchParams.set('q', clauses.join(' AND '));
      apiUrl.searchParams.append('fl[]', 'identifier');
      apiUrl.searchParams.append('fl[]', 'title');
      apiUrl.searchParams.append('fl[]', 'creator');
      apiUrl.searchParams.append('fl[]', 'year');
      apiUrl.searchParams.append('sort[]', 'downloads desc');
      apiUrl.searchParams.set('rows', '18');
      apiUrl.searchParams.set('output', 'json');

      const fetched = await safeFetchUpstream(apiUrl.href, ['archive.org']);
      if (!fetched.ok) {
        res.status(502).json({ error: 'Internet Archive unavailable right now' });
        return;
      }
      try {
        const data = JSON.parse(fetched.text) as {
          response?: {
            docs?: Array<{
              identifier?: string;
              title?: string | string[];
              creator?: string | string[];
              year?: string | number;
            }>;
          };
        };
        const items = (data.response?.docs || [])
          .filter(
            (d) =>
              typeof d.identifier === 'string' &&
              /^[A-Za-z0-9._-]{2,120}$/.test(d.identifier)
          )
          .slice(0, 16)
          .map((d) => {
            const rawTitle = Array.isArray(d.title) ? d.title[0] : d.title;
            const rawCreator = Array.isArray(d.creator)
              ? d.creator.slice(0, 2).join(', ')
              : d.creator;
            return {
              id: d.identifier!,
              source: 'archive',
              title: String(rawTitle || d.identifier || 'Untitled').slice(0, 140),
              author: String(rawCreator || 'Internet Archive').slice(0, 100),
              lang: lang || 'en',
              meta: d.year ? `${d.year} · Archive` : 'Internet Archive',
            };
          });
        if (items.length > 0) {
          setLibCache(cacheKey, { items }, 5 * 60_000);
        }
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.status(200).json({ items });
      } catch {
        res.status(502).json({ error: 'Invalid response from Internet Archive' });
      }
      return;
    }

    if (source === 'poetry') {
      const searchQuery = q || 'nature';
      const safePath = encodeURIComponent(searchQuery);
      const fetched = await safeFetchUpstream(
        `https://poetrydb.org/title/${safePath}`,
        ['poetrydb.org'],
        512 * 1024
      );
      if (!fetched.ok) {
        res.status(200).json({ items: [] });
        return;
      }
      try {
        const data = JSON.parse(fetched.text) as
          | Array<{ title?: string; author?: string; linecount?: string }>
          | { status?: number };
        if (!Array.isArray(data)) {
          res.status(200).json({ items: [] });
          return;
        }
        const items = data.slice(0, 16).map((p) => ({
          id: `${p.author || ''}::${p.title || ''}`,
          source: 'poetry',
          title: String(p.title || '').slice(0, 140),
          author: String(p.author || '').slice(0, 100),
          lang: 'en',
          meta: p.linecount ? `${p.linecount} lines` : 'Poem',
        }));
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.status(200).json({ items });
      } catch {
        res.status(200).json({ items: [] });
      }
      return;
    }

    res.status(400).json({ error: 'Unsupported library source' });
  });

  app.get('/api/library/text', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many requests' });
      return;
    }

    const source = typeof req.query.source === 'string' ? req.query.source.trim() : '';
    const lang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'en';
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';

    if (!id || id.length > 200) {
      res.status(400).json({ error: 'Invalid item id' });
      return;
    }

    if (source === 'gutenberg') {
      if (!/^\d{1,7}$/.test(id)) {
        res.status(400).json({ error: 'Invalid Gutenberg ID' });
        return;
      }
      const candidates = [
        `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`,
        `https://www.gutenberg.org/files/${id}/${id}-0.txt`,
        `https://www.gutenberg.org/files/${id}/${id}.txt`,
      ];
      for (const candidate of candidates) {
        const fetched = await safeFetchUpstream(candidate, ['gutenberg.org'], MAX_LIB_BYTES);
        if (fetched.ok && fetched.text.trim().length > 40) {
          const stripped = stripGutenbergBoilerplate(fetched.text);
          const cleaned = stripped.slice(0, MAX_LIB_RETURN_CHARS);
          const truncated = stripped.length > MAX_LIB_RETURN_CHARS || fetched.text.length >= MAX_LIB_BYTES;
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.status(200).json({ text: cleaned, truncated });
          return;
        }
      }
      res.status(404).json({ error: 'Plain text not found for this book' });
      return;
    }

    if (source === 'wikisource' || source === 'wikipedia') {
      if (!ALLOWED_WIKI_LANGS.has(lang)) {
        res.status(400).json({ error: 'Unsupported language' });
        return;
      }
      const textCacheKey = `text:${source}:${lang}:${id}`;
      const cachedText = getLibCache<{ text: string; title: string }>(textCacheKey);
      if (cachedText) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.status(200).json(cachedText);
        return;
      }

      const domain = source === 'wikisource' ? `${lang}.wikisource.org` : `${lang}.wikipedia.org`;
      const apiUrl = new URL(`https://${domain}/w/api.php`);
      apiUrl.searchParams.set('action', 'query');
      apiUrl.searchParams.set('prop', 'extracts');
      apiUrl.searchParams.set('explaintext', '1');
      apiUrl.searchParams.set('exsectionformat', 'plain');
      apiUrl.searchParams.set('titles', id);
      apiUrl.searchParams.set('redirects', '1');
      apiUrl.searchParams.set('format', 'json');
      apiUrl.searchParams.set('utf8', '1');

      const fetched = await safeFetchUpstream(apiUrl.href, ['wikisource.org', 'wikipedia.org']);
      if (fetched.ok) {
        try {
          const data = JSON.parse(fetched.text) as {
            query?: { pages?: Record<string, { title?: string; extract?: string }> };
          };
          const pages = Object.values(data.query?.pages || {});
          const first = pages[0];
          const txt = cleanPlainText(first?.extract || '');
          if (txt) {
            const payload = { text: txt, title: first?.title || id };
            setLibCache(textCacheKey, payload, 30 * 60_000);
            res.setHeader('Cache-Control', 'public, max-age=3600');
            res.status(200).json(payload);
            return;
          }
        } catch {
          res.status(502).json({ error: 'Invalid response from Wiki' });
          return;
        }

        // Wikisource fallback: many stories are transcluded via <pages/> so prop=extracts is empty
        if (source === 'wikisource') {
          const parseUrl = new URL(`https://${domain}/w/api.php`);
          parseUrl.searchParams.set('action', 'parse');
          parseUrl.searchParams.set('page', id);
          parseUrl.searchParams.set('prop', 'text');
          parseUrl.searchParams.set('redirects', '1');
          parseUrl.searchParams.set('format', 'json');
          parseUrl.searchParams.set('utf8', '1');
          const parsedResp = await safeFetchUpstream(parseUrl.href, ['wikisource.org'], MAX_LIB_BYTES);
          if (parsedResp.ok) {
            try {
              const pData = JSON.parse(parsedResp.text) as {
                parse?: { title?: string; text?: { '*'?: string } };
              };
              const rawHtml = pData.parse?.text?.['*'] || '';
              const cleanedTxt = cleanWikiParsedHtml(rawHtml);
              if (cleanedTxt.length >= 40) {
                const payload = { text: cleanedTxt, title: pData.parse?.title || id };
                setLibCache(textCacheKey, payload, 30 * 60_000);
                res.setHeader('Cache-Control', 'public, max-age=3600');
                res.status(200).json(payload);
                return;
              }
            } catch {
              // fall through to 404
            }
          }
        }

        res.status(404).json({ error: 'No readable text found on this page' });
        return;
      }

      // Fallback for Wikipedia when w/api.php hits rate limits (429): REST summary API
      if (source === 'wikipedia' && fetched.status === 429) {
        const restUrl = `https://${domain}/api/rest_v1/page/summary/${encodeURIComponent(id.replace(/ /g, '_'))}`;
        const rest = await safeFetchUpstream(restUrl, ['wikipedia.org'], 256 * 1024);
        if (rest.ok) {
          try {
            const summary = JSON.parse(rest.text) as { title?: string; extract?: string };
            const txt = cleanPlainText(summary.extract || '');
            if (txt) {
              const payload = { text: txt, title: summary.title || id };
              setLibCache(textCacheKey, payload, 30 * 60_000);
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.status(200).json(payload);
              return;
            }
          } catch {
            // fall through to 429 response
          }
        }
      }

      if (fetched.status === 429) {
        res.status(429).json({ error: 'Wiki is busy right now. Please try again in a minute.' });
        return;
      }
      res.status(502).json({ error: 'Could not load Wiki page' });
      return;
    }

    if (source === 'openlibrary' || source === 'archive') {
      if (!/^[A-Za-z0-9._-]{2,120}$/.test(id)) {
        res.status(400).json({ error: 'Invalid archive identifier' });
        return;
      }
      const directUrl = `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(id)}_djvu.txt`;
      const direct = await safeFetchUpstream(directUrl, ['archive.org'], MAX_LIB_BYTES);
      if (direct.ok && direct.text.trim().length > 60 && !direct.text.trimStart().startsWith('<')) {
        const truncated = direct.text.length > MAX_LIB_RETURN_CHARS || direct.text.length >= MAX_LIB_BYTES;
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.status(200).json({ text: cleanPlainText(direct.text), truncated });
        return;
      }
      // Fallback: inspect metadata for any *_djvu.txt file
      const meta = await safeFetchUpstream(
        `https://archive.org/metadata/${encodeURIComponent(id)}`,
        ['archive.org'],
        512 * 1024
      );
      if (meta.ok) {
        try {
          const parsed = JSON.parse(meta.text) as { files?: Array<{ name?: string }> };
          const txtFile = (parsed.files || []).find(
            (f) =>
              typeof f.name === 'string' &&
              /\.txt$/i.test(f.name) &&
              /^[A-Za-z0-9._/\- ]{1,160}$/.test(f.name) &&
              !f.name.includes('..')
          );
          if (txtFile?.name) {
            const safeParts = txtFile.name.split('/').map(encodeURIComponent).join('/');
            const textResp = await safeFetchUpstream(
              `https://archive.org/download/${encodeURIComponent(id)}/${safeParts}`,
              ['archive.org'],
              MAX_LIB_BYTES
            );
            if (textResp.ok && textResp.text.trim().length > 40) {
              const truncated = textResp.text.length > MAX_LIB_RETURN_CHARS || textResp.text.length >= MAX_LIB_BYTES;
              res.setHeader('Cache-Control', 'public, max-age=3600');
              res.status(200).json({ text: cleanPlainText(textResp.text), truncated });
              return;
            }
          }
        } catch {
          // ignore malformed metadata
        }
      }
      res.status(404).json({ error: 'Plain text not available for this archive item' });
      return;
    }

    if (source === 'poetry') {
      const sepIdx = id.indexOf('::');
      const author = sepIdx >= 0 ? id.slice(0, sepIdx).trim() : '';
      const title = sepIdx >= 0 ? id.slice(sepIdx + 2).trim() : id;
      const url = author
        ? `https://poetrydb.org/author,title/${encodeURIComponent(author)};${encodeURIComponent(title)}`
        : `https://poetrydb.org/title/${encodeURIComponent(title)}`;
      const fetched = await safeFetchUpstream(url, ['poetrydb.org'], 256 * 1024);
      if (!fetched.ok) {
        res.status(502).json({ error: 'Could not load poem' });
        return;
      }
      try {
        const data = JSON.parse(fetched.text) as Array<{ title?: string; author?: string; lines?: string[] }>;
        const poem = Array.isArray(data) ? data[0] : null;
        if (!poem || !Array.isArray(poem.lines)) {
          res.status(404).json({ error: 'Poem not found' });
          return;
        }
        const text = `${poem.title || title}\n${poem.author ? `By ${poem.author}\n` : ''}\n${poem.lines.join('\n')}`;
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.status(200).json({ text: cleanPlainText(text), title: poem.title || title });
      } catch {
        res.status(502).json({ error: 'Invalid poem response' });
      }
      return;
    }

    res.status(400).json({ error: 'Unsupported library source' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // HMR is disabled in this environment; prevent Vite 8's bundled client from
    // opening a failing WebSocket to port 24678 on every page load.
    app.use((req, res, next) => {
      if (req.path !== '/@vite/client') {
        next();
        return;
      }
      delete req.headers['if-none-match'];
      delete req.headers['if-modified-since'];
      req.headers['accept-encoding'] = 'identity';

      const chunks: Buffer[] = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);

      res.write = ((chunk: unknown) => {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown) => {
        if (chunk && typeof chunk !== 'function') {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        res.write = origWrite;
        res.end = origEnd;
        const raw = Buffer.concat(chunks).toString('utf8');
        const patched = raw
          .replace('await wsTransport.connect(handlers);', 'return;')
          .replace('await wsTransport.disconnect();', 'return;')
          .replace('wsTransport.send(data);', 'return;');
        const out = Buffer.from(patched, 'utf8');
        res.removeHeader('content-encoding');
        res.removeHeader('etag');
        res.setHeader('cache-control', 'no-store');
        res.setHeader('content-length', String(out.byteLength));
        return origEnd(out);
      }) as typeof res.end;

      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build missing');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    process.stdout.write(`ReadMaster server listening on http://0.0.0.0:${port}\n`);
  });
}

void startServer();
