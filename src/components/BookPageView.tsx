import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Languages,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Save,
  SlidersHorizontal,
  SpellCheck2,
  Square,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import {
  INDIAN_LANGUAGES,
  SourceLangCode,
  TargetLangCode,
  WORLD_LANGUAGES,
  getSourceLanguage,
  getTargetLanguage,
} from '../engine/languages';
import { splitWordForPractice } from '../engine/phonetics';
import { transliterateDevanagari } from '../engine/scriptTranslit';
import {
  BookFontSize,
  BookLeaf,
  BookPageSegment,
  BookPaperTheme,
  buildBookReadingPages,
  getSavedPageForChapter,
  loadBookFontSize,
  loadBookPaperTheme,
  loadBookShowMeaning,
  saveBookFontSize,
  saveBookPaperTheme,
  saveBookShowMeaning,
  saveLastReadBookmark,
  savePageForChapter,
  spellWordAksharas,
  spellWordLetters,
} from '../engine/spelling';
import { TranslatedParagraph, WordToken } from '../engine/translator';
import { useUiLang } from '../engine/uiLang';
import { ONLINE_HINDI_VOICE_ID } from '../engine/onlineTts';
import { SpeechMode, SentenceRange } from '../hooks/useOfflineSpeech';

interface BookPageViewProps {
  chapterKey: string;
  title: string;
  bookId?: string;
  chapterId?: string;
  bookTitle?: string;
  chapterIndexLabel?: string;
  pageBadgeLabel?: string;
  paragraphs: TranslatedParagraph[];
  sourceLang: SourceLangCode;
  targetLang: TargetLangCode;
  connectionMode?: 'auto' | 'online' | 'offline';
  onChangeConnectionMode?: (mode: 'auto' | 'online' | 'offline') => void;
  onChangeTargetLang?: (lang: TargetLangCode) => void;
  preferOnline: boolean;
  isTranslatingOnline: boolean;
  selectedWord: WordToken | null;
  isLookingUpWord: boolean;
  isSpeakingAll: boolean;
  isPaused: boolean;
  speechSupported: boolean;
  speechMode?: SpeechMode;
  onChangeSpeechMode?: (mode: SpeechMode) => void;
  speechRate?: number;
  onChangeSpeechRate?: (rate: number) => void;
  targetVoices?: SpeechSynthesisVoice[];
  selectedTargetVoice?: string;
  onChangeTargetVoice?: (voiceName: string) => void;
  activeSentenceRange: SentenceRange | null;
  activeWordCharIndex: number | null;
  hasPrevChapter?: boolean;
  hasNextChapter?: boolean;
  isCompleted?: boolean;
  justSaved?: boolean;
  onBack: () => void;
  onEdit: () => void;
  onSaveChapter: () => void;
  onToggleComplete?: () => void;
  onPrevChapter?: () => void;
  onNextChapter?: () => void;
  onWordTap: (
    token: WordToken,
    loc: { blockIndex: number; sentenceIndex: number; charOffset: number }
  ) => void;
  onCloseWord: () => void;
  onSpeakWordSlow: (word: string) => void;
  onSpeakWordParts: (chunks: string[], word: string) => void;
  onSpellWord: (word: string) => void;
  onSpeakWordMeaning: (token: WordToken) => void;
  onPlayPage: (startParaIndex: number, startSentIndex: number, totalSents: number) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onRequestPageTranslation: (sentences: string[]) => void;
  isWordSaved: (word: string, sourceLang?: SourceLangCode) => boolean;
  onToggleSaveWord: (item: {
    word: string;
    pron: string;
    hindi: string;
    sourceLang?: SourceLangCode;
  }) => void;
  onSwitchToStudy: () => void;
}

interface PositionedWord {
  token: WordToken;
  sIdx: number;
  wIdx: number;
  charStart: number;
  charEnd: number;
}

function groupWordsIntoLines(rawText: string, words: PositionedWord[]): PositionedWord[][] {
  if (!rawText.includes('\n')) return [words];
  const rawLines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length <= 1) return [words];

  const grouped: PositionedWord[][] = [];
  let cursor = 0;
  for (const line of rawLines) {
    const lineWords: PositionedWord[] = [];
    let consumed = '';
    while (cursor < words.length) {
      const next = words[cursor];
      const tokenRaw = (next.token.raw || '').trim();
      if (!tokenRaw) {
        cursor += 1;
        continue;
      }
      const nextCompact = (consumed + tokenRaw).replace(/\s+/g, '');
      const lineCompact = line.replace(/\s+/g, '');
      if (lineWords.length > 0 && nextCompact.length > lineCompact.length + 2) {
        break;
      }
      lineWords.push(next);
      consumed = nextCompact;
      cursor += 1;
      if (consumed.length >= lineCompact.length) break;
    }
    if (lineWords.length > 0) grouped.push(lineWords);
  }
  if (cursor < words.length) {
    const rest = words.slice(cursor);
    if (grouped.length > 0) grouped[grouped.length - 1].push(...rest);
    else grouped.push(rest);
  }
  return grouped.length > 0 ? grouped : [words];
}

const FONT_METRICS: Record<
  BookFontSize,
  { px: number; lineMult: number; cls: string; label: string }
> = {
  xxs: { px: 11, lineMult: 1.66, cls: 'text-[11px] leading-[1.66]', label: '11' },
  xs: { px: 12.5, lineMult: 1.72, cls: 'text-[12.5px] leading-[1.72]', label: '12.5' },
  s: { px: 14, lineMult: 1.76, cls: 'text-[14px] leading-[1.76]', label: '14' },
  sm: { px: 15.5, lineMult: 1.82, cls: 'text-[15.5px] leading-[1.82]', label: '15.5' },
  md: { px: 17.5, lineMult: 1.88, cls: 'text-[17.5px] leading-[1.88]', label: '17.5' },
  lg: { px: 19.5, lineMult: 1.94, cls: 'text-[19.5px] leading-[1.94]', label: '19.5' },
  xl: { px: 22, lineMult: 2.0, cls: 'text-[22px] leading-[2.0]', label: '22' },
};
const FONT_ORDER: BookFontSize[] = ['xxs', 'xs', 's', 'sm', 'md', 'lg', 'xl'];

function estimateCharsPerLeaf(
  widthPx: number,
  heightPx: number,
  fontSize: BookFontSize,
  learnMode: boolean,
  isSpread: boolean,
  isDevanagariSource: boolean
): number {
  const leafWidth = isSpread ? widthPx / 2 : widthPx;
  const hPad = leafWidth >= 500 ? 96 : leafWidth >= 380 ? 58 : 44;
  const vReserved = 92; // running header + folio footer + inner paper margins
  const textWidth = Math.max(190, leafWidth - hPad);
  const textHeight = Math.max(240, heightPx - vReserved);

  const metric = FONT_METRICS[fontSize] || FONT_METRICS.md;
  const fontPx = metric.px;
  const lineMult = learnMode ? 2.85 : metric.lineMult;
  const lineHeightPx = fontPx * lineMult;
  const avgCharPx = fontPx * (learnMode ? 0.64 : isDevanagariSource ? 0.56 : 0.5);

  const charsPerLine = Math.max(24, Math.floor(textWidth / avgCharPx));
  const linesPerLeaf = Math.max(6, Math.floor(textHeight / lineHeightPx));

  // Conservative 0.84 fill factor prevents clipping while keeping pages evenly filled to bottom margin
  return Math.max(200, Math.min(4200, Math.floor(charsPerLine * linesPerLeaf * 0.84)));
}

