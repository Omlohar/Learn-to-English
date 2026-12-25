import { SourceLangCode, getSourceLanguage } from './languages';
import { wordToDevanagari } from './phonetics';

/**
 * Unicode-safe word normalization for all 17 source languages
 * (English, Sanskrit, Spanish, French, German, Arabic, Russian, Chinese, Japanese, Korean, Thai, etc.).
 */
export function normalizeSourceLookupWord(raw: string, sourceLang: SourceLangCode): string {
  const trimmed = raw.trim().replace(/[’‘]/g, "'");
  if (!trimmed) return '';
  if (sourceLang === 'en') {
    return trimmed.toLowerCase().replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/g, '');
  }
  // Strip outer punctuation while preserving ALL letters, Devanagari/Thai/Arabic marks, CJK & Hangul
  return trimmed
    .replace(/^[\s.,!?;:"'()[\]{}<>«»“”‘’।॥。！？，、；：—–\-_/\\|*#^~`]+/, '')
    .replace(/[\s.,!?;:"'()[\]{}<>«»“”‘’।॥。！？，、；：—–\-_/\\|*#^~`]+$/, '')
    .toLowerCase();
}

/**
 * Converts a Latin/romanized syllable string (from foreign words or Google GTX `dt=rm`)
 * into clean, readable Devanagari so Indian-language readers can pronounce any word.
 */
export function latinRuleToDevanagari(raw: string, lang: SourceLangCode | 'roman'): string {
  let w = raw
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .trim();
  if (!w) return '';

  // Strip Vietnamese/Latin tone marks cleanly after capturing helpful vowels
  if (lang === 'vi') {
    w = w
      .normalize('NFD')
      .replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '')
      .normalize('NFC');
  }

  // Language-specific sound preprocessing before generic vowel-consonant Devanagari builder
  if (lang === 'es') {
    w = w
      .replace(/qu([ei])/g, 'k$1')
      .replace(/gu([ei])/g, 'g$1')
      .replace(/ll/g, 'y')
      .replace(/ñ/g, 'ny')
      .replace(/j/g, 'h')
      .replace(/g([ei])/g, 'h$1')
      .replace(/c([ei])/g, 's$1')
      .replace(/z/g, 's')
      .replace(/v/g, 'b')
      .replace(/^h/, '')
      .replace(/([aeiou])h/g, '$1')
      .replace(/á/g, 'aa')
      .replace(/é/g, 'e')
      .replace(/í/g, 'ee')
      .replace(/ó/g, 'o')
      .replace(/ú/g, 'oo')
      .replace(/ü/g, 'u');
  } else if (lang === 'fr') {
    w = w
      .replace(/eau/g, 'o')
      .replace(/aux$/g, 'o')
      .replace(/oux$/g, 'oo')
      .replace(/ou/g, 'oo')
      .replace(/oi/g, 'wa')
      .replace(/ai/g, 'e')
      .replace(/ei/g, 'e')
      .replace(/eu|œu/g, 'o')
      .replace(/ch/g, 'sh')
      .replace(/gn/g, 'ny')
      .replace(/qu/g, 'k')
      .replace(/ç/g, 's')
      .replace(/j/g, 'zh')
      .replace(/g([ei])/g, 'zh$1')
      .replace(/c([ei])/g, 's$1')
      .replace(/[éèêë]/g, 'e')
      .replace(/[àâ]/g, 'aa')
      .replace(/[îï]/g, 'ee')
      .replace(/[ô]/g, 'o')
      .replace(/[ûùü]/g, 'oo')
      .replace(/on(?=[bcdfghjklmnpqrstvwxz]|$)/g, 'on')
      .replace(/([a-z]{3,})[stdpxz]$/g, '$1')
      .replace(/([bcdfghjklmnpqrstvwxz])e$/g, '$1');
  } else if (lang === 'de') {
    w = w
      .replace(/sch/g, 'sh')
      .replace(/tsch/g, 'ch')
      .replace(/ch/g, 'kh')
      .replace(/ei/g, 'ai')
      .replace(/ie/g, 'ee')
      .replace(/eu|äu/g, 'oi')
      .replace(/au/g, 'au')
      .replace(/ß/g, 's')
      .replace(/ä/g, 'e')
      .replace(/ö/g, 'o')
      .replace(/ü/g, 'u')
      .replace(/j/g, 'y')
      .replace(/v/g, 'f')
      .replace(/w/g, 'v')
      .replace(/z/g, 'ts')
      .replace(/sp/g, 'shp')
      .replace(/st(?=[aeiou])/g, 'sht');
  } else if (lang === 'pt') {
    w = w
      .replace(/nh/g, 'ny')
      .replace(/lh/g, 'ly')
      .replace(/ch/g, 'sh')
      .replace(/qu([ei])/g, 'k$1')
      .replace(/ç/g, 's')
      .replace(/c([ei])/g, 's$1')
      .replace(/g([ei])/g, 'zh$1')
      .replace(/ão/g, 'aaon')
      .replace(/ã/g, 'aan')
      .replace(/õ/g, 'on')
      .replace(/[áàâ]/g, 'aa')
      .replace(/[éê]/g, 'e')
      .replace(/í/g, 'ee')
      .replace(/[óô]/g, 'o')
      .replace(/ú/g, 'oo');
  } else if (lang === 'it') {
    w = w
      .replace(/gli/g, 'lyee')
      .replace(/gn/g, 'ny')
      .replace(/sch/g, 'sk')
      .replace(/sc([ei])/g, 'sh$1')
      .replace(/ch/g, 'k')
      .replace(/gh/g, 'g')
      .replace(/ci([aou])/g, 'ch$1')
      .replace(/gi([aou])/g, 'j$1')
      .replace(/c([ei])/g, 'ch$1')
      .replace(/g([ei])/g, 'j$1')
      .replace(/qu/g, 'kw')
      .replace(/z/g, 'ts')
      .replace(/[àá]/g, 'aa')
      .replace(/[èé]/g, 'e')
      .replace(/[ìí]/g, 'ee')
      .replace(/[òó]/g, 'o')
      .replace(/[ùú]/g, 'oo');
  } else if (lang === 'tr') {
    w = w
      .replace(/ç/g, 'ch')
      .replace(/ş/g, 'sh')
      .replace(/ğ/g, '')
      .replace(/c/g, 'j')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ü/g, 'u')
      .replace(/v/g, 'v');
  } else if (lang === 'id') {
    w = w.replace(/ny/g, 'ny').replace(/sy/g, 'sh').replace(/kh/g, 'kh').replace(/c/g, 'ch');
  } else if (lang === 'vi') {
    w = w
      .replace(/ngh|ng/g, 'ng')
      .replace(/nh/g, 'ny')
      .replace(/ph/g, 'f')
      .replace(/kh/g, 'kh')
      .replace(/th/g, 'th')
      .replace(/ch/g, 'ch')
      .replace(/đ/g, 'd')
      .replace(/ă|â/g, 'a')
      .replace(/ê/g, 'e')
      .replace(/ô|ơ/g, 'o')
      .replace(/ư/g, 'u');
  } else if (lang === 'roman') {
    w = w
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/zh/g, 'zh')
      .replace(/sh/g, 'sh')
      .replace(/ch/g, 'ch')
      .replace(/kh/g, 'kh')
      .replace(/gh/g, 'gh')
      .replace(/th/g, 'th')
      .replace(/ph/g, 'f')
      .replace(/ou/g, 'oo')
      .replace(/ei/g, 'e')
      .replace(/ai/g, 'ai')
      .replace(/au/g, 'au')
      .replace(/ui/g, 'ui');
  }

  // Keep only latin letters & spaces for syllable conversion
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
      // Collapse identical double consonants ("wasser" -> "वासर", "bonjour")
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
      // Final open "-a" should sound like "आ" in Romance words ("agua" -> "आगुआ")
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

const CYRILLIC_TO_DEVA: Record<string, string> = {
  а: 'ा', е: 'े', ё: '्यो', и: 'ि', о: 'ो', у: 'ु', ы: 'ि', э: 'े', ю: '्यु', я: '्या',
  б: 'ब', в: 'व', г: 'ग', д: 'द', ж: 'झ़', з: 'ज़', й: 'य', к: 'क', л: 'ल', м: 'म',
  н: 'न', п: 'प', р: 'र', с: 'स', т: 'त', ф: 'फ़', х: 'ख', ц: 'त्स', ч: 'च',
  ш: 'श', щ: 'श्च', ъ: '', ь: '',
};
const CYRILLIC_INDEP_VOWEL: Record<string, string> = {
  а: 'अ', е: 'ये', ё: 'यो', и: 'इ', о: 'ओ', у: 'उ', ы: 'इ', э: 'ए', ю: 'यू', я: 'या',
};

function cyrillicToDevanagari(text: string): string {
  const lower = text.toLowerCase();
  let out = '';
  for (let i = 0; i < lower.length; i += 1) {
    const ch = lower[i];
    if (CYRILLIC_INDEP_VOWEL[ch]) {
      const prev = i > 0 ? lower[i - 1] : '';
      const afterCons = prev && CYRILLIC_TO_DEVA[prev] && !CYRILLIC_INDEP_VOWEL[prev];
      out += afterCons ? CYRILLIC_TO_DEVA[ch] : CYRILLIC_INDEP_VOWEL[ch];
      continue;
    }
    const mapped = CYRILLIC_TO_DEVA[ch];
    if (!mapped) {
      out += ch;
      continue;
    }
    const next = i + 1 < lower.length ? lower[i + 1] : '';
    const nextIsCons = Boolean(next && CYRILLIC_TO_DEVA[next] && !CYRILLIC_INDEP_VOWEL[next]);
    out += mapped + (nextIsCons && !['ъ', 'ь', 'й'].includes(ch) ? '्' : '');
  }
  return out.replace(/््+/g, '्');
}

const ARABIC_TO_DEVA: Record<string, string> = {
  ا: 'आ', أ: 'अ', إ: 'इ', آ: 'आ', ب: 'ब', پ: 'प', ت: 'त', ث: 'स', ج: 'ज', چ: 'च',
  ح: 'ह', خ: 'ख़', د: 'द', ذ: 'ज़', ر: 'र', ز: 'ज़', ژ: 'ज़', س: 'स', ش: 'श', ص: 'स',
  ض: 'ज़', ط: 'त', ظ: 'ज़', ع: 'अ', غ: 'ग़', ف: 'फ़', ق: 'क़', ك: 'क', ک: 'क', گ: 'ग',
  ل: 'ल', م: 'म', ن: 'न', ه: 'ह', ة: 'ा', و: 'व', ي: 'य', ی: 'य', ء: '', ئ: 'इ', ؤ: 'उ',
  '\u064E': '', '\u064F': 'ु', '\u0650': 'ि', '\u0652': '्',
};

function arabicToDevanagari(text: string): string {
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
      out += ARABIC_TO_DEVA[ch] ?? ch;
    }
  }
  return out;
}

