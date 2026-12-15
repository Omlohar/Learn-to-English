import { IRREGULAR_FORMS, LEXICON, LexiconEntry, PHRASE_MAP } from './lexicon';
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

function resolveWord(rawToken: string): ResolvedWord {
  const clean = rawToken.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
  const pron = wordToDevanagari(rawToken);

  if (!clean) {
    return { clean: '', base: '', tense: 'base', hindi: '', pron };
  }

  if (/^\d+$/.test(clean)) {
    return { clean, base: clean, tense: 'base', hindi: clean, pron };
  }

  // Direct hit
  if (LEXICON[clean]) {
    return {
      clean,
      base: clean,
      entry: LEXICON[clean],
      tense: 'base',
      hindi: LEXICON[clean].hi,
      pron: LEXICON[clean].pron,
    };
  }

  // Irregular hit
  const irr = IRREGULAR_FORMS[clean];
  if (irr && LEXICON[irr.base]) {
    const entry = LEXICON[irr.base];
    let hi = entry.hi;
    if (irr.tense === 'past' && entry.pastHi) hi = entry.pastHi;
    return {
      clean,
      base: irr.base,
      entry,
      tense: irr.tense,
      hindi: hi,
      pron,
    };
  }

  // Verb / Noun suffix stemming
  // -ies -> -y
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
      };
    }
  }
  // -es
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
      };
    }
  }
  // -s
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
      };
    }
  }
  // -ied -> -y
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
      };
    }
  }
  // -ed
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
      };
    }
  }
  // -ing
  if (clean.endsWith('ing') && clean.length > 5) {
    const s1 = clean.slice(0, -3);
    const s2 = s1 + 'e';
    const s3 = s1.length > 2 && s1[s1.length - 1] === s1[s1.length - 2] ? s1.slice(0, -1) : '';
    const match = [s1, s2, s3].find((s) => s && LEXICON[s]);
    if (match) {
      return {
        clean,
        base: match,
        entry: LEXICON[match],
        tense: 'ing',
        hindi: LEXICON[match].hi,
        pron,
      };
    }
  }
  // -ly adverbs
  if (clean.endsWith('ly') && clean.length > 4) {
    const stem = clean.slice(0, -2);
    if (LEXICON[stem]) {
      return {
        clean,
        base: stem,
        entry: { ...LEXICON[stem], pos: 'adv' },
        tense: 'base',
        hindi: `${LEXICON[stem].hi} रूप से`,
        pron,
      };
    }
  }

  // Fallback: transliterated proper noun or unknown word
  return {
    clean,
    base: clean,
    tense: 'base',
    hindi: pron || rawToken,
    pron,
  };
}

function conjugateVerbToHindi(verb: ResolvedWord, auxWords: ResolvedWord[], isNegated: boolean): string {
  const rawHi = verb.entry?.hi || verb.hindi;
  const root = rawHi.endsWith('ना') ? rawHi.slice(0, -2) : rawHi;
  const hasKama = rawHi.endsWith('करना');
  const auxSet = new Set(auxWords.map((a) => a.clean));
  const negPrefix = isNegated ? 'नहीं ' : '';

  // Modal + Verb
  if (auxSet.has('can')) {
    return `${negPrefix}${root} सकता है`;
  }
  if (auxSet.has('could')) {
    return `${negPrefix}${root} सका`;
  }
  if (auxSet.has('should') || auxSet.has('must')) {
    return `${negPrefix}${rawHi} चाहिए`;
  }
  if (auxSet.has('may') || auxSet.has('might')) {
    return `${negPrefix}${root} सकता है`;
  }
  if (auxSet.has('will') || auxSet.has('shall')) {
    return `${negPrefix}${root}ेगा`;
  }
  if (auxSet.has('would')) {
    return `${negPrefix}${root}ता था`;
  }

  // Continuous
  if (verb.tense === 'ing') {
    if (auxSet.has('was') || auxSet.has('were')) {
      return `${negPrefix}${root} रहा था`;
    }
    return `${negPrefix}${root} रहा है`;
  }

  // Perfect
  if (auxSet.has('has') || auxSet.has('have')) {
    return `${negPrefix}${root} चुका है`;
  }
  if (auxSet.has('had')) {
    return `${negPrefix}${root} चुका था`;
  }

  // Past tense
  if (verb.tense === 'past' || auxSet.has('did')) {
    if (verb.entry?.pastHi) {
      return `${negPrefix}${verb.entry.pastHi}`;
    }
    if (hasKama) {
      return `${negPrefix}${rawHi.slice(0, -4)}किया`;
    }
    return `${negPrefix}${root}ा`;
  }

  // Present simple
  if (hasKama) {
    return `${negPrefix}${rawHi.slice(0, -4)}करता है`;
  }
  if (rawHi.endsWith('ना')) {
    return `${negPrefix}${root}ता है`;
  }
  return `${negPrefix}${rawHi}`;
}

