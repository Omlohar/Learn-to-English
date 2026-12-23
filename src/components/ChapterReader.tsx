import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckSquare,
  Edit3,
  Image as ImageIcon,
  ListChecks,
  Pause,
  Play,
  RotateCcw,
  Save,
  Search,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { TargetLangCode, getTargetLanguage } from '../engine/languages';
import { splitIntoParagraphs, splitIntoReadableLines } from '../engine/ocr';
import {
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
import { transliterateDevanagari } from '../engine/scriptTranslit';
import { splitWordForPractice } from '../engine/phonetics';
import {
  TranslatedLine,
  TranslatedParagraph,
  WordToken,
  lookupSingleWord,
  translateLineToHindi,
  translateParagraphToHindi,
} from '../engine/translator';
import { SpeechMode, useOfflineSpeech } from '../hooks/useOfflineSpeech';

interface ChapterReaderProps {
  title: string;
  rawText: string;
  sourceImage?: string | null;
  preferOnline?: boolean;
  targetLang?: TargetLangCode;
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
  sourceImage = null,
  preferOnline = false,
  targetLang = 'hi',
  onUpdateText,
  onSaveChapter,
  onBackToScan,
  isWordSaved,
  onToggleSaveWord,
}) => {
  const langInfo = getTargetLanguage(targetLang);
  const isHindi = targetLang === 'hi';
  const pronIsDeva = langInfo.isDevanagari || !langInfo.translitPronToOwnScript;
  const pronIsRtl = Boolean(langInfo.translitPronToOwnScript && langInfo.rtl);
  const [activePane, setActivePane] = useState<ReaderPane>('all');
  const [onlineHindiMap, setOnlineHindiMap] = useState<Record<string, string>>({});
  const [onlineWordMap, setOnlineWordMap] = useState<Record<string, string>>({});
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
  const wordLookupSeqRef = useRef(0);
  targetLangRef.current = targetLang;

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
    voices,
    voiceName,
    setVoiceName,
    speakWord,
    speakWordSlowRepeat,
    speakWordBreakdown,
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
  } = useOfflineSpeech(preferOnline, targetLang);

  const offlineParagraphs: TranslatedParagraph[] = useMemo(() => {
    const blocks = splitIntoParagraphs(rawText);
    return blocks.map((block, idx) => translateParagraphToHindi(block, idx));
  }, [rawText]);

  const offlineLines: TranslatedLine[] = useMemo(() => {
    const rawLines = splitIntoReadableLines(rawText);
    return rawLines.map((line, idx) => translateLineToHindi(line, idx));
  }, [rawText]);

  // Normalize whitespace consistently so multi-line scanned sentences always match cache keys
  const normKey = (s: string) => s.replace(/\s+/g, ' ').trim();

  // Reset per-language maps and stop playback when targetLang changes
  useEffect(() => {
    stop();
    const cachedSents: Record<string, string> = {};
    for (const p of offlineParagraphs) {
      for (const s of p.sentences) {
        const key = normKey(s.english);
        const hit = key ? getCachedOnlineTranslation(key, targetLang) : null;
        if (hit) cachedSents[key] = hit;
      }
    }
    for (const l of offlineLines) {
      const key = normKey(l.english);
      const hit = key ? getCachedOnlineTranslation(key, targetLang) : null;
      if (hit) cachedSents[key] = hit;
    }
    setOnlineHindiMap(cachedSents);

    const cachedWords: Record<string, string> = {};
    for (const p of offlineParagraphs) {
      for (const w of p.words) {
        if (!w.clean) continue;
        const hit = getCachedOnlineWordTranslation(w.clean, targetLang);
        if (hit) cachedWords[w.clean] = hit;
      }
    }
    setOnlineWordMap(cachedWords);
    setSelectedWord(null);
    setIsLookingUpWord(false);
    wordLookupSeqRef.current += 1;
  }, [targetLang, offlineParagraphs, offlineLines, stop]);

  // Fetch sentence translations first (never flood the API with wrapped lines unless line mode is open)
  useEffect(() => {
    if (!preferOnline) {
      setIsEnhancingOnline(false);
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
    translateSentencesOnline(uniqueSentences, controller.signal, targetLang)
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
  }, [preferOnline, offlineParagraphs, offlineLines, showLineMode, targetLang, onlineRetryNonce]);

  // Only batch-fetch word meanings when the user actually opens the Words drawer
  // (avoids starving sentence translations with 40+ concurrent API calls on load)
  useEffect(() => {
    if (!preferOnline || !showWordsDrawer) return;
    const missingSet = new Set<string>();
    for (const p of offlineParagraphs) {
      for (const w of p.words) {
        if (w.clean && (!isHindi || !w.foundInDict) && !onlineWordMap[w.clean]) {
          missingSet.add(w.clean);
        }
      }
    }
    const missingWords = Array.from(missingSet);
    if (missingWords.length === 0) return;

    const controller = new AbortController();
    translateWordsOnline(missingWords, controller.signal, targetLang).then((map) => {
      if (!controller.signal.aborted && Object.keys(map).length > 0) {
        setOnlineWordMap((prev) => ({ ...prev, ...map }));
      }
    });
    return () => controller.abort();
  }, [preferOnline, showWordsDrawer, offlineParagraphs, isHindi, targetLang]);

  const enrichWordToken = useCallback(
    (w: WordToken): WordToken => {
      const localPron = w.pron ? transliterateDevanagari(w.pron, targetLang) : w.pron;
      if (!w.clean) return { ...w, pron: localPron };
      const onlineMeaning = onlineWordMap[w.clean];
      if (isHindi) {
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
    [isHindi, onlineWordMap, targetLang]
  );

  const paragraphs: TranslatedParagraph[] = useMemo(() => {
    const hasWordUpdates = !isHindi || Object.keys(onlineWordMap).length > 0;
    const hasOnlineSents = Object.keys(onlineHindiMap).length > 0;
    if (!preferOnline && isHindi && !hasWordUpdates && !hasOnlineSents) {
      return offlineParagraphs;
    }
    return offlineParagraphs.map((para) => {
      const updatedSentences = para.sentences.map((s) => {
        const translated = onlineHindiMap[normKey(s.english)];
        const updatedWords = hasWordUpdates ? s.words.map(enrichWordToken) : s.words;
        return {
          ...s,
          // NEVER leak Hindi sentence text when user selected another language (e.g. Tamil)!
          hindi: isHindi ? translated || s.hindi : translated || '',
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
  }, [enrichWordToken, isHindi, offlineParagraphs, onlineHindiMap, onlineWordMap, preferOnline, targetLang]);

  const lines: TranslatedLine[] = useMemo(() => {
    const hasWordUpdates = !isHindi || Object.keys(onlineWordMap).length > 0;
    if (!preferOnline && isHindi) return offlineLines;
    return offlineLines.map((l) => {
      const translated = onlineHindiMap[normKey(l.english)];
      return {
        ...l,
        pronunciation: transliterateDevanagari(l.pronunciation, targetLang),
        // NEVER leak Hindi line text when user selected another language!
        hindi: isHindi ? translated || l.hindi : translated || '',
        words: hasWordUpdates ? l.words.map(enrichWordToken) : l.words,
      };
    });
  }, [enrichWordToken, isHindi, offlineLines, onlineHindiMap, onlineWordMap, preferOnline, targetLang]);

  const hasOnlineEnhanced = showLineMode
    ? lines.some((l) => Boolean(onlineHindiMap[normKey(l.english)]))
    : paragraphs.some((p) => p.sentences.some((s) => Boolean(onlineHindiMap[normKey(s.english)])));

  const hasMissingTargetTranslations =
    !isHindi &&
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
    if (isHindi) {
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
        const fetched = await translateSentencesOnline(missing, undefined, targetLang);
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
    const effectiveMode = modeOverride ?? speechMode;
    if (!isHindi && effectiveMode !== 'en' && hasMissingTargetTranslations && preferOnline) {
      const { hindiBlocks, hindiSentences } = await resolveTranslationsForSpeech(showLineMode);
      if (targetLangRef.current !== reqLang) return;
      playChapter(currentSpeechBlocks, hindiBlocks, modeOverride, hindiSentences);
      return;
    }
    playChapter(currentSpeechBlocks, currentHindiBlocks, modeOverride, currentHindiSentences);
  };

  const handleResumeHere = async () => {
    unlockOnlineAudio();
    const reqLang = targetLang;
    if (!isHindi && speechMode !== 'en' && hasMissingTargetTranslations && preferOnline) {
      const { hindiBlocks, hindiSentences } = await resolveTranslationsForSpeech(showLineMode);
      if (targetLangRef.current !== reqLang) return;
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
    let targetText = existingTarget;
    if (!isHindi && !targetText.trim() && preferOnline) {
      const key = normKey(english);
      setIsEnhancingOnline(true);
      try {
        const fetched = await translateSentencesOnline([key], undefined, reqLang);
        if (targetLangRef.current !== reqLang) return;
        if (fetched[key]) {
          targetText = fetched[key];
          setOnlineHindiMap((prev) => ({ ...prev, ...fetched }));
        }
      } finally {
        if (targetLangRef.current === reqLang) {
          setIsEnhancingOnline(false);
        }
      }
    }
    if (targetLangRef.current !== reqLang) return;
    speakLine(english, blockIdx, targetText, forceBoth);
  };

  const handleSpeakAllTranslation = async () => {
    unlockOnlineAudio();
    const reqLang = targetLang;
    if (!isHindi && hasMissingTargetTranslations && preferOnline) {
      const { hindiBlocks } = await resolveTranslationsForSpeech(false);
      if (targetLangRef.current !== reqLang) return;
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
    if (resolvedToken.clean) {
      speakWord(resolvedToken.clean);
      if (!resolvedToken.foundInDict && preferOnline) {
        const targetClean = resolvedToken.clean;
        setIsLookingUpWord(true);
        translateWordOnline(targetClean, undefined, reqLang)
          .then((meaning) => {
            if (targetLangRef.current !== reqLang) return;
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

  return (
    <div ref={readerContainerRef} className="space-y-2.5 pb-12">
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
                    onClick={() => handlePlayFullPage()}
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
                  onClick={() => handlePlayFullPage()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  {speechMode === 'hi'
                    ? `${langInfo.labelHi} में सुनें`
                    : speechMode === 'both'
                      ? `1 लाइन + ${langInfo.labelHi} सुनें`
                      : 'पूरा पेज सुनें'}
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

        {/* Speech Mode (English / Hindi Explain / Both) Row */}
        {speechSupported && (
          <div className="space-y-1 border-t border-slate-100 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600">सुनने की भाषा:</span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 flex-1 max-w-[270px] sm:max-w-[420px]">
                {[
                  { id: 'both' as SpeechMode, label: `1 लाइन + ${langInfo.labelHi}` },
                  { id: 'en' as SpeechMode, label: 'सिर्फ़ इंग्लिश' },
                  { id: 'hi' as SpeechMode, label: `सिर्फ़ ${langInfo.labelHi}` },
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
                    className={`rounded-md px-1.5 py-1 text-[10px] font-semibold whitespace-nowrap ${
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
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                  इंग्लिश आवाज़:
                </span>
                <div className="flex items-center gap-1.5 flex-1 max-w-[270px] sm:max-w-[420px]">
                  <select
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value)}
                    className="h-7 flex-1 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
                  >
                    {preferOnline && (
                      <>
                        <option value={ONLINE_EN_IN_VOICE_ID}>
                          ऑनलाइन भारतीय इंग्लिश (स्वतः)
                        </option>
                        <option value={ONLINE_EN_US_VOICE_ID}>
                          ऑनलाइन इंग्लिश (US)
                        </option>
                      </>
                    )}
                    {voices.map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name} {v.localService ? '(फ़ोन ऑफ़लाइन)' : '(फ़ोन ऑनलाइन)'}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => speakEnglishTest('Hello, this is clear English reading voice.')}
                    className="inline-flex h-7 items-center rounded-md border border-blue-300 bg-blue-50 px-2 text-[10px] font-semibold text-blue-900 hover:bg-blue-100 whitespace-nowrap shrink-0"
                  >
                    टेस्ट
                  </button>
                </div>
              </div>
            )}
            {speechMode !== 'en' &&
              ((preferOnline && langInfo.onlineTtsCode) || hindiVoices.length > 0) && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                    {langInfo.labelHi} आवाज़:
                  </span>
                  <div className="flex items-center gap-1.5 flex-1 max-w-[270px] sm:max-w-[420px]">
                    <select
                      value={hindiVoiceName}
                      onChange={(e) => setHindiVoiceName(e.target.value)}
                      className="h-7 flex-1 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-medium text-slate-800 focus:border-blue-700 focus:outline-none"
                    >
                      {preferOnline && langInfo.onlineTtsCode && (
                        <option value={ONLINE_HINDI_VOICE_ID}>
                          ऑनलाइन साफ़ {langInfo.labelHi} आवाज़ (स्वतः)
                        </option>
                      )}
                      {hindiVoices.map((v) => (
                        <option key={v.name} value={v.name}>
                          {v.name} {v.localService ? '(फ़ोन ऑफ़लाइन)' : '(फ़ोन ऑनलाइन)'}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => speakHindiBlock(langInfo.testPhrase)}
                      className="inline-flex h-7 items-center rounded-md border border-emerald-300 bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                    >
                      टेस्ट
                    </button>
                  </div>
                </div>
              )}
            {speechMode !== 'en' &&
              ((!preferOnline && !hasHindiVoice) ||
                (preferOnline && !langInfo.onlineTtsCode && !hasHindiVoice)) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] leading-relaxed font-medium text-amber-950">
                  {preferOnline && !langInfo.onlineTtsCode
                    ? `${langInfo.labelHi} का ऑनलाइन ऑडियो उपलब्ध नहीं है। इसका लिखित अनुवाद ऊपर दिखेगा; आवाज़ के लिए फ़ोन में `
                    : `ऑफ़लाइन ${langInfo.labelHi} आवाज़ आपके डिवाइस में डाउनलोड नहीं है। "ऑटो / ऑनलाइन" चुनें या फ़ोन की `}
                  <strong>
                    Settings → Text-to-speech output → Google Speech → Install voice data →{' '}
                    {langInfo.offlineHintHi}
                  </strong>{' '}
                  डाउनलोड करें।
                </p>
              )}
            {audioNotice && (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] leading-relaxed font-medium text-rose-900">
                <span>{audioNotice}</span>
                <button
                  type="button"
                  onClick={clearAudioNotice}
                  aria-label="सूचना बंद करें"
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
                फ़ोटो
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

        {/* Optional Original Scanned Photo Drawer for 1:1 Line Comparison */}
        {sourceImage && showSourcePhoto && (
          <div className="space-y-1.5 border-t border-slate-100 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600">
                आपकी खींची हुई असली फ़ोटो (लाइन मिलाने के लिए)
              </span>
              <button
                type="button"
                onClick={() => setShowSourcePhoto(false)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                छुपाएँ
              </button>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900/5">
              <img
                src={sourceImage}
                alt="स्कैन की गई किताब का पेज"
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
                ? 'लाल डॉट वाली जगह पर पढ़ना रोका गया है — "यहीं से आगे सुनें" दबाकर वहीं से शुरू करें।'
                : activePhase === 'hi'
                  ? `अभी ${langInfo.labelHi} में समझा रहा है (हरी हाईलाइट लाइन) — इसके बाद अगली इंग्लिश लाइन चलेगी।`
                  : `अभी इंग्लिश लाइन पढ़ रहा है (नीली लाइन) — इसके तुरंत बाद इसका ${langInfo.labelHi} अर्थ सुनाया जाएगा।`}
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

      {/* Difficult Word Replay, Syllable Breakdown & Tick Card */}
      {selectedWord && selectedWord.clean && (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/90 p-3 space-y-2">
          {(() => {
            const practice = splitWordForPractice(selectedWord.clean);
            const isTicked = tickedSet.has(selectedWord.clean.toLowerCase());
            return (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-1.5 text-sm">
                      <span className="font-bold text-slate-900">{selectedWord.clean}</span>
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
                        <span className="text-xs font-semibold text-blue-700">अर्थ खोज रहे हैं...</span>
                      ) : (
                        <span className="text-xs font-semibold text-amber-800">
                          {isHindi
                            ? 'ऑफ़लाइन शब्दकोश में नहीं'
                            : preferOnline
                              ? `${langInfo.labelHi} अर्थ अभी उपलब्ध नहीं`
                              : `${langInfo.labelHi} अर्थ के लिए ऑनलाइन चालू करें`}
                        </span>
                      )}
                    </div>
                    {practice.chunksEn.length > 1 && (
                      <div className="text-[11px] font-medium text-slate-700">
                        टुकड़ों में:{' '}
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
                      {isTicked ? 'टिक है' : 'टिक करें'}
                    </button>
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
                </div>

                {speechSupported && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-blue-200/70 pt-2">
                    <button
                      type="button"
                      onClick={() => speakWordSlowRepeat(selectedWord.clean)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-700 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      धीरे दोबारा सुनें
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
                        टुकड़ों में सुनें
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        unlockOnlineAudio();
                        const reqLang = targetLang;
                        const reqSeq = ++wordLookupSeqRef.current;
                        const targetClean = selectedWord.clean;
                        let meaning = selectedWord.hindi;
                        let found = selectedWord.foundInDict;
                        if (!found && preferOnline && targetClean) {
                          setIsLookingUpWord(true);
                          const fetched = await translateWordOnline(
                            targetClean,
                            undefined,
                            reqLang
                          );
                          if (wordLookupSeqRef.current === reqSeq) {
                            setIsLookingUpWord(false);
                          }
                          if (targetLangRef.current !== reqLang) return;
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
                      {langInfo.labelHi} अर्थ सुनें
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
                          यह 1 लाइन + {langInfo.labelHi}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            unlockOnlineAudio();
                            const reqLang = targetLang;
                            if (!isHindi && speechMode !== 'en' && hasMissingTargetTranslations && preferOnline) {
                              const { hindiBlocks, hindiSentences } =
                                await resolveTranslationsForSpeech(showLineMode);
                              if (targetLangRef.current !== reqLang) return;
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
                          यहीं से आगे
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
              ✓ टिक किए कठिन शब्द ({tickedWords.length}) — सुनने के लिए टैप करें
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
                  सब सुनें
                </button>
              )}
              <button
                type="button"
                onClick={() => setTickedWords([])}
                className="text-[10px] font-semibold text-amber-900 hover:underline"
              >
                साफ़ करें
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
            <h2 className="text-xs font-semibold text-slate-700">शब्द-अर्थ (खोजें या टैप करें)</h2>
            <button
              type="button"
              onClick={() => setShowWordsDrawer(false)}
              className="text-xs text-slate-500"
            >
              बंद करें
            </button>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const q = wordSearchQuery.trim();
              if (!q) return;
              const tok = enrichWordToken(lookupSingleWord(q));
              setSelectedWord(tok);
              setSelectedWordLoc(null);
              const reqLang = targetLang;
              const reqSeq = ++wordLookupSeqRef.current;
              if (tok.clean) {
                speakWord(tok.clean);
                if (!tok.foundInDict && preferOnline) {
                  setIsLookingUpWord(true);
                  const onlineHi = await translateWordOnline(tok.clean, undefined, reqLang);
                  if (wordLookupSeqRef.current === reqSeq) {
                    setIsLookingUpWord(false);
                  }
                  if (targetLangRef.current !== reqLang) return;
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
                value={wordSearchQuery}
                onChange={(e) => setWordSearchQuery(e.target.value)}
                placeholder={`कोई भी स्पेलिंग लिखकर ${langInfo.labelHi} अर्थ देखें...`}
                className="h-8 w-full rounded-lg border border-slate-300 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-8 items-center rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              खोजें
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
                <span className="text-xs font-bold text-slate-900 truncate w-full">{token.clean}</span>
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
                    : isHindi
                      ? 'शब्दकोश में नहीं'
                      : preferOnline
                        ? 'टैप करके खोजें'
                        : 'ऑनलाइन चालू करें'}
                </span>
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
              { id: 'hindi', label: `${langInfo.labelHi} अर्थ` },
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
                  1. इंग्लिश पाठ — फ़ोटो जैसी हूबहू लाइनें (शब्द पर टैप करें)
                </h2>
                <div className="mt-2 space-y-3">
                  {paragraphs.map((para, pIdx) => {
                    const baseLineNum = paragraphLineOffsets[pIdx] || 0;

                    return (
                      <div key={para.id} className="space-y-1">
                        {para.photoLines.map((pLine, lIdx) => {
                          const displayLineNo = String(baseLineNum + lIdx + 1).padStart(2, '0');
                          const isCurrentActiveLine =
                            activePhotoLineIdx?.pIdx === pIdx && activePhotoLineIdx?.lIdx === lIdx;

                          return (
                            <div
                              key={pLine.id}
                              ref={isCurrentActiveLine ? activeSentenceRef : undefined}
                              className="flex items-baseline gap-1.5 overflow-x-auto"
                            >
                              <span className="w-[20px] shrink-0 font-mono text-[10px] font-semibold text-slate-400 tabular-nums select-none">
                                {displayLineNo}
                              </span>
                              <div className="inline-flex items-baseline gap-[0.22em] whitespace-nowrap text-[length:var(--pg-en-size,13px)] leading-[1.65] text-slate-900">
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
                                      className={`inline-flex items-baseline whitespace-nowrap rounded-sm ${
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
                                              ? 'यहाँ रोका गया है — यहीं से आगे सुनें'
                                              : 'यहाँ से पढ़ना शुरू किया है'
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
                                        className={`inline rounded px-[2px] font-semibold whitespace-nowrap transition-colors ${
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
                  2. कैसे पढ़ते हैं — फ़ोटो जैसी लाइनें (
                  {pronIsDeva && langInfo.category === 'world'
                    ? 'हिंदी लिपि में उच्चारण'
                    : `${langInfo.labelHi} लिपि में उच्चारण`}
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
                              className="flex items-baseline gap-1.5 overflow-x-auto"
                            >
                              <span className="w-[20px] shrink-0 font-mono text-[10px] font-semibold text-blue-400 tabular-nums select-none">
                                {displayLineNo}
                              </span>
                              <div
                                dir={pronIsRtl ? 'rtl' : undefined}
                                className="inline-flex items-baseline gap-[0.24em] whitespace-nowrap text-[length:var(--pg-pron-size,13px)] font-medium leading-[1.65] text-blue-950"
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
                                      className={`inline-flex items-baseline whitespace-nowrap rounded-sm px-[1px] ${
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
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h2 className="text-[11px] font-semibold text-emerald-700 truncate">
                      3. {langInfo.labelHi} अनुवाद (पूरे वाक्य का अर्थ)
                    </h2>
                    {preferOnline && (
                      <span className="text-[10px] font-semibold text-blue-700 whitespace-nowrap">
                        {isEnhancingOnline
                          ? '· ऑनलाइन सुधार...'
                          : hasOnlineEnhanced && !hasMissingTargetTranslations
                            ? '· ऑनलाइन शुद्ध'
                            : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {preferOnline && !isEnhancingOnline && hasMissingTargetTranslations && (
                      <button
                        type="button"
                        onClick={retryOnlineTranslations}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" />
                        दोबारा लोड
                      </button>
                    )}
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={handleSpeakAllTranslation}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
                      >
                        <Volume2 className="h-3 w-3" />
                        {langInfo.labelHi} सुनें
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
                                {`${langInfo.labelHi} अनुवाद लोड हो रहा है... `}
                              </span>
                            ) : preferOnline ? (
                              <button
                                type="button"
                                onClick={retryOnlineTranslations}
                                className="text-xs font-medium text-amber-800 underline underline-offset-2 hover:text-amber-950 mr-1"
                              >
                                {`${langInfo.labelHi} अनुवाद लोड नहीं हुआ — पुनः प्रयास करें`}
                              </button>
                            ) : (
                              <span className="text-xs font-medium text-amber-800">
                                {`${langInfo.labelHi} अनुवाद के लिए "ऑनलाइन" चुनें। `}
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
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-baseline gap-1 overflow-x-auto">
                      {isMarkerHere && (
                        <span
                          className={`inline-block self-center mr-0.5 h-2 w-2 rounded-full shrink-0 ${
                            isPaused ? 'bg-rose-600' : 'bg-emerald-600'
                          }`}
                        />
                      )}
                      <span className="mr-0.5 font-mono text-[10px] font-semibold text-slate-400 tabular-nums shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="inline-flex items-baseline gap-[0.22em] whitespace-nowrap font-semibold text-[length:var(--pg-line-en-size,13px)] text-slate-900">
                        {line.words.map((token, wIdx) => (
                          <button
                            key={`${line.id}-lw-${wIdx}`}
                            type="button"
                            onClick={() =>
                              handleWordClick(token, { blockIndex: index, charOffset: 0 })
                            }
                            className="rounded px-[2px] whitespace-nowrap hover:bg-blue-100"
                          >
                            {token.raw}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p
                      dir={pronIsRtl ? 'rtl' : undefined}
                      className={`overflow-x-auto whitespace-nowrap text-[length:var(--pg-line-pron-size,12px)] font-medium text-blue-900 ${
                        pronIsRtl ? 'text-right' : ''
                      }`}
                    >
                      {line.pronunciation}
                    </p>
                    <p
                      dir={langInfo.rtl ? 'rtl' : undefined}
                      className={`text-xs font-semibold text-emerald-900 ${
                        langInfo.rtl ? 'text-right' : ''
                      }`}
                    >
                      {line.hindi ? (
                        line.hindi
                      ) : isEnhancingOnline ? (
                        <span className="font-medium text-blue-700">
                          {langInfo.labelHi} अनुवाद लोड हो रहा है...
                        </span>
                      ) : preferOnline ? (
                        <button
                          type="button"
                          onClick={retryOnlineTranslations}
                          className="font-medium text-amber-800 underline underline-offset-2 hover:text-amber-950"
                        >
                          {langInfo.labelHi} अनुवाद पुनः प्रयास करें
                        </button>
                      ) : (
                        <span className="font-medium text-amber-800">
                          {langInfo.labelHi} अनुवाद के लिए &quot;ऑनलाइन&quot; चुनें
                        </span>
                      )}
                    </p>
                  </div>
                  {speechSupported && (
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleSpeakSingleSentence(line.english, index, line.hindi, true)
                        }
                        aria-label={`यह 1 लाइन इंग्लिश और ${langInfo.labelHi} में सुनें`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 text-[10px] font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        सुनें+{langInfo.labelHi}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          unlockOnlineAudio();
                          const reqLang = targetLang;
                          if (!isHindi && speechMode !== 'en' && hasMissingTargetTranslations && preferOnline) {
                            const { hindiBlocks, hindiSentences } =
                              await resolveTranslationsForSpeech(true);
                            if (targetLangRef.current !== reqLang) return;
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
                  onClick={() => handlePlayFullPage()}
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
