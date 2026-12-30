import React, { useEffect, useState } from 'react';
import { BookOpen, Camera, Globe, Info, Library, Moon, Sun, WifiOff } from 'lucide-react';
import { ABOUT_EMAIL, ABOUT_FIRM_NAME, ABOUT_LOGO_URL, AboutModal } from './components/AboutModal';
import { CameraCaptureModal } from './components/CameraCaptureModal';
import { ChapterReader, ReaderBookContext } from './components/ChapterReader';
import { LibraryAndVocab } from './components/LibraryAndVocab';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PhotoScannerWorkspace } from './components/PhotoScannerWorkspace';
import { SAMPLE_CHAPTERS } from './data/samples';
import { useBooksLibrary } from './hooks/useBooksLibrary';
import { LibraryBackupPayload, SavedChapter, useLocalLibrary } from './hooks/useLocalLibrary';
import {
  INDIAN_LANGUAGES,
  SOURCE_LANGUAGES,
  SourceLangCode,
  SourceLangSelection,
  TargetLangCode,
  WORLD_LANGUAGES,
  loadSavedSourceLang,
  saveSourceLang,
} from './engine/languages';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { detectScriptOverride } from './engine/sourceDetect';
import { loadLastReadBookmark } from './engine/spelling';
import { UI_LANG_OPTIONS, UiLang, useUiLang } from './engine/uiLang';

type ActiveTab = 'scan' | 'read' | 'library';
type ConnectionMode = 'auto' | 'online' | 'offline';
type AppTheme = 'light' | 'dark';

