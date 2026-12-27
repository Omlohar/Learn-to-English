import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookMarked,
  BookOpen,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Edit3,
  FileText,
  ListOrdered,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  BOOK_CATEGORY_PRESETS,
  BookChapter,
  BookRecord,
  SplitChapterDraft,
  deriveShortTitleFromText,
  extractPageLabelFromText,
  nextChapterIndexNumber,
  splitBookTextIntoChapters,
} from '../engine/booksDb';
import {
  SOURCE_LANGUAGES,
  SourceLangSelection,
  getSourceLanguage,
} from '../engine/languages';
import { getDisplayCategory, useUiLang } from '../engine/uiLang';

interface MyBooksSectionProps {
  books: BookRecord[];
  booksLoaded: boolean;
  selectedBookId: string | null;
  onSelectBookId: (bookId: string | null) => void;
  onCreateBook: (
    title: string,
    defaultSourceLang: SourceLangSelection,
    initialChapters: SplitChapterDraft[],
    category?: string
  ) => BookRecord;
  onUpdateBookMeta: (
    bookId: string,
    patch: Partial<Pick<BookRecord, 'title' | 'category' | 'defaultSourceLang'>>
  ) => void;
  onDeleteBook: (bookId: string) => void;
  onAddChapters: (bookId: string, drafts: SplitChapterDraft[]) => void;
  onUpdateChapter: (
    bookId: string,
    chapterId: string,
    patch: Partial<
      Pick<BookChapter, 'title' | 'rawText' | 'completed' | 'section' | 'indexLabel' | 'pageLabel'>
    >
  ) => void;
  onDeleteChapter: (bookId: string, chapterId: string) => void;
  onMoveChapter: (bookId: string, chapterId: string, direction: 'up' | 'down') => void;
  onToggleChapterCompleted: (bookId: string, chapterId: string) => void;
  onOpenBookChapter: (bookId: string, chapterId: string) => void;
}

const UNCATEGORIZED_LABEL = 'सामान्य';
const GENERAL_SECTION_LABEL = 'मुख्य सूची';

function deriveQuickTitle(text: string, fallbackIndex: number): string {
  const clean = deriveShortTitleFromText(text, fallbackIndex);
  return clean.length > 52 ? `${clean.slice(0, 52)}...` : clean;
}

