import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Image as ImageIcon,
  ListChecks,
  Megaphone,
  Pause,
  Play,
  RotateCcw,
  Save,
  Search,
  SpellCheck2,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  SOURCE_LANGUAGES,
  SourceLangCode,
  TargetLangCode,
  getSourceLanguage,
  getTargetLanguage,
} from '../engine/languages';
import {
  splitIntoParagraphsForSource,
  splitIntoReadableLinesForSource,
} from '../engine/ocr';
import {
  fetchWordRomanizationOnline,
  getCachedOnlineTranslation,
  getCachedOnlineWordTranslation,
  translateSentencesOnline,
  translateWordOnline,
  translateWordsOnline,
} from '../engine/onlineTranslate';
import {
  ONLINE_EN_IN_VOICE_ID,
  ONLINE_EN_US_VOICE_ID,
  ONLINE_HINDI_VOICE_ID,
  unlockOnlineAudio,
} from '../engine/onlineTts';
import { sourceWordToDevanagari } from '../engine/foreignPhonetics';
import { transliterateDevanagari } from '../engine/scriptTranslit';
import { splitWordForPractice } from '../engine/phonetics';
import {
  TranslatedLine,
  TranslatedParagraph,
  WordToken,
  lookupSingleSourceWord,
  translateLineForSource,
  translateParagraphForSource,
} from '../engine/translator';
import { SpeechMode, useOfflineSpeech } from '../hooks/useOfflineSpeech';
import { useUiLang } from '../engine/uiLang';
import { loadReaderViewMode, saveReaderViewMode, splitOversizedTextBlocks } from '../engine/spelling';
import { BookPageView } from './BookPageView';

export interface ReaderBookContext {
  bookId?: string;
  chapterId?: string;
  bookTitle: string;
  chapterIndex: number;
  totalChapters: number;
  indexLabel?: string;
  pageLabel?: string;
  isCompleted: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleComplete: () => void;
  onBackToBook: () => void;
}

interface ChapterReaderProps {
  title: string;
  rawText: string;
  sourceImage?: string | null;
  preferOnline?: boolean;
  connectionMode?: 'auto' | 'online' | 'offline';
  onChangeConnectionMode?: (mode: 'auto' | 'online' | 'offline') => void;
  targetLang?: TargetLangCode;
  onChangeTargetLang?: (lang: TargetLangCode) => void;
  sourceLang?: SourceLangCode;
  sourceNotice?: string | null;
  bookContext?: ReaderBookContext;
  onChangeSourceLang?: (lang: SourceLangCode) => void;
  onUpdateText: (newTitle: string, newText: string) => void;
  onSaveChapter: (title: string, rawText: string) => void;
  onBackToScan: () => void;
  isWordSaved: (word: string, sourceLang?: SourceLangCode) => boolean;
  onToggleSaveWord: (item: {
    word: string;
    pron: string;
    hindi: string;
    sourceLang?: SourceLangCode;
  }) => void;
}

type ReaderPane = 'all' | 'english' | 'pron' | 'hindi';

