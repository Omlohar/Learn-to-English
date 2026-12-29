import { TranslatedParagraph } from './translator';

export type BookPaperTheme = 'white' | 'cream' | 'dark';
export type BookFontSize = 'xxs' | 'xs' | 's' | 'sm' | 'md' | 'lg' | 'xl';

export interface SpellingLetter {
  char: string;
  nameHi: string;
}

const LETTER_NAMES_HI: Record<string, string> = {
  A: 'ए',
  B: 'बी',
  C: 'सी',
  D: 'डी',
  E: 'ई',
  F: 'एफ़',
  G: 'जी',
  H: 'एच',
  I: 'आइ',
  J: 'जे',
  K: 'के',
  L: 'एल',
  M: 'एम',
  N: 'एन',
  O: 'ओ',
  P: 'पी',
  Q: 'क्यू',
  R: 'आर',
  S: 'एस',
  T: 'टी',
  U: 'यू',
  V: 'वी',
  W: 'डब्ल्यू',
  X: 'एक्स',
  Y: 'वाइ',
  Z: 'ज़ेड',
};

/** Breaks an English word into uppercase spelling letters with Hindi phonetic letter names for children. */
export function spellWordLetters(rawWord: string): SpellingLetter[] {
  const letters = rawWord.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 60);
  return Array.from(letters).map((ch) => ({
    char: ch,
    nameHi: LETTER_NAMES_HI[ch] || ch,
  }));
}

/** Splits non-English words (such as Hindi/Sanskrit/Marathi) into readable grapheme/akshara units. */
export function spellWordAksharas(rawWord: string): string[] {
  const cleaned = rawWord.replace(/[^\p{L}\p{M}]/gu, '').slice(0, 60);
  if (!cleaned) return [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(seg.segment(cleaned), (s) => s.segment).filter(Boolean);
  }
  return Array.from(cleaned);
}

export interface BookPageSlice {
  pageIndex: number;
  paragraphIndices: number[];
}

export function charsPerPageForSize(fontSize: BookFontSize, learningMode: boolean): number {
  const baseMap: Record<BookFontSize, number> = {
    xxs: 1950,
    xs: 1550,
    s: 1220,
    sm: 980,
    md: 760,
    lg: 560,
    xl: 420,
  };
  const base = baseMap[fontSize] ?? 760;
  return learningMode ? Math.round(base * 0.72) : base;
}

/**
 * Splits oversized single paragraphs (common in raw OCR scans with no blank lines)
 * at sentence or whitespace boundaries so no single book page becomes an endless scroll.
 */
export function splitOversizedTextBlocks(rawText: string, maxChars = 1400): string[] {
  const text = rawText.trim();
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  const out: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const remaining = text.length - cursor;
    if (remaining <= maxChars) {
      out.push(text.slice(cursor).trim());
      break;
    }
    const windowEnd = cursor + maxChars;
    const chunk = text.slice(cursor, windowEnd);
    const minBreak = Math.floor(maxChars * 0.45);
    const sentMatch = Math.max(
      chunk.lastIndexOf('. '),
      chunk.lastIndexOf('! '),
      chunk.lastIndexOf('? '),
      chunk.lastIndexOf('। '),
      chunk.lastIndexOf('\n')
    );
    let cutAt = sentMatch >= minBreak ? cursor + sentMatch + 1 : -1;
    if (cutAt < 0) {
      const spaceAt = chunk.lastIndexOf(' ');
      cutAt = spaceAt >= minBreak ? cursor + spaceAt : windowEnd;
    }
    const piece = text.slice(cursor, cutAt).trim();
    if (piece) out.push(piece);
    cursor = cutAt;
    while (cursor < text.length && /\s/.test(text[cursor])) cursor += 1;
  }
  return out;
}

/**
 * Groups paragraphs cleanly into printed-book-sized pages without cutting a normal paragraph
 * in half; if a single paragraph exceeds the page budget, splits it cleanly into chunks.
 */
