import { IRREGULAR_FORMS, LEXICON } from './lexicon';

const DIGIT_WORDS: Record<string, string> = {
  '0': 'ज़ीरो',
  '1': 'वन',
  '2': 'टू',
  '3': 'थ्री',
  '4': 'फ़ोर',
  '5': 'फ़ाइव',
  '6': 'सिक्स',
  '7': 'सेवन',
  '8': 'एट',
  '9': 'नाइन',
};

const SPECIAL_PRONUNCIATIONS: Record<string, string> = {
  // Irregular verbs & common tricky spellings
  once: 'वन्स',
  twice: 'ट्वाइस',
  says: 'सेज़',
  said: 'सेड',
  was: 'वॉज़',
  were: 'वर',
  been: 'बीन',
  had: 'हैड',
  did: 'डिड',
  done: 'डन',
  went: 'वेंट',
  gone: 'गॉन',
  came: 'केम',
  saw: 'सॉ',
  seen: 'सीन',
  ate: 'एट',
  eaten: 'ईटन',
  drank: 'ड्रैंक',
  drunk: 'ड्रंक',
  took: 'टुक',
  taken: 'टेकन',
  gave: 'गेव',
  given: 'गिवन',
  got: 'गॉट',
  gotten: 'गॉटन',
  made: 'मेड',
  told: 'टोल्ड',
  knew: 'न्यू',
  known: 'नोन',
  thought: 'थॉट',
  found: 'फ़ाउंड',
  felt: 'फ़ेल्ट',
  left: 'लेफ़्ट',
  kept: 'केप्ट',
  slept: 'स्लेप्ट',
  brought: 'ब्रॉट',
  bought: 'बॉट',
  caught: 'कॉट',
  taught: 'टॉट',
  fought: 'फ़ॉट',
  flew: 'फ़्ल्यू',
  flown: 'फ़्लोन',
  grew: 'ग्र्यू',
  grown: 'ग्रोन',
  drew: 'ड्र्यू',
  drawn: 'ड्रॉन',
  wrote: 'रोट',
  written: 'रिटन',
  spoke: 'स्पोक',
  spoken: 'स्पोकन',
  broke: 'ब्रोक',
  broken: 'ब्रोकन',
  chose: 'चोज़',
  chosen: 'चोज़न',
  sat: 'सैट',
  stood: 'स्टुड',
  ran: 'रैन',
  swam: 'स्वैम',
  swum: 'स्वम',
  sang: 'सैंग',
  sung: 'संग',
  began: 'बिगैन',
  begun: 'बिगन',
  fell: 'फ़ेल',
  fallen: 'फ़ॉलन',
  held: 'हेल्ड',
  heard: 'हर्ड',
  met: 'मेट',
  sent: 'सेंट',
  spent: 'स्पेंट',
  built: 'बिल्ट',
  lost: 'लॉस्ट',
  won: 'वन',
  rose: 'रोज़',
  risen: 'राइज़न',
  shone: 'शोन',
  wore: 'वोर',
  worn: 'वोर्न',
  dropped: 'ड्रॉप्ड',
  stopped: 'स्टॉप्ड',
  running: 'रनिंग',
  swimming: 'स्विमिंग',
  sitting: 'सिटिंग',
  getting: 'गेटिंग',
  putting: 'पुटिंग',
  lying: 'लाइंग',
  dying: 'डाइंग',
  tying: 'टाइंग',
  studied: 'स्टडीड',
  carried: 'कैरीड',
  tried: 'ट्राइड',
  cried: 'क्राइड',
  replied: 'रिप्लाइड',
  happily: 'हैपिली',
  gently: 'जेंटली',
  simply: 'सिंपली',
  easily: 'ईज़िली',
  farmer: 'फ़ार्मर',
  helper: 'हेल्पर',
  visitor: 'विज़िटर',
  actor: 'ऐक्टर',
  teacher: 'टीचर',
  reader: 'रीडर',
  writer: 'राइटर',
  children: 'चिल्ड्रेन',
  men: 'मेन',
  women: 'विमेन',
  people: 'पीपल',
  feet: 'फ़ीट',
  teeth: 'टीथ',
  mice: 'माइस',
  geese: 'गीज़',
  leaves: 'लीव्ज़',
  wolves: 'वुल्व्ज़',
  knives: 'नाइव्ज़',
  shelves: 'शेल्व्ज़',
  loaves: 'लोव्ज़',
  thieves: 'थीव्ज़',
  scarves: 'स्कार्व्ज़',
  halves: 'हाव्ज़',
  calves: 'काव्ज़',
  lives: 'लाइव्ज़',
  wives: 'वाइव्ज़',
  bigger: 'बिगर',
  biggest: 'बिगेस्ट',
  happier: 'हैपियर',
  happiest: 'हैपिएस्ट',
  easier: 'ईज़ियर',
  easiest: 'ईज़िएस्ट',
  better: 'बेटर',
  best: 'बेस्ट',
  worse: 'वर्स',
  worst: 'वर्स्ट',
  comfortable: 'कम्फ़र्टेबल',
  muddy: 'मडी',
  sunny: 'सनी',
  shady: 'शेडी',
  rainy: 'रेनी',
  cloudy: 'क्लाउडी',
  windy: 'विंडी',
  retell: 'रीटेल',
  unhappy: 'अनहैपी',
  misunderstand: 'मिसअंडरस्टैंड',
  movement: 'मूवमेंट',
  darkness: 'डार्कनेस',
  kindness: 'काइंडनेस',
  helpful: 'हेल्पफ़ुल',
  careless: 'केयरलेस',
};

