import { useCallback, useEffect, useRef, useState } from 'react';
import { wordToDevanagari } from '../engine/phonetics';

function sanitizeTextForSpeech(raw: string): string {
  return raw
    .replace(/\b(?:[A-Za-z]\.){2,}[A-Za-z]\b/g, (m) => m.replace(/\./g, ''))
    .replace(/[_|\\/<>~^*#[\]{}]+/g, ' ')
    .replace(/\b[A-Z]{2,}\b/g, (w) => w.toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeHindiForSpeech(raw: string): string {
  return raw
    .replace(/[_|\\/<>~^*#[\]{}]+/g, ' ')
    .replace(/\b[A-Za-z][A-Za-z']*\b/g, (w) => wordToDevanagari(w) || w)
    .replace(/\s+/g, ' ')
    .trim();
}

export type SpeechMode = 'en' | 'hi' | 'both';

export interface SpeechPosition {
  blockIndex: number;
  sentenceIndex: number;
  charOffset: number;
}

export interface SentenceRange {
  blockIndex: number;
  sentenceIndex: number;
  start: number;
  end: number;
}

export function useOfflineSpeech() {
  const [isSupported, setIsSupported] = useState(false);
  const [isSpeakingAll, setIsSpeakingAll] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [speechMode, setSpeechMode] = useState<SpeechMode>('both');
  const [activePhase, setActivePhase] = useState<'en' | 'hi' | null>(null);
  const [activeLineIndex, setActiveLineIndex] = useState<number | null>(null);
  const [activeSentenceRange, setActiveSentenceRange] = useState<SentenceRange | null>(null);
  const [activeWordCharIndex, setActiveWordCharIndex] = useState<number | null>(null);
  const [startMarker, setStartMarker] = useState<SpeechPosition | null>(null);
  const [pausedPosition, setPausedPosition] = useState<SpeechPosition | null>(null);
  const [autoStopLines, setAutoStopLines] = useState<number | null>(null);
  const [rate, setRate] = useState<number>(0.85);
  const [voiceName, setVoiceName] = useState<string>('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [hindiVoices, setHindiVoices] = useState<SpeechSynthesisVoice[]>([]);

  const cancelledRef = useRef(false);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const gapTimerRef = useRef<number | null>(null);
  const currentPosRef = useRef<SpeechPosition>({
    blockIndex: 0,
    sentenceIndex: 0,
    charOffset: 0,
  });
  const savedBlocksRef = useRef<string[]>([]);
  const savedHindiBlocksRef = useRef<string[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsSupported(false);
      return;
    }
    setIsSupported(true);

    const loadVoices = () => {
      const all = window.speechSynthesis.getVoices();
      const enList = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
      const hiList = all.filter((v) => {
        const lang = v.lang.toLowerCase().replace('_', '-');
        return lang.startsWith('hi') || v.name.toLowerCase().includes('hindi');
      });
      setVoices(enList);
      setHindiVoices(hiList);

      if (enList.length > 0 && !voiceName) {
        const localIndian = enList.find(
          (v) => v.localService && v.lang.toLowerCase().includes('in')
        );
        const localEn = enList.find((v) => v.localService);
        const indianEn = enList.find((v) => v.lang.toLowerCase().includes('in'));
        setVoiceName((localIndian || localEn || indianEn || enList[0]).name);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [voiceName]);

  const clearTimersAndCancel = useCallback(() => {
    if (gapTimerRef.current !== null) {
      window.clearTimeout(gapTimerRef.current);
      gapTimerRef.current = null;
    }
    activeUtteranceRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stop = useCallback(() => {
    cancelledRef.current = true;
    clearTimersAndCancel();
    setIsSpeakingAll(false);
    setIsPaused(false);
    setActivePhase(null);
    setPausedPosition(null);
    setStartMarker(null);
    setActiveLineIndex(null);
    setActiveSentenceRange(null);
    setActiveWordCharIndex(null);
  }, [clearTimersAndCancel]);

  const createUtterance = useCallback(
    (text: string, customRate?: number) => {
      const cleanText = sanitizeTextForSpeech(text);
      const u = new SpeechSynthesisUtterance(cleanText);
      u.lang = 'en-US';
      u.rate = customRate ?? rate;
      u.pitch = 1;

      const availableVoices =
        voices.length > 0
          ? voices
          : window.speechSynthesis
              .getVoices()
              .filter((v) => v.lang.toLowerCase().startsWith('en'));

      const chosen =
        availableVoices.find((v) => v.name === voiceName) ||
        availableVoices.find((v) => v.localService) ||
        availableVoices[0];

      if (chosen) {
        u.voice = chosen;
        u.lang = chosen.lang;
      }
      return u;
    },
    [rate, voiceName, voices]
  );

  const createHindiUtterance = useCallback(
    (hindiText: string, customRate?: number) => {
      const cleanHi = sanitizeHindiForSpeech(hindiText);
      const u = new SpeechSynthesisUtterance(cleanHi);
      u.lang = 'hi-IN';
      u.rate = customRate ?? Math.min(1.0, rate + 0.05);
      u.pitch = 1;

      const availableHi =
        hindiVoices.length > 0
          ? hindiVoices
          : window.speechSynthesis.getVoices().filter((v) => {
              const lang = v.lang.toLowerCase().replace('_', '-');
              return lang.startsWith('hi') || v.name.toLowerCase().includes('hindi');
            });

      const chosen =
        availableHi.find((v) => v.localService && v.lang.toLowerCase().replace('_', '-') === 'hi-in') ||
        availableHi.find((v) => v.lang.toLowerCase().replace('_', '-') === 'hi-in') ||
        availableHi.find((v) => v.localService) ||
        availableHi[0];

      if (chosen) {
        u.voice = chosen;
        u.lang = chosen.lang;
      }
      return u;
    },
    [hindiVoices, rate]
  );

  const speakWord = useCallback(
    (word: string) => {
      if (!isSupported || !word.trim()) return;
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActiveLineIndex(null);
      setActiveSentenceRange(null);
      setActiveWordCharIndex(null);
      const u = createUtterance(word.toLowerCase(), Math.max(0.6, rate - 0.12));
      window.speechSynthesis.speak(u);
    },
    [createUtterance, isSupported, rate]
  );

  /** Speaks a hard/congested spelling extra slowly first, then clearly once more */
  const speakWordSlowRepeat = useCallback(
    (word: string) => {
      if (!isSupported || !word.trim()) return;
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      const clean = word.toLowerCase().trim();
      const u1 = createUtterance(clean, 0.52);
      const u2 = createUtterance(clean, 0.78);
      window.speechSynthesis.speak(u1);
      window.speechSynthesis.speak(u2);
    },
    [createUtterance, isSupported]
  );

  /** Speaks syllable chunks slowly then the full word */
  const speakWordBreakdown = useCallback(
    (chunks: string[], fullWord: string) => {
      if (!isSupported || !fullWord.trim()) return;
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      for (const part of chunks) {
        if (!part.trim()) continue;
        window.speechSynthesis.speak(createUtterance(part.toLowerCase(), 0.62));
      }
      window.speechSynthesis.speak(createUtterance(fullWord.toLowerCase(), 0.75));
    },
    [createUtterance, isSupported]
  );

  /** Explains the word's meaning aloud purely in Hindi */
  const speakWordInHindi = useCallback(
    (word: string, hindiMeaning: string, foundInDict = true) => {
      if (!isSupported || !word.trim()) return;
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      const pron = wordToDevanagari(word);
      const spokenHi =
        foundInDict && hindiMeaning && hindiMeaning !== pron
          ? `${pron} का हिंदी अर्थ है ${hindiMeaning}`
          : `${pron} का हिंदी शब्दकोश अर्थ उपलब्ध नहीं है`;
      window.speechSynthesis.speak(createHindiUtterance(spokenHi));
    },
    [createHindiUtterance, isSupported]
  );

  /** Speaks any Hindi translation text aloud */
  const speakHindiBlock = useCallback(
    (hindiText: string) => {
      if (!isSupported || !hindiText.trim()) return;
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActiveLineIndex(null);
      setActiveSentenceRange(null);
      setActiveWordCharIndex(null);
      const parts = hindiText
        .split(/[।.!?]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const part of parts) {
        window.speechSynthesis.speak(createHindiUtterance(part));
      }
    },
    [createHindiUtterance, isSupported]
  );

  /** Replays all ticked difficult words with their Hindi meanings */
  const speakTickedList = useCallback(
    (items: Array<{ word: string; hindi: string }>) => {
      if (!isSupported || items.length === 0) return;
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      for (const item of items) {
        window.speechSynthesis.speak(createUtterance(item.word.toLowerCase(), 0.65));
        if (item.hindi) {
          window.speechSynthesis.speak(createHindiUtterance(item.hindi));
        }
      }
    },
    [createHindiUtterance, createUtterance, isSupported]
  );

  const speakLine = useCallback(
    (lineText: string, index: number, hindiText?: string, forceBoth = false) => {
      if (!isSupported || !lineText.trim()) return;
      cancelledRef.current = false;
      clearTimersAndCancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      setStartMarker({ blockIndex: index, sentenceIndex: 0, charOffset: 0 });
      setActiveLineIndex(index);
      setActiveSentenceRange({ blockIndex: index, sentenceIndex: 0, start: 0, end: lineText.length });
      setActiveWordCharIndex(null);

      const clearActive = () => {
        activeUtteranceRef.current = null;
        setActivePhase(null);
        setActiveLineIndex(null);
        setActiveSentenceRange(null);
        setActiveWordCharIndex(null);
      };

      const mode = forceBoth ? 'both' : speechMode;

      if (mode === 'hi' && hindiText?.trim()) {
        setActivePhase('hi');
        const uHi = createHindiUtterance(hindiText);
        activeUtteranceRef.current = uHi;
        uHi.onend = clearActive;
        uHi.onerror = clearActive;
        window.speechSynthesis.speak(uHi);
        return;
      }

      setActivePhase('en');
      const u = createUtterance(lineText);
      activeUtteranceRef.current = u;
      u.onboundary = (event) => {
        if (event.name === 'word') {
          setActiveWordCharIndex(event.charIndex);
        }
      };
      u.onerror = clearActive;
      u.onend = () => {
        if (!cancelledRef.current && mode === 'both' && hindiText?.trim()) {
          gapTimerRef.current = window.setTimeout(() => {
            if (cancelledRef.current) return;
            setActivePhase('hi');
            setActiveWordCharIndex(null);
            const uHi = createHindiUtterance(hindiText);
            activeUtteranceRef.current = uHi;
            uHi.onend = clearActive;
            uHi.onerror = clearActive;
            window.speechSynthesis.speak(uHi);
          }, 90);
        } else {
          clearActive();
        }
      };
      window.speechSynthesis.speak(u);
    },
    [clearTimersAndCancel, createHindiUtterance, createUtterance, isSupported, speechMode]
  );

  /**
   * Plays blocks sentence-by-sentence continuously starting from (startBlockIndex, startCharOffset).
   * Supports English only ('en'), Hindi explanation ('hi'), or English + Hindi ('both').
   */
  const playFrom = useCallback(
    (
      blocks: string[],
      startBlockIndex = 0,
      startCharOffset = 0,
      limitSentences: number | null = autoStopLines,
      hindiBlocks?: string[],
      modeOverride?: SpeechMode
    ) => {
      if (!isSupported || blocks.length === 0) return;
      cancelledRef.current = false;
      clearTimersAndCancel();
      savedBlocksRef.current = blocks;
      if (hindiBlocks) savedHindiBlocksRef.current = hindiBlocks;
      const effectiveHindiBlocks = hindiBlocks || savedHindiBlocksRef.current;
      const mode = modeOverride ?? speechMode;

      setIsPaused(false);
      setPausedPosition(null);
      setIsSpeakingAll(true);

      interface QueueItem {
        text: string;
        hindiText: string;
        blockIndex: number;
        sentenceIndex: number;
        charOffset: number;
        sentenceStart: number;
        sentenceEnd: number;
      }

      const queue: QueueItem[] = [];
      let markerAssigned = false;

      blocks.forEach((block, blockIndex) => {
        if (blockIndex < startBlockIndex) return;
        const trimmed = block.trim();
        if (!trimmed) return;

        const sentences = (trimmed.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [trimmed])
          .map((s) => s.trim())
          .filter(Boolean);

        const rawHindiBlock = (effectiveHindiBlocks[blockIndex] || '').trim();
        const hindiSentences = (rawHindiBlock.match(/[^।.!?]+[।.!?]+|[^।.!?]+$/g) || [rawHindiBlock])
          .map((s) => s.trim())
          .filter(Boolean);

        let cursor = 0;

        sentences.forEach((cleanS, sentenceIndex) => {
          const foundIdx = trimmed.indexOf(cleanS, cursor);
          const sentStart = foundIdx !== -1 ? foundIdx : cursor;
          const sentEnd = sentStart + cleanS.length;
          cursor = sentEnd;

          if (blockIndex === startBlockIndex && sentEnd <= startCharOffset) {
            return;
          }

          let speakStart = sentStart;
          if (
            blockIndex === startBlockIndex &&
            startCharOffset > sentStart &&
            startCharOffset < sentEnd
          ) {
            let safeStart = startCharOffset;
            while (safeStart > sentStart && !/\s/.test(trimmed[safeStart - 1])) {
              safeStart -= 1;
            }
            speakStart = safeStart;
          }

          const speakSlice = trimmed.slice(speakStart, sentEnd).trimStart();
          const trimmedLead = trimmed.slice(speakStart, sentEnd).length - speakSlice.length;
          const exactCharOffset = speakStart + trimmedLead;

          if (!speakSlice) return;

          if (!markerAssigned) {
            markerAssigned = true;
            setStartMarker({
              blockIndex,
              sentenceIndex,
              charOffset: exactCharOffset,
            });
          }

          queue.push({
            text: speakSlice,
            hindiText: hindiSentences[sentenceIndex] || '',
            blockIndex,
            sentenceIndex,
            charOffset: exactCharOffset,
            sentenceStart: sentStart,
            sentenceEnd: sentEnd,
          });
        });
      });

      if (queue.length === 0) {
        setIsSpeakingAll(false);
        return;
      }

      const speakQueueItem = (qIdx: number, spokenCount: number) => {
        if (cancelledRef.current || qIdx >= queue.length) {
          if (!cancelledRef.current) {
            setIsSpeakingAll(false);
            setIsPaused(false);
            setPausedPosition(null);
            setActiveLineIndex(null);
            setActiveSentenceRange(null);
            setActiveWordCharIndex(null);
          }
          return;
        }

        if (limitSentences !== null && spokenCount >= limitSentences) {
          const nextItem = queue[qIdx];
          const savedPos: SpeechPosition = {
            blockIndex: nextItem.blockIndex,
            sentenceIndex: nextItem.sentenceIndex,
            charOffset: nextItem.charOffset,
          };
          setPausedPosition(savedPos);
          setStartMarker(savedPos);
          setIsSpeakingAll(false);
          setIsPaused(true);
          setActiveLineIndex(nextItem.blockIndex);
          setActiveSentenceRange({
            blockIndex: nextItem.blockIndex,
            sentenceIndex: nextItem.sentenceIndex,
            start: nextItem.sentenceStart,
            end: nextItem.sentenceEnd,
          });
          setActiveWordCharIndex(nextItem.charOffset);
          return;
        }

        const item = queue[qIdx];
        currentPosRef.current = {
          blockIndex: item.blockIndex,
          sentenceIndex: item.sentenceIndex,
          charOffset: item.charOffset,
        };
        setActiveLineIndex(item.blockIndex);
        setActiveSentenceRange({
          blockIndex: item.blockIndex,
          sentenceIndex: item.sentenceIndex,
          start: item.sentenceStart,
          end: item.sentenceEnd,
        });
        setActiveWordCharIndex(item.charOffset);

        const advanceNext = () => {
          if (!cancelledRef.current) {
            gapTimerRef.current = window.setTimeout(() => {
              if (!cancelledRef.current) {
                speakQueueItem(qIdx + 1, spokenCount + 1);
              }
            }, 90);
          }
        };

        const handleErr = () => {
          if (!cancelledRef.current) {
            activeUtteranceRef.current = null;
            setActivePhase(null);
            setIsSpeakingAll(false);
            setActiveLineIndex(null);
            setActiveSentenceRange(null);
            setActiveWordCharIndex(null);
          }
        };

        if (mode === 'hi') {
          setActivePhase('hi');
          const uHi = createHindiUtterance(item.hindiText || item.text);
          activeUtteranceRef.current = uHi;
          uHi.onend = advanceNext;
          uHi.onerror = handleErr;
          window.speechSynthesis.speak(uHi);
          return;
        }

        setActivePhase('en');
        const uEn = createUtterance(item.text);
        activeUtteranceRef.current = uEn;
        uEn.onboundary = (event) => {
          if (!cancelledRef.current && event.name === 'word') {
            const absOffset = item.charOffset + event.charIndex;
            currentPosRef.current = {
              blockIndex: item.blockIndex,
              sentenceIndex: item.sentenceIndex,
              charOffset: absOffset,
            };
            setActiveWordCharIndex(absOffset);
          }
        };
        uEn.onerror = handleErr;

        if (mode === 'both' && item.hindiText) {
          uEn.onend = () => {
            if (cancelledRef.current) return;
            gapTimerRef.current = window.setTimeout(() => {
              if (cancelledRef.current) return;
              setActivePhase('hi');
              setActiveWordCharIndex(null);
              const uHi = createHindiUtterance(item.hindiText);
              activeUtteranceRef.current = uHi;
              uHi.onend = advanceNext;
              uHi.onerror = handleErr;
              window.speechSynthesis.speak(uHi);
            }, 90);
          };
        } else {
          uEn.onend = advanceNext;
        }

        window.speechSynthesis.speak(uEn);
      };

      speakQueueItem(0, 0);
    },
    [autoStopLines, clearTimersAndCancel, createHindiUtterance, createUtterance, isSupported, speechMode]
  );

  const pause = useCallback(() => {
    if (!isSupported || !isSpeakingAll) return;
    cancelledRef.current = true;
    clearTimersAndCancel();
    const saved = { ...currentPosRef.current };
    setPausedPosition(saved);
    setStartMarker(saved);
    setIsSpeakingAll(false);
    setActivePhase(null);
    setIsPaused(true);
    setActiveLineIndex(saved.blockIndex);
    setActiveWordCharIndex(saved.charOffset);
  }, [clearTimersAndCancel, isSpeakingAll, isSupported]);

  const resume = useCallback(
    (blocks?: string[], hindiBlocks?: string[]) => {
      const targetBlocks = blocks && blocks.length > 0 ? blocks : savedBlocksRef.current;
      const targetHindi = hindiBlocks && hindiBlocks.length > 0 ? hindiBlocks : savedHindiBlocksRef.current;
      if (!pausedPosition || targetBlocks.length === 0) return;
      playFrom(
        targetBlocks,
        pausedPosition.blockIndex,
        pausedPosition.charOffset,
        autoStopLines,
        targetHindi
      );
    },
    [autoStopLines, pausedPosition, playFrom]
  );

  const playChapter = useCallback(
    (blocks: string[], hindiBlocks?: string[], modeOverride?: SpeechMode) => {
      playFrom(blocks, 0, 0, autoStopLines, hindiBlocks, modeOverride);
    },
    [autoStopLines, playFrom]
  );

  return {
    isSupported,
    hasHindiVoice: hindiVoices.length > 0,
    isSpeakingAll,
    isPaused,
    speechMode,
    activePhase,
    setSpeechMode,
    pausedPosition,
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
    speakTickedList,
    speakLine,
    playChapter,
    playFrom,
    pause,
    resume,
    stop,
  };
}