const KANA_TO_DEVA: Record<string, string> = {
  あ: 'अ', い: 'इ', う: 'उ', え: 'ए', お: 'ओ',
  か: 'क', き: 'कि', く: 'कु', け: 'के', こ: 'को',
  さ: 'स', し: 'शि', す: 'सु', せ: 'से', そ: 'सो',
  た: 'त', ち: 'चि', つ: 'त्सु', て: 'ते', と: 'तो',
  な: 'न', に: 'नि', ぬ: 'नु', ね: 'ने', の: 'नो',
  は: 'ह', ひ: 'हि', ふ: 'फ़ु', へ: 'हे', ほ: 'हो',
  ま: 'म', み: 'मि', む: 'मु', め: 'मे', も: 'मो',
  や: 'य', ゆ: 'यु', よ: 'यो',
  ら: 'र', り: 'रि', る: 'रु', れ: 'रे', ろ: 'रो',
  わ: 'वा', を: 'ओ', ん: 'न',
  が: 'ग', ぎ: 'गि', ぐ: 'गु', げ: 'गे', ご: 'गो',
  ざ: 'ज़', じ: 'जि', ず: 'ज़ु', ぜ: 'ज़े', ぞ: 'ज़ो',
  だ: 'द', ぢ: 'जि', づ: 'ज़ु', で: 'दे', ど: 'दो',
  ば: 'ब', び: 'बि', ぶ: 'बु', べ: 'बे', ぼ: 'बो',
  ぱ: 'प', ぴ: 'पि', ぷ: 'पु', ぺ: 'पे', ぽ: 'पो',
  っ: '', ー: '',
};

