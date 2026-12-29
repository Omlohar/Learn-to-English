import { SourceLangCode } from './languages';

export type FreeLibrarySource =
  | 'offline'
  | 'gutenberg'
  | 'archive'
  | 'wikisource'
  | 'wikipedia'
  | 'openlibrary'
  | 'poetry';

export interface FreeLibraryItem {
  id: string;
  source: FreeLibrarySource;
  title: string;
  author: string;
  lang: string;
  meta: string;
}

export interface FreeLibraryLanguageOption {
  code: string;
  labelEn: string;
  labelGu: string;
  labelHi: string;
  sourceLang: SourceLangCode;
}

export const FREE_LIBRARY_LANGUAGES: FreeLibraryLanguageOption[] = [
  { code: 'en', labelEn: 'English', labelGu: 'અંગ્રેજી', labelHi: 'इंग्लिश', sourceLang: 'en' },
  { code: 'hi', labelEn: 'Hindi', labelGu: 'હિન્દી', labelHi: 'हिंदी', sourceLang: 'hi' },
  { code: 'sa', labelEn: 'Sanskrit', labelGu: 'સંસ્કૃત', labelHi: 'संस्कृत', sourceLang: 'sa' },
  { code: 'mr', labelEn: 'Marathi', labelGu: 'મરાઠી', labelHi: 'मराठी', sourceLang: 'mr' },
  { code: 'ne', labelEn: 'Nepali', labelGu: 'નેપાળી', labelHi: 'नेपाली', sourceLang: 'ne' },
  { code: 'es', labelEn: 'Spanish', labelGu: 'સ્પેનિશ', labelHi: 'स्पैनिश', sourceLang: 'es' },
  { code: 'fr', labelEn: 'French', labelGu: 'ફ્રેન્ચ', labelHi: 'फ़्रेंच', sourceLang: 'fr' },
  { code: 'de', labelEn: 'German', labelGu: 'જર્મન', labelHi: 'जर्मन', sourceLang: 'de' },
  { code: 'ru', labelEn: 'Russian', labelGu: 'રશિયન', labelHi: 'रूसी', sourceLang: 'ru' },
  { code: 'ar', labelEn: 'Arabic', labelGu: 'અરબી', labelHi: 'अरबी', sourceLang: 'ar' },
  { code: 'ja', labelEn: 'Japanese', labelGu: 'જાપાની', labelHi: 'जापानी', sourceLang: 'ja' },
];

const ARCHIVE_LANG_FILTERS: Record<string, string> = {
  en: '(eng OR english)',
  hi: '(hin OR hindi)',
  gu: '(guj OR gujarati)',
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

const ALLOWED_LANG_CODES = new Set(FREE_LIBRARY_LANGUAGES.map((l) => l.code));
const MAX_DIRECT_RETURN_CHARS = 450_000;

export function mapLibLangToSourceLang(code: string): SourceLangCode {
  const match = FREE_LIBRARY_LANGUAGES.find((l) => l.code === code.toLowerCase());
  return match ? match.sourceLang : 'en';
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function cleanPlainText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_DIRECT_RETURN_CHARS);
}

