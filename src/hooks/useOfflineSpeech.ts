import { useCallback, useEffect, useRef, useState } from 'react';

function sanitizeTextForSpeech(raw: string): string {
  return raw
    .replace(/\b(?:[A-Za-z]\.){2,}[A-Za-z]\b/g, (m) => m.replace(/\./g, ''))
    .replace(/[_|\\/<>~^*#[\]{}]+/g, ' ')
    .replace(/\b[A-Z]{2,}\b/g, (w) => w.toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();
}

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
  const [activeLineIndex, setActiveLineIndex] = useState<number | null>(null);
  const [activeSentenceRange, setActiveSentenceRange] = useState<SentenceRange | null>(null);
  const [activeWordCharIndex, setActiveWordCharIndex] = useState<number | null>(null);
  const [startMarker, setStartMarker] = useState<SpeechPosition | null>(null);
  const [pausedPosition, setPausedPosition] = useState<SpeechPosition | null>(null);
  const [autoStopLines, setAutoStopLines] = useState<number | null>(null);
  const [rate, setRate] = useState<number>(0.85);
  const [voiceName, setVoiceName] = useState<string>('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const cancelledRef = useRef(false);
  const currentPosRef = useRef<SpeechPosition>({
    blockIndex: 0,
    sentenceIndex: 0,
    charOffset: 0,
  });
  const savedBlocksRef = useRef<string[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsSupported(false);
      return;
    }
    setIsSupported(true);

    const loadVoices = () => {
      const list = window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang.toLowerCase().startsWith('en'));
      setVoices(list);
      if (list.length > 0 && !voiceName) {
        const localIndian = list.find((v) => v.localService && v.lang.toLowerCase().includes('in'));
        const localEn = list.find((v) => v.localService);
        const indianEn = list.find((v) => v.lang.toLowerCase().includes('in'));
        setVoiceName((localIndian || localEn || indianEn || list[0]).name);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [voiceName]);

  const stop = useCallback(() => {
    cancelledRef.current = true;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingAll(false);
    setIsPaused(false);
    setPausedPosition(null);
    setStartMarker(null);
    setActiveLineIndex(null);
    setActiveSentenceRange(null);
    setActiveWordCharIndex(null);
  }, []);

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
      const u = createUtterance(word.toLowerCase(), Math.max(0.65, rate - 0.1));
      window.speechSynthesis.speak(u);
    },
    [createUtterance, isSupported, rate]
  );

  const speakLine = useCallback(
    (lineText: string, index: number) => {
      if (!isSupported || !lineText.trim()) return;
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
      setIsSpeakingAll(false);
      setIsPaused(false);
      setStartMarker({ blockIndex: index, sentenceIndex: 0, charOffset: 0 });
      setActiveLineIndex(index);
      setActiveSentenceRange({ blockIndex: index, sentenceIndex: 0, start: 0, end: lineText.length });
      setActiveWordCharIndex(null);

      const u = createUtterance(lineText);
      u.onboundary = (event) => {
        if (event.name === 'word') {
          setActiveWordCharIndex(event.charIndex);
        }
      };
      u.onend = () => {
        setActiveLineIndex(null);
        setActiveSentenceRange(null);
        setActiveWordCharIndex(null);
      };
      u.onerror = () => {
        setActiveLineIndex(null);
        setActiveSentenceRange(null);
        setActiveWordCharIndex(null);
      };
      window.speechSynthesis.speak(u);
    },
    [createUtterance, isSupported]
  );

  /**
   * Plays blocks sentence-by-sentence continuously starting from (startBlockIndex, startCharOffset).
   * - Highlights the exact active sentence line as it reads
   * - Places a visible startMarker dot where reading began or stopped
   * - Automatically pauses after `autoStopLines` sentences if configured (e.g. 5 or 10 lines)
   */
  const playFrom = useCallback(
    (
      blocks: string[],
      startBlockIndex = 0,
      startCharOffset = 0,
      limitSentences: number | null = autoStopLines
    ) => {
      if (!isSupported || blocks.length === 0) return;
      cancelledRef.current = false;
      window.speechSynthesis.cancel();
      savedBlocksRef.current = blocks;
      setIsPaused(false);
      setPausedPosition(null);
      setIsSpeakingAll(true);

      interface QueueItem {
        text: string;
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

        // Auto-stop right at the requested line limit (e.g., 10 lines) and leave resume bookmark on the NEXT line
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

        const u = createUtterance(item.text);
        u.onboundary = (event) => {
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
        u.onend = () => {
          if (!cancelledRef.current) {
            speakQueueItem(qIdx + 1, spokenCount + 1);
          }
        };
        u.onerror = () => {
          if (!cancelledRef.current) {
            setIsSpeakingAll(false);
            setActiveLineIndex(null);
            setActiveSentenceRange(null);
            setActiveWordCharIndex(null);
          }
        };
        window.speechSynthesis.speak(u);
      };

      speakQueueItem(0, 0);
    },
    [autoStopLines, createUtterance, isSupported]
  );

  const pause = useCallback(() => {
    if (!isSupported || !isSpeakingAll) return;
    cancelledRef.current = true;
    window.speechSynthesis.cancel();
    const saved = { ...currentPosRef.current };
    setPausedPosition(saved);
    setStartMarker(saved);
    setIsSpeakingAll(false);
    setIsPaused(true);
    setActiveLineIndex(saved.blockIndex);
    setActiveWordCharIndex(saved.charOffset);
  }, [isSpeakingAll, isSupported]);

  const resume = useCallback(
    (blocks?: string[]) => {
      const targetBlocks = blocks && blocks.length > 0 ? blocks : savedBlocksRef.current;
      if (!pausedPosition || targetBlocks.length === 0) return;
      playFrom(targetBlocks, pausedPosition.blockIndex, pausedPosition.charOffset, autoStopLines);
    },
    [autoStopLines, pausedPosition, playFrom]
  );

  const playChapter = useCallback(
    (blocks: string[]) => {
      playFrom(blocks, 0, 0, autoStopLines);
    },
    [autoStopLines, playFrom]
  );

  return {
    isSupported,
    isSpeakingAll,
    isPaused,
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
    speakLine,
    playChapter,
    playFrom,
    pause,
    resume,
    stop,
  };
}
