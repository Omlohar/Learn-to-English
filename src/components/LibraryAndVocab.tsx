import React, { useState } from 'react';
import { BookOpen, RotateCw, Trash2, Volume2 } from 'lucide-react';
import { TargetLangCode, getSourceLanguage, getTargetLanguage } from '../engine/languages';
import { transliterateDevanagari } from '../engine/scriptTranslit';
import { SavedChapter, SavedWord } from '../hooks/useLocalLibrary';
import { useOfflineSpeech } from '../hooks/useOfflineSpeech';

interface LibraryAndVocabProps {
  chapters: SavedChapter[];
  savedWords: SavedWord[];
  onOpenChapter: (chapter: SavedChapter) => void;
  onDeleteChapter: (id: string) => void;
  onRemoveWord: (word: SavedWord) => void;
  preferOnline?: boolean;
  targetLang?: TargetLangCode;
}

export const LibraryAndVocab: React.FC<LibraryAndVocabProps> = ({
  chapters,
  savedWords,
  onOpenChapter,
  onDeleteChapter,
  onRemoveWord,
  preferOnline = false,
  targetLang = 'hi',
}) => {
  const { speakWord } = useOfflineSpeech(preferOnline, targetLang);
  const langInfo = getTargetLanguage(targetLang);
  const [tab, setTab] = useState<'chapters' | 'words'>('chapters');
  const [quizIndex, setQuizIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const activeFlashcard = savedWords.length > 0 ? savedWords[quizIndex % savedWords.length] : null;

  return (
    <div className="space-y-3">
      {/* Segmented Tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 p-1">
        <button
          type="button"
          onClick={() => setTab('chapters')}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'chapters' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          सहेजे गए पाठ ({chapters.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('words')}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'words' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          कठिन शब्द ({savedWords.length})
        </button>
      </div>

      {/* Saved Chapters */}
      {tab === 'chapters' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
          {chapters.length === 0 ? (
            <div className="py-12 text-center">
              <BookOpen className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-2.5 text-sm font-medium text-slate-700">
                अभी कोई पाठ सहेजा नहीं गया है
              </p>
              <p className="mt-1 text-xs text-slate-500">
                किसी पाठ को खोलकर &quot;सेव&quot; बटन दबाएँ।
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {chapters.map((chap) => (
                <div
                  key={chap.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{chap.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {chap.createdAt}
                      {chap.sourceLang && chap.sourceLang !== 'en'
                        ? ` · ${getSourceLanguage(chap.sourceLang).labelHi}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChapter(chap)}
                      className="min-h-[36px] rounded-lg bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      पढ़ें
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChapter(chap.id)}
                      aria-label="हटाएँ"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Saved Vocabulary & Flashcards */}
      {tab === 'words' && (
        <div className="space-y-3">
          {activeFlashcard && (
            <div className="rounded-2xl border border-blue-200 bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  शब्द अभ्यास (फ़्लैशकार्ड)
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {(quizIndex % savedWords.length) + 1} / {savedWords.length}
                </span>
              </div>

              <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                <p
                  dir={/[\u0600-\u06FF]/.test(activeFlashcard.word) ? 'rtl' : undefined}
                  className="text-xl font-bold text-slate-900"
                >
                  {activeFlashcard.word}
                </p>
                <button
                  type="button"
                  onClick={() => speakWord(activeFlashcard.word)}
                  className="mt-2 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800"
                >
                  <Volume2 className="h-3.5 w-3.5 text-blue-700" />
                  उच्चारण सुनें
                </button>

                {showAnswer && (
                  <div className="mt-3 border-t border-slate-200 pt-3 space-y-0.5">
                    <p
                      dir={langInfo.translitPronToOwnScript && langInfo.rtl ? 'rtl' : undefined}
                      className="text-xs font-semibold text-blue-800"
                    >
                      पढ़ें: {transliterateDevanagari(activeFlashcard.pron, targetLang)}
                    </p>
                    <p
                      dir={/[\u0600-\u06FF]/.test(activeFlashcard.hindi) ? 'rtl' : undefined}
                      className="text-sm font-bold text-emerald-800"
                    >
                      अर्थ: {activeFlashcard.hindi}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAnswer((v) => !v)}
                  className="min-h-[38px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
                >
                  {showAnswer ? 'छिपाएँ' : 'अर्थ देखें'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAnswer(false);
                    setQuizIndex((i) => i + 1);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  अगला
                </button>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            {savedWords.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                अभी कोई शब्द सहेजा नहीं गया है। पाठ पढ़ते समय किसी भी शब्द को टैप करके सेव करें।
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedWords.map((item) => (
                  <div
                    key={item.word}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p
                        dir={/[\u0600-\u06FF]/.test(item.word) ? 'rtl' : undefined}
                        className="text-sm font-bold text-slate-900"
                      >
                        {item.word}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        <span
                          dir={langInfo.translitPronToOwnScript && langInfo.rtl ? 'rtl' : undefined}
                          className="text-blue-700 font-medium"
                        >
                          {transliterateDevanagari(item.pron, targetLang)}
                        </span>
                        {' · '}
                        <span
                          dir={/[\u0600-\u06FF]/.test(item.hindi) ? 'rtl' : undefined}
                          className="text-emerald-800 font-medium"
                        >
                          {item.hindi}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => speakWord(item.word)}
                        aria-label="सुनें"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-blue-700"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveWord(item)}
                        aria-label="हटाएँ"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
