export type IndianLangCode =
  | 'hi'
  | 'mr'
  | 'bn'
  | 'gu'
  | 'pa'
  | 'te'
  | 'ta'
  | 'kn'
  | 'ml'
  | 'ur'
  | 'ne'
  | 'or'
  | 'as'
  | 'sa';

export type WorldLangCode =
  | 'es'
  | 'fr'
  | 'de'
  | 'pt'
  | 'ru'
  | 'ar'
  | 'tr'
  | 'it'
  | 'zh-CN'
  | 'ja'
  | 'ko'
  | 'id'
  | 'vi'
  | 'th'
  | 'fa';

export type TargetLangCode = IndianLangCode | WorldLangCode;
export type SourceLangCode = 'en' | 'zh-TW' | TargetLangCode;
export type SourceLangSelection = 'auto' | SourceLangCode;
export type ScriptFamily =
  | 'latin'
  | 'devanagari'
  | 'bengali'
  | 'gurmukhi'
  | 'gujarati'
  | 'odia'
  | 'tamil'
  | 'telugu'
  | 'kannada'
  | 'malayalam'
  | 'arabic'
  | 'cyrillic'
  | 'han'
  | 'japanese'
  | 'korean'
  | 'thai';

export interface TargetLanguageInfo {
  code: TargetLangCode;
  category: 'india' | 'world';
  labelHi: string;
  nativeName: string;
  ttsLang: string;
  /** Verified keyless Google Translate TTS code, or null if unsupported online */
  onlineTtsCode: string | null;
  scriptRegex: RegExp;
  isDevanagari: boolean;
  /** True when the language itself uses Latin script (Spanish, French, etc.) */
  isLatinScript?: boolean;
  /** True when "2. कैसे पढ़ें" transliterates into this language's own script */
  translitPronToOwnScript?: boolean;
  rtl: boolean;
  voicePattern: RegExp;
  testPhrase: string;
  offlineHintHi: string;
}

export interface SourceLanguageInfo {
  code: SourceLangCode;
  category: 'core' | 'world';
  labelHi: string;
  nativeName: string;
  ttsLang: string;
  onlineTtsCode: string | null;
  tesseractLang: string;
  scriptFamily: ScriptFamily;
  rtl: boolean;
  spaceless: boolean;
  voicePattern: RegExp;
  testPhrase: string;
  offlineHintHi: string;
}

