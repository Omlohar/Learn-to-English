import { TargetLangCode } from './languages';
import { devanagariToHinglish } from './hinglish';

/**
 * Pure offline transliteration of Devanagari pronunciation strings into any
 * supported Indian script so "2. कैसे पढ़ें" always matches the user's language.
 * Zero API calls, zero external dependencies.
 */

const DEVA_INDIC_OFFSETS: Partial<Record<TargetLangCode, number>> = {
  bn: 0x0080, // U+0980 Bengali
  as: 0x0080, // U+0980 Assamese
  pa: 0x0100, // U+0A00 Gurmukhi
  gu: 0x0180, // U+0A80 Gujarati
  or: 0x0200, // U+0B00 Odia
  te: 0x0300, // U+0C00 Telugu
  kn: 0x0380, // U+0C80 Kannada
  ml: 0x0400, // U+0D00 Malayalam
};

// Tamil lacks separate aspirated/voiced stop glyphs, so map cleanly to standard Tamil letters.
const DEVA_TO_TAMIL: Record<string, string> = {
  'अ': 'அ', 'आ': 'ஆ', 'ऑ': 'ஆ', 'इ': 'இ', 'ई': 'ஈ', 'उ': 'உ', 'ऊ': 'ஊ', 'ऋ': 'ரி',
  'ए': 'ஏ', 'ऐ': 'ஐ', 'ओ': 'ஓ', 'औ': 'ஔ', 'ऍ': 'ஏ', 'ऎ': 'எ', 'ऒ': 'ஒ',
  'ा': 'ா', 'ॉ': 'ா', 'ि': 'ி', 'ी': 'ீ', 'ु': 'ு', 'ू': 'ூ', 'ृ': '்ரி',
  'े': 'ே', 'ै': 'ை', 'ो': 'ோ', 'ौ': 'ௌ', 'ॅ': 'ே', 'ॆ': 'ெ', 'ॊ': 'ொ',
  '्': '்', 'ं': 'ம்', 'ँ': 'ம்', 'ः': 'ஃ', '।': '.', '॥': '.',
  'क': 'க', 'ख': 'க', 'ग': 'க', 'घ': 'க', 'ङ': 'ங',
  'च': 'ச', 'छ': 'ச', 'ज': 'ஜ', 'झ': 'ஜ', 'ञ': 'ஞ',
  'ट': 'ட', 'ठ': 'ட', 'ड': 'ட', 'ढ': 'ட', 'ण': 'ண',
  'त': 'த', 'थ': 'த', 'द': 'த', 'ध': 'த', 'न': 'ந',
  'प': 'ப', 'फ': 'ப', 'ब': 'ப', 'भ': 'ப', 'म': 'ம',
  'य': 'ய', 'र': 'ர', 'ल': 'ல', 'व': 'வ', 'ळ': 'ள',
  'श': 'ஷ', 'ष': 'ஷ', 'स': 'ஸ', 'ह': 'ஹ',
  'क़': 'க', 'ख़': 'க', 'ग़': 'க', 'ज़': 'ஜ', 'ड़': 'ட', 'ढ़': 'ட', 'फ़': 'ஃப',
  '़': '',
};

const DEVA_URDU_CONS: Record<string, string> = {
  'क': 'ک', 'ख': 'کھ', 'ग': 'گ', 'घ': 'گھ', 'ङ': 'ن',
  'च': 'چ', 'छ': 'چھ', 'ज': 'ج', 'झ': 'جھ', 'ञ': 'ن',
  'ट': 'ٹ', 'ठ': 'ٹھ', 'ड': 'ڈ', 'ढ': 'ڈھ', 'ण': 'ن',
  'त': 'ت', 'थ': 'تھ', 'द': 'د', 'ध': 'دھ', 'न': 'ن',
  'प': 'پ', 'फ': 'پھ', 'ब': 'ب', 'भ': 'بھ', 'म': 'م',
  'य': 'ی', 'र': 'ر', 'ल': 'ل', 'व': 'و', 'ळ': 'ل',
  'श': 'ش', 'ष': 'ش', 'स': 'س', 'ह': 'ہ',
  'क़': 'ق', 'ख़': 'خ', 'ग़': 'غ', 'ज़': 'ز', 'ड़': 'ڑ', 'ढ़': 'ڑھ', 'फ़': 'ف',
};

const DEVA_URDU_INDEP_VOWEL: Record<string, string> = {
  'अ': 'اَ', 'आ': 'آ', 'ऑ': 'آ', 'इ': 'اِ', 'ई': 'ای', 'उ': 'اُ', 'ऊ': 'او',
  'ऋ': 'رِ', 'ए': 'اے', 'ऐ': 'اَے', 'ओ': 'او', 'औ': 'آؤ', 'ऍ': 'اے',
};