export function paginateBookParagraphs(
  paragraphs: TranslatedParagraph[],
  charsPerPage: number
): BookPageSlice[] {
  if (paragraphs.length === 0) {
    return [{ pageIndex: 0, paragraphIndices: [] }];
  }
  const pages: BookPageSlice[] = [];
  let current: number[] = [];
  let runningChars = 0;

  for (let i = 0; i < paragraphs.length; i += 1) {
    const pLen = Math.max(40, paragraphs[i].english.length);
    if (current.length > 0 && runningChars + pLen > charsPerPage) {
      pages.push({ pageIndex: pages.length, paragraphIndices: current });
      current = [i];
      runningChars = pLen;
    } else {
      current.push(i);
      runningChars += pLen;
    }
  }
  if (current.length > 0) {
    pages.push({ pageIndex: pages.length, paragraphIndices: current });
  }
  return pages;
}

export interface BookPageSegment {
  paraIndex: number;
  sentenceStart: number;
  sentenceEnd: number; // exclusive
  isContinuation: boolean;
}

export interface BookLeaf {
  pageIndex: number;
  segments: BookPageSegment[];
  /** Unique paragraph indices touching this leaf (for TTS and page translation). */
  paragraphIndices: number[];
}

/**
 * Sentence-level book pagination so every printed leaf fills evenly from top to bottom margin.
 * Long paragraphs naturally continue onto the next page (`isContinuation: true`, no first-line indent),
 * matching real hardcover typesetting while keeping original paragraph/sentence indices intact.
 */
export function buildBookReadingPages(
  paragraphs: TranslatedParagraph[],
  charsPerPage: number,
  options?: { hasOpeningTitle?: boolean; showMeaning?: boolean; isVerseFriendly?: boolean }
): BookLeaf[] {
  if (paragraphs.length === 0) {
    return [{ pageIndex: 0, segments: [], paragraphIndices: [] }];
  }

  const baseBudget = Math.max(180, Math.floor(charsPerPage));
  const titleOverhead = options?.hasOpeningTitle === false ? 0 : Math.min(220, Math.floor(baseBudget * 0.24));
  const meaningMultiplier = options?.showMeaning ? 1.72 : 1.0;

  const leaves: BookLeaf[] = [];
  let segments: BookPageSegment[] = [];
  let paraSet = new Set<number>();
  let usedWeight = titleOverhead;

  const flushLeaf = () => {
    if (segments.length === 0) return;
    leaves.push({
      pageIndex: leaves.length,
      segments,
      paragraphIndices: Array.from(paraSet),
    });
    segments = [];
    paraSet = new Set<number>();
    usedWeight = 0;
  };

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
    const para = paragraphs[pIdx];
    const sents = para.sentences;
    if (!sents || sents.length === 0) continue;

    const isVerse = para.english.includes('\n');
    const paraGapWeight = 58; // visual cost of paragraph margin bottom

    // Keep short/medium verses together when they fit comfortably on one fresh page
    const fullParaTextLen = sents.reduce((sum, s) => sum + s.english.length + 1, 0);
    const fullParaWeight = Math.max(40, fullParaTextLen * meaningMultiplier) + (isVerse ? paraGapWeight * 1.4 : paraGapWeight);

    if (segments.length > 0 && usedWeight + fullParaWeight <= baseBudget) {
      segments.push({
        paraIndex: pIdx,
        sentenceStart: 0,
        sentenceEnd: sents.length,
        isContinuation: false,
      });
      paraSet.add(pIdx);
      usedWeight += fullParaWeight;
      continue;
    }

    // If a verse fits neatly on a clean page, move it intact rather than splitting stanzas awkwardly
    if (isVerse && segments.length > 0 && fullParaWeight <= baseBudget * 0.92) {
      flushLeaf();
      segments.push({
        paraIndex: pIdx,
        sentenceStart: 0,
        sentenceEnd: sents.length,
        isContinuation: false,
      });
      paraSet.add(pIdx);
      usedWeight += fullParaWeight;
      continue;
    }

    // Split across pages at exact sentence boundaries so lines fill down to the bottom margin
    let sCursor = 0;
    let firstPartOfPara = true;
    while (sCursor < sents.length) {
      let chunkStart = sCursor;
      let chunkWeight = firstPartOfPara && segments.length > 0 ? paraGapWeight : 0;

      while (sCursor < sents.length) {
        const sText = sents[sCursor].english || '';
        const newlineBonus = sText.includes('\n') ? sText.split('\n').length * 36 : 0;
        const sWeight = Math.max(24, (sText.length + 1) * meaningMultiplier) + newlineBonus;

        // Avoid breaking off only the tiny tail if we already have content and adding overflows
        if (usedWeight + chunkWeight + sWeight > baseBudget) {
          if (sCursor > chunkStart) {
            break;
          }
          if (segments.length > 0) {
            // Current page already has earlier text — start this sentence cleanly on the next page
            break;
          }
          // Even a single sentence on an empty page must advance so pagination always terminates
          chunkWeight += sWeight;
          sCursor += 1;
          break;
        }
        chunkWeight += sWeight;
        sCursor += 1;
      }

      if (sCursor > chunkStart) {
        segments.push({
          paraIndex: pIdx,
          sentenceStart: chunkStart,
          sentenceEnd: sCursor,
          isContinuation: !firstPartOfPara,
        });
        paraSet.add(pIdx);
        usedWeight += chunkWeight;
        firstPartOfPara = false;
      }

      if (sCursor < sents.length) {
        flushLeaf();
      }
    }
  }

  flushLeaf();
  return leaves.length > 0 ? leaves : [{ pageIndex: 0, segments: [], paragraphIndices: [] }];
}