export const INDIAN_LANGUAGES: TargetLanguageInfo[] = [
  {
    code: 'hi',
    category: 'india',
    labelHi: 'हिंदी',
    nativeName: 'हिन्दी',
    ttsLang: 'hi-IN',
    onlineTtsCode: 'hi',
    scriptRegex: /[\u0900-\u097F]/,
    isDevanagari: true,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /hindi|हिन्दी|हिंदी/i,
    testPhrase: 'नमस्ते, यह साफ़ हिंदी आवाज़ की जाँच है।',
    offlineHintHi: 'Hindi (India)',
  },
  {
    code: 'sa',
    category: 'india',
    labelHi: 'संस्कृत',
    nativeName: 'संस्कृतम्',
    ttsLang: 'sa-IN',
    onlineTtsCode: null,
    scriptRegex: /[\u0900-\u097F]/,
    isDevanagari: true,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /sanskrit|संस्कृत/i,
    testPhrase: 'नमस्ते, संस्कृतभाषायाः अध्ययनं सरलम् अस्ति।',
    offlineHintHi: 'Sanskrit / Hindi (India)',
  },
  {
    code: 'mr',
    category: 'india',
    labelHi: 'मराठी',
    nativeName: 'मराठी',
    ttsLang: 'mr-IN',
    onlineTtsCode: 'mr',
    scriptRegex: /[\u0900-\u097F]/,
    isDevanagari: true,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /marathi|मराठी/i,
    testPhrase: 'नमस्कार, ही स्पष्ट मराठी आवाजाची चाचणी आहे.',
    offlineHintHi: 'Marathi (India)',
  },
  {
    code: 'bn',
    category: 'india',
    labelHi: 'बांग्ला',
    nativeName: 'বাংলা',
    ttsLang: 'bn-IN',
    onlineTtsCode: 'bn',
    scriptRegex: /[\u0980-\u09FF]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /bengali|bangla|বাংলা/i,
    testPhrase: 'নমস্কার, এটি স্পষ্ট বাংলা কণ্ঠস্বরের পরীক্ষা।',
    offlineHintHi: 'Bengali (India)',
  },
  {
    code: 'gu',
    category: 'india',
    labelHi: 'गुजराती',
    nativeName: 'ગુજરાતી',
    ttsLang: 'gu-IN',
    onlineTtsCode: 'gu',
    scriptRegex: /[\u0A80-\u0AFF]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /gujarati|ગુજરાતી/i,
    testPhrase: 'નમસ્તે, આ સ્પષ્ટ ગુજરાતી અવાજની તપાસ છે.',
    offlineHintHi: 'Gujarati (India)',
  },
  {
    code: 'pa',
    category: 'india',
    labelHi: 'पंजाबी',
    nativeName: 'ਪੰਜਾਬੀ',
    ttsLang: 'pa-IN',
    onlineTtsCode: 'pa',
    scriptRegex: /[\u0A00-\u0A7F]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /punjabi|ਪੰਜਾਬੀ/i,
    testPhrase: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਇਹ ਸਾਫ਼ ਪੰਜਾਬੀ ਆਵਾਜ਼ ਦੀ ਜਾਂਚ ਹੈ।',
    offlineHintHi: 'Punjabi (India)',
  },
  {
    code: 'te',
    category: 'india',
    labelHi: 'तेलुगु',
    nativeName: 'తెలుగు',
    ttsLang: 'te-IN',
    onlineTtsCode: 'te',
    scriptRegex: /[\u0C00-\u0C7F]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /telugu|తెలుగు/i,
    testPhrase: 'నమస్కారం, ఇది స్పష్టమైన తెలుగు స్వర పరీక్ష.',
    offlineHintHi: 'Telugu (India)',
  },
  {
    code: 'ta',
    category: 'india',
    labelHi: 'तमिल',
    nativeName: 'தமிழ்',
    ttsLang: 'ta-IN',
    onlineTtsCode: 'ta',
    scriptRegex: /[\u0B80-\u0BFF]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /tamil|தமிழ்/i,
    testPhrase: 'வணக்கம், இது தெளிவான தமிழ் குரல் சோதனை.',
    offlineHintHi: 'Tamil (India)',
  },
  {
    code: 'kn',
    category: 'india',
    labelHi: 'कन्नड़',
    nativeName: 'ಕನ್ನಡ',
    ttsLang: 'kn-IN',
    onlineTtsCode: 'kn',
    scriptRegex: /[\u0C80-\u0CFF]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /kannada|ಕನ್ನಡ/i,
    testPhrase: 'ನಮಸ್ಕಾರ, ಇದು ಸ್ಪಷ್ಟ ಕನ್ನಡ ಧ್ವನಿ ಪರೀಕ್ಷೆ.',
    offlineHintHi: 'Kannada (India)',
  },
  {
    code: 'ml',
    category: 'india',
    labelHi: 'मलयालम',
    nativeName: 'മലയാളം',
    ttsLang: 'ml-IN',
    onlineTtsCode: 'ml',
    scriptRegex: /[\u0D00-\u0D7F]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /malayalam|മലയാളം/i,
    testPhrase: 'നമസ്കാരം, ഇത് വ്യക്തമായ മലയാളം ശബ്ദ പരിശോധനയാണ്.',
    offlineHintHi: 'Malayalam (India)',
  },
  {
    code: 'ur',
    category: 'india',
    labelHi: 'उर्दू',
    nativeName: 'اردو',
    ttsLang: 'ur-IN',
    onlineTtsCode: 'ur',
    scriptRegex: /[\u0600-\u06FF]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: true,
    voicePattern: /urdu|اردو/i,
    testPhrase: 'سلام، یہ صاف اردو آواز کی جانچ ہے۔',
    offlineHintHi: 'Urdu (India)',
  },
  {
    code: 'ne',
    category: 'india',
    labelHi: 'नेपाली',
    nativeName: 'नेपाली',
    ttsLang: 'ne-NP',
    onlineTtsCode: 'ne',
    scriptRegex: /[\u0900-\u097F]/,
    isDevanagari: true,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /nepali|नेपाली/i,
    testPhrase: 'नमस्ते, यो स्पष्ट नेपाली आवाजको परीक्षण हो।',
    offlineHintHi: 'Nepali (Nepal)',
  },
  {
    code: 'or',
    category: 'india',
    labelHi: 'ओडिया',
    nativeName: 'ଓଡ଼ିଆ',
    ttsLang: 'or-IN',
    onlineTtsCode: null,
    scriptRegex: /[\u0B00-\u0B7F]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /odia|oriya|ଓଡ଼ିଆ/i,
    testPhrase: 'ନମସ୍କାର, ଏହା ଓଡିଆ ସ୍ୱରର ପରୀକ୍ଷା।',
    offlineHintHi: 'Odia (India)',
  },
  {
    code: 'as',
    category: 'india',
    labelHi: 'असमिया',
    nativeName: 'অসমীয়া',
    ttsLang: 'as-IN',
    onlineTtsCode: null,
    scriptRegex: /[\u0980-\u09FF]/,
    isDevanagari: false,
    translitPronToOwnScript: true,
    rtl: false,
    voicePattern: /assamese|অসমীয়া/i,
    testPhrase: 'নমস্কাৰ, এইটো অসমীয়া কণ্ঠৰ পৰীক্ষা।',
    offlineHintHi: 'Assamese (India)',
  },
];

