import { SourceLangCode, getSourceLanguage } from './languages';
import { wordToDevanagari } from './phonetics';

/**
 * Unicode-safe word normalization for English and all 14 Indian languages.
 */
export function normalizeSourceLookupWord(raw: string, sourceLang: SourceLangCode): string {
  const trimmed = raw.trim().replace(/[’‘]/g, "'");
  if (!trimmed) return '';
  if (sourceLang === 'en') {
    return trimmed.toLowerCase().replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/g, '');
  }
  return trimmed
    .replace(/^[\s.,!?;:"'()[\]{}<>«»“”‘’।॥۔،؛؟—–\-_/\\|*#^~`]+/, '')
    .replace(/[\s.,!?;:"'()[\]{}<>«»“”‘’।॥۔،؛؟—–\-_/\\|*#^~`]+$/, '')
    .toLowerCase();
}

/**
 * Converts a romanized syllable string (from Google GTX `dt=rm`)
 * into clean, readable Devanagari so Indian-language readers can pronounce any word.
 */
export function latinRuleToDevanagari(raw: string, lang: SourceLangCode | 'roman'): string {
  let w = raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .trim();
  if (!w) return '';

  if (lang === 'roman') {
    w = w
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ph/g, 'f')
      .replace(/ou/g, 'oo')
      .replace(/ei/g, 'e');
  }

  const parts = w.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    return parts.map((p) => latinWordToDevaCore(p)).filter(Boolean).join(' ');
  }
  return latinWordToDevaCore(w);
}

const CONS_DEVA: Record<string, string> = {
  sh: 'श',
  ch: 'च',
  kh: 'ख',
  gh: 'घ',
  th: 'थ',
  dh: 'ध',
  bh: 'भ',
  ph: 'फ़',
  zh: 'ज़',
  ts: 'त्स',
  ny: 'न्य',
  ly: 'ल्य',
  ng: 'ंग',
  kw: 'क्व',
  b: 'ब',
  c: 'क',
  d: 'द',
  f: 'फ़',
  g: 'ग',
  h: 'ह',
  j: 'ज',
  k: 'क',
  l: 'ल',
  m: 'म',
  n: 'न',
  p: 'प',
  q: 'क',
  r: 'र',
  s: 'स',
  t: 'त',
  v: 'व',
  w: 'व',
  x: 'क्स',
  y: 'य',
  z: 'ज़',
};

const VOWEL_INDEP_MAP: Record<string, string> = {
  aa: 'आ',
  ai: 'ऐ',
  au: 'औ',
  ee: 'ई',
  oo: 'ऊ',
  oi: 'ऑइ',
  ua: 'उआ',
  a: 'अ',
  e: 'ए',
  i: 'इ',
  o: 'ओ',
  u: 'उ',
};

const VOWEL_MATRA_MAP: Record<string, string> = {
  aa: 'ा',
  ai: 'ै',
  au: 'ौ',
  ee: 'ी',
  oo: 'ू',
  oi: 'ॉइ',
  ua: 'ुआ',
  a: '',
  e: 'े',
  i: 'ि',
  o: 'ो',
  u: 'ु',
};

function latinWordToDevaCore(raw: string): string {
  const s = raw.replace(/[^a-z]/g, '');
  if (!s) return '';
  const tokens: Array<{ t: 'C' | 'V'; v: string }> = [];
  let i = 0;
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    if (['sh', 'ch', 'kh', 'gh', 'th', 'dh', 'bh', 'ph', 'zh', 'ts', 'ny', 'ly', 'ng', 'kw'].includes(two)) {
      tokens.push({ t: 'C', v: two });
      i += 2;
      continue;
    }
    if (['aa', 'ai', 'au', 'ee', 'oo', 'oi', 'ua'].includes(two)) {
      tokens.push({ t: 'V', v: two });
      i += 2;
      continue;
    }
    const ch = s[i];
    if ('aeiou'.includes(ch)) {
      tokens.push({ t: 'V', v: ch });
    } else if (CONS_DEVA[ch]) {
      if (i > 0 && s[i - 1] === ch) {
        i += 1;
        continue;
      }
      tokens.push({ t: 'C', v: ch });
    }
    i += 1;
  }

  let out = '';
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const tok = tokens[idx];
    const next = idx + 1 < tokens.length ? tokens[idx + 1] : null;
    if (tok.t === 'V') {
      out += VOWEL_INDEP_MAP[tok.v] || '';
      continue;
    }
    const c = CONS_DEVA[tok.v] || '';
    if (tok.v === 'ng') {
      out += 'ंग';
      continue;
    }
    if (next && next.t === 'V') {
      const m = VOWEL_MATRA_MAP[next.v] ?? '';
      out += c + m;
      if (next.v === 'a' && idx + 1 === tokens.length - 1 && tokens.length > 1) {
        out += 'ा';
      }
      idx += 1;
    } else if (next && next.t === 'C') {
      out += `${c}्`;
    } else {
      out += c;
    }
  }
  return out.replace(/््+/g, '्');
}

