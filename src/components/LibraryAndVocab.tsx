import React, { useRef, useState } from 'react';
import { BookOpen, Download, RotateCw, Trash2, Upload, Volume2 } from 'lucide-react';
import { BookChapter, BookRecord, SplitChapterDraft } from '../engine/booksDb';
import { TargetLangCode, getSourceLanguage, getTargetLanguage } from '../engine/languages';
import { transliterateDevanagari } from '../engine/scriptTranslit';
import {
  ImportLibraryResult,
  LibraryBackupPayload,
  SavedChapter,
  SavedWord,
} from '../hooks/useLocalLibrary';
import { useOfflineSpeech } from '../hooks/useOfflineSpeech';
import { useUiLang } from '../engine/uiLang';
import { FreeLibrarySection } from './FreeLibrarySection';
import { MyBooksSection } from './MyBooksSection';

interface LibraryAndVocabProps {
  chapters: SavedChapter[];
  savedWords: SavedWord[];
  books: BookRecord[];
  booksLoaded: boolean;
  selectedBookId: string | null;
  onSelectBookId: (bookId: string | null) => void;
  onCreateBook: (
    title: string,
    defaultSourceLang: import('../engine/languages').SourceLangSelection,
    initialChapters: SplitChapterDraft[],
    category?: string
  ) => BookRecord;
  onUpdateBookMeta: (
    bookId: string,
    patch: Partial<Pick<BookRecord, 'title' | 'category' | 'defaultSourceLang'>>
  ) => void;
  onDeleteBook: (bookId: string) => void;
  onAddChaptersToBook: (bookId: string, drafts: SplitChapterDraft[]) => void;
  onUpdateBookChapter: (
    bookId: string,
    chapterId: string,
    patch: Partial<
      Pick<BookChapter, 'title' | 'rawText' | 'completed' | 'section' | 'indexLabel'>
    >
  ) => void;
  onDeleteBookChapter: (bookId: string, chapterId: string) => void;
  onMoveBookChapter: (bookId: string, chapterId: string, direction: 'up' | 'down') => void;
  onToggleBookChapterCompleted: (bookId: string, chapterId: string) => void;
  onOpenBookChapter: (bookId: string, chapterId: string) => void;
  onOpenChapter: (chapter: SavedChapter) => void;
  onReadFreeLibraryText?: (
    title: string,
    rawText: string,
    sourceLang: import('../engine/languages').SourceLangCode
  ) => void;
  onDeleteChapter: (id: string) => void;
  onRemoveWord: (word: SavedWord) => void;
  onExportBackup?: () => LibraryBackupPayload;
  onImportBackup?: (rawJson: string) => ImportLibraryResult;
  preferOnline?: boolean;
  targetLang?: TargetLangCode;
}