const LATIN_WORLD_REGEX = /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/;

export const WORLD_LANGUAGES: TargetLanguageInfo[] = [
  {
    code: 'es',
    category: 'world',
    labelHi: 'स्पैनिश',
    nativeName: 'Español',
    ttsLang: 'es-ES',
    onlineTtsCode: 'es',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /spanish|español/i,
    testPhrase: 'Hola, esta es una prueba de voz clara.',
    offlineHintHi: 'Spanish (Spain / Mexico)',
  },
  {
    code: 'fr',
    category: 'world',
    labelHi: 'फ़्रेंच',
    nativeName: 'Français',
    ttsLang: 'fr-FR',
    onlineTtsCode: 'fr',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /french|français/i,
    testPhrase: 'Bonjour, ceci est un test de voix claire.',
    offlineHintHi: 'French (France)',
  },
  {
    code: 'de',
    category: 'world',
    labelHi: 'जर्मन',
    nativeName: 'Deutsch',
    ttsLang: 'de-DE',
    onlineTtsCode: 'de',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /german|deutsch/i,
    testPhrase: 'Hallo, dies ist ein klarer Sprachtest.',
    offlineHintHi: 'German (Germany)',
  },
  {
    code: 'pt',
    category: 'world',
    labelHi: 'पुर्तगाली',
    nativeName: 'Português',
    ttsLang: 'pt-BR',
    onlineTtsCode: 'pt',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /portuguese|português/i,
    testPhrase: 'Olá, este é um teste de voz clara.',
    offlineHintHi: 'Portuguese (Brazil)',
  },
  {
    code: 'ru',
    category: 'world',
    labelHi: 'रूसी',
    nativeName: 'Русский',
    ttsLang: 'ru-RU',
    onlineTtsCode: 'ru',
    scriptRegex: /[\u0400-\u04FF]/,
    isDevanagari: false,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /russian|русский/i,
    testPhrase: 'Привет, это проверка четкого голоса.',
    offlineHintHi: 'Russian (Russia)',
  },
  {
    code: 'ar',
    category: 'world',
    labelHi: 'अरबी',
    nativeName: 'العربية',
    ttsLang: 'ar-SA',
    onlineTtsCode: 'ar',
    scriptRegex: /[\u0600-\u06FF]/,
    isDevanagari: false,
    translitPronToOwnScript: false,
    rtl: true,
    voicePattern: /arabic|العربية/i,
    testPhrase: 'مرحبا، هذا اختبار صوت واضح.',
    offlineHintHi: 'Arabic',
  },
  {
    code: 'tr',
    category: 'world',
    labelHi: 'तुर्की',
    nativeName: 'Türkçe',
    ttsLang: 'tr-TR',
    onlineTtsCode: 'tr',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /turkish|türkçe/i,
    testPhrase: 'Merhaba, bu net bir ses testidir.',
    offlineHintHi: 'Turkish (Turkey)',
  },
  {
    code: 'it',
    category: 'world',
    labelHi: 'इतालवी',
    nativeName: 'Italiano',
    ttsLang: 'it-IT',
    onlineTtsCode: 'it',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /italian|italiano/i,
    testPhrase: 'Ciao, questo è un test vocale chiaro.',
    offlineHintHi: 'Italian (Italy)',
  },
  {
    code: 'zh-CN',
    category: 'world',
    labelHi: 'चीनी',
    nativeName: '中文',
    ttsLang: 'zh-CN',
    onlineTtsCode: 'zh-CN',
    scriptRegex: /[\u4E00-\u9FFF]/,
    isDevanagari: false,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /chinese|mandarin|中文|普通话/i,
    testPhrase: '你好，这是一个清晰的语音测试。',
    offlineHintHi: 'Chinese (China)',
  },
  {
    code: 'ja',
    category: 'world',
    labelHi: 'जापानी',
    nativeName: '日本語',
    ttsLang: 'ja-JP',
    onlineTtsCode: 'ja',
    scriptRegex: /[\u3040-\u30FF\u4E00-\u9FFF]/,
    isDevanagari: false,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /japanese|日本語/i,
    testPhrase: 'こんにちは、これはクリアな音声テストです。',
    offlineHintHi: 'Japanese (Japan)',
  },
  {
    code: 'ko',
    category: 'world',
    labelHi: 'कोरियाई',
    nativeName: '한국어',
    ttsLang: 'ko-KR',
    onlineTtsCode: 'ko',
    scriptRegex: /[\uAC00-\uD7AF\u1100-\u11FF]/,
    isDevanagari: false,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /korean|한국어/i,
    testPhrase: '안녕하세요, 이것은 선명한 음성 테스트입니다.',
    offlineHintHi: 'Korean (South Korea)',
  },
  {
    code: 'id',
    category: 'world',
    labelHi: 'इंडोनेशियन',
    nativeName: 'Bahasa Indonesia',
    ttsLang: 'id-ID',
    onlineTtsCode: 'id',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /indonesian|bahasa indonesia/i,
    testPhrase: 'Halo, ini adalah tes suara yang jelas.',
    offlineHintHi: 'Indonesian (Indonesia)',
  },
  {
    code: 'vi',
    category: 'world',
    labelHi: 'वियतनामी',
    nativeName: 'Tiếng Việt',
    ttsLang: 'vi-VN',
    onlineTtsCode: 'vi',
    scriptRegex: LATIN_WORLD_REGEX,
    isDevanagari: false,
    isLatinScript: true,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /vietnamese|tiếng việt/i,
    testPhrase: 'Xin chào, đây là bài kiểm tra giọng nói rõ ràng.',
    offlineHintHi: 'Vietnamese (Vietnam)',
  },
  {
    code: 'th',
    category: 'world',
    labelHi: 'थाई',
    nativeName: 'ไทย',
    ttsLang: 'th-TH',
    onlineTtsCode: 'th',
    scriptRegex: /[\u0E00-\u0E7F]/,
    isDevanagari: false,
    translitPronToOwnScript: false,
    rtl: false,
    voicePattern: /thai|ไทย/i,
    testPhrase: 'สวัสดี นี่คือการทดสอบเสียงที่ชัดเจน',
    offlineHintHi: 'Thai (Thailand)',
  },
  {
    code: 'fa',
    category: 'world',
    labelHi: 'फ़ारसी',
    nativeName: 'فارسی',
    ttsLang: 'fa-IR',
    onlineTtsCode: null,
    scriptRegex: /[\u0600-\u06FF]/,
    isDevanagari: false,
    translitPronToOwnScript: false,
    rtl: true,
    voicePattern: /persian|farsi|فارسی/i,
    testPhrase: 'سلام، این یک آزمایش صدای واضح است.',
    offlineHintHi: 'Persian (Iran)',
  },
];