function kanaToDevanagari(text: string): string {
  // Normalize Katakana (U+30A1..U+30F6) -> Hiragana (U+3041..U+3096)
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    const hira = code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : ch;
    out += KANA_TO_DEVA[hira] ?? ch;
  }
  return out;
}

const HANGUL_L = ['ग', 'क्क', 'न', 'द', 'त्त', 'र', 'म', 'ब', 'प्प', 'स', 'स्स', '', 'ज', 'च्च', 'च', 'क', 'त', 'प', 'ह'];
const HANGUL_V = ['ा', 'ै', '्या', '्यै', 'ॉ', 'े', '्यो', '्ये', 'ो', '्वा', '्वै', '्वे', '्यो', 'ु', '्वॉ', '्वे', '्वि', '्यु', 'ृ', 'ृि', 'ि'];
const HANGUL_V_INDEP = ['आ', 'ऐ', 'या', 'यै', 'ऑ', 'ए', 'यो', 'ये', 'ओ', 'वा', 'वै', 'वे', 'यो', 'उ', 'वॉ', 'वे', 'वि', 'यु', 'अ', 'अइ', 'इ'];
const HANGUL_T = ['', 'क', 'क', 'क', 'न', 'न', 'न', 'त', 'ल', 'क', 'म', 'ब', 'ल', 'ल', 'प', 'ल', 'म', 'प', 'प', 'त', 'त', 'ंग', 'त', 'त', 'क', 'त', 'प', 'त'];