export const BookPageView: React.FC<BookPageViewProps> = ({
  chapterKey,
  title,
  bookId,
  chapterId,
  bookTitle,
  chapterIndexLabel,
  pageBadgeLabel,
  paragraphs,
  sourceLang,
  targetLang,
  connectionMode,
  onChangeConnectionMode,
  onChangeTargetLang,
  preferOnline,
  isTranslatingOnline,
  selectedWord,
  isLookingUpWord,
  isSpeakingAll,
  isPaused,
  speechSupported,
  speechMode = 'both',
  onChangeSpeechMode,
  speechRate = 1.0,
  onChangeSpeechRate,
  targetVoices = [],
  selectedTargetVoice = '',
  onChangeTargetVoice,
  activeSentenceRange,
  activeWordCharIndex,
  hasPrevChapter,
  hasNextChapter,
  isCompleted,
  justSaved,
  onBack,
  onEdit,
  onSaveChapter,
  onToggleComplete,
  onPrevChapter,
  onNextChapter,
  onWordTap,
  onCloseWord,
  onSpeakWordSlow,
  onSpeakWordParts,
  onSpellWord,
  onSpeakWordMeaning,
  onPlayPage,
  onPause,
  onResume,
  onStop,
  onRequestPageTranslation,
  isWordSaved,
  onToggleSaveWord,
  onSwitchToStudy,
}) => {
  const { uiLang } = useUiLang();
  const uiMsg = (en: string, gu: string, hi: string) =>
    uiLang === 'en' ? en : uiLang === 'gu' ? gu : hi;
  const srcInfo = getSourceLanguage(sourceLang);
  const langInfo = getTargetLanguage(targetLang);
  const isEnglishSource = sourceLang === 'en';
  const targetName = uiLang === 'en' ? langInfo.nativeName : langInfo.labelHi;
  const pronIsRtl = Boolean(langInfo.translitPronToOwnScript && langInfo.rtl);

  const [paper, setPaper] = useState<BookPaperTheme>(() =>
    loadBookPaperTheme(
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    )
  );
  const [fontSize, setFontSize] = useState<BookFontSize>(() => loadBookFontSize());
  const [learnMode, setLearnMode] = useState<boolean>(false);
  const [showMeaning, setShowMeaning] = useState<boolean>(() => loadBookShowMeaning());
  const [showControls, setShowControls] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [pageIdx, setPageIdx] = useState<number>(() => getSavedPageForChapter(chapterKey));
  const [turnDir, setTurnDir] = useState<'next' | 'prev' | null>(null);
  const [turnTick, setTurnTick] = useState<number>(0);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? Math.min(1100, window.innerWidth) : 390,
    h: typeof window !== 'undefined' ? Math.max(520, window.innerHeight - 64) : 720,
  }));

  const bookFrameRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const prevWordOpenRef = useRef<boolean>(false);
  const wordDialogCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const isDarkPaper = paper === 'dark';

  // Live measure the physical book container so every page fills cleanly without scrollbars
  useEffect(() => {
    const el = bookFrameRef.current;
    if (!el) return;

    const update = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      setViewportSize((prev) =>
        Math.abs(prev.w - w) < 12 && Math.abs(prev.h - h) < 16 ? prev : { w, h }
      );
    };

    const rect = el.getBoundingClientRect();
    update(rect.width, rect.height);

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) update(entry.contentRect.width, entry.contentRect.height);
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
    const onResize = () => {
      const r = el.getBoundingClientRect();
      update(r.width, r.height);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Open hardcover 2-page spread on desktop / landscape tablet (≥ 940px frame width)
  const isSpread = viewportSize.w >= 940 && !learnMode && !showMeaning;
  const isDevanagariSource = ['hi', 'sa', 'mr', 'ne'].includes(sourceLang);

  const charsPerLeaf = useMemo(
    () =>
      estimateCharsPerLeaf(
        viewportSize.w,
        viewportSize.h,
        fontSize,
        learnMode,
        isSpread,
        isDevanagariSource
      ),
    [fontSize, isDevanagariSource, isSpread, learnMode, viewportSize.h, viewportSize.w]
  );

  const leaves = useMemo(
    () =>
      buildBookReadingPages(paragraphs, charsPerLeaf, {
        hasOpeningTitle: true,
        showMeaning,
      }),
    [charsPerLeaf, paragraphs, showMeaning]
  );

  // Clamp and align spread left-hand page index to even number on 2-page spread
  const rawSafeIdx = Math.min(Math.max(0, pageIdx), Math.max(0, leaves.length - 1));
  const safePageIdx = isSpread ? rawSafeIdx - (rawSafeIdx % 2) : rawSafeIdx;
  const leftLeaf: BookLeaf = leaves[safePageIdx] || {
    pageIndex: 0,
    segments: [],
    paragraphIndices: [],
  };
  const rightLeaf: BookLeaf | null =
    isSpread && safePageIdx + 1 < leaves.length ? leaves[safePageIdx + 1] : null;
  const stepSize = isSpread ? 2 : 1;

  useEffect(() => {
    setPageIdx(getSavedPageForChapter(chapterKey));
    setTurnDir(null);
  }, [chapterKey]);

  useEffect(() => {
    savePageForChapter(chapterKey, safePageIdx);
    if (title.trim()) {
      saveLastReadBookmark({
        title: bookTitle ? `${bookTitle} — ${title}` : title,
        bookId,
        chapterId,
        pageIndex: safePageIdx,
        totalPages: leaves.length,
        updatedAt: Date.now(),
      });
    }
  }, [bookId, bookTitle, chapterId, chapterKey, leaves.length, safePageIdx, title]);

  // Visible paragraphs (across 1 leaf on mobile, 2 leaves on spread)
  const visibleParaIndices = useMemo(() => {
    const set = new Set<number>(leftLeaf.paragraphIndices);
    if (rightLeaf) rightLeaf.paragraphIndices.forEach((i) => set.add(i));
    return Array.from(set).sort((a, b) => a - b);
  }, [leftLeaf.paragraphIndices, rightLeaf]);

  const pageSentences = useMemo(() => {
    const sents: string[] = [];
    for (const pIdx of visibleParaIndices) {
      const para = paragraphs[pIdx];
      if (!para) continue;
      for (const s of para.sentences) {
        const clean = s.english.trim();
        if (clean) sents.push(clean);
      }
    }
    return sents;
  }, [paragraphs, visibleParaIndices]);

  const pageSentenceKey = useMemo(() => pageSentences.join('\u0001'), [pageSentences]);

  const needTranslation =
    showMeaning || ((isSpeakingAll || isPaused || Boolean(activeSentenceRange)) && speechMode !== 'en');

  useEffect(() => {
    if (!needTranslation || !preferOnline || !pageSentenceKey) return;
    if ((sourceLang as string) === (targetLang as string)) return;
    onRequestPageTranslation(pageSentenceKey.split('\u0001'));
  }, [needTranslation, onRequestPageTranslation, pageSentenceKey, preferOnline, sourceLang, targetLang]);

  const handleSetPaper = (next: BookPaperTheme) => {
    setPaper(next);
    saveBookPaperTheme(next);
  };

  const handleToggleMeaning = () => {
    setShowMeaning((prev) => {
      const next = !prev;
      saveBookShowMeaning(next);
      return next;
    });
  };

  const fontOrderIdx = Math.max(0, FONT_ORDER.indexOf(fontSize));
  const setFontByIndex = (idx: number) => {
    const nextIdx = Math.min(FONT_ORDER.length - 1, Math.max(0, idx));
    const next = FONT_ORDER[nextIdx];
    setFontSize(next);
    saveBookFontSize(next);
  };
  const stepFont = (dir: -1 | 1) => setFontByIndex(fontOrderIdx + dir);

  const canTurnPrev = safePageIdx > 0 || Boolean(hasPrevChapter && onPrevChapter);
  const canTurnNext =
    (isSpread ? safePageIdx + 2 < leaves.length : safePageIdx < leaves.length - 1) ||
    Boolean(hasNextChapter && onNextChapter);

  const turnToPage = (next: number, explicitDir?: 'next' | 'prev') => {
    const clamped = Math.min(Math.max(0, next), Math.max(0, leaves.length - 1));
    const aligned = isSpread ? clamped - (clamped % 2) : clamped;
    if (aligned === safePageIdx) return;
    const dir = explicitDir || (aligned > safePageIdx ? 'next' : 'prev');
    onStop();
    setShowSettings(false);
    setTurnDir(dir);
    setTurnTick((t) => t + 1);
    setPageIdx(aligned);
  };

  const handleTurnPrev = () => {
    if (safePageIdx > 0) turnToPage(safePageIdx - stepSize, 'prev');
    else if (hasPrevChapter && onPrevChapter) {
      onStop();
      setShowSettings(false);
      onPrevChapter();
    }
  };

  const handleTurnNext = () => {
    if (isSpread ? safePageIdx + 2 < leaves.length : safePageIdx < leaves.length - 1) {
      turnToPage(safePageIdx + stepSize, 'next');
    } else if (hasNextChapter && onNextChapter) {
      onStop();
      setShowSettings(false);
      onNextChapter();
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    if (dx < 0) handleTurnNext();
    else handleTurnPrev();
  };

  // Dialog focus management & keyboard page turning
  useEffect(() => {
    const isOpen = Boolean(selectedWord && selectedWord.clean);
    if (isOpen && !prevWordOpenRef.current) {
      lastFocusedRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      requestAnimationFrame(() => wordDialogCloseBtnRef.current?.focus());
    } else if (!isOpen && prevWordOpenRef.current) {
      const target = lastFocusedRef.current;
      lastFocusedRef.current = null;
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus());
      }
    }
    prevWordOpenRef.current = isOpen;
  }, [selectedWord]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedWord?.clean) {
          e.preventDefault();
          onCloseWord();
          return;
        }
        if (showSettings) {
          e.preventDefault();
          setShowSettings(false);
          return;
        }
        if (showControls) {
          e.preventDefault();
          setShowControls(false);
          return;
        }
      }

      if (selectedWord?.clean) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleTurnNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleTurnPrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const spellingLetters = useMemo(
    () => (selectedWord?.clean && isEnglishSource ? spellWordLetters(selectedWord.clean) : []),
    [isEnglishSource, selectedWord?.clean]
  );
  const aksharas = useMemo(
    () => (selectedWord?.clean && !isEnglishSource ? spellWordAksharas(selectedWord.clean) : []),
    [isEnglishSource, selectedWord?.clean]
  );
  const practice = useMemo(
    () =>
      selectedWord?.clean && isEnglishSource
        ? splitWordForPractice(selectedWord.clean)
        : { chunksEn: [] as string[], chunksPron: [] as string[] },
    [isEnglishSource, selectedWord?.clean]
  );

  const paperClass =
    paper === 'white'
      ? 'book-paper-white'
      : paper === 'dark'
        ? 'book-paper-dark'
        : 'book-paper-cream';

  const bodySizeClass = (FONT_METRICS[fontSize] || FONT_METRICS.md).cls;

  // Exact visible playback start & sentence count (fixes split paragraphs starting from page 1!)
  const firstVisibleSeg = leftLeaf.segments[0] || (rightLeaf?.segments[0] ?? null);
  const startPlayPara = firstVisibleSeg ? firstVisibleSeg.paraIndex : 0;
  const startPlaySent = firstVisibleSeg ? firstVisibleSeg.sentenceStart : 0;
  const totalVisibleSents =
    leftLeaf.segments.reduce((sum, s) => sum + Math.max(0, s.sentenceEnd - s.sentenceStart), 0) +
    (rightLeaf
      ? rightLeaf.segments.reduce((sum, s) => sum + Math.max(0, s.sentenceEnd - s.sentenceStart), 0)
      : 0);

  const activeLiveTranslation = useMemo(() => {
    if (!activeSentenceRange) return '';
    if ((sourceLang as string) === (targetLang as string)) return '';
    const para = paragraphs[activeSentenceRange.blockIndex];
    if (!para) return '';
    const sent = para.sentences[activeSentenceRange.sentenceIndex];
    return (sent?.hindi || para.hindi || '').trim();
  }, [activeSentenceRange, paragraphs, sourceLang, targetLang]);

  const showLiveCaptionBar =
    Boolean(activeSentenceRange) &&
    (isSpeakingAll || isPaused) &&
    (sourceLang as string) !== (targetLang as string);

  const toggleControls = () => {
    setShowControls((prev) => {
      if (prev) setShowSettings(false);
      return !prev;
    });
  };

  const renderWordButton = (keyPrefix: string, pIdx: number, pw: PositionedWord) => {
    const { token, sIdx, wIdx, charStart, charEnd } = pw;
    const isActiveSent =
      activeSentenceRange?.blockIndex === pIdx && activeSentenceRange?.sentenceIndex === sIdx;
    const isSpoken =
      isActiveSent &&
      activeWordCharIndex !== null &&
      activeWordCharIndex >= charStart &&
      activeWordCharIndex < charEnd;
    const isSelected = Boolean(selectedWord?.clean && selectedWord.clean === token.clean);
    const pronText = token.pron ? transliterateDevanagari(token.pron, targetLang) : '';

    if (learnMode) {
      return (
        <button
          key={`${keyPrefix}-${sIdx}-${wIdx}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onWordTap(token, {
              blockIndex: pIdx,
              sentenceIndex: sIdx,
              charOffset: Math.max(0, charStart),
            });
          }}
          className={`inline-flex flex-col items-center rounded-md px-1 py-0.5 transition-colors book-word-btn ${
            isSelected
              ? 'book-selected'
              : isSpoken
                ? 'book-spoken'
                : isActiveSent
                  ? 'book-active-sent'
                  : ''
          }`}
        >
          <span className="leading-tight font-medium">{token.raw}</span>
          {pronText && (
            <span
              dir={pronIsRtl ? 'rtl' : undefined}
              className={`text-[11px] leading-tight mt-0.5 font-sans ${
                isSelected ? 'opacity-90' : isSpoken ? 'opacity-85' : 'book-pron'
              }`}
            >
              {pronText}
            </span>
          )}
        </button>
      );
    }

    return (
      <React.Fragment key={`${keyPrefix}-${sIdx}-${wIdx}`}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onWordTap(token, {
              blockIndex: pIdx,
              sentenceIndex: sIdx,
              charOffset: Math.max(0, charStart),
            });
          }}
          className={`inline transition-colors book-word-btn ${
            isSelected
              ? 'book-selected rounded-[3px] px-[2px]'
              : isSpoken
                ? 'book-spoken rounded-t-[3px] px-[2px]'
                : isActiveSent
                  ? 'book-active-sent'
                  : 'rounded-[3px]'
          }`}
        >
          {token.raw}
        </button>
        {isActiveSent ? (
          <span className="book-active-sent" aria-hidden="true">
            {' '}
          </span>
        ) : (
          ' '
        )}
      </React.Fragment>
    );
  };

  const renderLeafContent = (leaf: BookLeaf, side: 'single' | 'left' | 'right') => {
    const runningHeader =
      side === 'left'
        ? bookTitle || title
        : side === 'right'
          ? title
          : bookTitle
            ? `${bookTitle} · ${title}`
            : title;

    return (
      <div
        className={`relative flex flex-col justify-between h-full min-h-0 flex-1 ${
          side === 'left'
            ? 'book-leaf-left border-r book-divider'
            : side === 'right'
              ? 'book-leaf-right'
              : ''
        }`}
      >
        {/* Whisper-quiet Printed Book Running Header */}
        <div
          onClick={(e) => {
            e.stopPropagation();
            toggleControls();
          }}
          className={`shrink-0 flex items-center justify-between gap-2 h-9 cursor-pointer select-none ${
            side === 'left'
              ? 'pl-9 pr-10'
              : side === 'right'
                ? 'pl-10 pr-9'
                : 'px-4 sm:px-9'
          }`}
        >
          {side !== 'right' ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onBack();
              }}
              aria-label={uiMsg('Back', 'પાછા', 'वापस')}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full book-muted opacity-65 hover:opacity-100 book-word-btn transition-opacity"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <span className="w-7 shrink-0" aria-hidden="true" />
          )}

          <span className="truncate font-book text-[11px] sm:text-[11.5px] italic tracking-wide book-muted opacity-75 text-center flex-1">
            {runningHeader}
            {chapterIndexLabel && side !== 'left' ? ` · ${chapterIndexLabel}` : ''}
            {pageBadgeLabel && side === 'single' ? ` · ${pageBadgeLabel}` : ''}
          </span>

          {side !== 'left' ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowControls(true);
                setShowSettings((v) => !v);
              }}
              aria-label={uiMsg('Page appearance & options', 'પાન અને ફોન્ટ સેટિંગ', 'पन्ना और फ़ॉन्ट सेटिंग')}
              className={`inline-flex h-7 items-center justify-center rounded-md px-1.5 text-[11.5px] font-serif font-bold transition-all ${
                showSettings
                  ? 'book-pill-active opacity-100'
                  : 'book-muted opacity-65 hover:opacity-100 book-word-btn'
              }`}
            >
              Aa
            </button>
          ) : (
            <span className="w-7 shrink-0" aria-hidden="true" />
          )}
        </div>

        {/* Printed Prose Area (fits cleanly inside leaf; scrolls only if Meaning/Pron overflows) */}
        <div
          onClick={() => {
            if (showSettings) {
              setShowSettings(false);
              return;
            }
            toggleControls();
          }}
          className={`flex-1 min-h-0 ${
            learnMode || showMeaning ? 'overflow-y-auto book-leaf-scroll' : 'overflow-hidden'
          } ${
            side === 'left'
              ? 'pl-11 pr-11 pt-3 pb-2'
              : side === 'right'
                ? 'pl-11 pr-11 pt-3 pb-2'
                : 'px-6 sm:px-12 pt-2.5 pb-2'
          }`}
        >
          {leaf.pageIndex === 0 && (
            <header className="text-center pb-5 pt-1">
              {chapterIndexLabel && (
                <p className="font-sans text-[10.5px] uppercase tracking-[0.18em] book-muted opacity-75 mb-1.5">
                  {chapterIndexLabel}
                </p>
              )}
              <h1 className="font-book text-[20px] sm:text-[24px] font-bold leading-snug tracking-tight">
                {title}
              </h1>
              <div className="mx-auto mt-3 flex items-center justify-center gap-2 book-muted opacity-70">
                <span className="h-px w-8 border-b book-divider" />
                <span className="text-[11px] leading-none">❖</span>
                <span className="h-px w-8 border-b book-divider" />
              </div>
            </header>
          )}

          <div className={`font-book ${learnMode ? 'space-y-4' : 'space-y-3'} ${bodySizeClass}`}>
            {leaf.segments.map((seg: BookPageSegment, segIdx: number) => {
              const para = paragraphs[seg.paraIndex];
              if (!para) return null;

              const sliceSents = para.sentences.slice(seg.sentenceStart, seg.sentenceEnd);
              const segWords: PositionedWord[] = sliceSents.flatMap((s, offset) => {
                const sIdx = seg.sentenceStart + offset;
                let cursor = 0;
                return s.words.map((w, wIdx) => {
                  const found = s.english.indexOf(w.raw, cursor);
                  const charStart = found >= 0 ? found : cursor;
                  const charEnd = charStart + w.raw.length;
                  if (found >= 0) cursor = charEnd;
                  return { token: w, sIdx, wIdx, charStart, charEnd };
                });
              });

              const segText = sliceSents.map((s) => s.english).join(' ');
              const isVerse = segText.includes('\n');
              const lines = isVerse ? groupWordsIntoLines(segText, segWords) : [segWords];
              const isLastSegmentOfPara = seg.sentenceEnd >= para.sentences.length;

              const shouldIndent =
                !learnMode &&
                !isVerse &&
                !srcInfo.rtl &&
                !seg.isContinuation &&
                !(leaf.pageIndex === 0 && segIdx === 0) &&
                segIdx > 0 &&
                segText.length > 70;

              return (
                <div key={`${para.id}-${seg.sentenceStart}`} className="space-y-1.5">
                  {isVerse ? (
                    <div
                      dir={srcInfo.rtl ? 'rtl' : undefined}
                      className={`space-y-1.5 ${srcInfo.rtl ? 'text-right' : ''}`}
                    >
                      {lines.map((lineWords, li) => (
                        <p
                          key={`${para.id}-${seg.sentenceStart}-ln-${li}`}
                          className={
                            learnMode ? 'flex flex-wrap gap-x-2.5 gap-y-2.5 items-end' : ''
                          }
                        >
                          {lineWords.map((pw) =>
                            renderWordButton(`${para.id}-${seg.sentenceStart}`, seg.paraIndex, pw)
                          )}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p
                      dir={srcInfo.rtl ? 'rtl' : undefined}
                      className={`${learnMode ? 'flex flex-wrap gap-x-2.5 gap-y-3 items-end' : ''} ${
                        shouldIndent ? 'indent-7' : ''
                      } ${srcInfo.rtl ? 'text-right' : 'text-justify hyphens-auto'}`}
                    >
                      {segWords.map((pw) =>
                        renderWordButton(`${para.id}-${seg.sentenceStart}`, seg.paraIndex, pw)
                      )}
                    </p>
                  )}

                  {/* Inline translation shown only once at the natural end of each paragraph */}
                  {showMeaning &&
                    isLastSegmentOfPara &&
                    (sourceLang as string) !== (targetLang as string) && (
                      <div
                        dir={langInfo.rtl ? 'rtl' : undefined}
                        className={`border-l-2 pl-3 py-0.5 text-[13.5px] leading-[1.68] font-sans book-meaning ${
                          langInfo.rtl ? 'border-l-0 border-r-2 pr-3 pl-0 text-right' : ''
                        }`}
                      >
                        {para.hindi ? (
                          <span>{para.hindi}</span>
                        ) : isTranslatingOnline && preferOnline ? (
                          <span className="inline-flex items-center gap-1.5 opacity-75 text-xs">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {uiMsg(
                              `Translating to ${targetName}...`,
                              `${targetName} અનુવાદ થઈ રહ્યો છે...`,
                              `${targetName} अनुवाद हो रहा है...`
                            )}
                          </span>
                        ) : (
                          <span className="text-xs opacity-70">
                            {preferOnline
                              ? uiMsg(
                                  'Translation unavailable right now.',
                                  'અનુવાદ ઉપલબ્ધ નથી.',
                                  'अभी अनुवाद उपलब्ध नहीं है।'
                                )
                              : uiMsg(
                                  `Switch to Auto/Online for ${targetName} translation.`,
                                  `${targetName} અનુવાદ માટે Auto/Online ચાલુ કરો.`,
                                  `${targetName} अनुवाद के लिए Auto/Online चालू करें।`
                                )}
                          </span>
                        )}
                      </div>
                    )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Classic Printed-Book Centered Folio Number */}
        <footer
          onClick={(e) => {
            e.stopPropagation();
            toggleControls();
          }}
          className="shrink-0 h-8 flex items-center justify-center gap-3 cursor-pointer select-none px-6"
        >
          <span className="font-book text-[12px] book-muted opacity-80 tabular-nums tracking-wider">
            — {leaf.pageIndex + 1} —
          </span>
          {side === 'single' && leaves.length > 1 && (
            <span className="font-sans text-[10.5px] book-muted opacity-55 tabular-nums">
              / {leaves.length}
            </span>
          )}
        </footer>
      </div>
    );
  };

  return (
    <div
      ref={bookFrameRef}
      className="relative w-full h-[calc(100dvh-58px)] sm:h-[calc(100dvh-82px)] max-w-[1080px] mx-auto flex flex-col justify-center overflow-hidden"
    >
      {/* True Physical Book Sheet (Single page on mobile, Open 2-Page Spread on Desktop) */}
      <article
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative flex w-full h-full overflow-hidden sm:rounded-xl sm:border transition-colors duration-200 ${paperClass} ${
          isDarkPaper ? 'book-spread-shadow-dark' : 'book-spread-shadow-light'
        }`}
      >
        {/* Subtle Empty Margin Tap Zones (left turns back, right turns forward — never blocks words!) */}
        <button
          type="button"
          onClick={handleTurnPrev}
          disabled={!canTurnPrev}
          aria-label={uiMsg('Previous page', 'પાછલું પાન', 'पिछला पन्ना')}
          className="hidden sm:flex items-center justify-start pl-1.5 absolute left-0 top-10 bottom-10 w-9 z-10 opacity-0 hover:opacity-80 disabled:pointer-events-none transition-opacity book-muted"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={handleTurnNext}
          disabled={!canTurnNext}
          aria-label={uiMsg('Next page', 'આગળનું પાન', 'अगला पन्ना')}
          className="hidden sm:flex items-center justify-end pr-1.5 absolute right-0 top-10 bottom-10 w-9 z-10 opacity-0 hover:opacity-80 disabled:pointer-events-none transition-opacity book-muted"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        {/* Animated Leaf Container */}
        <div
          key={`${chapterKey}-${safePageIdx}-${turnTick}`}
          className={`flex w-full h-full min-h-0 ${
            turnDir === 'next'
              ? 'book-turn-next'
              : turnDir === 'prev'
                ? 'book-turn-prev'
                : ''
          }`}
        >
          {isSpread ? (
            <>
              {renderLeafContent(leftLeaf, 'left')}
              {rightLeaf ? (
                renderLeafContent(rightLeaf, 'right')
              ) : (
                <div className="relative flex flex-col items-center justify-center flex-1 h-full book-leaf-right select-none">
                  <span className="font-book italic text-sm book-muted opacity-55">
                    ❖ {uiMsg('End of chapter', 'પ્રકરણ પૂર્ણ', 'पाठ समाप्त')} ❖
                  </span>
                </div>
              )}
            </>
          ) : (
            renderLeafContent(leftLeaf, 'single')
          )}
        </div>

        {/* Quiet Floating Reading Controls Bar (toggled by tapping top/bottom/margin or Aa) */}
        {showControls && (
          <>
            <div
              className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-1.5 border-b book-toolbar backdrop-blur-sm px-3 sm:px-5 h-11 font-sans shadow-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label={uiMsg('Back', 'પાછા', 'वापस')}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg book-word-btn"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <span className="truncate font-book text-[12px] sm:text-[13px] italic book-muted">
                  {bookTitle || title}
                  {chapterIndexLabel ? ` · ${chapterIndexLabel}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setLearnMode((v) => !v)}
                  title={uiMsg('Pronunciation mode', 'ઉચ્ચાર મોડ', 'उच्चारण मोड')}
                  className={`inline-flex h-7 items-center rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    learnMode ? 'book-pill-active' : 'book-word-btn book-muted'
                  }`}
                >
                  {uiMsg('Pron', 'ઉચ્ચાર', 'उच्चारण')}
                </button>

                <button
                  type="button"
                  onClick={handleToggleMeaning}
                  title={uiMsg('Show/hide translation', 'અનુવાદ બતાવો/છુપાવો', 'अनुवाद दिखाएँ/छिपाएँ')}
                  className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    showMeaning ? 'book-pill-active' : 'book-word-btn book-muted'
                  }`}
                >
                  <Languages className="h-3.5 w-3.5" />
                  <span>{uiMsg('Meaning', 'અર્થ', 'अनुवाद')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowSettings((v) => !v)}
                  aria-label={uiMsg('Page appearance & options', 'પાન અને ફોન્ટ સેટિંગ', 'पन्ना और फ़ॉन्ट सेटिंग')}
                  className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-serif font-bold transition-colors ${
                    showSettings ? 'book-pill-active' : 'book-word-btn book-muted'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>Aa</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowSettings(false);
                    setShowControls(false);
                  }}
                  aria-label={uiMsg('Hide controls', 'બટન છુપાવો', 'कंट्रोल छिपाएँ')}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md book-word-btn book-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Quiet Bottom Navigation + Audio + Progress Scrubber */}
            <div
              className="absolute inset-x-0 bottom-0 z-20 border-t book-toolbar backdrop-blur-sm px-3 sm:px-6 py-2 font-sans shadow-sm flex items-center gap-2 sm:gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={!canTurnPrev}
                onClick={handleTurnPrev}
                aria-label={uiMsg('Previous page', 'પાછલું પાન', 'पिछला पन्ना')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full book-word-btn disabled:opacity-25"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <div className="flex-1 min-w-0 flex items-center gap-2">
                <span className="text-[11px] book-muted tabular-nums whitespace-nowrap font-medium">
                  {isSpread && rightLeaf
                    ? `${safePageIdx + 1}–${rightLeaf.pageIndex + 1}`
                    : safePageIdx + 1}{' '}
                  / {leaves.length}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, leaves.length - 1)}
                  value={safePageIdx}
                  onChange={(e) => turnToPage(Number(e.target.value))}
                  aria-label={uiMsg('Jump to page', 'પાન પર જાઓ', 'पेज पर जाएँ')}
                  className="flex-1 min-w-[60px] h-1 accent-blue-700 cursor-pointer"
                />
              </div>

              {speechSupported && (
                <>
                  {onChangeSpeechMode && (sourceLang as string) !== (targetLang as string) && (
                    <div
                      className={`hidden sm:inline-flex shrink-0 items-center rounded-full border p-0.5 gap-0.5 ${
                        isDarkPaper ? 'border-[#3a4860] bg-[#141b28]' : 'border-slate-300/70 bg-black/5'
                      }`}
                    >
                      {([
                        { id: 'en', label: srcInfo.code.toUpperCase() },
                        { id: 'hi', label: targetLang === 'hi' ? 'हि' : langInfo.code.toUpperCase() },
                        { id: 'both', label: uiMsg('Both', 'બંને', 'दोनों') },
                      ] as const).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onChangeSpeechMode(m.id)}
                          className={`h-6 rounded-full px-2 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                            speechMode === m.id
                              ? 'book-pill-active'
                              : 'book-muted hover:opacity-100 opacity-75'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {!isSpeakingAll ? (
                    <button
                      type="button"
                      onClick={() =>
                        onPlayPage(startPlayPara, startPlaySent, Math.max(1, totalVisibleSents))
                      }
                      aria-label={uiMsg('Listen to page', 'પાન સાંભળો', 'पन्ना सुनें')}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold book-pill-active"
                    >
                      <Play className="h-3 w-3" />
                      {uiMsg('Listen', 'સાંભળો', 'सुनें')}
                    </button>
                  ) : (
                    <div className="inline-flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={isPaused ? onResume : onPause}
                        className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11px] font-semibold book-pill-active"
                      >
                        {isPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                        {isPaused ? uiMsg('Resume', 'ચાલુ', 'जारी') : uiMsg('Pause', 'રોકો', 'रोकें')}
                      </button>
                      <button
                        type="button"
                        onClick={onStop}
                        aria-label={uiMsg('Stop', 'બંધ', 'बंद')}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full book-word-btn"
                      >
                        <Square className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </>
              )}

              <button
                type="button"
                disabled={!canTurnNext}
                onClick={handleTurnNext}
                aria-label={uiMsg('Next page', 'આગળનું પાન', 'अगला पन्ना')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full book-word-btn disabled:opacity-25"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            {speechSupported && onChangeSpeechMode && (sourceLang as string) !== (targetLang as string) && (
              <div
                className="sm:hidden absolute inset-x-0 bottom-[49px] z-20 flex items-center justify-center gap-1 border-t book-toolbar backdrop-blur-sm py-1 px-3 font-sans"
                onClick={(e) => e.stopPropagation()}
              >
                {([
                  { id: 'en', label: srcInfo.code.toUpperCase() },
                  { id: 'hi', label: targetLang === 'hi' ? 'हि' : langInfo.code.toUpperCase() },
                  { id: 'both', label: uiMsg('Both', 'બંને', 'दोनों') },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeSpeechMode(m.id)}
                    className={`h-6 rounded-full px-3 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                      speechMode === m.id
                        ? 'book-pill-active'
                        : 'book-muted border book-divider opacity-85'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* Live Active-Line Target Language Translation Bar during Reading Aloud */}
        {showLiveCaptionBar && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              setShowControls(true);
            }}
            className={`absolute inset-x-0 z-10 border-t book-toolbar backdrop-blur-sm px-4 sm:px-8 py-2 font-sans cursor-pointer transition-all ${
              showControls ? 'bottom-[82px] sm:bottom-[50px]' : 'bottom-8'
            }`}
          >
            <div
              dir={langInfo.rtl ? 'rtl' : undefined}
              className={`flex items-start gap-2 max-w-3xl mx-auto ${
                langInfo.rtl ? 'text-right' : 'text-left'
              }`}
            >
              <span
                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                  isDarkPaper ? 'bg-amber-400' : 'bg-amber-500'
                }`}
                aria-hidden="true"
              />
              {activeLiveTranslation ? (
                <p className="text-[13.5px] sm:text-[14.5px] leading-snug font-medium line-clamp-2">
                  {activeLiveTranslation}
                </p>
              ) : isTranslatingOnline && preferOnline ? (
                <span className="inline-flex items-center gap-1.5 text-xs book-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {uiMsg(
                    `Translating to ${targetName}...`,
                    `${targetName} અનુવાદ થઈ રહ્યો છે...`,
                    `${targetName} अनुवाद हो रहा है...`
                  )}
                </span>
              ) : (
                <span className="text-xs book-muted">
                  {uiMsg(
                    `Tap Online for ${targetName} live line translation.`,
                    `${targetName} લાઇવ અનુવાદ માટે Online ચાલુ કરો.`,
                    `${targetName} लाइव अनुवाद के लिए ऑनलाइन चालू करें।`
                  )}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Calm Kindle-style Aa Appearance & Actions Popover */}
        {showSettings && (
          <div
            role="dialog"
            aria-label={uiMsg('Page appearance & options', 'પાન અને ફોન્ટ સેટિંગ', 'पन्ना और फ़ॉन्ट सेटिंग')}
            onClick={(e) => e.stopPropagation()}
            className={`absolute right-3 top-12 z-30 w-[276px] max-h-[calc(100%-64px)] overflow-y-auto rounded-2xl border p-3 shadow-xl space-y-3 font-sans ${
              isDarkPaper
                ? 'border-[#2e3b50] bg-[#1a2232] text-[#e8e2d6]'
                : 'border-slate-200 bg-white text-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-bold ${isDarkPaper ? 'text-[#b7c0d0]' : 'text-slate-600'}`}>
                {uiMsg('Page Style', 'પાનનો રંગ', 'पन्ने का रंग')}
              </span>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label={uiMsg('Close', 'બંધ કરો', 'बंद करें')}
                className={`rounded-md p-1 ${
                  isDarkPaper ? 'text-[#96a0b2] hover:bg-[#263147]' : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([
                { id: 'white', bg: 'bg-white text-slate-900', label: uiMsg('White', 'સફેદ', 'सफ़ेद') },
                { id: 'cream', bg: 'bg-[#f8f2e4] text-[#2b2116]', label: uiMsg('Cream', 'ક્રીમ', 'क्रीम') },
                { id: 'dark', bg: 'bg-[#141821] text-[#e8e2d6]', label: uiMsg('Night', 'રાત', 'नाइट') },
              ] as const).map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => handleSetPaper(sw.id)}
                  className={`h-9 rounded-lg border text-[11px] font-semibold ${sw.bg} ${
                    paper === sw.id
                      ? 'ring-2 ring-blue-500 border-blue-500'
                      : isDarkPaper
                        ? 'border-[#3a4860]'
                        : 'border-slate-300'
                  }`}
                >
                  {sw.label}
                </button>
              ))}
            </div>

            <div
              className={`space-y-2 border-t pt-2.5 ${
                isDarkPaper ? 'border-[#2e3b50]' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-bold ${isDarkPaper ? 'text-[#b7c0d0]' : 'text-slate-600'}`}>
                  {uiMsg('Text Size', 'અક્ષર માપ', 'अक्षर आकार')}
                </span>
                <div
                  className={`inline-flex items-center rounded-lg border h-8 overflow-hidden ${
                    isDarkPaper ? 'border-[#3a4860] bg-[#141b28]' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => stepFont(-1)}
                    disabled={fontOrderIdx === 0}
                    aria-label={uiMsg('Smaller text', 'નાના અક્ષર', 'छोटे अक्षर')}
                    className={`px-2.5 h-full text-xs font-bold disabled:opacity-35 ${
                      isDarkPaper ? 'text-[#e8e2d6] hover:bg-[#263147]' : 'text-slate-800 hover:bg-slate-200/70'
                    }`}
                  >
                    A-
                  </button>
                  <span
                    className={`px-2 h-full inline-flex items-center text-[10.5px] font-semibold tabular-nums border-l ${
                      isDarkPaper
                        ? 'text-[#b7c0d0] border-[#3a4860]'
                        : 'text-slate-600 border-slate-200'
                    }`}
                  >
                    {(FONT_METRICS[fontSize] || FONT_METRICS.md).label}px
                  </span>
                  <button
                    type="button"
                    onClick={() => stepFont(1)}
                    disabled={fontOrderIdx === FONT_ORDER.length - 1}
                    aria-label={uiMsg('Larger text', 'મોટા અક્ષર', 'बड़े अक्षर')}
                    className={`px-2.5 h-full text-xs font-bold disabled:opacity-35 border-l ${
                      isDarkPaper
                        ? 'text-[#e8e2d6] hover:bg-[#263147] border-[#3a4860]'
                        : 'text-slate-800 hover:bg-slate-200/70 border-slate-200'
                    }`}
                  >
                    A+
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 px-0.5">
                <span className={`text-[10px] font-serif font-bold ${isDarkPaper ? 'text-[#96a0b2]' : 'text-slate-500'}`}>
                  A
                </span>
                <input
                  type="range"
                  min={0}
                  max={FONT_ORDER.length - 1}
                  step={1}
                  value={fontOrderIdx}
                  onChange={(e) => setFontByIndex(Number(e.target.value))}
                  aria-label={uiMsg('Text size slider', 'અક્ષર માપ સ્લાઇડર', 'अक्षर आकार स्लाइडर')}
                  className="flex-1 h-1 accent-blue-700 cursor-pointer"
                />
                <span className={`text-[14px] font-serif font-bold ${isDarkPaper ? 'text-[#e8e2d6]' : 'text-slate-800'}`}>
                  A
                </span>
              </div>
            </div>

            {(onChangeTargetLang || onChangeConnectionMode) && (
              <div
                className={`space-y-2 border-t pt-2.5 ${
                  isDarkPaper ? 'border-[#2e3b50]' : 'border-slate-100'
                }`}
              >
                {onChangeTargetLang && (
                  <label className="block space-y-1">
                    <span className={`block text-[11px] font-bold ${isDarkPaper ? 'text-[#b7c0d0]' : 'text-slate-600'}`}>
                      {uiMsg('Meaning Language', 'અર્થની ભાષા', 'अर्थ की भाषा')}
                    </span>
                    <select
                      value={targetLang}
                      onChange={(e) => onChangeTargetLang(e.target.value as TargetLangCode)}
                      aria-label={uiMsg('Meaning Language', 'અર્થની ભાષા', 'अर्थ की भाषा')}
                      className={`w-full h-8 rounded-lg border px-2 text-[11px] font-semibold outline-none ${
                        isDarkPaper
                          ? 'border-[#3a4860] bg-[#141b28] text-[#e8e2d6] focus:border-blue-400'
                          : 'border-slate-200 bg-slate-50 text-slate-800 focus:border-blue-500'
                      }`}
                    >
                      <optgroup label={uiMsg('Indian Languages', 'ભારતીય ભાષાઓ', 'भारतीय भाषाएँ')}>
                        {INDIAN_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.nativeName} ({l.labelHi})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={uiMsg('World Languages', 'વિશ્વ ભાષાઓ', 'विश्व भाषाएँ')}>
                        {WORLD_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.nativeName} ({l.labelHi})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </label>
                )}

                {onChangeConnectionMode && connectionMode && (
                  <div className="space-y-1">
                    <span className={`block text-[11px] font-bold ${isDarkPaper ? 'text-[#b7c0d0]' : 'text-slate-600'}`}>
                      {uiMsg('Translation Mode', 'અનુવાદ મોડ', 'अनुवाद मोड')}
                    </span>
                    <div
                      className={`grid grid-cols-3 rounded-lg border p-0.5 gap-0.5 ${
                        isDarkPaper ? 'border-[#3a4860] bg-[#141b28]' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      {([
                        { id: 'auto', label: uiMsg('Auto', 'ઓટો', 'ऑटो') },
                        { id: 'online', label: uiMsg('Online', 'ઓનલાઇન', 'ऑनलाइन') },
                        { id: 'offline', label: uiMsg('Offline', 'ઓફલાઇન', 'ऑफ़लाइन') },
                      ] as const).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onChangeConnectionMode(m.id)}
                          className={`h-7 rounded-md text-[11px] font-semibold transition-colors ${
                            connectionMode === m.id
                              ? isDarkPaper
                                ? 'bg-blue-600 text-white'
                                : 'bg-blue-700 text-white'
                              : isDarkPaper
                                ? 'text-[#b7c0d0] hover:bg-[#263147]'
                                : 'text-slate-600 hover:bg-slate-200/70'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {speechSupported && (onChangeSpeechRate || onChangeTargetVoice) && (
              <div
                className={`space-y-2 border-t pt-2.5 ${
                  isDarkPaper ? 'border-[#2e3b50]' : 'border-slate-100'
                }`}
              >
                {onChangeSpeechRate && (
                  <div className="space-y-1">
                    <span className={`block text-[11px] font-bold ${isDarkPaper ? 'text-[#b7c0d0]' : 'text-slate-600'}`}>
                      {uiMsg('Voice Speed', 'અવાજની ઝડપ', 'आवाज़ की गति')}
                    </span>
                    <div
                      className={`grid grid-cols-4 rounded-lg border p-0.5 gap-0.5 ${
                        isDarkPaper ? 'border-[#3a4860] bg-[#141b28]' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      {([
                        { v: 0.75, label: '0.75x' },
                        { v: 0.9, label: '0.9x' },
                        { v: 1.0, label: '1.0x' },
                        { v: 1.15, label: '1.15x' },
                      ] as const).map((opt) => {
                        const isActive = Math.abs(speechRate - opt.v) < 0.06;
                        return (
                          <button
                            key={opt.v}
                            type="button"
                            onClick={() => onChangeSpeechRate(opt.v)}
                            className={`h-7 rounded-md text-[10.5px] font-semibold tabular-nums transition-colors ${
                              isActive
                                ? isDarkPaper
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-blue-700 text-white'
                                : isDarkPaper
                                  ? 'text-[#b7c0d0] hover:bg-[#263147]'
                                  : 'text-slate-600 hover:bg-slate-200/70'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {onChangeTargetVoice && (preferOnline && langInfo.onlineTtsCode || targetVoices.length > 0) && (
                  <label className="block space-y-1">
                    <span className={`block text-[11px] font-bold ${isDarkPaper ? 'text-[#b7c0d0]' : 'text-slate-600'}`}>
                      {uiMsg(`${targetName} Voice`, `${targetName} અવાજ`, `${targetName} आवाज़`)}
                    </span>
                    <select
                      value={selectedTargetVoice}
                      onChange={(e) => onChangeTargetVoice(e.target.value)}
                      aria-label={uiMsg(`${targetName} Voice`, `${targetName} અવાજ`, `${targetName} आवाज़`)}
                      className={`w-full h-8 rounded-lg border px-2 text-[11px] font-semibold outline-none ${
                        isDarkPaper
                          ? 'border-[#3a4860] bg-[#141b28] text-[#e8e2d6] focus:border-blue-400'
                          : 'border-slate-200 bg-slate-50 text-slate-800 focus:border-blue-500'
                      }`}
                    >
                      {preferOnline && langInfo.onlineTtsCode && (
                        <option value={ONLINE_HINDI_VOICE_ID}>
                          {uiMsg('Online Standard (Free)', 'ઓનલાઇન સામાન્ય (ફ્રી)', 'ऑनलाइन मानक (फ़्री)')}
                        </option>
                      )}
                      {targetVoices.map((v) => {
                        const isNat = /natural|neural|wavenet|swara|madhur|kalpana|hemant|lekha|veena|enhanced|premium/i.test(
                          v.name
                        );
                        return (
                          <option key={v.name} value={v.name}>
                            {isNat ? '★ ' : ''}
                            {v.name.replace(/^Microsoft\s+/i, '').replace(/\s*-\s*Hindi\s*\(India\)/i, '')}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                )}
              </div>
            )}

            <div
              className={`grid grid-cols-2 gap-1.5 border-t pt-2.5 ${
                isDarkPaper ? 'border-[#2e3b50]' : 'border-slate-100'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setShowSettings(false);
                  onEdit();
                }}
                className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold ${
                  isDarkPaper
                    ? 'border-[#3a4860] bg-[#141b28] text-[#e8e2d6] hover:bg-[#263147]'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" />
                {uiMsg('Edit', 'સુધારો', 'सुधारें')}
              </button>
              <button
                type="button"
                onClick={onSaveChapter}
                className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold ${
                  isDarkPaper
                    ? 'border-[#3a4860] bg-[#141b28] text-[#e8e2d6] hover:bg-[#263147]'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {justSaved ? (
                  <Check className={`h-3.5 w-3.5 ${isDarkPaper ? 'text-emerald-400' : 'text-emerald-700'}`} />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {justSaved ? uiMsg('Saved', 'સેવ થયું', 'सेव हुआ') : uiMsg('Save', 'સેવ', 'सेव')}
              </button>
              {onToggleComplete && (
                <button
                  type="button"
                  onClick={onToggleComplete}
                  className={`col-span-2 inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold ${
                    isCompleted
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : isDarkPaper
                        ? 'border-emerald-700/70 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/50'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  {isCompleted
                    ? uiMsg('Chapter Done', 'પ્રકરણ પૂર્ણ', 'पाठ पूर्ण है')
                    : uiMsg('Mark Chapter Done', 'પૂર્ણ નિશાની', 'पाठ पूर्ण चिह्नित करें')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowSettings(false);
                  onSwitchToStudy();
                }}
                className={`col-span-2 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border text-[11px] font-semibold ${
                  isDarkPaper
                    ? 'border-blue-700/60 bg-blue-950/60 text-blue-200 hover:bg-blue-900/60'
                    : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                }`}
              >
                <Wrench className="h-3.5 w-3.5" />
                {uiMsg('Open Study Tools & Audio Panel', 'સ્ટડી ટૂલ્સ ખોલો', 'स्टडी टूल्स व लाइन मोड खोलें')}
              </button>
            </div>
          </div>
        )}
      </article>

      {/* Tap-on-Word Spelling & Pronunciation Sheet */}
      {selectedWord && selectedWord.clean && (
        <div
          className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 ${
            isDarkPaper ? 'bg-black/65' : 'bg-black/45'
          }`}
          onClick={onCloseWord}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedWord.clean}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-t-3xl sm:rounded-2xl border p-4 sm:p-5 space-y-3 shadow-xl max-h-[85vh] overflow-y-auto ${
              isDarkPaper
                ? 'border-[#2e3b50] bg-[#1a2232] text-[#e8e2d6]'
                : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            <div
              className={`mx-auto mb-1 h-1 w-10 rounded-full sm:hidden ${
                isDarkPaper ? 'bg-[#3a4860]' : 'bg-slate-300'
              }`}
            />

            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p
                  dir={srcInfo.rtl ? 'rtl' : undefined}
                  className={`font-book text-2xl font-bold break-words ${
                    isDarkPaper ? 'text-[#f3eee4]' : 'text-slate-900'
                  }`}
                >
                  {selectedWord.clean}
                </p>
                {selectedWord.pron && (
                  <p
                    dir={pronIsRtl ? 'rtl' : undefined}
                    className={`mt-0.5 text-base font-semibold ${
                      isDarkPaper ? 'text-blue-300' : 'text-blue-700'
                    }`}
                  >
                    {transliterateDevanagari(selectedWord.pron, targetLang)}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onToggleSaveWord({
                      word: selectedWord.clean,
                      pron: selectedWord.pron,
                      hindi: selectedWord.hindi,
                      sourceLang,
                    })
                  }
                  aria-label={uiMsg('Save word', 'શબ્દ સેવ કરો', 'शब्द सेव करें')}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${
                    isWordSaved(selectedWord.clean, sourceLang)
                      ? isDarkPaper
                        ? 'border-emerald-500 bg-emerald-950/60 text-emerald-300'
                        : 'border-emerald-600 bg-emerald-50 text-emerald-800'
                      : isDarkPaper
                        ? 'border-[#3a4860] bg-[#141b28] text-[#b7c0d0] hover:bg-[#263147]'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  {isWordSaved(selectedWord.clean, sourceLang) ? (
                    <BookmarkCheck className="h-4 w-4" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                </button>
                <button
                  ref={wordDialogCloseBtnRef}
                  type="button"
                  onClick={onCloseWord}
                  aria-label={uiMsg('Close', 'બંધ કરો', 'बंद करें')}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${
                    isDarkPaper
                      ? 'border-[#3a4860] bg-[#141b28] text-[#b7c0d0] hover:bg-[#263147]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                isDarkPaper
                  ? 'border-emerald-800/70 bg-emerald-950/40 text-emerald-100'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-950'
              }`}
            >
              {selectedWord.foundInDict && selectedWord.hindi ? (
                <span dir={langInfo.rtl ? 'rtl' : undefined}>{selectedWord.hindi}</span>
              ) : isLookingUpWord ? (
                <span className={`inline-flex items-center gap-1.5 text-xs ${isDarkPaper ? 'text-blue-300' : 'text-blue-700'}`}>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {uiMsg('Looking up meaning...', 'અર્થ શોધાઈ રહ્યો છે...', 'अर्थ खोजा जा रहा है...')}
                </span>
              ) : (
                <span className={`text-xs font-medium ${isDarkPaper ? 'text-amber-300' : 'text-amber-800'}`}>
                  {preferOnline
                    ? uiMsg(
                        `${targetName} meaning unavailable right now.`,
                        `${targetName} અર્થ ઉપલબ્ધ નથી.`,
                        `${targetName} अर्थ अभी उपलब्ध नहीं।`
                      )
                    : uiMsg(
                        `Turn on Online for ${targetName} meaning.`,
                        `${targetName} અર્થ માટે ઓનલાઇન ચાલુ કરો.`,
                        `${targetName} अर्थ के लिए ऑनलाइन चालू करें।`
                      )}
                </span>
              )}
            </div>

            {spellingLetters.length > 0 && (
              <div className="space-y-1.5">
                <p className={`text-[11px] font-semibold ${isDarkPaper ? 'text-[#96a0b2]' : 'text-slate-500'}`}>
                  {uiMsg('Spelling (letter by letter)', 'સ્પેલિંગ (અક્ષર પ્રમાણે)', 'स्पेलिंग (एक-एक अक्षर)')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {spellingLetters.map((l, idx) => (
                    <div
                      key={`${l.char}-${idx}`}
                      className={`flex flex-col items-center justify-center min-w-[36px] rounded-lg border px-1.5 py-1 ${
                        isDarkPaper
                          ? 'border-[#3a4860] bg-[#141b28]'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <span className={`text-sm font-bold leading-none ${isDarkPaper ? 'text-[#f3eee4]' : 'text-slate-900'}`}>
                        {l.char}
                      </span>
                      <span
                        dir={pronIsRtl ? 'rtl' : undefined}
                        className={`text-[10px] font-medium mt-0.5 leading-none ${
                          isDarkPaper ? 'text-blue-300' : 'text-blue-700'
                        }`}
                      >
                        {targetLang === 'hi'
                          ? l.nameHi
                          : transliterateDevanagari(l.nameHi, targetLang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {spellingLetters.length === 0 && aksharas.length > 0 && (
              <div className="space-y-1.5">
                <p className={`text-[11px] font-semibold ${isDarkPaper ? 'text-[#96a0b2]' : 'text-slate-500'}`}>
                  {uiMsg('Syllable breakdown (aksharas)', 'અક્ષર વિભાજન', 'अक्षर विभाजन')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {aksharas.map((ak, idx) => (
                    <div
                      key={`${ak}-${idx}`}
                      className={`flex items-center justify-center min-w-[36px] rounded-lg border px-2 py-1.5 ${
                        isDarkPaper
                          ? 'border-[#3a4860] bg-[#141b28] text-[#f3eee4]'
                          : 'border-slate-200 bg-slate-50 text-slate-900'
                      }`}
                    >
                      <span dir={srcInfo.rtl ? 'rtl' : undefined} className="text-sm font-bold leading-none">
                        {ak}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {practice.chunksEn.length > 1 && (
              <p className={`text-xs font-medium ${isDarkPaper ? 'text-[#b7c0d0]' : 'text-slate-700'}`}>
                {uiMsg('Break:', 'ભાગ:', 'टुकड़ों में:')}{' '}
                <span className={`font-bold ${isDarkPaper ? 'text-[#f3eee4]' : 'text-slate-900'}`}>
                  {practice.chunksEn.join(' · ')}
                </span>{' '}
                <span
                  dir={pronIsRtl ? 'rtl' : undefined}
                  className={`font-semibold ${isDarkPaper ? 'text-blue-300' : 'text-blue-700'}`}
                >
                  (
                  {practice.chunksPron
                    .map((c) => transliterateDevanagari(c, targetLang))
                    .join(' · ')}
                  )
                </span>
              </p>
            )}

            {speechSupported && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {spellingLetters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onSpellWord(selectedWord.clean)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <SpellCheck2 className="h-4 w-4" />
                    {uiMsg('Spell Aloud', 'સ્પેલિંગ સાંભળો', 'स्पेलिंग सुनें')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSpeakWordSlow(selectedWord.clean)}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                    isDarkPaper
                      ? 'border-blue-700/60 bg-blue-950/60 text-blue-200 hover:bg-blue-900/60'
                      : 'border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {uiMsg('Slow Repeat', 'ધીમે સાંભળો', 'धीरे सुनें')}
                </button>
                {practice.chunksEn.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onSpeakWordParts(practice.chunksEn, selectedWord.clean)}
                    className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                      isDarkPaper
                        ? 'border-[#3a4860] bg-[#141b28] text-[#e8e2d6] hover:bg-[#263147]'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {uiMsg('Syllables', 'ટુકડા સાંભળો', 'टुकड़े सुनें')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSpeakWordMeaning(selectedWord)}
                  className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                    isDarkPaper
                      ? 'border-emerald-700/70 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/50'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {uiMsg(`Hear ${targetName}`, `${targetName} સાંભળો`, `${targetName} सुनें`)}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