const CONTRACTIONS_PRON: Record<string, string> = {
  "don't": 'डोन्ट',
  "doesn't": 'डज़न्ट',
  "didn't": 'डिडन्ट',
  "can't": 'कान्ट',
  cannot: 'कैनॉट',
  "couldn't": 'कुडन्ट',
  "won't": 'वोन्ट',
  "wouldn't": 'वुडन्ट',
  "shouldn't": 'शुडन्ट',
  "isn't": 'इज़न्ट',
  "aren't": 'आरन्ट',
  "wasn't": 'वॉज़न्ट',
  "weren't": 'वरन्ट',
  "haven't": 'हैवन्ट',
  "hasn't": 'हैज़न्ट',
  "hadn't": 'हैडन्ट',
  "i'm": 'आइ एम',
  "it's": 'इट्स',
  "that's": 'दैट्स',
  "there's": 'देयर्स',
  "he's": 'हीज़',
  "she's": 'शीज़',
  "we're": 'वी आर',
  "they're": 'दे आर',
  "you're": 'यू आर',
  "i'll": 'आइल',
  "we'll": 'वील',
  "they'll": 'देल',
  "you'll": 'यूल',
  "he'll": 'हील',
  "she'll": 'शील',
  "it'll": 'इटल',
  "i've": 'आइव',
  "we've": 'वीव',
  "they've": 'देव',
  "you've": 'यूव',
  "let's": 'लेट्स',
  "what's": 'वॉट्स',
  "who's": 'हूज़',
  "where's": 'वेयर्स',
  "o'clock": 'ओ क्लॉक',
};

function isVowel(ch: string): boolean {
  return 'aeiouy'.includes(ch);
}

const VOWEL_MATRA: Record<string, string> = {
  a: '',
  aa: 'ा',
  i: 'ि',
  ee: 'ी',
  u: 'ु',
  oo: 'ू',
  e: 'े',
  ai: 'ै',
  o: 'ो',
  au: 'ौ',
};

const VOWEL_INDEP: Record<string, string> = {
  a: 'अ',
  aa: 'आ',
  i: 'इ',
  ee: 'ई',
  u: 'उ',
  oo: 'ऊ',
  e: 'ए',
  ai: 'ऐ',
  o: 'ओ',
  au: 'ऑ',
};