function hangulToDevanagari(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00;
      const l = Math.floor(s / 588);
      const v = Math.floor((s % 588) / 28);
      const t = s % 28;
      const init = HANGUL_L[l];
      const vowel = init ? HANGUL_V[v] : HANGUL_V_INDEP[v];
      const tail = HANGUL_T[t];
      out += init + vowel + tail;
    } else {
      out += ch;
    }
  }
  return out;
}

const THAI_TO_DEVA: Record<string, string> = {
  ก: 'क', ข: 'ख', ค: 'ख', ฆ: 'ख', ง: 'ंग', จ: 'ज', ฉ: 'छ', ช: 'श', ซ: 'स',
  ญ: 'य', ฎ: 'द', ฏ: 'त', ฐ: 'थ', ท: 'थ', ธ: 'थ', น: 'न', บ: 'ब', ป: 'प',
  ผ: 'फ', ฝ: 'फ़', พ: 'प', ฟ: 'फ़', ภ: 'भ', ม: 'म', ย: 'य', ร: 'र', ล: 'ल',
  ว: 'व', ศ: 'श', ษ: 'स', ส: 'स', ห: 'ह', อ: 'अ', ฮ: 'ह',
  'ะ': 'ा', 'า': 'ा', 'ิ': 'ि', 'ี': 'ी', 'ึ': 'ृ', 'ื': 'ृ', 'ุ': 'ु', 'ู': 'ू',
  'เ': 'े', 'แ': 'ै', 'โ': 'ो', 'ใ': 'ै', 'ไ': 'ै',
};

const THAI_LEADING_VOWELS = new Set(['เ', 'แ', 'โ', 'ใ', 'ไ']);

function thaiToDevanagari(text: string): string {
  let out = '';
  let pendingVowel = '';
  for (const ch of text) {
    if (/[\u0E48-\u0E4C]/.test(ch)) continue; // tone marks
    if (THAI_LEADING_VOWELS.has(ch)) {
      pendingVowel = THAI_TO_DEVA[ch] || '';
      continue;
    }
    const mapped = THAI_TO_DEVA[ch] ?? ch;
    out += mapped;
    if (pendingVowel) {
      out += pendingVowel;
      pendingVowel = '';
    }
  }
  if (pendingVowel) out += pendingVowel;
  return out;
}

/**
 * Produces readable Devanagari pronunciation for any word in any of the 17 source languages.
 * Optional `onlineRomanization` (from Google GTX `dt=rm`) is used for CJK/Kanji/Arabic/etc. when available.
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

  // Prefer online romanization for non-Latin scripts when available (especially Chinese Kanji & Japanese Kanji!)
  if (onlineRomanization && onlineRomanization.trim()) {
    const fam = getSourceLanguage(sourceLang).scriptFamily;
    if (fam !== 'latin') {
      return latinRuleToDevanagari(onlineRomanization, 'roman') || onlineRomanization.trim();
    }
  }

  switch (sourceLang) {
    case 'ru':
      return cyrillicToDevanagari(clean);
    case 'ar':
    case 'fa':
      return arabicToDevanagari(clean);
    case 'ja':
      return kanaToDevanagari(clean);
    case 'ko':
      return hangulToDevanagari(clean);
    case 'th':
      return thaiToDevanagari(clean);
    case 'zh-CN':
    case 'zh-TW':
      return clean; // Hanzi requires online pinyin romanization
    default:
      return latinRuleToDevanagari(clean, sourceLang);
  }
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