export const LibraryAndVocab: React.FC<LibraryAndVocabProps> = ({
  chapters,
  savedWords,
  books,
  booksLoaded,
  selectedBookId,
  onSelectBookId,
  onCreateBook,
  onUpdateBookMeta,
  onDeleteBook,
  onAddChaptersToBook,
  onUpdateBookChapter,
  onDeleteBookChapter,
  onMoveBookChapter,
  onToggleBookChapterCompleted,
  onOpenBookChapter,
  onOpenChapter,
  onReadFreeLibraryText,
  onDeleteChapter,
  onRemoveWord,
  onExportBackup,
  onImportBackup,
  preferOnline = false,
  targetLang = 'hi',
}) => {
  const { uiLang, t } = useUiLang();
  const { speakWord } = useOfflineSpeech(preferOnline, targetLang, 'en', uiLang);
  const langInfo = getTargetLanguage(targetLang);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'books' | 'free' | 'chapters' | 'words'>('books');
  const [quizIndex, setQuizIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const activeFlashcard = savedWords.length > 0 ? savedWords[quizIndex % savedWords.length] : null;

  const handleExportClick = () => {
    if (!onExportBackup) return;
    try {
      const payload = onExportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `ReadMaster-Backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      const bookCount = payload.books?.length || 0;
      setBackupNotice({
        ok: true,
        text:
          uiLang === 'en'
            ? `Backup downloaded (${bookCount} books, ${payload.chapters.length} lessons, ${payload.savedWords.length} words).`
            : uiLang === 'gu'
              ? `બેકઅપ ડાઉનલોડ થયું (${bookCount} પુસ્તકો, ${payload.chapters.length} પાઠ, ${payload.savedWords.length} શબ્દો).`
              : `बैकअप डाउनलोड हो गया (${bookCount} किताबें, ${payload.chapters.length} पाठ, ${payload.savedWords.length} शब्द)।`,
      });
    } catch {
      setBackupNotice({
        ok: false,
        text:
          uiLang === 'en'
            ? 'Could not download backup.'
            : uiLang === 'gu'
              ? 'બેકઅપ ડાઉનલોડ થઈ શક્યું નહીં.'
              : 'बैकअप डाउनलोड नहीं हो सका।',
      });
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBackup) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const res = onImportBackup(reader.result);
        const localizedMsg =
          uiLang === 'en'
            ? res.messageEn || res.messageHi
            : uiLang === 'gu'
              ? res.messageGu || res.messageHi
              : res.messageHi;
        setBackupNotice({ ok: res.ok, text: localizedMsg });
      }
    };
    reader.onerror = () => {
      setBackupNotice({
        ok: false,
        text:
          uiLang === 'en'
            ? 'Could not read backup file.'
            : uiLang === 'gu'
              ? 'બેકઅપ ફાઇલ વાંચી શકાઈ નહીં.'
              : 'बैकअप फ़ाइल पढ़ी नहीं जा सकी।',
      });
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 sm:gap-2 overflow-hidden">
      {/* Compact 1-Row Backup Bar */}
      {(onExportBackup || onImportBackup) && (
        <section className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <p className="truncate text-[11px] font-semibold text-slate-800">
              {t.backupTitle}
            </p>
            <div className="flex items-center gap-1 shrink-0">
              {onExportBackup && (
                <button
                  type="button"
                  onClick={handleExportClick}
                  disabled={books.length === 0 && chapters.length === 0 && savedWords.length === 0}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-45 whitespace-nowrap"
                >
                  <Download className="h-3 w-3 shrink-0" />
                  {t.backupSave}
                </button>
              )}
              {onImportBackup && (
                <>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Upload className="h-3 w-3 shrink-0" />
                    {t.backupAdd}
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </>
              )}
            </div>
          </div>
          {backupNotice && (
            <p
              className={`rounded-lg px-2 py-1 text-[10px] font-medium ${
                backupNotice.ok
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {backupNotice.text}
            </p>
          )}
        </section>
      )}

      {/* Compact Segmented Tabs */}
      <div className="shrink-0 grid grid-cols-4 gap-1 rounded-xl bg-slate-200/80 p-0.5">
        <button
          type="button"
          onClick={() => setTab('books')}
          className={`rounded-lg py-1.5 px-1 text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'books' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          {t.tabBooks} ({books.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('free')}
          className={`rounded-lg py-1.5 px-1 text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'free' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
          }`}
        >
          {t.tabFreeLib}
        </button>
        <button
          type="button"
          onClick={() => setTab('chapters')}
          className={`rounded-lg py-1.5 px-1 text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'chapters' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          {t.tabLessons} ({chapters.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('words')}
          className={`rounded-lg py-1.5 px-1 text-[10px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
            tab === 'words' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          {t.tabWords} ({savedWords.length})
        </button>
      </div>

      {/* 100% Free Public Library */}
      {tab === 'free' && (
        <FreeLibrarySection
          preferOnline={preferOnline}
          onReadText={(title, rawText, sourceLang) => {
            if (onReadFreeLibraryText) {
              onReadFreeLibraryText(title, rawText, sourceLang);
            } else {
              onOpenChapter({
                id: `free-${Date.now()}`,
                title,
                rawText,
                createdAt: '',
                source: 'text',
                sourceLang,
              });
            }
          }}
          onCreateBook={onCreateBook}
          onOpenBook={(bookId) => {
            onSelectBookId(bookId);
            setTab('books');
          }}
        />
      )}

      {/* My Books (Notepad-style bookshelf) */}
      {tab === 'books' && (
        <MyBooksSection
          books={books}
          booksLoaded={booksLoaded}
          selectedBookId={selectedBookId}
          onSelectBookId={onSelectBookId}
          onCreateBook={onCreateBook}
          onUpdateBookMeta={onUpdateBookMeta}
          onDeleteBook={onDeleteBook}
          onAddChapters={onAddChaptersToBook}
          onUpdateChapter={onUpdateBookChapter}
          onDeleteChapter={onDeleteBookChapter}
          onMoveChapter={onMoveBookChapter}
          onToggleChapterCompleted={onToggleBookChapterCompleted}
          onOpenBookChapter={onOpenBookChapter}
        />
      )}

      {/* Saved Chapters */}
      {tab === 'chapters' && (
        <section className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-200 bg-white p-3">
          {chapters.length === 0 ? (
            <div className="py-12 text-center">
              <BookOpen className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-2.5 text-sm font-medium text-slate-700">
                {t.noChaptersTitle}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {t.noChaptersSub}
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
                      {t.readBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteChapter(chap.id)}
                      aria-label={t.deleteLabel}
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
        <div className="flex flex-1 min-h-0 flex-col gap-2 overflow-y-auto overflow-x-hidden">
          {activeFlashcard && (
            <div className="rounded-2xl border border-blue-200 bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  {t.wordPractice}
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
                {activeFlashcard.sourceLang && activeFlashcard.sourceLang !== 'en' && (
                  <p className="mt-0.5 text-[10px] font-medium text-slate-500">
                    {getSourceLanguage(activeFlashcard.sourceLang).labelHi}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => speakWord(activeFlashcard.word, activeFlashcard.sourceLang)}
                  className="mt-2 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800"
                >
                  <Volume2 className="h-3.5 w-3.5 text-blue-700" />
                  {t.listenPron}
                </button>

                {showAnswer && (
                  <div className="mt-3 border-t border-slate-200 pt-3 space-y-0.5">
                    <p
                      dir={langInfo.translitPronToOwnScript && langInfo.rtl ? 'rtl' : undefined}
                      className="text-xs font-semibold text-blue-800"
                    >
                      {t.readPronLabel}: {transliterateDevanagari(activeFlashcard.pron, targetLang)}
                    </p>
                    <p
                      dir={/[\u0600-\u06FF]/.test(activeFlashcard.hindi) ? 'rtl' : undefined}
                      className="text-sm font-bold text-emerald-800"
                    >
                      {t.meaningColon}: {activeFlashcard.hindi}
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
                  {showAnswer ? t.hideMeaning : t.showMeaning}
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
                  {t.next}
                </button>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            {savedWords.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                {t.noWords}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedWords.map((item) => (
                  <div
                    key={`${item.sourceLang || 'en'}:${item.word}`}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p
                        dir={/[\u0600-\u06FF]/.test(item.word) ? 'rtl' : undefined}
                        className="text-sm font-bold text-slate-900 break-words"
                      >
                        {item.word}
                        {item.sourceLang && item.sourceLang !== 'en' && (
                          <span className="ml-1.5 text-[10px] font-medium text-slate-500">
                            ({getSourceLanguage(item.sourceLang).labelHi})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 break-words">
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
                        onClick={() => speakWord(item.word, item.sourceLang)}
                        aria-label={t.listenPron}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-blue-700"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveWord(item)}
                        aria-label={t.deleteLabel}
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
