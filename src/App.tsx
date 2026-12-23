import React, { useEffect, useState } from 'react';
import { BookOpen, Camera, FileCode2, Globe, Library, WifiOff } from 'lucide-react';
import { CameraCaptureModal } from './components/CameraCaptureModal';
import { ChapterReader } from './components/ChapterReader';
import { LibraryAndVocab } from './components/LibraryAndVocab';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PhotoScannerWorkspace } from './components/PhotoScannerWorkspace';
import { SAMPLE_CHAPTERS } from './data/samples';
import { SavedChapter, useLocalLibrary } from './hooks/useLocalLibrary';
import { useOnlineStatus } from './hooks/useOnlineStatus';

type ActiveTab = 'scan' | 'read' | 'library';
type ConnectionMode = 'auto' | 'online' | 'offline';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scan');
  const [cameraOpen, setCameraOpen] = useState(false);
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
  } = useLocalLibrary();

  const handleChapterReady = (
    title: string,
    rawText: string,
    source: 'camera' | 'upload' | 'text' | 'sample'
  ) => {
    setCurrentTitle(title);
    setCurrentText(rawText);
    setCurrentSourceImage(source === 'camera' || source === 'upload' ? selectedImage : null);
    if (source === 'camera' || source === 'upload') {
      saveChapter({ title, rawText, source });
    }
    setActiveTab('read');
  };

  const handleOpenSavedChapter = (chap: SavedChapter) => {
    setCurrentTitle(chap.title);
    setCurrentText(chap.rawText);
    setCurrentSourceImage(null);
    setActiveTab('read');
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-200/90 sm:bg-slate-50 flex items-center justify-center sm:items-stretch sm:justify-stretch p-1.5 sm:p-0">
      {/* 4-Sided Mobile Frame on Phone (<640px); Edge-to-Edge Full App on Tablet & Laptop */}
      <div className="relative flex h-[calc(100dvh-12px)] sm:h-[100dvh] w-full max-w-[440px] sm:max-w-none flex-col overflow-hidden rounded-[26px] sm:rounded-none border-[5px] sm:border-0 border-slate-900 bg-slate-50 shadow-2xl sm:shadow-none ring-1 sm:ring-0 ring-slate-950/20">
        {/* Top Bar */}
        <header className="shrink-0 border-b border-slate-200 bg-white">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3.5 sm:px-6 py-3">
            <button
              type="button"
              onClick={() => setActiveTab('scan')}
              className="font-display text-base sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
            >
              PadhoGuide
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!(
                typeof window !== 'undefined' &&
                (window as unknown as { __SINGLE_FILE_HTML__?: boolean }).__SINGLE_FILE_HTML__
              ) && (
                <a
                  href="./PadhoGuide.html"
                  download="PadhoGuide.html"
                  title="सिंगल ऑफ़लाइन HTML फ़ाइल डाउनलोड करें"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                  HTML
                </a>
              )}
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-blue-700 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <Camera className="h-4 w-4 shrink-0" />
                फ़ोटो
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable App Viewport */}
        <main className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-3 sm:py-4">
          <div className="mx-auto w-full max-w-6xl">
            {/* Auto / Online / Offline Quick Toggle Strip */}
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3.5 py-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                {effectiveOnline ? (
                  <Globe className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                )}
                <span className="truncate text-[11px] sm:text-xs font-semibold text-slate-800">
                  {connectionMode === 'offline'
                    ? 'ऑफ़लाइन मोड'
                    : isOnline
                      ? 'ऑनलाइन सक्रिय'
                      : 'नेट बंद — ऑफ़लाइन चालू'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5 shrink-0">
                {[
                  { id: 'auto' as ConnectionMode, label: 'ऑटो' },
                  { id: 'online' as ConnectionMode, label: 'ऑनलाइन' },
                  { id: 'offline' as ConnectionMode, label: 'ऑफ़लाइन' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConnectionMode(opt.id)}
                    className={`rounded-md px-2 sm:px-3 py-1 text-[10px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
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

            {activeTab === 'scan' && (
              <PhotoScannerWorkspace
                onOpenCamera={() => setCameraOpen(true)}
                selectedImage={selectedImage}
                pendingAutoScan={pendingAutoScan}
                onClearPendingAutoScan={() => setPendingAutoScan(false)}
                onImageSelected={(img, autoScan = false) => {
                  setSelectedImage(img);
                  setPendingAutoScan(Boolean(img && autoScan));
                }}
                onChapterReady={handleChapterReady}
              />
            )}

            {activeTab === 'read' && (
              <ChapterReader
                title={currentTitle}
                rawText={currentText}
                sourceImage={currentSourceImage}
                preferOnline={effectiveOnline}
                onUpdateText={(t, txt) => {
                  setCurrentTitle(t);
                  setCurrentText(txt);
                }}
                onSaveChapter={(t, txt) => saveChapter({ title: t, rawText: txt, source: 'text' })}
                onBackToScan={() => setActiveTab('scan')}
                isWordSaved={isWordSaved}
                onToggleSaveWord={toggleSaveWord}
              />
            )}

            {activeTab === 'library' && (
              <LibraryAndVocab
                chapters={chapters}
                savedWords={savedWords}
                preferOnline={effectiveOnline}
                onOpenChapter={handleOpenSavedChapter}
                onDeleteChapter={deleteChapter}
                onRemoveWord={(item) => toggleSaveWord(item)}
              />
            )}
          </div>
        </main>

        {/* Docked Bottom Navigation Bar */}
        <nav className="shrink-0 border-t border-slate-200 bg-white">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-3">
            <button
              type="button"
              onClick={() => setActiveTab('scan')}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] sm:text-xs font-medium transition-colors ${
                activeTab === 'scan' ? 'text-blue-700 font-semibold' : 'text-slate-600'
              }`}
            >
              <Camera className="h-5 w-5" />
              <span className="whitespace-nowrap">फ़ोटो / स्कैन</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('read')}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] sm:text-xs font-medium transition-colors ${
                activeTab === 'read' ? 'text-blue-700 font-semibold' : 'text-slate-600'
              }`}
            >
              <BookOpen className="h-5 w-5" />
              <span className="whitespace-nowrap">पढ़ें और सुनें</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] sm:text-xs font-medium transition-colors ${
                activeTab === 'library' ? 'text-blue-700 font-semibold' : 'text-slate-600'
              }`}
            >
              <Library className="h-5 w-5" />
              <span className="whitespace-nowrap">मेरे पाठ</span>
            </button>
          </div>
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
    </div>
  );
}
