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
    .replace(/\b[A-Za-z][A-Za-z']*\b/g, (w) => wordToDevanagari(w) || w)
    .replace(/\s+/g, ' ')
    .trim();
  return keepDanda ? cleaned : cleaned.replace(/।/g, '. ');
}

export function sanitizeIndicTextForAudio(raw: string): string {
  return raw
    .replace(/[_|\\/<>~^*#[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitTextForOnlineTts(
  raw: string,
  lang: string,
  maxLen = 155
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

  const safeParts = text
    .replace(/([।.!?,;:])\s+/g, '$1\n')
    .replace(/([。！？，；：])/g, '$1\n')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);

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

export function splitHindiForTts(raw: string, maxLen = 155): string[] {
  return splitTextForOnlineTts(raw, 'hi', maxLen);
}

export type VoiceBoostLevel = 1 | 1.5 | 2.2;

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
      const gain = boostAudioCtx.createGain();
      const compressor = boostAudioCtx.createDynamicsCompressor();
      // Gentle speech limiter so 1.5x–2.2x boost stays loud & crisp without clipping
      compressor.threshold.value = -10;
      compressor.knee.value = 12;
      compressor.ratio.value = 10;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;

      gain.gain.value = currentBoostLevel;
      source.connect(gain);
      gain.connect(compressor);
      compressor.connect(boostAudioCtx.destination);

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

  if (audioUnlocked) return;
  const audio = getDirectAudio();
  if (!audio) return;

  try {
    audio.muted = true;
    audio.src = SILENT_WAV_DATA_URL;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audioUnlocked = true;
        if (audio.src === SILENT_WAV_DATA_URL) {
          audio.pause();
          audio.muted = false;
        }
      }).catch(() => {
        audio.muted = false;
      });
    } else {
      audioUnlocked = true;
      audio.pause();
      audio.muted = false;
    }
  } catch {
    audio.muted = false;
  }
}

export const unlockOnlineHindiAudio = unlockOnlineAudio;

function cleanupAudioElement(audio: HTMLAudioElement | null): void {
  if (!audio) return;
  try {
    audio.onended = null;
    audio.onerror = null;
    audio.onplaying = null;
    audio.oncanplay = null;
    audio.onloadedmetadata = null;
    audio.ontimeupdate = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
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
  cleanupAudioElement(activeAudioEl);
  cleanupAudioElement(sharedDirectAudio);
  cleanupAudioElement(sharedBoostAudio);
  activeAudioEl = null;
}

export const stopOnlineHindiAudio = stopOnlineAudio;

function toAudioPlaybackRate(speechRate: number): number {
  if (speechRate <= 0.58) return 0.72;
  if (speechRate <= 0.74) return 0.84;
  if (speechRate >= 0.98) return 1.1;
  return 0.96;
}

export interface OnlineTtsOptions {
  lang: string;
  rate: number;
  onDone: () => void;
  onFail: () => void;
  onProgress?: (ratio: number) => void;
}

/**
 * Speaks Hindi or English text via keyless Google Translate TTS MP3 audio stream.
 * Splits long text into <=155 char chunks and calls onFail if offline/blocked
 * so the caller can fall back seamlessly to local speechSynthesis.
 */
export function speakTextOnline(text: string, opts: OnlineTtsOptions): void {
  const { lang, rate, onDone, onFail, onProgress } = opts;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    onFail();
    return;
  }

  const directEl = getDirectAudio();
  const chunks = splitTextForOnlineTts(text, lang, 155);
  if (!directEl || chunks.length === 0) {
    onFail();
    return;
  }

  stopOnlineAudio();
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

  const clearElementListeners = (el: HTMLAudioElement | null) => {
    if (activeTimeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(activeTimeoutId);
      activeTimeoutId = null;
    }
    if (!el) return;
    el.onended = null;
    el.onerror = null;
    el.onplaying = null;
    el.oncanplay = null;
    el.onloadedmetadata = null;
    el.ontimeupdate = null;
  };

  const playChunk = (idx: number, allowProxy = true) => {
    if (myToken !== activePlayToken) return;
    if (idx >= chunks.length) {
      clearElementListeners(activeAudioEl);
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

    clearElementListeners(activeAudioEl);
    activeAudioEl = audio;

    const failNow = () => {
      if (myToken !== activePlayToken) return;
      clearElementListeners(audio);
      // If same-origin boost proxy is unavailable, retry transparently on direct audio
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

    const clearLoadTimeout = () => {
      if (activeTimeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(activeTimeoutId);
        activeTimeoutId = null;
      }
    };

    audio.onloadedmetadata = () => {
      if (myToken !== activePlayToken) return;
      try {
        audio.playbackRate = playbackRate;
      } catch {
        // ignore unsupported playbackRate error
      }
    };
    audio.oncanplay = clearLoadTimeout;
    audio.onplaying = () => {
      clearLoadTimeout();
      audioUnlocked = true;
      try {
        audio.playbackRate = playbackRate;
      } catch {
        // ignore unsupported playbackRate error
      }
    };
    audio.ontimeupdate = () => {
      if (myToken !== activePlayToken || !onProgress) return;
      const dur = audio.duration;
      if (Number.isFinite(dur) && dur > 0) {
        const chunkProg = Math.min(1, Math.max(0, audio.currentTime / dur));
        const overall = (chunkOffsets[idx] + chunk.length * chunkProg) / totalChars;
        onProgress(Math.min(1, Math.max(0, overall)));
      }
    };
    audio.onerror = failNow;
    audio.onended = () => {
      if (myToken !== activePlayToken) return;
      playChunk(idx + 1, allowProxy);
    };

    try {
      audio.muted = false;
      audio.volume = 1;
      audio.src = ttsUrl;
      audio.playbackRate = playbackRate;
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