function parseGutenbergOpdsEntries(xml: string, fallbackLang: string): FreeLibraryItem[] {
  const items: FreeLibraryItem[] = [];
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

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

async function tryApiJson<T>(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<T | null> {
  try {
    const resp = await fetchWithTimeout(url, timeoutMs, externalSignal);
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Direct CORS-enabled browser fallback so search still works on static previews
 * and installed PWAs when /api/library/* is not running.
 */
async function searchDirectCors(
  source: Exclude<FreeLibrarySource, 'offline'>,
  query: string,
  lang: string
): Promise<FreeLibraryItem[]> {
  const safeLang = ALLOWED_LANG_CODES.has(lang) ? lang : 'en';
  const q = query.trim().slice(0, 120);

  if (source === 'gutenberg') {
    const opdsUrl = new URL('https://www.gutenberg.org/ebooks/search.opds/');
    opdsUrl.searchParams.set('query', q || (safeLang !== 'en' ? safeLang : 'stories'));
    const resp = await fetchWithTimeout(opdsUrl.href, 9000);
    if (!resp.ok) throw new Error(`Gutenberg HTTP ${resp.status}`);
    const xml = await resp.text();
    return parseGutenbergOpdsEntries(xml, safeLang);
  }

  if (source === 'wikisource' || source === 'wikipedia') {
    const searchQuery =
      q ||
      (source === 'wikisource'
        ? safeLang === 'sa'
          ? 'गीता'
          : safeLang === 'hi'
            ? 'कहानी'
            : 'story'
        : safeLang === 'sa'
          ? 'संस्कृतम्'
          : safeLang === 'hi'
            ? 'विज्ञान'
            : 'science');
    const domain = source === 'wikisource' ? `${safeLang}.wikisource.org` : `${safeLang}.wikipedia.org`;
    const apiUrl = new URL(`https://${domain}/w/api.php`);
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('list', 'search');
    apiUrl.searchParams.set('srsearch', searchQuery);
    apiUrl.searchParams.set('srlimit', '16');
    apiUrl.searchParams.set('srnamespace', '0');
    apiUrl.searchParams.set('format', 'json');
    apiUrl.searchParams.set('utf8', '1');
    apiUrl.searchParams.set('origin', '*');
    const resp = await fetchWithTimeout(apiUrl.href, 9000);
    if (!resp.ok) throw new Error(`Wiki HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      error?: unknown;
      query?: { search?: Array<{ title: string; snippet?: string }> };
    };
    if (data.error) throw new Error('Wiki busy');
    return (data.query?.search || []).slice(0, 16).map((row) => ({
      id: row.title,
      source,
      title: row.title.slice(0, 140),
      author: source === 'wikisource' ? 'Wikisource' : 'Wikipedia',
      lang: safeLang,
      meta: (row.snippet || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').slice(0, 120),
    }));
  }

  if (source === 'openlibrary') {
    const apiUrl = new URL('https://openlibrary.org/search.json');
    apiUrl.searchParams.set('q', q || 'classic stories');
    apiUrl.searchParams.set('has_fulltext', 'true');
    apiUrl.searchParams.set('public_scan_b', 'true');
    apiUrl.searchParams.set('limit', '18');
    apiUrl.searchParams.set('fields', 'key,title,author_name,ia,first_publish_year');
    const resp = await fetchWithTimeout(apiUrl.href, 10000);
    if (!resp.ok) throw new Error(`OpenLibrary HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      docs?: Array<{ title?: string; author_name?: string[]; ia?: string[]; first_publish_year?: number }>;
    };
    return (data.docs || [])
      .filter((d) => Array.isArray(d.ia) && d.ia.length > 0 && /^[A-Za-z0-9._-]{2,120}$/.test(d.ia[0]))
      .slice(0, 15)
      .map((d) => ({
        id: d.ia![0],
        source: 'openlibrary',
        title: String(d.title || 'Untitled').slice(0, 140),
        author: (d.author_name || []).slice(0, 2).join(', '),
        lang: safeLang,
        meta: d.first_publish_year ? String(d.first_publish_year) : 'Public Domain',
      }));
  }

  if (source === 'archive') {
    const cleanQ = q.replace(/["'():\\{}[\]^~*?!]/g, ' ').replace(/\s+/g, ' ').trim();
    const langClause = ARCHIVE_LANG_FILTERS[safeLang] || '';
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

    const resp = await fetchWithTimeout(apiUrl.href, 11000);
    if (!resp.ok) throw new Error(`Archive HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      response?: {
        docs?: Array<{
          identifier?: string;
          title?: string | string[];
          creator?: string | string[];
          year?: string | number;
        }>;
      };
    };
    return (data.response?.docs || [])
      .filter((d) => typeof d.identifier === 'string' && /^[A-Za-z0-9._-]{2,120}$/.test(d.identifier))
      .slice(0, 16)
      .map((d) => {
        const rawTitle = Array.isArray(d.title) ? d.title[0] : d.title;
        const rawCreator = Array.isArray(d.creator) ? d.creator.slice(0, 2).join(', ') : d.creator;
        return {
          id: d.identifier!,
          source: 'archive',
          title: String(rawTitle || d.identifier || 'Untitled').slice(0, 140),
          author: String(rawCreator || 'Internet Archive').slice(0, 100),
          lang: safeLang,
          meta: d.year ? `${d.year} · Archive` : 'Internet Archive',
        };
      });
  }

  // poetry
  const safePath = encodeURIComponent(q || 'nature');
  const resp = await fetchWithTimeout(`https://poetrydb.org/title/${safePath}`, 9000);
  if (!resp.ok) return [];
  const data = (await resp.json()) as Array<{ title?: string; author?: string; linecount?: string }> | { status?: number };
  if (!Array.isArray(data)) return [];
  return data.slice(0, 16).map((p) => ({
    id: `${p.author || ''}::${p.title || ''}`,
    source: 'poetry',
    title: String(p.title || '').slice(0, 140),
    author: String(p.author || '').slice(0, 100),
    lang: 'en',
    meta: p.linecount ? `${p.linecount} lines` : 'Poem',
  }));
}

async function fetchTextDirectCors(
  item: FreeLibraryItem
): Promise<{ text: string; title: string; truncated?: boolean }> {
  const safeLang = ALLOWED_LANG_CODES.has(item.lang) ? item.lang : 'en';

  if (item.source === 'wikisource' || item.source === 'wikipedia') {
    const domain = item.source === 'wikisource' ? `${safeLang}.wikisource.org` : `${safeLang}.wikipedia.org`;
    const apiUrl = new URL(`https://${domain}/w/api.php`);
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('prop', 'extracts');
    apiUrl.searchParams.set('explaintext', '1');
    apiUrl.searchParams.set('exsectionformat', 'plain');
    apiUrl.searchParams.set('titles', item.id);
    apiUrl.searchParams.set('redirects', '1');
    apiUrl.searchParams.set('format', 'json');
    apiUrl.searchParams.set('utf8', '1');
    apiUrl.searchParams.set('origin', '*');
    const resp = await fetchWithTimeout(apiUrl.href, 11000);
    if (resp.ok) {
      const data = (await resp.json()) as {
        query?: { pages?: Record<string, { title?: string; extract?: string }> };
      };
      const first = Object.values(data.query?.pages || {})[0];
      const txt = cleanPlainText(first?.extract || '');
      if (txt) return { text: txt, title: first?.title || item.title };
    }
    if (item.source === 'wikisource') {
      const parseUrl = new URL(`https://${domain}/w/api.php`);
      parseUrl.searchParams.set('action', 'parse');
      parseUrl.searchParams.set('page', item.id);
      parseUrl.searchParams.set('prop', 'text');
      parseUrl.searchParams.set('redirects', '1');
      parseUrl.searchParams.set('format', 'json');
      parseUrl.searchParams.set('utf8', '1');
      parseUrl.searchParams.set('origin', '*');
      const pResp = await fetchWithTimeout(parseUrl.href, 12000);
      if (pResp.ok) {
        const pData = (await pResp.json()) as {
          parse?: { title?: string; text?: { '*'?: string } };
        };
        const rawHtml = pData.parse?.text?.['*'] || '';
        const cleaned = cleanPlainText(
          decodeXmlEntities(
            rawHtml
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<table[\s\S]*?<\/table>/gi, ' ')
              .replace(/<sup[^>]*class=["'][^"']*reference[^"']*["'][\s\S]*?<\/sup>/gi, '')
              .replace(/<br\s*\/?>/gi, '\n')
              .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
              .replace(/<[^>]+>/g, ' ')
          )
        );
        if (cleaned.length >= 40) {
          return { text: cleaned, title: pData.parse?.title || item.title };
        }
      }
    }
    if (item.source === 'wikipedia') {
      const restUrl = `https://${domain}/api/rest_v1/page/summary/${encodeURIComponent(item.id.replace(/ /g, '_'))}`;
      const rest = await fetchWithTimeout(restUrl, 9000);
      if (rest.ok) {
        const summary = (await rest.json()) as { title?: string; extract?: string };
        const txt = cleanPlainText(summary.extract || '');
        if (txt) return { text: txt, title: summary.title || item.title };
      }
    }
    throw new Error('Wiki text unavailable');
  }

  if (item.source === 'openlibrary' || item.source === 'archive') {
    if (!/^[A-Za-z0-9._-]{2,120}$/.test(item.id)) {
      throw new Error('Invalid archive id');
    }
    const directUrl = `https://archive.org/download/${encodeURIComponent(item.id)}/${encodeURIComponent(item.id)}_djvu.txt`;
    const resp = await fetchWithTimeout(directUrl, 14000);
    if (resp.ok) {
      const raw = await resp.text();
      if (raw.trim().length > 60 && !raw.trimStart().startsWith('<')) {
        return {
          text: cleanPlainText(raw),
          title: item.title,
          truncated: raw.length > MAX_DIRECT_RETURN_CHARS,
        };
      }
    }
    const metaResp = await fetchWithTimeout(`https://archive.org/metadata/${encodeURIComponent(item.id)}`, 10000);
    if (metaResp.ok) {
      const parsed = (await metaResp.json()) as { files?: Array<{ name?: string }> };
      const txtFile = (parsed.files || []).find(
        (f) =>
          typeof f.name === 'string' &&
          /\.txt$/i.test(f.name) &&
          /^[A-Za-z0-9._/\- ]{1,160}$/.test(f.name) &&
          !f.name.includes('..')
      );
      if (txtFile?.name) {
        const safeParts = txtFile.name.split('/').map(encodeURIComponent).join('/');
        const txtResp = await fetchWithTimeout(
          `https://archive.org/download/${encodeURIComponent(item.id)}/${safeParts}`,
          14000
        );
        if (txtResp.ok) {
          const raw = await txtResp.text();
          if (raw.trim().length > 40) {
            return {
              text: cleanPlainText(raw),
              title: item.title,
              truncated: raw.length > MAX_DIRECT_RETURN_CHARS,
            };
          }
        }
      }
    }
    throw new Error('Archive text unavailable');
  }

  if (item.source === 'poetry') {
    const sepIdx = item.id.indexOf('::');
    const author = sepIdx >= 0 ? item.id.slice(0, sepIdx).trim() : '';
    const title = sepIdx >= 0 ? item.id.slice(sepIdx + 2).trim() : item.id;
    const url = author
      ? `https://poetrydb.org/author,title/${encodeURIComponent(author)};${encodeURIComponent(title)}`
      : `https://poetrydb.org/title/${encodeURIComponent(title)}`;
    const resp = await fetchWithTimeout(url, 9000);
    if (!resp.ok) throw new Error('Poem unavailable');
    const data = (await resp.json()) as Array<{ title?: string; author?: string; lines?: string[] }>;
    const poem = Array.isArray(data) ? data[0] : null;
    if (!poem || !Array.isArray(poem.lines)) throw new Error('Poem not found');
    return {
      text: cleanPlainText(`${poem.title || title}\n${poem.author ? `By ${poem.author}\n` : ''}\n${poem.lines.join('\n')}`),
      title: poem.title || title,
    };
  }

  if (item.source === 'gutenberg') {
    // Gutenberg plain-text files lack CORS headers in pure static mode; try Archive.org mirror by title
    const olUrl = new URL('https://openlibrary.org/search.json');
    olUrl.searchParams.set('title', item.title);
    if (item.author && item.author !== 'Project Gutenberg') {
      olUrl.searchParams.set('author', item.author.split(',')[0].trim());
    }
    olUrl.searchParams.set('has_fulltext', 'true');
    olUrl.searchParams.set('public_scan_b', 'true');
    olUrl.searchParams.set('limit', '3');
    olUrl.searchParams.set('fields', 'ia');
    const olResp = await fetchWithTimeout(olUrl.href, 9000);
    if (olResp.ok) {
      const data = (await olResp.json()) as { docs?: Array<{ ia?: string[] }> };
      const iaId = (data.docs || []).flatMap((d) => d.ia || []).find((id) => /^[A-Za-z0-9._-]{2,120}$/.test(id));
      if (iaId) {
        const txtResp = await fetchWithTimeout(
          `https://archive.org/download/${encodeURIComponent(iaId)}/${encodeURIComponent(iaId)}_djvu.txt`,
          14000
        );
        if (txtResp.ok) {
          const raw = await txtResp.text();
          if (raw.trim().length > 60 && !raw.trimStart().startsWith('<')) {
            return {
              text: cleanPlainText(raw),
              title: item.title,
              truncated: raw.length > MAX_DIRECT_RETURN_CHARS,
            };
          }
        }
      }
    }
  }

  throw new Error('Plain text unavailable');
}

export async function searchFreeLibrary(
  source: Exclude<FreeLibrarySource, 'offline'>,
  query: string,
  lang: string,
  signal?: AbortSignal
): Promise<FreeLibraryItem[]> {
  const params = new URLSearchParams({
    source,
    lang,
    q: query.trim(),
  });
  const apiData = await tryApiJson<{ items?: FreeLibraryItem[] }>(
    `/api/library/search?${params.toString()}`,
    8000,
    signal
  );
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (apiData && Array.isArray(apiData.items)) {
    return apiData.items;
  }
  return searchDirectCors(source, query, lang);
}

export async function fetchFreeLibraryText(
  item: FreeLibraryItem
): Promise<{ text: string; title: string; truncated?: boolean }> {
  const params = new URLSearchParams({
    source: item.source,
    lang: item.lang || 'en',
    id: item.id,
  });
  const apiData = await tryApiJson<{ text?: string; title?: string; truncated?: boolean }>(
    `/api/library/text?${params.toString()}`,
    15000
  );
  if (apiData && (apiData.text || '').trim().length > 0) {
    return {
      text: (apiData.text || '').trim(),
      title: apiData.title || item.title,
      truncated: apiData.truncated,
    };
  }
  return fetchTextDirectCors(item);
}
