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
 * Detects dominant script family of extracted or pasted text (zero network required).
 */
export function detectScriptFamilyFromText(text: string): ScriptFamily {
  if (!text || !text.trim()) return 'latin';
  const counts: Record<ScriptFamily, number> = {
    devanagari: (text.match(/[\u0900-\u097F]/g) || []).length,
    arabic: (text.match(/[\u0600-\u06FF]/g) || []).length,
    cyrillic: (text.match(/[\u0400-\u04FF]/g) || []).length,
    japanese: (text.match(/[\u3040-\u30FF]/g) || []).length,
    han: (text.match(/[\u4E00-\u9FFF]/g) || []).length,
    korean: (text.match(/[\uAC00-\uD7AF\u1100-\u11FF]/g) || []).length,
    thai: (text.match(/[\u0E00-\u0E7F]/g) || []).length,
    latin: (text.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g) || []).length,
  };

  // Japanese mixes Hiragana/Katakana + Kanji (Han); even a couple of Kana prove Japanese
  if (counts.japanese >= 2 && counts.japanese + counts.han >= counts.latin) {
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

const LATIN_STOPWORDS: Record<
  'en' | 'es' | 'fr' | 'de' | 'pt' | 'it' | 'tr' | 'id' | 'vi',
  Set<string>
> = {
  en: new Set([
    'the', 'and', 'of', 'to', 'in', 'is', 'was', 'for', 'with', 'that', 'this',
    'it', 'he', 'she', 'they', 'are', 'were', 'from', 'have', 'not', 'but',
    'one', 'once', 'upon', 'time', 'his', 'her', 'their', 'what', 'when', 'where',
    'very', 'there', 'saw', 'could', 'would', 'should', 'into', 'about', 'after',
  ]),
  es: new Set([
    'el', 'la', 'los', 'las', 'de', 'del', 'que', 'en', 'un', 'una', 'unos',
    'por', 'para', 'con', 'no', 'es', 'son', 'fue', 'está', 'están', 'como',
    'pero', 'su', 'sus', 'muy', 'más', 'también', 'este', 'esta', 'hola', 'agua',
    'cuervo', 'vio', 'sediento', 'todo', 'todos', 'sobre', 'porque', 'cuando',
  ]),
  fr: new Set([
    'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'est', 'sont',
    'dans', 'en', 'pour', 'pas', 'que', 'qui', 'avec', 'sur', 'mais', 'ce',
    'cette', 'ces', 'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'bonjour',
    'merci', 'très', 'plus', 'aussi', 'être', 'avoir', 'tout', 'eau', 'comment',
  ]),
  de: new Set([
    'der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'einen', 'einem', 'nicht',
    'zu', 'in', 'von', 'mit', 'für', 'auf', 'sich', 'den', 'dem', 'des', 'als',
    'auch', 'aber', 'wie', 'ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'war',
    'sind', 'wird', 'haben', 'hallo', 'danke', 'sehr', 'wasser', 'über', 'oder',
  ]),
  pt: new Set([
    'o', 'a', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'que', 'em', 'no',
    'na', 'um', 'uma', 'para', 'com', 'não', 'é', 'são', 'foi', 'como', 'mas',
    'por', 'mais', 'muito', 'seu', 'sua', 'está', 'você', 'ele', 'ela', 'olá',
    'obrigado', 'água', 'também', 'quando', 'sobre', 'este', 'esta', 'tudo',
  ]),
  it: new Set([
    'il', 'lo', 'la', 'gli', 'le', 'di', 'del', 'della', 'che', 'in', 'un',
    'una', 'per', 'con', 'non', 'è', 'sono', 'era', 'come', 'ma', 'suo', 'sua',
    'molto', 'più', 'anche', 'ciao', 'grazie', 'acqua', 'questo', 'questa',
    'tutto', 'nel', 'nella', 'degli', 'delle', 'al', 'alla', 'essere', 'avere',
  ]),
  tr: new Set([
    've', 'bir', 'bu', 'da', 'de', 'için', 'ile', 'ama', 'çok', 'var', 'yok',
    'gibi', 'olarak', 'daha', 'ne', 'ben', 'sen', 'biz', 'siz', 'onlar', 'gün',
    'merhaba', 'teşekkür', 'evet', 'hayır', 'su', 'kadar', 'sonra', 'önce',
  ]),
  id: new Set([
    'dan', 'yang', 'di', 'ke', 'dari', 'ini', 'itu', 'untuk', 'dengan', 'tidak',
    'adalah', 'pada', 'saya', 'kamu', 'dia', 'kami', 'kita', 'mereka', 'juga',
    'bisa', 'ada', 'akan', 'sudah', 'halo', 'terima', 'kasih', 'air', 'tetapi',
    'sangat', 'atau', 'dalam', 'karena', 'sebagai', 'oleh',
  ]),
  vi: new Set([
    'và', 'là', 'của', 'có', 'trong', 'cho', 'không', 'một', 'này', 'với',
    'được', 'các', 'những', 'người', 'tôi', 'bạn', 'anh', 'chị', 'rất', 'đã',
    'sẽ', 'khi', 'nhưng', 'về', 'xin', 'chào', 'cảm', 'ơn', 'nước', 'nhiều',
  ]),
};

const DEVANAGARI_STOPWORDS: Record<'hi' | 'mr' | 'ne' | 'sa', Set<string>> = {
  hi: new Set([
    'है', 'हैं', 'था', 'थी', 'थे', 'होगा', 'का', 'की', 'के', 'में', 'को', 'से',
    'पर', 'और', 'नहीं', 'यह', 'वह', 'इस', 'उस', 'हम', 'आप', 'तुम', 'मैं', 'ने',
    'कि', 'भी', 'तो', 'ही', 'कर', 'करता', 'करते', 'करती', 'एक', 'अपने', 'लिए', 'साथ',
  ]),
  mr: new Set([
    'आहे', 'आहेत', 'होता', 'होती', 'होते', 'आणि', 'नाही', 'तुम्ही', 'आम्ही', 'मी',
    'माझे', 'माझी', 'माझा', 'त्याने', 'तिने', 'हे', 'ते', 'हा', 'ती', 'किंवा', 'पण',
    'कसे', 'काही', 'सर्व', 'मध्ये', 'कडे', 'वर', 'सोबत', 'करा', 'करतात', 'असते',
  ]),
  ne: new Set([
    'छ', 'छन्', 'छैन', 'थियो', 'थिए', 'हो', 'होइन', 'र', 'को', 'का', 'की',
    'ले', 'लाई', 'बाट', 'यो', 'त्यो', 'यी', 'ती', 'म', 'तिमी', 'तपाईं', 'हामी', 'उनी',
    'गर्नु', 'गरे', 'गर्छ', 'गर्छन्', 'भएको', 'भने', 'तर', 'पनि', 'अनि', 'धेरै', 'सबै',
  ]),
  sa: new Set([
    'अस्ति', 'सन्ति', 'भवति', 'भवन्ति', 'इति', 'एव', 'तथा', 'यथा', 'च', 'न', 'वा',
    'नमो', 'नमः', 'अहम्', 'त्वम्', 'सः', 'सा', 'तत्', 'एतत्', 'विद्या', 'धर्मः', 'गुरुः',
    'किम्', 'कथम्', 'कुत्र', 'यदा', 'तदा', 'यदि', 'तर्हि', 'अत्र', 'तत्र', 'सर्वत्र',
    'ॐ', 'अथ', 'स्वाहा', 'शान्तिः', 'शांतिः', 'त्वमेव', 'सद्गमय', 'तमसो', 'ज्योतिर्गमय',
    'असतो', 'फलेषु', 'कदाचन', 'कर्मण्येवाधिकारस्ते', 'वक्रतुण्ड', 'वक्रतुंड', 'महाकाय',
    'सूर्यकोटि', 'समप्रभ', 'निर्विघ्नं', 'कुरु', 'सर्वकार्येषु', 'सर्वदा', 'यस्य', 'तस्य',
    'तस्मै', 'तस्मात्', 'मम', 'तव', 'सदा', 'सर्वम्', 'परम्', 'ब्रह्म', 'अपि', 'तु',
    'वै', 'चेत्', 'प्रणमामि', 'नमामि', 'तत्सवितुर्वरेण्यं', 'भर्गो', 'देवस्य', 'धीमहि',
    'धियो', 'नः', 'प्रचोदयात्', 'शरणं', 'प्रपद्ये', 'सत्यम्', 'शिवम्', 'सुन्दरम्',
    'मङ्गलम्', 'मंगलम्', 'आत्मनः', 'बन्धुः', 'द्रविणम्', 'विष्णुः', 'शिवः',
    'गुरुर्ब्रह्मा', 'गुरुर्विष्णुः', 'गुरुर्देवो', 'महेश्वरः', 'भूर्भुवः', 'स्वः',
  ]),
};

const NEPALI_STRONG_MARKERS = new Set([
  'छ', 'छन्', 'छैन', 'थियो', 'थिए', 'होइन', 'लाई', 'बाट',
  'गर्नु', 'गरे', 'गर्छ', 'गर्छन्', 'भएको', 'पनि', 'अनि', 'धेरै', 'सबै', 'तपाईं', 'हामी',
]);

function detectDevanagariLang(clean: string): DetectionResult {
  const scores: Record<'hi' | 'mr' | 'ne' | 'sa', number> = { hi: 0, mr: 0, ne: 0, sa: 0 };

  // Strong script-specific indicators
  const marathiLa = (clean.match(/ळ/g) || []).length;
  scores.mr += marathiLa * 5;

  const omOrDoubleDanda = (clean.match(/[ॐ॥]/g) || []).length;
  scores.sa += omOrDoubleDanda * 6;

  const visargaHits = (clean.match(/ः/g) || []).length;
  if (visargaHits >= 1) scores.sa += visargaHits * 2.5;

  // Classic Sanskrit final halant word endings (अहम्, विनयम्, तत्, कस्मात्, फलम्)
  const sanskritFinalHalant = (clean.match(/[क-ह]्(?:\s|[।॥,.!?]|$)/g) || []).length;
  scores.sa += sanskritFinalHalant * 3.5;

  // Tokenize on whitespace and punctuation (Unicode-safe for Devanagari combining marks)
  const tokens = clean
    .split(/[\s।॥,.;:!?'"()[\]{}\-–—]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  let hiHits = 0;
  let mrHits = 0;
  let neStrongHits = 0;
  let maTokens = 0;

  for (const tok of tokens) {
    if (tok === 'मा') maTokens += 1;
    if (DEVANAGARI_STOPWORDS.hi.has(tok)) {
      scores.hi += 2.5;
      hiHits += 1;
    }
    if (DEVANAGARI_STOPWORDS.mr.has(tok)) {
      scores.mr += 3;
      mrHits += 1;
    }
    if (DEVANAGARI_STOPWORDS.ne.has(tok)) {
      scores.ne += 3;
      if (NEPALI_STRONG_MARKERS.has(tok)) neStrongHits += 1;
    }
    if (DEVANAGARI_STOPWORDS.sa.has(tok)) {
      scores.sa += 3;
    }
  }

  // 'मा' means "in" in Nepali and "do not" in Sanskrit shlokas.
  if (maTokens > 0) {
    if (neStrongHits > 0) {
      scores.ne += maTokens * 3;
    } else if (hiHits === 0 && mrHits === 0) {
      scores.sa += maTokens * 2;
    }
  }

  // When zero modern Hindi/Marathi/Nepali grammar markers exist, classical Sanskrit
  // anusvara word endings and heavy conjuncts strongly distinguish shlokas.
  if (hiHits === 0 && mrHits === 0 && neStrongHits === 0) {
    const anusvaraEndings = (clean.match(/[क-ह][ा-ौ]?ं(?:\s|[।॥,.!?]|$)/g) || []).length;
    const conjunctHits = (
      clean.match(/ष|ण[्ढडट]|द्य|द्व|ण्य|र्य|र्त|र्व|र्ध|र्म|र्ह|स्व|त्व|स्तु|स्ते|त्स|ज्ञ|क्ष|श्र/g) ||
      []
    ).length;
    scores.sa += anusvaraEndings * 2 + conjunctHits * 0.9;
  }

  const langs: Array<'hi' | 'mr' | 'ne' | 'sa'> = ['hi', 'mr', 'ne', 'sa'];
  const sorted = langs.sort((a, b) => scores[b] - scores[a]);
  const top = sorted[0];
  const topScore = scores[top];
  const runnerUp = scores[sorted[1]];

  if (topScore === 0) {
    return { lang: 'hi', confidence: 'low', script: 'devanagari' };
  }
  return {
    lang: top,
    confidence: topScore >= 5 && topScore - runnerUp >= 2 ? 'high' : 'medium',
    script: 'devanagari',
  };
}

/**
 * Auto-overrides the selected source language ONLY when the text clearly belongs to a
 * different script (e.g. Devanagari Sanskrit pasted while default 'en' is selected) or is
 * unmistakably Sanskrit pasted while Hindi is selected.
 * Never overrides normal English/Latin text so English -> Hindi stays the default.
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

  if (currentSelection === 'hi' && detectedScript === 'devanagari') {
    const det = detectLanguageFromText(clean);
    if (det.lang === 'sa') {
      if (det.confidence === 'high') return 'sa';
      const tokens = clean
        .split(/[\s।॥,.;:!?'"()[\]{}\-–—]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const hasHindiStopword = tokens.some((tok) => DEVANAGARI_STOPWORDS.hi.has(tok));
      if (!hasHindiStopword) return 'sa';
    }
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
    return { lang: 'zh-CN', confidence: 'medium', script };
  }
  if (script === 'korean') {
    return { lang: 'ko', confidence: 'high', script };
  }
  if (script === 'thai') {
    return { lang: 'th', confidence: 'high', script };
  }
  if (script === 'arabic') {
    // Persian-only letters: پ چ ژ گ ک ی
    const faHits = (clean.match(/[پچژگکی]/g) || []).length;
    const arHits = (clean.match(/[ةضصظثذئك]/g) || []).length;
    if (faHits >= 1 && faHits >= arHits) {
      return { lang: 'fa', confidence: faHits >= 2 ? 'high' : 'medium', script };
    }
    return { lang: 'ar', confidence: 'high', script };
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

  // Unique / strongly diagnostic characters
  if (/[ăđơưệộậắằẳẵấầẩẫếềểễốồổỗớờởỡứừửữ]/i.test(lower)) scores.vi += 12;
  if (/[ğşışİ]/i.test(clean)) scores.tr += 10;
  if (/[ß]/i.test(clean)) scores.de += 10;
  if (/[äöü]/i.test(lower)) scores.de += 6;
  if (/[ñ¿¡]/i.test(lower)) scores.es += 10;
  if (/[ãõ]/i.test(lower)) scores.pt += 10;
  if (/[œæêè]/i.test(lower)) scores.fr += 5;
  if (/[ç]/i.test(lower)) {
    scores.fr += 3;
    scores.pt += 3;
    scores.tr += 4;
  }
  if (/[àìòù]/i.test(lower)) scores.it += 2.5;
  if (/[áéíóú]/i.test(lower)) {
    scores.es += 1.5;
    scores.pt += 1.5;
  }

  // Tokenize words preserving Latin diacritics
  const words = lower.match(/[a-z\u00C0-\u024F\u1E00-\u1EFF]+/g) || [];
  for (const w of words) {
    for (const lang of Object.keys(LATIN_STOPWORDS) as Array<keyof typeof LATIN_STOPWORDS>) {
      if (LATIN_STOPWORDS[lang].has(w)) {
        scores[lang] += w.length >= 4 ? 2.5 : 1.5;
      }
    }
  }

  // Strong bias toward English when zero non-English diacritics/hits appear (prevents random short-word flips)
  const sorted = (Object.keys(scores) as Array<keyof typeof scores>).sort(
    (a, b) => scores[b] - scores[a]
  );
  const topLang = sorted[0];
  const topScore = scores[topLang];
  const runnerUp = scores[sorted[1]];

  if (topScore === 0) {
    return { lang: 'en', confidence: 'low', script: 'latin' };
  }
  if (topLang === 'en' || topScore - runnerUp >= 3) {
    return { lang: topLang, confidence: topScore >= 4 ? 'high' : 'medium', script: 'latin' };
  }
  return { lang: topLang, confidence: 'medium', script: 'latin' };
}

/**
 * Optional keyless online language confirmation using Google GTX `sl=auto`.
 * Returns null if offline, rate-limited, or detected code is outside our 17 source languages.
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
    const mapped =
      rawCode === 'zh-TW' || rawCode === 'zh-Hant' || rawCode === 'zh-HK'
        ? 'zh-TW'
        : rawCode === 'zh' || rawCode === 'zh-Hans' || rawCode === 'zh-CN'
          ? 'zh-CN'
          : rawCode;
    if (isValidSourceLang(mapped)) {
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
