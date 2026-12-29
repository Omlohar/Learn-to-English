import { SourceLangCode, SourceLangSelection, isValidSourceLang } from './languages';

export interface BookChapter {
  id: string;
  title: string;
  rawText: string;
  sourceLang: SourceLangCode;
  completed: boolean;
  updatedAt: string;
  /** Optional grouping inside the book index (e.g., चिकित्सा, स्टोरी, भाग 1) */
  section?: string;
  /** Optional custom index number/label (e.g., 1, 1.2, कहानी 3) */
  indexLabel?: string;
  /** Optional printed book page number or range (e.g., "14" or "14-18") */
  pageLabel?: string;
}

export interface BookRecord {
  id: string;
  title: string;
  /** Optional bookshelf category (e.g., चिकित्सा, स्टोरी / कहानी, पढ़ाई / अध्याय, or custom) */
  category?: string;
  defaultSourceLang: SourceLangSelection;
  chapters: BookChapter[];
  lastOpenedChapterId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SplitChapterDraft {
  title: string;
  rawText: string;
  section?: string;
  indexLabel?: string;
  pageLabel?: string;
}

export const BOOK_CATEGORY_PRESETS: string[] = [
  'चिकित्सा',
  'स्टोरी / कहानी',
  'पढ़ाई / अध्याय',
  'संस्कृत',
  'अंग्रेजी',
  'नोट्स / अन्य',
];

const DB_NAME = 'padhoguide_books_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'books';
const FALLBACK_LS_KEY = 'padhoguide_books_fallback_v1';

let dbPromise: Promise<IDBDatabase | null> | null = null;
let memoryFallback: BookRecord[] = [];

function formatDateHi(): string {
  try {
    return new Date().toLocaleDateString('hi-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function createBookId(prefix = 'book'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readFallbackBooks(): BookRecord[] {
  try {
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return memoryFallback;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeBooksList(parsed) : memoryFallback;
  } catch {
    return memoryFallback;
  }
}

function writeFallbackBooks(books: BookRecord[]): void {
  memoryFallback = books;
  try {
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(books));
  } catch {
    // ignore storage quota errors in restricted environments
  }
}

function openBooksDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export function sanitizeBookRecord(raw: unknown): BookRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<BookRecord>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) return null;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return null;

  const rawChapters = Array.isArray(obj.chapters) ? obj.chapters : [];
  const chapters: BookChapter[] = rawChapters
    .filter(
      (c): c is BookChapter =>
        Boolean(
          c &&
            typeof c === 'object' &&
            typeof c.id === 'string' &&
            typeof c.rawText === 'string' &&
            c.rawText.trim().length > 0
        )
    )
    .map((c, idx) => {
      const section =
        typeof c.section === 'string' && c.section.trim() ? c.section.trim().slice(0, 60) : undefined;
      const indexLabel =
        typeof c.indexLabel === 'string' && c.indexLabel.trim()
          ? c.indexLabel.trim().slice(0, 32)
          : undefined;
      const pageLabel =
        typeof c.pageLabel === 'string' && c.pageLabel.trim()
          ? c.pageLabel.trim().slice(0, 24)
          : undefined;
      return {
        id: c.id.trim() || createBookId('ch'),
        title:
          typeof c.title === 'string' && c.title.trim()
            ? c.title.trim().slice(0, 140)
            : `अध्याय ${idx + 1}`,
        rawText: c.rawText,
        sourceLang: isValidSourceLang(c.sourceLang) ? c.sourceLang : 'en',
        completed: Boolean(c.completed),
        updatedAt: typeof c.updatedAt === 'string' && c.updatedAt ? c.updatedAt : formatDateHi(),
        ...(section ? { section } : {}),
        ...(indexLabel ? { indexLabel } : {}),
        ...(pageLabel ? { pageLabel } : {}),
      };
    });

  const category =
    typeof obj.category === 'string' && obj.category.trim()
      ? obj.category.trim().slice(0, 50)
      : undefined;

  const defaultLang: SourceLangSelection =
    obj.defaultSourceLang === 'auto' || isValidSourceLang(obj.defaultSourceLang)
      ? obj.defaultSourceLang
      : 'auto';

  const lastId =
    typeof obj.lastOpenedChapterId === 'string' &&
    chapters.some((c) => c.id === obj.lastOpenedChapterId)
      ? obj.lastOpenedChapterId
      : null;

  const createdAt =
    typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : formatDateHi();
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : createdAt;

