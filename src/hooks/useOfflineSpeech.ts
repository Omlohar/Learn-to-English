import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SourceLangCode,
  TargetLangCode,
  getSourceLanguage,
  getTargetLanguage,
  isSourceLanguageVoice,
  isTargetLanguageVoice,
  matchesLanguageScript,
} from '../engine/languages';
import {
  ONLINE_EN_IN_VOICE_ID,
  ONLINE_EN_US_VOICE_ID,
  ONLINE_HINDI_VOICE_ID,
  VoiceBoostLevel,
  sanitizeEnglishTextForAudio,
  sanitizeHindiTextForAudio,
  sanitizeIndicTextForAudio,
  setVoiceBoostLevel,
  speakTextOnline,
  stopOnlineAudio,
  unlockOnlineAudio,
} from '../engine/onlineTts';
import { getHinglishSpokenHindi } from '../engine/onlineTranslate';
import { wordToDevanagari } from '../engine/phonetics';
import { UiLang } from '../engine/uiLang';

function isOnlineEnVoiceId(name: string): boolean {
  return name === ONLINE_EN_IN_VOICE_ID || name === ONLINE_EN_US_VOICE_ID;
}

function estimateWordCharOffset(text: string, ratio: number): number {
  if (!text) return 0;
  const clamped = Math.min(0.999, Math.max(0, ratio));
  let idx = Math.floor(clamped * text.length);
  if (/\s/.test(text[idx] || '')) {
    let next = idx;
    while (next < text.length && /\s/.test(text[next])) next += 1;
    if (next < text.length) {
      idx = next;
    } else {
      let prev = idx;
      while (prev > 0 && /\s/.test(text[prev])) prev -= 1;
      idx = prev;
    }
  }
  while (idx > 0 && !/\s/.test(text[idx - 1])) {
    idx -= 1;
  }
  return idx;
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

export function useOfflineSpeech(
  preferOnlineVoice = false,
  targetLang: TargetLangCode = 'hi',
  sourceLang: SourceLangCode = 'en',
  uiLang: UiLang = 'en'
) {
  const uiMsg = useCallback(
    (en: string, gu: string, hi: string) => (uiLang === 'en' ? en : uiLang === 'gu' ? gu : hi),
    [uiLang]
  );
  const langInfo = getTargetLanguage(targetLang);
  const srcInfo = getSourceLanguage(sourceLang);
  const targetDisplayName = uiLang === 'en' ? langInfo.nativeName : langInfo.labelHi;
  const canUseOnlineTargetTts = Boolean(langInfo.onlineTtsCode);
  const effectiveSourceOnlineTtsCode: string | null =
    sourceLang === 'en'
      ? null // handled by onlineEnLang selector
      : sourceLang === 'sa'
        ? 'hi' // Sanskrit Devanagari reads cleanly via online Hindi TTS when user taps Listen
        : srcInfo.onlineTtsCode;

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
  const [rate, setRate] = useState<number>(1.0);
  const [voiceBoost, setVoiceBoostState] = useState<VoiceBoostLevel>(() => {
    try {
      const saved = Number(localStorage.getItem('padhoguide_voice_boost_v1'));
      if (saved === 2 || saved === 3 || saved === 4) return saved;
      // Migrate older boost values saved before the 4x upgrade
      if (saved === 1.5) return 2;
      if (saved === 2.2) return 3;
    } catch {
      // ignore storage errors
    }
    return 1;
  });
  const [voiceName, setVoiceNameState] = useState<string>(
    preferOnlineVoice ? ONLINE_EN_IN_VOICE_ID : ''
  );
  const [hindiVoiceName, setHindiVoiceNameState] = useState<string>(
    preferOnlineVoice && canUseOnlineTargetTts ? ONLINE_HINDI_VOICE_ID : ''
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [hindiVoices, setHindiVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const userPickedEnRef = useRef(false);
  const userPickedHiRef = useRef(false);
  const voiceNameRef = useRef<string>(voiceName);
  const hindiVoiceNameRef = useRef<string>(hindiVoiceName);
  const prevTargetLangRef = useRef<TargetLangCode>(targetLang);
  const prevSourceLangRef = useRef<SourceLangCode>(sourceLang);
  const cancelledRef = useRef(false);
  const playbackSessionRef = useRef(0);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const gapTimerRef = useRef<number | null>(null);
  const currentPosRef = useRef<SpeechPosition>({
    blockIndex: 0,
    sentenceIndex: 0,
    charOffset: 0,
  });
  const savedBlocksRef = useRef<string[]>([]);
  const savedHindiBlocksRef = useRef<string[]>([]);
  const savedHindiSentencesRef = useRef<string[][]>([]);

  useEffect(() => {
    voiceNameRef.current = voiceName;
  }, [voiceName]);

  useEffect(() => {
    hindiVoiceNameRef.current = hindiVoiceName;
  }, [hindiVoiceName]);

  const clearAudioNotice = useCallback(() => {
    setAudioNotice(null);
  }, []);

  const setVoiceName = useCallback((name: string) => {
    userPickedEnRef.current = !isOnlineEnVoiceId(name);
    voiceNameRef.current = name;
    setVoiceNameState(name);
  }, []);

  useEffect(() => {
    setVoiceBoostLevel(voiceBoost);
    try {
      localStorage.setItem('padhoguide_voice_boost_v1', String(voiceBoost));
    } catch {
      // ignore storage errors
    }
  }, [voiceBoost]);

  const setVoiceBoost = useCallback(
    (level: VoiceBoostLevel) => {
      setVoiceBoostState(level);
      setVoiceBoostLevel(level);
      if (level > 1 && !preferOnlineVoice) {
        setAudioNotice(
          uiMsg(
            'Voice Booster only amplifies online audio — offline audio is capped at your phone volume (100%).',
            'વોઇસ બૂસ્ટર ફક્ત ઓનલાઇન અવાજ મોટો કરે છે — ઓફલાઇન અવાજ ફોનના 100% વોલ્યુમ સુધી સીમિત છે.',
            'वॉइस बूस्टर केवल ऑनलाइन आवाज़ को तेज़ करता है — ऑफ़लाइन आवाज़ फ़ोन के 100% वॉल्यूम तक सीमित है।'
          )
        );
      } else {
        setAudioNotice(null);
      }
    },
    [preferOnlineVoice, uiMsg]
  );

  const setHindiVoiceName = useCallback((name: string) => {
    userPickedHiRef.current = name !== ONLINE_HINDI_VOICE_ID;
    hindiVoiceNameRef.current = name;
    setHindiVoiceNameState(name);
    setAudioNotice(null);
  }, []);

  useEffect(() => {
    const hasSynth = typeof window !== 'undefined' && 'speechSynthesis' in window;
    const hasAudio = typeof window !== 'undefined' && typeof Audio !== 'undefined';
    setIsSupported(hasSynth || hasAudio);
    if (!hasSynth) {
      if (prevTargetLangRef.current !== targetLang) {
        prevTargetLangRef.current = targetLang;
        userPickedHiRef.current = false;
        stopOnlineAudio();
        setAudioNotice(null);
      }
      if (preferOnlineVoice) {
        if (!userPickedEnRef.current) {
          setVoiceNameState(ONLINE_EN_IN_VOICE_ID);
        }
        setHindiVoiceNameState(canUseOnlineTargetTts ? ONLINE_HINDI_VOICE_ID : '');
      }
      return;
    }

    const loadVoices = () => {
      const all = window.speechSynthesis.getVoices();
      const enList = all
        .filter((v) => isSourceLanguageVoice(v, sourceLang))
        .sort((a, b) => {
          const aNet = !a.localService;
          const bNet = !b.localService;
          const aScore =
            (preferOnlineVoice ? (aNet ? 4 : 0) : a.localService ? 4 : 0) +
            (sourceLang === 'en' && a.lang.toLowerCase().includes('in') ? 2 : 0) +
            (/google|natural|neural|samantha|daniel|rishi|heera|veena/i.test(a.name) ? 2 : 0) -
            (/espeak|pico/i.test(a.name) ? 2 : 0);
          const bScore =
            (preferOnlineVoice ? (bNet ? 4 : 0) : b.localService ? 4 : 0) +
            (sourceLang === 'en' && b.lang.toLowerCase().includes('in') ? 2 : 0) +
            (/google|natural|neural|samantha|daniel|rishi|heera|veena/i.test(b.name) ? 2 : 0) -
            (/espeak|pico/i.test(b.name) ? 2 : 0);
          return bScore - aScore;
        });

      if (prevSourceLangRef.current !== sourceLang) {
        prevSourceLangRef.current = sourceLang;
        userPickedEnRef.current = false;
        setAudioNotice(null);
        playbackSessionRef.current += 1;
        activeUtteranceRef.current = null;
        stopOnlineAudio();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      }

      if (prevTargetLangRef.current !== targetLang) {
        prevTargetLangRef.current = targetLang;
        userPickedHiRef.current = false;
        setAudioNotice(null);
        playbackSessionRef.current += 1;
        activeUtteranceRef.current = null;
        stopOnlineAudio();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      }

      const isNaturalQualityVoice = (v: SpeechSynthesisVoice): boolean => {
        if (/espeak|compact|festival|pico/i.test(v.name)) return false;
        return /natural|neural|wavenet|swara|madhur|kalpana|hemant|lekha|veena|enhanced|premium/i.test(
          v.name
        );
      };

      const hiList = all
        .filter((v) => isTargetLanguageVoice(v, targetLang))
        .sort((a, b) => {
          const aNet = !a.localService;
          const bNet = !b.localService;
          const aNat = isNaturalQualityVoice(a);
          const bNat = isNaturalQualityVoice(b);
          const targetNorm = langInfo.ttsLang.toLowerCase();
          const aScore =
            (aNat ? 10 : 0) +
            (preferOnlineVoice ? (aNet ? 5 : 1) : a.localService ? 5 : 0) +
            (a.lang.toLowerCase().replace('_', '-') === targetNorm ? 2 : 0) +
            (/google/i.test(a.name) ? 2 : 0) +
            (/espeak|compact|festival|pico/i.test(a.name) ? -8 : 0);
          const bScore =
            (bNat ? 10 : 0) +
            (preferOnlineVoice ? (bNet ? 5 : 1) : b.localService ? 5 : 0) +
            (b.lang.toLowerCase().replace('_', '-') === targetNorm ? 2 : 0) +
            (/google/i.test(b.name) ? 2 : 0) +
            (/espeak|compact|festival|pico/i.test(b.name) ? -8 : 0);
          return bScore - aScore;
        });

      const dedupeByName = (list: SpeechSynthesisVoice[]) => {
        const seen = new Set<string>();
        return list.filter((v) => {
          if (seen.has(v.name)) return false;
          seen.add(v.name);
          return true;
        });
      };

      const uniqueHiList = dedupeByName(hiList);
      setVoices(dedupeByName(enList));
      setHindiVoices(uniqueHiList);

      const currEn = voiceNameRef.current;
      const currHi = hindiVoiceNameRef.current;
      const bestNaturalHi = uniqueHiList.find((v) => isNaturalQualityVoice(v));

      if (preferOnlineVoice) {
        if (!userPickedEnRef.current || !currEn) {
          voiceNameRef.current = ONLINE_EN_IN_VOICE_ID;
          setVoiceNameState(ONLINE_EN_IN_VOICE_ID);
        }
        if (bestNaturalHi) {
          // Prefer a genuine Natural/Neural voice (e.g. Microsoft Swara/Madhur) over monotone translate_tts
          if (!userPickedHiRef.current || !currHi || currHi === ONLINE_HINDI_VOICE_ID) {
            hindiVoiceNameRef.current = bestNaturalHi.name;
            setHindiVoiceNameState(bestNaturalHi.name);
          }
        } else if (canUseOnlineTargetTts) {
          if (!userPickedHiRef.current || !currHi) {
            hindiVoiceNameRef.current = ONLINE_HINDI_VOICE_ID;
            setHindiVoiceNameState(ONLINE_HINDI_VOICE_ID);
          }
        } else if (!userPickedHiRef.current || currHi === ONLINE_HINDI_VOICE_ID) {
          const nextHi = uniqueHiList[0]?.name || '';
          hindiVoiceNameRef.current = nextHi;
          setHindiVoiceNameState(nextHi);
        }
      } else {
        if (!userPickedEnRef.current || isOnlineEnVoiceId(currEn)) {
          const nextEn = enList[0]?.name || '';
          voiceNameRef.current = nextEn;
          setVoiceNameState(nextEn);
        }
        if (!userPickedHiRef.current || currHi === ONLINE_HINDI_VOICE_ID) {
          const nextHi = uniqueHiList[0]?.name || '';
          hindiVoiceNameRef.current = nextHi;
          setHindiVoiceNameState(nextHi);
        }
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    // Android Chrome / WebViews sometimes populate voices slightly asynchronously
    const t1 = window.setTimeout(loadVoices, 250);
    const t2 = window.setTimeout(loadVoices, 900);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [canUseOnlineTargetTts, langInfo.ttsLang, preferOnlineVoice, sourceLang, targetLang]);

  useEffect(() => {
    return () => {
      playbackSessionRef.current += 1;
      activeUtteranceRef.current = null;
      if (gapTimerRef.current !== null) {
        window.clearTimeout(gapTimerRef.current);
        gapTimerRef.current = null;
      }
      stopOnlineAudio();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const clearTimersAndCancel = useCallback(() => {
    playbackSessionRef.current += 1;
    if (gapTimerRef.current !== null) {
      window.clearTimeout(gapTimerRef.current);
      gapTimerRef.current = null;
    }
    activeUtteranceRef.current = null;
    stopOnlineAudio();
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
    (text: string, customRate?: number, forceLocalOnly = false) => {
      const cleanText =
        sourceLang === 'en'
          ? sanitizeEnglishTextForAudio(text)
          : sourceLang === 'sa' || sourceLang === 'hi' || sourceLang === 'mr' || sourceLang === 'ne'
            ? sanitizeHindiTextForAudio(text, false)
            : sanitizeIndicTextForAudio(text);
      const u = new SpeechSynthesisUtterance(cleanText);
      u.lang =
        sourceLang === 'en'
          ? voiceName === ONLINE_EN_US_VOICE_ID
            ? 'en-US'
            : 'en-IN'
          : srcInfo.ttsLang;
      u.rate = customRate ?? rate;
      u.pitch = 1;

      const availableVoices =
        voices.length > 0
          ? voices
          : window.speechSynthesis
              .getVoices()
              .filter((v) => isSourceLanguageVoice(v, sourceLang));

      const chosen = forceLocalOnly
        ? availableVoices.find((v) => v.localService)
        : (!isOnlineEnVoiceId(voiceName)
            ? availableVoices.find((v) => v.name === voiceName)
            : undefined) ||
          (preferOnlineVoice ? availableVoices.find((v) => !v.localService) : undefined) ||
          availableVoices.find((v) => v.localService) ||
          availableVoices[0];

      if (chosen) {
        u.voice = chosen;
        u.lang = chosen.lang.replace('_', '-');
      }
      return u;
    },
    [preferOnlineVoice, rate, sourceLang, srcInfo.ttsLang, voiceName, voices]
  );

  const createHindiUtterance = useCallback(
    (hindiText: string, customRate?: number, forceLocalOnly = false) => {
      const cleanHi =
        langInfo.isDevanagari || targetLang === 'hi-Latn'
          ? sanitizeHindiTextForAudio(hindiText, false)
          : sanitizeIndicTextForAudio(hindiText);
      const u = new SpeechSynthesisUtterance(cleanHi);
      const targetNorm = langInfo.ttsLang.toLowerCase();
      u.lang = langInfo.ttsLang;
      // Keep Indic speech calm & articulate on Android TTS (avoid rushed clipping)
      u.rate = customRate ?? Math.max(0.74, Math.min(0.95, rate));
      u.pitch = 1;

      const availableHi =
        hindiVoices.length > 0
          ? hindiVoices
          : window.speechSynthesis
              .getVoices()
              .filter((v) => isTargetLanguageVoice(v, targetLang));

      const chosen = forceLocalOnly
        ? availableHi.find((v) => v.localService && v.lang.toLowerCase().replace('_', '-') === targetNorm) ||
          availableHi.find((v) => v.localService)
        : (hindiVoiceName !== ONLINE_HINDI_VOICE_ID
            ? availableHi.find((v) => v.name === hindiVoiceName)
            : undefined) ||
          (preferOnlineVoice
            ? availableHi.find((v) => !v.localService && v.lang.toLowerCase().replace('_', '-') === targetNorm)
            : undefined) ||
          availableHi.find((v) => v.localService && v.lang.toLowerCase().replace('_', '-') === targetNorm) ||
          availableHi.find((v) => v.lang.toLowerCase().replace('_', '-') === targetNorm) ||
          availableHi.find((v) => v.localService) ||
          availableHi[0];

      if (chosen) {
        u.voice = chosen;
        u.lang = chosen.lang.replace('_', '-');
      }
      return u;
    },
    [hindiVoiceName, hindiVoices, langInfo.isDevanagari, langInfo.ttsLang, preferOnlineVoice, rate, targetLang]
  );

  const safeSpeak = useCallback((utterance: SpeechSynthesisUtterance) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    // Always silence online MP3 playback and any queued browser speech before starting a new utterance
    stopOnlineAudio();
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    } catch {
      // ignore synth queue cleanup errors
    }
    activeUtteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }, []);

  const shouldUseOnlineHindi =
    preferOnlineVoice &&
    canUseOnlineTargetTts &&
    (!hindiVoiceName || hindiVoiceName === ONLINE_HINDI_VOICE_ID);

  const shouldUseOnlineEnglish =
    preferOnlineVoice &&
    (sourceLang === 'en' || Boolean(effectiveSourceOnlineTtsCode)) &&
    (!userPickedEnRef.current || isOnlineEnVoiceId(voiceName));

  const onlineEnLang: string =
    sourceLang === 'en'
      ? voiceName === ONLINE_EN_US_VOICE_ID
        ? 'en-US'
        : 'en-IN'
      : effectiveSourceOnlineTtsCode || srcInfo.ttsLang;

  const speakEnglishViaSynth = useCallback(
    (
      enStr: string,
      onDone: () => void,
      onFail: () => void,
      customRate?: number,
      onWordOffset?: (charOffsetInStr: number) => void
    ) => {
      if (cancelledRef.current) return;
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onFail();
        return;
      }
      const uEn = createUtterance(enStr, customRate, false);
      uEn.onboundary = (event) => {
        if (isCurrent() && activeUtteranceRef.current === uEn && event.name === 'word' && onWordOffset) {
          onWordOffset(event.charIndex);
        }
      };
      uEn.onend = () => {
        if (isCurrent() && activeUtteranceRef.current === uEn) onDone();
      };
      uEn.onerror = (event) => {
        if (!isCurrent() || activeUtteranceRef.current !== uEn) return;
        const errCode = (event as SpeechSynthesisErrorEvent | undefined)?.error;
        if (errCode === 'canceled' || errCode === 'interrupted') return;
        if (uEn.voice && !uEn.voice.localService) {
          const localU = createUtterance(enStr, customRate, true);
          localU.onboundary = (bEvent) => {
            if (isCurrent() && activeUtteranceRef.current === localU && bEvent.name === 'word' && onWordOffset) {
              onWordOffset(bEvent.charIndex);
            }
          };
          localU.onend = () => {
            if (isCurrent() && activeUtteranceRef.current === localU) onDone();
          };
          localU.onerror = (lErr) => {
            if (!isCurrent() || activeUtteranceRef.current !== localU) return;
            const localCode = (lErr as SpeechSynthesisErrorEvent | undefined)?.error;
            if (localCode === 'canceled' || localCode === 'interrupted') return;
            onFail();
          };
          safeSpeak(localU);
          return;
        }
        onFail();
      };
      safeSpeak(uEn);
    },
    [createUtterance, safeSpeak]
  );

  const speakEnglishUnified = useCallback(
    (
      enStr: string,
      onDone: () => void,
      onFail: () => void,
      customRate?: number,
      onWordOffset?: (charOffsetInStr: number) => void
    ) => {
      if (cancelledRef.current) return;
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      if (shouldUseOnlineEnglish) {
        speakTextOnline(enStr, {
          lang: onlineEnLang,
          rate: customRate ?? rate,
          onDone: () => {
            if (isCurrent()) onDone();
          },
          onFail: () => {
            if (isCurrent()) {
              speakEnglishViaSynth(enStr, onDone, onFail, customRate, onWordOffset);
            }
          },
          onProgress: onWordOffset
            ? (ratio) => {
                if (isCurrent()) {
                  onWordOffset(estimateWordCharOffset(enStr, ratio));
                }
              }
            : undefined,
        });
        return;
      }
      speakEnglishViaSynth(enStr, onDone, onFail, customRate, onWordOffset);
    },
    [onlineEnLang, rate, shouldUseOnlineEnglish, speakEnglishViaSynth]
  );

  const speakHindiViaSynth = useCallback(
    (hindiStr: string, onDone: () => void, onFail: () => void) => {
      if (cancelledRef.current) return;
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setAudioNotice(
          uiMsg(
            `${targetDisplayName} voice is unavailable right now. Check internet or switch to Online mode.`,
            `${targetDisplayName} અવાજ હમણાં ઉપલબ્ધ નથી. ઇન્ટરનેટ તપાસો અથવા "ઓનલાઇન" મોડ પસંદ કરો.`,
            `${langInfo.labelHi} आवाज़ अभी उपलब्ध नहीं है। इंटरनेट जाँचें या "ऑनलाइन" मोड चुनें।`
          )
        );
        onDone();
        return;
      }
      const availableForLang =
        hindiVoices.length > 0
          ? hindiVoices
          : window.speechSynthesis
              .getVoices()
              .filter((v) => isTargetLanguageVoice(v, targetLang));
      // Never feed non-English Indian script to an unrelated English voice
      if (availableForLang.length === 0) {
        setAudioNotice(
          langInfo.onlineTtsCode
            ? uiMsg(
                `${targetDisplayName} audio could not play — check internet or download ${langInfo.offlineHintHi} voice on your device.`,
                `${targetDisplayName} ઓડિયો ચાલી શક્યો નથી — ઇન્ટરનેટ તપાસો અથવા ${langInfo.offlineHintHi} અવાજ ડાઉનલોડ કરો.`,
                `${langInfo.labelHi} ऑडियो अभी नहीं चल पाया — इंटरनेट जाँचें या डिवाइस में ${langInfo.offlineHintHi} आवाज़ डाउनलोड करें।`
              )
            : uiMsg(
                `${targetDisplayName} voice is not installed — go to Settings → Text-to-speech → download ${langInfo.offlineHintHi}.`,
                `${targetDisplayName} અવાજ ડાઉનલોડ નથી — Settings → Text-to-speech → ${langInfo.offlineHintHi} ડાઉનલોડ કરો.`,
                `${langInfo.labelHi} आवाज़ डिवाइस में डाउनलोड नहीं है — Settings → Text-to-speech → ${langInfo.offlineHintHi} डाउनलोड करें।`
              )
        );
        onDone();
        return;
      }
      const uHi = createHindiUtterance(hindiStr, undefined, false);
      uHi.onend = () => {
        if (isCurrent() && activeUtteranceRef.current === uHi) onDone();
      };
      uHi.onerror = (event) => {
        if (!isCurrent() || activeUtteranceRef.current !== uHi) return;
        const errCode = (event as SpeechSynthesisErrorEvent | undefined)?.error;
        if (errCode === 'canceled' || errCode === 'interrupted') return;
        if (uHi.voice && !uHi.voice.localService) {
          const localU = createHindiUtterance(hindiStr, undefined, true);
          localU.onend = () => {
            if (isCurrent() && activeUtteranceRef.current === localU) onDone();
          };
          localU.onerror = (lErr) => {
            if (!isCurrent() || activeUtteranceRef.current !== localU) return;
            const localCode = (lErr as SpeechSynthesisErrorEvent | undefined)?.error;
            if (localCode === 'canceled' || localCode === 'interrupted') return;
            onFail();
          };
          safeSpeak(localU);
          return;
        }
        onFail();
      };
      safeSpeak(uHi);
    },
    [createHindiUtterance, hindiVoices, langInfo.labelHi, langInfo.offlineHintHi, langInfo.onlineTtsCode, safeSpeak, targetDisplayName, targetLang, uiMsg]
  );

  const speakHindiUnified = useCallback(
    (hindiStr: string, onDone: () => void, onFail: () => void) => {
      if (cancelledRef.current) return;
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      const trimmed = hindiStr.trim();
      if (!trimmed) {
        onDone();
        return;
      }
      // For Hinglish output, speak the saved Devanagari Hindi companion so Hindi voice sounds natural
      const spokenText =
        targetLang === 'hi-Latn' ? getHinglishSpokenHindi(trimmed) || trimmed : trimmed;
      // Ironclad guard: NEVER feed wrong-script text (like Hindi Devanagari) to a non-Devanagari voice
      if (
        targetLang === 'hi-Latn'
          ? !matchesLanguageScript(spokenText, 'hi') && !matchesLanguageScript(trimmed, 'hi-Latn')
          : !langInfo.isDevanagari && !matchesLanguageScript(spokenText, targetLang)
      ) {
        onDone();
        return;
      }
      setAudioNotice(null);
      if (shouldUseOnlineHindi && langInfo.onlineTtsCode) {
        speakTextOnline(spokenText, {
          lang: langInfo.onlineTtsCode,
          rate,
          onDone: () => {
            if (isCurrent()) onDone();
          },
          onFail: () => {
            if (isCurrent()) {
              speakHindiViaSynth(spokenText, onDone, onFail);
            }
          },
        });
        return;
      }
      speakHindiViaSynth(spokenText, onDone, onFail);
    },
    [langInfo.isDevanagari, langInfo.onlineTtsCode, rate, shouldUseOnlineHindi, speakHindiViaSynth, targetLang]
  );

  const speakWord = useCallback(
    (word: string, overrideSourceLang?: SourceLangCode) => {
      if (!isSupported || !word.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActivePhase('en');
      setActiveLineIndex(null);
      setActiveSentenceRange(null);
      setActiveWordCharIndex(null);
      const done = () => {
        if (isCurrent()) setActivePhase(null);
      };

      const speakRate = Math.max(0.65, rate - 0.1);
      if (overrideSourceLang && overrideSourceLang !== sourceLang) {
        const oInfo = getSourceLanguage(overrideSourceLang);
        const isDeva =
          overrideSourceLang === 'sa' ||
          overrideSourceLang === 'hi' ||
          overrideSourceLang === 'mr' ||
          overrideSourceLang === 'ne';
        const cleanWord =
          overrideSourceLang === 'en'
            ? sanitizeEnglishTextForAudio(word.toLowerCase())
            : isDeva
              ? sanitizeHindiTextForAudio(word, false)
              : sanitizeIndicTextForAudio(word);
        const onlineCode = overrideSourceLang === 'sa' ? 'hi' : oInfo.onlineTtsCode;

        const playViaSynth = () => {
          if (!isCurrent() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
            done();
            return;
          }
          const u = new SpeechSynthesisUtterance(cleanWord);
          u.lang = oInfo.ttsLang;
          u.rate = speakRate;
          const match = window.speechSynthesis
            .getVoices()
            .find((v) => isSourceLanguageVoice(v, overrideSourceLang));
          if (match) {
            u.voice = match;
            u.lang = match.lang.replace('_', '-');
          }
          u.onend = () => {
            if (isCurrent() && activeUtteranceRef.current === u) done();
          };
          u.onerror = () => {
            if (isCurrent() && activeUtteranceRef.current === u) done();
          };
          safeSpeak(u);
        };

        if (preferOnlineVoice && onlineCode) {
          speakTextOnline(cleanWord, {
            lang: onlineCode,
            rate: speakRate,
            onDone: done,
            onFail: playViaSynth,
          });
          return;
        }
        playViaSynth();
        return;
      }

      speakEnglishUnified(word.toLowerCase(), done, done, speakRate);
    },
    [clearTimersAndCancel, isSupported, preferOnlineVoice, rate, safeSpeak, sourceLang, speakEnglishUnified]
  );

  /** Speaks a hard/congested spelling extra slowly first, then clearly once more */
  const speakWordSlowRepeat = useCallback(
    (word: string) => {
      if (!isSupported || !word.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActivePhase('en');
      const clean = word.toLowerCase().trim();
      const done = () => {
        if (isCurrent()) setActivePhase(null);
      };
      speakEnglishUnified(
        clean,
        () => {
          if (!isCurrent()) return;
          gapTimerRef.current = window.setTimeout(() => {
            if (!isCurrent()) return;
            speakEnglishUnified(clean, done, done, 0.85);
          }, 220);
        },
        done,
        0.54
      );
    },
    [clearTimersAndCancel, isSupported, speakEnglishUnified]
  );

  /** Speaks syllable chunks slowly then the full word */
  const speakWordBreakdown = useCallback(
    (chunks: string[], fullWord: string) => {
      if (!isSupported || !fullWord.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActivePhase('en');

      const parts = chunks.map((p) => p.trim()).filter(Boolean);
      const done = () => {
        if (isCurrent()) setActivePhase(null);
      };

      const speakPart = (idx: number) => {
        if (!isCurrent()) return;
        if (idx >= parts.length) {
          gapTimerRef.current = window.setTimeout(() => {
            if (!isCurrent()) return;
            speakEnglishUnified(fullWord.toLowerCase(), done, done, 0.82);
          }, 220);
          return;
        }
        // Speak individual phonetic chunks slowly via synth so tiny fragments aren't spelled letter-by-letter
        speakEnglishViaSynth(
          parts[idx].toLowerCase(),
          () => {
            if (isCurrent()) {
              gapTimerRef.current = window.setTimeout(() => speakPart(idx + 1), 160);
            }
          },
          () => {
            if (isCurrent()) {
              gapTimerRef.current = window.setTimeout(() => speakPart(idx + 1), 160);
            }
          },
          0.62
        );
      };

      speakPart(0);
    },
    [clearTimersAndCancel, isSupported, speakEnglishUnified, speakEnglishViaSynth]
  );

  /** Spells an English word out letter-by-letter, then speaks the full word clearly */
  const spellWordAloud = useCallback(
    (word: string) => {
      if (!isSupported || !word.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      const letters = Array.from(word.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 22));
      if (letters.length === 0) return;

      setIsSpeakingAll(false);
      setIsPaused(false);
      setActivePhase('en');
      const done = () => {
        if (isCurrent()) setActivePhase(null);
      };

      const speakLetter = (idx: number) => {
        if (!isCurrent()) return;
        if (idx >= letters.length) {
          gapTimerRef.current = window.setTimeout(() => {
            if (!isCurrent()) return;
            speakEnglishUnified(word.toLowerCase(), done, done, 0.78);
          }, 260);
          return;
        }
        speakEnglishViaSynth(
          letters[idx],
          () => {
            if (isCurrent()) {
              gapTimerRef.current = window.setTimeout(() => speakLetter(idx + 1), 170);
            }
          },
          () => {
            if (isCurrent()) {
              gapTimerRef.current = window.setTimeout(() => speakLetter(idx + 1), 170);
            }
          },
          0.72
        );
      };

      speakLetter(0);
    },
    [clearTimersAndCancel, isSupported, speakEnglishUnified, speakEnglishViaSynth]
  );

  /** Explains the word's meaning aloud in the selected target language */
  const speakWordInHindi = useCallback(
    (word: string, hindiMeaning: string, foundInDict = true) => {
      if (!isSupported || !word.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActivePhase('hi');
      const pron = wordToDevanagari(word);
      const done = () => {
        if (isCurrent()) setActivePhase(null);
      };
      if (targetLang === 'hi' || targetLang === 'hi-Latn') {
        const spokenMeaning =
          targetLang === 'hi-Latn'
            ? getHinglishSpokenHindi(hindiMeaning) || hindiMeaning
            : hindiMeaning;
        const spokenHi =
          foundInDict && spokenMeaning && spokenMeaning !== pron
            ? targetLang === 'hi-Latn'
              ? `${pron} का अर्थ है ${spokenMeaning}`
              : `${pron} का हिंदी अर्थ है ${spokenMeaning}`
            : `${pron} का हिंदी शब्दकोश अर्थ उपलब्ध नहीं है`;
        speakHindiUnified(spokenHi, done, done);
        return;
      }
      if (hindiMeaning && hindiMeaning !== pron) {
        speakHindiUnified(hindiMeaning, done, done);
      } else {
        speakEnglishUnified(word.toLowerCase(), done, done);
      }
    },
    [clearTimersAndCancel, isSupported, speakEnglishUnified, speakHindiUnified, targetLang]
  );

  /** Speaks any Hindi translation text aloud */
  const speakHindiBlock = useCallback(
    (hindiText: string) => {
      if (!isSupported || !hindiText.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActivePhase('hi');
      setActiveLineIndex(null);
      setActiveSentenceRange(null);
      setActiveWordCharIndex(null);
      const done = () => {
        if (isCurrent()) setActivePhase(null);
      };
      speakHindiUnified(hindiText, done, done);
    },
    [clearTimersAndCancel, isSupported, speakHindiUnified]
  );

  /** Speaks English test sentence aloud */
  const speakEnglishTest = useCallback(
    (englishText: string) => {
      if (!isSupported || !englishText.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);
      setActivePhase('en');
      setActiveLineIndex(null);
      setActiveSentenceRange(null);
      setActiveWordCharIndex(null);
      const done = () => {
        if (isCurrent()) setActivePhase(null);
      };
      speakEnglishUnified(englishText, done, done);
    },
    [clearTimersAndCancel, isSupported, speakEnglishUnified]
  );

  /** Replays all ticked difficult words with their Hindi meanings */
  const speakTickedList = useCallback(
    (items: Array<{ word: string; hindi: string }>) => {
      if (!isSupported || items.length === 0) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);

      const step = (idx: number) => {
        if (!isCurrent()) return;
        if (idx >= items.length) {
          setActivePhase(null);
          return;
        }
        const item = items[idx];
        setActivePhase('en');

        const nextItem = () => {
          if (!isCurrent()) return;
          gapTimerRef.current = window.setTimeout(() => step(idx + 1), 220);
        };

        const speakHindiForWord = () => {
          if (!isCurrent()) return;
          if (!item.hindi) {
            nextItem();
            return;
          }
          gapTimerRef.current = window.setTimeout(() => {
            if (!isCurrent()) return;
            setActivePhase('hi');
            speakHindiUnified(item.hindi, nextItem, nextItem);
          }, 220);
        };

        speakEnglishUnified(item.word.toLowerCase(), speakHindiForWord, speakHindiForWord, 0.72);
      };

      step(0);
    },
    [clearTimersAndCancel, isSupported, speakEnglishUnified, speakHindiUnified]
  );

  const speakLine = useCallback(
    (lineText: string, index: number, hindiText?: string, forceBoth = false) => {
      if (!isSupported || !lineText.trim()) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      setIsSpeakingAll(false);
      setIsPaused(false);
      setStartMarker({ blockIndex: index, sentenceIndex: 0, charOffset: 0 });
      setActiveLineIndex(index);
      setActiveSentenceRange({ blockIndex: index, sentenceIndex: 0, start: 0, end: lineText.length });
      setActiveWordCharIndex(null);

      const clearActive = () => {
        if (!isCurrent()) return;
        activeUtteranceRef.current = null;
        setActivePhase(null);
        setActiveLineIndex(null);
        setActiveSentenceRange(null);
        setActiveWordCharIndex(null);
      };

      const mode = forceBoth ? 'both' : speechMode;

      if (mode === 'hi' && hindiText?.trim()) {
        setActivePhase('hi');
        speakHindiUnified(hindiText, clearActive, clearActive);
        return;
      }

      setActivePhase('en');
      speakEnglishUnified(
        lineText,
        () => {
          if (isCurrent() && mode === 'both' && hindiText?.trim()) {
            gapTimerRef.current = window.setTimeout(() => {
              if (!isCurrent()) return;
              setActivePhase('hi');
              setActiveWordCharIndex(null);
              speakHindiUnified(hindiText, clearActive, clearActive);
            }, 240);
          } else {
            clearActive();
          }
        },
        clearActive,
        undefined,
        (offset) => {
          if (isCurrent()) setActiveWordCharIndex(offset);
        }
      );
    },
    [clearTimersAndCancel, isSupported, speakEnglishUnified, speakHindiUnified, speechMode]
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
      modeOverride?: SpeechMode,
      hindiSentencesPerBlock?: string[][]
    ) => {
      if (!isSupported || blocks.length === 0) return;
      unlockOnlineAudio();
      cancelledRef.current = false;
      clearTimersAndCancel();
      const sessionId = playbackSessionRef.current;
      const isCurrent = () => !cancelledRef.current && playbackSessionRef.current === sessionId;
      savedBlocksRef.current = blocks;
      if (hindiBlocks) savedHindiBlocksRef.current = hindiBlocks;
      if (hindiSentencesPerBlock) savedHindiSentencesRef.current = hindiSentencesPerBlock;
      const effectiveHindiBlocks = hindiBlocks || savedHindiBlocksRef.current;
      const effectiveHindiSentences = hindiSentencesPerBlock || savedHindiSentencesRef.current;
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

        const sentences = (
          trimmed.match(/[^.!?।॥。！？؟]+[.!?।॥。！？؟]+|[^.!?।॥。！？؟]+$/g) || [trimmed]
        )
          .map((s) => s.trim())
          .filter(Boolean);

        const alignedHiList = effectiveHindiSentences[blockIndex];
        const rawHindiBlock = (effectiveHindiBlocks[blockIndex] || '').trim();
        const hindiSentences =
          alignedHiList && alignedHiList.length > 0
            ? alignedHiList
            : (rawHindiBlock.match(/[^।.!?]+[।.!?]+|[^।.!?]+$/g) || [rawHindiBlock])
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
        if (!isCurrent()) return;
        if (qIdx >= queue.length) {
          setIsSpeakingAll(false);
          setIsPaused(false);
          setActivePhase(null);
          setPausedPosition(null);
          setActiveLineIndex(null);
          setActiveSentenceRange(null);
          setActiveWordCharIndex(null);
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
          setActivePhase(null);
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
          if (isCurrent()) {
            gapTimerRef.current = window.setTimeout(() => {
              if (isCurrent()) {
                speakQueueItem(qIdx + 1, spokenCount + 1);
              }
            }, 220);
          }
        };

        const handleErr = () => {
          if (isCurrent()) {
            activeUtteranceRef.current = null;
            setActivePhase(null);
            setIsSpeakingAll(false);
            setActiveLineIndex(null);
            setActiveSentenceRange(null);
            setActiveWordCharIndex(null);
          }
        };

        if (mode === 'hi') {
          if (!item.hindiText.trim()) {
            advanceNext();
            return;
          }
          setActivePhase('hi');
          speakHindiUnified(item.hindiText, advanceNext, handleErr);
          return;
        }

        setActivePhase('en');
        speakEnglishUnified(
          item.text,
          mode === 'both' && item.hindiText
            ? () => {
                if (!isCurrent()) return;
                gapTimerRef.current = window.setTimeout(() => {
                  if (!isCurrent()) return;
                  setActivePhase('hi');
                  setActiveWordCharIndex(null);
                  speakHindiUnified(item.hindiText, advanceNext, handleErr);
                }, 240);
              }
            : advanceNext,
          handleErr,
          undefined,
          (offsetInSlice) => {
            if (!isCurrent()) return;
            const absOffset = item.charOffset + offsetInSlice;
            currentPosRef.current = {
              blockIndex: item.blockIndex,
              sentenceIndex: item.sentenceIndex,
              charOffset: absOffset,
            };
            setActiveWordCharIndex(absOffset);
          }
        );
      };

      speakQueueItem(0, 0);
    },
    [autoStopLines, clearTimersAndCancel, isSupported, speakEnglishUnified, speakHindiUnified, speechMode]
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
    (blocks?: string[], hindiBlocks?: string[], hindiSentencesPerBlock?: string[][]) => {
      const targetBlocks = blocks && blocks.length > 0 ? blocks : savedBlocksRef.current;
      const targetHindi = hindiBlocks && hindiBlocks.length > 0 ? hindiBlocks : savedHindiBlocksRef.current;
      const targetHiSents =
        hindiSentencesPerBlock && hindiSentencesPerBlock.length > 0
          ? hindiSentencesPerBlock
          : savedHindiSentencesRef.current;
      if (!pausedPosition || targetBlocks.length === 0) return;
      playFrom(
        targetBlocks,
        pausedPosition.blockIndex,
        pausedPosition.charOffset,
        autoStopLines,
        targetHindi,
        undefined,
        targetHiSents
      );
    },
    [autoStopLines, pausedPosition, playFrom]
  );

  const playChapter = useCallback(
    (
      blocks: string[],
      hindiBlocks?: string[],
      modeOverride?: SpeechMode,
      hindiSentencesPerBlock?: string[][]
    ) => {
      playFrom(blocks, 0, 0, autoStopLines, hindiBlocks, modeOverride, hindiSentencesPerBlock);
    },
    [autoStopLines, playFrom]
  );

  return {
    isSupported,
    hasHindiVoice: hindiVoices.length > 0,
    usingOnlineHindiVoice: shouldUseOnlineHindi,
    usingOnlineEnglishVoice: shouldUseOnlineEnglish,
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
    pausedPosition,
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
  };
}
