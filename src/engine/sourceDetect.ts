import {
  ScriptFamily,
  SourceLangCode,
  getSourceLanguage,
  isValidSourceLang,
} from './languages';

export interface DetectionResult {
  lang: SourceLangCode;
  confidence: 'high' | 'medium' | 'low';
  script: ScriptFamily;
}

export interface WorldLanguageDetection {
  code: string;
  nameEn: string;
  nameHi: string;
  nameGu: string;
  supportedAsSource: boolean;
}

const OUTSIDE_INDIA_SCRIPTS: Array<{
  regex: RegExp;
  code: string;
  nameEn: string;
  nameHi: string;
  nameGu: string;
}> = [
  { regex: /[\u3040-\u30FF]/g, code: 'ja', nameEn: 'Japanese', nameHi: 'जापानी', nameGu: 'જાપાની' },
  { regex: /[\u4E00-\u9FFF]/g, code: 'zh', nameEn: 'Chinese', nameHi: 'चीनी', nameGu: 'ચીની' },
  { regex: /[\uAC00-\uD7AF\u1100-\u11FF]/g, code: 'ko', nameEn: 'Korean', nameHi: 'कोरियाई', nameGu: 'કોરિયાઈ' },
  { regex: /[\u0E00-\u0E7F]/g, code: 'th', nameEn: 'Thai', nameHi: 'थाई', nameGu: 'થાઈ' },
  { regex: /[\u0400-\u04FF]/g, code: 'ru', nameEn: 'Russian / Cyrillic', nameHi: 'रूसी / सिरिलिक', nameGu: 'રશિયન / સિરિલિક' },
  { regex: /[\u0370-\u03FF\u1F00-\u1FFF]/g, code: 'el', nameEn: 'Greek', nameHi: 'ग्रीक', nameGu: 'ગ્રીક' },
  { regex: /[\u0590-\u05FF]/g, code: 'he', nameEn: 'Hebrew', nameHi: 'हिब्रू', nameGu: 'હિબ્રુ' },
  { regex: /[\u0530-\u058F]/g, code: 'hy', nameEn: 'Armenian', nameHi: 'आर्मेनियाई', nameGu: 'આર્મેનિયન' },
  { regex: /[\u10A0-\u10FF]/g, code: 'ka', nameEn: 'Georgian', nameHi: 'जॉर्जियाई', nameGu: 'જ્યોર્જિયન' },
  { regex: /[\u1200-\u137F]/g, code: 'am', nameEn: 'Amharic (Ethiopic)', nameHi: 'अम्हारिक', nameGu: 'અમ્હારિક' },
  { regex: /[\u1000-\u109F]/g, code: 'my', nameEn: 'Myanmar (Burmese)', nameHi: 'बर्मी (म्यांमार)', nameGu: 'બર્મી' },
  { regex: /[\u1780-\u17FF]/g, code: 'km', nameEn: 'Khmer', nameHi: 'खमेर', nameGu: 'ખ્મેર' },
  { regex: /[\u0E80-\u0EFF]/g, code: 'lo', nameEn: 'Lao', nameHi: 'लाओ', nameGu: 'લાઓ' },
  { regex: /[\u0D80-\u0DFF]/g, code: 'si', nameEn: 'Sinhala', nameHi: 'सिंहली', nameGu: 'સિંહલી' },
  { regex: /[\u0F00-\u0FFF]/g, code: 'bo', nameEn: 'Tibetan', nameHi: 'तिब्बती', nameGu: 'તિબેટીયન' },
];