const URDU_TO_DEVA: Record<string, string> = {
  ا: 'आ', أ: 'अ', إ: 'इ', آ: 'आ', ب: 'ब', پ: 'प', ت: 'त', ٹ: 'ट', ث: 'स', ج: 'ज', چ: 'च',
  ح: 'ह', خ: 'ख़', د: 'द', ڈ: 'ड', ذ: 'ज़', ر: 'र', ڑ: 'ड़', ز: 'ज़', ژ: 'ज़', س: 'स', ش: 'श', ص: 'स',
  ض: 'ज़', ط: 'त', ظ: 'ज़', ع: 'अ', غ: 'ग़', ف: 'फ़', ق: 'क़', ك: 'क', ک: 'क', گ: 'ग',
  ل: 'ल', م: 'म', ن: 'न', ں: 'ं', ه: 'ह', ہ: 'ह', ھ: 'ह', ة: 'ा', و: 'व', ي: 'य', ی: 'य', ے: 'े', ء: '', ئ: 'इ', ؤ: 'उ',
  '\u064E': '', '\u064F': 'ु', '\u0650': 'ि', '\u0652': '्',
};

function urduToDevanagari(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === 'و' && i > 0) {
      out += 'ू';
    } else if ((ch === 'ي' || ch === 'ی') && i > 0) {
      out += 'ी';
    } else if (ch === 'ا' && i > 0 && text[i - 1] !== ' ') {
      out += 'ा';
    } else {
      out += URDU_TO_DEVA[ch] ?? ch;
    }
  }
  return out;
}

/**
 * Produces readable Devanagari pronunciation for any word in English or any of the 14 Indian languages.
 * Optional `onlineRomanization` (from Google GTX `dt=rm`) is used when available for non-Devanagari Indian scripts.
 */
export function sourceWordToDevanagari(
  rawWord: string,
  sourceLang: SourceLangCode,
  onlineRomanization?: string | null
): string {
  const clean = rawWord.trim();
  if (!clean) return '';
  if (sourceLang === 'en') return wordToDevanagari(clean);
  if (sourceLang === 'sa' || sourceLang === 'hi' || sourceLang === 'mr' || sourceLang === 'ne') {
    return clean;
  }

  if (onlineRomanization && onlineRomanization.trim()) {
    const fam = getSourceLanguage(sourceLang).scriptFamily;
    if (fam !== 'latin') {
      return latinRuleToDevanagari(onlineRomanization, 'roman') || onlineRomanization.trim();
    }
  }

  if (sourceLang === 'hi-Latn') {
    return latinRuleToDevanagari(clean, 'roman') || clean;
  }

  if (sourceLang === 'ur') {
    return urduToDevanagari(clean);
  }

  return clean;
}

export function sourceLineToDevanagari(line: string, sourceLang: SourceLangCode): string {
  if (sourceLang === 'sa' || sourceLang === 'hi' || sourceLang === 'mr' || sourceLang === 'ne') {
    return line;
  }
  if (sourceLang === 'en') {
    return line
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((tok) => wordToDevanagari(tok) || tok)
      .join(' ');
  }
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return '';
  return tokens.map((tok) => sourceWordToDevanagari(tok, sourceLang) || tok).join(' ');
}