const DEVA_URDU_MATRA: Record<string, string> = {
  'ा': 'ا', 'ॉ': 'ا', 'ि': 'ِ', 'ी': 'ی', 'ु': 'ُ', 'ू': 'و',
  'ृ': 'رِ', 'े': 'ے', 'ै': 'َے', 'ो': 'و', 'ौ': 'اؤ', 'ॅ': 'ے',
};

function normalizeDevaPre(text: string): string {
  // Collapse nukta sequences to precomposed characters for cleaner mapping
  return text
    .replace(/\u0915\u093C/g, 'क़')
    .replace(/\u0916\u093C/g, 'ख़')
    .replace(/\u0917\u093C/g, 'ग़')
    .replace(/\u091C\u093C/g, 'ज़')
    .replace(/\u0921\u093C/g, 'ड़')
    .replace(/\u0922\u093C/g, 'ढ़')
    .replace(/\u092B\u093C/g, 'फ़');
}

function isDevaConsonant(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return code >= 0x0915 && code <= 0x0939;
}

function isWordBoundaryChar(ch: string): boolean {
  return !ch || /[\s,.;:!?()\-'"।॥]/.test(ch);
}

function transliterateToTamil(text: string): string {
  const norm = normalizeDevaPre(text);
  let out = '';
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm[i];
    const next = norm[i + 1] || '';
    const next2 = norm[i + 2] || '';
    // Collapse Hindi 'ाइ' (like टाइम, फाइन, माइ) cleanly into Tamil 'ை'
    if (ch === 'ा' && next === 'इ') {
      out += 'ை';
      i += 1;
      continue;
    }
    if (next === '\u093C' && DEVA_TO_TAMIL[`${ch}${next}`] !== undefined) {
      out += DEVA_TO_TAMIL[`${ch}${next}`];
      const afterCons = next2;
      i += 1;
      if (isWordBoundaryChar(afterCons) && !isWordBoundaryChar(norm[i - 2] || '')) {
        out += '்';
      }
      continue;
    }
    if (ch === 'न') {
      out += i === 0 || isWordBoundaryChar(norm[i - 1]) ? 'ந' : 'ன';
      if (isWordBoundaryChar(next) && !isWordBoundaryChar(norm[i - 1] || '')) {
        out += '்';
      }
      continue;
    }
    if (ch === 'ं' && (next === 'क' || next === 'ख' || next === 'ग' || next === 'घ')) {
      out += 'ங்';
      continue;
    }
    if (ch === 'ं' && (next === 'च' || next === 'छ' || next === 'ज' || next === 'झ')) {
      out += 'ஞ்';
      continue;
    }
    if (ch === 'ं' && (next === 'ट' || next === 'ठ' || next === 'ड' || next === 'ढ')) {
      out += 'ண்';
      continue;
    }
    if (ch === 'ं' && (next === 'त' || next === 'थ' || next === 'द' || next === 'ध' || next === 'न')) {
      out += 'ந்';
      continue;
    }
    const mapped = DEVA_TO_TAMIL[ch] ?? ch;
    out += mapped;
    // Add pulli (்) on word-final consonant for accurate English pronunciation in Tamil
    if (
      (isDevaConsonant(ch) || ch === 'क़' || ch === 'ख़' || ch === 'ग़' || ch === 'ज़' || ch === 'ड़' || ch === 'ढ़' || ch === 'फ़') &&
      isWordBoundaryChar(next) &&
      !isWordBoundaryChar(norm[i - 1] || '')
    ) {
      out += '்';
    }
  }
  return out;
}

function transliterateToUrdu(text: string): string {
  const norm = normalizeDevaPre(text);
  let out = '';
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm[i];
    const next = norm[i + 1] || '';
    const combo = next === '\u093C' ? `${ch}${next}` : '';
    const key = combo && DEVA_URDU_CONS[combo] ? combo : ch;
    if (combo && key === combo) i += 1;

    // Handle Hindi 'ाइ' (टाइम -> ٹائم) cleanly in Urdu
    if (ch === 'ा' && next === 'इ') {
      out += 'ائ';
      i += 1;
      continue;
    }
    if (DEVA_URDU_CONS[key]) {
      out += DEVA_URDU_CONS[key];
      if (next === '्') {
        i += 1;
      }
      continue;
    }
    if (ch === 'े' && !isWordBoundaryChar(next)) {
      out += 'ی';
      continue;
    }
    if (DEVA_URDU_MATRA[ch]) {
      out += DEVA_URDU_MATRA[ch];
      continue;
    }
    if (DEVA_URDU_INDEP_VOWEL[ch]) {
      out += DEVA_URDU_INDEP_VOWEL[ch];
      continue;
    }
    if (ch === 'ं' || ch === 'ँ') {
      out += 'ن';
      continue;
    }
    if (ch === '्' || ch === '\u093C') {
      continue;
    }
    if (ch === '।' || ch === '॥') {
      out += '۔';
      continue;
    }
    out += ch;
  }
  return out;
}