/**
 * Checks whether a Devanagari string ends with a vowel matra or independent vowel letter
 * (so we NEVER append an invalid halant `्` directly onto a vowel).
 */
function endsWithDevanagariVowel(s: string): boolean {
  if (!s) return false;
  const last = s[s.length - 1];
  return 'ािीुूृेैोौअआइईउऊएऐओऔॉॅ'.includes(last);
}

function appendPluralPron(basePron: string): string {
  if (!basePron) return '';
  if (basePron.endsWith('ज़') || basePron.endsWith('स') || basePron.endsWith('श') || basePron.endsWith('च') || basePron.endsWith('ज')) {
    return `${basePron}ेज़`;
  }
  if (endsWithDevanagariVowel(basePron)) {
    return `${basePron}ज़`;
  }
  return `${basePron}्स`;
}

function appendEdPron(basePron: string): string {
  if (!basePron) return '';
  if (basePron.endsWith('ट') || basePron.endsWith('ड')) {
    return `${basePron}ेड`;
  }
  if (endsWithDevanagariVowel(basePron)) {
    return `${basePron}ड`;
  }
  return `${basePron}्ड`;
}

function appendIngPron(basePron: string): string {
  if (!basePron) return '';
  if (endsWithDevanagariVowel(basePron)) {
    return `${basePron}इंग`;
  }
  return `${basePron}िंग`;
}

type Phoneme = { type: 'C'; val: string } | { type: 'V'; key: keyof typeof VOWEL_MATRA; raw?: string };

/**
 * Proper Devanagari matra-based phonetic converter (uses matras + halant instead of raw detached vowels).
 */