function translateClauseToHindi(clause: string): string {
  // Expand contractions
  const normalized = clause
    .split(/\s+/)
    .map((w) => {
      const lower = w.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
      return CONTRACTION_EXPANSIONS[lower] || w;
    })
    .join(' ');

  // Replace known multi-word phrases with placeholders
  let working = normalized;
  const phraseSlots: { token: string; hi: string }[] = [];
  const sortedPhrases = Object.keys(PHRASE_MAP).sort((a, b) => b.length - a.length);
  for (const phrase of sortedPhrases) {
    const regex = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    if (regex.test(working)) {
      const slotToken = `__PHRASE${phraseSlots.length}__`;
      phraseSlots.push({ token: slotToken, hi: PHRASE_MAP[phrase].hi });
      working = working.replace(regex, slotToken);
    }
  }

  const rawTokens = working.trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return '';

  // Resolve each token
  const resolved: (ResolvedWord & { isPhrase?: boolean; phraseHi?: string })[] = rawTokens.map((t) => {
    if (t.startsWith('__PHRASE') && t.endsWith('__')) {
      const slot = phraseSlots.find((p) => p.token === t);
      return {
        clean: t,
        base: t,
        tense: 'base',
        hindi: slot?.hi || '',
        pron: '',
        isPhrase: true,
        phraseHi: slot?.hi || '',
      };
    }
    return resolveWord(t);
  });

  // Check if starts with Question auxiliary (Is, Are, Do, Does, Did, Can, Will)
  let yesNoPrefix = '';
  if (
    resolved.length > 2 &&
    (resolved[0].entry?.pos === 'aux' || ['do', 'does', 'did', 'can', 'will', 'is', 'are', 'was', 'were'].includes(resolved[0].clean))
  ) {
    yesNoPrefix = 'क्या ';
  }

  // Identify prepositional phrases -> convert "prep + NP" to "NP + postposition"
  const chunks: { text: string; role: 'subj' | 'obj' | 'prep' | 'verb' | 'wh' | 'other'; raw?: ResolvedWord }[] = [];
  let i = yesNoPrefix ? 1 : 0;

  while (i < resolved.length) {
    const curr = resolved[i];
    if (curr.isPhrase) {
      chunks.push({ text: curr.phraseHi || '', role: 'other' });
      i += 1;
      continue;
    }

    // Skip "the" (usually implicit in Hindi)
    if (curr.clean === 'the') {
      i += 1;
      continue;
    }

    // Prepositional phrase: prep + up to 3 noun-phrase tokens (det/adj/noun)
    if (curr.entry?.pos === 'prep') {
      const npParts: string[] = [];
      let j = i + 1;
      while (j < resolved.length && npParts.length < 3) {
        const nxt = resolved[j];
        if (nxt.clean === 'the') {
          j += 1;
          continue;
        }
        if (
          nxt.isPhrase ||
          nxt.entry?.pos === 'det' ||
          nxt.entry?.pos === 'adj' ||
          nxt.entry?.pos === 'n' ||
          nxt.entry?.pos === 'pron' ||
          !nxt.entry
        ) {
          if (nxt.hindi) npParts.push(nxt.hindi);
          j += 1;
          // Stop after hitting a noun or pronoun
          if (nxt.entry?.pos === 'n' || nxt.entry?.pos === 'pron' || nxt.isPhrase) break;
        } else {
          break;
        }
      }
      if (npParts.length > 0) {
        chunks.push({
          text: `${npParts.join(' ')} ${curr.hindi}`.trim(),
          role: 'prep',
        });
        i = j;
        continue;
      }
    }

    if (curr.entry?.pos === 'wh') {
      chunks.push({ text: curr.hindi, role: 'wh', raw: curr });
    } else if (curr.entry?.pos === 'aux' || curr.entry?.pos === 'v') {
      chunks.push({ text: curr.hindi, role: 'verb', raw: curr });
    } else if (curr.clean === 'not' || curr.clean === 'never') {
      chunks.push({ text: curr.hindi, role: 'other', raw: curr });
    } else if (curr.hindi) {
      chunks.push({ text: curr.hindi, role: 'other', raw: curr });
    }

    i += 1;
  }

  // Find first main verb/aux cluster to reorder SVO -> SOV
  const firstVerbIdx = chunks.findIndex((c) => c.role === 'verb');
  if (firstVerbIdx === -1) {
    return `${yesNoPrefix}${chunks.map((c) => c.text).join(' ')}`.trim();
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
    } else {
      break;
    }
  }

  const objectChunks = chunks.slice(k);

  // Build Hindi verb phrase from verbCluster
  let verbHindi = '';
  if (verbCluster.length === 1) {
    const v = verbCluster[0];
    if (v.entry?.pos === 'aux') {
      const base = v.hindi;
      verbHindi = isNegated ? `नहीं ${base}` : base;
    } else {
      verbHindi = conjugateVerbToHindi(v, [], isNegated);
    }
  } else if (verbCluster.length >= 2) {
    const mainVerb = verbCluster[verbCluster.length - 1];
    const auxes = verbCluster.slice(0, -1);
    if (mainVerb.entry?.pos === 'aux' && auxes.length > 0) {
      verbHindi = `${isNegated ? 'नहीं ' : ''}${mainVerb.hindi}`;
    } else {
      verbHindi = conjugateVerbToHindi(mainVerb, auxes, isNegated);
    }
  }

  const subjectText = subjectChunks.map((c) => c.text).join(' ');
  const objectText = objectChunks.map((c) => c.text).join(' ');

  return [yesNoPrefix + subjectText, objectText, verbHindi]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export function translateLineToHindi(englishLine: string, index = 0): TranslatedLine {
  const trimmed = englishLine.trim();
  const trailingPunctMatch = trimmed.match(/([.!?]+)$/);
  const punct = trailingPunctMatch ? trailingPunctMatch[1] : '';
  const body = punct ? trimmed.slice(0, -punct.length) : trimmed;

  // Split by coordinating conjunctions (, and / , but / , because / ; ) for cleaner clause-by-clause SOV translation
  const clauseParts = body.split(/(\s*,\s*(?:and|but|so|because|while)\s+|\s*;\s*|\s+\band\b\s+|\s+\bbut\b\s+|\s+\bbecause\b\s+)/i);
  const translatedParts = clauseParts.map((part) => {
    const lower = part.trim().toLowerCase();
    if (lower === 'and' || lower === ', and') return 'और';
    if (lower === 'but' || lower === ', but') return 'लेकिन';
    if (lower === 'so' || lower === ', so') return 'इसलिए';
    if (lower === 'because' || lower === ', because') return 'क्योंकि';
    if (lower === 'while' || lower === ', while') return 'जबकि';
    if (part.trim() === ';') return ';';
    return translateClauseToHindi(part);
  });

  let hindiSentence = translatedParts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (punct === '?') hindiSentence += '?';
  else if (punct === '!') hindiSentence += '!';
  else if (hindiSentence) hindiSentence += '।';

  // Word-by-word breakdown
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
        foundInDict: Boolean(r.entry),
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

export interface TranslatedParagraph {
  id: string;
  english: string;
  pronunciation: string;
  hindi: string;
  words: WordToken[];
  sentences: TranslatedLine[];
}

export function translateParagraphToHindi(paragraphText: string, index = 0): TranslatedParagraph {
  const cleaned = paragraphText.replace(/\s+/g, ' ').trim();
  const rawSentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [cleaned];

  const translatedSentences = rawSentences
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s, sIdx) => translateLineToHindi(s, sIdx));

  return {
    id: `para-${index}-${cleaned.slice(0, 16)}`,
    english: translatedSentences.map((s) => s.english).join(' '),
    pronunciation: translatedSentences.map((s) => s.pronunciation).join(' '),
    hindi: translatedSentences.map((s) => s.hindi).join(' '),
    words: translatedSentences.flatMap((s) => s.words),
    sentences: translatedSentences,
  };
}
