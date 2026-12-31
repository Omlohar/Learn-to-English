/**
 * 100% free, offline-safe Devanagari Hindi -> natural Roman Hindi (Hinglish) converter.
 * Used as fallback when online romanization (`dt=rm`) is unavailable or when translating from Hindi offline.
 */

const COMMON_HINDI_TO_HINGLISH: Record<string, string> = {
  'मैं': 'main',
  'हूँ': 'hoon',
  'हूं': 'hoon',
  'है': 'hai',
  'हैं': 'hain',
  'था': 'tha',
  'थी': 'thi',
  'थे': 'the',
  'थीं': 'thin',
  'नहीं': 'nahi',
  'नही': 'nahi',
  'हाँ': 'haan',
  'हां': 'haan',
  'वह': 'vah',
  'यह': 'yah',
  'ये': 'ye',
  'वो': 'vo',
  'वे': 've',
  'क्या': 'kya',
  'क्यों': 'kyon',
  'क्योंकि': 'kyonki',
  'कैसे': 'kaise',
  'कैसा': 'kaisa',
  'कैसी': 'kaisi',
  'कब': 'kab',
  'कहाँ': 'kahan',
  'कहां': 'kahan',
  'कौन': 'kaun',
  'कि': 'ki',
  'और': 'aur',
  'या': 'ya',
  'लेकिन': 'lekin',
  'मगर': 'magar',
  'परंतु': 'parantu',
  'किंतु': 'kintu',
  'भी': 'bhi',
  'तो': 'to',
  'ही': 'hi',
  'से': 'se',
  'में': 'mein',
  'पर': 'par',
  'को': 'ko',
  'का': 'ka',
  'की': 'ki',
  'के': 'ke',
  'ने': 'ne',
  'आप': 'aap',
  'आपका': 'aapka',
  'आपकी': 'aapki',
  'आपके': 'aapke',
  'तुम': 'tum',
  'तुम्हारा': 'tumhara',
  'तुम्हारी': 'tumhari',
  'हम': 'hum',
  'हमारा': 'hamara',
  'हमारी': 'hamari',
  'हमारे': 'hamare',
  'मेरा': 'mera',
  'मेरी': 'meri',
  'मेरे': 'mere',
  'मुझे': 'mujhe',
  'तुझे': 'tujhe',
  'हमें': 'hamein',
  'उसे': 'use',
  'इसे': 'ise',
  'उनका': 'unka',
  'उनकी': 'unki',
  'उनके': 'unke',
  'उसका': 'uska',
  'उसकी': 'uski',
  'उसके': 'uske',
  'इसका': 'iska',
  'इसकी': 'iski',
  'इसके': 'iske',
  'अपना': 'apna',
  'अपनी': 'apni',
  'अपने': 'apne',
  'गया': 'gaya',
  'गई': 'gayi',
  'गए': 'gaye',
  'रहा': 'raha',
  'रही': 'rahi',
  'रहे': 'rahe',
  'हुआ': 'hua',
  'हुई': 'hui',
  'हुए': 'hue',
  'हो': 'ho',
  'होगा': 'hoga',
  'होगी': 'hogi',
  'होंगे': 'honge',
  'कर': 'kar',
  'करो': 'karo',
  'करें': 'karein',
  'करना': 'karna',
  'करता': 'karta',
  'करती': 'karti',
  'करते': 'karte',
  'किया': 'kiya',
  'बहुत': 'bahut',
  'अच्छा': 'achha',
  'अच्छी': 'achhi',
  'अच्छे': 'achhe',
  'बुरा': 'bura',
  'ठीक': 'theek',
  'सब': 'sab',
  'कुछ': 'kuch',
  'कोई': 'koi',
  'आज': 'aaj',
  'कल': 'kal',
  'अभी': 'abhi',
  'अब': 'ab',
  'फिर': 'phir',
  'यहाँ': 'yahan',
  'वहाँ': 'vahan',
  'घर': 'ghar',
  'स्कूल': 'school',
  'किताब': 'kitab',
  'पानी': 'pani',
  'दोस्त': 'dost',
  'मित्र': 'mitra',
  'समय': 'samay',
  'दिन': 'din',
  'रात': 'raat',
  'सुबह': 'subah',
  'शाम': 'shaam',
  'बच्चा': 'bachha',
  'बच्चे': 'bachhe',
  'लोग': 'log',
  'नाम': 'naam',
  'काम': 'kaam',
  'बात': 'baat',
  'नमस्ते': 'namaste',
  'सुप्रभात': 'suprabhat',
  'धन्यवाद': 'dhanyavad',
  'कृपया': 'kripya',
  'माफ़': 'maaf',
  'ज़रूर': 'zaroor',
  'बिल्कुल': 'bilkul',
  'साथ': 'saath',
  'पास': 'paas',
  'लिए': 'liye',
  'लिये': 'liye',
  'बिना': 'bina',
  'तक': 'tak',
  'वाला': 'wala',
  'वाली': 'wali',
  'वाले': 'wale',
  'बारिश': 'baarish',
  'छाता': 'chhata',
  'भूल': 'bhool',
  'रुक': 'ruk',
  'पढ़ना': 'padhna',
  'पढ़ो': 'padho',
  'पढ़ें': 'padhein',
  'लिखना': 'likhna',
  'बोलना': 'bolna',
  'सुनना': 'sunna',
  'समझ': 'samajh',
  'मौसम': 'mausam',
  'खुश': 'khush',
  'प्यार': 'pyar',
  'दिल': 'dil',
  'जीवन': 'jeevan',
  'सत्य': 'satya',
  'भारत': 'bharat',
  'हिंदी': 'hindi',
  'हिन्दी': 'hindi',
  'अंग्रेज़ी': 'angrezi',
  'इंग्लिश': 'english',
  'ज़िंदगी': 'zindagi',
  'दुनिया': 'duniya',
  'रास्ता': 'raasta',
  'स्टेशन': 'station',
  'रेलवे': 'railway',
  'पेज': 'page',
};