function phoneticRulesToDevanagari(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';

  // Silent prefixes
  if (w.startsWith('kn')) w = 'n' + w.slice(2);
  if (w.startsWith('wr')) w = 'r' + w.slice(2);
  if (w.startsWith('gn')) w = 'n' + w.slice(2);
  if (w.startsWith('ps')) w = 's' + w.slice(2);
  if (w.startsWith('wh')) w = 'w' + w.slice(2);

  // Common endings separated first
  let suffixPron = '';
  if (w.length > 6 && w.endsWith('tion')) {
    w = w.slice(0, -4);
    suffixPron = 'शन';
  } else if (w.length > 6 && w.endsWith('sion')) {
    w = w.slice(0, -4);
    suffixPron = 'ज़न';
  } else if (w.length > 6 && w.endsWith('ment')) {
    w = w.slice(0, -4);
    suffixPron = 'मेंट';
  } else if (w.length > 6 && w.endsWith('ness')) {
    w = w.slice(0, -4);
    suffixPron = 'नेस';
  } else if (w.length > 6 && w.endsWith('able')) {
    w = w.slice(0, -4);
    suffixPron = 'एबल';
  } else if (w.length > 6 && w.endsWith('ible')) {
    w = w.slice(0, -4);
    suffixPron = 'इबल';
  } else if (w.length > 5 && w.endsWith('ful')) {
    w = w.slice(0, -3);
    suffixPron = 'फ़ुल';
  } else if (w.length > 5 && w.endsWith('less')) {
    w = w.slice(0, -4);
    suffixPron = 'लेस';
  } else if (w.length > 5 && w.endsWith('ing')) {
    w = w.slice(0, -3);
    suffixPron = 'इंग';
  } else if (w.length > 4 && w.endsWith('ly')) {
    w = w.slice(0, -2);
    suffixPron = 'ली';
  }

  // Trailing silent e (magic e)
  let magicE = false;
  if (
    w.length >= 4 &&
    w.endsWith('e') &&
    !w.endsWith('ee') &&
    !w.endsWith('le') &&
    !w.endsWith('ce') &&
    !w.endsWith('ge') &&
    !w.endsWith('se') &&
    !w.endsWith('ze') &&
    !isVowel(w[w.length - 2]) &&
    isVowel(w[w.length - 3])
  ) {
    magicE = true;
    w = w.slice(0, -1);
  }

  const phonemes: Phoneme[] = [];
  let i = 0;

  while (i < w.length) {
    const rest = w.slice(i);
    const ch = w[i];
    const next = w[i + 1] || '';

    if (rest.startsWith('igh')) {
      phonemes.push({ type: 'V', key: 'aa', raw: 'आइ' });
      i += 3;
      continue;
    }
    if (rest.startsWith('ough') || rest.startsWith('augh')) {
      phonemes.push({ type: 'V', key: 'au' });
      i += 4;
      continue;
    }
    if (rest.startsWith('tch')) {
      phonemes.push({ type: 'C', val: 'च' });
      i += 3;
      continue;
    }
    if (rest.startsWith('dge')) {
      phonemes.push({ type: 'C', val: 'ज' });
      i += 3;
      continue;
    }
    if (rest.startsWith('sh')) {
      phonemes.push({ type: 'C', val: 'श' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ch')) {
      phonemes.push({ type: 'C', val: 'च' });
      i += 2;
      continue;
    }
    if (rest.startsWith('th')) {
      const voiced =
        i === 0 &&
        (w === 'th' ||
          w.startsWith('the') ||
          w.startsWith('tha') ||
          w.startsWith('thi') ||
          w.startsWith('tho'));
      phonemes.push({ type: 'C', val: voiced ? 'द' : 'थ' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ph')) {
      phonemes.push({ type: 'C', val: 'फ़' });
      i += 2;
      continue;
    }
    if (rest.startsWith('qu')) {
      phonemes.push({ type: 'C', val: 'क्व' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ck')) {
      phonemes.push({ type: 'C', val: 'क' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ng')) {
      phonemes.push({ type: 'C', val: 'ंग' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ee') || rest.startsWith('ea')) {
      phonemes.push({ type: 'V', key: 'ee' });
      i += 2;
      continue;
    }
    if (rest.startsWith('oo')) {
      phonemes.push({ type: 'V', key: 'oo' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ai') || rest.startsWith('ay')) {
      phonemes.push({ type: 'V', key: 'e' });
      i += 2;
      continue;
    }
    if (rest.startsWith('oa')) {
      phonemes.push({ type: 'V', key: 'o' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ou')) {
      phonemes.push({ type: 'V', key: 'au', raw: 'ाउ' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ow')) {
      if (i >= w.length - 2) {
        phonemes.push({ type: 'V', key: 'o' });
      } else {
        phonemes.push({ type: 'V', key: 'au', raw: 'ाउ' });
      }
      i += 2;
      continue;
    }
    if (rest.startsWith('oi') || rest.startsWith('oy')) {
      phonemes.push({ type: 'V', key: 'au', raw: 'ॉय' });
      i += 2;
      continue;
    }
    if (rest.startsWith('au') || rest.startsWith('aw')) {
      phonemes.push({ type: 'V', key: 'au' });
      i += 2;
      continue;
    }
    if (rest.startsWith('ar')) {
      phonemes.push({ type: 'V', key: 'aa' });
      phonemes.push({ type: 'C', val: 'र' });
      i += 2;
      continue;
    }
    if (rest.startsWith('er') || rest.startsWith('ir') || rest.startsWith('ur')) {
      phonemes.push({ type: 'V', key: 'a' });
      phonemes.push({ type: 'C', val: 'र' });
      i += 2;
      continue;
    }
    if (rest.startsWith('or')) {
      phonemes.push({ type: 'V', key: 'au' });
      phonemes.push({ type: 'C', val: 'र' });
      i += 2;
      continue;
    }

    // Double consonants -> single sound
    if (ch === next && !isVowel(ch)) {
      i += 1;
      continue;
    }

    if (ch === 'a') {
      if (magicE && i === w.length - 2) phonemes.push({ type: 'V', key: 'e' });
      else if (i === 0) phonemes.push({ type: 'V', key: 'ai' });
      else phonemes.push({ type: 'V', key: 'a' });
      i += 1;
      continue;
    }
    if (ch === 'e') {
      if (i === w.length - 1 && w.length > 2) {
        // silent trailing e
      } else if (magicE && i === w.length - 2) {
        phonemes.push({ type: 'V', key: 'ee' });
      } else {
        phonemes.push({ type: 'V', key: 'e' });
      }
      i += 1;
      continue;
    }
    if (ch === 'i') {
      if (magicE && i === w.length - 2) phonemes.push({ type: 'V', key: 'aa', raw: 'ाइ' });
      else phonemes.push({ type: 'V', key: 'i' });
      i += 1;
      continue;
    }
    if (ch === 'o') {
      if (magicE && i === w.length - 2) phonemes.push({ type: 'V', key: 'o' });
      else phonemes.push({ type: 'V', key: 'au' });
      i += 1;
      continue;
    }
    if (ch === 'u') {
      if (magicE && i === w.length - 2) phonemes.push({ type: 'V', key: 'oo', raw: 'यू' });
      else phonemes.push({ type: 'V', key: 'a' });
      i += 1;
      continue;
    }
    if (ch === 'y') {
      if (i === 0) phonemes.push({ type: 'C', val: 'य' });
      else if (i === w.length - 1) phonemes.push({ type: 'V', key: 'ee' });
      else phonemes.push({ type: 'V', key: 'i' });
      i += 1;
      continue;
    }

    const consonantMap: Record<string, string> = {
      b: 'ब',
      c: 'eiy'.includes(next) ? 'स' : 'क',
      d: 'ड',
      f: 'फ़',
      g: 'eiy'.includes(next) ? 'ज' : 'ग',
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
      t: 'ट',
      v: 'व',
      w: 'व',
      x: 'क्स',
      z: 'ज़',
    };

    if (consonantMap[ch]) {
      phonemes.push({ type: 'C', val: consonantMap[ch] });
    }
    i += 1;
  }

  // Assemble phonemes into valid Devanagari syllables with proper matras & halant
  let out = '';
  for (let p = 0; p < phonemes.length; p++) {
    const cur = phonemes[p];
    const prev = p > 0 ? phonemes[p - 1] : null;
    const nxt = p + 1 < phonemes.length ? phonemes[p + 1] : null;

    if (cur.type === 'C') {
      // Join consecutive consonants with halant except nasal/multi-char clusters
      const isClusterNext = nxt && nxt.type === 'C' && cur.val !== 'ंग' && cur.val !== 'क्स' && p < phonemes.length - 2;
      if (isClusterNext && p === 0) {
        out += `${cur.val}्`;
      } else {
        out += cur.val;
      }
    } else {
      // Vowel phoneme
      if (prev && prev.type === 'C') {
        if (cur.raw === 'ाइ') out += 'ाइ';
        else if (cur.raw === 'ाउ') out += 'ाउ';
        else if (cur.raw === 'ॉय') out += 'ॉय';
        else if (cur.raw === 'यू') out += '्यू';
        else if (cur.raw === 'आइ') out += 'ाइ';
        else out += VOWEL_MATRA[cur.key] ?? '';
      } else {
        if (cur.raw === 'ाइ' || cur.raw === 'आइ') out += 'आइ';
        else if (cur.raw === 'ाउ') out += 'आउ';
        else if (cur.raw === 'ॉय') out += 'ऑय';
        else if (cur.raw === 'यू') out += 'यू';
        else out += VOWEL_INDEP[cur.key] ?? '';
      }
    }
  }

  if (suffixPron) {
    if (suffixPron === 'इंग') return appendIngPron(out);
    if (suffixPron === 'ली' && out.endsWith('ट')) return `${out}ली`;
    return out + suffixPron;
  }
  return out;
}

export function wordToDevanagari(rawWord: string): string {
  const lowerRaw = rawWord.toLowerCase().replace(/[’‘]/g, "'");
  const clean = lowerRaw.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!clean) return '';

  // Pure number
  if (/^\d+$/.test(clean)) {
    if (clean.length === 1) return DIGIT_WORDS[clean] || clean;
    return clean;
  }

  // Exact contraction hit first
  if (CONTRACTIONS_PRON[clean]) return CONTRACTIONS_PRON[clean];

  // Hand-tuned special pronunciation (irregulars, tough spellings)
  if (SPECIAL_PRONUNCIATIONS[clean]) return SPECIAL_PRONUNCIATIONS[clean];

  // Direct lexicon hit
  if (LEXICON[clean]?.pron) {
    return LEXICON[clean].pron;
  }

  // Irregular forms with explicit pronunciation
  const irr = IRREGULAR_FORMS[clean];
  if (irr?.pron) return irr.pron;

  // Possessive forms ("crow's" -> "क्रोज़", "farmer's" -> "फ़ार्मर्ज़")
  if (clean.endsWith("'s") && clean.length > 3) {
    const root = clean.slice(0, -2);
    const rootPron = wordToDevanagari(root);
    if (rootPron) return appendPluralPron(rootPron);
  }

  // Hyphenated compound words ("well-known" -> "वेल-नोन", "one-by-one" -> "वन-बाइ-वन")
  if (clean.includes('-')) {
    const parts = clean.split('-').filter(Boolean);
    if (parts.length >= 2) {
      return parts.map((p) => wordToDevanagari(p)).filter(Boolean).join('-');
    }
  }

  // Inflected forms from lexicon (with proper matra/halant joining)
  if (clean.endsWith('ves') && clean.length > 4) {
    const base = clean.slice(0, -3);
    const stemF = LEXICON[base + 'f'] || LEXICON[base + 'fe'];
    if (stemF) {
      const p = stemF.pron.replace(/फ़$/, '');
      return `${p}व्ज़`;
    }
  }
  if (clean.endsWith('ies') && clean.length > 4) {
    const stemIes = clean.slice(0, -3) + 'y';
    if (LEXICON[stemIes]) return appendPluralPron(LEXICON[stemIes].pron);
  }
  if (clean.endsWith('es') && clean.length > 3) {
    const stemEs = clean.slice(0, -2);
    if (LEXICON[stemEs]) return appendPluralPron(LEXICON[stemEs].pron);
  }
  if (clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 3) {
    const stem = clean.slice(0, -1);
    if (LEXICON[stem]) return appendPluralPron(LEXICON[stem].pron);
  }
  if (clean.endsWith('ied') && clean.length > 4) {
    const stem = clean.slice(0, -3) + 'y';
    if (LEXICON[stem]) return appendEdPron(LEXICON[stem].pron);
  }
  if (clean.endsWith('ed') && clean.length > 4) {
    const s1 = clean.slice(0, -2);
    const s2 = clean.slice(0, -1);
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match) return appendEdPron(LEXICON[match].pron);
  }
  if (clean.endsWith('ing') && clean.length > 5) {
    const s1 = clean.slice(0, -3);
    const s2 = s1 + 'e';
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match) return appendIngPron(LEXICON[match].pron);
  }
  if (clean.endsWith('ly') && clean.length > 4) {
    const s1 = clean.slice(0, -2);
    const s2 = s1.endsWith('i') ? s1.slice(0, -1) + 'y' : '';
    const match = [s1, s2].find((s) => s && LEXICON[s]);
    if (match) return `${LEXICON[match].pron}ली`;
  }
  if (clean.endsWith('ness') && clean.length > 6) {
    const s1 = clean.slice(0, -4);
    if (LEXICON[s1]) return `${LEXICON[s1].pron}नेस`;
  }
  if (clean.endsWith('ment') && clean.length > 6) {
    const s1 = clean.slice(0, -4);
    if (LEXICON[s1]) return `${LEXICON[s1].pron}मेंट`;
  }
  if (clean.endsWith('ful') && clean.length > 5) {
    const s1 = clean.slice(0, -3);
    if (LEXICON[s1]) return `${LEXICON[s1].pron}फ़ुल`;
  }
  if (clean.endsWith('less') && clean.length > 6) {
    const s1 = clean.slice(0, -4);
    if (LEXICON[s1]) return `${LEXICON[s1].pron}लेस`;
  }

  // Common prefixes with known root in dictionary
  const prefixProns: Array<{ p: string; pr: string }> = [
    { p: 'un', pr: 'अन' },
    { p: 're', pr: 'री' },
    { p: 'dis', pr: 'डिस' },
    { p: 'mis', pr: 'मिस' },
    { p: 'im', pr: 'इम' },
    { p: 'in', pr: 'इन' },
  ];
  for (const rule of prefixProns) {
    if (clean.startsWith(rule.p) && clean.length > rule.p.length + 3) {
      const rest = clean.slice(rule.p.length);
      if (LEXICON[rest]?.pron) return `${rule.pr}${LEXICON[rest].pron}`;
    }
  }

  return phoneticRulesToDevanagari(clean);
}

export function lineToDevanagari(line: string): string {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  const converted = tokens.map((tok) => {
    const trailingMatch = tok.match(/([.,!?;:]+)$/);
    const punct = trailingMatch ? trailingMatch[1] : '';
    const wordPart = punct ? tok.slice(0, -punct.length) : tok;
    const pron = wordToDevanagari(wordPart);
    const hindiPunct = punct === '.' ? '।' : punct;
    return pron ? `${pron}${hindiPunct}` : tok;
  });
  return converted.join(' ');
}

export function splitWordForPractice(rawWord: string): {
  chunksEn: string[];
  chunksPron: string[];
} {
  const trimmed = rawWord.toLowerCase().trim();
  if (trimmed.includes('-')) {
    const parts = trimmed.split('-').map((p) => p.replace(/[^a-z]/g, '')).filter(Boolean);
    if (parts.length >= 2) {
      return {
        chunksEn: parts,
        chunksPron: parts.map((p) => wordToDevanagari(p) || p),
      };
    }
  }
  if (trimmed === "o'clock") {
    return {
      chunksEn: ['o', 'clock'],
      chunksPron: ['ओ', 'क्लॉक'],
    };
  }

  const clean = trimmed.replace(/[^a-z]/g, '');
  if (!clean) return { chunksEn: [], chunksPron: [] };
  if (clean.length <= 4) {
    return {
      chunksEn: [clean],
      chunksPron: [wordToDevanagari(clean)],
    };
  }

  // Split around vowel-consonant boundaries while keeping common digraphs & suffixes intact
  const rough = clean
    .replace(/(fully|tion|sion|ment|ness|able|ible|ful|less|ing|ed)$/gi, '|$1')
    .replace(/([bcdfghjklmnpqrstvwxyz])([aeiouy]+[bcdfghjklmnpqrstvwxyz]{1,2})(?=[aeiouy])/gi, '$1$2|')
    .replace(/([aeiouy])([bcdfghjklmnpqrstvwxyz])([bcdfghjklmnpqrstvwxyz][aeiouy])/gi, '$1$2|$3');

  const rawChunks = rough
    .split('|')
    .map((c) => c.trim())
    .filter(Boolean);

  // Merge tiny 1-letter fragments with adjacent chunk for cleaner speaking
  const merged: string[] = [];
  for (const part of rawChunks) {
    if (merged.length > 0 && (part.length === 1 || !/[aeiouy]/.test(part))) {
      merged[merged.length - 1] += part;
    } else if (merged.length === 1 && merged[0].length === 1) {
      merged[0] += part;
    } else {
      merged.push(part);
    }
  }

  const chunksEn = merged.length > 0 ? merged : [clean];
  const chunksPron = chunksEn.map((chunk) => phoneticRulesToDevanagari(chunk) || chunk);
  return { chunksEn, chunksPron };
}
