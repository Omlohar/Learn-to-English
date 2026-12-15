import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  Edit3,
  ListChecks,
  Pause,
  Play,
  Save,
  Volume2,
  X,
} from 'lucide-react';
import { splitIntoParagraphs, splitIntoReadableLines } from '../engine/ocr';
import {
  TranslatedLine,
  TranslatedParagraph,
  WordToken,
  translateLineToHindi,
  translateParagraphToHindi,
} from '../engine/translator';
import { useOfflineSpeech } from '../hooks/useOfflineSpeech';

interface ChapterReaderProps {
  title: string;
  rawText: string;
  onUpdateText: (newTitle: string, newText: string) => void;
  onSaveChapter: (title: string, rawText: string) => void;
  onBackToScan: () => void;
  isWordSaved: (word: string) => boolean;
  onToggleSaveWord: (item: { word: string; pron: string; hindi: string }) => void;
}

type ReaderPane = 'all' | 'english' | 'pron' | 'hindi';

export const ChapterReader: React.FC<ChapterReaderProps> = ({
  title,
  rawText,
  onUpdateText,
  onSaveChapter,
  onBackToScan,
  isWordSaved,
  onToggleSaveWord,
}) => {
  const [activePane, setActivePane] = useState<ReaderPane>('all');
  const [showLineMode, setShowLineMode] = useState(false);
  const [showWordsDrawer, setShowWordsDrawer] = useState(false);
  const [selectedWord, setSelectedWord] = useState<WordToken | null>(null);
  const [selectedWordLoc, setSelectedWordLoc] = useState<{
    blockIndex: number;
    charOffset: number;
  } | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftText, setDraftText] = useState(rawText);
  const [justSaved, setJustSaved] = useState(false);
  const activeSentenceRef = useRef<HTMLSpanElement | null>(null);

  const {
    isSupported: speechSupported,
    isSpeakingAll,
    isPaused,
    startMarker,
    activeLineIndex,
    activeSentenceRange,
    activeWordCharIndex,
    autoStopLines,
    setAutoStopLines,
    rate,
    setRate,
    speakWord,
    speakLine,
    playChapter,
    playFrom,
    pause,
    resume,
    stop,
  } = useOfflineSpeech();

  const paragraphs: TranslatedParagraph[] = useMemo(() => {
    const blocks = splitIntoParagraphs(rawText);
    return blocks.map((block, idx) => translateParagraphToHindi(block, idx));
  }, [rawText]);

  const lines: TranslatedLine[] = useMemo(() => {
    const rawLines = splitIntoReadableLines(rawText);
    return rawLines.map((line, idx) => translateLineToHindi(line, idx));
  }, [rawText]);

  const uniqueWords = useMemo(() => {
    const seen = new Set<string>();
    const list: WordToken[] = [];
    for (const para of paragraphs) {
      for (const w of para.words) {
        if (!w.clean || seen.has(w.clean)) continue;
        seen.add(w.clean);
        list.push(w);
      }
    }
    return list;
  }, [paragraphs]);

  const currentSpeechBlocks = useMemo(
    () => (!showLineMode ? paragraphs.map((p) => p.english) : lines.map((l) => l.english)),
    [lines, paragraphs, showLineMode]
  );

  // Smoothly scroll the currently highlighted sentence into view as reading moves line by line
  useEffect(() => {
    if (activeSentenceRange && activeSentenceRef.current) {
      activeSentenceRef.current.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [activeSentenceRange]);

  const handlePlayFullPage = () => {
    playChapter(currentSpeechBlocks);
  };

  const handleResumeHere = () => {
    resume(currentSpeechBlocks);
  };

  const handleWordClick = (
    word: WordToken,
    loc?: { blockIndex: number; charOffset: number }
  ) => {
    setSelectedWord(word);
    setSelectedWordLoc(loc ?? null);
    if (word.clean) {
      speakWord(word.clean);
    }
  };

  const handleSaveEdits = () => {
    onUpdateText(draftTitle.trim() || title, draftText.trim() || rawText);
    setIsEditing(false);
  };

  const handleSaveToLibrary = () => {
    onSaveChapter(title, rawText);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2200);
  };

  // Helper to get character offsets of each sentence & word inside paragraph
  const getSentenceWordOffsets = (para: TranslatedParagraph) => {
    let sentCursor = 0;
    return para.sentences.map((sent) => {
      const sIdx = para.english.indexOf(sent.english, sentCursor);
      const sentStart = sIdx !== -1 ? sIdx : sentCursor;
      const sentEnd = sentStart + sent.english.length;
      sentCursor = sentEnd;

      let wCursor = sentStart;
      const wordOffsets = sent.words.map((w) => {
        const wIdx = para.english.indexOf(w.raw, wCursor);
        if (wIdx !== -1) {
          const range = { start: wIdx, end: wIdx + w.raw.length };
          wCursor = range.end;
          return range;
        }
        return { start: -1, end: -1 };
      });

      return { sentStart, sentEnd, wordOffsets };
    });
  };

  return (
    <div className="space-y-2.5 pb-12">
      {/* Compact Mobile Top Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                stop();
                onBackToScan();
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
              aria-label="वापस जाएँ"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="font-display truncate text-sm font-bold text-slate-900">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDraftTitle(title);
                setDraftText(rawText);
                setIsEditing((v) => !v);
              }}
              aria-label="सुधारें"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleSaveToLibrary}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {justSaved ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              सेव
            </button>
          </div>
        </div>

        {/* Audio & Pause/Resume/Restart Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          {speechSupported && (
            <div className="flex flex-wrap items-center gap-1.5">
              {isSpeakingAll ? (
                <>
                  <button
                    type="button"
                    onClick={pause}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 whitespace-nowrap"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    यहीं रोकें
                  </button>
                  <button
                    type="button"
                    onClick={stop}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    बंद करें
                  </button>
                </>
              ) : isPaused ? (
                <>
                  <button
                    type="button"
                    onClick={handleResumeHere}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    यहीं से आगे सुनें
                  </button>
                  <button
                    type="button"
                    onClick={handlePlayFullPage}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-blue-700 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                  >
                    पूरा पेज शुरू से
                  </button>
                  <button
                    type="button"
                    onClick={stop}
                    aria-label="रीसेट करें"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handlePlayFullPage}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  पूरा पेज सुनें
                </button>
              )}
            </div>
          )}

          {speechSupported && (
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
              {[
                { label: 'धीरे', val: 0.65 },
                { label: 'सामान्य', val: 0.85 },
                { label: 'तेज़', val: 1.05 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setRate(opt.val)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${
                    Math.abs(rate - opt.val) < 0.08
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Auto-Stop Line Limit + Tools Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
          {speechSupported && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <span className="px-1.5 text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                रुकें:
              </span>
              {[
                { label: 'पूरा पेज', val: null },
                { label: '5 लाइन', val: 5 },
                { label: '10 लाइन', val: 10 },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  onClick={() => setAutoStopLines(opt.val)}
                  className={`rounded-md px-2 py-1 text-[10px] font-semibold whitespace-nowrap ${
                    autoStopLines === opt.val
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowWordsDrawer((v) => !v)}
              className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold whitespace-nowrap ${
                showWordsDrawer
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              शब्द ({uniqueWords.length})
            </button>
            <button
              type="button"
              onClick={() => {
                stop();
                setShowLineMode((v) => !v);
              }}
              className={`inline-flex min-h-[30px] items-center rounded-lg border px-2 text-[11px] font-semibold whitespace-nowrap ${
                showLineMode
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {showLineMode ? 'एक साथ' : 'लाइन से'}
            </button>
          </div>
        </div>

        {/* Colored Dot Legend when Reading or Paused */}
        {(isSpeakingAll || isPaused || startMarker) && (
          <div
            className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
              isPaused
                ? 'bg-rose-50 text-rose-900 border border-rose-200'
                : 'bg-blue-50 text-blue-900 border border-blue-200'
            }`}
          >
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${
                isPaused ? 'bg-rose-600' : 'bg-emerald-600'
              }`}
            />
            <span>
              {isPaused
                ? 'लाल डॉट वाली जगह पर पढ़ना रोका गया है — "यहीं से आगे सुनें" दबाकर वहीं से शुरू करें।'
                : 'हरा डॉट बताता है कि पढ़ना कहाँ से शुरू हुआ है और नीली लाइन साथ-साथ चल रही है।'}
            </span>
          </div>
        )}

        {/* Inline Edit Drawer */}
        {isEditing && (
          <div className="space-y-2 border-t border-slate-100 pt-2.5">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            />
            <textarea
              rows={4}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
              >
                रद्द करें
              </button>
              <button
                type="button"
                onClick={handleSaveEdits}
                className="min-h-[34px] rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white"
              >
                लागू करें
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Compact Selected Word Bar */}
      {selectedWord && selectedWord.clean && (
        <section className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-2">
          <div className="min-w-0 flex-1 text-xs">
            <span className="font-bold text-slate-900">{selectedWord.clean}</span>
            <span className="mx-1.5 text-slate-400">·</span>
            <span className="font-semibold text-blue-800">{selectedWord.pron}</span>
            <span className="mx-1.5 text-slate-400">·</span>
            <span className="font-semibold text-emerald-800">{selectedWord.hindi}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {speechSupported && selectedWordLoc && (
              <button
                type="button"
                onClick={() =>
                  playFrom(
                    currentSpeechBlocks,
                    selectedWordLoc.blockIndex,
                    selectedWordLoc.charOffset
                  )
                }
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
              >
                <Play className="h-3 w-3" />
                यहीं से आगे
              </button>
            )}
            {speechSupported && (
              <button
                type="button"
                onClick={() => speakWord(selectedWord.clean)}
                aria-label="सुनें"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white"
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onToggleSaveWord({
                  word: selectedWord.clean,
                  pron: selectedWord.pron,
                  hindi: selectedWord.hindi,
                })
              }
              aria-label="शब्द सहेजें"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                isWordSaved(selectedWord.clean)
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {isWordSaved(selectedWord.clean) ? (
                <BookmarkCheck className="h-3.5 w-3.5" />
              ) : (
                <Bookmark className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSelectedWord(null)}
              aria-label="बंद करें"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Optional Vocabulary Drawer */}
      {showWordsDrawer && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-700">शब्द-अर्थ (सुनने के लिए टैप करें)</h2>
            <button
              type="button"
              onClick={() => setShowWordsDrawer(false)}
              className="text-xs text-slate-500"
            >
              बंद करें
            </button>
          </div>
          <div className="grid max-h-[190px] grid-cols-2 gap-1.5 overflow-y-auto">
            {uniqueWords.map((token) => (
              <button
                key={`all-w-${token.clean}`}
                type="button"
                onClick={() => handleWordClick(token)}
                className="flex flex-col items-start rounded-lg border border-slate-200 bg-slate-50 p-2 text-left hover:border-blue-300"
              >
                <span className="text-xs font-bold text-slate-900 truncate w-full">{token.clean}</span>
                <span className="text-[11px] font-medium text-blue-700 truncate w-full">{token.pron}</span>
                <span className="text-[11px] text-slate-700 truncate w-full">{token.hindi}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* DEFAULT: WHOLE PARAGRAPH MOBILE READER WITH MOVING COLORED LINE & DOT MARKER */}
      {!showLineMode && (
        <>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-200/80 p-1">
            {[
              { id: 'all', label: 'तीनों साथ' },
              { id: 'english', label: 'इंग्लिश' },
              { id: 'pron', label: 'कैसे पढ़ें' },
              { id: 'hindi', label: 'हिंदी अर्थ' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivePane(tab.id as ReaderPane)}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  activePane === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3.5">
            {(activePane === 'all' || activePane === 'english') && (
              <div>
                <h2 className="text-[11px] font-semibold text-slate-500">
                  1. इंग्लिश पाठ (शब्द पर टैप करें)
                </h2>
                <div className="mt-1.5 space-y-2.5">
                  {paragraphs.map((para, pIdx) => {
                    const sentenceMeta = getSentenceWordOffsets(para);

                    return (
                      <p key={para.id} className="text-[15px] leading-[1.85] text-slate-900">
                        {para.sentences.map((sent, sIdx) => {
                          const meta = sentenceMeta[sIdx];
                          const isActiveSentence =
                            activeSentenceRange?.blockIndex === pIdx &&
                            activeSentenceRange?.sentenceIndex === sIdx;
                          const isMarkerInSentence =
                            startMarker?.blockIndex === pIdx &&
                            startMarker?.sentenceIndex === sIdx;

                          return (
                            <span
                              key={sent.id}
                              ref={isActiveSentence ? activeSentenceRef : undefined}
                              className={`rounded-md transition-colors box-decoration-clone ${
                                isActiveSentence
                                  ? isPaused
                                    ? 'bg-rose-100/90 text-rose-950 px-1 py-0.5'
                                    : 'bg-blue-100/95 text-blue-950 px-1 py-0.5'
                                  : ''
                              }`}
                            >
                              {sent.words.map((token, wIdx) => {
                                const off = meta.wordOffsets[wIdx];
                                const isSpokenWord =
                                  isActiveSentence &&
                                  activeWordCharIndex !== null &&
                                  off.start !== -1 &&
                                  activeWordCharIndex >= off.start &&
                                  activeWordCharIndex < off.end;

                                // Show colored dot exactly at the start/paused word (never drop if offset lands on whitespace)
                                const prevEnd =
                                  wIdx === 0
                                    ? meta.sentStart
                                    : meta.wordOffsets[wIdx - 1].end !== -1
                                      ? meta.wordOffsets[wIdx - 1].end
                                      : meta.sentStart;
                                const isLastWord = wIdx === sent.words.length - 1;
                                const showDotHere =
                                  isMarkerInSentence &&
                                  startMarker &&
                                  ((off.start !== -1 &&
                                    startMarker.charOffset >= prevEnd &&
                                    startMarker.charOffset < off.end) ||
                                    (wIdx === 0 && startMarker.charOffset <= meta.sentStart) ||
                                    (isLastWord && off.end !== -1 && startMarker.charOffset >= off.end));

                                const isWordSelected =
                                  selectedWord?.clean && selectedWord.clean === token.clean;

                                return (
                                  <React.Fragment key={`${sent.id}-w-${wIdx}`}>
                                    {showDotHere && (
                                      <span
                                        title={
                                          isPaused
                                            ? 'यहाँ रोका गया है — यहीं से आगे सुनें'
                                            : 'यहाँ से पढ़ना शुरू किया है'
                                        }
                                        className={`inline-block align-middle mr-1 h-2.5 w-2.5 rounded-full ring-2 ${
                                          isPaused
                                            ? 'bg-rose-600 ring-rose-300'
                                            : 'bg-emerald-600 ring-emerald-300'
                                        }`}
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleWordClick(token, {
                                          blockIndex: pIdx,
                                          charOffset: Math.max(0, off.start),
                                        })
                                      }
                                      className={`inline rounded px-0.5 font-medium transition-colors ${
                                        isWordSelected
                                          ? 'bg-blue-700 text-white'
                                          : isSpokenWord
                                            ? 'bg-amber-300 text-slate-950 font-semibold'
                                            : 'hover:bg-blue-200/60'
                                      }`}
                                    >
                                      {token.raw}
                                    </button>{' '}
                                  </React.Fragment>
                                );
                              })}
                            </span>
                          );
                        })}
                      </p>
                    );
                  })}
                </div>
              </div>
            )}

            {(activePane === 'all' || activePane === 'pron') && (
              <div className={activePane === 'all' ? 'border-t border-slate-100 pt-3' : ''}>
                <h2 className="text-[11px] font-semibold text-blue-700">
                  2. कैसे पढ़ते हैं (हिंदी उच्चारण)
                </h2>
                <div className="mt-1.5 space-y-2">
                  {paragraphs.map((para, pIdx) => (
                    <p
                      key={`${para.id}-pron`}
                      className="text-[15px] font-medium leading-[1.85] text-blue-950"
                    >
                      {para.sentences.map((sent, sIdx) => {
                        const isActiveSentence =
                          activeSentenceRange?.blockIndex === pIdx &&
                          activeSentenceRange?.sentenceIndex === sIdx;
                        const isMarkerHere =
                          startMarker?.blockIndex === pIdx && startMarker?.sentenceIndex === sIdx;

                        return (
                          <span
                            key={`${sent.id}-pron`}
                            className={`rounded-md transition-colors box-decoration-clone ${
                              isActiveSentence
                                ? isPaused
                                  ? 'bg-rose-100/80 text-rose-950 px-1 py-0.5'
                                  : 'bg-blue-100/90 text-blue-950 px-1 py-0.5'
                                : ''
                            }`}
                          >
                            {isMarkerHere && (
                              <span
                                className={`inline-block align-middle mr-1 h-2 w-2 rounded-full ${
                                  isPaused ? 'bg-rose-600' : 'bg-emerald-600'
                                }`}
                              />
                            )}
                            {sent.pronunciation}{' '}
                          </span>
                        );
                      })}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {(activePane === 'all' || activePane === 'hindi') && (
              <div className={activePane === 'all' ? 'border-t border-slate-100 pt-3' : ''}>
                <h2 className="text-[11px] font-semibold text-emerald-700">
                  3. हिंदी अनुवाद
                </h2>
                <div className="mt-1.5 space-y-2">
                  {paragraphs.map((para, pIdx) => (
                    <p
                      key={`${para.id}-hi`}
                      className="text-[15px] font-semibold leading-[1.85] text-slate-800"
                    >
                      {para.sentences.map((sent, sIdx) => {
                        const isActiveSentence =
                          activeSentenceRange?.blockIndex === pIdx &&
                          activeSentenceRange?.sentenceIndex === sIdx;
                        const isMarkerHere =
                          startMarker?.blockIndex === pIdx && startMarker?.sentenceIndex === sIdx;

                        return (
                          <span
                            key={`${sent.id}-hi`}
                            className={`rounded-md transition-colors box-decoration-clone ${
                              isActiveSentence
                                ? isPaused
                                  ? 'bg-rose-100/80 text-rose-950 px-1 py-0.5'
                                  : 'bg-emerald-100/90 text-emerald-950 px-1 py-0.5'
                                : ''
                            }`}
                          >
                            {isMarkerHere && (
                              <span
                                className={`inline-block align-middle mr-1 h-2 w-2 rounded-full ${
                                  isPaused ? 'bg-rose-600' : 'bg-emerald-600'
                                }`}
                              />
                            )}
                            {sent.hindi}{' '}
                          </span>
                        );
                      })}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Optional Compact Line-by-Line Mode */}
      {showLineMode && (
        <section className="space-y-2">
          {lines.map((line, index) => {
            const isActive = activeLineIndex === index;
            const isMarkerHere = startMarker?.blockIndex === index;
            return (
              <article
                key={line.id}
                className={`rounded-xl border bg-white p-3 transition-colors ${
                  isActive
                    ? isPaused
                      ? 'border-rose-500 bg-rose-50/70'
                      : 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-1 text-sm font-semibold text-slate-900">
                      {isMarkerHere && (
                        <span
                          className={`inline-block align-middle mr-1 h-2.5 w-2.5 rounded-full ${
                            isPaused ? 'bg-rose-600' : 'bg-emerald-600'
                          }`}
                        />
                      )}
                      <span className="mr-1 font-mono text-[11px] text-slate-400 tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      {line.words.map((token, wIdx) => (
                        <button
                          key={`${line.id}-lw-${wIdx}`}
                          type="button"
                          onClick={() =>
                            handleWordClick(token, { blockIndex: index, charOffset: 0 })
                          }
                          className="rounded px-0.5 hover:bg-blue-100"
                        >
                          {token.raw}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs font-medium text-blue-900">{line.pronunciation}</p>
                    <p className="text-xs font-semibold text-emerald-900">{line.hindi}</p>
                  </div>
                  {speechSupported && (
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => speakLine(line.english, index)}
                        aria-label="यह लाइन सुनें"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-blue-700"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playFrom(
                            lines.map((l) => l.english),
                            index,
                            0
                          )
                        }
                        className="inline-flex h-7 items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200 whitespace-nowrap"
                      >
                        यहीं से
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Floating Bottom Quick Stop/Resume Bar inside Reader so you can pause immediately without scrolling */}
      {speechSupported && (isSpeakingAll || isPaused) && (
        <div className="sticky bottom-1 z-20 flex justify-center pt-1">
          <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white/95 px-2.5 py-1.5 shadow-lg backdrop-blur-xs">
            {isSpeakingAll ? (
              <button
                type="button"
                onClick={pause}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 whitespace-nowrap"
              >
                <Pause className="h-3.5 w-3.5" />
                यहीं रोकें
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleResumeHere}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  यहीं से आगे सुनें
                </button>
                <button
                  type="button"
                  onClick={handlePlayFullPage}
                  className="inline-flex min-h-[34px] items-center rounded-xl border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  शुरू से
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
