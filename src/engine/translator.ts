import { IRREGULAR_FORMS, LEXICON, LexiconEntry, PHRASE_MAP, PhraseEntry } from './lexicon';
import { getCachedOnlineWordHindi } from './onlineTranslate';
import { normalizeSourceLookupWord, sourceWordToDevanagari } from './foreignPhonetics';
import { wordToDevanagari } from './phonetics';

export interface WordToken {
  raw: string;
  clean: string;
  pron: string;
  hindi: string;
  foundInDict: boolean;
}

export interface TranslatedLine {
  id: string;
  english: string;
  pronunciation: string;
  hindi: string;
  words: WordToken[];
}

interface ResolvedWord {
  clean: string;
  base: string;
  entry?: LexiconEntry;
  tense: 'base' | 'past' | 'pp' | 'ing' | 's' | 'pl' | 'comp';
  hindi: string;
  pron: string;
  foundInDict?: boolean;
  isPhrase?: boolean;
  phraseHi?: string;
  phraseRole?: PhraseEntry['role'];
  phrasePastHi?: string;
}

const CONTRACTION_EXPANSIONS: Record<string, string> = {
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "can't": 'cannot',
  "cannot": 'can not',
  "couldn't": 'could not',
  "won't": 'will not',
  "wouldn't": 'would not',
  "shouldn't": 'should not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "hasn't": 'has not',
  "hadn't": 'had not',
  "i'm": 'i am',
  "it's": 'it is',
  "that's": 'that is',
  "there's": 'there is',
  "he's": 'he is',
  "she's": 'she is',
  "we're": 'we are',
  "they're": 'they are',
  "you're": 'you are',
  "i'll": 'i will',
  "we'll": 'we will',
  "they'll": 'they will',
  "he'll": 'he will',
  "she'll": 'she will',
  "i've": 'i have',
  "we've": 'we have',
  "they've": 'they have',
  "let's": 'let us',
};

const FEMININE_HI_NOUNS = new Set([
  'किताब', 'कहानी', 'कविता', 'भाषा', 'कक्षा', 'सड़क', 'गली', 'परछाई', 'परछाइयाँ',
  'रोशनी', 'चोंच', 'तली', 'आदत', 'आदतें', 'वस्तु', 'वस्तुएँ', 'सतह', 'किरण', 'किरणें',
  'रेखा', 'हवा', 'वायु', 'बारिश', 'पृथ्वी', 'दुनिया', 'आँख', 'आँखें', 'आवाज़', 'सुबह',
  'शाम', 'रात', 'ज़मीन', 'मिट्टी', 'नदी', 'झील', 'जड़', 'खुशी', 'सफलता', 'मदद',
  'ज़रूरत', 'समस्या', 'परीक्षा', 'कॉपी', 'कलम', 'पेंसिल', 'मेज़', 'कुर्सी', 'दीवार',
  'खिड़की', 'छत', 'मछली', 'बिल्ली', 'गाय', 'लड़की', 'माँ', 'बहन', 'बेटी', 'रानी',
  'चीज़', 'चीज़ें', 'शक्ति', 'गति', 'शांति', 'आज़ादी', 'समानता', 'गलती', 'सच्चाई',
  'सुरक्षा', 'जानकारी', 'घटना', 'योजना', 'प्रकृति', 'छाया', 'तितली', 'मधुमक्खी',
  'धूप', 'धूल', 'ऊर्जा', 'प्रक्रिया', 'तस्वीर', 'घंटी', 'गर्मी', 'सर्दी', 'रोटी', 'सब्ज़ी',
]);

const PLURAL_HI_NOUNS = new Set([
  'परछाइयाँ', 'आदतें', 'वस्तुएँ', 'किरणें', 'आँखें', 'चीज़ें', 'सब्ज़ियाँ', 'लोग',
  'माता-पिता', 'कपड़े', 'बच्चे', 'पेड़-पौधे', 'पक्षी', 'कंकड़',
]);

const MASC_AA_ADJECTIVES = new Set([
  'बड़ा', 'छोटा', 'लंबा', 'ऊँचा', 'नीचा', 'गहरा', 'चौड़ा', 'नया', 'पुराना', 'अच्छा',
  'बुरा', 'सूखा', 'गीला', 'ठंडा', 'गंदा', 'सीधा', 'टेढ़ा', 'पूरा', 'सारा', 'अकेला',
  'अँधेरा', 'थोड़ा', 'प्यासा', 'भूखा', 'मीठा', 'ताज़ा', 'पहला', 'दूसरा', 'तीसरा',
  'अगला', 'थका', 'भरा', 'बना', 'खड़ा', 'मेरा', 'तेरा', 'तुम्हारा', 'हमारा',
  'उसका', 'इसका', 'उनका', 'किसका', 'अपना', 'कितना', 'इतना', 'जितना', 'कौन-सा', 'ऐसा',
]);

const MASC_AA_WORDS = new Set([
  ...MASC_AA_ADJECTIVES,
  'घड़ा', 'बगीचा', 'कमरा', 'रास्ता', 'लड़का', 'बच्चा', 'पौधा', 'मटका',
  'दरवाज़ा', 'कपड़ा', 'पन्ना', 'टुकड़ा', 'डिब्बा', 'तारा', 'कौआ', 'कुत्ता', 'घोड़ा',
  'चेहरा', 'बस्ता',
]);

const INTRANSITIVE_VERBS = new Set([
  'be', 'go', 'come', 'fly', 'sit', 'stand', 'walk', 'run', 'jump', 'swim',
  'fall', 'rise', 'shine', 'grow', 'sleep', 'wake', 'stay', 'live', 'arrive',
  'reach', 'return', 'cry', 'laugh', 'smile', 'become', 'appear', 'seem',
  'happen', 'occur', 'exist', 'flow', 'burn', 'freeze', 'melt', 'pass',
  'turn', 'move', 'fail', 'succeed', 'look', 'travel', 'depend', 'agree',
  'increase', 'decrease', 'enter', 'exit', 'join', 'reflect',
]);

const INTRANSITIVE_PHRASES = new Set([
  'wake up', 'woke up', 'get up', 'got up', 'sit down', 'stand up',
  'come in', 'go out', 'grow up', 'grew up', 'flew away', 'fly away',
  'went away', 'go away', 'came back', 'come back', 'looked inside', 'look inside',
  'rose to the top', 'pass through',
]);

function toObliquePhrase(phrase: string): string {
  return phrase
    .split(/\s+/)
    .map((w) => {
      if (!MASC_AA_WORDS.has(w)) return w;
      if (w.endsWith('ा')) return `${w.slice(0, -1)}े`;
      if (w.endsWith('आ')) return `${w.slice(0, -1)}ए`;
      return w;
    })
    .join(' ');
}

function toFeminineWord(w: string): string {
  if (!MASC_AA_WORDS.has(w)) return w;
  if (w.endsWith('ा')) return `${w.slice(0, -1)}ी`;
  if (w.endsWith('आ')) return `${w.slice(0, -1)}ई`;
  return w;
}

function toPluralMasculineWord(w: string): string {
  if (!MASC_AA_WORDS.has(w)) return w;
  if (w.endsWith('ा')) return `${w.slice(0, -1)}े`;
  if (w.endsWith('आ')) return `${w.slice(0, -1)}ए`;
  return w;
}

const INVARIANT_ADJ = new Set([
  'बहुत', 'एक', 'हर', 'कुछ', 'अंग्रेज़ी', 'शांत', 'साफ़', 'प्राकृतिक', 'मुख्य',
  'अपारदर्शी', 'पारदर्शी', 'चतुर', 'खुश', 'स्वस्थ', 'सुंदर', 'ताज़ा', 'नया', 'अलग',
]);

function applyNounModifiersAgreement(tokens: string[]): string[] {
  const out = [...tokens];
  for (let idx = out.length - 1; idx >= 1; idx--) {
    const noun = out[idx];
    const isFem = FEMININE_HI_NOUNS.has(noun);
    const isPl = PLURAL_HI_NOUNS.has(noun);
    if (!isFem && !isPl) continue;

    // Walk backwards across immediate modifiers (determiners/adjectives + invariant adjectives)
    let m = idx - 1;
    while (m >= 0) {
      const mod = out[m];
      if (MASC_AA_WORDS.has(mod)) {
        out[m] = isFem ? toFeminineWord(mod) : toPluralMasculineWord(mod);
        m--;
      } else if (INVARIANT_ADJ.has(mod)) {
        m--;
      } else {
        break;
      }
    }
  }
  return out;
}