  return {
    id: obj.id.trim(),
    title: obj.title.trim().slice(0, 120),
    ...(category ? { category } : {}),
    defaultSourceLang: defaultLang,
    chapters,
    lastOpenedChapterId: lastId,
    createdAt,
    updatedAt,
  };
}

export function sanitizeBooksList(rawList: unknown[]): BookRecord[] {
  const seen = new Set<string>();
  const out: BookRecord[] = [];
  for (const item of rawList) {
    const clean = sanitizeBookRecord(item);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
  }
  return out;
}

export async function loadAllBooksFromDb(): Promise<BookRecord[]> {
  const db = await openBooksDatabase();
  if (!db) {
    return readFallbackBooks();
  }

  return new Promise<BookRecord[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? sanitizeBooksList(req.result) : [];
        // Keep newest updated books at top while preserving order within each book
        list.sort((a, b) => (b.id > a.id ? 1 : -1));
        resolve(list);
      };
      req.onerror = () => {
        resolve(readFallbackBooks());
      };
    } catch {
      resolve(readFallbackBooks());
    }
  });
}

export async function putBookInDb(book: BookRecord): Promise<void> {
  const db = await openBooksDatabase();
  if (!db) {
    const existing = readFallbackBooks().filter((b) => b.id !== book.id);
    writeFallbackBooks([book, ...existing]);
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(book);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const existing = readFallbackBooks().filter((b) => b.id !== book.id);
        writeFallbackBooks([book, ...existing]);
        resolve();
      };
    } catch {
      const existing = readFallbackBooks().filter((b) => b.id !== book.id);
      writeFallbackBooks([book, ...existing]);
      resolve();
    }
  });
}

export async function deleteBookFromDb(bookId: string): Promise<void> {
  const db = await openBooksDatabase();
  if (!db) {
    writeFallbackBooks(readFallbackBooks().filter((b) => b.id !== bookId));
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(bookId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        writeFallbackBooks(readFallbackBooks().filter((b) => b.id !== bookId));
        resolve();
      };
    } catch {
      writeFallbackBooks(readFallbackBooks().filter((b) => b.id !== bookId));
      resolve();
    }
  });
}

const CHAPTER_HEADING_RE =
  /^(?:(?:chapter|ch\.?|lesson|unit|part|story|section)\s*(?:\d+|[ivxlcdm]+)(?=$|[\s:.\-–—।|,])|(?:अध्याय|पाठ|इकाई|कहानी|भाग|प्रकरण|सर्ग|खंड|धडा|प्रकरण|અધ્યાય|પ્રકરણ|વાર્તા|પાઠ|ભાગ|એકમ)\s*(?:[\d०-९૦-૯]+|एक|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस)(?=$|[\s:.\-–—।|,])|第\s*[\d一二三四五六七八九十百]+\s*[章课課節节回])(?:[\s:.\-–—।|].*)?$/i;

const PAGE_MARKER_LINE_RE =
  /^(?:page|pg\.?|p\.?|पेज|पृष्ठ(?:\s*(?:सं\.?|संख्या))?|पन्ना|પૃષ્ઠ|પેજ|પાનું)\s*[:.\-–—]?\s*([\d०-९૦-૯]+(?:\s*[-–—toसे]\s*[\d०-९૦-૯]+)?)\s*(?:\/\s*[\d०-९૦-૯]+)?\s*$/i;

const PAGE_INLINE_RE =
  /(?:\(|\[|,|—|–|-|\|)\s*(?:page|pg\.?|p\.?|पेज|पृष्ठ(?:\s*(?:सं\.?|संख्या))?|पन्ना|પૃષ્ઠ|પેજ|પાનું)\s*[:.\-–—]?\s*([\d०-९૦-૯]+(?:\s*[-–—]\s*[\d०-९૦-૯]+)?)\s*(?:\)|\])?/i;

const HEADING_SEPARATOR_RE = /[:\-–—।|]/;
const SENTENCE_END_RE = /[.।?!]\s*$/;
const MANUAL_DIVIDER_RE = /^\s*-{3,}\s*$/;

export function normalizePageDigits(raw: string): string {
  return raw
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[૦-૯]/g, (d) => String(d.charCodeAt(0) - 0x0ae6));
}

function stripHeadingDecoration(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[•*]\s+/, '')
    .replace(/^\*{1,2}(.+?)\*{1,2}$/, '$1')
    .replace(/^__(.+?)__$/, '$1')
    .trim();
}

export function isStandalonePageMarker(line: string): boolean {
  const clean = stripHeadingDecoration(line);
  return Boolean(clean && PAGE_MARKER_LINE_RE.test(clean));
}