const OUTSIDE_INDIA_LATIN_LANGS: Array<{
  code: string;
  nameEn: string;
  nameHi: string;
  nameGu: string;
  uniqueDiacritics?: RegExp;
  words: string[];
}> = [
  { code: 'vi', nameEn: 'Vietnamese', nameHi: 'वियतनामी', nameGu: 'વિયેતનામી', uniqueDiacritics: /[ăđơưệộậắằẳẵấầẩẫếềểễốồổỗớờởỡứừửữ]/i, words: ['không', 'trong', 'được', 'những', 'người', 'chào', 'của', 'này', 'với', 'một', 'nhiều', 'xin', 'tôi', 'bạn', 'rất'] },
  { code: 'tr', nameEn: 'Turkish', nameHi: 'तुर्की', nameGu: 'તુર્કી', uniqueDiacritics: /[ğşışİ]/, words: ['merhaba', 'bir', 'için', 'çok', 'teşekkür', 'evet', 'hayır', 'günaydın', 'olarak', 'kadar', 'güzel', 'ederim', 'ama', 'var'] },
  { code: 'de', nameEn: 'German', nameHi: 'जर्मन', nameGu: 'જર્મન', uniqueDiacritics: /[ßäöüÄÖÜ]/, words: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'eine', 'ich', 'wir', 'sind', 'wird', 'haben', 'hallo', 'danke', 'sehr', 'über', 'möchte', 'buch', 'lesen', 'schöne', 'mit'] },
  { code: 'es', nameEn: 'Spanish', nameHi: 'स्पैनिश', nameGu: 'સ્પેનિશ', uniqueDiacritics: /[ñ¿¡]/i, words: ['hola', 'buenos', 'buenas', 'gracias', 'también', 'está', 'están', 'porque', 'pero', 'los', 'las', 'por', 'para', 'con', 'muy', 'más', 'casa', 'libro', 'leer'] },
  { code: 'pt', nameEn: 'Portuguese', nameHi: 'पुर्तगाली', nameGu: 'પોર્ટુગીઝ', uniqueDiacritics: /[ãõ]/i, words: ['olá', 'não', 'você', 'são', 'obrigado', 'também', 'muito', 'está', 'isso', 'água', 'fazer', 'bom', 'dia', 'com', 'para', 'uma', 'este'] },
  { code: 'fr', nameEn: 'French', nameHi: 'फ़्रेंच', nameGu: 'ફ્રેંચ', uniqueDiacritics: /[œçê]/i, words: ['bonjour', 'merci', 'avec', 'dans', 'pour', 'cette', 'nous', 'vous', 'suis', 'très', 'aussi', 'être', 'ceci', 'comment', 'sont', 'maison', 'mais', 'une', 'les', 'des', 'livre'] },
  { code: 'it', nameEn: 'Italian', nameHi: 'इतालवी', nameGu: 'ઇટાલિયન', uniqueDiacritics: /[àìòù]/i, words: ['ciao', 'grazie', 'questo', 'questa', 'sono', 'molto', 'anche', 'della', 'degli', 'delle', 'nella', 'gli', 'buongiorno', 'tutti', 'libro', 'bello', 'chiaro', 'come', 'per', 'non'] },
  { code: 'id', nameEn: 'Indonesian', nameHi: 'इंडोनेशियन', nameGu: 'ઇન્ડોનેશિયન', words: ['yang', 'tidak', 'adalah', 'dengan', 'untuk', 'saya', 'sudah', 'karena', 'terima', 'kasih', 'sangat', 'tetapi', 'bisa', 'mereka', 'dalam', 'sebagai', 'sekolah', 'halo', 'buku', 'ini'] },
  { code: 'pl', nameEn: 'Polish', nameHi: 'पोलिश', nameGu: 'પોલિશ', uniqueDiacritics: /[ąćęłńśźżĄĆĘŁŃŚŹŻ]/, words: ['jest', 'nie', 'się', 'jak', 'bardzo', 'cześć', 'dziękuję', 'dobry', 'proszę', 'tak', 'mam', 'czy'] },
  { code: 'nl', nameEn: 'Dutch', nameHi: 'डच', nameGu: 'ડચ', words: ['het', 'een', 'van', 'dat', 'met', 'zijn', 'voor', 'niet', 'hoe', 'gaat', 'dank', 'goed', 'mijn', 'naar', 'maar', 'ook', 'ik', 'jij', 'wij'] },
  { code: 'cs', nameEn: 'Czech / Slovak', nameHi: 'चेक / स्लोवाक', nameGu: 'ચેક / સ્લોવાક', uniqueDiacritics: /[čďěňřšťůžČĎĚŇŘŠŤŮŽ]/, words: ['ahoj', 'děkuji', 'dobrý', 'jsem', 'jsme', 'jak', 'máš', 'není', 'velmi', 'také', 'pro', 'ale'] },
  { code: 'ro', nameEn: 'Romanian', nameHi: 'रोमानियाई', nameGu: 'રોમાનિયન', uniqueDiacritics: /[șțşţȘȚŞŢ]/, words: ['sunt', 'este', 'pentru', 'mulțumesc', 'bună', 'foarte', 'bine', 'care', 'din', 'sau', 'dar', 'nu'] },
  { code: 'hu', nameEn: 'Hungarian', nameHi: 'हंगेरियाई', nameGu: 'હંગેરિયન', uniqueDiacritics: /[őűŐŰ]/, words: ['vagyok', 'hogy', 'nem', 'szia', 'köszönöm', 'nagyon', 'igen', 'egy', 'és', 'van'] },
  { code: 'sv', nameEn: 'Swedish', nameHi: 'स्वीडिश', nameGu: 'સ્વીડિશ', uniqueDiacritics: /[åÅ]/, words: ['och', 'att', 'det', 'som', 'för', 'jag', 'är', 'hej', 'tack', 'hur', 'mår', 'inte', 'med', 'på'] },
  { code: 'no', nameEn: 'Norwegian / Danish', nameHi: 'नॉर्वेजियन / डेनिश', nameGu: 'નોર્વેજીયન / ડેનિશ', uniqueDiacritics: /[øØ]/, words: ['jeg', 'det', 'som', 'for', 'ikke', 'med', 'til', 'har', 'hei', 'takk', 'hvordan', 'går'] },
  { code: 'fi', nameEn: 'Finnish', nameHi: 'फ़िनिश', nameGu: 'ફિનિશ', words: ['hei', 'kiitos', 'miten', 'menee', 'olen', 'on', 'että', 'mutta', 'kanssa', 'hyvä', 'tämä', 'ja'] },
  { code: 'tl', nameEn: 'Filipino (Tagalog)', nameHi: 'फ़िलिपिनो', nameGu: 'ફિલિપિનો', words: ['kamusta', 'kumusta', 'salamat', 'po', 'ang', 'mga', 'hindi', 'ako', 'ikaw', 'siya', 'tayo', 'naman', 'para', 'sa', 'ng'] },
  { code: 'sw', nameEn: 'Swahili', nameHi: 'स्वाहिली', nameGu: 'સ્વાહિલી', words: ['habari', 'asante', 'sana', 'nzuri', 'mimi', 'wewe', 'yeye', 'sisi', 'kwa', 'na', 'ya', 'wa', 'ni', 'si', 'jambo'] },
];

