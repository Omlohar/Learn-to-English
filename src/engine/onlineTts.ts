import { wordToDevanagari } from './phonetics';

export const ONLINE_HINDI_VOICE_ID = '__online_tts__';
export const ONLINE_EN_IN_VOICE_ID = '__online_en_in__';
export const ONLINE_EN_US_VOICE_ID = '__online_en_us__';

// Tiny 44-byte silent WAV used strictly to unlock HTMLAudioElement inside user tap on Android Chrome
const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export function sanitizeEnglishTextForAudio(raw: string): string {
  return raw
    .replace(/\b(?:[A-Za-z]\.){2,}[A-Za-z]\b/g, (m) => m.replace(/\./g, ''))
    .replace(/[_|\\/<>~^*#[\]{}]+/g, ' ')
    .replace(/\b[A-Z]{2,}\b/g, (w) =>
      /[AEIOUY]/.test(w) && w !== 'USA' && w !== 'UAE' ? w.toLowerCase() : w
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeHindiTextForAudio(raw: string, keepDanda = true): string {
  const cleaned = raw
    .replace(/[_|\\/<>~^*#[\]{}]+/g, ' ')
    .replace(/[“”"‘’`]+/g, '')
    .replace(/(\.\.\.|…)+/g, ', ')
    .replace(/\s*[—–-]{2,}\s*/g, ', ')
    .replace(/\b[A-Za-z][A-Za-z']*\b/g, (w) => wordToDevanagari(w) || w)
    .replace(/\s+([।.,!?;:])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
  return keepDanda ? cleaned : cleaned.replace(/।/g, '. ');
}

export function sanitizeIndicTextForAudio(raw: string): string {
  return raw
    .replace(/[_|\\/<>~^*#[\]{}]+/g, ' ')
    .replace(/[“”"‘’`]+/g, '')
    .replace(/(\.\.\.|…)+/g, ', ')
    .replace(/\s*[—–-]{2,}\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitTextForOnlineTts(
  raw: string,
  lang: string,
  maxLen = 190
): string[] {
  const isEn = lang.startsWith('en');
  const isDeva = lang === 'hi' || lang === 'mr' || lang === 'ne';
  const text = isEn
    ? sanitizeEnglishTextForAudio(raw)
    : isDeva
      ? sanitizeHindiTextForAudio(raw, true)
      : sanitizeIndicTextForAudio(raw);
  if (!text) return [];
  if (text.length <= maxLen) return [text];

  // First split at full sentence boundaries so TTS keeps natural sentence intonation
  const sentenceParts = text
    .replace(/([।.!?])\s+/g, '$1\n')
    .replace(/([。！？])/g, '$1\n')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);

  // Only split overly long sentences at clause punctuation (comma/semicolon/colon)
  const safeParts: string[] = [];
  for (const s of sentenceParts) {
    if (s.length <= maxLen) {
      safeParts.push(s);
    } else {
      const clauses = s
        .replace(/([,;:])\s+/g, '$1\n')
        .replace(/([，；：])/g, '$1\n')
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean);
      safeParts.push(...clauses);
    }
  }

  const chunks: string[] = [];
  let current = '';

  const pushWordSplit = (longStr: string) => {
    const words = longStr.split(/\s+/).filter(Boolean);
    let buf = '';
    for (const w of words) {
      if ((buf ? `${buf} ${w}` : w).length <= maxLen) {
        buf = buf ? `${buf} ${w}` : w;
      } else {
        if (buf) chunks.push(buf);
        if (w.length > maxLen) {
          for (let pos = 0; pos < w.length; pos += maxLen) {
            const slice = w.slice(pos, pos + maxLen);
            if (slice.length === maxLen || pos + maxLen < w.length) {
              chunks.push(slice);
            } else {
              buf = slice;
            }
          }
          if (w.length % maxLen === 0) buf = '';
        } else {
          buf = w;
        }
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const part of safeParts) {
    if (part.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushWordSplit(part);
      continue;
    }

    const candidate = current ? `${current} ${part}` : part;
    if (candidate.length <= maxLen) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = part;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

export function splitHindiForTts(raw: string, maxLen = 190): string[] {
  return splitTextForOnlineTts(raw, 'hi', maxLen);
}

export type VoiceBoostLevel = 1 | 2 | 3 | 4;

let currentBoostLevel: VoiceBoostLevel = 1;
let sharedDirectAudio: HTMLAudioElement | null = null;
let sharedBoostAudio: HTMLAudioElement | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
let boostAudioCtx: AudioContext | null = null;
let boostGainNode: GainNode | null = null;
let boostGraphReady = false;
let audioUnlocked = false;
let activePlayToken = 0;
let activeTimeoutId: number | null = null;

function cancelBrowserSpeechSynthesis(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore synth cancel errors
    }
  }
}

function getDirectAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedDirectAudio) {
    sharedDirectAudio = new Audio();
    sharedDirectAudio.preload = 'auto';
    try {
      (sharedDirectAudio as HTMLAudioElement & { referrerPolicy?: string }).referrerPolicy = 'no-referrer';
    } catch {
      // ignore if unsupported
    }
    sharedDirectAudio.setAttribute('referrerpolicy', 'no-referrer');
  }
  return sharedDirectAudio;
}

function ensureBoostAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    if (!sharedBoostAudio) {
      sharedBoostAudio = new Audio();
      sharedBoostAudio.preload = 'auto';
      sharedBoostAudio.crossOrigin = 'anonymous';
    }
    if (!boostAudioCtx) {
      boostAudioCtx = new AudioCtx();
    }
    if (!boostGraphReady && boostAudioCtx && sharedBoostAudio) {
      const source = boostAudioCtx.createMediaElementSource(sharedBoostAudio);
      // Cut sub-bass rumble so laptop/phone speakers sound noticeably louder and clearer
      const highpass = boostAudioCtx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 85;
      highpass.Q.value = 0.7;

      // Stage 1: gentle speech leveler before gain so quiet syllables rise cleanly
      const leveler = boostAudioCtx.createDynamicsCompressor();
      leveler.threshold.value = -18;
      leveler.knee.value = 12;
      leveler.ratio.value = 4;
      leveler.attack.value = 0.004;
      leveler.release.value = 0.15;

      // Stage 2: progressive linear boost (2x = +6dB, 3x = +9.5dB, 4x = +12dB)
      const gain = boostAudioCtx.createGain();
      gain.gain.value = currentBoostLevel;

      // Stage 3: brickwall peak limiter after gain prevents harsh clipping/cracking at 4x
      const safetyLimiter = boostAudioCtx.createDynamicsCompressor();
      safetyLimiter.threshold.value = -1.5;
      safetyLimiter.knee.value = 3;
      safetyLimiter.ratio.value = 20;
      safetyLimiter.attack.value = 0.001;
      safetyLimiter.release.value = 0.08;

      source.connect(highpass);
      highpass.connect(leveler);
      leveler.connect(gain);
      gain.connect(safetyLimiter);
      safetyLimiter.connect(boostAudioCtx.destination);

      boostGainNode = gain;
      boostGraphReady = true;
    }
    if (boostGainNode && boostAudioCtx) {
      boostGainNode.gain.setTargetAtTime(currentBoostLevel, boostAudioCtx.currentTime, 0.02);
    }
    if (boostAudioCtx.state === 'suspended') {
      void boostAudioCtx.resume().catch(() => {});
    }
    return sharedBoostAudio;
  } catch {
    return null;
  }
}

export function getVoiceBoostLevel(): VoiceBoostLevel {
  return currentBoostLevel;
}

export function setVoiceBoostLevel(level: VoiceBoostLevel): void {
  currentBoostLevel = level;
  if (level > 1) {
    ensureBoostAudio();
  }
  if (boostGainNode && boostAudioCtx) {
    try {
      boostGainNode.gain.setTargetAtTime(level, boostAudioCtx.currentTime, 0.02);
    } catch {
      boostGainNode.gain.value = level;
    }
  }
}

/**
 * Call synchronously inside a user tap handler so Android Chrome permits audio.play()
 * and Web Audio Voice Booster output across sequential turns without NotAllowedError.
 */
export function unlockOnlineAudio(): void {
  if (currentBoostLevel > 1) {
    ensureBoostAudio();
  } else if (boostAudioCtx && boostAudioCtx.state === 'suspended') {
    void boostAudioCtx.resume().catch(() => {});
  }

  if (audioUnlocked || activeAudioEl) return;
  const audio = getDirectAudio();
  if (!audio) return;

  const unlockToken = activePlayToken;
  try {
    audio.muted = true;
    audio.src = SILENT_WAV_DATA_URL;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audioUnlocked = true;
        if (activePlayToken === unlockToken && audio.src === SILENT_WAV_DATA_URL) {
          audio.pause();
          audio.muted = false;
        }
      }).catch(() => {
        if (activePlayToken === unlockToken) {
          audio.muted = false;
        }
      });
    } else {
      audioUnlocked = true;
      if (activePlayToken === unlockToken) {
        audio.pause();
        audio.muted = false;
      }
    }
  } catch {
    if (activePlayToken === unlockToken) {
      audio.muted = false;
    }
  }
}

export const unlockOnlineHindiAudio = unlockOnlineAudio;

function clearElementListeners(audio: HTMLAudioElement | null): void {
  if (!audio) return;
  audio.onended = null;
  audio.onerror = null;
  audio.onplaying = null;
  audio.oncanplay = null;
  audio.onloadedmetadata = null;
  audio.ontimeupdate = null;
}

function stopAudioElement(audio: HTMLAudioElement | null): void {
  if (!audio) return;
  clearElementListeners(audio);
  try {
    audio.pause();
    audio.currentTime = 0;
  } catch {
    // ignore cleanup errors
  }
}

export function stopOnlineAudio(): void {
  activePlayToken += 1;
  if (activeTimeoutId !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeTimeoutId);
    activeTimeoutId = null;
  }
  stopAudioElement(activeAudioEl);
  stopAudioElement(sharedDirectAudio);
  stopAudioElement(sharedBoostAudio);
  activeAudioEl = null;
}

export const stopOnlineHindiAudio = stopOnlineAudio;

function toAudioPlaybackRate(speechRate: number): number {
  if (!Number.isFinite(speechRate)) return 1.0;
  return Math.max(0.7, Math.min(1.25, Number(speechRate.toFixed(2))));
}

function applyNaturalPitchAndRate(audio: HTMLAudioElement, playbackRate: number): void {
  try {
    const pitchEl = audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ('preservesPitch' in pitchEl) pitchEl.preservesPitch = true;
    if ('mozPreservesPitch' in pitchEl) pitchEl.mozPreservesPitch = true;
    if ('webkitPreservesPitch' in pitchEl) pitchEl.webkitPreservesPitch = true;
    audio.playbackRate = playbackRate;
  } catch {
    // ignore unsupported playbackRate / preservesPitch error
  }
}

export interface OnlineTtsOptions {
  lang: string;
  rate: number;
  onDone: () => void;
  onFail: () => void;
  onProgress?: (ratio: number) => void;
}

/**
 * Speaks text via same-origin /api/tts (when boosted 2x–4x) or Google Translate TTS MP3 stream.
 * Strict single-voice mutex prevents overlapping audio or double voices on laptop/desktop browsers.
 */
export function speakTextOnline(text: string, opts: OnlineTtsOptions): void {
  const { lang, rate, onDone, onFail, onProgress } = opts;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    onFail();
    return;
  }

  const directEl = getDirectAudio();
  const chunks = splitTextForOnlineTts(text, lang, 190);
  if (!directEl || chunks.length === 0) {
    onFail();
    return;
  }

  // Silence EVERY possible audio source (both HTML audio elements and browser speech queue)
  stopOnlineAudio();
  cancelBrowserSpeechSynthesis();

  const myToken = activePlayToken;
  const playbackRate = toAudioPlaybackRate(rate);
  const totalChars = Math.max(
    1,
    chunks.reduce((sum, c) => sum + c.length, 0)
  );
  const chunkOffsets: number[] = [];
  let acc = 0;
  for (const c of chunks) {
    chunkOffsets.push(acc);
    acc += c.length;
  }

  const clearLoadTimeout = () => {
    if (activeTimeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(activeTimeoutId);
      activeTimeoutId = null;
    }
  };

  const playChunk = (idx: number, allowProxy = true) => {
    if (myToken !== activePlayToken) return;
    if (idx >= chunks.length) {
      clearLoadTimeout();
      stopAudioElement(activeAudioEl);
      activeAudioEl = null;
      onDone();
      return;
    }

    const chunk = chunks[idx];
    const useBoost = allowProxy && currentBoostLevel > 1;
    const boostEl = useBoost ? ensureBoostAudio() : null;
    const audio = boostEl || directEl;
    const ttsUrl = boostEl
      ? `/api/tts?tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(chunk)}`
      : `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
          lang
        )}&q=${encodeURIComponent(chunk)}`;

    // Ensure the OTHER audio element is completely paused before starting this one
    clearLoadTimeout();
    stopAudioElement(sharedDirectAudio);
    stopAudioElement(sharedBoostAudio);
    activeAudioEl = audio;

    // Per-attempt settled guard prevents onerror + playPromise.catch + timeout from firing twice!
    let settled = false;

    const failNow = () => {
      if (settled || myToken !== activePlayToken) return;
      settled = true;
      clearLoadTimeout();
      stopAudioElement(audio);
      if (boostEl) {
        playChunk(idx, false);
        return;
      }
      activeAudioEl = null;
      onFail();
    };

    if (typeof window !== 'undefined') {
      activeTimeoutId = window.setTimeout(() => {
        failNow();
      }, 8000);
    }

    audio.onloadedmetadata = () => {
      if (settled || myToken !== activePlayToken) return;
      applyNaturalPitchAndRate(audio, playbackRate);
    };
    audio.oncanplay = () => {
      if (!settled && myToken === activePlayToken) clearLoadTimeout();
    };
    audio.onplaying = () => {
      if (settled || myToken !== activePlayToken) return;
      clearLoadTimeout();
      audioUnlocked = true;
      cancelBrowserSpeechSynthesis();
      applyNaturalPitchAndRate(audio, playbackRate);
    };
    audio.ontimeupdate = () => {
      if (settled || myToken !== activePlayToken || !onProgress) return;
      const dur = audio.duration;
      if (Number.isFinite(dur) && dur > 0) {
        const chunkProg = Math.min(1, Math.max(0, audio.currentTime / dur));
        const overall = (chunkOffsets[idx] + chunk.length * chunkProg) / totalChars;
        onProgress(Math.min(1, Math.max(0, overall)));
      }
    };
    audio.onerror = () => {
      failNow();
    };
    audio.onended = () => {
      if (settled || myToken !== activePlayToken) return;
      settled = true;
      clearLoadTimeout();
      clearElementListeners(audio);
      playChunk(idx + 1, allowProxy);
    };

    try {
      audio.muted = false;
      audio.volume = 1;
      audio.src = ttsUrl;
      applyNaturalPitchAndRate(audio, playbackRate);
      if (boostEl && boostAudioCtx && boostAudioCtx.state === 'suspended') {
        void boostAudioCtx.resume().catch(() => {});
      }
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          failNow();
        });
      }
    } catch {
      failNow();
    }
  };

  playChunk(0, true);
}

export function speakHindiOnline(
  hindiText: string,
  rate: number,
  onDone: () => void,
  onFail: () => void
): void {
  speakTextOnline(hindiText, { lang: 'hi', rate, onDone, onFail });
}