export const MyBooksSection: React.FC<MyBooksSectionProps> = ({
  books,
  booksLoaded,
  selectedBookId,
  onSelectBookId,
  onCreateBook,
  onUpdateBookMeta,
  onDeleteBook,
  onAddChapters,
  onUpdateChapter,
  onDeleteChapter,
  onMoveChapter,
  onToggleChapterCompleted,
  onOpenBookChapter,
}) => {
  const { uiLang, t } = useUiLang();
  const langDisplay = (code: SourceLangSelection) => {
    if (code === 'auto') return t.autoDetectOpt;
    const info = getSourceLanguage(code);
    return uiLang === 'en' ? info.nativeName : info.labelHi;
  };
  const uiMsg = (en: string, gu: string, hi: string) =>
    uiLang === 'en' ? en : uiLang === 'gu' ? gu : hi;
  const txtFileInputRef = useRef<HTMLInputElement | null>(null);
  const addChaptersFileRef = useRef<HTMLInputElement | null>(null);
  const addTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Bookshelf filter
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Create-new-book form state
  const [showNewBookForm, setShowNewBookForm] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookCategory, setNewBookCategory] = useState('पढ़ाई / अध्याय');
  const [newBookLang, setNewBookLang] = useState<SourceLangSelection>('en');
  const [newBookRawText, setNewBookRawText] = useState('');
  const [newBookPreview, setNewBookPreview] = useState<SplitChapterDraft[] | null>(null);
  const [formNotice, setFormNotice] = useState('');

  // Inside-book meta editing (rename / change category)
  const [editingBookMeta, setEditingBookMeta] = useState(false);
  const [editBookTitle, setEditBookTitle] = useState('');
  const [editBookCategory, setEditBookCategory] = useState('');

  // Inside-book view & index filters
  const [bookViewMode, setBookViewMode] = useState<'index' | 'manage'>('index');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [bookBanner, setBookBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Inside-book add-chapters (notepad / index entry) form state
  const [showAddChaptersForm, setShowAddChaptersForm] = useState(false);
  const [addChapterTitle, setAddChapterTitle] = useState('');
  const [addIndexLabel, setAddIndexLabel] = useState('');
  const [addPageLabel, setAddPageLabel] = useState('');
  const [addSection, setAddSection] = useState('');
  const [addRawText, setAddRawText] = useState('');
  const [addPreview, setAddPreview] = useState<SplitChapterDraft[] | null>(null);
  const [addNotice, setAddNotice] = useState('');

  // Inline chapter editing (notepad style + index metadata)
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editIndexLabel, setEditIndexLabel] = useState('');
  const [editPageLabel, setEditPageLabel] = useState('');
  const [editSection, setEditSection] = useState('');
  const [editText, setEditText] = useState('');

  // 2-tap inline delete confirmations (no window.confirm)
  const [confirmDeleteBookId, setConfirmDeleteBookId] = useState<string | null>(null);
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);

  // Prevent draft/filter/edit state leakage when switching directly between books
  const prevSelectedBookIdRef = useRef<string | null>(selectedBookId);
  useEffect(() => {
    if (prevSelectedBookIdRef.current !== selectedBookId) {
      prevSelectedBookIdRef.current = selectedBookId;
      setShowAddChaptersForm(false);
      setAddChapterTitle('');
      setAddIndexLabel('');
      setAddPageLabel('');
      setAddSection('');
      setAddRawText('');
      setAddPreview(null);
      setAddNotice('');
      setEditingChapterId(null);
      setEditingBookMeta(false);
      setConfirmDeleteChapterId(null);
      setSearchQuery('');
      setSectionFilter('ALL');
      setBookBanner(null);
    }
  }, [selectedBookId]);

  const activeBook = useMemo(
    () => (selectedBookId ? books.find((b) => b.id === selectedBookId) || null : null),
    [books, selectedBookId]
  );

  // Available bookshelf categories
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const b of books) {
      set.add(b.category?.trim() || UNCATEGORIZED_LABEL);
    }
    return Array.from(set);
  }, [books]);

  const filteredBooks = useMemo(() => {
    if (categoryFilter === 'ALL') return books;
    return books.filter((b) => (b.category?.trim() || UNCATEGORIZED_LABEL) === categoryFilter);
  }, [books, categoryFilter]);

  // Inside-book sections list (for quick chips & index grouping)
  const existingSections = useMemo(() => {
    if (!activeBook) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of activeBook.chapters) {
      const sec = ch.section?.trim();
      if (sec && !seen.has(sec)) {
        seen.add(sec);
        list.push(sec);
      }
    }
    return list;
  }, [activeBook]);

  const filteredChapters = useMemo(() => {
    if (!activeBook) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeBook.chapters
      .map((ch, originalIndex) => ({ ch, originalIndex }))
      .filter(({ ch }) => {
        if (sectionFilter !== 'ALL') {
          const chSec = ch.section?.trim() || GENERAL_SECTION_LABEL;
          if (chSec !== sectionFilter) return false;
        }
        if (!q) return true;
        return (
          ch.title.toLowerCase().includes(q) ||
          (ch.indexLabel || '').toLowerCase().includes(q) ||
          (ch.pageLabel || '').toLowerCase().includes(q) ||
          (ch.section || '').toLowerCase().includes(q)
        );
      });
  }, [activeBook, searchQuery, sectionFilter]);

  // Group filtered chapters into sections for clean Index / Table of Contents view
  const groupedIndexSections = useMemo(() => {
    const hasAnyNamedSection = filteredChapters.some(({ ch }) => Boolean(ch.section?.trim()));
    if (!hasAnyNamedSection) {
      return [{ sectionName: '', items: filteredChapters }];
    }
    const order: string[] = [];
    const map = new Map<string, typeof filteredChapters>();
    for (const item of filteredChapters) {
      const key = item.ch.section?.trim() || GENERAL_SECTION_LABEL;
      if (!map.has(key)) {
        map.set(key, []);
        order.push(key);
      }
      map.get(key)!.push(item);
    }
    return order.map((sectionName) => ({ sectionName, items: map.get(sectionName)! }));
  }, [filteredChapters]);

  const resetNewBookForm = () => {
    setShowNewBookForm(false);
    setNewBookTitle('');
    setNewBookCategory('पढ़ाई / अध्याय');
    setNewBookLang('en');
    setNewBookRawText('');
    setNewBookPreview(null);
    setFormNotice('');
  };

  const resetAddChaptersForm = () => {
    setShowAddChaptersForm(false);
    setAddChapterTitle('');
    setAddIndexLabel('');
    setAddPageLabel('');
    setAddSection('');
    setAddRawText('');
    setAddPreview(null);
    setAddNotice('');
  };

  const readTextFromClipboard = async (
    onLoaded: (txt: string) => void,
    onMsg: (msg: string) => void
  ) => {
    onMsg('');
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
      onMsg(
        uiMsg(
          'Auto-paste is unavailable here — long-press inside the box below to paste.',
          'અહીં ઓટો-પેસ્ટ ઉપલબ્ધ નથી — નીચેના બોક્સમાં દબાવી રાખીને પેસ્ટ કરો.',
          'यहाँ ऑटो-पेस्ट उपलब्ध नहीं है — नीचे बॉक्स में देर तक दबाकर पेस्ट करें।'
        )
      );
      return;
    }
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        onMsg(
          uiMsg(
            'Clipboard is empty — copy text from Google Lens or anywhere first.',
            'ક્લિપબોર્ડ ખાલી છે — પહેલા Google Lens કે ગમે ત્યાંથી ટેક્સ્ટ કોપી કરો.',
            'क्लिपबोर्ड खाली है — पहले Google Lens या कहीं से टेक्स्ट कॉपी करें।'
          )
        );
        return;
      }
      onLoaded(clip);
    } catch {
      onMsg(
        uiMsg(
          'Clipboard permission denied — long-press inside the box below to paste.',
          'ક્લિપબોર્ડની મંજૂરી નથી — નીચેના બોક્સમાં દબાવી રાખીને પેસ્ટ કરો.',
          'क्लिपबोर्ड की अनुमति नहीं मिली — नीचे बॉक्स में देर तक दबाकर पेस्ट करें।'
        )
      );
    }
  };

  const readTxtFile = (
    file: File | undefined,
    onLoaded: (txt: string, fileNameNoExt: string) => void,
    onMsg: (msg: string) => void
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.trim()) {
        const cleanName = file.name.replace(/\.[^.]+$/, '').trim();
        onLoaded(reader.result, cleanName);
        onMsg('');
      } else {
        onMsg(uiMsg('This file is empty.', 'આ ફાઇલ ખાલી છે.', 'यह फ़ाइल खाली है।'));
      }
    };
    reader.onerror = () => {
      onMsg(
        uiMsg(
          'Could not read file. Pick a .txt text file only.',
          'ફાઇલ વાંચી શકાઈ નથી. માત્ર .txt ટેક્સ્ટ ફાઇલ પસંદ કરો.',
          'फ़ाइल पढ़ी नहीं जा सकी। केवल .txt टेक्स्ट फ़ाइल चुनें।'
        )
      );
    };
    reader.readAsText(file);
  };

  // Instant 1-tap add straight from Google Lens clipboard into active book!
  const handleOneTapLensAdd = async () => {
    if (!activeBook) return;
    setBookBanner(null);

    const openManualPaste = (msg: string) => {
      setShowAddChaptersForm(true);
      setAddNotice(msg);
      window.setTimeout(() => {
        addTextareaRef.current?.focus();
      }, 60);
    };

    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
      openManualPaste(
        uiMsg(
          'Direct paste unavailable — tap inside the box below to paste Google Lens text.',
          'સીધું પેસ્ટ ઉપલબ્ધ નથી — નીચેના બોક્સમાં Google Lens નું ટેક્સ્ટ પેસ્ટ કરો.',
          'सीधा पेस्ट उपलब्ध नहीं — नीचे बॉक्स में दबाकर Google Lens का टेक्स्ट पेस्ट करें।'
        )
      );
      return;
    }

    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        openManualPaste(
          uiMsg(
            'Clipboard is empty — copy a chapter in Google Lens first, then tap here.',
            'ક્લિપબોર્ડ ખાલી છે — પહેલા Google Lens માંથી પ્રકરણ કોપી કરો, પછી અહીં દબાવો.',
            'क्लिपबोर्ड खाली है — पहले Google Lens से चैप्टर कॉपी करें, फिर यहाँ दबाएँ।'
          )
        );
        return;
      }
      const nextNum = nextChapterIndexNumber(activeBook.chapters);
      const drafts = splitBookTextIntoChapters(clip, deriveQuickTitle(clip, nextNum));
      const enriched: SplitChapterDraft[] = drafts.map((d, i) => ({
        ...d,
        indexLabel: String(nextNum + i),
        ...(addSection.trim() ? { section: addSection.trim() } : {}),
      }));
      onAddChapters(activeBook.id, enriched);
      setBookBanner({
        ok: true,
        text: uiMsg(
          `Added ${enriched.length} new chapter(s) from Google Lens! Tap below to read.`,
          `Google Lens માંથી ${enriched.length} નવું પ્રકરણ ઇન્ડેક્સમાં ઉમેરાયું! નીચે ટેપ કરીને વાંચો.`,
          `Google Lens से ${enriched.length} नया अध्याय इंडेक्स में जुड़ गया! नीचे क्लिक करके तुरंत पढ़ें।`
        ),
      });
    } catch {
      openManualPaste(
        uiMsg(
          'Clipboard permission denied — long-press inside the box below to paste.',
          'ક્લિપબોર્ડની મંજૂરી નથી — નીચેના બોક્સમાં દબાવી રાખીને પેસ્ટ કરો.',
          'क्लिपबोर्ड की अनुमति नहीं मिली — नीचे बॉक्स में देर तक दबाकर पेस्ट करें।'
        )
      );
    }
  };

  const handleCopyIndexText = async () => {
    if (!activeBook || activeBook.chapters.length === 0) return;
    const catTxt = activeBook.category ? ` (${getDisplayCategory(t, activeBook.category)})` : '';
    const idxTitle = uiMsg('Index', 'વિષય-સૂચિ', 'विषय-सूची');
    const lines: string[] = [`${activeBook.title}${catTxt} — ${idxTitle}`];
    let lastSec = '';
    activeBook.chapters.forEach((ch, idx) => {
      const sec = ch.section?.trim() || '';
      if (sec && sec !== lastSec) {
        lines.push('', `[${sec}]`);
        lastSec = sec;
      }
      const num = ch.indexLabel?.trim() || String(idx + 1);
      const pg = ch.pageLabel?.trim() ? ` (${t.pageBadgePrefix} ${ch.pageLabel.trim()})` : '';
      lines.push(`${num}. ${ch.title}${pg}${ch.completed ? ' ✓' : ''}`);
    });
    const out = lines.join('\n');
    try {
      await navigator.clipboard.writeText(out);
      setBookBanner({
        ok: true,
        text: uiMsg(
          'Full index copied to clipboard.',
          'આખી વિષય-સૂચિ (ઇન્ડેક્સ) કોપી થઈ ગઈ.',
          'पूरी विषय-सूची (इंडेक्स) कॉपी हो गई।'
        ),
      });
    } catch {
      setBookBanner({
        ok: false,
        text: uiMsg(
          'Could not copy — browser blocked clipboard access.',
          'કોપી થઈ શક્યું નથી — બ્રાઉઝરે મંજૂરી આપી નથી.',
          'कॉपी नहीं हो सका — ब्राउज़र ने अनुमति नहीं दी।'
        ),
      });
    }
  };

  const handlePreviewNewBook = () => {
    const trimmed = newBookRawText.trim();
    if (!trimmed) {
      setFormNotice(
        uiMsg(
          'Please paste at least one chapter into the notepad box.',
          'કૃપા કરીને નોટપેડ બોક્સમાં ઓછામાં ઓછું એક પ્રકરણ પેસ્ટ કરો.',
          'कृपया नोटपैड बॉक्स में कम से कम एक अध्याय का टेक्स्ट पेस्ट करें।'
        )
      );
      return;
    }
    const drafts = splitBookTextIntoChapters(trimmed, uiMsg('Chapter 1', 'પ્રકરણ 1', 'अध्याय 1')).map(
      (d, idx) => ({
        ...d,
        indexLabel: String(idx + 1),
      })
    );
    setNewBookPreview(drafts);
    setFormNotice('');
  };

  const handleSaveNewBook = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newBookTitle.trim();
    if (!title) {
      setFormNotice(
        uiMsg(
          'Please enter a book / collection name.',
          'કૃપા કરીને પુસ્તક / સંગ્રહનું નામ લખો.',
          'कृपया किताब / संग्रह का नाम लिखें।'
        )
      );
      return;
    }
    const drafts = newBookRawText.trim()
      ? (
          newBookPreview ||
          splitBookTextIntoChapters(newBookRawText, uiMsg('Chapter 1', 'પ્રકરણ 1', 'अध्याय 1')).map(
            (d, idx) => ({
              ...d,
              indexLabel: String(idx + 1),
            })
          )
        )
      : [];
    const created = onCreateBook(
      title,
      newBookLang,
      drafts,
      newBookCategory.trim() || undefined
    );
    resetNewBookForm();
    setSectionFilter('ALL');
    setSearchQuery('');
    setBookViewMode('index');
    setBookBanner(null);
    onSelectBookId(created.id);
  };

  const handlePreviewAddChapters = () => {
    const trimmed = addRawText.trim();
    if (!trimmed) {
      setAddNotice(
        uiMsg(
          'Please paste chapter text into the notepad box.',
          'કૃપા કરીને નોટપેડ બોક્સમાં પ્રકરણનું ટેક્સ્ટ પેસ્ટ કરો.',
          'कृपया नोटपैड बॉक्स में अध्याय का टेक्स्ट पेस्ट करें।'
        )
      );
      return;
    }
    const nextNum = activeBook ? nextChapterIndexNumber(activeBook.chapters) : 1;
    const fallbackTitle = addChapterTitle.trim() || deriveQuickTitle(trimmed, nextNum);
    const rawDrafts = splitBookTextIntoChapters(trimmed, fallbackTitle);
    const sec = addSection.trim();
    const manualPage = addPageLabel.trim();
    const drafts: SplitChapterDraft[] = rawDrafts.map((d, i) => {
      const autoPage = d.pageLabel || (rawDrafts.length === 1 ? extractPageLabelFromText(trimmed) : undefined);
      const resolvedPage =
        rawDrafts.length === 1 && manualPage ? manualPage : autoPage;
      return {
        ...d,
        title: rawDrafts.length === 1 && addChapterTitle.trim() ? addChapterTitle.trim() : d.title,
        indexLabel:
          rawDrafts.length === 1 && addIndexLabel.trim()
            ? addIndexLabel.trim()
            : String(nextNum + i),
        ...(resolvedPage ? { pageLabel: resolvedPage } : {}),
        ...(sec ? { section: sec } : {}),
      };
    });
    setAddPreview(drafts);
    setAddNotice('');
  };

  const handleSaveAddedChapters = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook) return;
    const trimmed = addRawText.trim();
    if (!trimmed) {
      setAddNotice(
        uiMsg(
          'Please paste text into the notepad box.',
          'કૃપા કરીને નોટપેડ બોક્સમાં ટેક્સ્ટ પેસ્ટ કરો.',
          'कृपया नोटपैड बॉक्स में टेक्स्ट पेस्ट करें।'
        )
      );
      return;
    }
    const nextNum = nextChapterIndexNumber(activeBook.chapters);
    const fallbackTitle = addChapterTitle.trim() || deriveQuickTitle(trimmed, nextNum);
    const sec = addSection.trim();
    const manualPage = addPageLabel.trim();
    const drafts: SplitChapterDraft[] = addPreview
      ? addPreview.map((d, i, arr) => {
          const resolvedPage =
            d.pageLabel?.trim() || (arr.length === 1 && manualPage ? manualPage : undefined);
          return {
            ...d,
            title: arr.length === 1 && addChapterTitle.trim() ? addChapterTitle.trim() : d.title,
            indexLabel:
              d.indexLabel?.trim() ||
              (arr.length === 1 && addIndexLabel.trim()
                ? addIndexLabel.trim()
                : String(nextNum + i)),
            ...(resolvedPage ? { pageLabel: resolvedPage } : {}),
            ...(sec ? { section: sec } : {}),
          };
        })
      : splitBookTextIntoChapters(trimmed, fallbackTitle).map((d, i, arr) => {
          const autoPage =
            d.pageLabel || (arr.length === 1 ? extractPageLabelFromText(trimmed) : undefined);
          const resolvedPage =
            arr.length === 1 && manualPage ? manualPage : autoPage;
          return {
            ...d,
            title: arr.length === 1 && addChapterTitle.trim() ? addChapterTitle.trim() : d.title,
            indexLabel:
              arr.length === 1 && addIndexLabel.trim()
                ? addIndexLabel.trim()
                : String(nextNum + i),
            ...(resolvedPage ? { pageLabel: resolvedPage } : {}),
            ...(sec ? { section: sec } : {}),
          };
        });
    onAddChapters(activeBook.id, drafts);
    resetAddChaptersForm();
    setBookBanner({
      ok: true,
      text: uiMsg(
        `${drafts.length} new entry(ies) added — tap to read.`,
        `${drafts.length} નવું પ્રકરણ ઇન્ડેક્સમાં ઉમેરાયું — વાંચવા ટેપ કરો.`,
        `${drafts.length} नया अध्याय इंडेक्स में जुड़ गया — क्लिक करके तुरंत पढ़ें।`
      ),
    });
  };

  const startEditingChapter = (ch: BookChapter) => {
    setEditingChapterId(ch.id);
    setEditTitle(ch.title);
    setEditIndexLabel(ch.indexLabel || '');
    setEditPageLabel(ch.pageLabel || '');
    setEditSection(ch.section || '');
    setEditText(ch.rawText);
    setConfirmDeleteChapterId(null);
  };

  const handleSaveEditedChapter = (bookId: string, chapterId: string) => {
    if (!editText.trim()) return;
    onUpdateChapter(bookId, chapterId, {
      title: editTitle.trim() || uiMsg('Chapter', 'પ્રકરણ', 'अध्याय'),
      indexLabel: editIndexLabel.trim(),
      pageLabel: editPageLabel.trim(),
      section: editSection.trim(),
      rawText: editText.trim(),
    });
    setEditingChapterId(null);
  };

  // --- View B: Inside a Single Book (Index / Table of Contents + Fast Lens Add) ---
  if (activeBook) {
    const completedCount = activeBook.chapters.filter((c) => c.completed).length;
    const totalCount = activeBook.chapters.length;
    const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const lastChapter = activeBook.chapters.find((c) => c.id === activeBook.lastOpenedChapterId);

    const renderChapterRow = (ch: BookChapter, originalIndex: number, showManageControls: boolean) => {
      const isEditingThis = editingChapterId === ch.id;
      const isConfirmDelete = confirmDeleteChapterId === ch.id;
      const isLastRead = activeBook.lastOpenedChapterId === ch.id;
      const displayIdx = ch.indexLabel?.trim() || String(originalIndex + 1);

      if (isEditingThis) {
        return (
          <div key={ch.id} className="py-2.5 first:pt-0 last:pb-0">
            <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/40 p-2.5">
              <div className="grid grid-cols-4 gap-1.5">
                <input
                  type="text"
                  value={editIndexLabel}
                  onChange={(e) => setEditIndexLabel(e.target.value)}
                  placeholder={t.idxNumPlaceholder}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
                <input
                  type="text"
                  value={editPageLabel}
                  onChange={(e) => setEditPageLabel(e.target.value)}
                  placeholder={t.pagePlaceholder}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
                <input
                  type="text"
                  value={editSection}
                  onChange={(e) => setEditSection(e.target.value)}
                  placeholder={t.sectionPlaceholder}
                  className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder={t.entryTitlePlaceholder}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <textarea
                rows={6}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveEditedChapter(activeBook.id, ch.id)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t.save}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingChapterId(null)}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  {t.cancel}
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div key={ch.id} className="py-2.5 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onToggleChapterCompleted(activeBook.id, ch.id)}
                aria-label={ch.completed ? uiMsg('Mark incomplete', 'અપૂરું ચિહ્નિત કરો', 'अधूरा चिह्नित करें') : t.markDone}
                className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  ch.completed
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-300 bg-white text-transparent hover:border-emerald-500'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenBookChapter(activeBook.id, ch.id)}
                className="min-w-0 flex-1 text-left"
              >
                <p
                  className={`text-sm font-semibold break-words leading-snug ${
                    ch.completed ? 'text-slate-600' : 'text-slate-900'
                  }`}
                >
                  <span className="tabular-nums text-blue-700 mr-1.5">{displayIdx}.</span>
                  {ch.title}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  {ch.pageLabel ? (
                    <span className="inline-flex items-center rounded bg-blue-50 border border-blue-200 px-1.5 py-0.2 font-semibold text-blue-800 tabular-nums">
                      {t.pageBadgePrefix} {ch.pageLabel}
                    </span>
                  ) : null}
                  <span>{langDisplay(ch.sourceLang)}</span>
                  {isLastRead ? <span>· {t.lastReadWord}</span> : null}
                  {ch.completed ? <span>· {t.completedWord}</span> : null}
                </p>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {!showManageControls ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenBookChapter(activeBook.id, ch.id)}
                    className="min-h-[34px] rounded-lg bg-blue-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    {t.readBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditingChapter(ch)}
                    aria-label={t.editBtn}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={originalIndex === 0}
                    onClick={() => onMoveChapter(activeBook.id, ch.id, 'up')}
                    aria-label={uiMsg('Move up', 'ઉપર લઈ જાઓ', 'ऊपर ले जाएँ')}
                    className="inline-flex h-8 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={originalIndex === activeBook.chapters.length - 1}
                    onClick={() => onMoveChapter(activeBook.id, ch.id, 'down')}
                    aria-label={uiMsg('Move down', 'નીચે લઈ જાઓ', 'नीचे ले जाएँ')}
                    className="inline-flex h-8 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditingChapter(ch)}
                    aria-label={t.editBtn}
                    className="inline-flex h-8 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {isConfirmDelete ? (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteChapter(activeBook.id, ch.id);
                        setConfirmDeleteChapterId(null);
                      }}
                      className="inline-flex h-8 items-center rounded-lg bg-red-600 px-2 text-[10px] font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                    >
                      {t.deleteLabel}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteChapterId(ch.id)}
                      aria-label={t.deleteLabel}
                      className="inline-flex h-8 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      );
    };

    return (
      <div className="flex h-full min-h-0 flex-col gap-1.5 sm:gap-2 overflow-hidden">
        <section className="shrink-0 rounded-2xl border border-slate-200 bg-white p-2.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  resetAddChaptersForm();
                  setEditingChapterId(null);
                  setEditingBookMeta(false);
                  setConfirmDeleteChapterId(null);
                  setSearchQuery('');
                  setSectionFilter('ALL');
                  setBookBanner(null);
                  onSelectBookId(null);
                }}
                aria-label={t.backToAllBooks}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0 mt-0.5"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 break-words">
                  {activeBook.title}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {activeBook.category ? (
                    <span className="font-semibold text-blue-700">
                      {getDisplayCategory(t, activeBook.category)} ·{' '}
                    </span>
                  ) : null}
                  {t.indexCountLabel(totalCount, completedCount, progressPct)}
                  {activeBook.defaultSourceLang !== 'auto'
                    ? ` · ${langDisplay(activeBook.defaultSourceLang)}`
                    : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingBookMeta((v) => !v);
                setEditBookTitle(activeBook.title);
                setEditBookCategory(activeBook.category || '');
              }}
              aria-label={t.editBookMetaLabel}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 shrink-0"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          </div>

          {editingBookMeta && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editBookTitle.trim()) return;
                onUpdateBookMeta(activeBook.id, {
                  title: editBookTitle.trim(),
                  category: editBookCategory.trim(),
                });
                setEditingBookMeta(false);
              }}
              className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/40 p-2.5"
            >
              <input
                type="text"
                value={editBookTitle}
                onChange={(e) => setEditBookTitle(e.target.value)}
                placeholder={t.bookNamePlaceholder}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <input
                type="text"
                value={editBookCategory}
                onChange={(e) => setEditBookCategory(e.target.value)}
                placeholder={t.customCatPlaceholder}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <div className="flex flex-wrap gap-1">
                {BOOK_CATEGORY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setEditBookCategory(preset)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                      editBookCategory === preset
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {getDisplayCategory(t, preset)}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex min-h-[32px] items-center rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white"
                >
                  {t.save}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBookMeta(false)}
                  className="inline-flex min-h-[32px] items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  {t.installClose}
                </button>
              </div>
            </form>
          )}

          {totalCount > 0 && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-600 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          {/* Fast 1-Tap Google Lens Add + Manual Index Entry */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleOneTapLensAdd()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.lensOneTap}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddChaptersForm((v) => !v);
                setAddPreview(null);
                setAddNotice('');
                setBookBanner(null);
              }}
              className="inline-flex min-h-[36px] min-w-0 items-center justify-center gap-1 rounded-xl bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.addIndexBtn}</span>
            </button>
          </div>

          {bookBanner && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium ${
                bookBanner.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <span className="min-w-0">{bookBanner.text}</span>
              <button
                type="button"
                onClick={() => setBookBanner(null)}
                aria-label={t.installClose}
                className="shrink-0 text-slate-500 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {lastChapter && !showAddChaptersForm && (
            <button
              type="button"
              onClick={() => onOpenBookChapter(activeBook.id, lastChapter.id)}
              className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.continueReading}: {lastChapter.title}</span>
            </button>
          )}
        </section>

        {/* Notepad / Index Entry Form */}
        {showAddChaptersForm && (
          <form
            onSubmit={handleSaveAddedChapters}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-blue-200 bg-white p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">
                {t.addIndexTitle}
              </h3>
              <button
                type="button"
                onClick={resetAddChaptersForm}
                aria-label={t.installClose}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              <input
                type="text"
                value={addIndexLabel}
                onChange={(e) => setAddIndexLabel(e.target.value)}
                placeholder={`${t.idxNumPlaceholder} (${nextChapterIndexNumber(activeBook.chapters)})`}
                className="rounded-xl border border-slate-300 px-2 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
              <input
                type="text"
                value={addPageLabel}
                onChange={(e) => setAddPageLabel(e.target.value)}
                placeholder={t.pagePlaceholder}
                className="rounded-xl border border-slate-300 px-2 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
              <input
                type="text"
                value={addSection}
                onChange={(e) => setAddSection(e.target.value)}
                placeholder={t.sectionPlaceholder}
                className="col-span-2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>

            {existingSections.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {existingSections.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setAddSection(sec)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                      addSection === sec
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
            )}

            <input
              type="text"
              value={addChapterTitle}
              onChange={(e) => setAddChapterTitle(e.target.value)}
              placeholder={t.entryTitlePlaceholder}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />

            <p className="text-[11px] leading-relaxed text-slate-500">
              {t.entryPasteHint}
            </p>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void readTextFromClipboard(
                    (txt) => {
                      setAddRawText(txt);
                      setAddPreview(null);
                    },
                    setAddNotice
                  )
                }
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                {t.clipPasteBtn}
              </button>
              <button
                type="button"
                onClick={() => addChaptersFileRef.current?.click()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5" />
                {t.pickTxtFile}
              </button>
              <input
                ref={addChaptersFileRef}
                type="file"
                accept=".txt,text/plain"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  readTxtFile(
                    f,
                    (txt, cleanName) => {
                      setAddRawText(txt);
                      if (!addChapterTitle.trim()) setAddChapterTitle(cleanName);
                      setAddPreview(null);
                    },
                    setAddNotice
                  );
                }}
                className="hidden"
              />
            </div>

            <textarea
              ref={addTextareaRef}
              rows={7}
              value={addRawText}
              onChange={(e) => {
                setAddRawText(e.target.value);
                if (addPreview) setAddPreview(null);
              }}
              placeholder={t.entryTextareaPlaceholder}
              className="w-full rounded-xl border border-slate-300 p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />

            {addNotice && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                {addNotice}
              </p>
            )}

            {addPreview && (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                <p className="text-[11px] font-bold text-emerald-950">
                  {t.indexPreviewBtn} — {addPreview.length}:
                </p>
                <div className="max-h-[190px] overflow-y-auto space-y-1.5 pr-1">
                  {addPreview.map((d, i) => (
                    <div key={`${i}-${d.rawText.length}`} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={d.indexLabel || String(i + 1)}
                        aria-label={t.idxNumPlaceholder}
                        title={t.idxNumPlaceholder}
                        onChange={(e) =>
                          setAddPreview((prev) =>
                            prev
                              ? prev.map((item, idx) =>
                                  idx === i ? { ...item, indexLabel: e.target.value } : item
                                )
                              : null
                          )
                        }
                        className="w-11 shrink-0 rounded-lg border border-emerald-300 bg-white px-1 py-1 text-[11px] text-center tabular-nums text-emerald-900 focus:border-emerald-700 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={d.pageLabel || ''}
                        placeholder={t.pageBadgePrefix}
                        aria-label={t.pagePlaceholder}
                        title={t.pagePlaceholder}
                        onChange={(e) =>
                          setAddPreview((prev) =>
                            prev
                              ? prev.map((item, idx) =>
                                  idx === i ? { ...item, pageLabel: e.target.value } : item
                                )
                              : null
                          )
                        }
                        className="w-14 shrink-0 rounded-lg border border-blue-300 bg-white px-1.5 py-1 text-[11px] text-center tabular-nums text-blue-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={d.title}
                        onChange={(e) =>
                          setAddPreview((prev) =>
                            prev
                              ? prev.map((item, idx) =>
                                  idx === i ? { ...item, title: e.target.value } : item
                                )
                              : null
                          )
                        }
                        className="flex-1 min-w-0 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              {!addPreview && (
                <button
                  type="button"
                  onClick={handlePreviewAddChapters}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-blue-300 bg-blue-50 px-3 text-xs font-semibold text-blue-900 hover:bg-blue-100"
                >
                  {t.indexPreviewBtn}
                </button>
              )}
              <button
                type="submit"
                disabled={!addRawText.trim()}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-45"
              >
                {addPreview ? t.saveIndexCount(addPreview.length) : t.saveIndexBtn}
              </button>
            </div>
          </form>
        )}

        {/* Index View / Manage Toggle + Search + Section Filters */}
        {activeBook.chapters.length > 0 && !showAddChaptersForm && (
          <div className="shrink-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 p-1 flex-1 max-w-[260px]">
                <button
                  type="button"
                  onClick={() => setBookViewMode('index')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    bookViewMode === 'index' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                  {t.indexListTab}
                </button>
                <button
                  type="button"
                  onClick={() => setBookViewMode('manage')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    bookViewMode === 'manage' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {t.manageOrderTab}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyIndexText()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                {t.copyIndexBtn}
              </button>
            </div>

            {activeBook.chapters.length >= 3 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchIndexPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={uiMsg('Clear search', 'શોધ સાફ કરો', 'खोज साफ़ करें')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {existingSections.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSectionFilter('ALL')}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    sectionFilter === 'ALL'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {t.allFilter} ({activeBook.chapters.length})
                </button>
                {existingSections.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSectionFilter(sec)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      sectionFilter === sec
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Ordered Index / Chapters List */}
        {!showAddChaptersForm && (
        <section className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-200 bg-white p-2.5">
          {activeBook.chapters.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <BookMarked className="mx-auto h-9 w-9 text-slate-300" />
              <p className="text-sm font-medium text-slate-700">{t.emptyBookTitle}</p>
              <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                {t.emptyBookSub}
              </p>
              <button
                type="button"
                onClick={() => setShowAddChaptersForm(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.pasteFirstChapter}
              </button>
            </div>
          ) : filteredChapters.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              {t.noSearchMatch}
            </p>
          ) : bookViewMode === 'index' ? (
            <div className="space-y-3">
              {groupedIndexSections.map((group) => (
                <div key={group.sectionName || '__all__'} className="space-y-1.5">
                  {group.sectionName && (
                    <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                      <h3 className="text-[11px] font-bold uppercase tracking-wide text-blue-800">
                        {group.sectionName}
                      </h3>
                      <span className="text-[10px] text-slate-500 tabular-nums">
                        {group.items.length}
                      </span>
                    </div>
                  )}
                  <div className="divide-y divide-slate-100">
                    {group.items.map(({ ch, originalIndex }) =>
                      renderChapterRow(ch, originalIndex, false)
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredChapters.map(({ ch, originalIndex }) =>
                renderChapterRow(ch, originalIndex, true)
              )}
            </div>
          )}
        </section>
        )}
      </div>
    );
  }

  // --- View A: Bookshelf Overview with Category Filters ---
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 sm:gap-2 overflow-hidden">
      <section className="shrink-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold text-slate-900 truncate">
            {t.booksHeading}
          </h2>
          <p className="text-[10px] text-slate-500 truncate">
            {t.booksSub}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowNewBookForm((v) => !v);
            setFormNotice('');
            setNewBookPreview(null);
          }}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.newBookBtn}
        </button>
      </section>

      {showNewBookForm && (
        <form
          onSubmit={handleSaveNewBook}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-blue-200 bg-white p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-900">{t.newBookFormTitle}</h3>
            <button
              type="button"
              onClick={resetNewBookForm}
              aria-label={t.installClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <input
            type="text"
            value={newBookTitle}
            onChange={(e) => setNewBookTitle(e.target.value)}
            placeholder={t.bookNamePlaceholder}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-600 block">
              {t.catLabel}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {BOOK_CATEGORY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewBookCategory(preset)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    newBookCategory === preset
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {getDisplayCategory(t, preset)}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={newBookCategory}
              onChange={(e) => setNewBookCategory(e.target.value)}
              placeholder={t.customCatPlaceholder}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <label className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
            <span className="shrink-0">{t.bookLangLabel}</span>
            <select
              value={newBookLang}
              onChange={(e) => setNewBookLang(e.target.value as SourceLangSelection)}
              className="h-8 flex-1 max-w-[210px] rounded-lg border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-800 focus:border-blue-700 focus:bg-white focus:outline-none"
            >
              <option value="auto">{t.autoDetectOpt}</option>
              {SOURCE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {uiLang === 'en' ? l.nativeName : `${l.labelHi} (${l.nativeName})`}
                </option>
              ))}
            </select>
          </label>

          <p className="text-[11px] leading-relaxed text-slate-500">
            {t.booksPasteHint}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void readTextFromClipboard(
                  (txt) => {
                    setNewBookRawText(txt);
                    setNewBookPreview(null);
                  },
                  setFormNotice
                )
              }
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              {t.pasteBtn}
            </button>
            <button
              type="button"
              onClick={() => txtFileInputRef.current?.click()}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5" />
              {t.pickTxtFile}
            </button>
            <input
              ref={txtFileInputRef}
              type="file"
              accept=".txt,text/plain"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                readTxtFile(
                  f,
                  (txt, cleanName) => {
                    setNewBookRawText(txt);
                    if (!newBookTitle.trim()) setNewBookTitle(cleanName);
                    setNewBookPreview(null);
                  },
                  setFormNotice
                );
              }}
              className="hidden"
            />
          </div>

          <textarea
            rows={6}
            value={newBookRawText}
            onChange={(e) => {
              setNewBookRawText(e.target.value);
              if (newBookPreview) setNewBookPreview(null);
            }}
            placeholder={t.newBookTextPlaceholder}
            className="w-full rounded-xl border border-slate-300 p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />

          {formNotice && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
              {formNotice}
            </p>
          )}

          {newBookPreview && (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
              <p className="text-[11px] font-bold text-emerald-950">
                {t.indexPreviewBtn} — {newBookPreview.length}:
              </p>
              <div className="max-h-[180px] overflow-y-auto space-y-1.5 pr-1">
                {newBookPreview.map((d, i) => (
                  <div key={`${i}-${d.rawText.length}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={d.indexLabel || String(i + 1)}
                      aria-label={t.idxNumPlaceholder}
                      title={t.idxNumPlaceholder}
                      onChange={(e) =>
                        setNewBookPreview((prev) =>
                          prev
                            ? prev.map((item, idx) =>
                                idx === i ? { ...item, indexLabel: e.target.value } : item
                              )
                            : null
                        )
                      }
                      className="w-11 shrink-0 rounded-lg border border-emerald-300 bg-white px-1 py-1 text-[11px] text-center tabular-nums text-emerald-900 focus:border-emerald-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={d.pageLabel || ''}
                      placeholder={t.pageBadgePrefix}
                      aria-label={t.pagePlaceholder}
                      title={t.pagePlaceholder}
                      onChange={(e) =>
                        setNewBookPreview((prev) =>
                          prev
                            ? prev.map((item, idx) =>
                                idx === i ? { ...item, pageLabel: e.target.value } : item
                              )
                            : null
                        )
                      }
                      className="w-14 shrink-0 rounded-lg border border-blue-300 bg-white px-1.5 py-1 text-[11px] text-center tabular-nums text-blue-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={d.title}
                      onChange={(e) =>
                        setNewBookPreview((prev) =>
                          prev
                            ? prev.map((item, idx) =>
                                idx === i ? { ...item, title: e.target.value } : item
                              )
                            : null
                        )
                      }
                      className="flex-1 min-w-0 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            {newBookRawText.trim() && !newBookPreview && (
              <button
                type="button"
                onClick={handlePreviewNewBook}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-blue-300 bg-blue-50 px-3 text-xs font-semibold text-blue-900 hover:bg-blue-100"
              >
                {t.indexPreviewBtn}
              </button>
            )}
            <button
              type="submit"
              className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {newBookPreview
                ? t.saveBookWithCount(newBookPreview.length)
                : t.saveBookBtn}
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Strip */}
      {!showNewBookForm && availableCategories.length > 1 && (
        <div className="shrink-0 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
              categoryFilter === 'ALL'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {t.allFilter} ({books.length})
          </button>
          {availableCategories.map((cat) => {
            const count = books.filter(
              (b) => (b.category?.trim() || UNCATEGORIZED_LABEL) === cat
            ).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  categoryFilter === cat
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {cat === UNCATEGORIZED_LABEL
                  ? uiMsg('General', 'સામાન્ય', UNCATEGORIZED_LABEL)
                  : getDisplayCategory(t, cat)}{' '}
                ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Saved Books List */}
      {!showNewBookForm && (
      <section className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-200 bg-white p-2.5">
        {!booksLoaded ? (
          <p className="py-10 text-center text-xs text-slate-500">
            {uiMsg('Loading books...', 'પુસ્તકો લોડ થઈ રહ્યા છે...', 'किताबें लोड हो रही हैं...')}
          </p>
        ) : filteredBooks.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <BookMarked className="mx-auto h-9 w-9 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">
              {books.length === 0 ? t.noBooksYet : t.noBooksInCat}
            </p>
            <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
              {t.noBooksGuide}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredBooks.map((book) => {
              const total = book.chapters.length;
              const done = book.chapters.filter((c) => c.completed).length;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              const lastCh = book.chapters.find((c) => c.id === book.lastOpenedChapterId);
              const isConfirmDelete = confirmDeleteBookId === book.id;

              return (
                <div key={book.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectBookId(book.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-sm font-bold text-slate-900 break-words">{book.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {book.category ? (
                          <span className="font-semibold text-blue-700">
                            {getDisplayCategory(t, book.category)} ·{' '}
                          </span>
                        ) : null}
                        {t.indexCountLabel(total, done, pct)}
                        {book.defaultSourceLang !== 'auto'
                          ? ` · ${langDisplay(book.defaultSourceLang)}`
                          : ''}
                      </p>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectBookId(book.id)}
                        className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                      >
                        {t.openIndex}
                      </button>
                      {isConfirmDelete ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteBook(book.id);
                              setConfirmDeleteBookId(null);
                            }}
                            className="min-h-[34px] rounded-lg bg-red-600 px-2.5 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            {t.yes}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBookId(null)}
                            className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700"
                          >
                            {t.no}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBookId(book.id)}
                          aria-label={t.deleteLabel}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {total > 0 && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-200"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}

                  {lastCh && (
                    <button
                      type="button"
                      onClick={() => onOpenBookChapter(book.id, lastCh.id)}
                      className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-100"
                    >
                      <BookOpen className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{t.readDirectly}: {lastCh.title}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}
    </div>
  );
};
