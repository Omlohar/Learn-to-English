import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookChapter,
  BookRecord,
  SplitChapterDraft,
  createBookId,
  deleteBookFromDb,
  loadAllBooksFromDb,
  putBookInDb,
  sanitizeBooksList,
} from '../engine/booksDb';
import { SourceLangCode, SourceLangSelection } from '../engine/languages';
import { detectLanguageFromText, detectScriptOverride } from '../engine/sourceDetect';

function todayLabelHi(): string {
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

function resolveChapterLang(
  rawText: string,
  defaultSelection: SourceLangSelection
): SourceLangCode {
  if (defaultSelection === 'auto') {
    return detectLanguageFromText(rawText).lang || 'en';
  }
  const override = detectScriptOverride(rawText, defaultSelection);
  return override || defaultSelection;
}

function buildBookChapters(
  drafts: SplitChapterDraft[],
  defaultSelection: SourceLangSelection
): BookChapter[] {
  const stamp = todayLabelHi();
  return drafts
    .filter((d) => d.rawText.trim().length > 0)
    .map((d, idx) => {
      const section = d.section?.trim().slice(0, 60);
      const indexLabel = d.indexLabel?.trim().slice(0, 32);
      const pageLabel = d.pageLabel?.trim().slice(0, 24);
      return {
        id: createBookId(`ch${idx}`),
        title: d.title.trim() || `अध्याय ${idx + 1}`,
        rawText: d.rawText.trim(),
        sourceLang: resolveChapterLang(d.rawText, defaultSelection),
        completed: false,
        updatedAt: stamp,
        ...(section ? { section } : {}),
        ...(indexLabel ? { indexLabel } : {}),
        ...(pageLabel ? { pageLabel } : {}),
      };
    });
}

export function useBooksLibrary() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [booksLoaded, setBooksLoaded] = useState(false);
  const booksRef = useRef<BookRecord[]>([]);

  useEffect(() => {
    booksRef.current = books;
  }, [books]);

  useEffect(() => {
    let active = true;
    loadAllBooksFromDb()
      .then((list) => {
        if (active) {
          booksRef.current = list;
          setBooks(list);
          setBooksLoaded(true);
        }
      })
      .catch(() => {
        if (active) setBooksLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const persistBook = useCallback((book: BookRecord) => {
    void putBookInDb(book).catch(() => {
      // storage errors handled internally in booksDb
    });
  }, []);

  const createBook = useCallback(
    (
      title: string,
      defaultSourceLang: SourceLangSelection = 'auto',
      initialDrafts: SplitChapterDraft[] = [],
      category?: string
    ): BookRecord => {
      const stamp = todayLabelHi();
      const chapters = buildBookChapters(initialDrafts, defaultSourceLang);
      const cleanCategory = category?.trim().slice(0, 50);
      const book: BookRecord = {
        id: createBookId('book'),
        title: title.trim().slice(0, 120) || 'मेरी किताब',
        ...(cleanCategory ? { category: cleanCategory } : {}),
        defaultSourceLang,
        chapters,
        lastOpenedChapterId: chapters[0]?.id || null,
        createdAt: stamp,
        updatedAt: stamp,
      };
      booksRef.current = [book, ...booksRef.current];
      setBooks(booksRef.current);
      persistBook(book);
      return book;
    },
    [persistBook]
  );

  const updateBookMeta = useCallback(
    (
      bookId: string,
      patch: Partial<Pick<BookRecord, 'title' | 'category' | 'defaultSourceLang'>>
    ) => {
      const stamp = todayLabelHi();
      let updatedBook: BookRecord | null = null;
      const nextList = booksRef.current.map((b) => {
        if (b.id !== bookId) return b;
        const cleanCategory =
          patch.category !== undefined ? patch.category.trim().slice(0, 50) : b.category;
        const next: BookRecord = {
          ...b,
          title:
            patch.title !== undefined ? patch.title.trim().slice(0, 120) || b.title : b.title,
          defaultSourceLang: patch.defaultSourceLang ?? b.defaultSourceLang,
          updatedAt: stamp,
        };
        if (cleanCategory) next.category = cleanCategory;
        else delete next.category;
        updatedBook = next;
        return next;
      });
      if (!updatedBook) return;
      booksRef.current = nextList;
      setBooks(nextList);
      persistBook(updatedBook);
    },
    [persistBook]
  );

  const deleteBook = useCallback((bookId: string) => {
    booksRef.current = booksRef.current.filter((b) => b.id !== bookId);
    setBooks(booksRef.current);
    void deleteBookFromDb(bookId).catch(() => {});
  }, []);

  const addChaptersToBook = useCallback(
    (bookId: string, drafts: SplitChapterDraft[]) => {
      const stamp = todayLabelHi();
      let updatedBook: BookRecord | null = null;
      const nextList = booksRef.current.map((b) => {
        if (b.id !== bookId) return b;
        const added = buildBookChapters(drafts, b.defaultSourceLang);
        if (added.length === 0) return b;
        const updated: BookRecord = {
          ...b,
          chapters: [...b.chapters, ...added],
          lastOpenedChapterId: b.lastOpenedChapterId || added[0].id,
          updatedAt: stamp,
        };
        updatedBook = updated;
        return updated;
      });
      if (!updatedBook) return;
      booksRef.current = nextList;
      setBooks(nextList);
      persistBook(updatedBook);
    },
    [persistBook]
  );

  const updateBookChapter = useCallback(
    (
      bookId: string,
      chapterId: string,
      patch: Partial<
        Pick<
          BookChapter,
          'title' | 'rawText' | 'sourceLang' | 'completed' | 'section' | 'indexLabel' | 'pageLabel'
        >
      >
    ) => {
      const stamp = todayLabelHi();
      let updatedBook: BookRecord | null = null;
      const nextList = booksRef.current.map((b) => {
        if (b.id !== bookId) return b;
        let changed = false;
        const nextChapters = b.chapters.map((c) => {
          if (c.id !== chapterId) return c;
          changed = true;
          const nextSection =
            patch.section !== undefined ? patch.section.trim().slice(0, 60) : c.section;
          const nextIndexLabel =
            patch.indexLabel !== undefined ? patch.indexLabel.trim().slice(0, 32) : c.indexLabel;
          const nextPageLabel =
            patch.pageLabel !== undefined ? patch.pageLabel.trim().slice(0, 24) : c.pageLabel;
          const updatedCh: BookChapter = {
            ...c,
            title:
              patch.title !== undefined
                ? patch.title.trim().slice(0, 140) || c.title
                : c.title,
            rawText:
              patch.rawText !== undefined
                ? patch.rawText.trim() || c.rawText
                : c.rawText,
            sourceLang: patch.sourceLang ?? c.sourceLang,
            completed: patch.completed ?? c.completed,
            updatedAt: stamp,
          };
          if (nextSection) updatedCh.section = nextSection;
          else delete updatedCh.section;
          if (nextIndexLabel) updatedCh.indexLabel = nextIndexLabel;
          else delete updatedCh.indexLabel;
          if (nextPageLabel) updatedCh.pageLabel = nextPageLabel;
          else delete updatedCh.pageLabel;
          return updatedCh;
        });
        if (!changed) return b;
        const updated: BookRecord = { ...b, chapters: nextChapters, updatedAt: stamp };
        updatedBook = updated;
        return updated;
      });
      if (!updatedBook) return;
      booksRef.current = nextList;
      setBooks(nextList);
      persistBook(updatedBook);
    },
    [persistBook]
  );

  const deleteBookChapter = useCallback(
    (bookId: string, chapterId: string) => {
      const stamp = todayLabelHi();
      let updatedBook: BookRecord | null = null;
      const nextList = booksRef.current.map((b) => {
        if (b.id !== bookId) return b;
        const nextChapters = b.chapters.filter((c) => c.id !== chapterId);
        if (nextChapters.length === b.chapters.length) return b;
        const nextLast =
          b.lastOpenedChapterId === chapterId
            ? nextChapters[0]?.id || null
            : b.lastOpenedChapterId;
        const updated: BookRecord = {
          ...b,
          chapters: nextChapters,
          lastOpenedChapterId: nextLast,
          updatedAt: stamp,
        };
        updatedBook = updated;
        return updated;
      });
      if (!updatedBook) return;
      booksRef.current = nextList;
      setBooks(nextList);
      persistBook(updatedBook);
    },
    [persistBook]
  );

  const moveBookChapter = useCallback(
    (bookId: string, chapterId: string, direction: 'up' | 'down') => {
      const stamp = todayLabelHi();
      let updatedBook: BookRecord | null = null;
      const nextList = booksRef.current.map((b) => {
        if (b.id !== bookId) return b;
        const idx = b.chapters.findIndex((c) => c.id === chapterId);
        if (idx === -1) return b;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= b.chapters.length) return b;
        const nextChapters = [...b.chapters];
        const [moved] = nextChapters.splice(idx, 1);
        nextChapters.splice(targetIdx, 0, moved);
        const updated: BookRecord = { ...b, chapters: nextChapters, updatedAt: stamp };
        updatedBook = updated;
        return updated;
      });
      if (!updatedBook) return;
      booksRef.current = nextList;
      setBooks(nextList);
      persistBook(updatedBook);
    },
    [persistBook]
  );

  const markLastOpenedChapter = useCallback(
    (bookId: string, chapterId: string) => {
      let updatedBook: BookRecord | null = null;
      const nextList = booksRef.current.map((b) => {
        if (b.id !== bookId || b.lastOpenedChapterId === chapterId) return b;
        const updated: BookRecord = { ...b, lastOpenedChapterId: chapterId };
        updatedBook = updated;
        return updated;
      });
      if (!updatedBook) return;
      booksRef.current = nextList;
      setBooks(nextList);
      persistBook(updatedBook);
    },
    [persistBook]
  );

  const toggleBookChapterCompleted = useCallback(
    (bookId: string, chapterId: string) => {
      const stamp = todayLabelHi();
      let updatedBook: BookRecord | null = null;
      const nextList = booksRef.current.map((b) => {
        if (b.id !== bookId) return b;
        const nextChapters = b.chapters.map((c) =>
          c.id === chapterId ? { ...c, completed: !c.completed, updatedAt: stamp } : c
        );
        const updated: BookRecord = { ...b, chapters: nextChapters, updatedAt: stamp };
        updatedBook = updated;
        return updated;
      });
      if (!updatedBook) return;
      booksRef.current = nextList;
      setBooks(nextList);
      persistBook(updatedBook);
    },
    [persistBook]
  );

  const importBooksList = useCallback(
    (rawIncoming: unknown[]): { addedBooks: number; addedChapters: number } => {
      const cleanIncoming = sanitizeBooksList(rawIncoming);
      if (cleanIncoming.length === 0) return { addedBooks: 0, addedChapters: 0 };

      const current = booksRef.current;
      const byId = new Set(current.map((b) => b.id));
      const byTitle = new Set(current.map((b) => b.title.trim().toLowerCase()));
      const fresh: BookRecord[] = [];
      let addedChapters = 0;

      for (const b of cleanIncoming) {
        if (byId.has(b.id) || byTitle.has(b.title.trim().toLowerCase())) continue;
        byId.add(b.id);
        byTitle.add(b.title.trim().toLowerCase());
        fresh.push(b);
        addedChapters += b.chapters.length;
      }

      if (fresh.length > 0) {
        const nextList = [...fresh, ...current];
        booksRef.current = nextList;
        setBooks(nextList);
        for (const b of fresh) {
          persistBook(b);
        }
      }

      return { addedBooks: fresh.length, addedChapters };
    },
    [persistBook]
  );

  return {
    books,
    booksLoaded,
    createBook,
    updateBookMeta,
    deleteBook,
    addChaptersToBook,
    updateBookChapter,
    deleteBookChapter,
    moveBookChapter,
    markLastOpenedChapter,
    toggleBookChapterCompleted,
    importBooksList,
  };
}
