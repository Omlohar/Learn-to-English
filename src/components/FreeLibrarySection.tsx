import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Download,
  Globe,
  Loader2,
  Search,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { OFFLINE_STARTER_ITEMS } from '../data/offlineStarterLibrary';
import { BookRecord, SplitChapterDraft, splitBookTextIntoChapters } from '../engine/booksDb';
import {
  FREE_LIBRARY_LANGUAGES,
  FreeLibraryItem,
  FreeLibrarySource,
  fetchFreeLibraryText,
  mapLibLangToSourceLang,
  searchFreeLibrary,
} from '../engine/freeLibrary';
import { SourceLangCode, SourceLangSelection } from '../engine/languages';
import { useUiLang } from '../engine/uiLang';

interface FreeLibrarySectionProps {
  preferOnline?: boolean;
  onReadText: (title: string, rawText: string, sourceLang: SourceLangCode) => void;
  onCreateBook: (
    title: string,
    defaultSourceLang: SourceLangSelection,
    initialChapters: SplitChapterDraft[],
    category?: string
  ) => BookRecord;
  onOpenBook?: (bookId: string) => void;
}

const SOURCES: Array<{
  id: FreeLibrarySource;
  labelEn: string;
  labelGu: string;
  labelHi: string;
  online: boolean;
}> = [
  { id: 'gutenberg', labelEn: 'Gutenberg', labelGu: 'Gutenberg', labelHi: 'Gutenberg', online: true },
  { id: 'archive', labelEn: 'Archive', labelGu: 'Archive', labelHi: 'Archive', online: true },
  { id: 'wikisource', labelEn: 'Wikisource', labelGu: 'Wikisource', labelHi: 'Wikisource', online: true },
  { id: 'wikipedia', labelEn: 'Wikipedia', labelGu: 'Wikipedia', labelHi: 'Wikipedia', online: true },
  { id: 'openlibrary', labelEn: 'OpenLib', labelGu: 'OpenLib', labelHi: 'OpenLib', online: true },
  { id: 'poetry', labelEn: 'Poetry', labelGu: 'કવિતા', labelHi: 'कविता', online: true },
  { id: 'offline', labelEn: 'Offline', labelGu: 'ઓફલાઇન', labelHi: 'ऑफ़लाइन', online: false },
];