function transliterateByOffset(text: string, offset: number, lang: TargetLangCode): string {
  const isDravidian = lang === 'te' || lang === 'kn' || lang === 'ml';
  const virama = String.fromCharCode(0x094d + offset);
  const aiMatra = String.fromCharCode(0x0948 + offset);
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1] || '';
    const effectiveNext = next === '\u093c' ? text[i + 2] || '' : next;
    const prev = i > 0 ? text[i - 1] : '';
    const code = ch.charCodeAt(0);

    // Collapse 'ाइ' (टाइम, फाइन) into native 'ai' matra only for Dravidian scripts;
    // keep 'াই' / 'ાઇ' / 'ାଇ' in Bengali, Gujarati, Odia, Assamese so 'time' reads naturally.
    if (ch === 'ा' && next === 'इ' && isDravidian) {
      out += aiMatra;
      i += 1;
      continue;
    }

    // Drop nukta for scripts that don't use it on these consonants (avoids stray floating dots)
    if (code === 0x093c) {
      if (lang === 'pa' && (prev === 'क' || prev === 'ख' || prev === 'ग' || prev === 'ज' || prev === 'फ')) {
        out += String.fromCharCode(code + offset);
      }
      continue;
    }
    if (ch === 'ऑ') {
      out += lang === 'gu' ? 'ઑ' : String.fromCharCode(0x0906 + offset);
      continue;
    }
    if (ch === 'ॉ') {
      out += lang === 'gu' ? 'ૉ' : String.fromCharCode(0x093e + offset);
      continue;
    }
    if (ch === 'ऍ' || ch === 'ऎ') {
      out += String.fromCharCode(0x090f + offset);
      continue;
    }
    if (ch === 'ॅ' || ch === 'ॆ') {
      out += String.fromCharCode(0x0947 + offset);
      continue;
    }
    if (ch === 'ऒ') {
      out += String.fromCharCode(0x0913 + offset);
      continue;
    }
    if (ch === 'ॊ') {
      out += String.fromCharCode(0x094b + offset);
      continue;
    }
    if (ch === '।') {
      out += lang === 'gu' || isDravidian ? '.' : '।';
      continue;
    }
    if (ch === '॥') {
      out += '.';
      continue;
    }
    // Bengali does not have U+09B5; map 'व' to standard 'ব' (U+09AC)
    if (lang === 'bn' && ch === 'व') {
      out += 'ব';
      continue;
    }
    // Assamese uses ৰ (U+09F0) for 'r' and ৱ (U+09F1) for 'w/v'
    if (lang === 'as' && ch === 'र') {
      out += 'ৰ';
      continue;
    }
    if (lang === 'as' && ch === 'व') {
      out += 'ৱ';
      continue;
    }
    // Odia uses ୱ (U+0B71) for 'w/v'
    if (lang === 'or' && ch === 'व') {
      out += 'ୱ';
      continue;
    }
    // Gurmukhi normalization
    if (lang === 'pa' && ch === 'ऋ') {
      out += 'ਰਿ';
      continue;
    }
    if (lang === 'pa' && ch === 'ृ') {
      out += '੍ਰਿ';
      continue;
    }
    if (lang === 'pa' && (ch === 'श' || ch === 'ष')) {
      out += 'ਸ਼';
      continue;
    }
    if (lang === 'pa' && ch === 'ळ') {
      out += 'ਲ਼';
      continue;
    }
    // Standard Indic Unicode block offset (vowels, matras, consonants, virama, anusvara)
    if (
      (code >= 0x0901 && code <= 0x0903) ||
      (code >= 0x0905 && code <= 0x0939) ||
      (code >= 0x093e && code <= 0x094d)
    ) {
      out += String.fromCharCode(code + offset);
      // Dravidian scripts pronounce inherent final 'a' unless virama is attached
      // Use effectiveNext so consonants followed by nukta (e.g. ऑफ़) still get final virama
      if (
        isDravidian &&
        isDevaConsonant(ch) &&
        isWordBoundaryChar(effectiveNext) &&
        !isWordBoundaryChar(prev)
      ) {
        out += virama;
      }
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Converts a Devanagari pronunciation string into the selected Indian language's script.
 * Returns the original Devanagari string unchanged for Hindi, Marathi, and Nepali.
 */
export function transliterateDevanagari(text: string, targetLang: TargetLangCode): string {
  if (!text) return text;
  if (targetLang === 'hi' || targetLang === 'mr' || targetLang === 'ne') {
    return text;
  }
  if (targetLang === 'hi-Latn') {
    return devanagariToHinglish(text);
  }
  if (targetLang === 'ta') {
    return transliterateToTamil(text);
  }
  if (targetLang === 'ur') {
    return transliterateToUrdu(text);
  }
  const offset = DEVA_INDIC_OFFSETS[targetLang];
  if (!offset) return text;
  return transliterateByOffset(text, offset, targetLang);
}
