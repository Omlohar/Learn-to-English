import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type UiLang = 'en' | 'gu' | 'hi';

const UI_LANG_STORAGE_KEY = 'padhoguide_ui_lang_v1';

export const UI_LANG_OPTIONS: Array<{ code: UiLang; short: string; label: string }> = [
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'gu', short: 'ગુ', label: 'ગુજરાતી' },
  { code: 'hi', short: 'हि', label: 'हिन्दी' },
];

export interface UiStrings {
  // Header & Nav
  photoBtn: string;
  install: string;
  darkMode: string;
  lightMode: string;
  modeAuto: string;
  modeOnline: string;
  modeOffline: string;
  modeShortAuto: string;
  modeShortOn: string;
  modeShortOff: string;
  modeStatusOffline: string;
  modeStatusOnline: string;
  modeStatusNoNet: string;
  textLabel: string;
  meaningLabel: string;
  autoOptionPrefix: string;
  navScan: string;
  navRead: string;
  navBooks: string;

  // About & Footer
  aboutBtn: string;
  aboutTitle: string;
  aboutDesc: string;
  aboutFirmLabel: string;
  aboutEmailLabel: string;
  aboutCopyEmail: string;
  aboutCopied: string;
  aboutSendEmail: string;
  aboutClose: string;

  // PWA Install Modal
  installTitle: string;
  installOk: string;
  installClose: string;

  // Camera Modal
  camTitle: string;
  camClose: string;
  camHint: string;
  camSwitch: string;
  camHdPhone: string;
  camClickHere: string;
  camChooseGallery: string;
  camNoBrowser: string;
  camNoPerm: string;

  // Home / PhotoScannerWorkspace
  tileCamera: string;
  tileGallery: string;
  tileLens: string;
  tilePaste: string;
  myBooksBtn: string;
  autoScan: string;
  subTabPhoto: string;
  subTabSamples: string;
  subTabWrite: string;
  noPhotoTitle: string;
  noPhotoSub: string;
  testSamplePhoto: string;
  photoPreview: string;
  cropActive: string;
  remove: string;
  filterLabel: string;
  filterAuto: string;
  filterGray: string;
  filterShadow: string;
  filterDark: string;
  rotate: string;
  crop: string;
  reset: string;
  fullScan: string;
  scanning: string;
  cancel: string;
  readBtn: string;
  clipPaste: string;
  lessonTitleOpt: string;
  pastePlaceholder: string;
  detectingLang: string;
  readParagraph: string;
  ocrPickHint: string;
  cropHint: string;

  // Library & Vocab
  backupTitle: string;
  backupSave: string;
  backupAdd: string;
  tabBooks: string;
  tabFreeLib: string;
  tabLessons: string;
  tabWords: string;
  noChaptersTitle: string;
  noChaptersSub: string;
  noWords: string;
  wordPractice: string;
  listenPron: string;
  showMeaning: string;
  hideMeaning: string;
  next: string;
  readPronLabel: string;
  meaningColon: string;
  deleteLabel: string;

  // My Books & Index
  booksHeading: string;
  booksSub: string;
  newBookBtn: string;
  newBookFormTitle: string;
  bookNamePlaceholder: string;
  catLabel: string;
  customCatPlaceholder: string;
  bookLangLabel: string;
  autoDetectOpt: string;
  booksPasteHint: string;
  pasteBtn: string;
  pickTxtFile: string;
  newBookTextPlaceholder: string;
  indexPreviewBtn: string;
  saveBookBtn: string;
  saveBookWithCount: (n: number) => string;
  allFilter: string;
  noBooksYet: string;
  noBooksInCat: string;
  noBooksGuide: string;
  openIndex: string;
  yes: string;
  no: string;
  readDirectly: string;
  indexCountLabel: (total: number, done: number, pct: number) => string;
  lensOneTap: string;
  addIndexBtn: string;
  continueReading: string;
  addIndexTitle: string;
  idxNumPlaceholder: string;
  pagePlaceholder: string;
  pageBadgePrefix: string;
  sectionPlaceholder: string;
  entryTitlePlaceholder: string;
  entryPasteHint: string;
  clipPasteBtn: string;
  entryTextareaPlaceholder: string;
  saveIndexBtn: string;
  saveIndexCount: (n: number) => string;
  indexListTab: string;
  manageOrderTab: string;
  copyIndexBtn: string;
  searchIndexPlaceholder: string;
  emptyBookTitle: string;
  emptyBookSub: string;
  pasteFirstChapter: string;
  noSearchMatch: string;
  save: string;
  completedWord: string;
  lastReadWord: string;
  backToAllBooks: string;
  editBookMetaLabel: string;
  catDisplayMap: Record<string, string>;

  // Chapter Reader
  back: string;
  prev: string;
  nextShort: string;
  prevChapter: string;
  nextChapter: string;
  markDone: string;
  markedDone: string;
  chapterDoneShort: string;
  markDoneShort: string;
  pauseHere: string;
  resumeHere: string;
  fromStart: string;
  listenFullPage: string;
  listenInLang: (lang: string) => string;
  listenLinePlusLang: (lang: string) => string;
  fullPageOpt: string;
  lines5Opt: string;
  lines10Opt: string;
  wordsBtn: string;
  byLine: string;
  together: string;
  sourcePhotoBtn: string;
  sourcePhotoLabel: string;
  editBtn: string;
  paneAll: string;
  paneMeaning: (lang: string) => string;
  searchWordPlaceholder: string;
  searchBtn: string;
  wordLookupTitle: string;
  tickedWordsTitle: (n: number) => string;
  listenAll: string;
  sectionOriginalTitle: (src: string) => string;
  sectionPronTitle: string;
  sectionMeaningTitle: (lang: string) => string;
  listenTarget: (lang: string) => string;
  listenPlusTarget: (lang: string) => string;
  slowListen: string;
  partsListen: string;
  meanListen: (lang: string) => string;
  lookingUp: string;
  saveWordAria: string;
  boostTitle: string;
}

