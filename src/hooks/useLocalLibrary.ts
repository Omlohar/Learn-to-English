import { useCallback, useEffect, useState } from 'react';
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
  app: 'PadhoGuide';
  version: 1;
  exportedAt: string;
  chapters: SavedChapter[];
  savedWords: SavedWord[];
}

export interface ImportLibraryResult {
  ok: boolean;
  addedChapters: number;
  addedWords: number;
  messageHi: string;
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

  useEffect(() => {
    safeSaveArray(CHAPTERS_KEY, chapters);
  }, [chapters]);

  useEffect(() => {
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
      app: 'PadhoGuide',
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
        messageHi: 'यह फ़ाइल सही PadhoGuide बैकअप (JSON) नहीं है।',
      };
    }

    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        addedChapters: 0,
        addedWords: 0,
        messageHi: 'बैकअप फ़ाइल खाली या खराब है।',
      };
    }

    const obj = parsed as Partial<LibraryBackupPayload>;
    const incomingChapters = Array.isArray(obj.chapters) ? obj.chapters : [];
    const incomingWords = Array.isArray(obj.savedWords) ? obj.savedWords : [];

    if (incomingChapters.length === 0 && incomingWords.length === 0) {
      return {
        ok: false,
        addedChapters: 0,
        addedWords: 0,
        messageHi: 'इस बैकअप फ़ाइल में कोई पाठ या शब्द नहीं मिला।',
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

    let addedChapters = 0;
    let addedWords = 0;

    setChapters((prev) => {
      const existingIds = new Set(prev.map((c) => c.id));
      const existingBody = new Set(
        prev.map((c) => `${c.sourceLang || 'en'}::${c.rawText.trim().slice(0, 120)}`)
      );
      const fresh: SavedChapter[] = [];
      for (const c of cleanChapters) {
        const sig = `${c.sourceLang || 'en'}::${c.rawText.trim().slice(0, 120)}`;
        if (existingIds.has(c.id) || existingBody.has(sig)) continue;
        existingIds.add(c.id);
        existingBody.add(sig);
        fresh.push(c);
      }
      addedChapters = fresh.length;
      return [...fresh, ...prev].slice(0, MAX_SAVED_CHAPTERS);
    });

    setSavedWords((prev) => {
      const existingKeys = new Set(prev.map((w) => makeWordKey(w.word, w.sourceLang)));
      const fresh: SavedWord[] = [];
      for (const w of cleanWords) {
        const k = makeWordKey(w.word, w.sourceLang);
        if (existingKeys.has(k)) continue;
        existingKeys.add(k);
        fresh.push(w);
      }
      addedWords = fresh.length;
      return [...fresh, ...prev].slice(0, MAX_SAVED_WORDS);
    });

    return {
      ok: true,
      addedChapters,
      addedWords,
      messageHi: `बैकअप जुड़ गया: ${addedChapters} नए पाठ और ${addedWords} नए शब्द जोड़े गए।`,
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
