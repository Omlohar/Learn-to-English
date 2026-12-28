import { useCallback, useEffect, useRef, useState } from 'react';
import { BookRecord } from '../engine/booksDb';
import { SourceLangCode, isValidSourceLang } from '../engine/languages';

export interface SavedChapter {
  id: string;
  title: string;
  rawText: string;
  createdAt: string;
  source: 'camera' | 'upload' | 'text' | 'sample';
  sourceLang?: SourceLangCode;
}

export interface SavedWord {
  word: string;
  pron: string;
  hindi: string;
  addedAt: string;
  sourceLang?: SourceLangCode;
}

export interface LibraryBackupPayload {
  app: 'ReadMaster' | 'PadhoGuide';
  version: 1;
  exportedAt: string;
  chapters: SavedChapter[];
  savedWords: SavedWord[];
  books?: BookRecord[];
}

export interface ImportLibraryResult {
  ok: boolean;
  addedChapters: number;
  addedWords: number;
  messageHi: string;
  messageEn?: string;
  messageGu?: string;
}

const CHAPTERS_KEY = 'padhoguide_chapters_v1';
const WORDS_KEY = 'padhoguide_vocab_v1';
const MAX_SAVED_CHAPTERS = 100;
const MAX_SAVED_WORDS = 1000;

function makeWordKey(word: string, sourceLang?: SourceLangCode): string {
  const lang = sourceLang || 'en';
  return `${lang}:${word.trim().toLowerCase()}`;
}

function safeSaveArray<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Quota fallback: keep the newest half/quarter if device storage is nearly full
    for (const ratio of [0.6, 0.35, 0.15]) {
      try {
        const keepCount = Math.max(5, Math.floor(items.length * ratio));
        localStorage.setItem(key, JSON.stringify(items.slice(0, keepCount)));
        return;
      } catch {
        // try smaller slice
      }
    }
  }
}