const ENGLISH_STRONG_WORDS = new Set([
  'the', 'and', 'you', 'your', 'this', 'that', 'with', 'from', 'have', 'they',
  'were', 'was', 'are', 'what', 'when', 'where', 'who', 'why', 'how', 'once',
  'upon', 'could', 'would', 'should', 'hello', 'like', 'very', 'please', 'come',
  'here', 'there', 'good', 'time', 'will', 'not', 'but', 'for', 'his', 'her',
  'their', 'into', 'about', 'after', 'does', 'did', 'our', 'been', 'love', 'day',
  'yes', 'going', 'came', 'now', 'all', 'some', 'any', 'more', 'just', 'get',
  'got', 'know', 'see', 'make', 'made', 'want', 'need', 'home', 'book', 'read',
  'word', 'name', 'big', 'tea', 'rain', 'pain', 'game', 'crow', 'water', 'forest',
]);

const HINGLISH_MARKERS = new Set([
  'hai', 'hain', 'hoon', 'hun', 'tha', 'thi', 'nahi', 'nahin', 'kya', 'kaise',
  'kaisa', 'kaisi', 'aaj', 'kal', 'abhi', 'bahut', 'accha', 'acha', 'achha',
  'mera', 'meri', 'mere', 'tera', 'teri', 'tumhara', 'hamara', 'hum', 'tum',
  'aap', 'aur', 'mein', 'mujhe', 'tujhe', 'karo', 'karta', 'karti', 'karna',
  'raha', 'rahi', 'rahe', 'gaya', 'gayi', 'gaye', 'chalo', 'yaar', 'bhai',
  'naam', 'rehta', 'rehti', 'chalte', 'mausam', 'dost', 'apna', 'apni', 'apne',
  'kyon', 'kyun', 'kyonki', 'lekin', 'kitab', 'paani', 'pani', 'ghar', 'samajh',
]);

/**
 * Checks whether an Arabic-script sample is actually non-Indian Arabic or Persian
 * rather than Indian Urdu (`ur`).
 */
function detectNonUrduArabicScript(clean: string): { code: string; nameEn: string; nameHi: string; nameGu: string } | null {
  const urOnlyHits = (clean.match(/[ٹڈڑںےۓھۂۃ]/g) || []).length;
  const urHeHits = (clean.match(/[ہ]/g) || []).length;
  const urWords = (
    clean.match(
      /(?:^|\s)(?:ہے|ہیں|تھا|تھی|تھے|میں|اور|یہ|وہ|کا|کی|کے|کو|سے|پر|نہیں|آپ|ہم|تم|بھی|کیوں|کیسے|سلام|آواز|جانچ|بہت|اچھا|صاف|کتاب)(?=$|\s|[،۔,.!?])/g
    ) || []
  ).length;
  if (urOnlyHits >= 1 || urHeHits >= 1 || urWords >= 2) {
    return null; // Definitely Urdu (supported!)
  }

  const faHits = (clean.match(/[پچژگکی]/g) || []).length;
  const arHits = (clean.match(/[ةضصظثذئك]/g) || []).length;
  const faWords = (
    clean.match(/(?:^|\s)(?:است|هست|من|این|آن|که|می‌روم|می‌خوانم|آزمایش|صدای|واضح|یک|هر|روز|صبح)(?=$|\s|[،۔,.!?])/g) || []
  ).length;
  const arWords = (
    clean.match(/(?:^|\s)(?:مرحبا|هذا|هذه|اختبار|صوت|واضح|القراءة|الكتب|العالم|المفيدة|كل|يوم|في|على|إلى|من)(?=$|\s|[،۔,.!?])/g) || []
  ).length;

  if (faWords >= 2 || (faHits >= 2 && faHits > arHits)) {
    return { code: 'fa', nameEn: 'Persian (Farsi)', nameHi: 'फ़ारसी', nameGu: 'ફારસી' };
  }
  if (arWords >= 2 || arHits >= 2) {
    return { code: 'ar', nameEn: 'Arabic', nameHi: 'अरबी', nameGu: 'અરબી' };
  }
  return null;
}

/**
 * Identifies ANY major language: returns `supportedAsSource: true` ONLY for
 * English (`en`) and the 14 Indian languages. All outside-India languages
 * (Chinese, Japanese, Korean, Arabic, Persian, Russian, Spanish, French, German, etc.)
 * are reported honestly with `supportedAsSource: false`.
 */