export const UI_STRINGS: Record<UiLang, UiStrings> = {
  en: {
    photoBtn: 'Photo',
    install: 'Install',
    darkMode: 'Dark Mode',
    lightMode: 'Light Mode',
    modeAuto: 'Auto',
    modeOnline: 'Online',
    modeOffline: 'Offline',
    modeShortAuto: 'Auto',
    modeShortOn: 'On',
    modeShortOff: 'Off',
    modeStatusOffline: 'Offline mode',
    modeStatusOnline: 'Online active',
    modeStatusNoNet: 'No internet — Offline',
    textLabel: 'Text:',
    meaningLabel: 'Meaning:',
    autoOptionPrefix: 'Text: Auto',
    navScan: 'Scan',
    navRead: 'Read',
    navBooks: 'Books',

    aboutBtn: 'About',
    aboutTitle: 'About ReadMaster',
    aboutDesc:
      'Scan book pages, paste text from Google Lens, organize chapters with an index, and listen with instant pronunciation and meaning in English and 14 Indian languages — works offline too.',
    aboutFirmLabel: 'Developed by',
    aboutEmailLabel: 'Email',
    aboutCopyEmail: 'Copy Email',
    aboutCopied: 'Copied!',
    aboutSendEmail: 'Send Email',
    aboutClose: 'Close',

    installTitle: 'Install Offline App',
    installOk: 'OK',
    installClose: 'Close',

    camTitle: 'Capture Book Page Photo',
    camClose: 'Close Camera',
    camHint: 'Keep page straight and well-lit',
    camSwitch: 'Switch Camera',
    camHdPhone: 'HD Phone Cam',
    camClickHere: 'Capture',
    camChooseGallery: 'Pick from Camera / Gallery',
    camNoBrowser: 'Live camera is not available in this browser. Pick a photo below.',
    camNoPerm: 'Camera permission denied or unavailable. You can pick a photo below.',

    tileCamera: 'Camera',
    tileGallery: 'Gallery',
    tileLens: 'Lens',
    tilePaste: 'Paste',
    myBooksBtn: 'My Books & Index',
    autoScan: 'Auto scan',
    subTabPhoto: 'Photo',
    subTabSamples: 'Samples',
    subTabWrite: 'Write',
    noPhotoTitle: 'No photo selected yet',
    noPhotoSub: 'Tap Camera / Gallery above or paste text in My Books.',
    testSamplePhoto: 'Try Sample Photo',
    photoPreview: 'Photo Preview',
    cropActive: '(Crop active)',
    remove: 'Remove',
    filterLabel: 'Scan filter (books & screenshots):',
    filterAuto: 'Smart Auto',
    filterGray: 'Clean Gray',
    filterShadow: 'No Shadow',
    filterDark: 'Dark Photo',
    rotate: 'Rotate',
    crop: 'Crop',
    reset: 'Reset',
    fullScan: 'Scan Page',
    scanning: 'Scanning...',
    cancel: 'Cancel',
    readBtn: 'Read',
    clipPaste: 'Clipboard Paste',
    lessonTitleOpt: 'Lesson title (optional)',
    pastePlaceholder: 'Paste text copied from Google Lens or anywhere...',
    detectingLang: 'Detecting language...',
    readParagraph: 'Read Paragraph',
    ocrPickHint: 'For handwritten or hard pages, tap Lens above (or long-press photo in Chrome).',
    cropHint: 'Drag on the photo to crop, or adjust sliders below.',

    backupTitle: 'Backup (on device)',
    backupSave: 'Save',
    backupAdd: 'Import',
    tabBooks: 'Books',
    tabFreeLib: 'Free Lib',
    tabLessons: 'Saved',
    tabWords: 'Words',
    noChaptersTitle: 'No saved lessons yet',
    noChaptersSub: 'Open a lesson and tap Save.',
    noWords: 'No saved words yet. Tap any word while reading to save it.',
    wordPractice: 'Word Flashcards',
    listenPron: 'Listen',
    showMeaning: 'Show Meaning',
    hideMeaning: 'Hide Meaning',
    next: 'Next',
    readPronLabel: 'Read',
    meaningColon: 'Meaning',
    deleteLabel: 'Delete',

    booksHeading: 'My Books & Index',
    booksSub: 'Keep Medical, Stories, or Study books separate',
    newBookBtn: 'New Book',
    newBookFormTitle: 'Create New Book / Collection',
    bookNamePlaceholder: 'Name (e.g. Medical Notes, Stories, Class 8 English)',
    catLabel: 'Category (pick or type your own):',
    customCatPlaceholder: 'Custom category (e.g. Remedies, Stories, Notes)',
    bookLangLabel: 'Book language:',
    autoDetectOpt: 'Auto Detect',
    booksPasteHint: 'Paste text from Google Lens. Headings like Chapter 1, अध्याय 1, or --- auto-split into Index items.',
    pasteBtn: 'Paste',
    pickTxtFile: 'Pick .txt File',
    newBookTextPlaceholder: 'Paste full book or first chapter here (optional)...',
    indexPreviewBtn: 'Preview Index',
    saveBookBtn: 'Save Book',
    saveBookWithCount: (n) => `Save Book & ${n} Entries`,
    allFilter: 'All',
    noBooksYet: 'No books or indexes created yet',
    noBooksInCat: 'No books in this category',
    noBooksGuide: 'Tap "+ New Book" above to organize Medical, Story, or Study notes and paste from Google Lens.',
    openIndex: 'Open Index',
    yes: 'Yes',
    no: 'No',
    readDirectly: 'Read Now',
    indexCountLabel: (total, done, pct) => `${total} entries · ${done}/${total} done (${pct}%)`,
    lensOneTap: 'Lens 1-Tap',
    addIndexBtn: 'Add Index',
    continueReading: 'Continue',
    addIndexTitle: 'Add Index / Chapter (1 or many)',
    idxNumPlaceholder: 'No.',
    pagePlaceholder: 'Page (e.g. 14)',
    pageBadgePrefix: 'p.',
    sectionPlaceholder: 'Section (e.g. Medical, Story, Part 1)',
    entryTitlePlaceholder: 'Title / Topic / Story name (optional)',
    entryPasteHint: 'Paste text from Google Lens. Use Chapter 1 / अध्याय 1 / --- to split multiple chapters at once.',
    clipPasteBtn: 'Paste Clipboard',
    entryTextareaPlaceholder: 'Paste text copied from Google Lens or anywhere...',
    saveIndexBtn: 'Save to Index',
    saveIndexCount: (n) => `Save ${n} Entries`,
    indexListTab: 'Index List',
    manageOrderTab: 'Order / Delete',
    copyIndexBtn: 'Copy Index',
    searchIndexPlaceholder: 'Search index (title, number, section)...',
    emptyBookTitle: 'No entries in this index yet',
    emptyBookSub: 'Copy a chapter in Google Lens and tap "Lens 1-Tap", or add with section via "Add Index".',
    pasteFirstChapter: 'Paste First Chapter',
    noSearchMatch: 'No matching entry found.',
    save: 'Save',
    completedWord: 'Done',
    lastReadWord: 'Last read',
    backToAllBooks: 'Back to all books',
    editBookMetaLabel: 'Edit book title & category',
    catDisplayMap: {
      'चिकित्सा': 'Medical',
      'स्टोरी / कहानी': 'Stories',
      'पढ़ाई / अध्याय': 'Study / Chapters',
      'संस्कृत': 'Sanskrit',
      'अंग्रेजी': 'English',
      'नोट्स / अन्य': 'Notes / Other',
    },

    back: 'Back',
    prev: 'Prev',
    nextShort: 'Next',
    prevChapter: 'Prev Chapter',
    nextChapter: 'Next Chapter',
    markDone: 'Mark Completed',
    markedDone: 'Chapter Done ✓',
    chapterDoneShort: 'Done',
    markDoneShort: 'Mark Done',
    pauseHere: 'Pause Here',
    resumeHere: 'Resume Here',
    fromStart: 'From Start',
    listenFullPage: 'Read Full Page',
    listenInLang: (lang) => `Listen in ${lang}`,
    listenLinePlusLang: (lang) => `1 Line + ${lang}`,
    fullPageOpt: 'Full Page',
    lines5Opt: '5 Lines',
    lines10Opt: '10 Lines',
    wordsBtn: 'Words',
    byLine: 'By Line',
    together: 'Paragraph',
    sourcePhotoBtn: 'Photo',
    sourcePhotoLabel: 'Original photo (for checking lines)',
    editBtn: 'Edit',
    paneAll: 'All',
    paneMeaning: (lang) => `${lang} Meaning`,
    searchWordPlaceholder: 'Type any word to check meaning...',
    searchBtn: 'Search',
    wordLookupTitle: 'Word Meaning (Search or Tap)',
    tickedWordsTitle: (n) => `✓ Ticked Words (${n}) — tap to listen`,
    listenAll: 'Listen All',
    sectionOriginalTitle: (src) => `1. ${src} Text (tap any word)`,
    sectionPronTitle: '2. How to Read — Pronunciation',
    sectionMeaningTitle: (lang) => `3. ${lang} Translation`,
    listenTarget: (lang) => `Listen ${lang}`,
    listenPlusTarget: (lang) => `Play+${lang}`,
    slowListen: 'Listen Slowly',
    partsListen: 'Syllables',
    meanListen: (lang) => `${lang} Meaning Audio`,
    lookingUp: 'Looking up meaning...',
    saveWordAria: 'Save word',
    boostTitle: 'Voice booster (up to 4× louder online audio)',
  },

  gu: {
    photoBtn: 'ફોટો',
    install: 'ઇન્સ્ટોલ',
    darkMode: 'ડાર્ક મોડ',
    lightMode: 'લાઇટ મોડ',
    modeAuto: 'ઓટો',
    modeOnline: 'ઓનલાઇન',
    modeOffline: 'ઓફલાઇન',
    modeShortAuto: 'ઓટો',
    modeShortOn: 'ઓન',
    modeShortOff: 'ઓફ',
    modeStatusOffline: 'ઓફલાઇન મોડ',
    modeStatusOnline: 'ઓનલાઇન ચાલુ',
    modeStatusNoNet: 'નેટ બંધ — ઓફલાઇન',
    textLabel: 'પાઠ:',
    meaningLabel: 'અર્થ:',
    autoOptionPrefix: 'પાઠ: ઓટો',
    navScan: 'સ્કેન',
    navRead: 'વાંચો',
    navBooks: 'પુસ્તકો',

    aboutBtn: 'વિશે',
    aboutTitle: 'ReadMaster વિશે',
    aboutDesc:
      'પુસ્તકના પાના સ્કેન કરો, Google Lens માંથી લખાણ પેસ્ટ કરો, ઇન્ડેક્સ સાથે પ્રકરણો સાચવો, અને અંગ્રેજી તેમજ 14 ભારતીય ભાષાઓમાં ઉચ્ચાર અને અર્થ સાથે સાંભળો — ઓફલાઇન પણ ચાલે છે.',
    aboutFirmLabel: 'બનાવનાર ફર્મ',
    aboutEmailLabel: 'ઈમેલ',
    aboutCopyEmail: 'ઈમેલ કોપી કરો',
    aboutCopied: 'કોપી થયું!',
    aboutSendEmail: 'ઈમેલ મોકલો',
    aboutClose: 'બંધ કરો',

    installTitle: 'ઓફલાઇન એપ ઇન્સ્ટોલ કરો',
    installOk: 'બરાબર',
    installClose: 'બંધ કરો',

    camTitle: 'પુસ્તકના પાનાનો ફોટો લો',
    camClose: 'કેમેરા બંધ કરો',
    camHint: 'પાનું સીધું અને પ્રકાશમાં રાખો',
    camSwitch: 'કેમેરા બદલો',
    camHdPhone: 'HD ફોન કેમેરા',
    camClickHere: 'ફોટો લો',
    camChooseGallery: 'કેમેરા / ગેલેરીમાંથી પસંદ કરો',
    camNoBrowser: 'આ બ્રાઉઝરમાં લાઇવ કેમેરા ઉપલબ્ધ નથી. નીચેથી ફોટો પસંદ કરો.',
    camNoPerm: 'કેમેરાની મંજૂરી મળી નથી. નીચેથી ફોટો પસંદ કરો.',

    tileCamera: 'કેમેરા',
    tileGallery: 'ગેલેરી',
    tileLens: 'Lens',
    tilePaste: 'પેસ્ટ',
    myBooksBtn: 'મારા પુસ્તકો અને ઇન્ડેક્સ',
    autoScan: 'ઓટો સ્કેન',
    subTabPhoto: 'ફોટો',
    subTabSamples: 'સેમ્પલ',
    subTabWrite: 'લખો',
    noPhotoTitle: 'હજી કોઈ ફોટો પસંદ કર્યો નથી',
    noPhotoSub: 'ઉપર કેમેરા / ગેલેરી દબાવો અથવા મારા પુસ્તકોમાં ટેક્સ્ટ પેસ્ટ કરો.',
    testSamplePhoto: 'સેમ્પલ ફોટો ટેસ્ટ કરો',
    photoPreview: 'ફોટો પ્રિવ્યૂ',
    cropActive: '(ક્રોપ ચાલુ)',
    remove: 'હટાવો',
    filterLabel: 'સ્કેન ફિલ્ટર (પુસ્તક અને સ્ક્રીનશોટ):',
    filterAuto: 'સ્માર્ટ ઓટો',
    filterGray: 'સાફ ગ્રે',
    filterShadow: 'છાયો હટાવો',
    filterDark: 'ડાર્ક ફોટો',
    rotate: 'ફેરવો',
    crop: 'ક્રોપ',
    reset: 'રીસેટ',
    fullScan: 'પૂરો સ્કેન કરો',
    scanning: 'સ્કેન ચાલુ...',
    cancel: 'રદ કરો',
    readBtn: 'વાંચો',
    clipPaste: 'ક્લિપબોર્ડ પેસ્ટ',
    lessonTitleOpt: 'પાઠનું નામ (મરજિયાત)',
    pastePlaceholder: 'Google Lens અથવા ગમે ત્યાંથી કોપી કરેલ ટેક્સ્ટ અહીં પેસ્ટ કરો...',
    detectingLang: 'ભાષા ઓળખાઈ રહી છે...',
    readParagraph: 'આખો ફકરો વાંચો',
    ocrPickHint: 'હાથથી લખેલા પાના માટે ઉપર Lens દબાવો (અથવા Chrome માં ફોટો પર દબાવી રાખો).',
    cropHint: 'ક્રોપ કરવા ફોટો પર આંગળી ફેરવો અથવા નીચેના સ્લાઇડર વાપરો.',

    backupTitle: 'ડેટા બેકઅપ (ફોનમાં)',
    backupSave: 'સેવ',
    backupAdd: 'ઉમેરો',
    tabBooks: 'પુસ્તકો',
    tabFreeLib: 'મફત',
    tabLessons: 'સાચવેલા',
    tabWords: 'શબ્દો',
    noChaptersTitle: 'હજી કોઈ પાઠ સાચવ્યો નથી',
    noChaptersSub: 'કોઈ પણ પાઠ ખોલીને સેવ દબાવો.',
    noWords: 'હજી કોઈ શબ્દ સાચવ્યો નથી. વાંચતી વખતે શબ્દ પર ટેપ કરો.',
    wordPractice: 'શબ્દ અભ્યાસ (ફ્લેશકાર્ડ)',
    listenPron: 'સાંભળો',
    showMeaning: 'અર્થ જુઓ',
    hideMeaning: 'અર્થ છુપાવો',
    next: 'આગળ',
    readPronLabel: 'વાંચો',
    meaningColon: 'અર્થ',
    deleteLabel: 'હટાવો',

    booksHeading: 'મારા પુસ્તકો અને ઇન્ડેક્સ',
    booksSub: 'ચિકિત્સા, વાર્તા કે અભ્યાસ અલગ-અલગ રાખો',
    newBookBtn: 'નવું પુસ્તક',
    newBookFormTitle: 'નવું પુસ્તક / સંગ્રહ બનાવો',
    bookNamePlaceholder: 'નામ (દા.ત. ચિકિત્સા, વાર્તા સંગ્રહ, Class 8 English)',
    catLabel: 'કેટેગરી પસંદ કરો (અથવા જાતે લખો):',
    customCatPlaceholder: 'કસ્ટમ કેટેગરી (દા.ત. ઉપચાર, વાર્તા, નોટ્સ)',
    bookLangLabel: 'પુસ્તકની ભાષા:',
    autoDetectOpt: 'ઓટો ઓળખ',
    booksPasteHint: 'Google Lens નું ટેક્સ્ટ પેસ્ટ કરો. Chapter 1, अध्याय 1, કે --- થી આપમેળે ઇન્ડેક્સ બનશે.',
    pasteBtn: 'પેસ્ટ કરો',
    pickTxtFile: '.txt ફાઇલ પસંદ કરો',
    newBookTextPlaceholder: 'આખું પુસ્તક કે પહેલો પ્રકરણ અહીં પેસ્ટ કરો (મરજિયાત)...',
    indexPreviewBtn: 'ઇન્ડેક્સ પ્રિવ્યૂ',
    saveBookBtn: 'પુસ્તક સેવ કરો',
    saveBookWithCount: (n) => `પુસ્તક અને ${n} ઇન્ડેક્સ સેવ કરો`,
    allFilter: 'બધા',
    noBooksYet: 'હજી કોઈ પુસ્તક કે ઇન્ડેક્સ બનાવ્યું નથી',
    noBooksInCat: 'આ કેટેગરીમાં કોઈ પુસ્તક નથી',
    noBooksGuide: 'ઉપર "+ નવું પુસ્તક" દબાવીને ચિકિત્સા, વાર્તા કે અભ્યાસના અલગ પુસ્તકો બનાવો.',
    openIndex: 'ઇન્ડેક્સ ખોલો',
    yes: 'હા',
    no: 'ના',
    readDirectly: 'સીધું વાંચો',
    indexCountLabel: (total, done, pct) => `${total} ઇન્ડેક્સ · ${done}/${total} પૂરા (${pct}%)`,
    lensOneTap: 'Lens 1-ટેપ',
    addIndexBtn: 'ઇન્ડેક્સ ઉમેરો',
    continueReading: 'અહીંથી આગળ વાંચો',
    addIndexTitle: 'નવું ઇન્ડેક્સ / પ્રકરણ ઉમેરો (1 કે વધારે)',
    idxNumPlaceholder: 'નં.',
    pagePlaceholder: 'પેજ (દા.ત. 14)',
    pageBadgePrefix: 'પૃ.',
    sectionPlaceholder: 'વિભાગ (દા.ત. ચિકિત્સા, વાર્તા, ભાગ 1)',
    entryTitlePlaceholder: 'શીર્ષક / વિષય / વાર્તાનું નામ (મરજિયાત)',
    entryPasteHint: 'Google Lens માંથી કોપી કરેલું પેસ્ટ કરો. એકસાથે અનેક પ્રકરણ માટે Chapter 1 / --- વાપરો.',
    clipPasteBtn: 'ક્લિપબોર્ડ પેસ્ટ',
    entryTextareaPlaceholder: 'Google Lens અથવા ગમે ત્યાંથી કોપી કરેલ ટેક્સ્ટ અહીં પેસ્ટ કરો...',
    saveIndexBtn: 'ઇન્ડેક્સમાં સેવ કરો',
    saveIndexCount: (n) => `${n} ઇન્ડેક્સ સેવ કરો`,
    indexListTab: 'ઇન્ડેક્સ યાદી',
    manageOrderTab: 'ક્રમ / હટાવો',
    copyIndexBtn: 'ઇન્ડેક્સ કોપી',
    searchIndexPlaceholder: 'ઇન્ડેક્સમાં શોધો (નામ, નંબર, વિભાગ)...',
    emptyBookTitle: 'આ ઇન્ડેક્સમાં હજી કોઈ પ્રકરણ નથી',
    emptyBookSub: 'Google Lens માંથી કોપી કરીને "Lens 1-ટેપ" દબાવો અથવા "ઇન્ડેક્સ ઉમેરો" થી ઉમેરો.',
    pasteFirstChapter: 'પહેલું પ્રકરણ પેસ્ટ કરો',
    noSearchMatch: 'કોઈ પ્રકરણ મળ્યું નથી.',
    save: 'સેવ કરો',
    completedWord: 'પૂરું',
    lastReadWord: 'છેલ્લે વાંચ્યું',
    backToAllBooks: 'બધા પુસ્તકો પર પાછા',
    editBookMetaLabel: 'પુસ્તકનું નામ અને વિષય બદલો',
    catDisplayMap: {
      'चिकित्सा': 'ચિકિત્સા',
      'स्टोरी / कहानी': 'વાર્તા / સ્ટોરી',
      'पढ़ाई / अध्याय': 'અભ્યાસ / પ્રકરણ',
      'संस्कृत': 'સંસ્કૃત',
      'अंग्रेजी': 'અંગ્રેજી',
      'नोट्स / अन्य': 'નોટ્સ / અન્ય',
    },

    back: 'પાછા',
    prev: 'પાછલું',
    nextShort: 'આગળ',
    prevChapter: 'પાછલું પ્રકરણ',
    nextChapter: 'આગળનું પ્રકરણ',
    markDone: 'પૂરું નિશાન કરો',
    markedDone: 'પ્રકરણ પૂરું ✓',
    chapterDoneShort: 'પૂરું થયું',
    markDoneShort: 'પૂરું ટિક',
    pauseHere: 'અહીં રોકો',
    resumeHere: 'અહીંથી આગળ સાંભળો',
    fromStart: 'શરૂઆતથી',
    listenFullPage: 'આખું પાનું સાંભળો',
    listenInLang: (lang) => `${lang} માં સાંભળો`,
    listenLinePlusLang: (lang) => `1 લાઇન + ${lang}`,
    fullPageOpt: 'આખું પાનું',
    lines5Opt: '5 લાઇન',
    lines10Opt: '10 લાઇન',
    wordsBtn: 'શબ્દો',
    byLine: 'લાઇનથી',
    together: 'એકસાથે',
    sourcePhotoBtn: 'ફોટો',
    sourcePhotoLabel: 'તમારો અસલી ફોટો (લાઇન મેળવવા માટે)',
    editBtn: 'ફેરફાર',
    paneAll: 'બધું',
    paneMeaning: (lang) => `${lang} અર્થ`,
    searchWordPlaceholder: 'કોઈ પણ શબ્દ લખીને અર્થ જુઓ...',
    searchBtn: 'શોધો',
    wordLookupTitle: 'શબ્દ-અર્થ (શોધો અથવા ટેપ કરો)',
    tickedWordsTitle: (n) => `✓ ટિક કરેલા શબ્દો (${n}) — સાંભળવા ટેપ કરો`,
    listenAll: 'બધા સાંભળો',
    sectionOriginalTitle: (src) => `1. ${src} પાઠ (શબ્દ પર ટેપ કરો)`,
    sectionPronTitle: '2. કેવી રીતે વાંચવું — ઉચ્ચારણ',
    sectionMeaningTitle: (lang) => `3. ${lang} અનુવાદ`,
    listenTarget: (lang) => `${lang} સાંભળો`,
    listenPlusTarget: (lang) => `સાંભળો+${lang}`,
    slowListen: 'ધીમે ફરી સાંભળો',
    partsListen: 'ટુકડામાં સાંભળો',
    meanListen: (lang) => `${lang} અર્થ સાંભળો`,
    lookingUp: 'અર્થ શોધી રહ્યા છીએ...',
    saveWordAria: 'શબ્દ સાચવો',
    boostTitle: 'વોઇસ બૂસ્ટર (ઓનલાઇન અવાજ 4× સુધી મોટો કરો)',
  },

  hi: {
    photoBtn: 'फ़ोटो',
    install: 'इंस्टॉल',
    darkMode: 'डार्क मोड',
    lightMode: 'लाइट मोड',
    modeAuto: 'ऑटो',
    modeOnline: 'ऑनलाइन',
    modeOffline: 'ऑफ़लाइन',
    modeShortAuto: 'ऑटो',
    modeShortOn: 'ऑन',
    modeShortOff: 'ऑफ़',
    modeStatusOffline: 'ऑफ़लाइन मोड',
    modeStatusOnline: 'ऑनलाइन सक्रिय',
    modeStatusNoNet: 'नेट बंद — ऑफ़लाइन चालू',
    textLabel: 'पाठ:',
    meaningLabel: 'अर्थ:',
    autoOptionPrefix: 'पाठ: ऑटो',
    navScan: 'स्कैन',
    navRead: 'पढ़ें',
    navBooks: 'किताबें',

    aboutBtn: 'अबाउट',
    aboutTitle: 'ReadMaster के बारे में',
    aboutDesc:
      'किताब के पन्ने स्कैन करें, Google Lens से टेक्स्ट पेस्ट करें, इंडेक्स के साथ अध्याय सेव करें, और इंग्लिश व 14 भारतीय भाषाओं में उच्चारण और अर्थ के साथ सुनें — ऑफ़लाइन भी चलता है।',
    aboutFirmLabel: 'बनाने वाली फ़र्म',
    aboutEmailLabel: 'ईमेल',
    aboutCopyEmail: 'ईमेल कॉपी करें',
    aboutCopied: 'कॉपी हो गया!',
    aboutSendEmail: 'ईमेल भेजें',
    aboutClose: 'बंद करें',

    installTitle: 'ऑफ़लाइन ऐप इंस्टॉल करें',
    installOk: 'ठीक है',
    installClose: 'बंद करें',

    camTitle: 'किताब के पन्ने की फ़ोटो खींचें',
    camClose: 'कैमरा बंद करें',
    camHint: 'पन्ने को सीधा और रोशनी में रखें',
    camSwitch: 'कैमरा बदलें',
    camHdPhone: 'HD फ़ोन कैमरा',
    camClickHere: 'यहीं क्लिक करें',
    camChooseGallery: 'फ़ोन कैमरा / गैलरी से फ़ोटो चुनें',
    camNoBrowser: 'इस ब्राउज़र में लाइव कैमरा उपलब्ध नहीं है। नीचे दिए बटन से फ़ोटो चुनें।',
    camNoPerm: 'कैमरा अनुमति नहीं मिली या कैमरा उपलब्ध नहीं है। आप नीचे से फ़ोटो चुन सकते हैं।',

    tileCamera: 'कैमरा',
    tileGallery: 'गैलरी',
    tileLens: 'Lens',
    tilePaste: 'पेस्ट',
    myBooksBtn: 'मेरी किताबें व इंडेक्स',
    autoScan: 'ऑटो स्कैन',
    subTabPhoto: 'फ़ोटो',
    subTabSamples: 'सैंपल',
    subTabWrite: 'लिखें',
    noPhotoTitle: 'अभी कोई फ़ोटो नहीं चुनी गई है',
    noPhotoSub: 'ऊपर कैमरा / गैलरी दबाएँ या मेरी किताबें में टेक्स्ट पेस्ट करें।',
    testSamplePhoto: 'सैंपल फ़ोटो टेस्ट करें',
    photoPreview: 'फ़ोटो प्रीव्यू',
    cropActive: '(क्रॉप सक्रिय)',
    remove: 'हटाएँ',
    filterLabel: 'स्कैन फ़िल्टर (किताब व स्क्रीनशॉट दोनों के लिए):',
    filterAuto: 'स्मार्ट ऑटो',
    filterGray: 'साफ़ ग्रे',
    filterShadow: 'शैडो हटाएँ',
    filterDark: 'डार्क फ़ोटो',
    rotate: 'घुमाएँ',
    crop: 'क्रॉप',
    reset: 'रीसेट',
    fullScan: 'पूरा स्कैन करें',
    scanning: 'स्कैन जारी...',
    cancel: 'रद्द करें',
    readBtn: 'पढ़ें',
    clipPaste: 'क्लिपबोर्ड पेस्ट',
    lessonTitleOpt: 'पाठ का नाम (वैकल्पिक)',
    pastePlaceholder: 'Google Lens या कहीं से कॉपी किया टेक्स्ट यहाँ पेस्ट करें...',
    detectingLang: 'भाषा पहचान रहे हैं...',
    readParagraph: 'पूरा पैराग्राफ पढ़ें',
    ocrPickHint: 'हाथ से लिखे पेज के लिए ऊपर Lens दबाएँ (या Chrome में फ़ोटो पर देर तक दबाएँ)।',
    cropHint: 'फ़ोटो पर उंगली से बॉक्स खींचकर क्रॉप करें या नीचे स्लाइडर से ठीक करें।',

    backupTitle: 'डेटा बैकअप (फ़ोन में)',
    backupSave: 'सेव',
    backupAdd: 'जोड़ें',
    tabBooks: 'किताबें',
    tabFreeLib: 'मुफ़्त',
    tabLessons: 'पाठ',
    tabWords: 'शब्द',
    noChaptersTitle: 'अभी कोई पाठ सहेजा नहीं गया है',
    noChaptersSub: 'किसी पाठ को खोलकर "सेव" बटन दबाएँ।',
    noWords: 'अभी कोई शब्द सहेजा नहीं गया है। पाठ पढ़ते समय किसी भी शब्द को टैप करके सेव करें।',
    wordPractice: 'शब्द अभ्यास (फ़्लैशकार्ड)',
    listenPron: 'उच्चारण सुनें',
    showMeaning: 'अर्थ देखें',
    hideMeaning: 'छिपाएँ',
    next: 'अगला',
    readPronLabel: 'पढ़ें',
    meaningColon: 'अर्थ',
    deleteLabel: 'हटाएँ',

    booksHeading: 'मेरी किताबें व इंडेक्स',
    booksSub: 'चिकित्सा, स्टोरी या पढ़ाई अलग-अलग रखें',
    newBookBtn: 'नई किताब',
    newBookFormTitle: 'नई किताब / इंडेक्स संग्रह बनाएँ',
    bookNamePlaceholder: 'नाम (जैसे: आयुर्वेद चिकित्सा, पंचतंत्र स्टोरी, Class 8 English)',
    catLabel: 'कैटेगरी / विषय चुनें (या अपनी लिखें):',
    customCatPlaceholder: 'कस्टम कैटेगरी (जैसे: घरेलू नुस्खे, कहानी, नोट्स)',
    bookLangLabel: 'किताब की भाषा:',
    autoDetectOpt: 'ऑटो पहचान (Auto)',
    booksPasteHint: 'Google Lens से कॉपी टेक्स्ट पेस्ट करें। Chapter 1, अध्याय 1, या --- से इंडेक्स अपने-आप अलग होगा।',
    pasteBtn: 'पेस्ट करें',
    pickTxtFile: '.txt फ़ाइल चुनें',
    newBookTextPlaceholder: 'पूरी किताब या पहला अध्याय यहाँ पेस्ट करें (वैकल्पिक)...',
    indexPreviewBtn: 'इंडेक्स प्रीव्यू',
    saveBookBtn: 'किताब सेव करें',
    saveBookWithCount: (n) => `किताब व ${n} इंडेक्स सेव करें`,
    allFilter: 'सभी',
    noBooksYet: 'अभी कोई किताब या इंडेक्स नहीं बनाया गया है',
    noBooksInCat: 'इस कैटेगरी में कोई किताब नहीं है',
    noBooksGuide: 'ऊपर "+ नई किताब" दबाकर चिकित्सा, स्टोरी या पढ़ाई की अलग-अलग किताब बनाएँ और Google Lens से पेस्ट करें।',
    openIndex: 'इंडेक्स खोलें',
    yes: 'हाँ',
    no: 'नहीं',
    readDirectly: 'सीधे पढ़ें',
    indexCountLabel: (total, done, pct) => `${total} इंडेक्स · ${done}/${total} पूरे (${pct}%)`,
    lensOneTap: 'Lens 1-टैप',
    addIndexBtn: 'इंडेक्स जोड़ें',
    continueReading: 'यहीं से आगे पढ़ें',
    addIndexTitle: 'नया इंडेक्स / चैप्टर जोड़ें (1 या कई एक साथ)',
    idxNumPlaceholder: 'नं.',
    pagePlaceholder: 'पेज (जैसे 14)',
    pageBadgePrefix: 'पेज',
    sectionPlaceholder: 'सेक्शन (जैसे: चिकित्सा, स्टोरी, भाग 1)',
    entryTitlePlaceholder: 'शीर्षक / कहानी या विषय का नाम (वैकल्पिक)',
    entryPasteHint: 'Google Lens से कॉपी किया टेक्स्ट पेस्ट करें। कई चैप्टर के लिए Chapter 1 / अध्याय 1 / --- लिखें।',
    clipPasteBtn: 'क्लिपबोर्ड से पेस्ट',
    entryTextareaPlaceholder: 'Google Lens या कहीं से कॉपी किया टेक्स्ट यहाँ पेस्ट करें...',
    saveIndexBtn: 'इंडेक्स में सेव करें',
    saveIndexCount: (n) => `${n} इंडेक्स सेव करें`,
    indexListTab: 'इंडेक्स सूची',
    manageOrderTab: 'क्रम / हटाएँ',
    copyIndexBtn: 'इंडेक्स कॉपी',
    searchIndexPlaceholder: 'इंडेक्स में खोजें (नाम, नंबर या सेक्शन)...',
    emptyBookTitle: 'इस इंडेक्स में अभी कोई अध्याय नहीं है',
    emptyBookSub: 'Google Lens से कॉपी करके ऊपर "Lens 1-टैप" दबाएँ या "इंडेक्स जोड़ें" से सेक्शन सहित जोड़ें।',
    pasteFirstChapter: 'पहला अध्याय पेस्ट करें',
    noSearchMatch: 'इस खोज या सेक्शन में कोई अध्याय नहीं मिला।',
    save: 'सेव करें',
    completedWord: 'पूरा हुआ',
    lastReadWord: 'आख़िरी पढ़ा गया',
    backToAllBooks: 'सभी किताबों पर वापस जाएँ',
    editBookMetaLabel: 'किताब का नाम व विषय बदलें',
    catDisplayMap: {
      'चिकित्सा': 'चिकित्सा',
      'स्टोरी / कहानी': 'स्टोरी / कहानी',
      'पढ़ाई / अध्याय': 'पढ़ाई / अध्याय',
      'संस्कृत': 'संस्कृत',
      'अंग्रेजी': 'अंग्रेजी',
      'नोट्स / अन्य': 'नोट्स / अन्य',
    },

    back: 'वापस',
    prev: 'पिछला',
    nextShort: 'अगला',
    prevChapter: 'पिछला अध्याय',
    nextChapter: 'अगला अध्याय',
    markDone: 'पूरा चिह्नित करें',
    markedDone: 'अध्याय पूरा ✓',
    chapterDoneShort: 'पूरा हुआ',
    markDoneShort: 'पूरा टिक',
    pauseHere: 'यहीं रोकें',
    resumeHere: 'यहीं से आगे सुनें',
    fromStart: 'पूरा पेज शुरू से',
    listenFullPage: 'पूरा पेज सुनें',
    listenInLang: (lang) => `${lang} में सुनें`,
    listenLinePlusLang: (lang) => `1 लाइन + ${lang} सुनें`,
    fullPageOpt: 'पूरा पेज',
    lines5Opt: '5 लाइन',
    lines10Opt: '10 लाइन',
    wordsBtn: 'शब्द',
    byLine: 'लाइन से',
    together: 'एक साथ',
    sourcePhotoBtn: 'फ़ोटो',
    sourcePhotoLabel: 'आपकी खींची हुई असली फ़ोटो (लाइन मिलाने के लिए)',
    editBtn: 'एडिट',
    paneAll: 'सब',
    paneMeaning: (lang) => `${lang} अर्थ`,
    searchWordPlaceholder: 'कोई भी शब्द लिखकर अर्थ देखें...',
    searchBtn: 'खोजें',
    wordLookupTitle: 'शब्द-अर्थ (खोजें या टैप करें)',
    tickedWordsTitle: (n) => `✓ टिक किए कठिन शब्द (${n}) — सुनने के लिए टैप करें`,
    listenAll: 'सब सुनें',
    sectionOriginalTitle: (src) => `1. ${src} पाठ (शब्द पर टैप करें)`,
    sectionPronTitle: '2. कैसे पढ़ते हैं — उच्चारण',
    sectionMeaningTitle: (lang) => `3. ${lang} अनुवाद`,
    listenTarget: (lang) => `${lang} सुनें`,
    listenPlusTarget: (lang) => `सुनें+${lang}`,
    slowListen: 'धीरे दोबारा सुनें',
    partsListen: 'टुकड़ों में सुनें',
    meanListen: (lang) => `${lang} अर्थ सुनें`,
    lookingUp: 'अर्थ खोज रहे हैं...',
    saveWordAria: 'शब्द सहेजें',
    boostTitle: 'वॉइस बूस्टर (ऑनलाइन आवाज़ 4× तक तेज़ करें)',
  },
};

export function getDisplayCategory(t: UiStrings, rawCat: string): string {
  return t.catDisplayMap[rawCat] || rawCat;
}

interface UiLangContextValue {
  uiLang: UiLang;
  setUiLang: (lang: UiLang) => void;
  t: UiStrings;
}

const UiLangContext = createContext<UiLangContextValue>({
  uiLang: 'en',
  setUiLang: () => {},
  t: UI_STRINGS.en,
});

export const UiLangProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [uiLang, setUiLang] = useState<UiLang>(() => {
    try {
      const saved = localStorage.getItem(UI_LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'gu' || saved === 'hi') return saved;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  useEffect(() => {
    document.documentElement.lang = uiLang;
    try {
      localStorage.setItem(UI_LANG_STORAGE_KEY, uiLang);
    } catch {
      // ignore storage errors
    }
  }, [uiLang]);

  const value = useMemo(
    () => ({
      uiLang,
      setUiLang,
      t: UI_STRINGS[uiLang],
    }),
    [uiLang]
  );

  return <UiLangContext.Provider value={value}>{children}</UiLangContext.Provider>;
};

export function useUiLang(): UiLangContextValue {
  return useContext(UiLangContext);
}