export const ALL_LANGUAGES: TargetLanguageInfo[] = [...INDIAN_LANGUAGES, ...WORLD_LANGUAGES];

export const SOURCE_LANGUAGES: SourceLanguageInfo[] = [
  {
    code: 'en',
    category: 'core',
    labelHi: 'इंग्लिश',
    nativeName: 'English',
    ttsLang: 'en-IN',
    onlineTtsCode: 'en-IN',
    tesseractLang: 'eng',
    scriptFamily: 'latin',
    rtl: false,
    spaceless: false,
    voicePattern: /english/i,
    testPhrase: 'Hello, this is a clear English voice test.',
    offlineHintHi: 'English (India / US)',
  },
  {
    code: 'hi',
    category: 'core',
    labelHi: 'हिंदी',
    nativeName: 'हिन्दी',
    ttsLang: 'hi-IN',
    onlineTtsCode: 'hi',
    tesseractLang: 'hin',
    scriptFamily: 'devanagari',
    rtl: false,
    spaceless: false,
    voicePattern: /hindi|हिन्दी|हिंदी/i,
    testPhrase: 'नमस्ते, यह साफ़ हिंदी आवाज़ की जाँच है।',
    offlineHintHi: 'Hindi (India)',
  },
  {
    code: 'mr',
    category: 'core',
    labelHi: 'मराठी',
    nativeName: 'मराठी',
    ttsLang: 'mr-IN',
    onlineTtsCode: 'mr',
    tesseractLang: 'mar',
    scriptFamily: 'devanagari',
    rtl: false,
    spaceless: false,
    voicePattern: /marathi|मराठी/i,
    testPhrase: 'नमस्कार, ही स्पष्ट मराठी आवाजाची चाचणी आहे.',
    offlineHintHi: 'Marathi (India)',
  },
  {
    code: 'ne',
    category: 'core',
    labelHi: 'नेपाली',
    nativeName: 'नेपाली',
    ttsLang: 'ne-NP',
    onlineTtsCode: 'ne',
    tesseractLang: 'nep',
    scriptFamily: 'devanagari',
    rtl: false,
    spaceless: false,
    voicePattern: /nepali|नेपाली/i,
    testPhrase: 'नमस्ते, यो स्पष्ट नेपाली आवाजको परीक्षण हो।',
    offlineHintHi: 'Nepali (Nepal)',
  },
  {
    code: 'sa',
    category: 'core',
    labelHi: 'संस्कृत',
    nativeName: 'संस्कृतम्',
    ttsLang: 'sa-IN',
    onlineTtsCode: null,
    tesseractLang: 'san',
    scriptFamily: 'devanagari',
    rtl: false,
    spaceless: false,
    voicePattern: /sanskrit|संस्कृत|hindi|हिन्दी|हिंदी/i,
    testPhrase: 'विद्या ददाति विनयम्।',
    offlineHintHi: 'Sanskrit / Hindi (India)',
  },
  {
    code: 'bn',
    category: 'core',
    labelHi: 'बांग्ला',
    nativeName: 'বাংলা',
    ttsLang: 'bn-IN',
    onlineTtsCode: 'bn',
    tesseractLang: 'ben',
    scriptFamily: 'bengali',
    rtl: false,
    spaceless: false,
    voicePattern: /bengali|bangla|বাংলা/i,
    testPhrase: 'নমস্কার, এটি স্পষ্ট বাংলা কণ্ঠস্বরের পরীক্ষা।',
    offlineHintHi: 'Bengali (India)',
  },
  {
    code: 'as',
    category: 'core',
    labelHi: 'असमिया',
    nativeName: 'অসমীয়া',
    ttsLang: 'as-IN',
    onlineTtsCode: null,
    tesseractLang: 'asm',
    scriptFamily: 'bengali',
    rtl: false,
    spaceless: false,
    voicePattern: /assamese|অসমীয়া/i,
    testPhrase: 'নমস্কাৰ, এইটো অসমীয়া কণ্ঠৰ পৰীক্ষা।',
    offlineHintHi: 'Assamese (India)',
  },
  {
    code: 'gu',
    category: 'core',
    labelHi: 'गुजराती',
    nativeName: 'ગુજરાતી',
    ttsLang: 'gu-IN',
    onlineTtsCode: 'gu',
    tesseractLang: 'guj',
    scriptFamily: 'gujarati',
    rtl: false,
    spaceless: false,
    voicePattern: /gujarati|ગુજરાતી/i,
    testPhrase: 'નમસ્તે, આ સ્પષ્ટ ગુજરાતી અવાજની તપાસ છે.',
    offlineHintHi: 'Gujarati (India)',
  },
  {
    code: 'pa',
    category: 'core',
    labelHi: 'पंजाबी',
    nativeName: 'ਪੰਜਾਬੀ',
    ttsLang: 'pa-IN',
    onlineTtsCode: 'pa',
    tesseractLang: 'pan',
    scriptFamily: 'gurmukhi',
    rtl: false,
    spaceless: false,
    voicePattern: /punjabi|ਪੰਜਾਬੀ/i,
    testPhrase: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਇਹ ਸਾਫ਼ ਪੰਜਾਬੀ ਆਵਾਜ਼ ਦੀ ਜਾਂਚ ਹੈ।',
    offlineHintHi: 'Punjabi (India)',
  },
  {
    code: 'or',
    category: 'core',
    labelHi: 'ओडिया',
    nativeName: 'ଓଡ଼ିଆ',
    ttsLang: 'or-IN',
    onlineTtsCode: null,
    tesseractLang: 'ori',
    scriptFamily: 'odia',
    rtl: false,
    spaceless: false,
    voicePattern: /odia|oriya|ଓଡ଼ିଆ/i,
    testPhrase: 'ନମସ୍କାର, ଏହା ଓଡିଆ ସ୍ୱରର ପରୀକ୍ଷା।',
    offlineHintHi: 'Odia (India)',
  },
  {
    code: 'ta',
    category: 'core',
    labelHi: 'तमिल',
    nativeName: 'தமிழ்',
    ttsLang: 'ta-IN',
    onlineTtsCode: 'ta',
    tesseractLang: 'tam',
    scriptFamily: 'tamil',
    rtl: false,
    spaceless: false,
    voicePattern: /tamil|தமிழ்/i,
    testPhrase: 'வணக்கம், இது தெளிவான தமிழ் குரல் சோதனை.',
    offlineHintHi: 'Tamil (India)',
  },
  {
    code: 'te',
    category: 'core',
    labelHi: 'तेलुगु',
    nativeName: 'తెలుగు',
    ttsLang: 'te-IN',
    onlineTtsCode: 'te',
    tesseractLang: 'tel',
    scriptFamily: 'telugu',
    rtl: false,
    spaceless: false,
    voicePattern: /telugu|తెలుగు/i,
    testPhrase: 'నమస్కారం, ఇది స్పష్టమైన తెలుగు స్వర పరీక్ష.',
    offlineHintHi: 'Telugu (India)',
  },
  {
    code: 'kn',
    category: 'core',
    labelHi: 'कन्नड़',
    nativeName: 'ಕನ್ನಡ',
    ttsLang: 'kn-IN',
    onlineTtsCode: 'kn',
    tesseractLang: 'kan',
    scriptFamily: 'kannada',
    rtl: false,
    spaceless: false,
    voicePattern: /kannada|ಕನ್ನಡ/i,
    testPhrase: 'ನಮಸ್ಕಾರ, ಇದು ಸ್ಪಷ್ಟ ಕನ್ನಡ ಧ್ವನಿ ಪರೀಕ್ಷೆ.',
    offlineHintHi: 'Kannada (India)',
  },
  {
    code: 'ml',
    category: 'core',
    labelHi: 'मलयालम',
    nativeName: 'മലയാളം',
    ttsLang: 'ml-IN',
    onlineTtsCode: 'ml',
    tesseractLang: 'mal',
    scriptFamily: 'malayalam',
    rtl: false,
    spaceless: false,
    voicePattern: /malayalam|മലയാളം/i,
    testPhrase: 'നമസ്കാരം, ഇത് വ്യക്തമായ മലയാളം ശബ്ദ പരിശോധനയാണ്.',
    offlineHintHi: 'Malayalam (India)',
  },
  {
    code: 'ur',
    category: 'core',
    labelHi: 'उर्दू',
    nativeName: 'اردو',
    ttsLang: 'ur-IN',
    onlineTtsCode: 'ur',
    tesseractLang: 'urd',
    scriptFamily: 'arabic',
    rtl: true,
    spaceless: false,
    voicePattern: /urdu|اردو/i,
    testPhrase: 'سلام، یہ صاف اردو آواز کی جانچ ہے۔',
    offlineHintHi: 'Urdu (India)',
  },
  {
    code: 'zh-TW',
    category: 'world',
    labelHi: 'पारंपरिक चीनी',
    nativeName: '繁體中文',
    ttsLang: 'zh-TW',
    onlineTtsCode: 'zh-TW',
    tesseractLang: 'chi_tra',
    scriptFamily: 'han',
    rtl: false,
    spaceless: true,
    voicePattern: /chinese|taiwan|hong kong|cantonese|繁體|中文/i,
    testPhrase: '你好，這是一個清晰的語音測試。',
    offlineHintHi: 'Chinese (Taiwan / Traditional)',
  },
  ...WORLD_LANGUAGES.map((w) => ({
    code: w.code as SourceLangCode,
    category: 'world' as const,
    labelHi: w.labelHi,
    nativeName: w.nativeName,
    ttsLang: w.ttsLang,
    onlineTtsCode: w.onlineTtsCode,
    tesseractLang:
      w.code === 'es'
        ? 'spa'
        : w.code === 'fr'
          ? 'fra'
          : w.code === 'de'
            ? 'deu'
            : w.code === 'pt'
              ? 'por'
              : w.code === 'ru'
                ? 'rus'
                : w.code === 'ar'
                  ? 'ara'
                  : w.code === 'tr'
                    ? 'tur'
                    : w.code === 'it'
                      ? 'ita'
                      : w.code === 'zh-CN'
                        ? 'chi_sim'
                        : w.code === 'ja'
                          ? 'jpn'
                          : w.code === 'ko'
                            ? 'kor'
                            : w.code === 'id'
                              ? 'ind'
                              : w.code === 'vi'
                                ? 'vie'
                                : w.code === 'th'
                                  ? 'tha'
                                  : 'fas',
    scriptFamily: (
      w.code === 'ru'
        ? 'cyrillic'
        : w.code === 'ar' || w.code === 'fa'
          ? 'arabic'
          : w.code === 'zh-CN'
            ? 'han'
            : w.code === 'ja'
              ? 'japanese'
              : w.code === 'ko'
                ? 'korean'
                : w.code === 'th'
                  ? 'thai'
                  : 'latin'
    ) as ScriptFamily,
    rtl: w.rtl,
    spaceless: w.code === 'zh-CN' || w.code === 'ja' || w.code === 'th',
    voicePattern: w.voicePattern,
    testPhrase: w.testPhrase,
    offlineHintHi: w.offlineHintHi,
  })),
];