const CONTRACTION_HINDI_MAP: Record<string, string> = {
  "don't": 'नहीं करना',
  "doesn't": 'नहीं करता',
  "didn't": 'नहीं किया',
  "can't": 'नहीं सकना',
  cannot: 'नहीं सकना',
  "couldn't": 'नहीं सका',
  "won't": 'नहीं करेगा',
  "wouldn't": 'नहीं करता',
  "shouldn't": 'नहीं चाहिए',
  "isn't": 'नहीं है',
  "aren't": 'नहीं हैं',
  "wasn't": 'नहीं था',
  "weren't": 'नहीं थे',
  "haven't": 'नहीं है',
  "hasn't": 'नहीं है',
  "hadn't": 'नहीं था',
  "i'm": 'मैं हूँ',
  "it's": 'यह है',
  "that's": 'वह है',
  "there's": 'वहाँ है',
  "he's": 'वह है',
  "she's": 'वह है',
  "we're": 'हम हैं',
  "they're": 'वे हैं',
  "you're": 'तुम हो',
  "i'll": 'मैं करूँगा',
  "we'll": 'हम करेंगे',
  "they'll": 'वे करेंगे',
  "he'll": 'वह करेगा',
  "she'll": 'वह करेगी',
  "you'll": 'तुम करोगे',
  "it'll": 'यह होगा',
  "i've": 'मैंने / मेरे पास',
  "we've": 'हमने / हमारे पास',
  "they've": 'उन्होंने / उनके पास',
  "you've": 'तुमने',
  "let's": 'चलो',
  "what's": 'क्या है',
  "who's": 'कौन है',
  "where's": 'कहाँ है',
  "o'clock": 'बजे',
};

