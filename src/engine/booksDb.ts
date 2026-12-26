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
  /** Optional custom index number/label (e.g., 1, 1.2, कहानी 3, पृष्ठ 14) */
  indexLabel?: string;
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
  /^(?:(?:chapter|ch\.?|lesson|unit|part|story|section)\s*(?:\d+|[ivxlcdm]+)(?=$|[\s:.\-–—।|,])|(?:अध्याय|पाठ|इकाई|कहानी|भाग|प्रकरण|सर्ग|खंड)\s*(?:[\d०-९]+|एक|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस)(?=$|[\s:.\-–—।|,])|第\s*[\d一二三四五六七八九十百]+\s*[章课課節节回])(?:[\s:.\-–—।|].*)?$/i;

const HEADING_SEPARATOR_RE = /[:\-–—।|]/;
const SENTENCE_END_RE = /[.।?!]\s*$/;

const MANUAL_DIVIDER_RE = /^\s*-{3,}\s*$/;

function deriveShortTitle(text: string, fallbackIndex: number): string {
  const firstNonEmpty = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  if (!firstNonEmpty) return `अध्याय ${fallbackIndex}`;
  const clean = firstNonEmpty.replace(/\s+/g, ' ').trim();
  return clean.length > 64 ? `${clean.slice(0, 64)}...` : clean;
}

/**
 * Splits pasted notepad-style book text into clean ordered chapters:
 * 1) If manual `---` divider lines are present, splits strictly on them.
 * 2) Otherwise detects standalone chapter heading lines (e.g., Chapter 1, Lesson 2, अध्याय 1).
 * 3) If neither is found, safely preserves the full text as 1 chapter without dropping anything.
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

    return sections.map((sec, idx) => ({
      title: deriveShortTitle(sec, idx + 1),
      rawText: sec,
    }));
  }

  // Mode 2: detect standalone chapter headings
  const headingIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.length > 90) continue;
    if (!CHAPTER_HEADING_RE.test(trimmed)) continue;
    // Skip ordinary prose sentences like "Chapter 1 was very interesting and taught us honesty."
    const wordCount = trimmed.split(/\s+/).length;
    if (wordCount > 5 && SENTENCE_END_RE.test(trimmed) && !HEADING_SEPARATOR_RE.test(trimmed)) {
      continue;
    }
    headingIndices.push(i);
  }

  if (headingIndices.length >= 1) {
    const drafts: SplitChapterDraft[] = [];

    // Preserve any preface/intro before the first heading if non-empty
    const preface = lines.slice(0, headingIndices[0]).join('\n').trim();
    if (preface.length >= 12) {
      drafts.push({
        title: deriveShortTitle(preface, 1),
        rawText: preface,
      });
    }

    for (let h = 0; h < headingIndices.length; h++) {
      const start = headingIndices[h];
      const end = h + 1 < headingIndices.length ? headingIndices[h + 1] : lines.length;
      const headingLine = lines[start].trim().slice(0, 80);
      const bodyLines = lines.slice(start + 1, end).join('\n').trim();
      const fullText = bodyLines ? `${headingLine}\n\n${bodyLines}` : headingLine;
      if (fullText.trim()) {
        drafts.push({
          title: headingLine || `अध्याय ${drafts.length + 1}`,
          rawText: fullText,
        });
      }
    }

    if (drafts.length > 0) {
      return drafts;
    }
  }

  // Mode 3: safe single chapter fallback
  const fallback = singleFallbackTitle.trim() || deriveShortTitle(normalized, 1);
  return [
    {
      title: fallback,
      rawText: normalized,
    },
  ];
}