const LANG_STORAGE_KEY = 'padhoguide_target_lang_v1';
const SOURCE_LANG_STORAGE_KEY = 'padhoguide_source_lang_v1';

export function getTargetLanguage(code: TargetLangCode): TargetLanguageInfo {
  return ALL_LANGUAGES.find((l) => l.code === code) || INDIAN_LANGUAGES[0];
}

export function getSourceLanguage(code: SourceLangCode): SourceLanguageInfo {
  return SOURCE_LANGUAGES.find((l) => l.code === code) || SOURCE_LANGUAGES[0];
}

export function isValidTargetLang(value: string | null | undefined): value is TargetLangCode {
  return Boolean(value && ALL_LANGUAGES.some((l) => l.code === value));
}

export function isValidSourceLang(value: string | null | undefined): value is SourceLangCode {
  return Boolean(value && SOURCE_LANGUAGES.some((l) => l.code === value));
}

export function loadSavedTargetLang(): TargetLangCode {
  if (typeof window === 'undefined') return 'hi';
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (isValidTargetLang(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'hi';
}

export function saveTargetLang(code: TargetLangCode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, code);
  } catch {
    // ignore storage errors
  }
}

export function loadSavedSourceLang(): SourceLangSelection {
  if (typeof window === 'undefined') return 'auto';
  try {
    const saved = localStorage.getItem(SOURCE_LANG_STORAGE_KEY);
    if (saved === 'auto' || isValidSourceLang(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function saveSourceLang(code: SourceLangSelection): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOURCE_LANG_STORAGE_KEY, code);
  } catch {
    // ignore storage errors
  }
}

export function matchesLanguageScript(text: string, code: TargetLangCode): boolean {
  const info = getTargetLanguage(code);
  if (info.isLatinScript) {
    // Ensure Latin-script world languages never accept leaked Indic/CJK/Hangul/Kana/Thai/Arabic/Cyrillic text
    if (/[\u0900-\u0DFF\u0600-\u06FF\u0400-\u04FF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u1100-\u11FF]/.test(text)) {
      return false;
    }
  }
  return info.scriptRegex.test(text);
}

export function isTargetLanguageVoice(v: SpeechSynthesisVoice, code: TargetLangCode): boolean {
  const info = getTargetLanguage(code);
  const lang = v.lang.toLowerCase().replace('_', '-');
  const prefix = code.toLowerCase();
  if (code === 'zh-CN') {
    if (lang === 'zh' || lang.startsWith('zh-cn') || lang.startsWith('zh-hans') || lang.startsWith('cmn')) {
      return true;
    }
    return !lang.startsWith('en') && info.voicePattern.test(v.name);
  }
  if (lang === prefix || lang.startsWith(`${prefix}-`)) {
    return true;
  }
  if (code === 'hi' && (lang === 'hin' || lang.startsWith('hin-'))) return true;
  if (code === 'or' && (lang === 'ori' || lang.startsWith('ori-'))) return true;
  if (code === 'sa' && (lang === 'san' || lang.startsWith('san-'))) return true;
  return !lang.startsWith('en') && info.voicePattern.test(v.name);
}

export function isSourceLanguageVoice(v: SpeechSynthesisVoice, code: SourceLangCode): boolean {
  if (code === 'en') {
    return v.lang.toLowerCase().startsWith('en');
  }
  if (code === 'zh-TW') {
    const lang = v.lang.toLowerCase().replace('_', '-');
    if (
      lang.startsWith('zh-tw') ||
      lang.startsWith('zh-hant') ||
      lang.startsWith('zh-hk') ||
      lang.startsWith('zh-mo') ||
      lang === 'zh'
    ) {
      return true;
    }
    return !lang.startsWith('en') && /chinese|taiwan|hong kong|中文|繁體/i.test(v.name);
  }
  if (code === 'sa') {
    const lang = v.lang.toLowerCase().replace('_', '-');
    if (lang === 'sa' || lang.startsWith('sa-') || lang === 'san' || lang.startsWith('san-')) {
      return true;
    }
    // Allow Devanagari Hindi voice as fallback only for reading Sanskrit script aloud
    return lang === 'hi' || lang.startsWith('hi-') || lang === 'hin' || /sanskrit|संस्कृत/i.test(v.name);
  }
  return isTargetLanguageVoice(v, code);
}