function resolveCoreAndSuffix(clean: string, pron: string): ResolvedWord | null {
  if (LEXICON[clean]) {
    return {
      clean,
      base: clean,
      entry: LEXICON[clean],
      tense: 'base',
      hindi: LEXICON[clean].hi,
      pron: LEXICON[clean].pron,
      foundInDict: true,
    };
  }

  const irr = IRREGULAR_FORMS[clean];
  if (irr && (LEXICON[irr.base] || irr.hi)) {
    const entry = LEXICON[irr.base];
    let hi = irr.hi || entry?.hi || clean;
    if (!irr.hi && irr.tense === 'past' && entry?.pastHi) hi = entry.pastHi;
    return {
      clean,
      base: irr.base,
      entry: entry
        ? { ...entry, hi: irr.hi || entry.hi, pron: irr.pron || entry.pron }
        : { hi, pron: irr.pron || pron, pos: irr.tense === 'pl' ? 'n' : irr.tense === 'comp' ? 'adj' : 'v' },
      tense: irr.tense,
      hindi: hi,
      pron: irr.pron || pron,
      foundInDict: true,
    };
  }

  if (clean.endsWith('ies') && clean.length > 4) {
    const stem = clean.slice(0, -3) + 'y';
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: LEXICON[stem],
        tense: LEXICON[stem].pos === 'v' ? 's' : 'pl',
        hindi: LEXICON[stem].hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ves') && clean.length > 4) {
    const stemF = clean.slice(0, -3) + 'f';
    const stemFe = clean.slice(0, -3) + 'fe';
    const match = [stemF, stemFe].find((s) => LEXICON[s]);
    if (match) {
      return {
        clean,
        base: match,
        entry: LEXICON[match],
        tense: 'pl',
        hindi: LEXICON[match].hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('es') && clean.length > 3) {
    const stem = clean.slice(0, -2);
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: LEXICON[stem],
        tense: LEXICON[stem].pos === 'v' ? 's' : 'pl',
        hindi: LEXICON[stem].hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 3) {
    const stem = clean.slice(0, -1);
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: LEXICON[stem],
        tense: LEXICON[stem].pos === 'v' ? 's' : 'pl',
        hindi: LEXICON[stem].hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ied') && clean.length > 4) {
    const stem = clean.slice(0, -3) + 'y';
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: LEXICON[stem],
        tense: 'past',
        hindi: LEXICON[stem].pastHi || LEXICON[stem].hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ed') && clean.length > 4) {
    const s1 = clean.slice(0, -2);
    const s2 = clean.slice(0, -1);
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match) {
      return {
        clean,
        base: match,
        entry: LEXICON[match],
        tense: 'past',
        hindi: LEXICON[match].pastHi || LEXICON[match].hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ying') && clean.length > 4) {
    const stem = clean.slice(0, -4) + 'ie';
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: LEXICON[stem],
        tense: 'ing',
        hindi: LEXICON[stem].hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ing') && clean.length >= 5) {
    const s1 = clean.slice(0, -3);
    const s2 = s1 + 'e';
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match) {
      const baseEntry = LEXICON[match];
      const entry =
        match === 'do' && baseEntry.pos === 'aux'
          ? { ...baseEntry, pos: 'v' as const }
          : baseEntry;
      return {
        clean,
        base: match,
        entry,
        tense: 'ing',
        hindi: entry.hi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('er') && clean.length > 4) {
    const s1 = clean.slice(0, -2);
    const s2 = clean.slice(0, -1);
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const s4 = s1.endsWith('i') ? s1.slice(0, -1) + 'y' : '';
    const match = [s1, s2, s3, s4].find((s) => s && LEXICON[s]);
    if (match && LEXICON[match].pos === 'adj') {
      return {
        clean,
        base: match,
        entry: { ...LEXICON[match], pos: 'adj' },
        tense: 'comp',
        hindi: `अधिक ${LEXICON[match].hi}`,
        pron,
        foundInDict: true,
      };
    }
    if (match && LEXICON[match].pos === 'v') {
      const vHi = LEXICON[match].hi;
      const agentHi = vHi.endsWith('ना') ? `${vHi.slice(0, -1)}े वाला` : `${vHi} करने वाला`;
      return {
        clean,
        base: match,
        entry: { hi: agentHi, pron, pos: 'n' },
        tense: 'base',
        hindi: agentHi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('or') && clean.length > 4) {
    const s1 = clean.slice(0, -2);
    const s2 = clean.slice(0, -1);
    const s3 = s1 + 'e';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match && LEXICON[match].pos === 'v') {
      const vHi = LEXICON[match].hi;
      const agentHi = vHi.endsWith('ना') ? `${vHi.slice(0, -1)}े वाला` : `${vHi} करने वाला`;
      return {
        clean,
        base: match,
        entry: { hi: agentHi, pron, pos: 'n' },
        tense: 'base',
        hindi: agentHi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('est') && clean.length > 5) {
    const s1 = clean.slice(0, -3);
    const s2 = clean.slice(0, -2);
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const s4 = s1.endsWith('i') ? s1.slice(0, -1) + 'y' : '';
    const match = [s1, s2, s3, s4].find((s) => s && LEXICON[s]);
    if (match && LEXICON[match].pos === 'adj') {
      return {
        clean,
        base: match,
        entry: { ...LEXICON[match], pos: 'adj' },
        tense: 'comp',
        hindi: `सबसे ${LEXICON[match].hi}`,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ly') && clean.length > 4) {
    const stem1 = clean.slice(0, -2);
    const stem2 = stem1.endsWith('i') ? stem1.slice(0, -1) + 'y' : '';
    const stem3 = clean.slice(0, -1) + 'e';
    const match = [stem1, stem2, stem3].find((s) => s && LEXICON[s]);
    if (match) {
      return {
        clean,
        base: match,
        entry: { ...LEXICON[match], pos: 'adv' },
        tense: 'base',
        hindi: `${LEXICON[match].hi} तरीके से`,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ness') && clean.length > 6) {
    const s1 = clean.slice(0, -4);
    const s2 = s1.endsWith('i') ? s1.slice(0, -1) + 'y' : '';
    const match = [s1, s2].find((s) => s && LEXICON[s]);
    if (match) {
      const nounHi = LEXICON[match].hi.endsWith('पन')
        ? LEXICON[match].hi
        : `${LEXICON[match].hi}पन`;
      return {
        clean,
        base: match,
        entry: { hi: nounHi, pron, pos: 'n' },
        tense: 'base',
        hindi: nounHi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ment') && clean.length > 6) {
    const s1 = clean.slice(0, -4);
    const s2 = s1 + 'e';
    const match = [s1, s2].find((s) => s && LEXICON[s]);
    if (match) {
      const nounHi = LEXICON[match].hi;
      return {
        clean,
        base: match,
        entry: { hi: nounHi, pron, pos: 'n' },
        tense: 'base',
        hindi: nounHi,
        pron,
        foundInDict: true,
      };
    }
  }
  if ((clean.endsWith('able') || clean.endsWith('ible')) && clean.length > 6) {
    const s1 = clean.slice(0, -4);
    const s2 = s1 + 'e';
    const s3 = s1.endsWith('i') ? s1.slice(0, -1) + 'y' : '';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match) {
      const adjHi = `${LEXICON[match].hi} योग्य`;
      return {
        clean,
        base: match,
        entry: { hi: adjHi, pron, pos: 'adj' },
        tense: 'base',
        hindi: adjHi,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('ful') && clean.length > 5) {
    const stem = clean.slice(0, -3);
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: { ...LEXICON[stem], pos: 'adj' },
        tense: 'base',
        hindi: `${LEXICON[stem].hi} से भरा`,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('less') && clean.length > 6) {
    const stem = clean.slice(0, -4);
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: { ...LEXICON[stem], pos: 'adj' },
        tense: 'base',
        hindi: `बिना ${LEXICON[stem].hi} का`,
        pron,
        foundInDict: true,
      };
    }
  }
  if (clean.endsWith('y') && !clean.endsWith('ly') && clean.length > 4) {
    const s1 = clean.slice(0, -1);
    const s2 = s1 + 'e';
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match && LEXICON[match].pos === 'n') {
      const adjHi = `${LEXICON[match].hi}दार`;
      return {
        clean,
        base: match,
        entry: { hi: adjHi, pron, pos: 'adj' },
        tense: 'base',
        hindi: adjHi,
        pron,
        foundInDict: true,
      };
    }
  }

  return null;
}

function resolveWord(rawToken: string): ResolvedWord {
  const lowerRaw = rawToken.toLowerCase().replace(/[’‘]/g, "'");
  const clean = lowerRaw.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  const pron = wordToDevanagari(rawToken);

  if (!clean) {
    return { clean: '', base: '', tense: 'base', hindi: '', pron, foundInDict: false };
  }

  if (/^\d+$/.test(clean)) {
    return { clean, base: clean, tense: 'base', hindi: clean, pron, foundInDict: true };
  }

  if (CONTRACTION_HINDI_MAP[clean]) {
    return {
      clean,
      base: clean,
      tense: 'base',
      hindi: CONTRACTION_HINDI_MAP[clean],
      pron,
      foundInDict: true,
    };
  }

  const direct = resolveCoreAndSuffix(clean, pron);
  if (direct) return direct;

  // Possessive forms ("crow's" -> "कौए का")
  if (clean.endsWith("'s") && clean.length > 3) {
    const rootWord = clean.slice(0, -2);
    const rootRes = resolveCoreAndSuffix(rootWord, wordToDevanagari(rootWord));
    if (rootRes) {
      return {
        clean,
        base: rootRes.base,
        entry: rootRes.entry,
        tense: 'base',
        hindi: `${toObliquePhrase(rootRes.hindi)} का`,
        pron,
        foundInDict: true,
      };
    }
  }

  // Hyphenated compound words ("well-known", "step-by-step")
  if (clean.includes('-')) {
    const spacePhrase = clean.replace(/-/g, ' ');
    if (PHRASE_MAP[spacePhrase]) {
      return {
        clean,
        base: clean,
        tense: 'base',
        hindi: PHRASE_MAP[spacePhrase].hi,
        pron,
        foundInDict: true,
      };
    }
    const parts = clean.split('-').filter(Boolean);
    if (parts.length >= 2) {
      const resolvedParts = parts.map((p) => resolveWord(p));
      if (resolvedParts.every((p) => p.foundInDict)) {
        return {
          clean,
          base: clean,
          tense: 'base',
          hindi: resolvedParts.map((p) => p.hindi).join(' '),
          pron,
          foundInDict: true,
        };
      }
    }
  }

  // Common English prefixes ("un-", "dis-", "re-", "mis-", "im-", "in-")
  const prefixRules: Array<{ prefix: string; renderHi: (hi: string) => string }> = [
    { prefix: 'un', renderHi: (hi) => `${hi} नहीं` },
    { prefix: 'dis', renderHi: (hi) => `${hi} नहीं` },
    { prefix: 'im', renderHi: (hi) => `${hi} नहीं` },
    { prefix: 'in', renderHi: (hi) => `${hi} नहीं` },
    { prefix: 're', renderHi: (hi) => `फिर से ${hi}` },
    { prefix: 'mis', renderHi: (hi) => `गलत ${hi}` },
  ];
  for (const rule of prefixRules) {
    if (clean.startsWith(rule.prefix) && clean.length > rule.prefix.length + 3) {
      const rest = clean.slice(rule.prefix.length);
      const restRes = resolveCoreAndSuffix(rest, wordToDevanagari(rest));
      if (restRes) {
        const hi = rule.renderHi(restRes.hindi);
        return {
          clean,
          base: restRes.base,
          entry: restRes.entry ? { ...restRes.entry, hi } : undefined,
          tense: restRes.tense,
          hindi: hi,
          pron,
          foundInDict: true,
        };
      }
    }
  }

  // Online-learned persistent word cache (when previously looked up online)
  const cachedOnlineHi = getCachedOnlineWordHindi(clean);
  if (cachedOnlineHi) {
    return {
      clean,
      base: clean,
      tense: 'base',
      hindi: cachedOnlineHi,
      pron,
      foundInDict: true,
    };
  }

  return {
    clean,
    base: clean,
    tense: 'base',
    hindi: pron || rawToken,
    pron,
    foundInDict: false,
  };
}

export function lookupSingleWord(rawWord: string): WordToken {
  const r = resolveWord(rawWord);
  return {
    raw: rawWord.trim(),
    clean: r.clean,
    pron: r.pron,
    hindi: r.hindi || r.pron,
    foundInDict: Boolean(r.foundInDict || r.entry),
  };
}

function conjugateVerbToHindi(
  verb: ResolvedWord,
  auxWords: ResolvedWord[],
  isNegated: boolean,
  subjClean: string,
  isSubjPlural: boolean,
  isSubjFeminine: boolean
): string {
  const rawHi = verb.entry?.hi || verb.hindi;
  const auxSet = new Set(auxWords.map((a) => a.clean));
  const negPrefix = isNegated ? 'नहीं ' : '';
  const isPluralOrRespect =
    isSubjPlural || ['we', 'they', 'you', 'these', 'those', 'people'].includes(subjClean);
  const isI = subjClean === 'i' && !isSubjPlural;
  const fem = isSubjFeminine || subjClean === 'she';
  const copula = isI ? 'हूँ' : isPluralOrRespect ? 'हैं' : 'है';
  const isHumanPluralPronoun = ['we', 'they', 'you', 'people'].includes(subjClean);
  const suffixTa = fem && !isHumanPluralPronoun ? 'ती' : isPluralOrRespect ? 'ते' : 'ता';

  // Compound Hindi verbs ending with करना / देना / लेना / होना / जाना
  const endsWithKarna = rawHi.endsWith(' करना');
  const endsWithHona = rawHi.endsWith(' होना');
  const endsWithDena = rawHi.endsWith(' देना');
  const endsWithLena = rawHi.endsWith(' लेना');
  const endsWithJana = rawHi.endsWith(' जाना');

  const stemInfinitive = rawHi.endsWith('ना') ? rawHi.slice(0, -2) : rawHi;

  const isYou = subjClean === 'you';

  // Modal + Verb
  if (auxSet.has('can')) {
    const canSuffix = isI
      ? fem
        ? 'सकती हूँ'
        : 'सकता हूँ'
      : isYou
        ? 'सकते हो'
        : isPluralOrRespect
          ? 'सकते हैं'
          : fem
            ? 'सकती है'
            : 'सकता है';
    return `${negPrefix}${stemInfinitive} ${canSuffix}`;
  }
  if (auxSet.has('could')) {
    return `${negPrefix}${stemInfinitive} ${isPluralOrRespect ? 'सके' : fem ? 'सकी' : 'सका'}`;
  }
  if (auxSet.has('should') || auxSet.has('must')) {
    return `${negPrefix}${rawHi} चाहिए`;
  }
  if (auxSet.has('may') || auxSet.has('might')) {
    return `${negPrefix}${stemInfinitive} ${fem ? 'सकती है' : 'सकता है'}`;
  }
  if (auxSet.has('will') || auxSet.has('shall')) {
    if (stemInfinitive === 'हो') {
      return `${negPrefix}${isI ? (fem ? 'होऊँगी' : 'होऊँगा') : isYou ? 'होगे' : isPluralOrRespect ? 'होंगे' : fem ? 'होगी' : 'होगा'}`;
    }
    if (stemInfinitive === 'दे') {
      return `${negPrefix}${isI ? (fem ? 'दूँगी' : 'दूँगा') : isYou ? 'दोगे' : isPluralOrRespect ? 'देंगे' : fem ? 'देगी' : 'देगा'}`;
    }
    if (stemInfinitive === 'ले') {
      return `${negPrefix}${isI ? (fem ? 'लूँगी' : 'लूँगा') : isYou ? 'लोगे' : isPluralOrRespect ? 'लेंगे' : fem ? 'लेगी' : 'लेगा'}`;
    }
    const needsGlide = /[आाओोऊूईी]$/.test(stemInfinitive);
    const futureSuffix = isI
      ? needsGlide
        ? fem
          ? 'ऊँगी'
          : 'ऊँगा'
        : fem
          ? 'ूँगी'
          : 'ूँगा'
      : isYou
        ? needsGlide
          ? 'ओगे'
          : 'ोगे'
        : isPluralOrRespect
          ? needsGlide
            ? 'एँगे'
            : 'ेंगे'
          : fem
            ? needsGlide
              ? 'एगी'
              : 'ेगी'
            : needsGlide
              ? 'एगा'
              : 'ेगा';
    return `${negPrefix}${stemInfinitive}${futureSuffix}`;
  }
  if (auxSet.has('would')) {
    return `${negPrefix}${stemInfinitive}${suffixTa} ${fem ? 'थी' : 'था'}`;
  }

  // Continuous
  if (verb.tense === 'ing') {
    if (auxSet.has('was') || auxSet.has('were')) {
      return `${negPrefix}${stemInfinitive}${isPluralOrRespect ? ' रहे थे' : fem ? ' रही थी' : ' रहा था'}`;
    }
    const contSuffix = isYou
      ? ' रहे हो'
      : isPluralOrRespect
        ? ' रहे हैं'
        : isI
          ? fem
            ? ' रही हूँ'
            : ' रहा हूँ'
          : fem
            ? ' रही है'
            : ' रहा है';
    return `${negPrefix}${stemInfinitive}${contSuffix}`;
  }

  // Perfect
  if (auxSet.has('has') || auxSet.has('have')) {
    return `${negPrefix}${stemInfinitive}${isPluralOrRespect ? ' चुके हैं' : fem ? ' चुकी है' : ' चुका है'}`;
  }
  if (auxSet.has('had')) {
    return `${negPrefix}${stemInfinitive} ${fem ? 'चुकी थी' : 'चुका था'}`;
  }

  // Past tense
  if (verb.tense === 'past' || auxSet.has('did')) {
    let pastForm = '';
    if (verb.phraseRole === 'v_past') {
      pastForm = rawHi;
    } else if (verb.entry?.pastHi) {
      pastForm = verb.entry.pastHi;
    } else if (endsWithKarna) {
      pastForm = `${rawHi.slice(0, -4)}किया`;
    } else {
      pastForm = `${stemInfinitive}ा`;
    }

    // Agree intransitive past forms (e.g. गया/गई/गए, बैठा/बैठी/बैठे) when not negated with ने
    if (INTRANSITIVE_VERBS.has(verb.base) || INTRANSITIVE_PHRASES.has(verb.clean)) {
      if (pastForm === 'गया') {
        pastForm = fem ? 'गई' : isPluralOrRespect ? 'गए' : 'गया';
      } else if (pastForm.endsWith('या') && !pastForm.endsWith('िया')) {
        pastForm = fem
          ? `${pastForm.slice(0, -2)}ई`
          : isPluralOrRespect
            ? `${pastForm.slice(0, -2)}ए`
            : pastForm;
      } else if (pastForm.endsWith('ा')) {
        pastForm = fem
          ? `${pastForm.slice(0, -1)}ी`
          : isPluralOrRespect
            ? `${pastForm.slice(0, -1)}े`
            : pastForm;
      }
    }
    return `${negPrefix}${pastForm}`;
  }

  // Present simple
  if (endsWithKarna) {
    return `${negPrefix}${rawHi.slice(0, -4)}कर${suffixTa} ${copula}`;
  }
  if (endsWithHona) {
    return `${negPrefix}${rawHi.slice(0, -4)}हो${suffixTa} ${copula}`;
  }
  if (endsWithDena) {
    return `${negPrefix}${rawHi.slice(0, -4)}दे${suffixTa} ${copula}`;
  }
  if (endsWithLena) {
    return `${negPrefix}${rawHi.slice(0, -4)}ले${suffixTa} ${copula}`;
  }
  if (endsWithJana) {
    return `${negPrefix}${rawHi.slice(0, -4)}जा${suffixTa} ${copula}`;
  }
  if (rawHi.endsWith('ना')) {
    return `${negPrefix}${stemInfinitive}${suffixTa} ${copula}`;
  }
  return `${negPrefix}${rawHi}`;
}

interface ClauseContext {
  inheritedSubjClean?: string;
  inheritedSubjPlural?: boolean;
  inheritedSubjFem?: boolean;
}

interface ClauseResult {
  hindi: string;
  subjClean: string;
  isPlural: boolean;
  isFem: boolean;
}

function clauseHasVerb(text: string): boolean {
  let working = text;
  for (const phrase of Object.keys(PHRASE_MAP)) {
    const entry = PHRASE_MAP[phrase];
    if (entry.role === 'v' || entry.role === 'v_past') {
      const re = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (re.test(working)) return true;
    }
  }
  const tokens = working
    .split(/\s+/)
    .map((w) => {
      const lower = w.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
      return CONTRACTION_EXPANSIONS[lower] || w;
    })
    .join(' ')
    .split(/\s+/)
    .filter(Boolean);

  return tokens.some((t, idx) => {
    const r = resolveWord(t);
    if (r.entry?.pos === 'aux') return true;
    if (r.entry?.pos === 'v') {
      // Avoid mistaking "light" in "source of light" or "a clean road" as a verb
      const prev = idx > 0 ? resolveWord(tokens[idx - 1]) : null;
      if (prev && (prev.entry?.pos === 'prep' || prev.entry?.pos === 'det')) return false;
      return true;
    }
    return false;
  });
}

function translateClauseToHindi(clause: string, ctx: ClauseContext = {}): ClauseResult {
  const normalized = clause
    .split(/\s+/)
    .map((w) => {
      const lower = w.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
      return CONTRACTION_EXPANSIONS[lower] || w;
    })
    .join(' ');

  // Replace known multi-word phrases with placeholders (longest first)
  let working = normalized;
  const phraseSlots: { token: string; phrase: string; entry: PhraseEntry }[] = [];
  const sortedPhrases = Object.keys(PHRASE_MAP).sort((a, b) => b.length - a.length);
  for (const phrase of sortedPhrases) {
    const regex = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    if (regex.test(working)) {
      const slotToken = `__PHRASE${phraseSlots.length}__`;
      phraseSlots.push({ token: slotToken, phrase, entry: PHRASE_MAP[phrase] });
      working = working.replace(regex, slotToken);
    }
  }

  const rawTokens = working.trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) {
    return {
      hindi: '',
      subjClean: ctx.inheritedSubjClean || '',
      isPlural: Boolean(ctx.inheritedSubjPlural),
      isFem: Boolean(ctx.inheritedSubjFem),
    };
  }

  const resolved: ResolvedWord[] = rawTokens.map((t) => {
    const phraseMatch = t.match(/^(__PHRASE\d+__)/);
    if (phraseMatch) {
      const slot = phraseSlots.find((p) => p.token === phraseMatch[1]);
      return {
        clean: slot?.phrase || phraseMatch[1],
        base: slot?.phrase || phraseMatch[1],
        tense: slot?.entry?.role === 'v_past' ? 'past' : 'base',
        hindi: slot?.entry?.hi || '',
        pron: slot?.entry?.pron || '',
        isPhrase: true,
        phraseHi: slot?.entry?.hi || '',
        phraseRole: slot?.entry?.role || 'other',
        phrasePastHi: slot?.entry?.pastHi,
      };
    }
    return resolveWord(t);
  });

  // Disambiguate words used as adjectives or nouns after determiners/prepositions
  const ADJ_OVERRIDE: Record<string, string> = {
    clean: 'साफ़',
    dry: 'सूखा',
    warm: 'गर्म',
    cool: 'ठंडा',
    open: 'खुला',
    close: 'पास',
    light: 'हल्का',
  };
  for (let idx = 1; idx < resolved.length; idx += 1) {
    const prev = resolved[idx - 1];
    const curr = resolved[idx];
    const next = idx + 1 < resolved.length ? resolved[idx + 1] : null;
    if (
      ADJ_OVERRIDE[curr.clean] &&
      prev.entry?.pos === 'det' &&
      next &&
      (next.entry?.pos === 'n' || !next.entry)
    ) {
      curr.hindi = ADJ_OVERRIDE[curr.clean];
      curr.entry = { hi: ADJ_OVERRIDE[curr.clean], pron: curr.pron, pos: 'adj' };
    } else if (
      curr.clean === 'light' &&
      (prev.clean === 'blocks' || prev.clean === 'block' || prev.entry?.pos === 'prep' || prev.entry?.pos === 'v')
    ) {
      curr.hindi = 'रोशनी';
      curr.entry = { hi: 'रोशनी', pron: 'लाइट', pos: 'n' };
    } else if (curr.clean === 'straight' && next?.clean === 'line') {
      curr.hindi = 'सीधी';
      curr.entry = { hi: 'सीधी', pron: 'स्ट्रेट', pos: 'adj' };
    } else if (curr.clean === 'pack' && prev.clean === 'and') {
      // ensure "pack" stays verb
      curr.entry = LEXICON.pack;
      curr.hindi = LEXICON.pack.hi;
    }
  }

  // Handle negative imperatives like "Don't forget to close the door." / "Do not go there."
  if (resolved.length >= 3 && resolved[0].clean === 'do' && resolved[1].clean === 'not') {
    const rest = resolved.slice(2);
    const firstVerb = rest[0];
    const toIdx = rest.findIndex((w, idx) => idx > 0 && w.clean === 'to');
    if (toIdx >= 1 && rest[toIdx + 1]) {
      const innerVerb = rest[toIdx + 1];
      const innerObjTokens = rest
        .slice(toIdx + 2)
        .filter((w) => !['the', 'a', 'an'].includes(w.clean));
      const innerObjHi = applyNounModifiersAgreement(
        innerObjTokens.map((w) => w.hindi).filter(Boolean)
      ).join(' ');
      const innerVerbHi = innerVerb.entry?.hi || innerVerb.hindi;
      const outerVerbHi = firstVerb.entry?.hi || firstVerb.hindi;
      const parts = [innerObjHi, innerVerbHi, 'मत', outerVerbHi].filter(Boolean);
      return {
        hindi: parts.join(' ').replace(/\s+/g, ' ').trim(),
        isFem: false,
        isPlural: false,
        subjClean: 'you',
      };
    }
    const objTokens = rest.slice(1).filter((w) => !['the', 'a', 'an'].includes(w.clean));
    const objHi = applyNounModifiersAgreement(
      objTokens.map((w) => w.hindi).filter(Boolean)
    ).join(' ');
    const baseHi = firstVerb.entry?.hi || firstVerb.hindi;
    const stemCmd = baseHi.endsWith('ना') ? baseHi.slice(0, -2) : '';
    const cmdHi = !stemCmd
      ? baseHi
      : stemCmd === 'दे'
        ? 'दो'
        : stemCmd === 'ले'
          ? 'लो'
          : stemCmd === 'हो'
            ? 'हो'
            : /[आाओोऊूईी]$/.test(stemCmd)
              ? `${stemCmd}ओ`
              : `${stemCmd}ो`;
    return {
      hindi: [objHi, 'मत', cmdHi].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(),
      isFem: false,
      isPlural: false,
      subjClean: 'you',
    };
  }

  let yesNoPrefix = '';
  let leadingQuestionAux: ResolvedWord | null = null;
  if (
    resolved.length > 2 &&
    (resolved[0].entry?.pos === 'aux' ||
      ['do', 'does', 'did', 'can', 'could', 'will', 'would', 'should', 'may', 'is', 'are', 'was', 'were'].includes(resolved[0].clean))
  ) {
    yesNoPrefix = 'क्या ';
    if (!['do', 'does'].includes(resolved[0].clean)) {
      leadingQuestionAux = resolved[0];
    }
  }

  const hasIntroThere =
    !yesNoPrefix &&
    resolved.length >= 3 &&
    resolved[0].clean === 'there' &&
    ['is', 'are', 'was', 'were'].includes(resolved[1].clean);

  // Leading conjunction inside subordinate clause (when, if, although...)
  const LEADING_CONJ: Record<string, string> = {
    when: 'जब',
    if: 'अगर',
    although: 'हालाँकि',
    though: 'हालाँकि',
    since: 'चूँकि',
    as: 'जैसे ही',
    after: 'बाद में',
    before: 'पहले',
    unless: 'जब तक नहीं',
    until: 'जब तक',
  };

  let leadingPrefix = '';
  let i = yesNoPrefix || hasIntroThere ? 1 : 0;
  if (!yesNoPrefix && !hasIntroThere && LEADING_CONJ[resolved[0].clean] && resolved.length > 2) {
    leadingPrefix = `${LEADING_CONJ[resolved[0].clean]} `;
    i = 1;
  }

  const chunks: {
    text: string;
    role: 'subj' | 'obj' | 'prep' | 'verb' | 'wh' | 'adv' | 'other';
    raw?: ResolvedWord;
    isPronounObj?: boolean;
  }[] = [];

  const collectNounPhrase = (startIdx: number): { parts: string[]; nextIdx: number } => {
    const npParts: string[] = [];
    let j = startIdx;
    while (j < resolved.length && npParts.length < 4) {
      const nxt = resolved[j];
      if (nxt.clean === 'the') {
        j += 1;
        continue;
      }
      if (
        nxt.isPhrase &&
        (nxt.phraseRole === 'n' || nxt.phraseRole === 'adj' || nxt.phraseRole === 'other')
      ) {
        if (nxt.hindi) npParts.push(nxt.hindi);
        j += 1;
        if (nxt.phraseRole === 'n') break;
        continue;
      }
      if (
        nxt.entry?.pos === 'det' ||
        nxt.entry?.pos === 'adj' ||
        nxt.entry?.pos === 'n' ||
        nxt.entry?.pos === 'pron' ||
        !nxt.entry
      ) {
        if (nxt.hindi) npParts.push(nxt.hindi);
        j += 1;
        if (nxt.entry?.pos === 'n' || nxt.entry?.pos === 'pron') break;
      } else {
        break;
      }
    }
    return { parts: applyNounModifiersAgreement(npParts), nextIdx: j };
  };

  while (i < resolved.length) {
    const curr = resolved[i];

    // Phrase tokens
    if (curr.isPhrase) {
      if (curr.phraseRole === 'v' || curr.phraseRole === 'v_past') {
        const synVerb: ResolvedWord = {
          clean: curr.clean,
          base: curr.clean,
          entry: { hi: curr.phraseHi || '', pron: curr.pron, pos: 'v', pastHi: curr.phrasePastHi },
          tense: curr.phraseRole === 'v_past' ? 'past' : 'base',
          hindi: curr.phraseHi || '',
          pron: curr.pron,
          isPhrase: true,
          phraseRole: curr.phraseRole,
        };
        chunks.push({ text: synVerb.hindi, role: 'verb', raw: synVerb });
        i += 1;
        continue;
      }
      if (curr.phraseRole === 'prep' && i + 1 < resolved.length) {
        const { parts, nextIdx } = collectNounPhrase(i + 1);
        if (parts.length > 0) {
          const obliqueNp = toObliquePhrase(parts.join(' '));
          chunks.push({
            text: `${obliqueNp} ${curr.phraseHi}`.trim(),
            role: 'prep',
          });
          i = nextIdx;
          continue;
        }
      }
      chunks.push({
        text: curr.phraseHi || '',
        role: curr.phraseRole === 'adv' ? 'adv' : 'other',
      });
      i += 1;
      continue;
    }

    if (curr.clean === 'the') {
      i += 1;
      continue;
    }

    // Context-aware "like" (comparison, not verb)
    if (
      curr.clean === 'like' &&
      i > 0 &&
      i + 1 < resolved.length &&
      (resolved[i - 1].entry?.pos === 'n' || resolved[i - 1].tense === 'pl') &&
      ['det', 'n', 'adj', 'pron'].includes(resolved[i + 1].entry?.pos || 'n')
    ) {
      chunks.push({ text: 'जैसे', role: 'other' });
      i += 1;
      continue;
    }

    // Infinitive "to + verb" -> "करने (के लिए)"
    if (curr.clean === 'to' && i + 1 < resolved.length && resolved[i + 1].entry?.pos === 'v') {
      const nextV = resolved[i + 1];
      const vRoot = nextV.hindi.endsWith('ना') ? nextV.hindi.slice(0, -2) : nextV.hindi;
      chunks.push({ text: `${vRoot}ने`, role: 'other' });
      i += 2;
      continue;
    }

    // Genitive "of + NP" following a noun phrase (skip verbs/wh so "know of any" or "talking of axes" never lose chunk.raw)
    if (
      curr.clean === 'of' &&
      chunks.length > 0 &&
      chunks[chunks.length - 1].role !== 'verb' &&
      chunks[chunks.length - 1].role !== 'wh' &&
      i + 1 < resolved.length
    ) {
      const { parts, nextIdx } = collectNounPhrase(i + 1);
      if (parts.length > 0) {
        const prevChunk = chunks.pop()!;
        const obliqueNp = toObliquePhrase(parts.join(' '));
        const prevFirstWord = prevChunk.text.split(/\s+/).pop() || '';
        const genitiveLink = FEMININE_HI_NOUNS.has(prevFirstWord) ? 'की' : 'का';
        chunks.push({
          text: `${obliqueNp} ${genitiveLink} ${prevChunk.text}`.trim(),
          role: prevChunk.role,
          raw: prevChunk.raw,
          isPronounObj: prevChunk.isPronounObj,
        });
        i = nextIdx;
        continue;
      }
    }

    // Prepositional phrase
    if (curr.entry?.pos === 'prep' && i + 1 < resolved.length) {
      const { parts, nextIdx } = collectNounPhrase(i + 1);
      if (parts.length > 0) {
        // Handle "us" / "them" / "him" / "me" before postpositions cleanly
        const joinedNp = parts
          .map((p) => {
            if (p === 'हमें') return 'हम';
            if (p === 'उन्हें') return 'उन';
            if (p === 'उसे') return 'उस';
            if (p === 'मुझे') return 'मुझ';
            return p;
          })
          .join(' ');
        const obliqueNp = toObliquePhrase(joinedNp);
        // "with us" -> "हमारे साथ", "near him" -> "उसके पास"
        let prepFinal = `${obliqueNp} ${curr.hindi}`.trim();
        prepFinal = prepFinal
          .replace(/^हम के /, 'हमारे ')
          .replace(/^उन के /, 'उनके ')
          .replace(/^उस के /, 'उसके ')
          .replace(/^मुझ के /, 'मेरे ');
        chunks.push({
          text: prepFinal,
          role: 'prep',
        });
        i = nextIdx;
        continue;
      }
    }

    if (curr.entry?.pos === 'wh') {
      chunks.push({ text: curr.hindi, role: 'wh', raw: curr });
    } else if (curr.entry?.pos === 'aux' || curr.entry?.pos === 'v') {
      chunks.push({ text: curr.hindi, role: 'verb', raw: curr });
    } else if (curr.entry?.pos === 'adv') {
      chunks.push({ text: curr.hindi, role: 'adv', raw: curr });
    } else {
      chunks.push({
        text: curr.hindi,
        role: 'other',
        raw: curr,
        isPronounObj: curr.entry?.pos === 'pron',
      });
    }

    i += 1;
  }

  // Locate first verb/aux cluster
  const firstVerbIdx = chunks.findIndex((c) => c.role === 'verb');
  if (firstVerbIdx === -1) {
    const rawJoined = applyNounModifiersAgreement(
      chunks.map((c) => c.text).join(' ').split(/\s+/).filter(Boolean)
    ).join(' ');
    return {
      hindi: `${leadingPrefix}${yesNoPrefix}${rawJoined}`.trim(),
      subjClean: ctx.inheritedSubjClean || '',
      isPlural: Boolean(ctx.inheritedSubjPlural),
      isFem: Boolean(ctx.inheritedSubjFem),
    };
  }

  const subjectChunks = chunks.slice(0, firstVerbIdx);
  const verbCluster: ResolvedWord[] = [];
  let isNegated = false;
  let k = firstVerbIdx;

  while (k < chunks.length) {
    const c = chunks[k];
    if (c.role === 'verb' && c.raw) {
      verbCluster.push(c.raw);
      k += 1;
    } else if (c.raw && (c.raw.clean === 'not' || c.raw.clean === 'never')) {
      isNegated = true;
      k += 1;
    } else if (c.role === 'adv' && verbCluster.length === 1 && c.raw?.clean === 'always') {
      // Allow adverbs like "always" before verb to stay out of verbCluster
      break;
    } else {
      break;
    }
  }

  const postVerbChunks = chunks.slice(k);

  // Detect subject properties (or inherit from previous clause if subjectless coordinated predicate)
  const hasExplicitSubj = subjectChunks.some((c) => c.role !== 'adv' && c.role !== 'prep');
  const explicitSubjTokens = subjectChunks.flatMap((c) => c.text.split(/\s+/).filter(Boolean));
  const subjCleanRaw = subjectChunks.find((c) => c.raw && c.role !== 'adv')?.raw?.clean || '';
  const subjClean = hasExplicitSubj ? subjCleanRaw : ctx.inheritedSubjClean || '';

  const hasCompoundAnd = subjectChunks.some((c) => c.raw?.clean === 'and');
  const hasPluralNoun = subjectChunks.some(
    (c) =>
      c.raw?.tense === 'pl' ||
      PLURAL_HI_NOUNS.has(c.text) ||
      ['we', 'they', 'you', 'these', 'those', 'people'].includes(c.raw?.clean || '')
  );
  const isSubjPlural = hasExplicitSubj
    ? hasCompoundAnd || hasPluralNoun
    : Boolean(ctx.inheritedSubjPlural);

  const lastSubjWord = explicitSubjTokens[explicitSubjTokens.length - 1] || '';
  const isSubjFeminine = hasExplicitSubj
    ? FEMININE_HI_NOUNS.has(lastSubjWord) || subjClean === 'she'
    : Boolean(ctx.inheritedSubjFem);

  // Reflexive possessive agreement inside postVerbChunks ("I wash my face" -> "अपना चेहरा", "around us" -> "अपने चारों ओर")
  const POSSESSIVE_SWAP: Record<string, string> = {
    मेरा: 'अपना',
    हमारा: 'अपना',
    हमारे: 'अपने',
    उसका: 'अपना',
    उनका: 'अपना',
  };
  const adjustedPostChunks = postVerbChunks.map((chunk) => {
    let textChunk = chunk.text;
    // Drop redundant "को" after motion verbs ("go to school" -> "स्कूल", not "स्कूल को")
    if (
      chunk.role === 'prep' &&
      textChunk.endsWith(' को') &&
      verbCluster.some((v) => ['go', 'walk', 'come', 'run', 'travel', 'return'].includes(v.base))
    ) {
      textChunk = textChunk.slice(0, -3);
    }

    if (!subjClean && !hasExplicitSubj) return { ...chunk, text: textChunk };
    const words = textChunk.split(/\s+/).map((w) => {
      if (
        (subjClean === 'i' && w === 'मेरा') ||
        (subjClean === 'we' && (w === 'हमारा' || w === 'हमारे')) ||
        ((subjClean === 'he' || subjClean === 'she') && w === 'उसका') ||
        (subjClean === 'they' && w === 'उनका')
      ) {
        return POSSESSIVE_SWAP[w];
      }
      return w;
    });
    return { ...chunk, text: applyNounModifiersAgreement(words).join(' ') };
  });

  // Predicate adjective agreement ONLY for linking/copular verbs ("shadows are very long" -> "लंबी", "she was tired" -> "थकी हुई")
  const LINKING_VERBS = new Set(['be', 'become', 'seem', 'appear', 'look', 'feel', 'stay', 'remain']);
  const isLinkingClause =
    verbCluster.length > 0 &&
    verbCluster.every((v) => v.entry?.pos === 'aux' || LINKING_VERBS.has(v.base));
  if (isLinkingClause && (isSubjFeminine || isSubjPlural)) {
    for (const ch of adjustedPostChunks) {
      if (ch.role === 'other') {
        const wds = ch.text.split(/\s+/).map((w) => {
          if (w === 'वाला') return isSubjFeminine ? 'वाली' : 'वाले';
          if (w === 'हुआ') return isSubjFeminine ? 'हुई' : 'हुए';
          if (MASC_AA_ADJECTIVES.has(w)) {
            return isSubjFeminine ? toFeminineWord(w) : toPluralMasculineWord(w);
          }
          return w;
        });
        ch.text = wds.join(' ');
      }
    }
  }

  // Separate prep/adv chunks from direct object chunks for natural Hindi word order (Time/Place -> Object -> Verb)
  const prepAndAdvChunks: typeof adjustedPostChunks = [];
  const objChunks: typeof adjustedPostChunks = [];
  for (const ch of adjustedPostChunks) {
    if (ch.role === 'prep' || ch.role === 'adv') {
      prepAndAdvChunks.push(ch);
    } else {
      objChunks.push(ch);
    }
  }

  // Keep pronoun objects ("उन्हें / मुझे / उसे") BEFORE prepositions, put noun objects AFTER place/time prepositions
  const objOnlyPronoun =
    objChunks.length > 0 && objChunks.every((c) => c.isPronounObj);

  const orderedObjectChunks = objOnlyPronoun
    ? [...objChunks, ...prepAndAdvChunks]
    : [...prepAndAdvChunks, ...objChunks];

  const effectiveCluster = leadingQuestionAux ? [leadingQuestionAux, ...verbCluster] : verbCluster;
  const mainVerb = effectiveCluster[effectiveCluster.length - 1];
  if (!mainVerb) {
    const rawJoined = applyNounModifiersAgreement(
      chunks.map((c) => c.text).join(' ').split(/\s+/).filter(Boolean)
    ).join(' ');
    return {
      hindi: `${leadingPrefix}${yesNoPrefix}${rawJoined}`.trim(),
      subjClean: subjClean || ctx.inheritedSubjClean || '',
      isPlural: isSubjPlural,
      isFem: isSubjFeminine,
    };
  }
  const auxes = effectiveCluster.slice(0, -1);

  let verbHindi = '';
  if (
    effectiveCluster.length >= 2 &&
    ['start', 'begin'].includes(effectiveCluster[effectiveCluster.length - 2].base) &&
    mainVerb.tense === 'ing'
  ) {
    // "start singing" -> "गाना शुरू करते हैं"
    const startVerb = effectiveCluster[effectiveCluster.length - 2];
    const startAuxes = effectiveCluster.slice(0, -2);
    const startConj = conjugateVerbToHindi(
      startVerb,
      startAuxes,
      isNegated,
      subjClean,
      isSubjPlural,
      isSubjFeminine
    );
    verbHindi = `${mainVerb.hindi} ${startConj}`.trim();
  } else if (effectiveCluster.length === 1) {
    const v = effectiveCluster[0];
    if (v.entry?.pos === 'aux') {
      let base = v.hindi;
      if (isSubjPlural && base === 'है') base = 'हैं';
      if (isSubjPlural && base === 'था') base = 'थे';
      if (isSubjFeminine && !isSubjPlural && base === 'था') base = 'थी';
      verbHindi = isNegated ? `नहीं ${base}` : base;
    } else {
      verbHindi = conjugateVerbToHindi(
        v,
        [],
        isNegated,
        subjClean,
        isSubjPlural,
        isSubjFeminine
      );
    }
  } else {
    if (mainVerb.entry?.pos === 'aux' && auxes.length > 0) {
      verbHindi = `${isNegated ? 'नहीं ' : ''}${mainVerb.hindi}`;
    } else {
      verbHindi = conjugateVerbToHindi(
        mainVerb,
        auxes,
        isNegated,
        subjClean,
        isSubjPlural,
        isSubjFeminine
      );
    }
  }

  // Apply Hindi adjective-noun agreement on subject chunks
  let subjectText = applyNounModifiersAgreement(
    subjectChunks.map((c) => c.text).join(' ').split(/\s+/).filter(Boolean)
  ).join(' ');

  // Ergative "ने" on subject for past-tense transitive verbs
  const auxCleanSet = new Set(auxes.map((a) => a.clean));
  const hasModal =
    auxCleanSet.has('can') ||
    auxCleanSet.has('could') ||
    auxCleanSet.has('should') ||
    auxCleanSet.has('must') ||
    auxCleanSet.has('will') ||
    auxCleanSet.has('would') ||
    auxCleanSet.has('was') ||
    auxCleanSet.has('were');
  const isPastTransitive =
    !hasModal &&
    !yesNoPrefix &&
    mainVerb.tense === 'past' &&
    mainVerb.entry?.pos === 'v' &&
    !INTRANSITIVE_VERBS.has(mainVerb.base) &&
    !INTRANSITIVE_PHRASES.has(mainVerb.clean) &&
    objChunks.length > 0;

  if (isPastTransitive && subjectText) {
    const subjLower = subjClean;
    if (subjLower === 'i' && subjectText === 'मैं') subjectText = 'मैंने';
    else if (subjLower === 'we' && subjectText === 'हम') subjectText = 'हमने';
    else if (subjLower === 'you' && subjectText === 'तुम') subjectText = 'तुमने';
    else if ((subjLower === 'he' || subjLower === 'she') && subjectText === 'वह')
      subjectText = 'उसने';
    else if (subjLower === 'they' && subjectText === 'वे') subjectText = 'उन्होंने';
    else if (subjLower === 'it' && subjectText === 'यह') subjectText = 'इसने';
    else subjectText = `${toObliquePhrase(subjectText)} ने`;
  }

  const objectText = applyNounModifiersAgreement(
    orderedObjectChunks.map((c) => c.text).join(' ').split(/\s+/).filter(Boolean)
  ).join(' ');

  const fullHindi = [leadingPrefix + yesNoPrefix + subjectText, objectText, verbHindi]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');

  return {
    hindi: fullHindi,
    subjClean,
    isPlural: isSubjPlural,
    isFem: isSubjFeminine,
  };
}

export function translateLineToHindi(englishLine: string, index = 0): TranslatedLine {
  const trimmed = englishLine.trim();
  const trailingPunctMatch = trimmed.match(/([.!?]+)$/);
  const punct = trailingPunctMatch ? trailingPunctMatch[1] : '';
  const body = punct ? trimmed.slice(0, -punct.length) : trimmed;

  // Smart clause splitting:
  // 1) Split at commas and semicolons first (handles "When X, Y", "Once upon a time, Y", ", and ...")
  const commaSegments = body.split(/(\s*,\s*(?:and|but|so|because|while)?\s*|\s*;\s*)/i);
  const refinedSegments: { text: string; isSep: boolean; sepHi?: string }[] = [];

  for (let idx = 0; idx < commaSegments.length; idx++) {
    const seg = commaSegments[idx];
    if (!seg) continue;
    const lower = seg.trim().toLowerCase();
    if (/^,\s*and$/.test(lower)) {
      refinedSegments.push({ text: seg, isSep: true, sepHi: 'और' });
      continue;
    }
    if (/^,\s*but$/.test(lower)) {
      refinedSegments.push({ text: seg, isSep: true, sepHi: 'लेकिन' });
      continue;
    }
    if (/^,\s*so$/.test(lower)) {
      refinedSegments.push({ text: seg, isSep: true, sepHi: 'इसलिए' });
      continue;
    }
    if (/^,\s*because$/.test(lower)) {
      refinedSegments.push({ text: seg, isSep: true, sepHi: 'क्योंकि' });
      continue;
    }
    if (/^,\s*while$/.test(lower)) {
      refinedSegments.push({ text: seg, isSep: true, sepHi: 'जबकि' });
      continue;
    }
    if (lower === ',' || lower === ';') {
      refinedSegments.push({ text: seg, isSep: true, sepHi: lower });
      continue;
    }

    // Inside a comma segment, only split on "and / but / because / so" when LEFT side has a verb!
    // (Prevents breaking compound subjects like "My friend and I" or "Good habits and hard work")
    const conjMatches = seg.split(/(\s+\b(?:and|but|because|so)\b\s+)/i);
    if (conjMatches.length <= 1) {
      refinedSegments.push({ text: seg, isSep: false });
    } else {
      let buffer = conjMatches[0];
      for (let c = 1; c < conjMatches.length; c += 2) {
        const conj = conjMatches[c].trim().toLowerCase();
        const right = conjMatches[c + 1] || '';
        const conjHi =
          conj === 'and'
            ? 'और'
            : conj === 'but'
              ? 'लेकिन'
              : conj === 'because'
                ? 'क्योंकि'
                : 'इसलिए';
        if (clauseHasVerb(buffer) && clauseHasVerb(right)) {
          refinedSegments.push({ text: buffer, isSep: false });
          refinedSegments.push({ text: conjMatches[c], isSep: true, sepHi: conjHi });
          buffer = right;
        } else {
          buffer = `${buffer}${conjMatches[c]}${right}`;
        }
      }
      if (buffer.trim()) {
        refinedSegments.push({ text: buffer, isSep: false });
      }
    }
  }

  let ctx: ClauseContext = {};
  const translatedParts: string[] = [];

  for (let s = 0; s < refinedSegments.length; s++) {
    const item = refinedSegments[s];
    if (item.isSep) {
      if (item.sepHi === ',' || item.sepHi === ';') {
        if (translatedParts.length > 0) {
          translatedParts[translatedParts.length - 1] += item.sepHi;
        }
      } else if (item.sepHi) {
        translatedParts.push(item.sepHi);
      }
      continue;
    }

    const res = translateClauseToHindi(item.text, ctx);
    if (res.hindi) {
      translatedParts.push(res.hindi);
    }
    if (res.subjClean) {
      ctx = {
        inheritedSubjClean: res.subjClean,
        inheritedSubjPlural: res.isPlural,
        inheritedSubjFem: res.isFem,
      };
    }
  }

  let hindiSentence = translatedParts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (punct === '?') hindiSentence += '?';
  else if (punct === '!') hindiSentence += '!';
  else if (hindiSentence) hindiSentence += '।';

  const words: WordToken[] = trimmed
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => {
      const r = resolveWord(raw);
      return {
        raw,
        clean: r.clean,
        pron: r.pron,
        hindi: r.hindi || r.pron,
        foundInDict: Boolean(r.foundInDict || r.entry),
      };
    });

  return {
    id: `line-${index}-${trimmed.slice(0, 16)}`,
    english: trimmed,
    pronunciation: words
      .map((w) => {
        const pMatch = w.raw.match(/([.,!?;:]+)$/);
        const p = pMatch ? (pMatch[1] === '.' ? '।' : pMatch[1]) : '';
        return w.pron ? `${w.pron}${p}` : w.raw;
      })
      .join(' '),
    hindi: hindiSentence,
    words,
  };
}

export interface PhotoLineTokenSpan {
  token: WordToken;
  sentenceIndex: number;
  charStart: number;
  charEnd: number;
}

export interface PhotoLine {
  id: string;
  english: string;
  pronunciation: string;
  tokens: PhotoLineTokenSpan[];
}

export interface TranslatedParagraph {
  id: string;
  english: string;
  pronunciation: string;
  hindi: string;
  words: WordToken[];
  sentences: TranslatedLine[];
  photoLines: PhotoLine[];
}

export function translateParagraphToHindi(paragraphText: string, index = 0): TranslatedParagraph {
  const rawPhysicalLines = paragraphText
    .split(/\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const physicalLines = rawPhysicalLines.length > 0 ? rawPhysicalLines : [''];
  const cleaned = physicalLines.join(' ').replace(/\s+/g, ' ').trim();
  const rawSentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned];

  const translatedSentences = rawSentences
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s, sIdx) => translateLineToHindi(s, sIdx));

  const paraEnglish = translatedSentences.map((s) => s.english).join(' ');

  const sentenceBounds: Array<{ start: number; end: number }> = [];
  let sCursor = 0;
  for (const s of translatedSentences) {
    const idx = paraEnglish.indexOf(s.english, sCursor);
    const start = idx !== -1 ? idx : sCursor;
    const end = start + s.english.length;
    sentenceBounds.push({ start, end });
    sCursor = end;
  }

  let wCursor = 0;
  const photoLines: PhotoLine[] = physicalLines.map((lineStr, lIdx) => {
    const rawWords = lineStr.split(/\s+/).filter(Boolean);
    const tokens: PhotoLineTokenSpan[] = rawWords.map((raw) => {
      const r = resolveWord(raw);
      const token: WordToken = {
        raw,
        clean: r.clean,
        pron: r.pron,
        hindi: r.hindi || r.pron,
        foundInDict: Boolean(r.foundInDict || r.entry),
      };

      let foundAt = paraEnglish.indexOf(raw, wCursor);
      let matchLen = raw.length;
      if (foundAt === -1) {
        const head = raw.split(/[.!?]+/)[0];
        if (head) {
          foundAt = paraEnglish.indexOf(head, wCursor);
          matchLen = head.length;
        }
      }
      const charStart = foundAt !== -1 ? foundAt : wCursor;
      const charEnd = charStart + matchLen;
      if (foundAt !== -1) {
        wCursor = charEnd;
      }

      let sentenceIndex = 0;
      for (let b = 0; b < sentenceBounds.length; b++) {
        if (charStart >= sentenceBounds[b].start && charStart <= sentenceBounds[b].end) {
          sentenceIndex = b;
          break;
        }
        if (charStart > sentenceBounds[b].end) {
          sentenceIndex = Math.min(sentenceBounds.length - 1, b + 1);
        }
      }

      return { token, sentenceIndex, charStart, charEnd };
    });

    const linePron = tokens
      .map(({ token }) => {
        const pMatch = token.raw.match(/([.,!?;:]+)$/);
        const p = pMatch ? (pMatch[1] === '.' ? '।' : pMatch[1]) : '';
        return token.pron ? `${token.pron}${p}` : token.raw;
      })
      .join(' ');

    return {
      id: `para-${index}-line-${lIdx}`,
      english: lineStr,
      pronunciation: linePron,
      tokens,
    };
  });

  return {
    id: `para-${index}-${cleaned.slice(0, 16)}`,
    english: paraEnglish,
    pronunciation: translatedSentences.map((s) => s.pronunciation).join(' '),
    hindi: translatedSentences.map((s) => s.hindi).join(' '),
    words: translatedSentences.flatMap((s) => s.words),
    sentences: translatedSentences,
    photoLines,
  };
}

function splitSourceWords(line: string, sourceLang: import('./languages').SourceLangCode): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  if (sourceLang === 'zh-CN' || sourceLang === 'zh-TW' || sourceLang === 'ja' || sourceLang === 'th') {
    try {
      const Seg = (Intl as unknown as {
        Segmenter?: new (
          locale: string,
          opts: { granularity: 'word' }
        ) => { segment: (input: string) => Iterable<{ segment: string; isWordLike?: boolean }> };
      }).Segmenter;
      if (Seg) {
        const seg = new Seg(sourceLang, { granularity: 'word' });
        const parts: string[] = [];
        for (const item of seg.segment(trimmed)) {
          const s = item.segment.trim();
          if (s) parts.push(s);
        }
        if (parts.length > 0) return parts;
      }
    } catch {
      // fall through to whitespace/char split
    }
    const ws = trimmed.split(/\s+/).filter(Boolean);
    if (ws.length > 1) return ws;
    return Array.from(trimmed).filter((ch) => ch.trim().length > 0);
  }
  return trimmed.split(/\s+/).filter(Boolean);
}

function splitSourceSentences(cleaned: string): string[] {
  const matches = cleaned.match(/[^.!?।॥。！？؟]+[.!?।॥。！？؟]+|[^.!?।॥。！？؟]+$/g);
  return (matches || [cleaned]).map((s) => s.trim()).filter(Boolean);
}

export function lookupSingleSourceWord(
  rawWord: string,
  sourceLang: import('./languages').SourceLangCode
): WordToken {
  if (sourceLang === 'en') return lookupSingleWord(rawWord);
  const raw = rawWord.trim();
  const clean = normalizeSourceLookupWord(raw, sourceLang);
  const pron = sourceWordToDevanagari(clean || raw, sourceLang);
  return {
    raw,
    clean,
    pron,
    hindi: '',
    foundInDict: false,
  };
}

function normalizeForSource(raw: string, sourceLang: import('./languages').SourceLangCode): string {
  return normalizeSourceLookupWord(raw, sourceLang);
}

function pronForSource(word: string, sourceLang: import('./languages').SourceLangCode): string {
  return sourceWordToDevanagari(word, sourceLang);
}

export function translateLineForSource(
  sourceLine: string,
  index = 0,
  sourceLang: import('./languages').SourceLangCode = 'en'
): TranslatedLine {
  if (sourceLang === 'en') return translateLineToHindi(sourceLine, index);
  const trimmed = sourceLine.trim();
  const rawParts = splitSourceWords(trimmed, sourceLang);
  const words: WordToken[] = rawParts.map((raw) => {
    const clean = normalizeForSource(raw, sourceLang);
    return {
      raw,
      clean,
      pron: pronForSource(clean || raw, sourceLang),
      hindi: '',
      foundInDict: false,
    };
  });
  return {
    id: `line-${sourceLang}-${index}-${trimmed.slice(0, 16)}`,
    english: trimmed,
    pronunciation: words.map((w) => w.pron || w.raw).join(' '),
    hindi: '',
    words,
  };
}

export function translateParagraphForSource(
  paragraphText: string,
  index = 0,
  sourceLang: import('./languages').SourceLangCode = 'en'
): TranslatedParagraph {
  if (sourceLang === 'en') return translateParagraphToHindi(paragraphText, index);
  const rawPhysicalLines = paragraphText
    .split(/\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const physicalLines = rawPhysicalLines.length > 0 ? rawPhysicalLines : [''];
  const cleaned = physicalLines.join(' ').replace(/\s+/g, ' ').trim();
  const rawSentences = splitSourceSentences(cleaned);
  const sentences = rawSentences.map((s, sIdx) => translateLineForSource(s, sIdx, sourceLang));
  const paraText = sentences.map((s) => s.english).join(' ');

  const sentenceBounds: Array<{ start: number; end: number }> = [];
  let sCursor = 0;
  for (const s of sentences) {
    const idx = paraText.indexOf(s.english, sCursor);
    const start = idx !== -1 ? idx : sCursor;
    const end = start + s.english.length;
    sentenceBounds.push({ start, end });
    sCursor = end;
  }

  let wCursor = 0;
  const photoLines: PhotoLine[] = physicalLines.map((lineStr, lIdx) => {
    const rawWords = splitSourceWords(lineStr, sourceLang);
    const tokens: PhotoLineTokenSpan[] = rawWords.map((raw) => {
      const clean = normalizeForSource(raw, sourceLang);
      const token: WordToken = {
        raw,
        clean,
        pron: pronForSource(clean || raw, sourceLang),
        hindi: '',
        foundInDict: false,
      };
      const foundAt = paraText.indexOf(raw, wCursor);
      const charStart = foundAt !== -1 ? foundAt : wCursor;
      const charEnd = charStart + raw.length;
      if (foundAt !== -1) wCursor = charEnd;
      let sentenceIndex = 0;
      for (let b = 0; b < sentenceBounds.length; b++) {
        if (charStart >= sentenceBounds[b].start && charStart <= sentenceBounds[b].end) {
          sentenceIndex = b;
          break;
        }
        if (charStart > sentenceBounds[b].end) {
          sentenceIndex = Math.min(sentenceBounds.length - 1, b + 1);
        }
      }
      return { token, sentenceIndex, charStart, charEnd };
    });
    return {
      id: `para-${sourceLang}-${index}-line-${lIdx}`,
      english: lineStr,
      pronunciation: tokens.map((t) => t.token.pron || t.token.raw).join(' '),
      tokens,
    };
  });

  return {
    id: `para-${sourceLang}-${index}-${cleaned.slice(0, 16)}`,
    english: paraText,
    pronunciation: sentences.map((s) => s.pronunciation).join(' '),
    hindi: '',
    words: sentences.flatMap((s) => s.words),
    sentences,
    photoLines,
  };
}