export function detectWorldLanguageLabel(text: string): WorldLanguageDetection {
  const clean = text.trim();
  if (!clean) {
    return { code: 'en', nameEn: 'English', nameHi: 'इंग्लिश', nameGu: 'અંગ્રેજી', supportedAsSource: true };
  }

  // 1) Check outside-India scripts (Chinese, Japanese, Korean, Thai, Cyrillic, Greek, Hebrew, etc.)
  const latinCount = (clean.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g) || []).length;
  const indicCount = (clean.match(/[\u0900-\u0D7F]/g) || []).length;
  for (const s of OUTSIDE_INDIA_SCRIPTS) {
    const hits = (clean.match(s.regex) || []).length;
    // Japanese Kana alongside Kanji always identifies Japanese
    if (s.code === 'ja' && hits >= 1 && (hits >= latinCount || hits >= 2)) {
      return {
        code: 'ja',
        nameEn: s.nameEn,
        nameHi: s.nameHi,
        nameGu: s.nameGu,
        supportedAsSource: false,
      };
    }
    if (hits >= 2 && hits >= latinCount && hits >= indicCount) {
      if (s.code === 'ru' && /[іїєґІЇЄҐ]/.test(clean)) {
        return {
          code: 'uk',
          nameEn: 'Ukrainian',
          nameHi: 'यूक्रेनियाई',
          nameGu: 'યુક્રેનિયન',
          supportedAsSource: false,
        };
      }
      return {
        code: s.code,
        nameEn: s.nameEn,
        nameHi: s.nameHi,
        nameGu: s.nameGu,
        supportedAsSource: false,
      };
    }
  }

  // 2) Check Arabic/Persian vs supported Indian Urdu inside Arabic script
  const arabicHits = (clean.match(/[\u0600-\u06FF]/g) || []).length;
  if (arabicHits >= 2 && arabicHits >= latinCount && arabicHits >= indicCount) {
    const foreignArabic = detectNonUrduArabicScript(clean);
    if (foreignArabic) {
      return { ...foreignArabic, supportedAsSource: false };
    }
    const urInfo = getSourceLanguage('ur');
    return {
      code: urInfo.code,
      nameEn: urInfo.nativeName,
      nameHi: urInfo.labelHi,
      nameGu: urInfo.labelHi,
      supportedAsSource: true,
    };
  }

  // 3) Check primary supported detector (English + 14 Indian languages)
  const primary = detectLanguageFromText(clean);
  if (primary.script !== 'latin') {
    const info = getSourceLanguage(primary.lang);
    return {
      code: info.code,
      nameEn: info.nativeName,
      nameHi: info.labelHi,
      nameGu: info.labelHi,
      supportedAsSource: true,
    };
  }

  // 4) Latin text: distinguish English / Hinglish from foreign Latin-script languages
  const lower = clean.toLowerCase();
  const words = lower.match(/[a-z\u00C0-\u024F\u1E00-\u1EFF]+/g) || [];
  const hinglishHits = words.filter((w) => HINGLISH_MARKERS.has(w)).length;
  const hasNonEnglishDiacritic = /[^\x00-\x7F]/.test(clean.replace(/[‘’“”—–…•]/g, ''));
  if (hinglishHits >= 2 && !hasNonEnglishDiacritic) {
    return { code: 'hi-Latn', nameEn: 'Hinglish', nameHi: 'हिंग्लिश', nameGu: 'હિંગ્લિશ', supportedAsSource: true };
  }

  let enScore = 0;
  for (const w of words) {
    if (ENGLISH_STRONG_WORDS.has(w)) enScore += 2.2;
    else if (w === 'a' || w === 'i' || w === 'in' || w === 'is' || w === 'it' || w === 'to' || w === 'of' || w === 'on' || w === 'at' || w === 'be' || w === 'we' || w === 'me' || w === 'my' || w === 'do' || w === 'go' || w === 'no' || w === 'so') {
      enScore += 1.0;
    }
  }

  let bestForeign: {
    entry: (typeof OUTSIDE_INDIA_LATIN_LANGS)[number];
    score: number;
    wordHits: number;
    hasUniqueDiacritic: boolean;
  } | null = null;

  for (const entry of OUTSIDE_INDIA_LATIN_LANGS) {
    let score = 0;
    let wordHits = 0;
    const hasUniqueDiacritic = Boolean(entry.uniqueDiacritics && entry.uniqueDiacritics.test(clean));
    if (hasUniqueDiacritic) {
      score += entry.code === 'de' || entry.code === 'fr' ? 6 : 8;
    }
    const wordSet = new Set(entry.words);
    for (const w of words) {
      if (wordSet.has(w)) {
        score += 2.4;
        wordHits += 1;
      }
    }
    const eligible =
      (hasUniqueDiacritic && wordHits >= 1) ||
      (wordHits >= 3 && score > enScore + 2) ||
      (enScore === 0 && wordHits >= 2 && score >= 4.5);

    if (eligible && (!bestForeign || score > bestForeign.score)) {
      bestForeign = { entry, score, wordHits, hasUniqueDiacritic };
    }
  }

  if (bestForeign && bestForeign.score > enScore + 1.5) {
    return {
      code: bestForeign.entry.code,
      nameEn: bestForeign.entry.nameEn,
      nameHi: bestForeign.entry.nameHi,
      nameGu: bestForeign.entry.nameGu,
      supportedAsSource: false,
    };
  }

  return { code: 'en', nameEn: 'English', nameHi: 'इंग्लिश', nameGu: 'અંગ્રેજી', supportedAsSource: true };
}

/**
 * Matches genuine Devanagari letters/marks EXCLUDING shared Indic punctuation
 * danda (`।` U+0964), double danda (`॥` U+0965), and abbreviation sign (`॰` U+0970).
 */
