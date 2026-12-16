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

function isVowel(ch: string): boolean {
  return 'aeiouy'.includes(ch);
}

function phoneticRulesToDevanagari(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';

  // Handle common silent prefixes
  if (w.startsWith('kn')) w = 'n' + w.slice(2);
  if (w.startsWith('wr')) w = 'r' + w.slice(2);
  if (w.startsWith('gn')) w = 'n' + w.slice(2);
  if (w.startsWith('ps')) w = 's' + w.slice(2);
  if (w.startsWith('wh')) w = 'w' + w.slice(2);

  // Handle trailing silent e (CVCe magic e)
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

  // Handle suffixes first if long word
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

  let out = '';
  let i = 0;

  while (i < w.length) {
    const rest = w.slice(i);
    const ch = w[i];
    const next = w[i + 1] || '';

    // Multi-letter patterns
    if (rest.startsWith('igh')) {
      out += 'आइ';
      i += 3;
      continue;
    }
    if (rest.startsWith('ough')) {
      out += 'ऑ';
      i += 4;
      continue;
    }
    if (rest.startsWith('augh')) {
      out += 'ऑ';
      i += 4;
      continue;
    }
    if (rest.startsWith('tch')) {
      out += 'च';
      i += 3;
      continue;
    }
    if (rest.startsWith('dge')) {
      out += 'ज';
      i += 3;
      continue;
    }
    if (rest.startsWith('sh')) {
      out += 'श';
      i += 2;
      continue;
    }
    if (rest.startsWith('ch')) {
      out += 'च';
      i += 2;
      continue;
    }
    if (rest.startsWith('th')) {
      // Initial function words tend to be 'द', content words 'थ'
      out += i === 0 && (w === 'th' || w.startsWith('the') || w.startsWith('tha') || w.startsWith('thi') || w.startsWith('tho')) ? 'द' : 'थ';
      i += 2;
      continue;
    }
    if (rest.startsWith('ph')) {
      out += 'फ़';
      i += 2;
      continue;
    }
    if (rest.startsWith('qu')) {
      out += 'क्व';
      i += 2;
      continue;
    }
    if (rest.startsWith('ck')) {
      out += 'क';
      i += 2;
      continue;
    }
    if (rest.startsWith('ng')) {
      out += 'ंग';
      i += 2;
      continue;
    }
    if (rest.startsWith('ee') || rest.startsWith('ea')) {
      out += 'ई';
      i += 2;
      continue;
    }
    if (rest.startsWith('oo')) {
      out += 'ऊ';
      i += 2;
      continue;
    }
    if (rest.startsWith('ai') || rest.startsWith('ay')) {
      out += 'ए';
      i += 2;
      continue;
    }
    if (rest.startsWith('oa')) {
      out += 'ओ';
      i += 2;
      continue;
    }
    if (rest.startsWith('ou')) {
      out += 'आउ';
      i += 2;
      continue;
    }
    if (rest.startsWith('ow')) {
      out += i >= w.length - 2 ? 'ओ' : 'आउ';
      i += 2;
      continue;
    }
    if (rest.startsWith('oi') || rest.startsWith('oy')) {
      out += 'ऑय';
      i += 2;
      continue;
    }
    if (rest.startsWith('au') || rest.startsWith('aw')) {
      out += 'ऑ';
      i += 2;
      continue;
    }
    if (rest.startsWith('ar')) {
      out += 'आर';
      i += 2;
      continue;
    }
    if (rest.startsWith('er') || rest.startsWith('ir') || rest.startsWith('ur')) {
      out += 'अर';
      i += 2;
      continue;
    }
    if (rest.startsWith('or')) {
      out += 'ऑर';
      i += 2;
      continue;
    }

    // Double consonants -> single sound
    if (ch === next && !isVowel(ch)) {
      i += 1;
      continue;
    }

    // Vowels
    if (ch === 'a') {
      if (magicE && i === w.length - 2) out += 'ए';
      else if (i === 0) out += 'ऐ';
      else out += 'अ';
      i += 1;
      continue;
    }
    if (ch === 'e') {
      if (i === w.length - 1 && w.length > 2) {
        // silent trailing e
      } else if (magicE && i === w.length - 2) {
        out += 'ई';
      } else if (i === 0) {
        out += 'ए';
      } else {
        out += 'ए';
      }
      i += 1;
      continue;
    }
    if (ch === 'i') {
      if (magicE && i === w.length - 2) out += 'आइ';
      else out += 'इ';
      i += 1;
      continue;
    }
    if (ch === 'o') {
      if (magicE && i === w.length - 2) out += 'ओ';
      else if (i === 0) out += 'ऑ';
      else out += 'ऑ';
      i += 1;
      continue;
    }
    if (ch === 'u') {
      if (magicE && i === w.length - 2) out += 'यू';
      else if (i === 0) out += 'अ';
      else out += 'अ';
      i += 1;
      continue;
    }
    if (ch === 'y') {
      if (i === 0) out += 'य';
      else if (i === w.length - 1) out += 'ई';
      else out += 'इ';
      i += 1;
      continue;
    }

    // Consonants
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

    out += consonantMap[ch] ?? '';
    i += 1;
  }

  return (out + suffixPron).replace(/अ$/, '') || out + suffixPron;
}