export default function App() {
  const { uiLang, setUiLang, t } = useUiLang();
  const [activeTab, setActiveTab] = useState<ActiveTab>('scan');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [pendingAutoScan, setPendingAutoScan] = useState(false);
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() => {
    try {
      const saved = localStorage.getItem('padhoguide_conn_mode_v1');
      if (saved === 'auto' || saved === 'online' || saved === 'offline') return saved;
    } catch {
      // ignore storage errors
    }
    return 'auto';
  });

  const [theme, setTheme] = useState<AppTheme>(() => {
    try {
      const saved = localStorage.getItem('padhoguide_theme_v1');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#0f172a' : '#1D4ED8');
    }
    try {
      localStorage.setItem('padhoguide_theme_v1', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const [targetLang, setTargetLang] = useState<TargetLangCode>('hi');
  const [sourceSelection, setSourceSelection] = useState<SourceLangSelection>(() =>
    loadSavedSourceLang()
  );
  const [activeSourceLang, setActiveSourceLang] = useState<SourceLangCode>('en');
  const [sourceNotice, setSourceNotice] = useState<string | null>(null);

  const handleChangeSourceSelection = (next: SourceLangSelection) => {
    setSourceSelection(next);
    saveSourceLang(next);
  };

  useEffect(() => {
    try {
      localStorage.setItem('padhoguide_conn_mode_v1', connectionMode);
    } catch {
      // ignore storage errors
    }
  }, [connectionMode]);

  const [currentTitle, setCurrentTitle] = useState<string>(SAMPLE_CHAPTERS[0].titleHi);
  const [currentText, setCurrentText] = useState<string>(SAMPLE_CHAPTERS[0].text);
  const [currentSourceImage, setCurrentSourceImage] = useState<string | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [activeBookRef, setActiveBookRef] = useState<{
    bookId: string;
    chapterId: string;
  } | null>(null);

  const isOnline = useOnlineStatus();
  const effectiveOnline =
    connectionMode === 'online' ? isOnline : connectionMode === 'auto' ? isOnline : false;

  const {
    chapters,
    savedWords,
    saveChapter,
    deleteChapter,
    toggleSaveWord,
    isWordSaved,
    exportLibraryData,
    importLibraryData,
  } = useLocalLibrary();

  const {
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
  } = useBooksLibrary();

  const primarySourceLangs = SOURCE_LANGUAGES.filter((l) => l.category === 'core');
  const worldSourceLangs = SOURCE_LANGUAGES.filter((l) => l.category === 'world');

  const handleChapterReady = (
    title: string,
    rawText: string,
    source: 'camera' | 'upload' | 'text' | 'sample',
    detectedLang?: SourceLangCode,
    noticeHi?: string
  ) => {
    const resolvedSource: SourceLangCode =
      source === 'sample'
        ? 'en'
        : detectedLang || (sourceSelection === 'auto' ? 'en' : sourceSelection);
    setCurrentTitle(title);
    setCurrentText(rawText);
    setActiveSourceLang(resolvedSource);
    setSourceNotice(noticeHi || null);
    setCurrentSourceImage(source === 'camera' || source === 'upload' ? selectedImage : null);
    setActiveBookRef(null);
    if (source === 'camera' || source === 'upload') {
      saveChapter({ title, rawText, source, sourceLang: resolvedSource });
    }
    setActiveTab('read');
  };

  const handleOpenSavedChapter = (chap: SavedChapter) => {
    const baseLang = chap.sourceLang || 'en';
    const resolvedLang = detectScriptOverride(chap.rawText, baseLang) || baseLang;
    setCurrentTitle(chap.title);
    setCurrentText(chap.rawText);
    setActiveSourceLang(resolvedLang);
    setSourceNotice(null);
    setCurrentSourceImage(null);
    setActiveBookRef(null);
    setActiveTab('read');
  };

  const handleOpenBookChapter = (bookId: string, chapterId: string) => {
    const book = books.find((b) => b.id === bookId);
    const ch = book?.chapters.find((c) => c.id === chapterId);
    if (!book || !ch) return;
    const baseLang = ch.sourceLang || 'en';
    const resolvedLang = detectScriptOverride(ch.rawText, baseLang) || baseLang;
    setSelectedBookId(bookId);
    setActiveBookRef({ bookId, chapterId });
    setCurrentTitle(ch.title);
    setCurrentText(ch.rawText);
    setActiveSourceLang(resolvedLang);
    setSourceNotice(null);
    setCurrentSourceImage(null);
    markLastOpenedChapter(bookId, chapterId);
    setActiveTab('read');
  };

  const activeBookObj = activeBookRef
    ? books.find((b) => b.id === activeBookRef.bookId) || null
    : null;
  const activeBookChapterIdx =
    activeBookObj && activeBookRef
      ? activeBookObj.chapters.findIndex((c) => c.id === activeBookRef.chapterId)
      : -1;
  const activeBookChapter =
    activeBookObj && activeBookChapterIdx >= 0
      ? activeBookObj.chapters[activeBookChapterIdx]
      : null;

  const readerBookContext: ReaderBookContext | undefined =
    activeBookObj && activeBookChapter && activeBookChapterIdx >= 0
      ? {
          bookId: activeBookObj.id,
          chapterId: activeBookChapter.id,
          bookTitle: activeBookObj.title,
          chapterIndex: activeBookChapterIdx,
          totalChapters: activeBookObj.chapters.length,
          indexLabel: activeBookChapter.indexLabel,
          pageLabel: activeBookChapter.pageLabel,
          isCompleted: activeBookChapter.completed,
          hasPrev: activeBookChapterIdx > 0,
          hasNext: activeBookChapterIdx < activeBookObj.chapters.length - 1,
          onPrev: () => {
            const prevCh = activeBookObj.chapters[activeBookChapterIdx - 1];
            if (prevCh) handleOpenBookChapter(activeBookObj.id, prevCh.id);
          },
          onNext: () => {
            const nextCh = activeBookObj.chapters[activeBookChapterIdx + 1];
            if (nextCh) handleOpenBookChapter(activeBookObj.id, nextCh.id);
          },
          onToggleComplete: () => toggleBookChapterCompleted(activeBookObj.id, activeBookChapter.id),
          onBackToBook: () => {
            setSelectedBookId(activeBookObj.id);
            setActiveTab('library');
          },
        }
      : undefined;

  const handleExportFullBackup = (): LibraryBackupPayload => ({
    ...exportLibraryData(),
    books,
  });

  const handleImportFullBackup = (rawJson: string) => {
    const res = importLibraryData(rawJson);
    let addedBooksCount = 0;
    try {
      const parsed = JSON.parse(rawJson) as Partial<LibraryBackupPayload>;
      if (Array.isArray(parsed.books) && parsed.books.length > 0) {
        addedBooksCount = importBooksList(parsed.books).addedBooks;
      }
    } catch {
      // handled by importLibraryData
    }
    if (res.ok && addedBooksCount > 0) {
      return {
        ...res,
        messageEn: `Backup merged: ${addedBooksCount} new books, ${res.addedChapters} lessons and ${res.addedWords} words added.`,
        messageGu: `બેકઅપ ઉમેરાયું: ${addedBooksCount} નવા પુસ્તકો, ${res.addedChapters} પાઠ અને ${res.addedWords} શબ્દો ઉમેરાયા.`,
        messageHi: `बैकअप जुड़ गया: ${addedBooksCount} नई किताबें, ${res.addedChapters} नए पाठ और ${res.addedWords} नए शब्द जोड़े गए।`,
      };
    }
    return res;
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-200/90 sm:bg-slate-50 flex items-center justify-center sm:items-stretch sm:justify-stretch p-1.5 sm:p-0">
      {/* 4-Sided Mobile Frame on Phone (<640px); Edge-to-Edge Full App on Tablet & Laptop */}
      <div className="relative flex h-[calc(100dvh-12px)] sm:h-[100dvh] w-full max-w-[440px] sm:max-w-none flex-col overflow-hidden rounded-[26px] sm:rounded-none border-[5px] sm:border-0 border-slate-900 bg-slate-50 shadow-2xl sm:shadow-none ring-1 sm:ring-0 ring-slate-950/20">
        {/* Compact Top Bar (hidden while reading for full-page printed-book immersion) */}
        {activeTab !== 'read' && (
        <header className="shrink-0 border-b border-slate-200 bg-white">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-1.5 px-2.5 sm:px-5 py-1.5 sm:py-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('scan')}
              className="inline-flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2 text-left"
              aria-label="ReadMaster Home"
            >
              <img
                src={ABOUT_LOGO_URL}
                alt={ABOUT_FIRM_NAME}
                className="h-7 w-7 sm:h-9 sm:w-9 shrink-0 rounded-lg border border-slate-200 bg-white object-cover shadow-xs"
              />
              <span className="font-display text-[13px] sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                ReadMaster
              </span>
            </button>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <div className="relative inline-flex shrink-0 items-center">
                <span className="inline-flex h-[32px] sm:h-[36px] items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2 sm:px-2.5 text-[11px] sm:text-xs font-bold text-slate-800 whitespace-nowrap pointer-events-none">
                  <Globe className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                  <span>{UI_LANG_OPTIONS.find((o) => o.code === uiLang)?.short || 'EN'}</span>
                  <span className="hidden sm:inline font-semibold text-slate-600">
                    · {UI_LANG_OPTIONS.find((o) => o.code === uiLang)?.label || 'English'}
                  </span>
                </span>
                <select
                  aria-label="App language"
                  title="App language"
                  value={uiLang}
                  onChange={(e) => setUiLang(e.target.value as UiLang)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                >
                  {UI_LANG_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.short} · {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setTheme((cur) => (cur === 'dark' ? 'light' : 'dark'))}
                aria-label={theme === 'dark' ? t.lightMode : t.darkMode}
                title={theme === 'dark' ? t.lightMode : t.darkMode}
                className="inline-flex h-[32px] w-[32px] sm:h-[36px] sm:w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-700" />
                ) : (
                  <Moon className="h-4 w-4 text-indigo-700" />
                )}
              </button>
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="inline-flex min-h-[32px] sm:min-h-[36px] items-center gap-1 rounded-lg bg-blue-700 px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <Camera className="h-3.5 w-3.5 shrink-0" />
                {t.photoBtn}
              </button>
            </div>
          </div>
        </header>
        )}

        {/* Main Viewport — full-bleed book page on read; zero outer scroll on scan & library */}
        <main
          className={`flex-1 min-h-0 overflow-x-hidden ${
            activeTab === 'read'
              ? 'overflow-y-auto px-0 py-0 sm:px-5 sm:py-3 flex flex-col'
              : 'overflow-hidden flex flex-col px-2 sm:px-5 py-1.5 sm:py-3'
          }`}
        >
          <div
            className={`mx-auto w-full min-w-0 ${
              activeTab === 'read'
                ? 'max-w-6xl flex-1 flex flex-col'
                : 'max-w-6xl flex flex-1 min-h-0 flex-col gap-1.5 sm:gap-2.5'
            }`}
          >
            {/* Single-Row Compact Language & Connection Mode Bar (hidden while reading book page) */}
            {activeTab !== 'read' && (
            <div
              className="shrink-0 flex items-center gap-1 sm:gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1 sm:px-3 sm:py-1.5 w-full min-w-0"
            >
              {/* Mobile 1-tap Mode Pill (cycles ऑटो -> ऑनलाइन -> ऑफ़लाइन) */}
              <button
                type="button"
                onClick={() =>
                  setConnectionMode((m) =>
                    m === 'auto' ? 'online' : m === 'online' ? 'offline' : 'auto'
                  )
                }
                aria-label={
                  uiLang === 'en'
                    ? 'Switch internet mode'
                    : uiLang === 'gu'
                      ? 'ઇન્ટરનેટ મોડ બદલો'
                      : 'इंटरनेट मोड बदलें'
                }
                title={
                  uiLang === 'en'
                    ? 'Auto / Online / Offline'
                    : uiLang === 'gu'
                      ? 'ઓટો / ઓનલાઇન / ઓફલાઇન'
                      : 'ऑटो / ऑनलाइन / ऑफ़लाइन बदलें'
                }
                className={`sm:hidden inline-flex h-7 items-center gap-1 rounded-lg border px-1.5 text-[10px] font-bold shrink-0 whitespace-nowrap ${
                  effectiveOnline
                    ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {effectiveOnline ? (
                  <Globe className="h-3 w-3 shrink-0" />
                ) : (
                  <WifiOff className="h-3 w-3 shrink-0" />
                )}
                {connectionMode === 'offline'
                  ? t.modeShortOff
                  : connectionMode === 'online'
                    ? t.modeShortOn
                    : isOnline
                      ? t.modeShortAuto
                      : t.modeShortOff}
              </button>

              {/* Desktop Mode Label */}
              <div className="hidden sm:flex items-center gap-1.5 min-w-0">
                {effectiveOnline ? (
                  <Globe className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                )}
                <span className="truncate text-xs font-semibold text-slate-800">
                  {connectionMode === 'offline'
                    ? t.modeStatusOffline
                    : isOnline
                      ? t.modeStatusOnline
                      : t.modeStatusNoNet}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1 flex-1 min-w-0 sm:flex sm:flex-none sm:items-center sm:ml-auto sm:gap-2">
                <label className="flex items-center gap-1 text-[10px] sm:text-xs font-semibold text-slate-600 min-w-0">
                  <span className="hidden sm:inline whitespace-nowrap shrink-0">{t.textLabel}</span>
                  <select
                    aria-label={t.textLabel}
                    value={sourceSelection}
                    onChange={(e) => {
                      const next = e.target.value as SourceLangSelection;
                      handleChangeSourceSelection(next);
                    }}
                    className="h-7 w-full min-w-0 sm:w-auto sm:max-w-[155px] rounded-lg border border-blue-200 bg-blue-50/70 px-1.5 sm:px-2 text-[10px] sm:text-xs font-semibold text-blue-900 focus:border-blue-700 focus:bg-white focus:outline-none"
                  >
                    <option value="auto">{t.autoOptionPrefix}</option>
                    <optgroup label={`${primarySourceLangs.length}`}>
                      {primarySourceLangs.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {uiLang === 'en' ? lang.nativeName : `${lang.labelHi} (${lang.nativeName})`}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={`${worldSourceLangs.length}`}>
                      {worldSourceLangs.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {uiLang === 'en' ? lang.nativeName : `${lang.labelHi} (${lang.nativeName})`}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>

                <label className="flex items-center gap-1 text-[10px] sm:text-xs font-semibold text-slate-600 min-w-0">
                  <span className="hidden sm:inline whitespace-nowrap shrink-0">{t.meaningLabel}</span>
                  <select
                    aria-label={t.meaningLabel}
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value as TargetLangCode)}
                    className="h-7 w-full min-w-0 sm:w-auto sm:max-w-[155px] rounded-lg border border-slate-200 bg-slate-50 px-1.5 sm:px-2 text-[10px] sm:text-xs font-semibold text-slate-800 focus:border-blue-700 focus:bg-white focus:outline-none"
                  >
                    <optgroup label="Indian (14)">
                      {INDIAN_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {uiLang === 'en'
                            ? lang.nativeName
                            : `${lang.labelHi}${lang.nativeName !== lang.labelHi ? ` (${lang.nativeName})` : ''}`}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="World (15)">
                      {WORLD_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {uiLang === 'en' ? lang.nativeName : `${lang.labelHi} (${lang.nativeName})`}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>

                <div className="hidden sm:grid grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5 shrink-0">
                  {[
                    { id: 'auto' as ConnectionMode, label: t.modeAuto },
                    { id: 'online' as ConnectionMode, label: t.modeOnline },
                    { id: 'offline' as ConnectionMode, label: t.modeOffline },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setConnectionMode(opt.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                        connectionMode === opt.id
                          ? 'bg-white text-blue-800 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            )}

            {activeTab === 'scan' && (() => {
              const lastRead = loadLastReadBookmark();
              const validBook =
                lastRead?.bookId && lastRead?.chapterId
                  ? books.find(
                      (b) =>
                        b.id === lastRead.bookId &&
                        b.chapters.some((c) => c.id === lastRead.chapterId)
                    )
                  : null;
              return (
                <>
                  {lastRead && validBook && lastRead.bookId && lastRead.chapterId && (
                    <button
                      type="button"
                      onClick={() => handleOpenBookChapter(lastRead.bookId!, lastRead.chapterId!)}
                      className="shrink-0 flex w-full items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-left hover:bg-indigo-100 transition-colors"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <BookOpen className="h-3.5 w-3.5 shrink-0 text-indigo-700" />
                        <span className="truncate text-[11px] font-semibold text-indigo-950">
                          {uiLang === 'en'
                            ? 'Continue:'
                            : uiLang === 'gu'
                              ? 'ચાલુ રાખો:'
                              : 'जारी रखें:'}{' '}
                          {lastRead.title}
                        </span>
                      </span>
                      <span className="shrink-0 text-[10px] font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                        {uiLang === 'en' ? 'Pg' : uiLang === 'gu' ? 'પૃ.' : 'पेज'}{' '}
                        {lastRead.pageIndex + 1}/{lastRead.totalPages}
                      </span>
                    </button>
                  )}
                  <PhotoScannerWorkspace
                    onOpenCamera={() => setCameraOpen(true)}
                    selectedImage={selectedImage}
                    pendingAutoScan={pendingAutoScan}
                    onClearPendingAutoScan={() => setPendingAutoScan(false)}
                    onImageSelected={(img, autoScan = false) => {
                      setSelectedImage(img);
                      setPendingAutoScan(Boolean(img && autoScan));
                    }}
                    targetLang={targetLang}
                    sourceSelection={sourceSelection}
                    onSelectSourceLang={handleChangeSourceSelection}
                    preferOnline={effectiveOnline}
                    onChapterReady={handleChapterReady}
                    onOpenBooks={() => setActiveTab('library')}
                  />
                </>
              );
            })()}

            {activeTab === 'read' && (
              <ChapterReader
                key={
                  activeBookRef ? `${activeBookRef.bookId}:${activeBookRef.chapterId}` : 'single'
                }
                title={currentTitle}
                rawText={currentText}
                sourceImage={currentSourceImage}
                preferOnline={effectiveOnline}
                connectionMode={connectionMode}
                onChangeConnectionMode={setConnectionMode}
                targetLang={targetLang}
                onChangeTargetLang={setTargetLang}
                sourceLang={activeSourceLang}
                sourceNotice={sourceNotice}
                bookContext={readerBookContext}
                onChangeSourceLang={(lang) => {
                  setActiveSourceLang(lang);
                  setSourceNotice(null);
                  if (activeBookRef) {
                    updateBookChapter(activeBookRef.bookId, activeBookRef.chapterId, {
                      sourceLang: lang,
                    });
                  }
                }}
                onUpdateText={(t, txt) => {
                  const langOverride = detectScriptOverride(txt, activeSourceLang);
                  const nextLang = langOverride || activeSourceLang;
                  setCurrentTitle(t);
                  setCurrentText(txt);
                  if (langOverride) {
                    setActiveSourceLang(langOverride);
                  }
                  if (activeBookRef) {
                    updateBookChapter(activeBookRef.bookId, activeBookRef.chapterId, {
                      title: t,
                      rawText: txt,
                      sourceLang: nextLang,
                    });
                  }
                }}
                onSaveChapter={(t, txt) =>
                  saveChapter({ title: t, rawText: txt, source: 'text', sourceLang: activeSourceLang })
                }
                onBackToScan={() => setActiveTab('scan')}
                isWordSaved={isWordSaved}
                onToggleSaveWord={toggleSaveWord}
              />
            )}

            {activeTab === 'library' && (
              <LibraryAndVocab
                chapters={chapters}
                savedWords={savedWords}
                books={books}
                booksLoaded={booksLoaded}
                selectedBookId={selectedBookId}
                onSelectBookId={setSelectedBookId}
                onCreateBook={createBook}
                onUpdateBookMeta={updateBookMeta}
                onDeleteBook={(bookId) => {
                  deleteBook(bookId);
                  if (activeBookRef?.bookId === bookId) setActiveBookRef(null);
                  if (selectedBookId === bookId) setSelectedBookId(null);
                }}
                onAddChaptersToBook={addChaptersToBook}
                onUpdateBookChapter={updateBookChapter}
                onDeleteBookChapter={(bookId, chapterId) => {
                  deleteBookChapter(bookId, chapterId);
                  if (
                    activeBookRef?.bookId === bookId &&
                    activeBookRef.chapterId === chapterId
                  ) {
                    setActiveBookRef(null);
                  }
                }}
                onMoveBookChapter={moveBookChapter}
                onToggleBookChapterCompleted={toggleBookChapterCompleted}
                onOpenBookChapter={handleOpenBookChapter}
                preferOnline={effectiveOnline}
                targetLang={targetLang}
                onOpenChapter={handleOpenSavedChapter}
                onReadFreeLibraryText={(title, rawText, sourceLang) => {
                  handleChapterReady(title, rawText, 'text', sourceLang);
                }}
                onDeleteChapter={deleteChapter}
                onRemoveWord={(item) => toggleSaveWord(item)}
                onExportBackup={handleExportFullBackup}
                onImportBackup={handleImportFullBackup}
              />
            )}
          </div>
        </main>

        {/* Compact Docked Bottom Navigation Bar + Thin About Strip */}
        <nav className="shrink-0 overflow-hidden border-t border-slate-200 bg-white">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-3">
            <button
              type="button"
              onClick={() => setActiveTab('scan')}
              className={`flex min-h-[44px] sm:min-h-[48px] flex-col items-center justify-center gap-0.5 py-1 text-[10px] sm:text-xs font-medium transition-colors ${
                activeTab === 'scan' ? 'text-blue-700 font-bold' : 'text-slate-600'
              }`}
            >
              <Camera className="h-[18px] w-[18px]" />
              <span className="whitespace-nowrap">{t.navScan}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('read')}
              className={`flex min-h-[44px] sm:min-h-[48px] flex-col items-center justify-center gap-0.5 py-1 text-[10px] sm:text-xs font-medium transition-colors ${
                activeTab === 'read' ? 'text-blue-700 font-bold' : 'text-slate-600'
              }`}
            >
              <BookOpen className="h-[18px] w-[18px]" />
              <span className="whitespace-nowrap">{t.navRead}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`flex min-h-[44px] sm:min-h-[48px] flex-col items-center justify-center gap-0.5 py-1 text-[10px] sm:text-xs font-medium transition-colors ${
                activeTab === 'library' ? 'text-blue-700 font-bold' : 'text-slate-600'
              }`}
            >
              <Library className="h-[18px] w-[18px]" />
              <span className="whitespace-nowrap">{t.navBooks}</span>
            </button>
          </div>

          {activeTab !== 'read' && (
          <div className="border-t border-slate-100 bg-slate-50">
            <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3 py-1 text-[10px] leading-tight text-slate-600">
              <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                <span className="shrink-0 font-bold text-slate-700">{ABOUT_FIRM_NAME}</span>
                <span className="shrink-0 text-slate-400">·</span>
                <a
                  href={`mailto:${ABOUT_EMAIL}`}
                  className="min-w-0 truncate font-medium text-blue-700 hover:underline"
                >
                  {ABOUT_EMAIL}
                </a>
              </div>
              <button
                type="button"
                onClick={() => setAboutOpen(true)}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold text-blue-700 hover:underline"
              >
                <Info className="h-3 w-3" />
                <span>{t.aboutBtn}</span>
              </button>
            </div>
          </div>
          )}
        </nav>
      </div>

      {/* Live Camera Modal */}
      <CameraCaptureModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => {
          setSelectedImage(dataUrl);
          setPendingAutoScan(true);
          setActiveTab('scan');
        }}
      />

      {/* About & Contact Modal */}
      <AboutModal isOpen={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