export const ChapterReader: React.FC<ChapterReaderProps> = ({
  title,
  rawText,
  sourceImage = null,
  preferOnline = false,
  connectionMode = 'auto',
  onChangeConnectionMode,
  targetLang = 'hi',
  onChangeTargetLang,
  sourceLang = 'en',
  sourceNotice = null,
  bookContext,
  onChangeSourceLang,
  onUpdateText,
  onSaveChapter,
  onBackToScan,
  isWordSaved,
  onToggleSaveWord,
}) => {
  const { uiLang, t } = useUiLang();
  const langInfo = getTargetLanguage(targetLang);
  const srcInfo = getSourceLanguage(sourceLang);
  const targetName = uiLang === 'en' ? langInfo.nativeName : langInfo.labelHi;
  const srcName = uiLang === 'en' ? srcInfo.nativeName : srcInfo.labelHi;
  const uiMsg = (en: string, gu: string, hi: string) =>
    uiLang === 'en' ? en : uiLang === 'gu' ? gu : hi;
  const isHindi = targetLang === 'hi';
  const isEnglishSource = sourceLang === 'en';
  const useLocalDict = isEnglishSource && isHindi;
  const needsOnlineRoman =
    !isEnglishSource &&
    srcInfo.scriptFamily !== 'latin' &&
    srcInfo.scriptFamily !== 'devanagari';
  const sourceHasOnlineTts =
    isEnglishSource || sourceLang === 'sa' || Boolean(srcInfo.onlineTtsCode);
  const pronIsDeva = langInfo.isDevanagari || !langInfo.translitPronToOwnScript;
  const pronIsRtl = Boolean(langInfo.translitPronToOwnScript && langInfo.rtl);
  const [viewMode, setViewMode] = useState<'book' | 'study'>(() => loadReaderViewMode());
  const [activePane, setActivePane] = useState<ReaderPane>('all');
  const [onlineHindiMap, setOnlineHindiMap] = useState<Record<string, string>>({});
  const [onlineWordMap, setOnlineWordMap] = useState<Record<string, string>>({});
  const [onlineRomanMap, setOnlineRomanMap] = useState<Record<string, string>>({});
  const [isEnhancingOnline, setIsEnhancingOnline] = useState(false);
  const [onlineRetryNonce, setOnlineRetryNonce] = useState(0);
  const [isLookingUpWord, setIsLookingUpWord] = useState(false);
  const [wordSearchQuery, setWordSearchQuery] = useState('');
  const [showLineMode, setShowLineMode] = useState(false);
  const [showSourcePhoto, setShowSourcePhoto] = useState(false);
  const [showWordsDrawer, setShowWordsDrawer] = useState(false);
  const [selectedWord, setSelectedWord] = useState<WordToken | null>(null);
  const [selectedWordLoc, setSelectedWordLoc] = useState<{
    blockIndex: number;
    sentenceIndex?: number;
    charOffset: number;
  } | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftText, setDraftText] = useState(rawText);
  const [justSaved, setJustSaved] = useState(false);
  const [tickedWords, setTickedWords] = useState<
    Array<{ word: string; pron: string; hindi: string }>
  >(() => {
    try {
      const saved = localStorage.getItem('padhoguide_ticked_words_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const activeSentenceRef = useRef<HTMLDivElement | null>(null);
  const activePronRef = useRef<HTMLDivElement | null>(null);
  const activeHindiRef = useRef<HTMLSpanElement | null>(null);
  const activeLineCardRef = useRef<HTMLElement | null>(null);
  const lastCenteredKeyRef = useRef<string | null>(null);
  const readerContainerRef = useRef<HTMLDivElement | null>(null);
  const targetLangRef = useRef<TargetLangCode>(targetLang);
  const sourceLangRef = useRef<SourceLangCode>(sourceLang);
  const wordLookupSeqRef = useRef(0);
  const requestedPageSentsRef = useRef<Set<string>>(new Set());
  targetLangRef.current = targetLang;
  sourceLangRef.current = sourceLang;

  const switchViewMode = useCallback((next: 'book' | 'study') => {
    setViewMode(next);
    saveReaderViewMode(next);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('padhoguide_ticked_words_v1', JSON.stringify(tickedWords));
    } catch {
      // ignore storage errors
    }
  }, [tickedWords]);

  const {
    isSupported: speechSupported,
    hasHindiVoice,
    audioNotice,
    clearAudioNotice,
    hindiVoices,
    hindiVoiceName,
    setHindiVoiceName,
    isSpeakingAll,
    isPaused,
    speechMode,
    activePhase,
    setSpeechMode,
    startMarker,
    activeLineIndex,
    activeSentenceRange,
    activeWordCharIndex,
    autoStopLines,
    setAutoStopLines,
    rate,
    setRate,
    voiceBoost,
    setVoiceBoost,
    voices,
    voiceName,
    setVoiceName,
    speakWord,
    speakWordSlowRepeat,
    speakWordBreakdown,
    spellWordAloud,
    speakWordInHindi,
    speakHindiBlock,
    speakEnglishTest,
    speakTickedList,
    speakLine,
    playChapter,
    playFrom,
    pause,
    resume,
    stop,
  } = useOfflineSpeech(preferOnline, targetLang, sourceLang, uiLang);

  const offlineParagraphs: TranslatedParagraph[] = useMemo(() => {
    const rawBlocks = splitIntoParagraphsForSource(rawText, sourceLang);
    const blocks = rawBlocks.flatMap((b) => splitOversizedTextBlocks(b, 1400));
    return blocks.map((block, idx) => translateParagraphForSource(block, idx, sourceLang));
  }, [rawText, sourceLang]);

  const offlineLines: TranslatedLine[] = useMemo(() => {
    if (viewMode === 'book' && !showLineMode) return [];
    const rawLines = splitIntoReadableLinesForSource(rawText, sourceLang);
    return rawLines.map((line, idx) => translateLineForSource(line, idx, sourceLang));
  }, [rawText, showLineMode, sourceLang, viewMode]);

  // Normalize whitespace consistently so multi-line scanned sentences always match cache keys
  const normKey = (s: string) => s.replace(/\s+/g, ' ').trim();

  // Reset per-language maps and stop playback when targetLang or sourceLang changes
  useEffect(() => {
    stop();
    const cachedSents: Record<string, string> = {};
    for (const p of offlineParagraphs) {
      for (const s of p.sentences) {
        const key = normKey(s.english);
        const hit = key ? getCachedOnlineTranslation(key, targetLang, sourceLang) : null;
        if (hit) cachedSents[key] = hit;
      }
    }
    for (const l of offlineLines) {
      const key = normKey(l.english);
      const hit = key ? getCachedOnlineTranslation(key, targetLang, sourceLang) : null;
      if (hit) cachedSents[key] = hit;
    }
    setOnlineHindiMap(cachedSents);

    const cachedWords: Record<string, string> = {};
    for (const p of offlineParagraphs) {
      for (const w of p.words) {
        if (!w.clean) continue;
        const hit = getCachedOnlineWordTranslation(w.clean, targetLang, sourceLang);
        if (hit) cachedWords[w.clean] = hit;
      }
    }
    setOnlineWordMap(cachedWords);
    setOnlineRomanMap({});
    setSelectedWord(null);
    setIsLookingUpWord(false);
    wordLookupSeqRef.current += 1;
  }, [targetLang, sourceLang, offlineParagraphs, offlineLines, stop]);

  // Reset page translation deduplication when text, language pair, or retry nonce changes
  useEffect(() => {
    requestedPageSentsRef.current.clear();
  }, [rawText, targetLang, sourceLang, onlineRetryNonce, preferOnline]);

  // Fetch sentence translations first (skipped in book view where current page translates on demand)
  useEffect(() => {
    if (!preferOnline || viewMode === 'book') {
      if (!preferOnline) setIsEnhancingOnline(false);
      return;
    }
    const sentenceSet = new Set<string>();
    if (showLineMode) {
      for (const l of offlineLines) {
        const k = normKey(l.english);
        if (k) sentenceSet.add(k);
      }
    } else {
      for (const p of offlineParagraphs) {
        for (const s of p.sentences) {
          const k = normKey(s.english);
          if (k) sentenceSet.add(k);
        }
      }
    }
    const uniqueSentences = Array.from(sentenceSet);
    if (uniqueSentences.length === 0) return;

    const controller = new AbortController();
    setIsEnhancingOnline(true);
    translateSentencesOnline(uniqueSentences, controller.signal, targetLang, sourceLang)
      .then((map) => {
        if (!controller.signal.aborted && Object.keys(map).length > 0) {
          setOnlineHindiMap((prev) => ({ ...prev, ...map }));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsEnhancingOnline(false);
        }
      });

    return () => controller.abort();
  }, [
    preferOnline,
    offlineParagraphs,
    offlineLines,
    showLineMode,
    targetLang,
    sourceLang,
    onlineRetryNonce,
    viewMode,
  ]);

  // Only batch-fetch word meanings when the user actually opens the Words drawer
  // (avoids starving sentence translations with 40+ concurrent API calls on load)
  useEffect(() => {
    if (!preferOnline || !showWordsDrawer) return;
    const missingSet = new Set<string>();
    for (const p of offlineParagraphs) {
      for (const w of p.words) {
        if (w.clean && (!useLocalDict || !w.foundInDict) && !onlineWordMap[w.clean]) {
          missingSet.add(w.clean);
        }
      }
    }
    const missingWords = Array.from(missingSet);
    if (missingWords.length === 0) return;

    const controller = new AbortController();
    translateWordsOnline(missingWords, controller.signal, targetLang, sourceLang).then((map) => {
      if (!controller.signal.aborted && Object.keys(map).length > 0) {
        setOnlineWordMap((prev) => ({ ...prev, ...map }));
      }
    });
    return () => controller.abort();
  }, [preferOnline, showWordsDrawer, offlineParagraphs, useLocalDict, targetLang, sourceLang]);

  const enrichWordToken = useCallback(
    (w: WordToken): WordToken => {
      const rm = w.clean ? onlineRomanMap[w.clean] : undefined;
      const basePron =
        !isEnglishSource && rm
          ? sourceWordToDevanagari(w.clean, sourceLang, rm)
          : w.pron;
      const localPron = basePron ? transliterateDevanagari(basePron, targetLang) : basePron;
      if (!w.clean) return { ...w, pron: localPron };
      if ((sourceLang as string) === (targetLang as string)) {
        return { ...w, pron: localPron, hindi: w.clean, foundInDict: true };
      }
      const onlineMeaning = onlineWordMap[w.clean];
      if (useLocalDict) {
        if (w.foundInDict) return w;
        if (onlineMeaning) {
          return { ...w, hindi: onlineMeaning, foundInDict: true };
        }
        return w;
      }
      if (onlineMeaning) {
        return { ...w, pron: localPron, hindi: onlineMeaning, foundInDict: true };
      }
      return { ...w, pron: localPron, hindi: '', foundInDict: false };
    },
    [isEnglishSource, onlineRomanMap, onlineWordMap, sourceLang, targetLang, useLocalDict]
  );

  const paragraphs: TranslatedParagraph[] = useMemo(() => {
    const hasWordUpdates =
      !useLocalDict ||
      Object.keys(onlineWordMap).length > 0 ||
      Object.keys(onlineRomanMap).length > 0;
    const hasOnlineSents = Object.keys(onlineHindiMap).length > 0;
    if (!preferOnline && useLocalDict && !hasWordUpdates && !hasOnlineSents) {
      return offlineParagraphs;
    }
    return offlineParagraphs.map((para) => {
      const updatedSentences = para.sentences.map((s) => {
        const translated = onlineHindiMap[normKey(s.english)];
        const updatedWords = hasWordUpdates ? s.words.map(enrichWordToken) : s.words;
        return {
          ...s,
          // NEVER leak English->Hindi offline text when source != English or target != Hindi!
          hindi: useLocalDict
            ? translated || s.hindi
            : (sourceLang as string) === (targetLang as string)
              ? s.english
              : translated || '',
          words: updatedWords,
        };
      });
      const updatedPhotoLines = hasWordUpdates
        ? para.photoLines.map((pl) => ({
            ...pl,
            pronunciation: transliterateDevanagari(pl.pronunciation, targetLang),
            tokens: pl.tokens.map((span) => ({
              ...span,
              token: enrichWordToken(span.token),
            })),
          }))
        : para.photoLines;
      return {
        ...para,
        pronunciation: transliterateDevanagari(para.pronunciation, targetLang),
        words: hasWordUpdates ? para.words.map(enrichWordToken) : para.words,
        sentences: updatedSentences,
        photoLines: updatedPhotoLines,
        hindi: updatedSentences.map((s) => s.hindi).filter(Boolean).join(' '),
      };
    });
  }, [
    enrichWordToken,
    offlineParagraphs,
    onlineHindiMap,
    onlineRomanMap,
    onlineWordMap,
    preferOnline,
    sourceLang,
    targetLang,
    useLocalDict,
  ]);

  const lines: TranslatedLine[] = useMemo(() => {
    const hasWordUpdates =
      !useLocalDict ||
      Object.keys(onlineWordMap).length > 0 ||
      Object.keys(onlineRomanMap).length > 0;
    if (!preferOnline && useLocalDict) return offlineLines;
    return offlineLines.map((l) => {
      const translated = onlineHindiMap[normKey(l.english)];
      return {
        ...l,
        pronunciation: transliterateDevanagari(l.pronunciation, targetLang),
        hindi: useLocalDict
          ? translated || l.hindi
          : (sourceLang as string) === (targetLang as string)
            ? l.english
            : translated || '',
        words: hasWordUpdates ? l.words.map(enrichWordToken) : l.words,
      };
    });
  }, [
    enrichWordToken,
    offlineLines,
    onlineHindiMap,
    onlineRomanMap,
    onlineWordMap,
    preferOnline,
    sourceLang,
    targetLang,
    useLocalDict,
  ]);

  const hasOnlineEnhanced = showLineMode
    ? lines.some((l) => Boolean(onlineHindiMap[normKey(l.english)]))
    : paragraphs.some((p) => p.sentences.some((s) => Boolean(onlineHindiMap[normKey(s.english)])));

  const hasMissingTargetTranslations =
    !useLocalDict &&
    (sourceLang as string) !== (targetLang as string) &&
    (showLineMode
      ? lines.some((l) => !l.hindi.trim())
      : paragraphs.some((p) => p.sentences.some((s) => !s.hindi.trim())));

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

  const currentHindiBlocks = useMemo(
    () => (!showLineMode ? paragraphs.map((p) => p.hindi) : lines.map((l) => l.hindi)),
    [lines, paragraphs, showLineMode]
  );

  const currentHindiSentences = useMemo(
    () =>
      !showLineMode
        ? paragraphs.map((p) => p.sentences.map((s) => s.hindi))
        : lines.map((l) => [l.hindi]),
    [lines, paragraphs, showLineMode]
  );

  const tickedSet = useMemo(
    () => new Set(tickedWords.map((t) => t.word.toLowerCase())),
    [tickedWords]
  );

  const toggleTickWord = (item: { word: string; pron: string; hindi: string }) => {
    const key = item.word.toLowerCase();
    setTickedWords((prev) => {
      if (prev.some((w) => w.word.toLowerCase() === key)) {
        return prev.filter((w) => w.word.toLowerCase() !== key);
      }
      return [{ word: key, pron: item.pron, hindi: item.hindi }, ...prev].slice(0, 40);
    });
  };

  // Auto-fit font size so every scanned photo line stays on 1 exact line without horizontal clipping
  useEffect(() => {
    const el = readerContainerRef.current;
    if (!el || typeof document === 'undefined') return;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const allPhotoLines = paragraphs.flatMap((p) => p.photoLines);
    let maxEnAt16 = 0;
    let maxPronAt16 = 0;

    ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
    for (const pl of allPhotoLines) {
      const tokenWidths = pl.tokens.reduce(
        (sum, span) => sum + ctx.measureText(span.token.raw).width + 4,
        0
      );
      const gaps = Math.max(0, pl.tokens.length - 1) * (0.22 * 16);
      const w = (tokenWidths + gaps) * 1.07 + 8;
      if (w > maxEnAt16) maxEnAt16 = w;
    }

    ctx.font = '500 16px "Noto Sans Devanagari", system-ui, sans-serif';
    for (const pl of allPhotoLines) {
      const tokenWidths = pl.tokens.reduce((sum, span) => {
        const pMatch = span.token.raw.match(/([.,!?;:]+)$/);
        const p = pMatch ? (pMatch[1] === '.' && pronIsDeva ? '।' : pMatch[1]) : '';
        const text = span.token.pron ? `${span.token.pron}${p}` : span.token.raw;
        return sum + ctx.measureText(text).width + 2;
      }, 0);
      const gaps = Math.max(0, pl.tokens.length - 1) * (0.24 * 16);
      const w = (tokenWidths + gaps) * (pronIsDeva ? 1.07 : 1.12) + 8;
      if (w > maxPronAt16) maxPronAt16 = w;
    }

    let lastAppliedWidth = -1;
    let rafId: number | null = null;

    const applyFittedSizes = () => {
      const boxWidth = el.clientWidth;
      if (!boxWidth || boxWidth === lastAppliedWidth) return;
      lastAppliedWidth = boxWidth;

      // Full-width card: 28px padding + 2px border + 20px line-no + 6px gap + 10px safety buffer
      const availFull = Math.max(180, boxWidth - 66);
      // Line-by-line card also reserves right-side audio buttons + inner padding
      const availLine = Math.max(130, boxWidth - 144);

      const isWide = boxWidth >= 560;
      const maxEnFull = isWide ? 20 : 15;
      const maxPronFull = isWide ? 19 : 15;
      const maxEnLine = isWide ? 18 : 14;
      const maxPronLine = isWide ? 17 : 13;

      const fitEnFull =
        maxEnAt16 > 0 ? Math.min(maxEnFull, Math.max(8, (availFull / maxEnAt16) * 16)) : 14;
      const fitPronFull =
        maxPronAt16 > 0 ? Math.min(maxPronFull, Math.max(8, (availFull / maxPronAt16) * 16)) : 14;
      const fitEnLine =
        maxEnAt16 > 0 ? Math.min(maxEnLine, Math.max(7.5, (availLine / maxEnAt16) * 16)) : 13;
      const fitPronLine =
        maxPronAt16 > 0 ? Math.min(maxPronLine, Math.max(7.5, (availLine / maxPronAt16) * 16)) : 12;

      el.style.setProperty('--pg-en-size', `${fitEnFull.toFixed(2)}px`);
      el.style.setProperty('--pg-pron-size', `${fitPronFull.toFixed(2)}px`);
      el.style.setProperty('--pg-line-en-size', `${fitEnLine.toFixed(2)}px`);
      el.style.setProperty('--pg-line-pron-size', `${fitPronLine.toFixed(2)}px`);
    };

    const scheduleUpdate = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applyFittedSizes();
      });
    };

    applyFittedSizes();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(scheduleUpdate);
      ro.observe(el);
      return () => {
        ro.disconnect();
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    }
    window.addEventListener('resize', scheduleUpdate);
    return () => {
      window.removeEventListener('resize', scheduleUpdate);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [paragraphs, pronIsDeva]);

  const activePhotoLineIdx = useMemo(() => {
    if (!activeSentenceRange || showLineMode) return null;
    const para = paragraphs[activeSentenceRange.blockIndex];
    if (!para) return null;

    if (activeWordCharIndex !== null) {
      for (let i = 0; i < para.photoLines.length; i++) {
        if (
          para.photoLines[i].tokens.some(
            (t) =>
              t.sentenceIndex === activeSentenceRange.sentenceIndex &&
              activeWordCharIndex >= t.charStart &&
              activeWordCharIndex < t.charEnd
          )
        ) {
          return { pIdx: activeSentenceRange.blockIndex, lIdx: i };
        }
      }
    }

    for (let i = 0; i < para.photoLines.length; i++) {
      if (
        para.photoLines[i].tokens.some(
          (t) => t.sentenceIndex === activeSentenceRange.sentenceIndex
        )
      ) {
        return { pIdx: activeSentenceRange.blockIndex, lIdx: i };
      }
    }
    return null;
  }, [activeSentenceRange, activeWordCharIndex, paragraphs, showLineMode]);

  // Smoothly scroll the currently spoken line into the exact middle of the display
  useEffect(() => {
    if (!isSpeakingAll && !isPaused && !activeSentenceRange && activeLineIndex === null) {
      lastCenteredKeyRef.current = null;
      return;
    }

    let targetEl: HTMLElement | null = null;
    let key: string | null = null;

    if (showLineMode && activeLineIndex !== null) {
      targetEl = activeLineCardRef.current;
      key = `card-${activeLineIndex}`;
    } else if (!showLineMode && activeSentenceRange) {
      const pIdx = activeSentenceRange.blockIndex;
      const sIdx = activeSentenceRange.sentenceIndex;
      if (activePane === 'hindi' || (activePane === 'all' && speechMode === 'hi')) {
        targetEl = activeHindiRef.current;
        key = `hi-${pIdx}-${sIdx}`;
      } else if (activePane === 'pron' && activePhotoLineIdx) {
        targetEl = activePronRef.current;
        key = `pron-${activePhotoLineIdx.pIdx}-${activePhotoLineIdx.lIdx}`;
      } else if (activePhotoLineIdx) {
        targetEl = activeSentenceRef.current;
        key = `en-${activePhotoLineIdx.pIdx}-${activePhotoLineIdx.lIdx}`;
      }
    }

    if (targetEl && key && key !== lastCenteredKeyRef.current) {
      lastCenteredKeyRef.current = key;
      targetEl.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      });
    }
  }, [
    activeLineIndex,
    activePane,
    activePhotoLineIdx,
    activeSentenceRange,
    isPaused,
    isSpeakingAll,
    showLineMode,
    speechMode,
  ]);

  const retryOnlineTranslations = () => {
    setOnlineRetryNonce((n) => n + 1);
  };

  // Ensures target-language translations are loaded before speaking so Play never silently skips empty text
  const resolveTranslationsForSpeech = async (
    forLineMode: boolean
  ): Promise<{ hindiBlocks: string[]; hindiSentences: string[][] }> => {
    if (useLocalDict) {
      return {
        hindiBlocks: forLineMode ? lines.map((l) => l.hindi) : paragraphs.map((p) => p.hindi),
        hindiSentences: forLineMode
          ? lines.map((l) => [l.hindi])
          : paragraphs.map((p) => p.sentences.map((s) => s.hindi)),
      };
    }

    const needed = forLineMode
      ? offlineLines.map((l) => normKey(l.english)).filter(Boolean)
      : offlineParagraphs.flatMap((p) => p.sentences.map((s) => normKey(s.english)).filter(Boolean));
    const missing = Array.from(new Set(needed.filter((k) => !onlineHindiMap[k])));

    let mergedMap = onlineHindiMap;
    if (missing.length > 0 && preferOnline) {
      setIsEnhancingOnline(true);
      try {
        const fetched = await translateSentencesOnline(missing, undefined, targetLang, sourceLang);
        if (Object.keys(fetched).length > 0) {
          mergedMap = { ...onlineHindiMap, ...fetched };
          setOnlineHindiMap((prev) => ({ ...prev, ...fetched }));
        }
      } finally {
        setIsEnhancingOnline(false);
      }
    }

    if (forLineMode) {
      const lineTrs = offlineLines.map((l) => mergedMap[normKey(l.english)] || '');
      return {
        hindiBlocks: lineTrs,
        hindiSentences: lineTrs.map((t) => [t]),
      };
    }

    const paraSents = offlineParagraphs.map((p) =>
      p.sentences.map((s) => mergedMap[normKey(s.english)] || '')
    );
    return {
      hindiBlocks: paraSents.map((arr) => arr.filter(Boolean).join(' ')),
      hindiSentences: paraSents,
    };
  };

  const handlePlayFullPage = async (modeOverride?: SpeechMode) => {
    unlockOnlineAudio();
    const reqLang = targetLang;
    const reqSrc = sourceLang;
    const effectiveMode = modeOverride ?? speechMode;
    if (!useLocalDict && effectiveMode !== 'en' && hasMissingTargetTranslations && preferOnline) {
      const { hindiBlocks, hindiSentences } = await resolveTranslationsForSpeech(showLineMode);
      if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
      playChapter(currentSpeechBlocks, hindiBlocks, modeOverride, hindiSentences);
      return;
    }
    playChapter(currentSpeechBlocks, currentHindiBlocks, modeOverride, currentHindiSentences);
  };

  const handleResumeHere = async () => {
    unlockOnlineAudio();
    const reqLang = targetLang;
    const reqSrc = sourceLang;
    if (!useLocalDict && speechMode !== 'en' && hasMissingTargetTranslations && preferOnline) {
      const { hindiBlocks, hindiSentences } = await resolveTranslationsForSpeech(showLineMode);
      if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
      resume(currentSpeechBlocks, hindiBlocks, hindiSentences);
      return;
    }
    resume(currentSpeechBlocks, currentHindiBlocks, currentHindiSentences);
  };

  const handleSpeakSingleSentence = async (
    english: string,
    blockIdx: number,
    existingTarget: string,
    forceBoth = true
  ) => {
    unlockOnlineAudio();
    const reqLang = targetLang;
    const reqSrc = sourceLang;
    let targetText = existingTarget;
    if (!useLocalDict && !targetText.trim() && preferOnline) {
      const key = normKey(english);
      setIsEnhancingOnline(true);
      try {
        const fetched = await translateSentencesOnline([key], undefined, reqLang, reqSrc);
        if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
        if (fetched[key]) {
          targetText = fetched[key];
          setOnlineHindiMap((prev) => ({ ...prev, ...fetched }));
        }
      } finally {
        if (targetLangRef.current === reqLang && sourceLangRef.current === reqSrc) {
          setIsEnhancingOnline(false);
        }
      }
    }
    if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
    speakLine(english, blockIdx, targetText, forceBoth);
  };

  const handleSpeakAllTranslation = async () => {
    unlockOnlineAudio();
    const reqLang = targetLang;
    const reqSrc = sourceLang;
    if (!useLocalDict && hasMissingTargetTranslations && preferOnline) {
      const { hindiBlocks } = await resolveTranslationsForSpeech(false);
      if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
      speakHindiBlock(hindiBlocks.filter(Boolean).join(' '));
      return;
    }
    speakHindiBlock(paragraphs.map((p) => p.hindi).filter(Boolean).join(' '));
  };

  const handleWordClick = (
    word: WordToken,
    loc?: { blockIndex: number; sentenceIndex?: number; charOffset: number }
  ) => {
    const resolvedToken = enrichWordToken(word);
    setSelectedWord(resolvedToken);
    setSelectedWordLoc(loc ?? null);
    const reqSeq = ++wordLookupSeqRef.current;
    const reqLang = targetLang;
    const reqSrc = sourceLang;
    if (resolvedToken.clean) {
      const targetClean = resolvedToken.clean;
      speakWord(targetClean);

      if (needsOnlineRoman && preferOnline && !onlineRomanMap[targetClean]) {
        fetchWordRomanizationOnline(targetClean, reqSrc).then((rm) => {
          if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
          if (!rm) return;
          setOnlineRomanMap((prev) => ({ ...prev, [targetClean]: rm }));
          const betterPron = transliterateDevanagari(
            sourceWordToDevanagari(targetClean, reqSrc, rm),
            reqLang
          );
          if (wordLookupSeqRef.current === reqSeq && betterPron) {
            setSelectedWord((curr) =>
              curr && curr.clean === targetClean ? { ...curr, pron: betterPron } : curr
            );
          }
        });
      }

      if (!resolvedToken.foundInDict && preferOnline) {
        setIsLookingUpWord(true);
        translateWordOnline(targetClean, undefined, reqLang, reqSrc)
          .then((meaning) => {
            if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
            if (meaning) {
              setOnlineWordMap((prev) => ({ ...prev, [targetClean]: meaning }));
              if (wordLookupSeqRef.current === reqSeq) {
                setSelectedWord((curr) =>
                  curr && curr.clean === targetClean
                    ? { ...curr, hindi: meaning, foundInDict: true }
                    : curr
                );
              }
            }
          })
          .finally(() => {
            if (wordLookupSeqRef.current === reqSeq) {
              setIsLookingUpWord(false);
            }
          });
      } else {
        setIsLookingUpWord(false);
      }
    } else {
      setIsLookingUpWord(false);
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

  const paragraphLineOffsets = useMemo(() => {
    const offsets: number[] = [];
    let running = 0;
    for (const p of paragraphs) {
      offsets.push(running);
      running += p.photoLines.length;
    }
    return offsets;
  }, [paragraphs]);

  const chapterKey = bookContext
    ? `${bookContext.bookId || bookContext.bookTitle}:${bookContext.chapterId || bookContext.chapterIndex}:${title}`
    : `single:${title}`;

  const handleRequestPageTranslation = useCallback(
    (sentences: string[]) => {
      if (!preferOnline) return;
      if ((sourceLang as string) === (targetLang as string)) return;
      const missing = Array.from(
        new Set(
          sentences
            .map((s) => normKey(s))
            .filter(
              (k) => k && !onlineHindiMap[k] && !requestedPageSentsRef.current.has(k)
            )
        )
      );
      if (missing.length === 0) return;
      for (const k of missing) requestedPageSentsRef.current.add(k);
      const reqLang = targetLang;
      const reqSrc = sourceLang;
      setIsEnhancingOnline(true);
      translateSentencesOnline(missing, undefined, reqLang, reqSrc)
        .then((map) => {
          if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
          if (Object.keys(map).length > 0) {
            setOnlineHindiMap((prev) => ({ ...prev, ...map }));
          }
        })
        .finally(() => {
          if (targetLangRef.current === reqLang && sourceLangRef.current === reqSrc) {
            setIsEnhancingOnline(false);
          }
        });
    },
    [onlineHindiMap, preferOnline, sourceLang, targetLang]
  );

  const handlePlayBookPage = useCallback(
    (startParaIdx: number, startSentIdx: number, totalSents: number) => {
      unlockOnlineAudio();
      const paraBlocks = paragraphs.map((p) => p.english);
      const paraHindiBlocks = paragraphs.map((p) => p.hindi);
      const paraHindiSents = paragraphs.map((p) => p.sentences.map((s) => s.hindi));
      const effectiveMode: SpeechMode =
        (sourceLang as string) === (targetLang as string) ? 'en' : speechMode;
      playFrom(
        paraBlocks,
        startParaIdx,
        Math.max(0, startSentIdx),
        Math.max(1, totalSents),
        paraHindiBlocks,
        effectiveMode,
        paraHindiSents
      );
    },
    [paragraphs, playFrom, sourceLang, speechMode, targetLang]
  );

  if (viewMode === 'book' && !isEditing) {
    return (
      <div
        ref={readerContainerRef}
        className="w-full max-w-full min-w-0 overflow-x-hidden flex-1 flex flex-col"
      >
        <BookPageView
          chapterKey={chapterKey}
          title={title}
          bookId={bookContext?.bookId}
          chapterId={bookContext?.chapterId}
          bookTitle={bookContext?.bookTitle}
          chapterIndexLabel={
            bookContext
              ? bookContext.indexLabel ||
                `${bookContext.chapterIndex + 1}/${bookContext.totalChapters}`
              : undefined
          }
          pageBadgeLabel={bookContext?.pageLabel}
          paragraphs={paragraphs}
          sourceLang={sourceLang}
          targetLang={targetLang}
          connectionMode={connectionMode}
          onChangeConnectionMode={onChangeConnectionMode}
          onChangeTargetLang={onChangeTargetLang}
          preferOnline={preferOnline}
          isTranslatingOnline={isEnhancingOnline}
          selectedWord={selectedWord}
          isLookingUpWord={isLookingUpWord}
          isSpeakingAll={isSpeakingAll}
          isPaused={isPaused}
          speechSupported={speechSupported}
          speechMode={speechMode}
          onChangeSpeechMode={setSpeechMode}
          speechRate={rate}
          onChangeSpeechRate={setRate}
          targetVoices={hindiVoices}
          selectedTargetVoice={hindiVoiceName}
          onChangeTargetVoice={setHindiVoiceName}
          activeSentenceRange={activeSentenceRange}
          activeWordCharIndex={activeWordCharIndex}
          hasPrevChapter={bookContext?.hasPrev}
          hasNextChapter={bookContext?.hasNext}
          isCompleted={bookContext?.isCompleted}
          justSaved={justSaved}
          onBack={() => {
            stop();
            if (bookContext) {
              bookContext.onBackToBook();
            } else {
              onBackToScan();
            }
          }}
          onEdit={() => {
            setDraftTitle(title);
            setDraftText(rawText);
            setIsEditing(true);
          }}
          onSaveChapter={handleSaveToLibrary}
          onToggleComplete={bookContext?.onToggleComplete}
          onPrevChapter={bookContext?.onPrev}
          onNextChapter={bookContext?.onNext}
          onWordTap={(token, loc) => handleWordClick(token, loc)}
          onCloseWord={() => setSelectedWord(null)}
          onSpeakWordSlow={(w) => speakWordSlowRepeat(w)}
          onSpeakWordParts={(chunks, w) => speakWordBreakdown(chunks, w)}
          onSpellWord={(w) => spellWordAloud(w)}
          onSpeakWordMeaning={async (tok) => {
            unlockOnlineAudio();
            const reqLang = targetLang;
            const reqSrc = sourceLang;
            const reqSeq = ++wordLookupSeqRef.current;
            const targetClean = tok.clean;
            let meaning = tok.hindi;
            let found = tok.foundInDict;
            if (!found && preferOnline && targetClean) {
              setIsLookingUpWord(true);
              const fetched = await translateWordOnline(
                targetClean,
                undefined,
                reqLang,
                reqSrc
              );
              if (wordLookupSeqRef.current === reqSeq) setIsLookingUpWord(false);
              if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
              if (fetched) {
                meaning = fetched;
                found = true;
                setOnlineWordMap((prev) => ({ ...prev, [targetClean]: fetched }));
                if (wordLookupSeqRef.current === reqSeq) {
                  setSelectedWord((curr) =>
                    curr && curr.clean === targetClean
                      ? { ...curr, hindi: fetched, foundInDict: true }
                      : curr
                  );
                }
              }
            }
            if (targetLangRef.current !== reqLang) return;
            speakWordInHindi(targetClean, meaning, found);
          }}
          onPlayPage={handlePlayBookPage}
          onPause={pause}
          onResume={() => {
            unlockOnlineAudio();
            const paraBlocks = paragraphs.map((p) => p.english);
            const paraHindiBlocks = paragraphs.map((p) => p.hindi);
            const paraHindiSents = paragraphs.map((p) => p.sentences.map((s) => s.hindi));
            resume(paraBlocks, paraHindiBlocks, paraHindiSents);
          }}
          onStop={stop}
          onRequestPageTranslation={handleRequestPageTranslation}
          isWordSaved={isWordSaved}
          onToggleSaveWord={onToggleSaveWord}
          onSwitchToStudy={() => {
            stop();
            switchViewMode('study');
          }}
        />
      </div>
    );
  }

  return (
    <div ref={readerContainerRef} className="w-full max-w-full min-w-0 overflow-x-hidden space-y-2.5 pb-12">
      {/* Compact Mobile Top Controls */}
      <section className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                stop();
                if (bookContext) {
                  bookContext.onBackToBook();
                } else {
                  onBackToScan();
                }
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
              aria-label={bookContext ? t.backToAllBooks : t.back}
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
                stop();
                switchViewMode('book');
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" />
              {uiMsg('Book', 'પુસ્તક', 'किताब पेज')}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftTitle(title);
                setDraftText(rawText);
                setIsEditing((v) => !v);
              }}
              aria-label={t.editBtn}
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
              {t.backupSave}
            </button>
          </div>
        </div>

        {/* Book Chapter Navigation Bar (only shown when reading from My Books) */}
        {bookContext && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5">
            <button
              type="button"
              onClick={() => {
                stop();
                bookContext.onBackToBook();
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-950 hover:underline min-w-0 max-w-[200px] sm:max-w-[320px]"
            >
              <span className="truncate">
                {bookContext.bookTitle} · {bookContext.indexLabel || bookContext.chapterIndex + 1}/{bookContext.totalChapters}
              </span>
              {bookContext.pageLabel && (
                <span className="shrink-0 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {t.pageBadgePrefix} {bookContext.pageLabel}
                </span>
              )}
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={!bookContext.hasPrev}
                onClick={() => {
                  stop();
                  bookContext.onPrev();
                }}
                className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-indigo-200 bg-white px-2 text-[10px] font-semibold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40 whitespace-nowrap"
              >
                <ChevronLeft className="h-3 w-3" />
                {t.prev}
              </button>
              <button
                type="button"
                onClick={bookContext.onToggleComplete}
                className={`inline-flex h-7 items-center gap-0.5 rounded-lg border px-2 text-[10px] font-semibold whitespace-nowrap ${
                  bookContext.isCompleted
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50'
                }`}
              >
                <Check className="h-3 w-3" />
                {bookContext.isCompleted ? t.chapterDoneShort : t.markDoneShort}
              </button>
              <button
                type="button"
                disabled={!bookContext.hasNext}
                onClick={() => {
                  stop();
                  bookContext.onNext();
                }}
                className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-indigo-200 bg-white px-2 text-[10px] font-semibold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40 whitespace-nowrap"
              >
                {t.nextShort}
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* Detected Source Language Badge + 1-Tap Override */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-semibold text-slate-600 shrink-0">{t.textLabel}</span>
            <span className="font-bold text-blue-800 truncate">
              {srcName}
              {uiLang !== 'en' && srcInfo.nativeName !== srcInfo.labelHi
                ? ` (${srcInfo.nativeName})`
                : ''}
            </span>
          </div>
          {onChangeSourceLang && (
            <select
              aria-label={t.textLabel}
              value={sourceLang}
              onChange={(e) => onChangeSourceLang(e.target.value as SourceLangCode)}
              className="h-7 w-full sm:w-auto max-w-full min-w-0 rounded-md border border-slate-300 bg-white px-1.5 text-[10px] font-semibold text-slate-800 focus:border-blue-700 focus:outline-none"
            >
              {SOURCE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {uiLang === 'en' ? l.nativeName : `${l.labelHi} (${l.nativeName})`}
                </option>
              ))}
            </select>
          )}
        </div>
        {sourceNotice && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-relaxed font-medium text-amber-950">
            {sourceNotice}
          </p>
        )}
        {(sourceLang === 'zh-CN' || sourceLang === 'zh-TW') &&
          !preferOnline &&
          Object.keys(onlineRomanMap).length === 0 && (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] leading-relaxed text-slate-700">
              {uiMsg(
                'Turn on internet to load Pinyin pronunciation for Chinese characters (offline shows original text).',
                'ચીની અક્ષરોના ઉચ્ચારણ માટે ઇન્ટરનેટ ચાલુ કરો.',
                'चीनी अक्षरों का पिनयिन उच्चारण देखने के लिए इंटरनेट चालू करें (ऑफ़लाइन में केवल मूल चीनी अक्षर दिखते हैं)।'
              )}
            </p>
          )}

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
                    {t.pauseHere}
                  </button>
                  <button
                    type="button"
                    onClick={stop}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {t.installClose}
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
                    {t.resumeHere}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePlayFullPage()}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-blue-700 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                  >
                    {t.fromStart}
                  </button>
                  <button
                    type="button"
                    onClick={stop}
                    aria-label={t.reset}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handlePlayFullPage()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  {speechMode === 'hi'
                    ? t.listenInLang(targetName)
                    : speechMode === 'both'
                      ? t.listenLinePlusLang(targetName)
                      : t.listenFullPage}
                </button>
              )}
            </div>
          )}

          {speechSupported && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
                {[
                  { label: uiMsg('Slow', 'ધીમે', 'धीरे'), val: 0.65 },
                  { label: uiMsg('Normal', 'સામાન્ય', 'सामान्य'), val: 0.85 },
                  { label: uiMsg('Fast', 'ઝડપી', 'तेज़'), val: 1.05 },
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
              <button
                type="button"
                onClick={() =>
                  setVoiceBoost(
                    voiceBoost === 1 ? 2 : voiceBoost === 2 ? 3 : voiceBoost === 3 ? 4 : 1
                  )
                }
                title={t.boostTitle}
                aria-label={`${t.boostTitle} ${voiceBoost}×`}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  voiceBoost === 4
                    ? 'border-amber-600 bg-amber-500 text-white shadow-xs'
                    : voiceBoost === 3
                      ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                      : voiceBoost === 2
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Megaphone className="h-3.5 w-3.5 shrink-0" />
                <span className="tabular-nums">{`${voiceBoost}×`}</span>
              </button>
            </div>
          )}
        </div>

        {/* Speech Mode (English / Hindi Explain / Both) Row */}
        {speechSupported && (
          <div className="space-y-1 border-t border-slate-100 pt-2">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2 min-w-0">
              <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                {uiMsg('Audio language:', 'સાંભળવાની ભાષા:', 'सुनने की भाषा:')}
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 w-full sm:flex-1 sm:max-w-[420px] min-w-0">
                {[
                  { id: 'both' as SpeechMode, label: `1 + ${targetName}` },
                  { id: 'en' as SpeechMode, label: uiMsg(`${srcName} only`, `ફક્ત ${srcName}`, `सिर्फ़ ${srcName}`) },
                  { id: 'hi' as SpeechMode, label: uiMsg(`${targetName} only`, `ફક્ત ${targetName}`, `सिर्फ़ ${targetName}`) },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSpeechMode(m.id);
                      if (isSpeakingAll) {
                        handlePlayFullPage(m.id);
                      }
                    }}
                    className={`rounded-md px-1 py-1.5 text-[10px] leading-tight text-center font-semibold break-words min-w-0 ${
                      speechMode === m.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            {speechMode !== 'hi' && (preferOnline || voices.length > 0) && (
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2 pt-0.5 min-w-0">
                <span className="text-[10px] font-semibold text-slate-600 shrink-0">
                  {srcName} {uiMsg('voice:', 'અવાજ:', 'आवाज़:')}
                </span>
                <div className="flex items-center gap-1.5 w-full sm:flex-1 sm:max-w-[420px] min-w-0">
                  <select
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value)}
                    className="h-7 flex-1 min-w-0 w-full rounded-md border border-slate-200 bg-white px-2 text-[10px] font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
                  >
                    {preferOnline && isEnglishSource && (
                      <>
                        <option value={ONLINE_EN_IN_VOICE_ID}>
                          {uiMsg(
                            'Online Indian English (Auto)',
                            'ઓનલાઇન ભારતીય અંગ્રેજી (ઓટો)',
                            'ऑनलाइन भारतीय इंग्लिश (स्वतः)'
                          )}
                        </option>
                        <option value={ONLINE_EN_US_VOICE_ID}>
                          {uiMsg(
                            'Online English (US)',
                            'ઓનલાઇન અંગ્રેજી (US)',
                            'ऑनलाइन इंग्लिश (US)'
                          )}
                        </option>
                      </>
                    )}
                    {preferOnline && !isEnglishSource && sourceHasOnlineTts && (
                      <option value={ONLINE_EN_IN_VOICE_ID}>
                        {sourceLang === 'sa'
                          ? uiMsg(
                              'Online Devanagari voice (Auto)',
                              'ઓનલાઇન દેવનાગરી અવાજ (ઓટો)',
                              'ऑनलाइन देवनागरी आवाज़ (स्वतः)'
                            )
                          : uiMsg(
                              `Online clear ${srcName} voice (Auto)`,
                              `ઓનલાઇન સાફ ${srcName} અવાજ (ઓટો)`,
                              `ऑनलाइन साफ़ ${srcName} आवाज़ (स्वतः)`
                            )}
                      </option>
                    )}
                    {voices.map((v, idx) => (
                      <option key={`${v.voiceURI || v.name}-${v.lang}-${idx}`} value={v.name}>
                        {v.name}{' '}
                        {v.localService
                          ? uiMsg('(Offline)', '(ઓફલાઇન)', '(फ़ोन ऑफ़लाइन)')
                          : uiMsg('(Online)', '(ઓનલાઇન)', '(फ़ोन ऑनलाइन)')}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      speakEnglishTest(
                        isEnglishSource
                          ? 'Hello, this is clear English reading voice.'
                          : srcInfo.testPhrase
                      )
                    }
                    className="inline-flex h-7 items-center rounded-md border border-blue-300 bg-blue-50 px-2 text-[10px] font-semibold text-blue-900 hover:bg-blue-100 whitespace-nowrap shrink-0"
                  >
                    {uiMsg('Test', 'ટેસ્ટ', 'टेस्ट')}
                  </button>
                </div>
              </div>
            )}
            {speechMode !== 'en' &&
              ((preferOnline && langInfo.onlineTtsCode) || hindiVoices.length > 0) && (
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2 pt-0.5 min-w-0">
                  <span className="text-[10px] font-semibold text-slate-600 shrink-0">
                    {targetName} {uiMsg('voice:', 'અવાજ:', 'आवाज़:')}
                  </span>
                  <div className="flex items-center gap-1.5 w-full sm:flex-1 sm:max-w-[420px] min-w-0">
                    <select
                      value={hindiVoiceName}
                      onChange={(e) => setHindiVoiceName(e.target.value)}
                      className="h-7 flex-1 min-w-0 w-full rounded-md border border-slate-200 bg-white px-2 text-[10px] font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
                    >
                      {preferOnline && langInfo.onlineTtsCode && (
                        <option value={ONLINE_HINDI_VOICE_ID}>
                          {uiMsg(
                            `Online clear ${targetName} voice (Auto)`,
                            `ઓનલાઇન સાફ ${targetName} અવાજ (ઓટો)`,
                            `ऑनलाइन साफ़ ${targetName} आवाज़ (स्वतः)`
                          )}
                        </option>
                      )}
                      {hindiVoices.map((v, idx) => (
                        <option key={`${v.voiceURI || v.name}-${v.lang}-${idx}`} value={v.name}>
                          {v.name}{' '}
                          {v.localService
                            ? uiMsg('(Offline)', '(ઓફલાઇન)', '(फ़ोन ऑफ़लाइन)')
                            : uiMsg('(Online)', '(ઓનલાઇન)', '(फ़ोन ऑनलाइन)')}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => speakHindiBlock(langInfo.testPhrase)}
                      className="inline-flex h-7 items-center rounded-md border border-emerald-300 bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                    >
                      {uiMsg('Test', 'ટેસ્ટ', 'टेस्ट')}
                    </button>
                  </div>
                </div>
              )}
            {speechMode !== 'en' &&
              ((!preferOnline && !hasHindiVoice) ||
                (preferOnline && !langInfo.onlineTtsCode && !hasHindiVoice)) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] leading-relaxed font-medium text-amber-950">
                  {preferOnline && !langInfo.onlineTtsCode
                    ? uiMsg(
                        `Online audio for ${targetName} is unavailable. Written translation appears below; for voice download `,
                        `${targetName} નો ઓનલાઇન અવાજ ઉપલબ્ધ નથી. અવાજ માટે ફોનમાં `,
                        `${targetName} का ऑनलाइन ऑडियो उपलब्ध नहीं है। इसका लिखित अनुवाद ऊपर दिखेगा; आवाज़ के लिए फ़ोन में `
                      )
                    : uiMsg(
                        `Offline ${targetName} voice is not installed. Pick Auto/Online or install in `,
                        `ઓફલાઇન ${targetName} અવાજ ડાઉનલોડ નથી. "ઓટો / ઓનલાઇન" પસંદ કરો અથવા ફોનના `,
                        `ऑफ़लाइन ${targetName} आवाज़ आपके डिवाइस में डाउनलोड नहीं है। "ऑटो / ऑनलाइन" चुनें या फ़ोन की `
                      )}
                  <strong>
                    Settings → Text-to-speech output → Google Speech → Install voice data →{' '}
                    {langInfo.offlineHintHi}
                  </strong>
                  .
                </p>
              )}
            {audioNotice && (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] leading-relaxed font-medium text-rose-900">
                <span>{audioNotice}</span>
                <button
                  type="button"
                  onClick={clearAudioNotice}
                  aria-label={t.installClose}
                  className="shrink-0 rounded p-0.5 text-rose-700 hover:bg-rose-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Auto-Stop Line Limit + Tools Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
          {speechSupported && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
              <span className="px-1.5 text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                {uiMsg('Stop:', 'રોકો:', 'रुकें:')}
              </span>
              {[
                { label: t.fullPageOpt, val: null },
                { label: t.lines5Opt, val: 5 },
                { label: t.lines10Opt, val: 10 },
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
            {sourceImage && (
              <button
                type="button"
                onClick={() => setShowSourcePhoto((v) => !v)}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold whitespace-nowrap ${
                  showSourcePhoto
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                {t.sourcePhotoBtn}
              </button>
            )}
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
              {t.wordsBtn} ({uniqueWords.length})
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
              {showLineMode ? t.together : t.byLine}
            </button>
          </div>
        </div>

        {/* Optional Original Scanned Photo Drawer for 1:1 Line Comparison */}
        {sourceImage && showSourcePhoto && (
          <div className="space-y-1.5 border-t border-slate-100 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600">
                {t.sourcePhotoLabel}
              </span>
              <button
                type="button"
                onClick={() => setShowSourcePhoto(false)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                {t.hideMeaning}
              </button>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900/5">
              <img
                src={sourceImage}
                alt={t.sourcePhotoLabel}
                className="max-h-[260px] w-full object-contain"
              />
            </div>
          </div>
        )}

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
                ? uiMsg(
                    'Paused at the red dot — tap "Resume Here" to continue from this exact spot.',
                    'લાલ ડોટ પર રોકાયું છે — "અહીંથી આગળ સાંભળો" દબાવીને શરૂ કરો.',
                    'लाल डॉट वाली जगह पर पढ़ना रोका गया है — "यहीं से आगे सुनें" दबाकर वहीं से शुरू करें।'
                  )
                : activePhase === 'hi'
                  ? uiMsg(
                      `Explaining in ${targetName} (green highlight) — next ${srcName} line follows.`,
                      `હમણાં ${targetName} માં સમજાવી રહ્યું છે (લીલી લાઇન).`,
                      `अभी ${targetName} में समझा रहा है (हरी हाईलाइट लाइन) — इसके बाद अगली ${srcName} लाइन चलेगी।`
                    )
                  : uiMsg(
                      `Reading ${srcName} line (blue highlight) — ${targetName} meaning plays next.`,
                      `હમણાં ${srcName} લાઇન વાંચી રહ્યું છે (વાદળી લાઇન).`,
                      `अभी ${srcName} लाइन पढ़ रहा है (नीली लाइन) — इसके तुरंत बाद इसका ${targetName} अर्थ सुनाया जाएगा।`
                    )}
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
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleSaveEdits}
                className="min-h-[34px] rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white"
              >
                {t.save}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Difficult Word Replay, Syllable Breakdown & Tick Card */}
      {selectedWord && selectedWord.clean && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/90 p-3 space-y-2">
          {(() => {
            const practice = isEnglishSource
              ? splitWordForPractice(selectedWord.clean)
              : { chunksEn: [] as string[], chunksPron: [] as string[] };
            const isTicked = tickedSet.has(selectedWord.clean.toLowerCase());
            return (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-1.5 text-sm">
                      <span
                        dir={srcInfo.rtl ? 'rtl' : undefined}
                        className="font-bold text-slate-900"
                      >
                        {selectedWord.clean}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        dir={pronIsRtl ? 'rtl' : undefined}
                        className="font-semibold text-blue-800"
                      >
                        {selectedWord.pron}
                      </span>
                      <span className="text-slate-400">·</span>
                      {selectedWord.foundInDict ? (
                        <span
                          dir={langInfo.rtl ? 'rtl' : undefined}
                          className="font-semibold text-emerald-800"
                        >
                          {selectedWord.hindi}
                        </span>
                      ) : isLookingUpWord ? (
                        <span className="text-xs font-semibold text-blue-700">{t.lookingUp}</span>
                      ) : (
                        <span className="text-xs font-semibold text-amber-800">
                          {useLocalDict
                            ? uiMsg('Not in offline dictionary', 'ઓફલાઇન શબ્દકોશમાં નથી', 'ऑफ़लाइन शब्दकोश में नहीं')
                            : preferOnline
                              ? uiMsg(`${targetName} meaning unavailable`, `${targetName} અર્થ ઉપલબ્ધ નથી`, `${targetName} अर्थ अभी उपलब्ध नहीं`)
                              : uiMsg(`Enable Online for ${targetName} meaning`, `${targetName} અર્થ માટે ઓનલાઇન ચાલુ કરો`, `${targetName} अर्थ के लिए ऑनलाइन चालू करें`)}
                        </span>
                      )}
                    </div>
                    {practice.chunksEn.length > 1 && (
                      <div className="text-[11px] font-medium text-slate-700">
                        {t.partsListen}:{' '}
                        <span className="font-semibold text-slate-900">
                          {practice.chunksEn.join(' · ')}
                        </span>{' '}
                        <span dir={pronIsRtl ? 'rtl' : undefined} className="text-blue-800">
                          (
                          {practice.chunksPron
                            .map((c) => transliterateDevanagari(c, targetLang))
                            .join(' · ')}
                          )
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        toggleTickWord({
                          word: selectedWord.clean,
                          pron: selectedWord.pron,
                          hindi: selectedWord.hindi,
                        })
                      }
                      className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold whitespace-nowrap ${
                        isTicked
                          ? 'border-amber-600 bg-amber-100 text-amber-950'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {isTicked ? (
                        <CheckSquare className="h-3.5 w-3.5 text-amber-700" />
                      ) : (
                        <Square className="h-3.5 w-3.5 text-slate-500" />
                      )}
                      {isTicked
                        ? uiMsg('Ticked', 'ટિક કરેલ', 'टिक है')
                        : uiMsg('Tick', 'ટિક કરો', 'टिक करें')}
                    </button>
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
                      aria-label={t.saveWordAria}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                        isWordSaved(selectedWord.clean, sourceLang)
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      {isWordSaved(selectedWord.clean, sourceLang) ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedWord(null)}
                      aria-label={t.installClose}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {speechSupported && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-blue-200/70 pt-2">
                    {isEnglishSource && (
                      <button
                        type="button"
                        onClick={() => spellWordAloud(selectedWord.clean)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-700 px-2.5 text-[11px] font-semibold text-white hover:bg-indigo-800 whitespace-nowrap"
                      >
                        <SpellCheck2 className="h-3 w-3" />
                        {uiMsg('Spell', 'સ્પેલિંગ', 'स्पेलिंग')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => speakWordSlowRepeat(selectedWord.clean)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-700 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t.slowListen}
                    </button>
                    {practice.chunksEn.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          speakWordBreakdown(practice.chunksEn, selectedWord.clean)
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-300 bg-white px-2.5 text-[11px] font-semibold text-blue-900 hover:bg-blue-100 whitespace-nowrap"
                      >
                        <Volume2 className="h-3 w-3" />
                        {t.partsListen}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        unlockOnlineAudio();
                        const reqLang = targetLang;
                        const reqSrc = sourceLang;
                        const reqSeq = ++wordLookupSeqRef.current;
                        const targetClean = selectedWord.clean;
                        let meaning = selectedWord.hindi;
                        let found = selectedWord.foundInDict;
                        if (!found && preferOnline && targetClean) {
                          setIsLookingUpWord(true);
                          const fetched = await translateWordOnline(
                            targetClean,
                            undefined,
                            reqLang,
                            reqSrc
                          );
                          if (wordLookupSeqRef.current === reqSeq) {
                            setIsLookingUpWord(false);
                          }
                          if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc)
                            return;
                          if (fetched) {
                            meaning = fetched;
                            found = true;
                            setOnlineWordMap((prev) => ({
                              ...prev,
                              [targetClean]: fetched,
                            }));
                            if (wordLookupSeqRef.current === reqSeq) {
                              setSelectedWord((curr) =>
                                curr && curr.clean === targetClean
                                  ? { ...curr, hindi: fetched, foundInDict: true }
                                  : curr
                              );
                            }
                          }
                        }
                        if (targetLangRef.current !== reqLang) return;
                        speakWordInHindi(targetClean, meaning, found);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                    >
                      <Volume2 className="h-3 w-3" />
                      {t.meanListen(targetName)}
                    </button>
                    {selectedWordLoc && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const para = paragraphs[selectedWordLoc.blockIndex];
                            const line = lines[selectedWordLoc.blockIndex];
                            if (!showLineMode && para) {
                              const sMatch =
                                selectedWordLoc.sentenceIndex !== undefined
                                  ? para.sentences[selectedWordLoc.sentenceIndex]
                                  : para.sentences.find((s) =>
                                      s.words.some((w) => w.clean === selectedWord.clean)
                                    );
                              if (sMatch) {
                                handleSpeakSingleSentence(
                                  sMatch.english,
                                  selectedWordLoc.blockIndex,
                                  sMatch.hindi,
                                  true
                                );
                                return;
                              }
                            } else if (line) {
                              handleSpeakSingleSentence(
                                line.english,
                                selectedWordLoc.blockIndex,
                                line.hindi,
                                true
                              );
                              return;
                            }
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-700 bg-white px-2.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-50 whitespace-nowrap"
                        >
                          <Volume2 className="h-3 w-3" />
                          {t.listenLinePlusLang(targetName)}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            unlockOnlineAudio();
                            const reqLang = targetLang;
                            const reqSrc = sourceLang;
                            if (
                              !useLocalDict &&
                              speechMode !== 'en' &&
                              hasMissingTargetTranslations &&
                              preferOnline
                            ) {
                              const { hindiBlocks, hindiSentences } =
                                await resolveTranslationsForSpeech(showLineMode);
                              if (
                                targetLangRef.current !== reqLang ||
                                sourceLangRef.current !== reqSrc
                              )
                                return;
                              playFrom(
                                currentSpeechBlocks,
                                selectedWordLoc.blockIndex,
                                selectedWordLoc.charOffset,
                                autoStopLines,
                                hindiBlocks,
                                undefined,
                                hindiSentences
                              );
                              return;
                            }
                            playFrom(
                              currentSpeechBlocks,
                              selectedWordLoc.blockIndex,
                              selectedWordLoc.charOffset,
                              autoStopLines,
                              currentHindiBlocks,
                              undefined,
                              currentHindiSentences
                            );
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                        >
                          <Play className="h-3 w-3" />
                          {t.continueReading}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </section>
      )}

      {/* Ticked Difficult Words Quick Replay Bar */}
      {tickedWords.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/80 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-amber-950">
              {t.tickedWordsTitle(tickedWords.length)}
            </span>
            <div className="flex items-center gap-1.5">
              {speechSupported && (
                <button
                  type="button"
                  onClick={() =>
                    speakTickedList(
                      tickedWords.map((item) => ({
                        word: item.word,
                        hindi: isHindi
                          ? item.hindi
                          : onlineWordMap[item.word.toLowerCase()] || '',
                      }))
                    )
                  }
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-amber-700 px-2 text-[10px] font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
                >
                  <Volume2 className="h-3 w-3" />
                  {t.listenAll}
                </button>
              )}
              <button
                type="button"
                onClick={() => setTickedWords([])}
                className="text-[10px] font-semibold text-amber-900 hover:underline"
              >
                {uiMsg('Clear', 'સાફ કરો', 'साफ़ करें')}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {tickedWords.map((item) => {
              const displayPron = transliterateDevanagari(item.pron, targetLang);
              const displayMeaning = isHindi
                ? item.hindi
                : onlineWordMap[item.word.toLowerCase()] || '';
              return (
                <button
                  key={`tick-${item.word}`}
                  type="button"
                  onClick={() => {
                    handleWordClick({
                      raw: item.word,
                      clean: item.word,
                      pron: item.pron,
                      hindi: isHindi ? item.hindi : displayMeaning,
                      foundInDict: isHindi ? Boolean(item.hindi) : Boolean(displayMeaning),
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-900 hover:bg-amber-100"
                >
                  <span className="text-amber-700">✓</span>
                  <span>{item.word}</span>
                  <span dir={pronIsRtl ? 'rtl' : undefined} className="text-blue-700">
                    ({displayPron})
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Optional Vocabulary Drawer & Word Search */}
      {showWordsDrawer && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-700">{t.wordLookupTitle}</h2>
            <button
              type="button"
              onClick={() => setShowWordsDrawer(false)}
              className="text-xs text-slate-500"
            >
              {t.installClose}
            </button>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const q = wordSearchQuery.trim();
              if (!q) return;
              const reqLang = targetLang;
              const reqSrc = sourceLang;
              const tok = enrichWordToken(lookupSingleSourceWord(q, reqSrc));
              setSelectedWord(tok);
              setSelectedWordLoc(null);
              const reqSeq = ++wordLookupSeqRef.current;
              if (tok.clean) {
                speakWord(tok.clean);

                if (needsOnlineRoman && preferOnline && !onlineRomanMap[tok.clean]) {
                  fetchWordRomanizationOnline(tok.clean, reqSrc).then((rm) => {
                    if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc)
                      return;
                    if (!rm) return;
                    setOnlineRomanMap((prev) => ({ ...prev, [tok.clean]: rm }));
                    const betterPron = transliterateDevanagari(
                      sourceWordToDevanagari(tok.clean, reqSrc, rm),
                      reqLang
                    );
                    if (wordLookupSeqRef.current === reqSeq && betterPron) {
                      setSelectedWord((curr) =>
                        curr && curr.clean === tok.clean ? { ...curr, pron: betterPron } : curr
                      );
                    }
                  });
                }

                if (!tok.foundInDict && preferOnline) {
                  setIsLookingUpWord(true);
                  const onlineHi = await translateWordOnline(tok.clean, undefined, reqLang, reqSrc);
                  if (wordLookupSeqRef.current === reqSeq) {
                    setIsLookingUpWord(false);
                  }
                  if (targetLangRef.current !== reqLang || sourceLangRef.current !== reqSrc) return;
                  if (onlineHi) {
                    setOnlineWordMap((prev) => ({ ...prev, [tok.clean]: onlineHi }));
                    if (wordLookupSeqRef.current === reqSeq) {
                      setSelectedWord((curr) =>
                        curr && curr.clean === tok.clean
                          ? { ...curr, hindi: onlineHi, foundInDict: true }
                          : curr
                      );
                    }
                  }
                } else {
                  setIsLookingUpWord(false);
                }
              }
            }}
            className="mb-2.5 flex items-center gap-1.5"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                dir={srcInfo.rtl ? 'rtl' : undefined}
                value={wordSearchQuery}
                onChange={(e) => setWordSearchQuery(e.target.value)}
                placeholder={t.searchWordPlaceholder}
                className="h-8 w-full rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-8 items-center rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              {t.searchBtn}
            </button>
          </form>
          <div className="grid max-h-[190px] grid-cols-2 gap-1.5 overflow-y-auto">
            {uniqueWords.map((token) => (
              <button
                key={`all-w-${token.clean}`}
                type="button"
                onClick={() => handleWordClick(token)}
                className="flex flex-col items-start rounded-lg border border-slate-200 bg-slate-50 p-2 text-left hover:border-blue-300"
              >
                <span
                  dir={srcInfo.rtl ? 'rtl' : undefined}
                  className={`text-xs font-bold text-slate-900 truncate w-full ${
                    srcInfo.rtl ? 'text-right' : ''
                  }`}
                >
                  {token.clean}
                </span>
                <span
                  dir={pronIsRtl ? 'rtl' : undefined}
                  className="text-[11px] font-medium text-blue-700 truncate w-full"
                >
                  {token.pron}
                </span>
                <span
                  dir={langInfo.rtl && token.foundInDict ? 'rtl' : undefined}
                  className={`text-[11px] truncate w-full ${
                    token.foundInDict ? 'text-slate-700' : 'text-amber-700'
                  }`}
                >
                  {token.foundInDict
                    ? token.hindi
                    : useLocalDict
                      ? uiMsg('Not in dict', 'શબ્દકોશમાં નથી', 'शब्दकोश में नहीं')
                      : preferOnline
                        ? uiMsg('Tap to search', 'ટેપ કરી શોધો', 'टैप करके खोजें')
                        : uiMsg('Enable Online', 'ઓનલાઇન ચાલુ કરો', 'ऑनलाइन चालू करें')}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* DEFAULT: WHOLE PARAGRAPH MOBILE READER WITH MOVING COLORED LINE & DOT MARKER */}
      {!showLineMode && (
        <>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-200/80 p-1 w-full min-w-0">
            {[
              { id: 'all', label: t.paneAll },
              { id: 'english', label: srcName },
              { id: 'pron', label: t.readPronLabel },
              { id: 'hindi', label: t.paneMeaning(targetName) },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivePane(tab.id as ReaderPane)}
                className={`rounded-lg px-1 py-1.5 text-[10px] sm:text-[11px] leading-tight text-center font-semibold transition-colors break-words min-w-0 ${
                  activePane === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-3.5 space-y-3.5 w-full min-w-0">
            {(activePane === 'all' || activePane === 'english') && (
              <div className="min-w-0">
                <h2 className="text-[11px] font-semibold text-slate-500">
                  {t.sectionOriginalTitle(srcName)}
                </h2>
                <div className="mt-2 space-y-2.5">
                  {paragraphs.map((para, pIdx) => {
                    const baseLineNum = paragraphLineOffsets[pIdx] || 0;

                    return (
                      <div key={para.id} className="space-y-1.5">
                        {para.photoLines.map((pLine, lIdx) => {
                          const displayLineNo = String(baseLineNum + lIdx + 1).padStart(2, '0');
                          const isCurrentActiveLine =
                            activePhotoLineIdx?.pIdx === pIdx && activePhotoLineIdx?.lIdx === lIdx;

                          return (
                            <div
                              key={pLine.id}
                              ref={isCurrentActiveLine ? activeSentenceRef : undefined}
                              className="flex items-start gap-1.5 w-full min-w-0"
                            >
                              <span className="w-[20px] pt-[3px] shrink-0 font-mono text-[10px] font-semibold text-slate-400 tabular-nums select-none">
                                {displayLineNo}
                              </span>
                              <div
                                dir={srcInfo.rtl ? 'rtl' : undefined}
                                className={`flex flex-1 min-w-0 flex-wrap items-baseline gap-x-[0.28em] gap-y-0.5 text-[14px] sm:text-[16px] leading-[1.65] text-slate-900 break-words ${
                                  srcInfo.rtl ? 'justify-start text-right' : ''
                                }`}
                              >
                                {pLine.tokens.map((span, wIdx) => {
                                  const { token, sentenceIndex, charStart, charEnd } = span;
                                  const isActiveSentence =
                                    activeSentenceRange?.blockIndex === pIdx &&
                                    activeSentenceRange?.sentenceIndex === sentenceIndex;

                                  const isSpokenWord =
                                    isActiveSentence &&
                                    activeWordCharIndex !== null &&
                                    activeWordCharIndex >= charStart &&
                                    activeWordCharIndex < charEnd;

                                  const isMarkerInSentence =
                                    startMarker?.blockIndex === pIdx &&
                                    startMarker?.sentenceIndex === sentenceIndex;
                                  const prevEnd =
                                    wIdx === 0 ? charStart : pLine.tokens[wIdx - 1].charEnd;
                                  const showDotHere =
                                    isMarkerInSentence &&
                                    startMarker &&
                                    ((startMarker.charOffset >= prevEnd &&
                                      startMarker.charOffset < charEnd) ||
                                      (lIdx === 0 &&
                                        wIdx === 0 &&
                                        startMarker.charOffset <= charStart));

                                  const isWordSelected =
                                    selectedWord?.clean && selectedWord.clean === token.clean;
                                  const isWordTicked =
                                    token.clean && tickedSet.has(token.clean.toLowerCase());

                                  return (
                                    <span
                                      key={`${pLine.id}-w-${wIdx}`}
                                      className={`inline-flex items-baseline max-w-full break-words rounded-sm ${
                                        isActiveSentence
                                          ? isPaused
                                            ? 'bg-rose-100/90 text-rose-950'
                                            : 'bg-blue-100/95 text-blue-950'
                                          : ''
                                      }`}
                                    >
                                      {showDotHere && (
                                        <span
                                          title={
                                            isPaused
                                              ? uiMsg(
                                                  'Paused here — tap Resume Here to continue',
                                                  'અહીં રોકાયું છે — અહીંથી આગળ સાંભળો',
                                                  'यहाँ रोका गया है — यहीं से आगे सुनें'
                                                )
                                              : uiMsg(
                                                  'Reading started here',
                                                  'અહીંથી વાંચવાનું શરૂ કર્યું',
                                                  'यहाँ से पढ़ना शुरू किया है'
                                                )
                                          }
                                          className={`inline-block self-center mr-1 h-2 w-2 rounded-full ring-2 ${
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
                                            sentenceIndex,
                                            charOffset: Math.max(0, charStart),
                                          })
                                        }
                                        className={`inline rounded px-[2px] font-semibold max-w-full break-words text-left transition-colors ${
                                          isWordSelected
                                            ? 'bg-blue-700 text-white'
                                            : isSpokenWord
                                              ? 'bg-amber-300 text-slate-950'
                                              : isWordTicked
                                                ? 'bg-amber-100 text-amber-950 underline decoration-amber-600 decoration-2'
                                                : 'hover:bg-blue-200/60'
                                        }`}
                                      >
                                        {isWordTicked && (
                                          <span className="mr-0.5 text-[9px] font-bold text-amber-700">
                                            ✓
                                          </span>
                                        )}
                                        {token.raw}
                                      </button>
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(activePane === 'all' || activePane === 'pron') && (
              <div className={activePane === 'all' ? 'border-t border-slate-100 pt-3' : ''}>
                <h2 className="text-[11px] font-semibold text-blue-700">
                  {t.sectionPronTitle} (
                  {pronIsDeva && langInfo.category === 'world'
                    ? uiMsg('Devanagari', 'હિન્દી લિપિ', 'हिंदी लिपि')
                    : targetName}
                  )
                </h2>
                <div className="mt-2 space-y-3">
                  {paragraphs.map((para, pIdx) => {
                    const baseLineNum = paragraphLineOffsets[pIdx] || 0;
                    return (
                      <div key={`${para.id}-pron`} className="space-y-1">
                        {para.photoLines.map((pLine, lIdx) => {
                          const displayLineNo = String(baseLineNum + lIdx + 1).padStart(2, '0');
                          const isCurrentActivePronLine =
                            activePhotoLineIdx?.pIdx === pIdx && activePhotoLineIdx?.lIdx === lIdx;
                          return (
                            <div
                              key={`${pLine.id}-pron`}
                              ref={isCurrentActivePronLine ? activePronRef : undefined}
                              className="flex items-start gap-1.5 w-full min-w-0"
                            >
                              <span className="w-[20px] pt-[3px] shrink-0 font-mono text-[10px] font-semibold text-blue-400 tabular-nums select-none">
                                {displayLineNo}
                              </span>
                              <div
                                dir={pronIsRtl ? 'rtl' : undefined}
                                className={`flex flex-1 min-w-0 flex-wrap items-baseline gap-x-[0.28em] gap-y-0.5 text-[14px] sm:text-[16px] font-medium leading-[1.65] text-blue-950 break-words ${
                                  pronIsRtl ? 'justify-start text-right' : ''
                                }`}
                              >
                                {pLine.tokens.map((span, wIdx) => {
                                  const { token, sentenceIndex, charStart, charEnd } = span;
                                  const pMatch = token.raw.match(/([.,!?;:]+)$/);
                                  const p = pMatch
                                    ? pMatch[1] === '.' && pronIsDeva
                                      ? '।'
                                      : pMatch[1]
                                    : '';
                                  const pronText = token.pron ? `${token.pron}${p}` : token.raw;

                                  const isActiveSentence =
                                    activeSentenceRange?.blockIndex === pIdx &&
                                    activeSentenceRange?.sentenceIndex === sentenceIndex;
                                  const isSpokenWord =
                                    isActiveSentence &&
                                    activeWordCharIndex !== null &&
                                    activeWordCharIndex >= charStart &&
                                    activeWordCharIndex < charEnd;
                                  const isMarkerInSentence =
                                    startMarker?.blockIndex === pIdx &&
                                    startMarker?.sentenceIndex === sentenceIndex;
                                  const prevEnd =
                                    wIdx === 0 ? charStart : pLine.tokens[wIdx - 1].charEnd;
                                  const showDotHere =
                                    isMarkerInSentence &&
                                    startMarker &&
                                    ((startMarker.charOffset >= prevEnd &&
                                      startMarker.charOffset < charEnd) ||
                                      (lIdx === 0 &&
                                        wIdx === 0 &&
                                        startMarker.charOffset <= charStart));

                                  return (
                                    <span
                                      key={`${pLine.id}-pw-${wIdx}`}
                                      className={`inline-flex items-baseline max-w-full break-words rounded-sm px-[1px] ${
                                        isSpokenWord
                                          ? 'bg-amber-300 text-slate-950 font-semibold'
                                          : isActiveSentence
                                            ? isPaused
                                              ? 'bg-rose-100/80 text-rose-950'
                                              : 'bg-blue-100/90 text-blue-950'
                                            : ''
                                      }`}
                                    >
                                      {showDotHere && (
                                        <span
                                          className={`inline-block self-center mr-1 h-2 w-2 rounded-full ${
                                            isPaused ? 'bg-rose-600' : 'bg-emerald-600'
                                          }`}
                                        />
                                      )}
                                      {pronText}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(activePane === 'all' || activePane === 'hindi') && (
              <div className={activePane === 'all' ? 'border-t border-slate-100 pt-3' : ''}>
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    <h2 className="text-[11px] font-semibold text-emerald-700">
                      {t.sectionMeaningTitle(targetName)}
                    </h2>
                    {preferOnline && (
                      <span className="text-[10px] font-semibold text-blue-700 whitespace-nowrap">
                        {isEnhancingOnline
                          ? uiMsg('· Loading...', '· લોડ થઈ રહ્યું છે...', '· ऑनलाइन सुधार...')
                          : hasOnlineEnhanced && !hasMissingTargetTranslations
                            ? uiMsg('· Enhanced', '· ઓનલાઇન શુદ્ધ', '· ऑनलाइन शुद्ध')
                            : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {preferOnline && !isEnhancingOnline && hasMissingTargetTranslations && (
                      <button
                        type="button"
                        onClick={retryOnlineTranslations}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {uiMsg('Retry', 'ફરી લોડ', 'दोबारा लोड')}
                      </button>
                    )}
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={handleSpeakAllTranslation}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                      >
                        <Volume2 className="h-3 w-3" />
                        {t.listenTarget(targetName)}
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-1.5 space-y-2">
                  {paragraphs.map((para, pIdx) => (
                    <p
                      key={`${para.id}-hi`}
                      dir={langInfo.rtl ? 'rtl' : undefined}
                      className={`text-[15px] font-semibold leading-[1.85] text-slate-800 ${
                        langInfo.rtl ? 'text-right' : ''
                      }`}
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
                            ref={isActiveSentence ? activeHindiRef : undefined}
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
                            {sent.hindi ? (
                              `${sent.hindi} `
                            ) : isEnhancingOnline ? (
                              <span className="text-xs font-medium text-blue-700">
                                {uiMsg(
                                  `Loading ${targetName} translation... `,
                                  `${targetName} અનુવાદ લોડ થઈ રહ્યો છે... `,
                                  `${targetName} अनुवाद लोड हो रहा है... `
                                )}
                              </span>
                            ) : preferOnline ? (
                              <button
                                type="button"
                                onClick={retryOnlineTranslations}
                                className="text-xs font-medium text-amber-800 underline underline-offset-2 hover:text-amber-950 mr-1"
                              >
                                {uiMsg(
                                  `${targetName} translation failed — retry`,
                                  `${targetName} અનુવાદ લોડ થયો નથી — ફરી પ્રયાસ કરો`,
                                  `${targetName} अनुवाद लोड नहीं हुआ — पुनः प्रयास करें`
                                )}
                              </button>
                            ) : (
                              <span className="text-xs font-medium text-amber-800">
                                {uiMsg(
                                  `Switch to Online for ${targetName} translation. `,
                                  `${targetName} અનુવાદ માટે "ઓનલાઇન" પસંદ કરો. `,
                                  `${targetName} अनुवाद के लिए "ऑनलाइन" चुनें। `
                                )}
                              </span>
                            )}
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

      {/* Optional Compact Line-by-Line Mode (1:1 Physical Photo Lines) */}
      {showLineMode && (
        <section className="space-y-2">
          {lines.map((line, index) => {
            const isActive = activeLineIndex === index;
            const isMarkerHere = startMarker?.blockIndex === index;
            return (
              <article
                key={line.id}
                ref={isActive ? activeLineCardRef : undefined}
                className={`rounded-xl border bg-white p-3 transition-colors ${
                  isActive
                    ? isPaused
                      ? 'border-rose-500 bg-rose-50/70'
                      : 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between min-w-0">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-start gap-1.5 w-full min-w-0">
                      {isMarkerHere && (
                        <span
                          className={`inline-block mt-2 mr-0.5 h-2 w-2 rounded-full shrink-0 ${
                            isPaused ? 'bg-rose-600' : 'bg-emerald-600'
                          }`}
                        />
                      )}
                      <span className="pt-[3px] font-mono text-[10px] font-semibold text-slate-400 tabular-nums shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div
                        dir={srcInfo.rtl ? 'rtl' : undefined}
                        className={`flex flex-1 min-w-0 flex-wrap items-baseline gap-x-[0.26em] gap-y-0.5 font-semibold text-[14px] sm:text-[15px] text-slate-900 break-words ${
                          srcInfo.rtl ? 'justify-start text-right' : ''
                        }`}
                      >
                        {line.words.map((token, wIdx) => (
                          <button
                            key={`${line.id}-lw-${wIdx}`}
                            type="button"
                            onClick={() =>
                              handleWordClick(token, { blockIndex: index, charOffset: 0 })
                            }
                            className="rounded px-[2px] text-left break-words hover:bg-blue-100"
                          >
                            {token.raw}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p
                      dir={pronIsRtl ? 'rtl' : undefined}
                      className={`text-[13px] font-medium leading-relaxed text-blue-900 break-words ${
                        pronIsRtl ? 'text-right' : ''
                      }`}
                    >
                      {line.pronunciation}
                    </p>
                    <p
                      dir={langInfo.rtl ? 'rtl' : undefined}
                      className={`text-xs font-semibold leading-relaxed text-emerald-900 break-words ${
                        langInfo.rtl ? 'text-right' : ''
                      }`}
                    >
                      {line.hindi ? (
                        line.hindi
                      ) : isEnhancingOnline ? (
                        <span className="font-medium text-blue-700">
                          {uiMsg(
                            `Loading ${targetName} translation...`,
                            `${targetName} અનુવાદ લોડ થઈ રહ્યો છે...`,
                            `${targetName} अनुवाद लोड हो रहा है...`
                          )}
                        </span>
                      ) : preferOnline ? (
                        <button
                          type="button"
                          onClick={retryOnlineTranslations}
                          className="font-medium text-amber-800 underline underline-offset-2 hover:text-amber-950"
                        >
                          {uiMsg(
                            `Retry ${targetName} translation`,
                            `${targetName} અનુવાદ ફરી પ્રયાસ કરો`,
                            `${targetName} अनुवाद पुनः प्रयास करें`
                          )}
                        </button>
                      ) : (
                        <span className="font-medium text-amber-800">
                          {uiMsg(
                            `Switch to Online for ${targetName}`,
                            `${targetName} માટે ઓનલાઇન પસંદ કરો`,
                            `${targetName} अनुवाद के लिए "ऑनलाइन" चुनें`
                          )}
                        </span>
                      )}
                    </p>
                  </div>
                  {speechSupported && (
                    <div className="flex flex-row sm:flex-col items-center sm:items-end gap-1.5 shrink-0 pt-1 sm:pt-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleSpeakSingleSentence(line.english, index, line.hindi, true)
                        }
                        aria-label={t.listenLinePlusLang(targetName)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[10px] font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {t.listenPlusTarget(targetName)}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          unlockOnlineAudio();
                          const reqLang = targetLang;
                          const reqSrc = sourceLang;
                          if (
                            !useLocalDict &&
                            speechMode !== 'en' &&
                            hasMissingTargetTranslations &&
                            preferOnline
                          ) {
                            const { hindiBlocks, hindiSentences } =
                              await resolveTranslationsForSpeech(true);
                            if (
                              targetLangRef.current !== reqLang ||
                              sourceLangRef.current !== reqSrc
                            )
                              return;
                            playFrom(
                              lines.map((l) => l.english),
                              index,
                              0,
                              autoStopLines,
                              hindiBlocks,
                              undefined,
                              hindiSentences
                            );
                            return;
                          }
                          playFrom(
                            lines.map((l) => l.english),
                            index,
                            0,
                            autoStopLines,
                            lines.map((l) => l.hindi),
                            undefined,
                            lines.map((l) => [l.hindi])
                          );
                        }}
                        className="inline-flex h-7 items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200 whitespace-nowrap"
                      >
                        {uiMsg('From here', 'અહીંથી', 'यहीं से')}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Bottom Book Prev/Complete/Next Bar */}
      {bookContext && (
        <section className="rounded-2xl border border-indigo-200 bg-white p-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={!bookContext.hasPrev}
            onClick={() => {
              stop();
              bookContext.onPrev();
            }}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <ChevronLeft className="h-4 w-4" />
            {t.prevChapter}
          </button>

          <div className="flex items-center gap-2">
            {bookContext.pageLabel && (
              <span className="inline-flex min-h-[34px] items-center rounded-xl border border-blue-200 bg-blue-50 px-2.5 text-xs font-bold text-blue-800 tabular-nums whitespace-nowrap">
                {t.pageBadgePrefix} {bookContext.pageLabel}
              </span>
            )}
            <button
              type="button"
              onClick={bookContext.onToggleComplete}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                bookContext.isCompleted
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              <Check className="h-4 w-4" />
              {bookContext.isCompleted ? t.markedDone : t.markDone}
            </button>
          </div>

          <button
            type="button"
            disabled={!bookContext.hasNext}
            onClick={() => {
              stop();
              bookContext.onNext();
            }}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap"
          >
            {t.nextChapter}
            <ChevronRight className="h-4 w-4" />
          </button>
        </section>
      )}

      {/* Extra scroll space so even bottom lines can center cleanly in the display above the pause bar */}
      <div className="h-[34vh] shrink-0 pointer-events-none" aria-hidden="true" />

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
                {t.pauseHere}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleResumeHere}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  {t.resumeHere}
                </button>
                <button
                  type="button"
                  onClick={() => handlePlayFullPage()}
                  className="inline-flex min-h-[34px] items-center rounded-xl border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  {t.fromStart}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