/**
 * Extracts a clean printed page number or range (e.g. "14" or "14-18") from pasted chapter text.
 * Checks standalone page lines ("Page 14", "पेज 14", "पृष्ठ 14", "પૃષ્ઠ 14") and heading suffixes
 * like "Chapter 1 (Page 14)".
 */
export function extractPageLabelFromText(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  const foundPages: number[] = [];
  let explicitRange: string | undefined;

  for (const rawLine of lines) {
    const clean = stripHeadingDecoration(rawLine);
    if (!clean) continue;

    const lineMatch = PAGE_MARKER_LINE_RE.exec(clean);
    if (lineMatch && lineMatch[1]) {
      const norm = normalizePageDigits(lineMatch[1]).replace(/\s*(?:to|से|–|—)\s*/gi, '-').replace(/\s+/g, '');
      if (norm.includes('-')) {
        explicitRange = norm;
      } else {
        const n = Number(norm);
        if (Number.isFinite(n) && n > 0 && n < 100000) foundPages.push(n);
      }
      continue;
    }

    if (clean.length <= 100) {
      const inlineMatch = PAGE_INLINE_RE.exec(clean);
      if (inlineMatch && inlineMatch[1] && !explicitRange && foundPages.length === 0) {
        const norm = normalizePageDigits(inlineMatch[1]).replace(/\s*(?:–|—)\s*/g, '-').replace(/\s+/g, '');
        if (norm.includes('-')) {
          explicitRange = norm;
        } else {
          const n = Number(norm);
          if (Number.isFinite(n) && n > 0 && n < 100000) foundPages.push(n);
        }
      }
    }
  }

  if (foundPages.length >= 2) {
    const min = Math.min(...foundPages);
    const max = Math.max(...foundPages);
    return min === max ? String(min) : `${min}-${max}`;
  }
  if (explicitRange) return explicitRange;
  if (foundPages.length === 1) return String(foundPages[0]);
  return undefined;
}

/**
 * Returns the next non-duplicate chapter index number (max existing numeric index + 1).
 */
export function nextChapterIndexNumber(chapters: BookChapter[]): number {
  let maxNum = 0;
  chapters.forEach((ch, idx) => {
    const raw = ch.indexLabel ? normalizePageDigits(ch.indexLabel.trim()) : '';
    const match = /^(\d+)/.exec(raw);
    const n = match ? Number(match[1]) : idx + 1;
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  });
  return maxNum + 1;
}

export function deriveShortTitleFromText(text: string, fallbackIndex: number): string {
  const cleanLines = text
    .split(/\r?\n/)
    .map((l) => stripHeadingDecoration(l))
    .filter(Boolean);
  // Skip standalone page marker lines like "Page 14" when picking a chapter title
  const best = cleanLines.find((l) => !PAGE_MARKER_LINE_RE.test(l)) || cleanLines[0];
  if (!best) return `अध्याय ${fallbackIndex}`;
  const clean = best.replace(/\s+/g, ' ').trim();
  return clean.length > 64 ? `${clean.slice(0, 64)}...` : clean;
}

/**
 * Splits pasted notepad-style book text into clean ordered chapters:
 * 1) If manual `---` divider lines are present, splits strictly on them.
 * 2) Otherwise detects standalone chapter heading lines (English, Hindi, Gujarati, Marathi, CJK).
 * 3) If neither is found, safely preserves the full text as 1 chapter without dropping anything.
 * Also auto-detects printed page numbers/ranges ("Page 14", "पेज 14", "पृष्ठ 14", "પૃષ્ઠ 14").
 */