export function wordToDevanagari(rawWord: string): string {
  const clean = rawWord.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!clean) return '';

  // Pure number
  if (/^\d+$/.test(clean)) {
    if (clean.length === 1) return DIGIT_WORDS[clean] || clean;
    return clean;
  }

  // Direct lexicon hit
  if (LEXICON[clean]?.pron) {
    return LEXICON[clean].pron;
  }

  // Contractions
  const contractions: Record<string, string> = {
    "don't": 'डोन्ट',
    "doesn't": 'डज़न्ट',
    "didn't": 'डिडन्ट',
    "can't": 'कान्ट',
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
    "i've": 'आइव',
    "let's": 'लेट्स',
  };
  const lowerRaw = rawWord.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
  if (contractions[lowerRaw]) return contractions[lowerRaw];

  // Inflected forms from lexicon
  if (clean.endsWith('s') && clean.length > 3) {
    const stem = clean.slice(0, -1);
    if (LEXICON[stem]) return `${LEXICON[stem].pron}्स`;
    if (clean.endsWith('es')) {
      const stemEs = clean.slice(0, -2);
      if (LEXICON[stemEs]) return `${LEXICON[stemEs].pron}ेज़`;
    }
    if (clean.endsWith('ies')) {
      const stemIes = clean.slice(0, -3) + 'y';
      if (LEXICON[stemIes]) return `${LEXICON[stemIes].pron}ज़`;
    }
  }

  if (clean.endsWith('ed') && clean.length > 4) {
    const stem1 = clean.slice(0, -2);
    const stem2 = clean.slice(0, -1);
    if (LEXICON[stem1]) return `${LEXICON[stem1].pron}्ड`;
    if (LEXICON[stem2]) return `${LEXICON[stem2].pron}्ड`;
  }

  if (clean.endsWith('ing') && clean.length > 5) {
    const stem1 = clean.slice(0, -3);
    const stem2 = stem1 + 'e';
    if (LEXICON[stem1]) return `${LEXICON[stem1].pron}िंग`;
    if (LEXICON[stem2]) return `${LEXICON[stem2].pron}िंग`;
  }

  // Irregular lookup
  if (IRREGULAR_FORMS[clean]) {
    const base = IRREGULAR_FORMS[clean].base;
    if (LEXICON[base] && clean === base) return LEXICON[base].pron;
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
  const clean = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return { chunksEn: [], chunksPron: [] };
  if (clean.length <= 4) {
    return {
      chunksEn: [clean],
      chunksPron: [wordToDevanagari(clean)],
    };
  }

  // Split around vowel-consonant boundaries while keeping common digraphs intact
  const rough = clean
    .replace(/(tion|sion|ment|ness|able|ful|less|ing|ed)$/gi, '|$1')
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