const DEVANAGARI_LETTER_REGEX = /[\u0900-\u0963\u0966-\u096F\u0971-\u097F]/g;

/**
 * Kept for backwards compatibility — all 14 Indian languages are first-class
 * supported source languages, so this always returns false.
 */
export function isUnsupportedIndicText(_text: string): boolean {
  return false;
}

/**
 * Detects dominant script family of extracted or pasted text (zero network required)
 * across all 11 supported script families (English + 14 Indian languages).
 */
export function detectScriptFamilyFromText(text: string): ScriptFamily {
  if (!text || !text.trim()) return 'latin';
  const counts: Record<ScriptFamily, number> = {
    devanagari: (text.match(DEVANAGARI_LETTER_REGEX) || []).length,
    bengali: (text.match(/[\u0980-\u09FF]/g) || []).length,
    gurmukhi: (text.match(/[\u0A00-\u0A7F]/g) || []).length,
    gujarati: (text.match(/[\u0A80-\u0AFF]/g) || []).length,
    odia: (text.match(/[\u0B00-\u0B7F]/g) || []).length,
    tamil: (text.match(/[\u0B80-\u0BFF]/g) || []).length,
    telugu: (text.match(/[\u0C00-\u0C7F]/g) || []).length,
    kannada: (text.match(/[\u0C80-\u0CFF]/g) || []).length,
    malayalam: (text.match(/[\u0D00-\u0D7F]/g) || []).length,
    arabic: (text.match(/[\u0600-\u06FF]/g) || []).length,
    latin: (text.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g) || []).length,
  };

  let best: ScriptFamily = 'latin';
  let bestCount = counts.latin;
  for (const fam of [
    'devanagari',
    'bengali',
    'gurmukhi',
    'gujarati',
    'odia',
    'tamil',
    'telugu',
    'kannada',
    'malayalam',
    'arabic',
  ] as ScriptFamily[]) {
    if (counts[fam] > bestCount) {
      best = fam;
      bestCount = counts[fam];
    }
  }
  return best;
}

/**
 * Checks whether a candidate language code belongs to a script family compatible
 * with the actual text (prevents online detectors from flipping English text to Hindi, etc.).
 */
export function isScriptCompatibleWithLang(text: string, lang: SourceLangCode): boolean {
  const clean = text.trim();
  if (!clean) return false;
  return detectScriptFamilyFromText(clean) === getSourceLanguage(lang).scriptFamily;
}

/**
 * Distinguishes Assamese (`as`) from Bengali (`bn`) inside the shared Bengali-Assamese script.
 * Assamese uniquely uses ৰ (U+09F0) and ৱ (U+09F1).
 */
function detectBengaliOrAssamese(clean: string): DetectionResult {
  const asLetters = (clean.match(/[ৰৱ]/g) || []).length;
  const bnUniqueRa = (clean.match(/র/g) || []).length;
  if (asLetters >= 1 && asLetters >= bnUniqueRa) {
    return { lang: 'as', confidence: 'high', script: 'bengali' };
  }
  if (asLetters >= 1 && /অসম|এইটো|আছে|কৰি|হৈছে/.test(clean)) {
    return { lang: 'as', confidence: 'high', script: 'bengali' };
  }
  return { lang: 'bn', confidence: bnUniqueRa >= 1 ? 'high' : 'medium', script: 'bengali' };
}

const HINDI_VISARGA_WORDS = new Set([
  'प्रातः', 'प्रातःकाल', 'दुःख', 'दुःखी', 'सुखदुःख', 'अतः', 'पुनः', 'पुनःस्थापना',
  'निःशुल्क', 'निःसंदेह', 'निःसंकोच', 'निःस्वार्थ', 'निःशब्द', 'निःसहाय', 'स्वतः',
  'फलतः', 'संभवतः', 'मूलतः', 'क्रमशः', 'अंततः', 'अन्तः', 'प्रायः', 'विशेषतः',
  'सामान्यतः', 'अक्षरशः', 'मुख्यतः', 'वस्तुतः', 'परिणामतः', 'साधारणतः', 'मनःस्थिति',
  'अधःपतन', 'दुःसाहस', 'निःसन्देह', 'निःशस्त्र', 'अंतःकरण', 'दुःशासन', 'नमः',
]);

