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

/**
 * Matches non-Devanagari Indic scripts (Bengali/Assamese, Gurmukhi/Punjabi,
 * Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam) that are not currently
 * supported as source reading languages.
 */
const OTHER_INDIC_REGEX = /[\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/g;

/**
 * Matches genuine Devanagari letters/marks EXCLUDING shared Indic punctuation
 * danda (`।` U+0964), double danda (`॥` U+0965), and abbreviation sign (`॰` U+0970).
 * Counting `।`/`॥` as Devanagari previously misdetected Bengali & Punjabi as Hindi.
 */
const DEVANAGARI_LETTER_REGEX = /[\u0900-\u0963\u0966-\u096F\u0971-\u097F]/g;

/**
 * Returns true if the text is dominated by an Indic script other than Devanagari
 * (Gujarati, Bengali, Assamese, Punjabi, Odia, Tamil, Telugu, Kannada, Malayalam).
 */
export function isUnsupportedIndicText(text: string): boolean {
  if (!text || !text.trim()) return false;
  const otherIndic = (text.match(OTHER_INDIC_REGEX) || []).length;
  if (otherIndic < 2) return false;
  const devanagari = (text.match(DEVANAGARI_LETTER_REGEX) || []).length;
  const latin = (text.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g) || []).length;
  return otherIndic > devanagari && otherIndic >= latin;
}

/**
 * Detects dominant script family of extracted or pasted text (zero network required).
 */