export const FreeLibrarySection: React.FC<FreeLibrarySectionProps> = ({
  preferOnline = true,
  onReadText,
  onCreateBook,
  onOpenBook,
}) => {
  const { uiLang } = useUiLang();
  const uiMsg = useCallback(
    (en: string, gu: string, hi: string) => (uiLang === 'en' ? en : uiLang === 'gu' ? gu : hi),
    [uiLang]
  );

  const [source, setSource] = useState<FreeLibrarySource>(preferOnline ? 'gutenberg' : 'offline');
  const [lang, setLang] = useState<string>('en');
  const [query, setQuery] = useState<string>('');
  const [items, setItems] = useState<FreeLibraryItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [busyItemKey, setBusyItemKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [notice, setNotice] = useState<{ text: string; bookId?: string } | null>(null);
  const [hasSearchedOnline, setHasSearchedOnline] = useState<boolean>(false);

  const showLangPicker = source !== 'poetry' && source !== 'openlibrary';

  const offlineItems = useMemo<FreeLibraryItem[]>(() => {
    const q = query.trim().toLowerCase();
    return OFFLINE_STARTER_ITEMS.filter((it) => {
      if (lang !== 'all' && it.lang !== lang) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        it.text.toLowerCase().includes(q)
      );
    }).map((it) => ({
      id: it.id,
      source: 'offline',
      title: it.title,
      author: it.author,
      lang: it.lang,
      meta: it.category,
    }));
  }, [lang, query]);

  const searchAbortRef = React.useRef<AbortController | null>(null);
  const searchSeqRef = React.useRef(0);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const runOnlineSearch = useCallback(
    async (targetSource: Exclude<FreeLibrarySource, 'offline'>, targetLang: string, qText: string) => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const reqSeq = ++searchSeqRef.current;

      setErrorMsg('');
      setNotice(null);
      if (!preferOnline && typeof navigator !== 'undefined' && !navigator.onLine) {
        setItems([]);
        setIsLoading(false);
        setErrorMsg(
          uiMsg(
            'You are offline. Switch to Offline tab or reconnect to search online libraries.',
            'તમે ઓફલાઇન છો. ઓફલાઇન ટેબ વાપરો અથવા ઇન્ટરનેટ ચાલુ કરો.',
            'आप ऑफ़लाइन हैं। ऑफ़लाइन टैब खोलें या ऑनलाइन खोजने के लिए इंटरनेट चालू करें।'
          )
        );
        return;
      }
      setIsLoading(true);
      setHasSearchedOnline(true);
      try {
        const effectiveLang = targetSource === 'poetry' ? 'en' : targetLang === 'all' ? 'en' : targetLang;
        const results = await searchFreeLibrary(targetSource, qText, effectiveLang, controller.signal);
        if (controller.signal.aborted || searchSeqRef.current !== reqSeq) return;
        setItems(results);
        if (results.length === 0) {
          setErrorMsg(
            uiMsg(
              'No free items matched that search. Try a simpler word.',
              'આ શોધ માટે કંઈ મળ્યું નથી. બીજો સરળ શબ્દ લખો.',
              'इस खोज के लिए कुछ नहीं मिला। कोई आसान शब्द लिखकर दोबारा खोजें।'
            )
          );
        }
      } catch (err) {
        if (controller.signal.aborted || searchSeqRef.current !== reqSeq) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setItems([]);
        setErrorMsg(
          uiMsg(
            'Could not reach this free library right now. Try again in a moment or pick another source.',
            'આ મફત લાઇબ્રેરી હમણાં ખુલી નથી. થોડી વારે ફરી પ્રયાસ કરો.',
            'यह मुफ़्त लाइब्रेरी अभी नहीं खुल पा रही है। थोड़ी देर बाद कोशिश करें या दूसरा स्रोत चुनें।'
          )
        );
      } finally {
        if (!controller.signal.aborted && searchSeqRef.current === reqSeq) {
          setIsLoading(false);
        }
      }
    },
    [preferOnline, uiMsg]
  );

  // Load sensible initial listing when switching to an online library tab
  useEffect(() => {
    setErrorMsg('');
    setNotice(null);
    if (source === 'offline') {
      searchAbortRef.current?.abort();
      searchSeqRef.current += 1;
      setIsLoading(false);
      setItems([]);
      setHasSearchedOnline(false);
      return;
    }
    if (!preferOnline) {
      searchAbortRef.current?.abort();
      searchSeqRef.current += 1;
      setIsLoading(false);
      setItems([]);
      setHasSearchedOnline(false);
      setErrorMsg(
        uiMsg(
          'Offline mode is active. Switch top mode to Auto/Online to browse live free libraries.',
          'ઓફલાઇન મોડ ચાલુ છે. ઓનલાઇન લાઇબ્રેરી જોવા ઉપર Auto/Online પસંદ કરો.',
          'ऑफ़लाइन मोड चालू है। ऑनलाइन मुफ़्त लाइब्रेरी देखने के लिए ऊपर Auto/Online चुनें।'
        )
      );
      return;
    }
    void runOnlineSearch(source, lang, query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, lang, preferOnline]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (source === 'offline') return;
    void runOnlineSearch(source, lang, query);
  };

  const resolveItemText = useCallback(
    async (item: FreeLibraryItem): Promise<{ title: string; text: string; sourceLang: SourceLangCode; truncated?: boolean }> => {
      if (item.source === 'offline') {
        const found = OFFLINE_STARTER_ITEMS.find((it) => it.id === item.id);
        if (!found) {
          throw new Error('Starter item missing');
        }
        return {
          title: found.title,
          text: found.text,
          sourceLang: found.lang,
        };
      }
      const res = await fetchFreeLibraryText(item);
      return {
        title: res.title || item.title,
        text: res.text,
        sourceLang: mapLibLangToSourceLang(item.lang),
        truncated: res.truncated,
      };
    },
    []
  );

  const MAX_SINGLE_CHAPTER_CHARS = 18_000;

  const buildSafeChapterDrafts = useCallback((rawText: string, bookTitle: string): SplitChapterDraft[] => {
    const rawDrafts = splitBookTextIntoChapters(rawText, bookTitle);
    const out: SplitChapterDraft[] = [];
    for (const draft of rawDrafts) {
      if (draft.rawText.length <= MAX_SINGLE_CHAPTER_CHARS) {
        out.push({ ...draft, indexLabel: String(out.length + 1) });
        continue;
      }
      const paras = draft.rawText.split(/\n{2,}/);
      let chunk = '';
      let partNum = 1;
      for (const p of paras) {
        const nextLen = chunk ? chunk.length + 2 + p.length : p.length;
        if (chunk && nextLen > MAX_SINGLE_CHAPTER_CHARS) {
          out.push({
            title: `${draft.title} (Part ${partNum})`.slice(0, 90),
            rawText: chunk.trim(),
            indexLabel: String(out.length + 1),
          });
          chunk = p;
          partNum += 1;
        } else {
          chunk = chunk ? `${chunk}\n\n${p}` : p;
        }
      }
      if (chunk.trim()) {
        out.push({
          title: (partNum > 1 ? `${draft.title} (Part ${partNum})` : draft.title).slice(0, 90),
          rawText: chunk.trim(),
          indexLabel: String(out.length + 1),
        });
      }
    }
    return out;
  }, []);

  const pickBookCategory = (item: FreeLibraryItem): string =>
    item.source === 'poetry'
      ? 'स्टोरी / कहानी'
      : item.lang === 'sa'
        ? 'संस्कृत'
        : item.lang === 'en'
          ? 'अंग्रेजी'
          : 'पढ़ाई / अध्याय';

  const handleReadNow = async (item: FreeLibraryItem) => {
    const key = `read:${item.source}:${item.id}`;
    setBusyItemKey(key);
    setErrorMsg('');
    setNotice(null);
    try {
      const data = await resolveItemText(item);
      // Full novels (> 22k chars) would freeze mobile translators if rendered in one page.
      // Auto-split into fast chapters, save offline in My Books, and open Chapter 1 right away.
      if (data.text.length > 22_000 && onOpenBook) {
        const drafts = buildSafeChapterDrafts(data.text, data.title);
        const created = onCreateBook(data.title, data.sourceLang, drafts, pickBookCategory(item));
        onOpenBook(created.id);
        return;
      }
      onReadText(data.title, data.text, data.sourceLang);
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      setErrorMsg(
        uiMsg(
          `Plain text could not be loaded for this item${detail ? ` (${detail})` : ''}. Try another entry or OpenLib.`,
          `આ પુસ્તકનું સાદું ટેક્સ્ટ લોડ થઈ શક્યું નથી. બીજું પસંદ કરો.`,
          `इस आइटम का साफ़ टेक्स्ट लोड नहीं हो सका। कृपया कोई दूसरा चुनें या OpenLib आज़माएँ।`
        )
      );
    } finally {
      setBusyItemKey(null);
    }
  };

  const handleSaveToBooks = async (item: FreeLibraryItem) => {
    const key = `save:${item.source}:${item.id}`;
    setBusyItemKey(key);
    setErrorMsg('');
    setNotice(null);
    try {
      const data = await resolveItemText(item);
      const drafts = buildSafeChapterDrafts(data.text, data.title);
      const created = onCreateBook(data.title, data.sourceLang, drafts, pickBookCategory(item));
      const truncNoteEn = data.truncated ? ' (first large part saved for smooth speed)' : '';
      const truncNoteGu = data.truncated ? ' (પ્રથમ મોટો ભાગ સેવ થયો છે)' : '';
      const truncNoteHi = data.truncated ? ' (पहला बड़ा हिस्सा सेव हुआ है ताकि फोन तेज़ चले)' : '';
      setNotice({
        text: uiMsg(
          `Saved "${created.title}" (${drafts.length} chapter(s)) to My Books — works offline now!${truncNoteEn}`,
          `"${created.title}" (${drafts.length} પ્રકરણ) મારા પુસ્તકોમાં સેવ થઈ ગયું — હવે ઓફલાઇન ચાલશે!${truncNoteGu}`,
          `"${created.title}" (${drafts.length} अध्याय) मेरी किताबें में सेव हो गया — अब ऑफ़लाइन चलेगा!${truncNoteHi}`
        ),
        bookId: created.id,
      });
    } catch {
      setErrorMsg(
        uiMsg(
          'Could not import this item into My Books. Try another entry.',
          'આ પુસ્તક મારા પુસ્તકોમાં સેવ થઈ શક્યું નથી.',
          'इसे मेरी किताबें में सेव नहीं किया जा सका। कोई दूसरा आइटम आज़माएँ।'
        )
      );
    } finally {
      setBusyItemKey(null);
    }
  };

  const displayedItems = source === 'offline' ? offlineItems : items;

  const sourceHint =
    source === 'offline'
      ? uiMsg(
          'Original starter passages built inside the app — works with zero internet.',
          'એપની અંદરના મૌલિક પાઠ — ઇન્ટરનેટ વગર તરત ચાલે છે.',
          'ऐप के अंदर मौजूद मौलिक पाठ — बिना इंटरनेट तुरंत पढ़ व सुन सकते हैं।'
        )
      : source === 'gutenberg'
        ? uiMsg(
            'Project Gutenberg — 100% free public-domain books & classic stories.',
            'Project Gutenberg — 100% મફત ક્લાસિક પુસ્તકો અને વાર્તાઓ.',
            'Project Gutenberg — 100% मुफ़्त पब्लिक-डोमेन किताबें व कहानियाँ।'
          )
        : source === 'archive'
          ? uiMsg(
              'Internet Archive — Free open-access English, Hindi, Sanskrit, Marathi & Indian books.',
              'Internet Archive — મફત અંગ્રેજી, હિન્દી, સંસ્કૃત, મરાઠી અને ભારતીય પુસ્તકો.',
              'Internet Archive — मुफ़्त इंग्लिश, हिंदी, संस्कृत, मराठी व भारतीय किताबें (केवल खुली किताबें)।'
            )
        : source === 'wikisource'
          ? uiMsg(
              'Wikisource — Free English, Sanskrit, Hindi, Gujarati & Indian classic literature.',
              'Wikisource — મફત અંગ્રેજી, સંસ્કૃત, હિન્દી, ગુજરાતી અને ભારતીય સાહિત્ય.',
              'Wikisource — मुफ़्त इंग्लिश, संस्कृत, हिंदी, गुजराती व भारतीय साहित्य।'
            )
          : source === 'wikipedia'
            ? uiMsg(
                'Wikipedia — Free knowledge articles in English & Indian languages.',
                'Wikipedia — અંગ્રેજી અને ભારતીય ભાષાઓમાં મફત લેખો.',
                'Wikipedia — इंग्लिश व भारतीय भाषाओं में मुफ़्त ज्ञानवर्धक लेख।'
              )
            : source === 'openlibrary'
              ? uiMsg(
                  'Open Library / Internet Archive — Free public-domain full-text books.',
                  'Open Library — મફત પબ્લિક-ડોમેન પુસ્તકો.',
                  'Open Library / Internet Archive — मुफ़्त पब्लिक-डोमेन किताबें।'
                )
              : uiMsg(
                  'PoetryDB — Free English poems ready to read & listen.',
                  'PoetryDB — મફત અંગ્રેજી કવિતાઓ.',
                  'PoetryDB — मुफ़्त इंग्लिश कविताएँ पढ़ व सुनने के लिए।'
                );

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-1.5 sm:gap-2 overflow-hidden">
      {/* Compact Header & Source Switcher */}
      <section className="shrink-0 rounded-2xl border border-slate-200 bg-white p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-slate-900 truncate">
              {uiMsg('100% Free Public Library', '100% મફત લાઇબ્રેરી', '100% मुफ़्त लाइब्रेरी')}
            </h2>
          </div>
          {!preferOnline && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 shrink-0">
              <WifiOff className="h-3 w-3" />
              {uiMsg('Offline', 'ઓફલાઇન', 'ऑफ़लाइन')}
            </span>
          )}
        </div>

        {/* 6 Free Library Source Chips */}
        <div className="flex flex-wrap gap-1">
          {SOURCES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSource(s.id);
                setErrorMsg('');
              }}
              className={`rounded-lg border px-2 py-1 text-[10px] sm:text-[11px] font-semibold transition-colors whitespace-nowrap ${
                source === s.id
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {uiMsg(s.labelEn, s.labelGu, s.labelHi)}
            </button>
          ))}
        </div>

        <p className="text-[10px] leading-snug text-slate-500">{sourceHint}</p>

        {/* Search + Language Row */}
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
          {showLangPicker && (
            <div className="relative shrink-0">
              <Globe className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <select
                aria-label={uiMsg('Library language', 'લાઇબ્રેરીની ભાષા', 'लाइब्रेरी की भाषा')}
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="h-8 rounded-lg border border-slate-300 bg-white pl-7 pr-2 text-[11px] font-semibold text-slate-800 focus:border-blue-700 focus:outline-none"
              >
                {source === 'offline' && (
                  <option value="all">{uiMsg('All', 'બધી', 'सभी')}</option>
                )}
                {FREE_LIBRARY_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {uiMsg(l.labelEn, l.labelGu, l.labelHi)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                source === 'offline'
                  ? uiMsg('Filter stories...', 'વાર્તા શોધો...', 'पाठ खोजें...')
                  : source === 'poetry'
                    ? uiMsg('Poem title (e.g. spring, rain)...', 'કવિતાનું નામ...', 'कविता खोजें (जैसे: nature)...')
                    : uiMsg('Search books or topics...', 'પુસ્તક કે વિષય શોધો...', 'किताब या विषय खोजें...')
              }
              className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-7 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          {source !== 'offline' && (
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg bg-blue-700 px-3 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                uiMsg('Search', 'શોધો', 'खोजें')
              )}
            </button>
          )}
        </form>

        {notice && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-950">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span className="min-w-0 break-words">{notice.text}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {notice.bookId && onOpenBook && (
                <button
                  type="button"
                  onClick={() => onOpenBook(notice.bookId!)}
                  className="rounded-lg bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  {uiMsg('Open Book', 'પુસ્તક ખોલો', 'किताब खोलें')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label={uiMsg('Close', 'બંધ કરો', 'बंद करें')}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
            {errorMsg}
          </p>
        )}
      </section>

      {/* Scrollable Results List */}
      <section className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-200 bg-white p-2.5">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
            <p className="text-xs font-medium">
              {uiMsg('Loading free books...', 'મફત પુસ્તકો લોડ થઈ રહ્યા છે...', 'मुफ़्त किताबें लोड हो रही हैं...')}
            </p>
          </div>
        ) : displayedItems.length === 0 ? (
          <div className="py-8 text-center space-y-2.5">
            <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
            <p className="text-xs font-semibold text-slate-700">
              {source === 'offline'
                ? uiMsg(
                    'No offline passages for this language.',
                    'આ ભાષામાં ઓફલાઇન પાઠ નથી.',
                    'इस भाषा में अभी कोई ऑफ़लाइन पाठ नहीं है।'
                  )
                : errorMsg
                  ? uiMsg(
                      'Could not load books right now.',
                      'હમણાં પુસ્તકો લોડ થઈ શક્યા નથી.',
                      'अभी किताबें लोड नहीं हो सकीं।'
                    )
                  : hasSearchedOnline
                    ? uiMsg('No results found.', 'કોઈ પરિણામ મળ્યું નથી.', 'कोई परिणाम नहीं मिला।')
                    : uiMsg(
                        'Switch to Offline tab or go Online to browse free books.',
                        'ઓફલાઇન ટેબ જુઓ અથવા ઓનલાઇન ચાલુ કરો.',
                        'ऑफ़लाइन टैब खोलें या ऑनलाइन जाकर किताबें देखें।'
                      )}
            </p>
            {source !== 'offline' && errorMsg && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void runOnlineSearch(source, lang, query)}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-800"
                >
                  {uiMsg('Retry', 'ફરી પ્રયાસ', 'दोबारा कोशिश करें')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSource('offline');
                    setErrorMsg('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                >
                  {uiMsg('Open Offline', 'ઓફલાઇન ખોલો', 'ऑफ़लाइन पाठ खोलें')}
                </button>
              </div>
            )}
            {source === 'offline' && lang !== 'all' && (
              <button
                type="button"
                onClick={() => setLang('all')}
                className="inline-flex rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-semibold text-blue-900"
              >
                {uiMsg('Show All Languages', 'બધી ભાષાઓ જુઓ', 'सभी भाषाएँ दिखाएँ')}
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {displayedItems.map((item) => {
              const readKey = `read:${item.source}:${item.id}`;
              const saveKey = `save:${item.source}:${item.id}`;
              const isBusy = busyItemKey === readKey || busyItemKey === saveKey;

              return (
                <div
                  key={`${item.source}:${item.id}`}
                  className="py-2.5 first:pt-0 last:pb-0 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 break-words leading-snug">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[10px] sm:text-[11px] text-slate-500 break-words">
                      {[item.author, item.meta, item.lang.toUpperCase()].filter(Boolean).join(' · ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={Boolean(busyItemKey)}
                      onClick={() => void handleReadNow(item)}
                      className="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyItemKey === readKey ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <BookOpen className="h-3 w-3" />
                      )}
                      {uiMsg('Read Now', 'સીધું વાંચો', 'सीधे पढ़ें')}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyItemKey)}
                      onClick={() => void handleSaveToBooks(item)}
                      className="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyItemKey === saveKey ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      {uiMsg('Save Book', 'સેવ કરો', 'किताब जोड़ें')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