const DEVANAGARI_STOPWORDS: Record<'hi' | 'mr' | 'ne' | 'sa', Set<string>> = {
  hi: new Set([
    'है', 'हैं', 'हूँ', 'हूं', 'था', 'थी', 'थे', 'होगा', 'होगी', 'होंगे', 'का', 'की', 'के',
    'में', 'को', 'से', 'पर', 'और', 'नहीं', 'यह', 'वह', 'इस', 'उस', 'इन', 'उन', 'हम', 'आप',
    'तुम', 'मैं', 'मेरा', 'मेरी', 'मेरे', 'तुम्हारा', 'हमारा', 'अपना', 'अपने', 'अपनी',
    'ने', 'कि', 'भी', 'तो', 'ही', 'कर', 'करता', 'करते', 'करती', 'करना', 'किया', 'किए',
    'गया', 'गई', 'गए', 'हुआ', 'हुई', 'हुए', 'रहा', 'रही', 'रहे', 'एक', 'लिए', 'साथ',
    'बहुत', 'कुछ', 'सब', 'जब', 'तब', 'कब', 'कहाँ', 'कहां', 'क्यों', 'कैसे', 'यहाँ',
    'वहाँ', 'जीवन', 'भारत', 'दोस्त', 'सुबह', 'स्कूल', 'किताब', 'कहानियाँ', 'कहानी', 'आज',
    'कल', 'रोज', 'दिन', 'लोग', 'बात', 'काम', 'घर', 'शिक्षा', 'स्वागत', 'विज्ञान', 'ज्ञान',
    'नमस्ते', 'अंग', 'सुख', 'दुःख', 'स्वतंत्र', 'सुधार', 'निश्चय', 'भ्रमण', 'पढ़ता', 'जाता',
  ]),
  mr: new Set([
    'आहे', 'आहेत', 'होता', 'होती', 'होते', 'आणि', 'नाही', 'तुम्ही', 'आम्ही', 'मी',
    'माझे', 'माझी', 'माझा', 'तुझे', 'तुझी', 'तुझा', 'त्याने', 'तिने', 'त्यांनी', 'हे', 'ते',
    'हा', 'ती', 'किंवा', 'पण', 'कसे', 'काही', 'सर्व', 'मध्ये', 'कडे', 'वर', 'सोबत', 'करा',
    'करतात', 'असते', 'असतात', 'नमस्कार', 'चाचणी', 'आवाजाची', 'स्पष्ट', 'मराठी', 'नाव',
    'शाळेत', 'मुले', 'खेळतात', 'अभ्यास', 'गोष्टी', 'बालगीते', 'ही',
  ]),
  ne: new Set([
    'छ', 'छन्', 'छैन', 'थियो', 'थिए', 'हो', 'होइन', 'र', 'ले', 'लाई', 'बाट',
    'यो', 'त्यो', 'यी', 'ती', 'म', 'तिमी', 'तपाईं', 'तपाईंलाई', 'हामी', 'उनी', 'मेरो',
    'गर्नु', 'गरे', 'गर्छ', 'गर्छन्', 'भएको', 'भने', 'तर', 'पनि', 'अनि', 'धेरै', 'सबै',
    'नेपाली', 'कस्तो', 'आवाजको', 'परीक्षण', 'भाषाको', 'काठमाडौंमा', 'स्पष्ट',
  ]),
  sa: new Set([
    'अस्ति', 'सन्ति', 'भवति', 'भवन्ति', 'इति', 'एव', 'तथा', 'यथा', 'च', 'न', 'वा',
    'नमो', 'अहम्', 'त्वम्', 'सः', 'सा', 'तत्', 'एतत्', 'विद्या', 'ददाति', 'विनयम्',
    'धर्मः', 'गुरुः', 'किम्', 'कथम्', 'कुत्र', 'यदा', 'तदा', 'यदि', 'तर्हि', 'अत्र', 'तत्र',
    'सर्वत्र', 'ॐ', 'अथ', 'स्वाहा', 'शान्तिः', 'शांतिः', 'त्वमेव', 'सद्गमय', 'तमसो',
    'ज्योतिर्गमय', 'असतो', 'फलेषु', 'कदाचन', 'कर्मण्येवाधिकारस्ते', 'वक्रतुण्ड', 'वक्रतुंड',
    'महाकाय', 'सूर्यकोटि', 'समप्रभ', 'निर्विघ्नं', 'कुरु', 'सर्वकार्येषु', 'सर्वदा', 'यस्य',
    'तस्य', 'तस्मै', 'तस्मात्', 'मम', 'तव', 'सदा', 'सर्वम्', 'परम्', 'ब्रह्म', 'अपि', 'तु',
    'वै', 'चेत्', 'प्रणमामि', 'नमामि', 'तत्सवितुर्वरेण्यं', 'भर्गो', 'देवस्य', 'धीमहि',
    'धियो', 'नः', 'प्रचोदयात्', 'शरणं', 'प्रपद्ये', 'सत्यम्', 'शिवम्', 'सुन्दरम्', 'सुंदरम्',
    'मङ्गलम्', 'मंगलम्', 'आत्मनः', 'बन्धुः', 'द्रविणम्', 'विष्णुः', 'शिवः', 'शिवाय',
    'गच्छामि', 'पठामि', 'विद्यालयं', 'सरलम्', 'अध्ययनं', 'संस्कृतभाषायाः',
    'गुरुर्ब्रह्मा', 'गुरुर्विष्णुः', 'गुरुर्देवो', 'महेश्वरः', 'भूर्भुवः', 'स्वः',
  ]),
};

const HI_UNIQUE = new Set([
  'है', 'हैं', 'हूँ', 'हूं', 'था', 'थी', 'थे', 'होगा', 'होगी', 'होंगे', 'में', 'नहीं',
  'यह', 'वह', 'मैं', 'आप', 'हम', 'करता', 'करते', 'करती', 'किया', 'गया', 'गई', 'हुआ',
  'रहा', 'रही', 'रहे', 'मेरा', 'मेरी', 'मेरे', 'और', 'लिए', 'अपना', 'अपने', 'अपनी',
]);