export function splitBookTextIntoChapters(
  rawInput: string,
  singleFallbackTitle = 'अध्याय 1'
): SplitChapterDraft[] {
  const normalized = rawInput.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');

  // Mode 1: explicit `---` dividers
  const hasDivider = lines.some((l) => MANUAL_DIVIDER_RE.test(l));
  if (hasDivider) {
    const sections: string[] = [];
    let buf: string[] = [];
    for (const line of lines) {
      if (MANUAL_DIVIDER_RE.test(line)) {
        const joined = buf.join('\n').trim();
        if (joined) sections.push(joined);
        buf = [];
      } else {
        buf.push(line);
      }
    }
    const tail = buf.join('\n').trim();
    if (tail) sections.push(tail);

    if (sections.length > 0) {
      return sections.map((sec, idx) => {
        const pageLabel = extractPageLabelFromText(sec);
        return {
          title: deriveShortTitleFromText(sec, idx + 1),
          rawText: sec,
          ...(pageLabel ? { pageLabel } : {}),
        };
      });
    }
  }

  // Mode 2: detect standalone chapter headings
  const headingIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cleaned = stripHeadingDecoration(lines[i]);
    if (!cleaned || cleaned.length > 95) continue;
    if (!CHAPTER_HEADING_RE.test(cleaned)) continue;
    // Skip ordinary prose sentences like "Chapter 1 was very interesting and taught us honesty."
    const wordCount = cleaned.split(/\s+/).length;
    if (wordCount > 5 && SENTENCE_END_RE.test(cleaned) && !HEADING_SEPARATOR_RE.test(cleaned)) {
      continue;
    }
    headingIndices.push(i);
  }

  if (headingIndices.length >= 1) {
    const drafts: SplitChapterDraft[] = [];

    // Preserve preface/intro before the first heading (if it isn't just a lone "Page 14" marker)
    const firstStart = headingIndices[0];
    const prefaceLines = lines.slice(0, firstStart);
    const prefaceRaw = prefaceLines.join('\n').trim();
    const prefaceNonPage = prefaceLines.some((l) => {
      const c = stripHeadingDecoration(l);
      return Boolean(c && !PAGE_MARKER_LINE_RE.test(c));
    });
    const leadingPageLabel =
      !prefaceNonPage && prefaceRaw ? extractPageLabelFromText(prefaceRaw) : undefined;

    if (prefaceNonPage && prefaceRaw.length >= 12) {
      const pageLabel = extractPageLabelFromText(prefaceRaw);
      drafts.push({
        title: deriveShortTitleFromText(prefaceRaw, 1),
        rawText: prefaceRaw,
        ...(pageLabel ? { pageLabel } : {}),
      });
    }

    for (let h = 0; h < headingIndices.length; h++) {
      const start = headingIndices[h];
      const end = h + 1 < headingIndices.length ? headingIndices[h + 1] : lines.length;
      const headingLine = stripHeadingDecoration(lines[start]).slice(0, 90);
      const bodyLines = lines.slice(start + 1, end).join('\n').trim();
      const rawPrefix = h === 0 && leadingPageLabel ? `${prefaceRaw}\n` : '';
      const fullText = bodyLines
        ? `${rawPrefix}${headingLine}\n\n${bodyLines}`
        : `${rawPrefix}${headingLine}`;
      if (fullText.trim()) {
        const pageLabel = extractPageLabelFromText(fullText);
        drafts.push({
          title: headingLine || `अध्याय ${drafts.length + 1}`,
          rawText: fullText.trim(),
          ...(pageLabel ? { pageLabel } : {}),
        });
      }
    }

    if (drafts.length > 0) {
      return drafts;
    }
  }

  // Mode 3: safe single chapter fallback (auto-chunks huge unbroken OCR walls > 18k chars)
  const MAX_WALL_CHAPTER = 18_000;
  const fallback = singleFallbackTitle.trim() || deriveShortTitleFromText(normalized, 1);
  if (normalized.length > MAX_WALL_CHAPTER) {
    const parts: SplitChapterDraft[] = [];
    let cursor = 0;
    while (cursor < normalized.length) {
      if (normalized.length - cursor <= MAX_WALL_CHAPTER) {
        const tail = normalized.slice(cursor).trim();
        if (tail) {
          parts.push({
            title: `${fallback} (Part ${parts.length + 1})`.slice(0, 90),
            rawText: tail,
          });
        }
        break;
      }
      const win = normalized.slice(cursor, cursor + MAX_WALL_CHAPTER);
      const minBreak = Math.floor(MAX_WALL_CHAPTER * 0.5);
      const bestBreak = Math.max(
        win.lastIndexOf('\n\n'),
        win.lastIndexOf('. '),
        win.lastIndexOf('। '),
        win.lastIndexOf('\n'),
        win.lastIndexOf(' ')
      );
      const cutAt = bestBreak >= minBreak ? cursor + bestBreak + 1 : cursor + MAX_WALL_CHAPTER;
      const chunk = normalized.slice(cursor, cutAt).trim();
      if (chunk) {
        parts.push({
          title: `${fallback} (Part ${parts.length + 1})`.slice(0, 90),
          rawText: chunk,
        });
      }
      cursor = cutAt;
      while (cursor < normalized.length && /\s/.test(normalized[cursor])) cursor += 1;
    }
    if (parts.length > 0) return parts;
  }

  const pageLabel = extractPageLabelFromText(normalized);
  return [
    {
      title: fallback,
      rawText: normalized,
      ...(pageLabel ? { pageLabel } : {}),
    },
  ];
}