export function detectScriptFamilyFromText(text: string): ScriptFamily {
  if (!text || !text.trim()) return 'latin';
  const counts: Record<ScriptFamily, number> = {
    devanagari: (text.match(DEVANAGARI_LETTER_REGEX) || []).length,
    arabic: (text.match(/[\u0600-\u06FF]/g) || []).length,
    cyrillic: (text.match(/[\u0400-\u04FF]/g) || []).length,
    japanese: (text.match(/[\u3040-\u30FF]/g) || []).length,
    han: (text.match(/[\u4E00-\u9FFF]/g) || []).length,
    korean: (text.match(/[\uAC00-\uD7AF\u1100-\u11FF]/g) || []).length,
    thai: (text.match(/[\u0E00-\u0E7F]/g) || []).length,
    latin: (text.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g) || []).length,
  };

  // Hiragana/Katakana characters are unique to Japanese — even 1 Kana alongside Kanji proves Japanese
  if (
    counts.japanese >= 1 &&
    (counts.japanese + counts.han >= counts.latin || counts.japanese >= 2)
  ) {
    return 'japanese';
  }

  let best: ScriptFamily = 'latin';
  let bestCount = counts.latin;
  for (const fam of [
    'devanagari',
    'arabic',
    'cyrillic',
    'korean',
    'thai',
    'han',
    'japanese',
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
  if (isUnsupportedIndicText(clean)) return false;
  const detectedScript = detectScriptFamilyFromText(clean);
  const langScript = getSourceLanguage(lang).scriptFamily;
  if (detectedScript === langScript) return true;
  // Japanese and Han share Kanji characters
  if (
    (detectedScript === 'han' && langScript === 'japanese') ||
    (detectedScript === 'japanese' && langScript === 'han')
  ) {
    return true;
  }
  return false;
}

// Traditional-only vs Simplified-only high-frequency Hanzi sets
const TRAD_ONLY_HANZI = /[這個說為國學體語書聽寫讀見經進還對開關問長門東車馬魚鳥時會來後裡發實無與動過點電業產樣機應們嗎師張條標樂氣愛歡覺邊離難頭測試聲音]/g;
const SIMP_ONLY_HANZI = /[这个说为国学体语书听写读见经进还对开关问长门东车马鱼鸟时会来后里发实无与动过点电业产样机应们吗师张条标乐气爱欢觉边离难头测试声音]/g;

function detectHanVariant(clean: string): DetectionResult {
  const tradHits = (clean.match(TRAD_ONLY_HANZI) || []).length;
  const simpHits = (clean.match(SIMP_ONLY_HANZI) || []).length;
  if (tradHits > simpHits && tradHits >= 1) {
    return {
      lang: 'zh-TW',
      confidence: tradHits >= 2 || tradHits - simpHits >= 2 ? 'high' : 'medium',
      script: 'han',
    };
  }
  return {
    lang: 'zh-CN',
    confidence: simpHits >= 2 || simpHits > tradHits ? 'high' : 'medium',
    script: 'han',
  };
}

const LATIN_STOPWORDS: Record<
  'en' | 'es' | 'fr' | 'de' | 'pt' | 'it' | 'tr' | 'id' | 'vi',
  Set<string>
> = {
  en: new Set([
    'the', 'and', 'of', 'to', 'in', 'is', 'was', 'for', 'with', 'that', 'this',
    'it', 'he', 'she', 'they', 'are', 'were', 'from', 'have', 'has', 'had', 'not',
    'but', 'one', 'once', 'upon', 'time', 'his', 'her', 'their', 'what', 'when',
    'where', 'who', 'why', 'how', 'very', 'there', 'here', 'saw', 'could', 'would',
    'should', 'into', 'about', 'after', 'do', 'does', 'did', 'you', 'your', 'my',
    'we', 'us', 'our', 'will', 'can', 'been', 'be', 'am', 'like', 'love', 'good',
    'day', 'yes', 'no', 'go', 'going', 'come', 'came', 'now', 'all', 'some', 'any',
    'more', 'just', 'get', 'got', 'know', 'see', 'make', 'made', 'want', 'need',
    'home', 'book', 'read', 'word', 'an', 'at', 'by', 'on', 'or', 'as', 'if', 'so',
    'up', 'out', 'off', 'its', 'hello', 'world', 'name', 'big', 'tea', 'rain',
  ]),
  es: new Set([
    'el', 'la', 'los', 'las', 'de', 'del', 'que', 'qué', 'en', 'un', 'una', 'unos',
    'por', 'para', 'con', 'no', 'es', 'son', 'fue', 'está', 'están', 'como', 'cómo',
    'pero', 'su', 'sus', 'muy', 'más', 'también', 'este', 'esta', 'hola', 'agua',
    'cuervo', 'vio', 'sediento', 'todo', 'todos', 'sobre', 'porque', 'cuando',
    'buenos', 'buenas', 'dias', 'días', 'amigo', 'amiga', 'gracias', 'favor',
    'bien', 'mundo', 'prueba', 'voz', 'clara', 'estoy', 'tengo', 'casa', 'libro',
  ]),
  fr: new Set([
    'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'est', 'sont',
    'dans', 'en', 'pour', 'pas', 'que', 'qui', 'avec', 'sur', 'mais', 'ce',
    'cette', 'ces', 'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'bonjour',
    'merci', 'très', 'plus', 'aussi', 'être', 'avoir', 'tout', 'eau', 'comment',
    'suis', 'mon', 'ton', 'son', 'ami', 'voix', 'claire', 'ceci', 'test', 'maison',
  ]),
  de: new Set([
    'der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'einen', 'einem', 'nicht',
    'zu', 'in', 'von', 'mit', 'für', 'auf', 'sich', 'den', 'dem', 'des', 'als',
    'auch', 'aber', 'wie', 'ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'war',
    'sind', 'wird', 'haben', 'hallo', 'danke', 'sehr', 'wasser', 'über', 'oder',
    'dies', 'klarer', 'sprachtest', 'buch', 'lesen', 'schön', 'möchte',
  ]),
  pt: new Set([
    'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'que', 'em', 'na', 'um', 'uma',
    'para', 'com', 'não', 'é', 'são', 'foi', 'como', 'mas', 'por', 'mais', 'muito',
    'seu', 'sua', 'está', 'você', 'ele', 'ela', 'olá', 'obrigado', 'água', 'também',
    'quando', 'sobre', 'este', 'esta', 'tudo', 'isso', 'teste', 'voz', 'clara',
    'bem', 'agora', 'fazer', 'possível', 'sabe', 'bom', 'dia',
  ]),
  it: new Set([
    'il', 'lo', 'la', 'gli', 'le', 'di', 'del', 'della', 'che', 'in', 'un',
    'una', 'per', 'con', 'non', 'è', 'sono', 'era', 'come', 'ma', 'suo', 'sua',
    'molto', 'più', 'anche', 'ciao', 'grazie', 'acqua', 'questo', 'questa',
    'tutto', 'nel', 'nella', 'degli', 'delle', 'al', 'alla', 'essere', 'avere',
    'libro', 'casa', 'bello', 'tutti', 'amici', 'vocale', 'chiaro', 'buongiorno',
    'ogni', 'sempre', 'bene', 'prima', 'dopo', 'dove', 'quando', 'giorno', 'fare',
  ]),
  tr: new Set([
    've', 'bir', 'bu', 'da', 'de', 'için', 'ile', 'ama', 'çok', 'var', 'yok',
    'gibi', 'olarak', 'daha', 'ne', 'ben', 'sen', 'biz', 'siz', 'onlar', 'gün',
    'merhaba', 'teşekkür', 'evet', 'hayır', 'su', 'kadar', 'sonra', 'önce',
    'net', 'ses', 'testidir', 'güzel', 'günaydın', 'ederim',
  ]),
  id: new Set([
    'dan', 'yang', 'di', 'ke', 'dari', 'ini', 'itu', 'untuk', 'dengan', 'tidak',
    'adalah', 'pada', 'saya', 'kamu', 'dia', 'kami', 'kita', 'mereka', 'juga',
    'bisa', 'ada', 'akan', 'sudah', 'halo', 'terima', 'kasih', 'air', 'tetapi',
    'sangat', 'atau', 'dalam', 'karena', 'sebagai', 'oleh', 'suara', 'jelas',
    'pergi', 'sekolah', 'hujan', 'deras',
  ]),
  vi: new Set([
    'và', 'là', 'của', 'có', 'trong', 'cho', 'không', 'một', 'này', 'với',
    'được', 'các', 'những', 'người', 'tôi', 'bạn', 'anh', 'chị', 'rất', 'đã',
    'sẽ', 'khi', 'nhưng', 'về', 'xin', 'chào', 'cảm', 'ơn', 'nước', 'nhiều',
    'đây', 'bài', 'kiểm', 'tra', 'giọng', 'nói', 'rõ', 'ràng',
  ]),
};

// High-signal words unique to a single Latin language (avoid cross-language collisions)
const LATIN_UNIQUE_WORDS: Record<
  'en' | 'es' | 'fr' | 'de' | 'pt' | 'it' | 'tr' | 'id' | 'vi',
  Set<string>
> = {
  en: new Set(['the', 'and', 'you', 'your', 'this', 'that', 'with', 'from', 'have', 'they', 'were', 'was', 'are', 'what', 'when', 'where', 'once', 'upon', 'could', 'would', 'should', 'hello', 'like', 'very']),
  es: new Set(['hola', 'cuervo', 'sediento', 'buenos', 'buenas', 'gracias', 'también', 'está', 'están', 'porque', 'pero', 'los', 'las', 'unos', 'prueba', 'clara']),
  fr: new Set(['bonjour', 'merci', 'avec', 'dans', 'pour', 'cette', 'nous', 'vous', 'suis', 'très', 'aussi', 'être', 'ceci', 'comment', 'sont', 'maison', 'mais']),
  de: new Set(['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'eine', 'einen', 'einem', 'ich', 'wir', 'sind', 'wird', 'haben', 'hallo', 'danke', 'sehr', 'über', 'sprachtest', 'möchte']),
  pt: new Set(['olá', 'não', 'você', 'são', 'obrigado', 'também', 'muito', 'está', 'isso', 'água', 'fazer', 'possível', 'sabe', 'isso']),
  it: new Set(['ciao', 'grazie', 'questo', 'questa', 'sono', 'molto', 'anche', 'della', 'degli', 'delle', 'nella', 'gli', 'vocale', 'chiaro', 'buongiorno', 'tutti']),
  tr: new Set(['merhaba', 'bir', 'için', 'çok', 'teşekkür', 'evet', 'hayır', 'günaydın', 'testidir', 'olarak', 'kadar', 'güzel', 'ederim']),
  id: new Set(['yang', 'tidak', 'adalah', 'dengan', 'untuk', 'saya', 'sudah', 'karena', 'terima', 'kasih', 'sangat', 'tetapi', 'bisa', 'mereka', 'dalam', 'sebagai', 'sekolah']),
  vi: new Set(['không', 'trong', 'được', 'những', 'người', 'chào', 'kiểm', 'giọng', 'ràng', 'của', 'này', 'với', 'một', 'nhiều']),
};

// Hinglish common markers so Romanized Hindi stays 'en' rather than flipping to ES/ID/PT/IT
const HINGLISH_MARKERS = new Set([
  'hai', 'hain', 'hoon', 'hun', 'tha', 'thi', 'the', 'nahi', 'nahin', 'kya', 'kaise',
  'aaj', 'kal', 'abhi', 'bahut', 'accha', 'acha', 'mera', 'meri', 'mere', 'tera',
  'tumhara', 'hamara', 'aur', 'mein', 'par', 'karo', 'karta', 'karti', 'raha', 'rahi',
  'chalo', 'yaar', 'bhai', 'naam', 'rehta', 'rehti', 'chalte', 'mausam', 'bahar', 'dost',
]);

// Common everyday Hindi Tatsama words that contain visarga (`ः`) — NEVER treat these as Sanskrit!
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

// Unique high-confidence markers per Devanagari language (never shared with Hindi!)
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

  // Tokenize on whitespace and Devanagari/Latin punctuation
  const tokens = clean
    .split(/[\s।॥,.;:!?'"()[\]{}\-–—]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  let hiHits = 0;
  let hiUniqueHits = 0;
  let mrHits = 0;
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
      hiHits += 1;
      if (HI_UNIQUE.has(tok)) hiUniqueHits += 1;
    }
    if (DEVANAGARI_STOPWORDS.mr.has(tok)) {
      scores.mr += MR_UNIQUE.has(tok) ? 3.5 : 1.5;
      mrHits += 1;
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

    // Count visarga ONLY on non-Hindi-Tatsama words
    if (tok.includes('ः') && !HINDI_VISARGA_WORDS.has(tok)) {
      nonHindiVisargaHits += 1;
    }

    // Classic Sanskrit final halant word endings (अहम्, विनयम्, तत्, कस्मात्, फलम्)
    if (/[क-ह]्$/.test(tok) && tok.length >= 2) {
      sanskritFinalHalant += 1;
    }

    // Nepali attached genitive / dative / ablative suffixes (भाषाको, आवाजको, नेपालको, तपाईंलाई)
    if (
      tok.length >= 4 &&
      /(?:को|लाई|बाट|हरू|मा)$/.test(tok) &&
      !DEVANAGARI_STOPWORDS.hi.has(tok)
    ) {
      // Only award small hint for `-मा` (also occurs in Hindi words like `जमा`/`बरामदा`/`महात्मा`)
      if (tok.endsWith('को') || tok.endsWith('लाई') || tok.endsWith('बाट') || tok.endsWith('हरू')) {
        scores.ne += 2.5;
        neUniqueHits += 1;
      } else if (tok.endsWith('मा') && neUniqueHits > 0) {
        scores.ne += 1.5;
      }
    }
  }

  // Visarga outside common Hindi Tatsama words signals Sanskrit
  if (nonHindiVisargaHits >= 1) {
    scores.sa += nonHindiVisargaHits * 2.5;
  }
  scores.sa += sanskritFinalHalant * 3.5;

  // 'मा' standalone means "in" in Nepali and "do not" in Sanskrit shlokas
  if (maTokens > 0) {
    if (neUniqueHits > 0) {
      scores.ne += maTokens * 3;
    } else if (saWordHits > 0 || (hiUniqueHits === 0 && mrUniqueHits === 0)) {
      scores.sa += maTokens * 2.5;
    }
  }

  // Strong Sanskrit inflection & sandhi endings (only when no modern Hindi/Marathi/Nepali grammar exists)
  if (hiUniqueHits === 0 && mrUniqueHits === 0 && neUniqueHits === 0) {
    const anusvaraEndings = tokens.filter((tok) => tok.length >= 3 && /[क-ह][ा-ौ]?ं$/.test(tok)).length;
    const saInflections = tokens.filter((tok) =>
      /(?:स्य|ेषु|भिः|भ्यः|ायाः|ेभ्यः|ात्|ाणाम्|ानाम्|न्ति|न्तिः|ामि|ावः|ामः|श्च|दपि|ैव|ेति)$/.test(tok)
    ).length;
    scores.sa += anusvaraEndings * 2.2 + saInflections * 2.5;
  }

  // Special case: "ॐ नमः शिवाय" — `नमः` is in Hindi polite set too, ensure `ॐ` + `शिवाय` wins cleanly as `sa`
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

  // Only mark 'high' when there is genuinely strong, unambiguous evidence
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

  // If runner-up is Hindi and top has only weak indirect score, default to Hindi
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
 * script OR unmistakably belongs to a different language inside the same script
 * (e.g. Spanish/French/German pasted while default 'en' is selected, or Marathi/Nepali/Sanskrit
 * pasted while 'hi' is selected).
 * Never flips short ambiguous English, Hinglish, or everyday Hindi words with visarga (`प्रातः`, `दुःख`).
 */
export function detectScriptOverride(
  text: string,
  currentSelection: SourceLangCode
): SourceLangCode | null {
  const clean = text.trim();
  if (!clean) return null;

  // Never falsely switch Gujarati/Bengali/Punjabi/Tamil/etc. text to Hindi or English
  if (isUnsupportedIndicText(clean)) {
    return null;
  }

  const currentScript = getSourceLanguage(currentSelection).scriptFamily;
  const detectedScript = detectScriptFamilyFromText(clean);

  if (detectedScript !== currentScript) {
    const det = detectLanguageFromText(clean);
    return det.lang;
  }

  const det = detectLanguageFromText(clean);
  if (det.lang === currentSelection) return null;

  // Same-script high-confidence disambiguation
  if (detectedScript === 'devanagari') {
    if (det.confidence === 'high') {
      return det.lang;
    }
    return null;
  }

  if (detectedScript === 'arabic') {
    if (det.confidence === 'high' || (det.lang === 'fa' && /[پچژگکی]/.test(clean))) {
      return det.lang;
    }
    return null;
  }

  if (detectedScript === 'han') {
    if (det.confidence === 'high') {
      return det.lang;
    }
    return null;
  }

  if (detectedScript === 'latin') {
    if (det.confidence === 'high') {
      return det.lang;
    }
    return null;
  }

  return null;
}

/**
 * Fast, accurate offline language detection for all supported source languages.
 */
export function detectLanguageFromText(text: string): DetectionResult {
  const clean = text.trim();
  if (!clean) return { lang: 'en', confidence: 'low', script: 'latin' };

  const script = detectScriptFamilyFromText(clean);

  if (script === 'devanagari') {
    return detectDevanagariLang(clean);
  }
  if (script === 'cyrillic') {
    return { lang: 'ru', confidence: 'high', script };
  }
  if (script === 'japanese') {
    return { lang: 'ja', confidence: 'high', script };
  }
  if (script === 'han') {
    return detectHanVariant(clean);
  }
  if (script === 'korean') {
    return { lang: 'ko', confidence: 'high', script };
  }
  if (script === 'thai') {
    return { lang: 'th', confidence: 'high', script };
  }
  if (script === 'arabic') {
    // Persian/Urdu-only letters vs Arabic-only letters
    const faHits = (clean.match(/[پچژگکی]/g) || []).length;
    const arHits = (clean.match(/[ةضصظثذئك]/g) || []).length;
    if (faHits >= 1 && faHits >= arHits) {
      return { lang: 'fa', confidence: faHits >= 2 || arHits === 0 ? 'high' : 'medium', script };
    }
    return { lang: 'ar', confidence: arHits >= 1 ? 'high' : 'medium', script };
  }

  // Latin-script language disambiguation via unique diacritics + stopword scoring
  const lower = clean.toLowerCase();
  const scores: Record<'en' | 'es' | 'fr' | 'de' | 'pt' | 'it' | 'tr' | 'id' | 'vi', number> = {
    en: 0,
    es: 0,
    fr: 0,
    de: 0,
    pt: 0,
    it: 0,
    tr: 0,
    id: 0,
    vi: 0,
  };

  let hasForeignDiacritic = false;
  if (/[ăđơưệộậắằẳẵấầẩẫếềểễốồổỗớờởỡứừửữ]/i.test(lower)) {
    scores.vi += 12;
    hasForeignDiacritic = true;
  }
  if (/[ğşışİ]/.test(clean)) {
    scores.tr += 10;
    hasForeignDiacritic = true;
  }
  if (/ß/.test(clean)) {
    scores.de += 10;
    hasForeignDiacritic = true;
  }
  if (/[äöü]/i.test(lower)) {
    scores.de += 6;
    hasForeignDiacritic = true;
  }
  if (/[ñ¿¡]/i.test(lower)) {
    scores.es += 10;
    hasForeignDiacritic = true;
  }
  if (/[ãõ]/i.test(lower)) {
    scores.pt += 10;
    hasForeignDiacritic = true;
  }
  if (/[œæê]/i.test(lower)) {
    scores.fr += 5;
    hasForeignDiacritic = true;
  }
  if (/è/i.test(lower)) {
    // Shared high-frequency accent in both French and Italian (e.g. très, caffè)
    scores.fr += 2.5;
    scores.it += 2.5;
    hasForeignDiacritic = true;
  }
  if (/ç/i.test(lower)) {
    scores.fr += 3;
    scores.pt += 3;
    scores.tr += 4;
    hasForeignDiacritic = true;
  }
  if (/[àìòù]/i.test(lower)) {
    scores.it += 2.5;
    hasForeignDiacritic = true;
  }
  if (/[áéíóú]/i.test(lower)) {
    scores.es += 1.5;
    scores.pt += 1.5;
    hasForeignDiacritic = true;
  }

  // Tokenize words preserving Latin diacritics
  const words = lower.match(/[a-z\u00C0-\u024F\u1E00-\u1EFF]+/g) || [];
  let hinglishHits = 0;

  for (const w of words) {
    if (HINGLISH_MARKERS.has(w)) {
      hinglishHits += 1;
    }
    for (const lang of Object.keys(LATIN_STOPWORDS) as Array<keyof typeof LATIN_STOPWORDS>) {
      if (LATIN_STOPWORDS[lang].has(w)) {
        const weight = LATIN_UNIQUE_WORDS[lang].has(w)
          ? 2.8
          : w.length >= 4
            ? 2.0
            : w.length >= 2
              ? 1.2
              : 0.5;
        scores[lang] += weight;
      }
    }
  }

  // Keep Romanized Hinglish safely labeled 'en' unless strong non-English diacritics appear
  if (hinglishHits >= 2 && !hasForeignDiacritic) {
    return { lang: 'en', confidence: 'medium', script: 'latin' };
  }

  const sorted = (Object.keys(scores) as Array<keyof typeof scores>).sort(
    (a, b) => scores[b] - scores[a]
  );
  const topLang = sorted[0];
  const topScore = scores[topLang];
  const runnerUp = scores[sorted[1]];

  if (topScore === 0) {
    return { lang: 'en', confidence: 'low', script: 'latin' };
  }

  // Favor English on close ties when there are zero non-English diacritics
  if (topLang !== 'en' && !hasForeignDiacritic && scores.en > 0 && topScore - scores.en < 2.2) {
    return { lang: 'en', confidence: scores.en >= 3 ? 'high' : 'medium', script: 'latin' };
  }

  const margin = topScore - runnerUp;
  if (topLang === 'en') {
    return {
      lang: 'en',
      confidence: topScore >= 4 && margin >= 1.5 ? 'high' : 'medium',
      script: 'latin',
    };
  }

  const isHighNonEn =
    (hasForeignDiacritic && topScore >= 5 && margin >= 2.2) ||
    (scores.en === 0 && topScore >= 4.0 && margin >= 2.5) ||
    (topScore >= 6 && margin >= 3.0);

  return {
    lang: topLang,
    confidence: isHighNonEn ? 'high' : 'medium',
    script: 'latin',
  };
}

/**
 * Optional keyless online language confirmation using Google GTX `sl=auto`.
 * Returns null if offline, rate-limited, or detected code is outside our supported source languages
 * or inconsistent with the text's actual script.
 */
export async function detectLanguageOnline(
  text: string,
  externalSignal?: AbortSignal
): Promise<SourceLangCode | null> {
  const sample = text.replace(/\s+/g, ' ').trim().slice(0, 260);
  if (!sample) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  if (isUnsupportedIndicText(sample)) return null;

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
    const mapped =
      rawCode === 'zh-TW' || rawCode === 'zh-Hant' || rawCode === 'zh-HK'
        ? 'zh-TW'
        : rawCode === 'zh' || rawCode === 'zh-Hans' || rawCode === 'zh-CN'
          ? 'zh-CN'
          : rawCode;
    if (isValidSourceLang(mapped) && isScriptCompatibleWithLang(sample, mapped)) {
      return mapped;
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
    case 'arabic':
      return 'ara';
    case 'cyrillic':
      return 'rus';
    case 'japanese':
      return 'jpn';
    case 'han':
      return 'chi_sim';
    case 'korean':
      return 'kor';
    case 'thai':
      return 'tha';
    default:
      return 'eng';
  }
}