const MR_UNIQUE = new Set([
  'आहे', 'आहेत', 'आणि', 'नाही', 'तुम्ही', 'आम्ही', 'माझे', 'माझी', 'माझा', 'त्याने',
  'तिने', 'त्यांनी', 'किंवा', 'पण', 'मध्ये', 'कडे', 'सोबत', 'करतात', 'असते', 'असतात',
  'चाचणी', 'आवाजाची', 'मराठी', 'खेळतात', 'बालगीते', 'गोष्टी', 'शाळेत',
]);

const NE_UNIQUE = new Set([
  'छ', 'छन्', 'छैन', 'थियो', 'थिए', 'होइन', 'लाई', 'बाट', 'तपाईं', 'तपाईंलाई',
  'तिमी', 'हामी', 'गर्नु', 'गरे', 'गर्छ', 'गर्छन्', 'भएको', 'पनि', 'अनि', 'धेरै',
  'सबै', 'नेपाली', 'कस्तो', 'आवाजको', 'भाषाको', 'काठमाडौंमा',
]);

function detectDevanagariLang(clean: string): DetectionResult {
  const scores: Record<'hi' | 'mr' | 'ne' | 'sa', number> = { hi: 0, mr: 0, ne: 0, sa: 0 };

  const marathiLa = (clean.match(/ळ/g) || []).length;
  scores.mr += marathiLa * 5;

  const omOrDoubleDanda = (clean.match(/[ॐ॥]/g) || []).length;
  scores.sa += omOrDoubleDanda * 6;

  const tokens = clean
    .split(/[\s।॥,.;:!?'"()[\]{}\-–—]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  let hiUniqueHits = 0;
  let mrUniqueHits = 0;
  let neUniqueHits = 0;
  let saWordHits = 0;
  let maTokens = 0;
  let nonHindiVisargaHits = 0;
  let sanskritFinalHalant = 0;

  for (const tok of tokens) {
    if (tok === 'मा') maTokens += 1;

    if (DEVANAGARI_STOPWORDS.hi.has(tok)) {
      scores.hi += HI_UNIQUE.has(tok) ? 3.5 : 2.5;
      if (HI_UNIQUE.has(tok)) hiUniqueHits += 1;
    }
    if (DEVANAGARI_STOPWORDS.mr.has(tok)) {
      scores.mr += MR_UNIQUE.has(tok) ? 3.5 : 1.5;
      if (MR_UNIQUE.has(tok)) mrUniqueHits += 1;
    }
    if (DEVANAGARI_STOPWORDS.ne.has(tok)) {
      scores.ne += NE_UNIQUE.has(tok) ? 3.5 : 1.5;
      if (NE_UNIQUE.has(tok)) neUniqueHits += 1;
    }
    if (DEVANAGARI_STOPWORDS.sa.has(tok)) {
      scores.sa += 3.5;
      saWordHits += 1;
    }

    if (tok.includes('ः') && !HINDI_VISARGA_WORDS.has(tok)) {
      nonHindiVisargaHits += 1;
    }

    if (/[क-ह]्$/.test(tok) && tok.length >= 2) {
      sanskritFinalHalant += 1;
    }

    if (
      tok.length >= 4 &&
      /(?:को|लाई|बाट|हरू|मा)$/.test(tok) &&
      !DEVANAGARI_STOPWORDS.hi.has(tok)
    ) {
      if (tok.endsWith('को') || tok.endsWith('लाई') || tok.endsWith('बाट') || tok.endsWith('हरू')) {
        scores.ne += 2.5;
        neUniqueHits += 1;
      } else if (tok.endsWith('मा') && neUniqueHits > 0) {
        scores.ne += 1.5;
      }
    }
  }

  if (nonHindiVisargaHits >= 1) {
    scores.sa += nonHindiVisargaHits * 2.5;
  }
  scores.sa += sanskritFinalHalant * 3.5;

  if (maTokens > 0) {
    if (neUniqueHits > 0) {
      scores.ne += maTokens * 3;
    } else if (saWordHits > 0 || (hiUniqueHits === 0 && mrUniqueHits === 0)) {
      scores.sa += maTokens * 2.5;
    }
  }

  if (hiUniqueHits === 0 && mrUniqueHits === 0 && neUniqueHits === 0) {
    const anusvaraEndings = tokens.filter((tok) => tok.length >= 3 && /[क-ह][ा-ौ]?ं$/.test(tok)).length;
    const saInflections = tokens.filter((tok) =>
      /(?:स्य|ेषु|भिः|भ्यः|ायाः|ेभ्यः|ात्|ाणाम्|ानाम्|न्ति|न्तिः|ामि|ावः|ामः|श्च|दपि|ैव|ेति)$/.test(tok)
    ).length;
    scores.sa += anusvaraEndings * 2.2 + saInflections * 2.5;
  }

  if (omOrDoubleDanda >= 1 && saWordHits >= 1) {
    scores.sa += 4;
  }

  const langs: Array<'hi' | 'mr' | 'ne' | 'sa'> = ['hi', 'mr', 'ne', 'sa'];
  const sorted = langs.sort((a, b) => scores[b] - scores[a]);
  const top = sorted[0];
  const topScore = scores[top];
  const runnerUp = scores[sorted[1]];

  if (topScore === 0) {
    return { lang: 'hi', confidence: 'low', script: 'devanagari' };
  }

  const hasHighEvidence =
    (top === 'hi' && topScore >= 5 && topScore - runnerUp >= 2) ||
    (top === 'mr' && (marathiLa >= 1 || mrUniqueHits >= 2) && topScore - runnerUp >= 2) ||
    (top === 'ne' &&
      neUniqueHits >= 1 &&
      ((hiUniqueHits === 0 && topScore >= 3.5) || (topScore >= 3.5 && topScore - runnerUp >= 2))) ||
    (top === 'sa' &&
      (omOrDoubleDanda >= 1 ||
        sanskritFinalHalant >= 1 ||
        saWordHits >= 2 ||
        (saWordHits >= 1 && topScore >= 5)) &&
      topScore - runnerUp >= 2);

  if (
    top !== 'hi' &&
    !hasHighEvidence &&
    !(top === 'ne' && neUniqueHits >= 1 && hiUniqueHits === 0) &&
    scores.hi > 0 &&
    scores.hi >= topScore - 1
  ) {
    return { lang: 'hi', confidence: 'medium', script: 'devanagari' };
  }

  return {
    lang: top,
    confidence: hasHighEvidence ? 'high' : 'medium',
    script: 'devanagari',
  };
}

/**
 * Auto-overrides the selected source language when text clearly belongs to a different
 * supported script OR unmistakably belongs to a different Indian language inside the same script.
 */
export function detectScriptOverride(
  text: string,
  currentSelection: SourceLangCode
): SourceLangCode | null {
  const clean = text.trim();
  if (!clean) return null;

  const currentScript = getSourceLanguage(currentSelection).scriptFamily;
  const detectedScript = detectScriptFamilyFromText(clean);

  if (detectedScript !== currentScript) {
    return detectLanguageFromText(clean).lang;
  }

  const det = detectLanguageFromText(clean);
  if (det.lang === currentSelection) return null;

  if (detectedScript === 'devanagari' || detectedScript === 'bengali') {
    return det.confidence === 'high' ? det.lang : null;
  }

  return null;
}

/**
 * Fast, accurate offline language detection for English + all 14 Indian languages.
 */
export function detectLanguageFromText(text: string): DetectionResult {
  const clean = text.trim();
  if (!clean) return { lang: 'en', confidence: 'low', script: 'latin' };

  const script = detectScriptFamilyFromText(clean);

  if (script === 'devanagari') return detectDevanagariLang(clean);
  if (script === 'bengali') return detectBengaliOrAssamese(clean);
  if (script === 'gurmukhi') return { lang: 'pa', confidence: 'high', script };
  if (script === 'gujarati') return { lang: 'gu', confidence: 'high', script };
  if (script === 'odia') return { lang: 'or', confidence: 'high', script };
  if (script === 'tamil') return { lang: 'ta', confidence: 'high', script };
  if (script === 'telugu') return { lang: 'te', confidence: 'high', script };
  if (script === 'kannada') return { lang: 'kn', confidence: 'high', script };
  if (script === 'malayalam') return { lang: 'ml', confidence: 'high', script };
  if (script === 'arabic') return { lang: 'ur', confidence: 'high', script };

  const lower = clean.toLowerCase();
  const words = lower.match(/[a-z]+/g) || [];
  const hinglishHits = words.filter((w) => HINGLISH_MARKERS.has(w)).length;
  const englishHits = words.filter((w) => ENGLISH_STRONG_WORDS.has(w)).length;
  if (hinglishHits >= 2 && hinglishHits >= englishHits + 1) {
    return { lang: 'hi-Latn', confidence: 'medium', script: 'latin' };
  }

  return { lang: 'en', confidence: 'high', script: 'latin' };
}

/**
 * Optional keyless online language confirmation using Google GTX `sl=auto`.
 * Returns null if offline, rate-limited, outside the 15 supported languages, or inconsistent with script.
 */
export async function detectLanguageOnline(
  text: string,
  externalSignal?: AbortSignal
): Promise<SourceLangCode | null> {
  const sample = text.replace(/\s+/g, ' ').trim().slice(0, 260);
  if (!sample) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const controller = new AbortController();
  const timer =
    typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 3000) : null;
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort);

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(
      sample
    )}`;
    const res = await fetch(url, { signal: controller.signal, referrerPolicy: 'no-referrer' });
    if (!res.ok) return null;
    const data = await res.json();
    const rawCode = typeof data?.[2] === 'string' ? data[2] : '';
    if (isValidSourceLang(rawCode) && isScriptCompatibleWithLang(sample, rawCode)) {
      return rawCode;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (timer !== null && typeof window !== 'undefined') window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

export function getTesseractLangForScript(script: ScriptFamily, hintLang?: SourceLangCode): string {
  if (hintLang) {
    return getSourceLanguage(hintLang).tesseractLang;
  }
  switch (script) {
    case 'devanagari':
      return 'hin';
    case 'bengali':
      return 'ben';
    case 'gurmukhi':
      return 'pan';
    case 'gujarati':
      return 'guj';
    case 'odia':
      return 'ori';
    case 'tamil':
      return 'tam';
    case 'telugu':
      return 'tel';
    case 'kannada':
      return 'kan';
    case 'malayalam':
      return 'mal';
    case 'arabic':
      return 'urd';
    default:
      return 'eng';
  }
}
