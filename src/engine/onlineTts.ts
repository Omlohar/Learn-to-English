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

let sharedAudio: HTMLAudioElement | null = null;
let audioUnlocked = false;
let activePlayToken = 0;
let activeTimeoutId: number | null = null;

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
    sharedAudio.preload = 'auto';
    try {
      (sharedAudio as HTMLAudioElement & { referrerPolicy?: string }).referrerPolicy = 'no-referrer';
    } catch {
      // ignore if unsupported
    }
    sharedAudio.setAttribute('referrerpolicy', 'no-referrer');
  }
  return sharedAudio;
}

/**
 * Call synchronously inside a user tap handler so Android Chrome permits audio.play()
 * across sequential English + Hindi turns without NotAllowedError.
 */
export function unlockOnlineAudio(): void {
  if (audioUnlocked) return;
  const audio = getSharedAudio();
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

export function stopOnlineAudio(): void {
  activePlayToken += 1;
  if (activeTimeoutId !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeTimeoutId);
    activeTimeoutId = null;
  }
  if (sharedAudio) {
    try {
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      sharedAudio.onplaying = null;
      sharedAudio.oncanplay = null;
      sharedAudio.onloadedmetadata = null;
      sharedAudio.ontimeupdate = null;
      sharedAudio.pause();
      sharedAudio.removeAttribute('src');
      sharedAudio.load();
    } catch {
      // ignore cleanup errors
    }
  }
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

  const audio = getSharedAudio();
  const chunks = splitTextForOnlineTts(text, lang, 155);
  if (!audio || chunks.length === 0) {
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

  const cleanupListeners = () => {
    if (activeTimeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(activeTimeoutId);
      activeTimeoutId = null;
    }
    audio.onended = null;
    audio.onerror = null;
    audio.onplaying = null;
    audio.oncanplay = null;
    audio.onloadedmetadata = null;
    audio.ontimeupdate = null;
  };

  const playChunk = (idx: number) => {
    if (myToken !== activePlayToken) return;
    if (idx >= chunks.length) {
      cleanupListeners();
      onDone();
      return;
    }

    const chunk = chunks[idx];
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
      lang
    )}&q=${encodeURIComponent(chunk)}`;

    cleanupListeners();

    const failNow = () => {
      if (myToken !== activePlayToken) return;
      cleanupListeners();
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
      playChunk(idx + 1);
    };

    try {
      audio.muted = false;
      audio.src = ttsUrl;
      audio.playbackRate = playbackRate;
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

  playChunk(0);
}

export function speakHindiOnline(
  hindiText: string,
  rate: number,
  onDone: () => void,
  onFail: () => void
): void {
  speakTextOnline(hindiText, { lang: 'hi', rate, onDone, onFail });
}