const LAST_READ_KEY = 'padhoguide_last_read_v1';
const BOOK_PAPER_KEY = 'padhoguide_book_paper_v1';
const BOOK_FONT_KEY = 'padhoguide_book_font_v1';

export interface LastReadBookmark {
  title: string;
  bookId?: string;
  chapterId?: string;
  pageIndex: number;
  totalPages: number;
  updatedAt: number;
}

export function loadLastReadBookmark(): LastReadBookmark | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_READ_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastReadBookmark>;
    if (!parsed || typeof parsed.title !== 'string') return null;
    return {
      title: parsed.title,
      bookId: typeof parsed.bookId === 'string' ? parsed.bookId : undefined,
      chapterId: typeof parsed.chapterId === 'string' ? parsed.chapterId : undefined,
      pageIndex: typeof parsed.pageIndex === 'number' && parsed.pageIndex >= 0 ? parsed.pageIndex : 0,
      totalPages: typeof parsed.totalPages === 'number' && parsed.totalPages >= 1 ? parsed.totalPages : 1,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveLastReadBookmark(bookmark: LastReadBookmark): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LAST_READ_KEY, JSON.stringify(bookmark));
  } catch {
    // ignore storage quota errors
  }
}

function hashChapterKey(key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function getSavedPageForChapter(chapterKey: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(`padhoguide_page_${hashChapterKey(chapterKey)}`);
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function savePageForChapter(chapterKey: string, pageIndex: number): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `padhoguide_page_${hashChapterKey(chapterKey)}`,
      String(Math.max(0, Math.floor(pageIndex)))
    );
  } catch {
    // ignore storage errors
  }
}

export function loadBookPaperTheme(fallbackDark: boolean): BookPaperTheme {
  if (typeof window === 'undefined') return fallbackDark ? 'dark' : 'cream';
  try {
    const saved = localStorage.getItem(BOOK_PAPER_KEY);
    if (saved === 'white' || saved === 'cream' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return fallbackDark ? 'dark' : 'cream';
}

export function saveBookPaperTheme(theme: BookPaperTheme): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BOOK_PAPER_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export function loadBookFontSize(): BookFontSize {
  if (typeof window === 'undefined') return 'md';
  try {
    const saved = localStorage.getItem(BOOK_FONT_KEY);
    if (
      saved === 'xxs' ||
      saved === 'xs' ||
      saved === 's' ||
      saved === 'sm' ||
      saved === 'md' ||
      saved === 'lg' ||
      saved === 'xl'
    ) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'md';
}

export function saveBookFontSize(size: BookFontSize): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BOOK_FONT_KEY, size);
  } catch {
    // ignore storage errors
  }
}

const BOOK_MEANING_KEY = 'padhoguide_book_meaning_v1';

export function loadBookShowMeaning(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(BOOK_MEANING_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveBookShowMeaning(show: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BOOK_MEANING_KEY, show ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function loadReaderViewMode(): 'book' | 'study' {
  return 'book';
}

export function saveReaderViewMode(_mode: 'book' | 'study'): void {
  // Always reopen new sessions in authentic Book Page view; kept for API compatibility.
}