const INDEP_VOWELS: Record<string, string> = {
  'अ': 'a',
  'आ': 'aa',
  'इ': 'i',
  'ई': 'ee',
  'उ': 'u',
  'ऊ': 'oo',
  'ऋ': 'ri',
  'ए': 'e',
  'ऐ': 'ai',
  'ओ': 'o',
  'औ': 'au',
  'ऑ': 'o',
  'ऍ': 'e',
};

const MATRAS: Record<string, string> = {
  'ा': 'a',
  'ि': 'i',
  'ी': 'i',
  'ु': 'u',
  'ू': 'oo',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॉ': 'o',
  'ॅ': 'e',
};

const CONSONANTS: Record<string, string> = {
  'क': 'k',
  'ख': 'kh',
  'ग': 'g',
  'घ': 'gh',
  'ङ': 'ng',
  'च': 'ch',
  'छ': 'chh',
  'ज': 'j',
  'झ': 'jh',
  'ञ': 'ny',
  'ट': 't',
  'ठ': 'th',
  'ड': 'd',
  'ढ': 'dh',
  'ण': 'n',
  'त': 't',
  'थ': 'th',
  'द': 'd',
  'ध': 'dh',
  'न': 'n',
  'प': 'p',
  'फ': 'ph',
  'ब': 'b',
  'भ': 'bh',
  'म': 'm',
  'य': 'y',
  'र': 'r',
  'ल': 'l',
  'ळ': 'l',
  'व': 'v',
  'श': 'sh',
  'ष': 'sh',
  'स': 's',
  'ह': 'h',
  // Precomposed nukta forms
  'क़': 'q',
  'ख़': 'kh',
  'ग़': 'gh',
  'ज़': 'z',
  'ड़': 'r',
  'ढ़': 'rh',
  'फ़': 'f',
  'य़': 'y',
  'ऩ': 'n',
  'ऱ': 'r',
  'ऴ': 'l',
};

const NUKTA_MAP: Record<string, string> = {
  'क': 'q',
  'ख': 'kh',
  'ग': 'gh',
  'ज': 'z',
  'ड': 'r',
  'ढ': 'rh',
  'फ': 'f',
  'य': 'y',
};

const DEVA_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const HALANT = '\u094D';
const NUKTA = '\u093C';

function isDevaConsonant(ch: string): boolean {
  return Object.prototype.hasOwnProperty.call(CONSONANTS, ch);
}

function isLabialConsonant(ch: string): boolean {
  return ch === 'प' || ch === 'फ' || ch === 'ब' || ch === 'भ' || ch === 'म';
}