export function useLocalLibrary() {
  const [chapters, setChapters] = useState<SavedChapter[]>(() => {
    try {
      const raw = localStorage.getItem(CHAPTERS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [savedWords, setSavedWords] = useState<SavedWord[]>(() => {
    try {
      const raw = localStorage.getItem(WORDS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const chaptersRef = useRef<SavedChapter[]>(chapters);
  const savedWordsRef = useRef<SavedWord[]>(savedWords);

  useEffect(() => {
    chaptersRef.current = chapters;
    safeSaveArray(CHAPTERS_KEY, chapters);
  }, [chapters]);

  useEffect(() => {
    savedWordsRef.current = savedWords;
    safeSaveArray(WORDS_KEY, savedWords);
  }, [savedWords]);

  const saveChapter = useCallback((chapter: Omit<SavedChapter, 'id' | 'createdAt'>) => {
    const newItem: SavedChapter = {
      ...chapter,
      id: `chap-${Date.now()}`,
      createdAt: new Date().toLocaleDateString('hi-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    };
    setChapters((prev) => [newItem, ...prev.slice(0, MAX_SAVED_CHAPTERS - 1)]);
    return newItem;
  }, []);

  const deleteChapter = useCallback((id: string) => {
    setChapters((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const toggleSaveWord = useCallback((item: Omit<SavedWord, 'addedAt'>) => {
    const cleanWord = item.word.trim().toLowerCase();
    const targetKey = makeWordKey(cleanWord, item.sourceLang);
    if (!cleanWord) return;

    setSavedWords((prev) => {
      const exists = prev.some((w) => makeWordKey(w.word, w.sourceLang) === targetKey);
      if (exists) {
        return prev.filter((w) => makeWordKey(w.word, w.sourceLang) !== targetKey);
      }
      return [
        {
          ...item,
          word: cleanWord,
          sourceLang: item.sourceLang || 'en',
          addedAt: new Date().toLocaleDateString('hi-IN', {
            day: 'numeric',
            month: 'short',
          }),
        },
        ...prev.slice(0, MAX_SAVED_WORDS - 1),
      ];
    });
  }, []);

  const isWordSaved = useCallback(
    (word: string, sourceLang?: SourceLangCode) => {
      const targetKey = makeWordKey(word, sourceLang);
      return savedWords.some((w) => makeWordKey(w.word, w.sourceLang) === targetKey);
    },
    [savedWords]
  );

  const exportLibraryData = useCallback((): LibraryBackupPayload => {
    return {
      app: 'ReadMaster',
      version: 1,
      exportedAt: new Date().toISOString(),
      chapters,
      savedWords,
    };
  }, [chapters, savedWords]);

  const importLibraryData = useCallback((rawJson: string): ImportLibraryResult => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return {
        ok: false,
        addedChapters: 0,
        addedWords: 0,
        messageHi: 'यह फ़ाइल सही ReadMaster बैकअप (JSON) नहीं है।',
        messageEn: 'This file is not a valid ReadMaster backup (JSON).',
        messageGu: 'આ ફાઇલ માન્ય ReadMaster બેકઅપ (JSON) નથી.',
      };
    }

    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        addedChapters: 0,
        addedWords: 0,
        messageHi: 'बैकअप फ़ाइल खाली या खराब है।',
        messageEn: 'The backup file is empty or corrupted.',
        messageGu: 'બેકઅપ ફાઇલ ખાલી અથવા ખરાબ છે.',
      };
    }

    const obj = parsed as Partial<LibraryBackupPayload>;
    const incomingChapters = Array.isArray(obj.chapters) ? obj.chapters : [];
    const incomingWords = Array.isArray(obj.savedWords) ? obj.savedWords : [];
    const incomingBooks = Array.isArray(obj.books) ? obj.books : [];

    if (incomingChapters.length === 0 && incomingWords.length === 0 && incomingBooks.length === 0) {
      return {
        ok: false,
        addedChapters: 0,
        addedWords: 0,
        messageHi: 'इस बैकअप फ़ाइल में कोई किताब, पाठ या शब्द नहीं मिला।',
        messageEn: 'No books, lessons, or words were found in this backup file.',
        messageGu: 'આ બેકઅપ ફાઇલમાં કોઈ પુસ્તક, પાઠ કે શબ્દ મળ્યા નથી.',
      };
    }

    const validSources = new Set(['camera', 'upload', 'text', 'sample']);
    const cleanChapters: SavedChapter[] = incomingChapters
      .filter(
        (c): c is SavedChapter =>
          Boolean(
            c &&
              typeof c === 'object' &&
              typeof c.id === 'string' &&
              typeof c.title === 'string' &&
              typeof c.rawText === 'string' &&
              c.rawText.trim().length > 0
          )
      )
      .map((c) => ({
        id: c.id,
        title: c.title.trim().slice(0, 120) || 'सहेजा गया पाठ',
        rawText: c.rawText,
        createdAt: typeof c.createdAt === 'string' && c.createdAt ? c.createdAt : 'आयातित',
        source: validSources.has(c.source) ? c.source : 'text',
        sourceLang: isValidSourceLang(c.sourceLang) ? c.sourceLang : 'en',
      }));

    const cleanWords: SavedWord[] = incomingWords
      .filter(
        (w): w is SavedWord =>
          Boolean(
            w &&
              typeof w === 'object' &&
              typeof w.word === 'string' &&
              w.word.trim().length > 0
          )
      )
      .map((w) => ({
        word: w.word.trim().toLowerCase(),
        pron: typeof w.pron === 'string' ? w.pron : '',
        hindi: typeof w.hindi === 'string' ? w.hindi : '',
        addedAt: typeof w.addedAt === 'string' && w.addedAt ? w.addedAt : 'आयातित',
        sourceLang: isValidSourceLang(w.sourceLang) ? w.sourceLang : 'en',
      }));

    const prevChapters = chaptersRef.current;
    const existingIds = new Set(prevChapters.map((c) => c.id));
    const existingBody = new Set(
      prevChapters.map((c) => `${c.sourceLang || 'en'}::${c.rawText.trim().slice(0, 120)}`)
    );
    const freshChapters: SavedChapter[] = [];
    for (const c of cleanChapters) {
      const sig = `${c.sourceLang || 'en'}::${c.rawText.trim().slice(0, 120)}`;
      if (existingIds.has(c.id) || existingBody.has(sig)) continue;
      existingIds.add(c.id);
      existingBody.add(sig);
      freshChapters.push(c);
    }
    if (freshChapters.length > 0) {
      const nextChapters = [...freshChapters, ...prevChapters].slice(0, MAX_SAVED_CHAPTERS);
      chaptersRef.current = nextChapters;
      setChapters(nextChapters);
    }

    const prevWords = savedWordsRef.current;
    const existingKeys = new Set(prevWords.map((w) => makeWordKey(w.word, w.sourceLang)));
    const freshWords: SavedWord[] = [];
    for (const w of cleanWords) {
      const k = makeWordKey(w.word, w.sourceLang);
      if (existingKeys.has(k)) continue;
      existingKeys.add(k);
      freshWords.push(w);
    }
    if (freshWords.length > 0) {
      const nextWords = [...freshWords, ...prevWords].slice(0, MAX_SAVED_WORDS);
      savedWordsRef.current = nextWords;
      setSavedWords(nextWords);
    }

    const addedChapters = freshChapters.length;
    const addedWords = freshWords.length;

    return {
      ok: true,
      addedChapters,
      addedWords,
      messageHi: `बैकअप जुड़ गया: ${addedChapters} नए पाठ और ${addedWords} नए शब्द जोड़े गए।`,
      messageEn: `Backup imported: ${addedChapters} new lesson(s) and ${addedWords} new word(s) added.`,
      messageGu: `બેકઅપ ઉમેરાયું: ${addedChapters} નવા પાઠ અને ${addedWords} નવા શબ્દો ઉમેરાયા.`,
    };
  }, []);

  return {
    chapters,
    savedWords,
    saveChapter,
    deleteChapter,
    toggleSaveWord,
    isWordSaved,
    exportLibraryData,
    importLibraryData,
  };
}
