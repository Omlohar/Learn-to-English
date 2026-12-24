import { useCallback, useEffect, useState } from 'react';
import { SourceLangCode } from '../engine/languages';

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

const CHAPTERS_KEY = 'padhoguide_chapters_v1';
const WORDS_KEY = 'padhoguide_vocab_v1';

export function useLocalLibrary() {
  const [chapters, setChapters] = useState<SavedChapter[]>(() => {
    try {
      const raw = localStorage.getItem(CHAPTERS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [savedWords, setSavedWords] = useState<SavedWord[]>(() => {
    try {
      const raw = localStorage.getItem(WORDS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHAPTERS_KEY, JSON.stringify(chapters));
    } catch {
      // Ignore quota errors cleanly
    }
  }, [chapters]);

  useEffect(() => {
    try {
      localStorage.setItem(WORDS_KEY, JSON.stringify(savedWords));
    } catch {
      // Ignore quota errors cleanly
    }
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
    setChapters((prev) => [newItem, ...prev.slice(0, 29)]);
    return newItem;
  }, []);

  const deleteChapter = useCallback((id: string) => {
    setChapters((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const toggleSaveWord = useCallback((item: Omit<SavedWord, 'addedAt'>) => {
    const cleanWord = item.word.toLowerCase();
    setSavedWords((prev) => {
      const exists = prev.some((w) => w.word.toLowerCase() === cleanWord);
      if (exists) {
        return prev.filter((w) => w.word.toLowerCase() !== cleanWord);
      }
      return [
        {
          ...item,
          word: cleanWord,
          addedAt: new Date().toLocaleDateString('hi-IN', {
            day: 'numeric',
            month: 'short',
          }),
        },
        ...prev,
      ];
    });
  }, []);

  const isWordSaved = useCallback(
    (word: string) => savedWords.some((w) => w.word.toLowerCase() === word.toLowerCase()),
    [savedWords]
  );

  return {
    chapters,
    savedWords,
    saveChapter,
    deleteChapter,
    toggleSaveWord,
    isWordSaved,
  };
}