function transliterateDevanagariWord(word: string): string {
  const dictHit = COMMON_HINDI_TO_HINGLISH[word];
  if (dictHit) return dictHit;

  const chars = Array.from(word);
  // Count consonant syllables to decide trailing schwa deletion naturally
  let out = '';
  let consCount = 0;
  for (const ch of chars) {
    if (isDevaConsonant(ch)) consCount += 1;
  }

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const next = chars[i + 1];
    const prev = chars[i - 1];

    if (DEVA_DIGITS[ch]) {
      out += DEVA_DIGITS[ch];
      continue;
    }
    if (ch === '।') {
      out += '.';
      continue;
    }
    if (ch === '॥') {
      out += '.';
      continue;
    }
    if (ch === 'ॐ') {
      out += 'om';
      continue;
    }

    // Special common Sanskrit/Hindi conjuncts
    if (ch === 'क' && next === HALANT && chars[i + 2] === 'ष') {
      const after = chars[i + 3];
      out += 'ksh';
      i += 2;
      if (after && MATRAS[after]) {
        out += MATRAS[after];
        i += 1;
      } else if (after === HALANT) {
        i += 1;
      } else if (after && after !== ' ') {
        out += 'a';
      }
      continue;
    }
    if (ch === 'ज' && next === HALANT && chars[i + 2] === 'ञ') {
      const after = chars[i + 3];
      out += 'gy';
      i += 2;
      if (after && MATRAS[after]) {
        out += MATRAS[after];
        i += 1;
      } else if (after === HALANT) {
        i += 1;
      } else {
        out += 'a';
      }
      continue;
    }

    if (INDEP_VOWELS[ch]) {
      out += INDEP_VOWELS[ch];
      continue;
    }
    if (ch === 'ं' || ch === 'ँ') {
      out += next && isLabialConsonant(next) ? 'm' : 'n';
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    if (ch === HALANT || ch === NUKTA || ch === '\u200C' || ch === '\u200D') {
      continue;
    }
    if (MATRAS[ch]) {
      out += MATRAS[ch];
      continue;
    }

    if (isDevaConsonant(ch)) {
      let roman = CONSONANTS[ch];
      let j = i + 1;
      if (chars[j] === NUKTA && NUKTA_MAP[ch]) {
        roman = NUKTA_MAP[ch];
        j += 1;
      }
      out += roman;
      const after = chars[j];
      if (after === HALANT) {
        i = j;
        continue;
      }
      if (after && MATRAS[after]) {
        i = j - 1; // let next loop emit matra
        continue;
      }
      // Smart schwa deletion: drop inherent 'a' at the end of multi-letter Hindi words
      const isAtEnd = j >= chars.length;
      const followedByAnusvara = after === 'ं' || after === 'ँ' || after === 'ः';
      if (isAtEnd && consCount >= 2 && prev !== HALANT) {
        i = j - 1;
        continue;
      }
      // Medial schwa deletion heuristic for 3+ syllable words (C + a + C + matra -> drop middle 'a')
      const isMedialSchwa =
        !isAtEnd &&
        !followedByAnusvara &&
        consCount >= 3 &&
        prev &&
        MATRAS[prev] !== undefined &&
        after &&
        isDevaConsonant(after) &&
        chars[j + 1] &&
        Boolean(MATRAS[chars[j + 1]]);
      if (!isMedialSchwa) {
        out += 'a';
      }
      i = j - 1;
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * Converts Devanagari Hindi text (single word or full sentence) into natural Roman Hinglish.
 * Preserves punctuation, spacing, and Latin/number tokens cleanly.
 */
export function devanagariToHinglish(text: string): string {
  if (!text) return '';
  if (!/[\u0900-\u097F]/.test(text)) return text.trim();

  // Split preserving whitespace and punctuation chunks
  const parts = text.split(/(\s+|[.,!?;:'"()[\]{}|—–।॥]+)/);
  const converted = parts.map((part) => {
    if (!part) return '';
    if (part === '।' || part === '॥') return '.';
    if (/[\u0900-\u097F]/.test(part)) {
      return transliterateDevanagariWord(part);
    }
    return part;
  });

  return converted
    .join('')
    .replace(/\s+\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
