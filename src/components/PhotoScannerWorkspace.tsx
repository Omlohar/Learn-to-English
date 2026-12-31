import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Crop,
  Image as ImageIcon,
  RotateCcw,
  RotateCw,
  ScanText,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import { SAMPLE_CHAPTERS, SampleChapter, generateSampleBookPhotoDataUrl } from '../data/samples';
import {
  SourceLangCode,
  SourceLangSelection,
  TargetLangCode,
  getSourceLanguage,
  getTargetLanguage,
} from '../engine/languages';
import {
  CropRegion,
  PreprocessMode,
  isOCRCancelledError,
  preprocessImageForOCR,
  rotateImageDataUrl,
  runSmartMultilingualOCR,
} from '../engine/ocr';
import {
  detectLanguageFromText,
  detectLanguageOnline,
  detectScriptOverride,
  detectWorldLanguageLabel,
  isScriptCompatibleWithLang,
} from '../engine/sourceDetect';
import { useUiLang } from '../engine/uiLang';

interface PhotoScannerWorkspaceProps {
  onOpenCamera: () => void;
  selectedImage: string | null;
  pendingAutoScan: boolean;
  onClearPendingAutoScan: () => void;
  onImageSelected: (dataUrl: string | null, autoScan?: boolean) => void;
  onChapterReady: (
    title: string,
    rawText: string,
    source: 'camera' | 'upload' | 'text' | 'sample',
    detectedLang?: SourceLangCode,
    noticeHi?: string
  ) => void;
  targetLang?: TargetLangCode;
  sourceSelection?: SourceLangSelection;
  onSelectSourceLang?: (lang: SourceLangSelection) => void;
  preferOnline?: boolean;
  onOpenBooks?: () => void;
}

const QUICK_RETRY_LANGS: Array<{
  code: SourceLangCode;
  labelEn: string;
  labelGu: string;
  labelHi: string;
}> = [
  { code: 'hi', labelEn: 'Hindi', labelGu: 'હિન્દી', labelHi: 'हिंदी' },
  { code: 'hi-Latn', labelEn: 'Hinglish', labelGu: 'હિંગ્લિશ', labelHi: 'हिंग्लिश' },
  { code: 'gu', labelEn: 'Gujarati', labelGu: 'ગુજરાતી', labelHi: 'गुजराती' },
  { code: 'mr', labelEn: 'Marathi', labelGu: 'મરાઠી', labelHi: 'मराठी' },
  { code: 'bn', labelEn: 'Bengali', labelGu: 'બંગાળી', labelHi: 'बांग्ला' },
  { code: 'pa', labelEn: 'Punjabi', labelGu: 'પંજાબી', labelHi: 'पंजाबी' },
  { code: 'ta', labelEn: 'Tamil', labelGu: 'તમિલ', labelHi: 'तमिल' },
  { code: 'te', labelEn: 'Telugu', labelGu: 'તેલુગુ', labelHi: 'तेलुगु' },
  { code: 'kn', labelEn: 'Kannada', labelGu: 'કન્નડ', labelHi: 'कन्नड़' },
  { code: 'ml', labelEn: 'Malayalam', labelGu: 'મલયાલમ', labelHi: 'मलयालम' },
  { code: 'or', labelEn: 'Odia', labelGu: 'ઓડિયા', labelHi: 'ओडिया' },
  { code: 'as', labelEn: 'Assamese', labelGu: 'આસામી', labelHi: 'असमिया' },
  { code: 'ne', labelEn: 'Nepali', labelGu: 'નેપાળી', labelHi: 'नेपाली' },
  { code: 'sa', labelEn: 'Sanskrit', labelGu: 'સંસ્કૃત', labelHi: 'संस्कृत' },
  { code: 'ur', labelEn: 'Urdu', labelGu: 'ઉર્દૂ', labelHi: 'उर्दू' },
  { code: 'en', labelEn: 'English', labelGu: 'અંગ્રેજી', labelHi: 'इंग्लिश' },
];

type InputSubTab = 'photo' | 'samples' | 'paste';

interface CropTrim {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const DEFAULT_TRIM: CropTrim = { top: 0, bottom: 0, left: 0, right: 0 };

function trimToCropRegion(trim: CropTrim): CropRegion | undefined {
  if (trim.top === 0 && trim.bottom === 0 && trim.left === 0 && trim.right === 0) {
    return undefined;
  }
  return {
    x: trim.left / 100,
    y: trim.top / 100,
    width: Math.max(0.1, (100 - trim.left - trim.right) / 100),
    height: Math.max(0.1, (100 - trim.top - trim.bottom) / 100),
  };
}

export const PhotoScannerWorkspace: React.FC<PhotoScannerWorkspaceProps> = ({
  onOpenCamera,
  selectedImage,
  pendingAutoScan,
  onClearPendingAutoScan,
  onImageSelected,
  onChapterReady,
  targetLang = 'hi',
  sourceSelection = 'auto',
  onSelectSourceLang,
  preferOnline = false,
  onOpenBooks,
}) => {
  const { uiLang, t } = useUiLang();
  const uiMsg = useCallback(
    (en: string, gu: string, hi: string) => (uiLang === 'en' ? en : uiLang === 'gu' ? gu : hi),
    [uiLang]
  );
  const langInfo = getTargetLanguage(targetLang);
  const srcSelectionLabel =
    sourceSelection === 'auto'
      ? uiMsg('Auto detect', 'ઓટો ઓળખ', 'ऑटो पहचान')
      : uiLang === 'en'
        ? getSourceLanguage(sourceSelection).nativeName
        : getSourceLanguage(sourceSelection).labelHi;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const manualTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastSourceRef = useRef<'camera' | 'upload'>('camera');
  const abortControllerRef = useRef<AbortController | null>(null);
  const [subTab, setSubTab] = useState<InputSubTab>('photo');
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [rotatedPreview, setRotatedPreview] = useState<string | null>(null);
  const [preprocessMode, setPreprocessMode] = useState<PreprocessMode>('auto');
  const [cropOpen, setCropOpen] = useState<boolean>(false);
  const [cropTrim, setCropTrim] = useState<CropTrim>(DEFAULT_TRIM);
  const [autoScanOnPhoto, setAutoScanOnPhoto] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isDetectingText, setIsDetectingText] = useState<boolean>(false);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrStatus, setOcrStatus] = useState<string>('');
  const [ocrError, setOcrError] = useState<string>('');
  const [pasteHint, setPasteHint] = useState<string>('');
  const [shareHint, setShareHint] = useState<string>('');
  const [showQuickLangPicker, setShowQuickLangPicker] = useState<boolean>(false);
  const [lowConfidenceDraft, setLowConfidenceDraft] = useState<{
    confidence: number;
    text: string;
    source: 'camera' | 'upload';
    detectedLang: SourceLangCode;
    noticeHi?: string;
    needsManualLangChoice?: boolean;
  } | null>(null);
  const [manualTitle, setManualTitle] = useState<string>('');
  const [manualText, setManualText] = useState<string>('');

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Keep rotated preview synced so crop overlay always aligns 1:1 with visible photo
  useEffect(() => {
    let active = true;
    if (!selectedImage) {
      setRotatedPreview(null);
      return;
    }
    if (rotation === 0) {
      setRotatedPreview(selectedImage);
      return;
    }
    rotateImageDataUrl(selectedImage, rotation)
      .then((url) => {
        if (active) setRotatedPreview(url);
      })
      .catch(() => {
        if (active) setRotatedPreview(selectedImage);
      });
    return () => {
      active = false;
    };
  }, [selectedImage, rotation]);

  const hasCrop = useMemo(
    () =>
      cropTrim.top > 0 ||
      cropTrim.bottom > 0 ||
      cropTrim.left > 0 ||
      cropTrim.right > 0,
    [cropTrim]
  );

  const handleCancelScan = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsProcessing(false);
    setOcrProgress(0);
    setOcrStatus('');
    setOcrError(
      uiMsg(
        'Scan cancelled. Pick a language below to scan directly.',
        'સ્કેન રદ કર્યું. નીચેથી ભાષા પસંદ કરીને તરત સ્કેન કરો.',
        'स्कैन रद्द कर दिया गया। आप चाहें तो नीचे से सीधी भाषा चुनकर तुरंत स्कैन कर सकते हैं।'
      )
    );
    setShowQuickLangPicker(true);
  }, [uiMsg]);

  const runOCRForImage = useCallback(
    async (
      imgSrc: string,
      rot: 0 | 90 | 180 | 270,
      mode: PreprocessMode,
      trim: CropTrim,
      sourceType: 'camera' | 'upload',
      overrideSelection?: SourceLangSelection
    ) => {
      if (!imgSrc || isProcessing) return;
      const controller = new AbortController();
      abortControllerRef.current?.abort();
      abortControllerRef.current = controller;

      setIsProcessing(true);
      setOcrError('');
      setShowQuickLangPicker(false);
      setLowConfidenceDraft(null);
      setOcrProgress(4);
      setOcrStatus(
        mode === 'auto'
          ? uiMsg(
              'Cleaning & sharpening photo...',
              'ફોટો સાફ અને શાર્પ થઈ રહ્યો છે...',
              'फ़ोटो को साफ़ व शार्प किया जा रहा है...'
            )
          : mode === 'invert'
            ? uiMsg(
                'Clearing dark background...',
                'ડાર્ક બેકગ્રાઉન્ડ સાફ થઈ રહ્યું છે...',
                'डार्क बैकग्राउंड साफ़ किया जा रहा है...'
              )
            : uiMsg('Cleaning photo...', 'ફોટો સાફ થઈ રહ્યો છે...', 'फ़ोटो साफ़ किया जा रहा है...')
      );

      try {
        const cropRegion = trimToCropRegion(trim);
        const requestedSel = overrideSelection ?? sourceSelection;
        const effectiveSelection: SourceLangSelection =
          requestedSel === 'auto' && !preferOnline ? 'en' : requestedSel;
        let ocrResult = await runSmartMultilingualOCR(
          imgSrc,
          effectiveSelection,
          (pct, label) => {
            if (!controller.signal.aborted) {
              setOcrProgress(pct);
              setOcrStatus(label);
            }
          },
          {
            rotationDeg: rot,
            mode,
            crop: cropRegion,
            signal: controller.signal,
          }
        );

        if (controller.signal.aborted) return;

        // If user left dropdown on English (not an explicit quick-retry tap) and online English OCR
        // produced obvious non-Latin gibberish (like Chinese misread as "AXEHT, RAARF!"),
        // automatically retry with OSD script detection once.
        if (
          !overrideSelection &&
          effectiveSelection === 'en' &&
          preferOnline &&
          ocrResult.text.trim().length >= 3 &&
          ocrResult.confidence > 0 &&
          ocrResult.confidence < 48 &&
          ocrResult.dictRatio < 0.25
        ) {
          setOcrStatus(
            uiMsg(
              'Not clear English — auto-detecting language...',
              'અંગ્રેજી સ્પષ્ટ નથી — ભાષા આપમેળે ઓળખાઈ રહી છે...',
              'अंग्रेज़ी अक्षर साफ़ नहीं मिले — अपने आप सही भाषा पहचानी जा रही है...'
            )
          );
          try {
            const autoRetry = await runSmartMultilingualOCR(
              imgSrc,
              'auto',
              (pct, label) => {
                if (!controller.signal.aborted) {
                  setOcrProgress(Math.max(pct, 10));
                  setOcrStatus(label);
                }
              },
              {
                rotationDeg: rot,
                mode,
                crop: cropRegion,
                signal: controller.signal,
              }
            );
            if (controller.signal.aborted) return;
            if (
              autoRetry.needsManualLangChoice ||
              (autoRetry.detectedLang !== 'en' && autoRetry.text.trim().length >= 2) ||
              autoRetry.confidence > ocrResult.confidence + 8
            ) {
              ocrResult = autoRetry;
            }
          } catch (retryErr) {
            if (isOCRCancelledError(retryErr) || controller.signal.aborted) return;
            // Keep original low-confidence English result + show quick language picker
          }
        }

        const {
          text,
          confidence,
          dictRatio,
          detectedLang,
          noticeHi,
          needsManualLangChoice,
        } = ocrResult;

        const cleanText = text.trim();
        if (needsManualLangChoice) {
          setLowConfidenceDraft({
            confidence,
            text: cleanText,
            source: sourceType,
            detectedLang,
            noticeHi:
              noticeHi ||
              uiMsg(
                'Auto-detect could not finish. Pick the correct language below and rescan.',
                'ઓટો ઓળખ પૂરી થઈ નથી. નીચેથી સાચી ભાષા પસંદ કરી ફરી સ્કેન કરો.',
                'ऑटो पहचान पूरी नहीं हो सकी। नीचे से सही भाषा चुनकर तुरंत दोबारा स्कैन करें।'
              ),
            needsManualLangChoice: true,
          });
          setShowQuickLangPicker(true);
          return;
        }

        if (!cleanText || cleanText.length < 2) {
          setOcrError(
            uiMsg(
              'Could not find clear text in the photo. Rotate, crop only the text area, or pick the language below to rescan.',
              'ફોટોમાં સાફ શબ્દો મળ્યા નથી. ફોટો ફેરવો, ફક્ત લખાણનો ભાગ ક્રોપ કરો, અથવા નીચેથી ભાષા પસંદ કરી ફરી સ્કેન કરો.',
              'फ़ोटो में साफ़ शब्द नहीं मिल सके। कृपया फ़ोटो घुमाएँ, केवल टेक्स्ट वाला हिस्सा क्रॉप करें, या नीचे से सही भाषा चुनकर दोबारा स्कैन करें।'
            )
          );
          setShowQuickLangPicker(true);
          return;
        }

        const resolvedNotice =
          requestedSel === 'auto' && !preferOnline && !noticeHi
            ? uiMsg(
                'Offline mode ran English OCR — switch to Auto/Online for other languages.',
                'ઓફલાઇન મોડમાં અંગ્રેજી OCR ચાલ્યું — અન્ય ભાષાઓ માટે "ઓટો / ઓનલાઇન" પસંદ કરો.',
                'ऑफ़लाइन मोड में इंग्लिश OCR चला — दूसरी भाषाओं की फ़ोटो के लिए "ऑटो / ऑनलाइन" चुनें।'
              )
            : noticeHi;

        const isLatinEn = detectedLang === 'en';
        // Only pause for manual review when confidence is genuinely very low (or offline non-English page)
        if (
          confidence > 0 &&
          ((isLatinEn && confidence < 58 && dictRatio < 0.35) ||
            (!isLatinEn && confidence < 42))
        ) {
          setLowConfidenceDraft({
            confidence,
            text: cleanText,
            source: sourceType,
            detectedLang,
            noticeHi: resolvedNotice,
            needsManualLangChoice: requestedSel === 'auto' && !preferOnline,
          });
          setShowQuickLangPicker(true);
          return;
        }

        const firstLine =
          cleanText.split('\n')[0]?.trim() ||
          uiMsg('Scanned Chapter', 'સ્કેન કરેલ પ્રકરણ', 'स्कैन किया गया अध्याय');
        const title = firstLine.length > 36 ? `${firstLine.slice(0, 36)}...` : firstLine;
        onChapterReady(title, cleanText, sourceType, detectedLang, resolvedNotice);
      } catch (err) {
        if (isOCRCancelledError(err) || controller.signal.aborted) {
          return;
        }
        const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
        setOcrError(
          uiMsg(
            `Could not scan photo${detail}. Pick a language below to retry or paste text directly.`,
            `ફોટો સ્કેન થઈ શક્યો નથી${detail}. નીચેથી ભાષા પસંદ કરી ફરી પ્રયાસ કરો અથવા ટેક્સ્ટ પેસ્ટ કરો.`,
            `फ़ोटो स्कैन नहीं हो सका${detail}। नीचे से सीधी भाषा चुनकर तुरंत कोशिश करें या टेक्स्ट पेस्ट करें।`
          )
        );
        setShowQuickLangPicker(true);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsProcessing(false);
      }
    },
    [isProcessing, onChapterReady, preferOnline, sourceSelection, uiMsg]
  );

  const handleQuickLangRetry = useCallback(
    (code: SourceLangCode) => {
      if (!selectedImage || isProcessing) return;
      onSelectSourceLang?.(code);
      setOcrError('');
      setLowConfidenceDraft(null);
      setShowQuickLangPicker(false);
      void runOCRForImage(selectedImage, rotation, preprocessMode, cropTrim, lastSourceRef.current, code);
    },
    [cropTrim, isProcessing, onSelectSourceLang, preprocessMode, rotation, runOCRForImage, selectedImage]
  );

  useEffect(() => {
    if (selectedImage && pendingAutoScan && autoScanOnPhoto && !isProcessing) {
      const detectedSource = lastSourceRef.current;
      lastSourceRef.current = 'camera';
      onClearPendingAutoScan();
      setRotation(0);
      setCropTrim(DEFAULT_TRIM);
      setCropOpen(false);
      setLowConfidenceDraft(null);
      setShowQuickLangPicker(false);
      setOcrError('');
      setSubTab('photo');
      runOCRForImage(selectedImage, 0, preprocessMode, DEFAULT_TRIM, detectedSource);
    } else if (pendingAutoScan && !autoScanOnPhoto) {
      onClearPendingAutoScan();
    }
  }, [
    selectedImage,
    pendingAutoScan,
    autoScanOnPhoto,
    isProcessing,
    preprocessMode,
    onClearPendingAutoScan,
    runOCRForImage,
  ]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrError('');
    setLowConfidenceDraft(null);
    setShowQuickLangPicker(false);
    setRotation(0);
    setCropTrim(DEFAULT_TRIM);
    setCropOpen(false);
    setSubTab('photo');
    lastSourceRef.current = 'upload';
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImageSelected(reader.result, autoScanOnPhoto);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleTestSamplePhoto = (sample: SampleChapter) => {
    const photoUrl = generateSampleBookPhotoDataUrl(sample);
    if (photoUrl) {
      setRotation(0);
      setCropTrim(DEFAULT_TRIM);
      setCropOpen(false);
      setOcrError('');
      setLowConfidenceDraft(null);
      setShowQuickLangPicker(false);
      setSubTab('photo');
      lastSourceRef.current = 'upload';
      onImageSelected(photoUrl, autoScanOnPhoto);
    }
  };

  const openRawTextChapter = useCallback(
    async (rawText: string, customTitle?: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isDetectingText) return;

      const NON_LATIN_EXTRA_CODES = new Set([
        'zh', 'ja', 'ko', 'th', 'ru', 'uk', 'ar', 'fa', 'el', 'he', 'hy', 'ka', 'am', 'my', 'km', 'lo', 'si', 'bo',
      ]);
      const worldDet = detectWorldLanguageLabel(trimmed);
      let detected: SourceLangCode = sourceSelection === 'auto' ? 'en' : sourceSelection;
      let notice: string | undefined;

      if (
        !worldDet.supportedAsSource &&
        (sourceSelection === 'auto' || NON_LATIN_EXTRA_CODES.has(worldDet.code))
      ) {
        const langName =
          uiLang === 'en' ? worldDet.nameEn : uiLang === 'gu' ? worldDet.nameGu : worldDet.nameHi;
        detected = detectLanguageFromText(trimmed).lang;
        notice = uiMsg(
          `Detected: ${langName}. Only English and 14 Indian languages are enabled in this app, so your text is shown as-is.`,
          `ઓળખાયેલ ભાષા: ${langName}. આ એપમાં ફક્ત અંગ્રેજી અને 14 ભારતીય ભાષાઓ ઉપલબ્ધ છે, એટલે ટેક્સ્ટ જેમનું તેમ બતાવ્યું છે.`,
          `पहचानी गई भाषा: ${langName}। इस ऐप में अभी केवल इंग्लिश और 14 भारतीय भाषाएँ उपलब्ध हैं, इसलिए आपका टेक्स्ट जैसा है वैसा दिखाया गया है।`
        );
      } else if (sourceSelection === 'auto') {
        const localDet = detectLanguageFromText(trimmed);
        detected = localDet.lang;
        if (preferOnline && localDet.confidence !== 'high') {
          setIsDetectingText(true);
          try {
            const onlineDet = await detectLanguageOnline(trimmed);
            if (onlineDet && isScriptCompatibleWithLang(trimmed, onlineDet)) {
              detected = onlineDet;
            }
          } finally {
            setIsDetectingText(false);
          }
        }
      } else {
        const scriptOverride = detectScriptOverride(trimmed, sourceSelection);
        if (scriptOverride) {
          detected = scriptOverride;
        }
      }
      const label = !worldDet.supportedAsSource
        ? uiLang === 'en'
          ? worldDet.nameEn
          : uiLang === 'gu'
            ? worldDet.nameGu
            : worldDet.nameHi
        : uiLang === 'en'
          ? getSourceLanguage(detected).nativeName
          : getSourceLanguage(detected).labelHi;
      const firstLine = trimmed.split('\n')[0]?.trim() || '';
      const autoTitle =
        customTitle?.trim() ||
        (firstLine.length > 0
          ? firstLine.length > 36
            ? `${firstLine.slice(0, 36)}...`
            : firstLine
          : uiMsg(`My ${label} Lesson`, `મારો ${label} પાઠ`, `मेरा ${label} पाठ`));
      setPasteHint('');
      onChapterReady(autoTitle, trimmed, 'text', detected, notice);
    },
    [isDetectingText, onChapterReady, preferOnline, sourceSelection, uiLang, uiMsg]
  );

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await openRawTextChapter(manualText, manualTitle);
  };

  const handleClipboardPasteRead = useCallback(
    async (openImmediately: boolean) => {
      setPasteHint('');
      const focusPasteBox = (msg: string) => {
        setSubTab('paste');
        setPasteHint(msg);
        window.setTimeout(() => {
          manualTextareaRef.current?.focus();
        }, 60);
      };

      if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
        focusPasteBox(
          uiMsg(
            'Auto-paste is unavailable here — long-press inside the box below to paste.',
            'અહીં ઓટો-પેસ્ટ ઉપલબ્ધ નથી — નીચેના બોક્સમાં દબાવી રાખીને પેસ્ટ કરો.',
            'यहाँ ऑटो-पेस्ट उपलब्ध नहीं है — नीचे बॉक्स में दबाकर पेस्ट करें।'
          )
        );
        return;
      }

      try {
        const clipText = (await navigator.clipboard.readText()).trim();
        if (!clipText) {
          focusPasteBox(
            uiMsg(
              'Clipboard is empty — copy text from Google Lens or anywhere first.',
              'ક્લિપબોર્ડ ખાલી છે — પહેલા Google Lens કે ગમે ત્યાંથી ટેક્સ્ટ કોપી કરો.',
              'क्लिपबोर्ड खाली है — पहले Google Lens या कहीं से टेक्स्ट कॉपी करें, फिर यहाँ पेस्ट करें।'
            )
          );
          return;
        }
        setManualText(clipText);
        if (openImmediately) {
          await openRawTextChapter(clipText);
        } else {
          setSubTab('paste');
          setPasteHint(
            uiMsg(
              'Copied text filled in below.',
              'કોપી કરેલું ટેક્સ્ટ નીચે ભરાઈ ગયું છે.',
              'कॉपी किया गया टेक्स्ट भर दिया गया है।'
            )
          );
        }
      } catch {
        focusPasteBox(
          uiMsg(
            'Clipboard permission denied — tap inside the box below (or press Ctrl+V) to paste.',
            'ક્લિપબોર્ડની મંજૂરી મળી નથી — નીચેના બોક્સમાં દબાવી રાખીને પેસ્ટ કરો.',
            'क्लिपबोर्ड की अनुमति नहीं मिली — नीचे बॉक्स में दबाकर (या Ctrl+V से) टेक्स्ट पेस्ट करें।'
          )
        );
      }
    },
    [openRawTextChapter, uiMsg]
  );

  const handleSharePhotoToLens = useCallback(async () => {
    setShareHint('');
    if (!selectedImage) {
      setShareHint(
        uiMsg(
          'Take a photo with Camera or Gallery first — then tap Lens to share it.',
          'પહેલા કેમેરા કે ગેલેરીમાંથી ફોટો લો — પછી Lens થી શેર કરી શકશો.',
          'पहले "फ़ोटो खींचें" या "गैलरी से चुनें" से फ़ोटो लें — फिर इस बटन से सीधे Google Lens में भेज पाएँगे।'
        )
      );
      return;
    }
    setSubTab('photo');

    try {
      const cropRegion = trimToCropRegion(cropTrim);
      const exportUrl =
        rotation === 0 && !cropRegion
          ? selectedImage
          : await preprocessImageForOCR(selectedImage, {
              rotationDeg: rotation,
              mode: 'original',
              crop: cropRegion,
            });
      const blob = await (await fetch(exportUrl)).blob();
      const mimeType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/png';
      const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png';
      const file = new File([blob], `readmaster-page.${ext}`, { type: mimeType });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          files: [file],
          title: 'ReadMaster Photo',
        });
        setShareHint(
          uiMsg(
            'Pick "Google Lens" / "Search image" to copy text, then come back and tap Paste.',
            'શેર શીટમાં "Google Lens" પસંદ કરી ટેક્સ્ટ કોપી કરો, પછી પાછા આવીને "પેસ્ટ" દબાવો.',
            'शेयर शीट में "Google Lens" / "Search image" चुनकर टेक्स्ट कॉपी करें, फिर वापस आकर "पेस्ट करके पढ़ें" दबाएँ।'
          )
        );
        return;
      }

      setShareHint(
        uiMsg(
          'Direct share is unavailable in this browser. Long-press the photo below and choose "Search image with Google Lens".',
          'આ બ્રાઉઝરમાં સીધું શેર ઉપલબ્ધ નથી. નીચે ફોટો પર દબાવી રાખીને "Search image with Google Lens" પસંદ કરો.',
          'इस ब्राउज़र में सीधा शेयर उपलब्ध नहीं है। नीचे फ़ोटो पर देर तक दबाएँ (Long-press) और "Search image with Google Lens" चुनें।'
        )
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setShareHint(
        uiMsg(
          'Could not share photo. Long-press the photo below and choose "Search image with Google Lens".',
          'ફોટો શેર થઈ શક્યો નથી. નીચે ફોટો પર દબાવી રાખીને "Search image with Google Lens" પસંદ કરો.',
          'फ़ोटो शेयर नहीं हो सकी। नीचे फ़ोटो पर देर तक दबाएँ और "Search image with Google Lens" चुनें।'
        )
      );
    }
  }, [cropTrim, rotation, selectedImage, uiMsg]);

  const updateTrim = (side: keyof CropTrim, val: number) => {
    setCropTrim((prev) => {
      const next = { ...prev, [side]: Math.max(0, Math.min(85, Math.round(val))) };
      if (next.left + next.right > 85) {
        if (side === 'left') next.left = 85 - next.right;
        else next.right = 85 - next.left;
      }
      if (next.top + next.bottom > 85) {
        if (side === 'top') next.top = 85 - next.bottom;
        else next.bottom = 85 - next.top;
      }
      return next;
    });
  };

  const getNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cropBoxRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropOpen || isProcessing) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    dragStartRef.current = pt;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues on older WebViews
    }
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropOpen || isProcessing || !dragStartRef.current) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    const start = dragStartRef.current;
    const leftPx = Math.min(start.x, pt.x);
    const rightPx = Math.max(start.x, pt.x);
    const topPx = Math.min(start.y, pt.y);
    const bottomPx = Math.max(start.y, pt.y);

    if (rightPx - leftPx < 6 || bottomPx - topPx < 6) return;

    const left = Math.max(0, Math.min(85, Math.round(leftPx)));
    const right = Math.max(0, Math.min(85, Math.round(100 - rightPx)));
    const top = Math.max(0, Math.min(85, Math.round(topPx)));
    const bottom = Math.max(0, Math.min(85, Math.round(100 - bottomPx)));

    if (left + right > 85 || top + bottom > 85) return;
    setCropTrim({ top, bottom, left, right });
  };

  const handleCropPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 sm:gap-2 overflow-hidden">
      {/* Compact Icon-First Action Bar (Zero Scroll) */}
      <section className="shrink-0 rounded-2xl border border-slate-200 bg-white p-2 sm:p-2.5 space-y-1.5">
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={onOpenCamera}
            className="flex min-h-[52px] sm:min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl bg-blue-700 px-1 py-1.5 text-[10px] sm:text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Camera className="h-[18px] w-[18px] shrink-0" />
            {t.tileCamera}
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[52px] sm:min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-300 bg-white px-1 py-1.5 text-[10px] sm:text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="h-[18px] w-[18px] shrink-0 text-slate-700" />
            {t.tileGallery}
          </button>
          <button
            type="button"
            onClick={() => void handleSharePhotoToLens()}
            title={t.ocrPickHint}
            className="flex min-h-[52px] sm:min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-1 py-1.5 text-[10px] sm:text-xs font-semibold text-indigo-900 hover:bg-indigo-100 whitespace-nowrap"
          >
            <Share2 className="h-[18px] w-[18px] shrink-0 text-indigo-700" />
            {t.tileLens}
          </button>
          <button
            type="button"
            onClick={() => void handleClipboardPasteRead(true)}
            disabled={isDetectingText}
            className="flex min-h-[52px] sm:min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-1 py-1.5 text-[10px] sm:text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap"
          >
            <ClipboardPaste className="h-[18px] w-[18px] shrink-0 text-emerald-700" />
            {t.tilePaste}
          </button>
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          {onOpenBooks && (
            <button
              type="button"
              onClick={onOpenBooks}
              className="inline-flex min-h-[34px] flex-1 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] sm:text-xs font-bold text-blue-900 hover:bg-blue-100"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-blue-700" />
              <span className="truncate">{t.myBooksBtn}</span>
            </button>
          )}
          <label className="inline-flex h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[10px] font-semibold text-slate-700 select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoScanOnPhoto}
              onChange={(e) => setAutoScanOnPhoto(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            {t.autoScan}
          </label>
        </div>

        {shareHint && (
          <p className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[10px] leading-snug text-indigo-950 break-words">
            {shareHint}
          </p>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />
      </section>

      {/* Compact Segmented Sub-Tabs */}
      <div className="shrink-0 grid grid-cols-3 gap-1 rounded-xl bg-slate-200/80 p-0.5">
        <button
          type="button"
          onClick={() => setSubTab('photo')}
          className={`rounded-lg py-1.5 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'photo' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          {t.subTabPhoto}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('samples')}
          className={`rounded-lg py-1.5 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'samples' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          {t.subTabSamples}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('paste')}
          className={`rounded-lg py-1.5 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'paste' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          {t.subTabWrite}
        </button>
      </div>

      {/* Tab 1: Photo Preview & OCR (fits cleanly inside remaining viewport) */}
      {subTab === 'photo' && (
        <section className="flex flex-1 min-h-0 flex-col rounded-2xl border border-slate-200 bg-white p-2.5 overflow-hidden">
          {selectedImage ? (
            <div className="flex flex-1 min-h-0 flex-col gap-2 overflow-y-auto overflow-x-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  {t.photoPreview} {hasCrop ? t.cropActive : ''}
                </span>
                {!isProcessing && (
                  <button
                    type="button"
                    onClick={() => {
                      onImageSelected(null, false);
                      setOcrError('');
                      setLowConfidenceDraft(null);
                      setShowQuickLangPicker(false);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    {t.remove}
                  </button>
                )}
              </div>

              {/* WYSIWYG Preview with Touch/Mouse Drag-to-Crop Overlay */}
              <div className="flex flex-1 min-h-[120px] max-h-[260px] sm:max-h-[340px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-1.5">
                <div
                  ref={cropBoxRef}
                  onPointerDown={handleCropPointerDown}
                  onPointerMove={handleCropPointerMove}
                  onPointerUp={handleCropPointerEnd}
                  onPointerCancel={handleCropPointerEnd}
                  className={`relative inline-flex max-h-full max-w-full items-center justify-center ${
                    cropOpen && !isProcessing ? 'touch-none select-none cursor-crosshair' : ''
                  }`}
                >
                  <img
                    src={rotatedPreview || selectedImage}
                    alt={uiMsg(
                      'Selected book page photo',
                      'પસંદ કરેલ પુસ્તકના પાનાનો ફોટો',
                      'चयनित किताब के पन्ने की फ़ोटो'
                    )}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    style={{
                      filter:
                        preprocessMode === 'adaptive'
                          ? 'grayscale(100%) contrast(130%)'
                          : preprocessMode === 'grayscale'
                            ? 'grayscale(100%) contrast(112%)'
                            : preprocessMode === 'invert'
                              ? 'invert(100%) grayscale(100%) contrast(120%)'
                              : 'none',
                    }}
                    className={`max-h-[200px] sm:max-h-[260px] w-auto rounded-lg object-contain ${
                      cropOpen ? 'select-none pointer-events-none' : ''
                    }`}
                  />
                  {hasCrop && (
                    <>
                      {/* Dimmed outer areas */}
                      <div
                        className="pointer-events-none absolute inset-x-0 top-0 bg-slate-950/55 rounded-t-lg"
                        style={{ height: `${cropTrim.top}%` }}
                      />
                      <div
                        className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/55 rounded-b-lg"
                        style={{ height: `${cropTrim.bottom}%` }}
                      />
                      <div
                        className="pointer-events-none absolute left-0 bg-slate-950/55"
                        style={{
                          top: `${cropTrim.top}%`,
                          bottom: `${cropTrim.bottom}%`,
                          width: `${cropTrim.left}%`,
                        }}
                      />
                      <div
                        className="pointer-events-none absolute right-0 bg-slate-950/55"
                        style={{
                          top: `${cropTrim.top}%`,
                          bottom: `${cropTrim.bottom}%`,
                          width: `${cropTrim.right}%`,
                        }}
                      />
                      {/* Highlighted crop frame */}
                      <div
                        className="pointer-events-none absolute border-2 border-emerald-400"
                        style={{
                          top: `${cropTrim.top}%`,
                          bottom: `${cropTrim.bottom}%`,
                          left: `${cropTrim.left}%`,
                          right: `${cropTrim.right}%`,
                        }}
                      />
                    </>
                  )}
                </div>
              </div>
              {cropOpen && !isProcessing && (
                <p className="text-[10px] font-medium text-emerald-800 text-center">
                  {t.cropHint}
                </p>
              )}

              {/* Preprocessing Mode Selector */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">
                  {t.filterLabel}
                </span>
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('auto')}
                    className={`rounded-lg py-1.5 px-0.5 text-[10px] leading-tight text-center font-semibold transition-colors ${
                      preprocessMode === 'auto'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {t.filterAuto}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('grayscale')}
                    className={`rounded-lg py-1.5 px-0.5 text-[10px] leading-tight text-center font-semibold transition-colors ${
                      preprocessMode === 'grayscale'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {t.filterGray}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('adaptive')}
                    className={`rounded-lg py-1.5 px-0.5 text-[10px] leading-tight text-center font-semibold transition-colors ${
                      preprocessMode === 'adaptive'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {t.filterShadow}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('invert')}
                    className={`rounded-lg py-1.5 px-0.5 text-[10px] leading-tight text-center font-semibold transition-colors ${
                      preprocessMode === 'invert'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {t.filterDark}
                  </button>
                </div>
              </div>

              {/* Optional 4-Edge Crop Sliders */}
              {cropOpen && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-emerald-950">
                      {uiMsg(
                        'Keep only the text area (trim margins)',
                        'ફક્ત જરૂરી ફકરો રાખો (આજુબાજુનો ભાગ કાપો)',
                        'केवल ज़रूरी पैराग्राफ रखें (आस-पास का कचरा काटें)'
                      )}
                    </span>
                    {hasCrop && (
                      <button
                        type="button"
                        onClick={() => setCropTrim(DEFAULT_TRIM)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {t.reset}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-700">
                    <label className="flex flex-col gap-0.5">
                      <span>{uiMsg(`Top (${cropTrim.top}%)`, `ઉપરથી (${cropTrim.top}%)`, `ऊपर से काटें (${cropTrim.top}%)`)}</span>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        value={cropTrim.top}
                        onChange={(e) => updateTrim('top', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span>{uiMsg(`Bottom (${cropTrim.bottom}%)`, `નીચેથી (${cropTrim.bottom}%)`, `नीचे से काटें (${cropTrim.bottom}%)`)}</span>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        value={cropTrim.bottom}
                        onChange={(e) => updateTrim('bottom', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span>{uiMsg(`Left (${cropTrim.left}%)`, `ડાબેથી (${cropTrim.left}%)`, `बाएँ से काटें (${cropTrim.left}%)`)}</span>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        value={cropTrim.left}
                        onChange={(e) => updateTrim('left', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span>{uiMsg(`Right (${cropTrim.right}%)`, `જમણેથી (${cropTrim.right}%)`, `दाएँ से काटें (${cropTrim.right}%)`)}</span>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        value={cropTrim.right}
                        onChange={(e) => updateTrim('right', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                  </div>
                </div>
              )}

              {isProcessing && (
                <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <div className="flex items-start justify-between gap-2 text-xs font-medium text-blue-900">
                    <span className="min-w-0 break-words leading-snug">{ocrStatus}</span>
                    <span className="tabular-nums shrink-0 font-semibold">{ocrProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200">
                    <div
                      className="h-full bg-blue-700 transition-all duration-200"
                      style={{ width: `${ocrProgress}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] leading-snug text-blue-800/80 min-w-0">
                      {ocrStatus.includes('MB') || ocrStatus.includes('पैक')
                        ? uiMsg(
                            'Downloads once and stays saved offline. Picking the exact language is faster.',
                            'પહેલી વાર ડાઉનલોડ થઈ ફોનમાં સેવ રહેશે. સીધી ભાષા પસંદ કરવાથી ઝડપ વધે છે.',
                            'पहली बार डाउनलोड होकर फ़ोन में सेव होगा। सीधी भाषा चुनने से और तेज़ होगा।'
                          )
                        : uiMsg(
                            'For best accuracy, crop only the text area.',
                            'સારા પરિણામ માટે ફક્ત લખાણનો ભાગ ક્રોપ કરો.',
                            'बेहतर नतीजे के लिए केवल टेक्स्ट वाला भाग क्रॉप रखें।'
                          )}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelScan}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-blue-100 shrink-0"
                    >
                      <X className="h-3 w-3" />
                      {t.cancel}
                    </button>
                  </div>
                </div>
              )}

              {ocrError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-800 break-words">
                  {ocrError}
                </div>
              )}

              {/* 1-Tap Direct Language Picker (shown above draft so mobile users see it without scrolling!) */}
              {showQuickLangPicker && !isProcessing && (
                <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-2.5">
                  <p className="text-[11px] font-semibold text-emerald-950">
                    {uiMsg(
                      'Fast direct scan (pick the photo language):',
                      'ઝડપી સીધો સ્કેન (ફોટોની ભાષા પસંદ કરો):',
                      'तेज़ सीधा स्कैन (फ़ोटो की सही भाषा चुनें):'
                    )}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_RETRY_LANGS.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => handleQuickLangRetry(lang.code)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          sourceSelection === lang.code
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100'
                        }`}
                      >
                        {uiMsg(lang.labelEn, lang.labelGu, lang.labelHi)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Low-Confidence / Uncertain Language Review Box */}
              {lowConfidenceDraft && !isProcessing && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                  <div className="flex items-start gap-2 text-xs text-amber-950">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {lowConfidenceDraft.needsManualLangChoice
                          ? uiMsg(
                              'Pick the photo language above to scan directly',
                              'ઉપરથી ફોટોની ભાષા પસંદ કરી તરત સ્કેન કરો',
                              'ऊपर से फ़ोटो की भाषा चुनकर तुरंत स्कैन करें'
                            )
                          : uiMsg(
                              `Text may be slightly unclear (clarity ${lowConfidenceDraft.confidence}%)`,
                              `ઓળખ થોડી ઝાંખી રહી (સ્પષ્ટતા ${lowConfidenceDraft.confidence}%)`,
                              `पहचान थोड़ी धुंधली रही (स्पष्टता ${lowConfidenceDraft.confidence}%)`
                            )}
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-900 leading-relaxed break-words">
                        {lowConfidenceDraft.needsManualLangChoice
                          ? lowConfidenceDraft.noticeHi
                          : uiMsg(
                              'If any words look wrong, pick the right language above, crop tighter, or edit below:',
                              'જો શબ્દો ખોટા દેખાય તો ઉપરથી સાચી ભાષા પસંદ કરો, ક્રોપ કરો, અથવા નીચે સુધારીને વાંચો:',
                              'अगर शब्द गलत दिखें तो ऊपर से सही भाषा चुनें, फ़ोटो क्रॉप करें, या नीचे सही करके पढ़ें:'
                            )}
                      </p>
                    </div>
                  </div>
                  {lowConfidenceDraft.text && !lowConfidenceDraft.needsManualLangChoice && (
                    <textarea
                      rows={4}
                      value={lowConfidenceDraft.text}
                      onChange={(e) =>
                        setLowConfidenceDraft((prev) =>
                          prev ? { ...prev, text: e.target.value } : null
                        )
                      }
                      className="w-full rounded-lg border border-amber-300 bg-white p-2 text-xs leading-relaxed text-slate-900 focus:border-amber-600 focus:outline-none"
                    />
                  )}
                  {!lowConfidenceDraft.needsManualLangChoice && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const txt = lowConfidenceDraft.text.trim();
                          if (!txt) return;
                          const firstLine =
                            txt.split('\n')[0]?.trim() ||
                            uiMsg('Scanned Lesson', 'સ્કેન કરેલ પાઠ', 'स्कैन किया गया पाठ');
                          const title =
                            firstLine.length > 36 ? `${firstLine.slice(0, 36)}...` : firstLine;
                          onChapterReady(
                            title,
                            txt,
                            lowConfidenceDraft.source,
                            lowConfidenceDraft.detectedLang,
                            lowConfidenceDraft.noticeHi
                          );
                        }}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {uiMsg('Read This Text', 'આ ટેક્સ્ટ વાંચો', 'यह टेक्स्ट पढ़ें')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runOCRForImage(
                            selectedImage,
                            rotation,
                            preprocessMode,
                            cropTrim,
                            lowConfidenceDraft.source
                          )
                        }
                        className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                      >
                        {uiMsg('Rescan', 'ફરી સ્કેન', 'दोबारा स्कैन')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270));
                    setCropTrim(DEFAULT_TRIM);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  {t.rotate}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => setCropOpen((v) => !v)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                    cropOpen || hasCrop
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <Crop className="h-3.5 w-3.5" />
                  {t.crop}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() =>
                    runOCRForImage(selectedImage, rotation, preprocessMode, cropTrim, 'upload')
                  }
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <ScanText className="h-4 w-4" />
                  {isProcessing ? t.scanning : t.fullScan}
                </button>
              </div>
              {!isProcessing && (
                <p className="text-[10px] leading-snug text-slate-500 text-center">
                  {t.ocrPickHint}
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-1 min-h-0 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-3 text-center">
              <ImageIcon className="h-8 w-8 text-slate-400" />
              <p className="mt-1.5 text-sm font-semibold text-slate-800">
                {t.noPhotoTitle}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500 max-w-xs">
                {t.noPhotoSub}
              </p>
              <p className="mt-1 text-[10px] text-emerald-700 font-semibold">
                {uiLang === 'en' ? langInfo.nativeName : langInfo.labelHi} · {srcSelectionLabel}
              </p>
              <button
                type="button"
                onClick={() => handleTestSamplePhoto(SAMPLE_CHAPTERS[0])}
                className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <BookOpen className="h-3.5 w-3.5 text-blue-700" />
                {t.testSamplePhoto}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Sample Chapters */}
      {subTab === 'samples' && (
        <section className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-slate-200 bg-white p-2.5 divide-y divide-slate-100">
          {SAMPLE_CHAPTERS.map((sample) => (
            <div
              key={sample.id}
              className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {uiLang === 'en' ? sample.title : sample.titleHi}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {sample.title} · {sample.level}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChapterReady(uiLang === 'en' ? sample.title : sample.titleHi, sample.text, 'sample', 'en')}
                className="inline-flex min-h-[34px] items-center rounded-lg bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800 shrink-0"
              >
                {t.readBtn}
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Tab 3: Paste Paragraph (fills exact height so button is always visible) */}
      {subTab === 'paste' && (
        <form
          onSubmit={handleManualSubmit}
          className="flex flex-1 min-h-0 flex-col gap-1.5 rounded-2xl border border-slate-200 bg-white p-2.5 overflow-hidden"
        >
          <div className="shrink-0 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleClipboardPasteRead(false)}
              className="inline-flex min-h-[32px] flex-1 min-w-0 items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t.clipPaste}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSharePhotoToLens()}
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100 whitespace-nowrap"
            >
              <Share2 className="h-3 w-3 shrink-0" />
              {t.tileLens}
            </button>
          </div>

          {pasteHint && (
            <p className="shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] leading-snug text-amber-950">
              {pasteHint}
            </p>
          )}

          <input
            type="text"
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
            placeholder={t.lessonTitleOpt}
            className="shrink-0 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />

          <textarea
            ref={manualTextareaRef}
            value={manualText}
            onChange={(e) => {
              setManualText(e.target.value);
              if (pasteHint) setPasteHint('');
            }}
            placeholder={t.pastePlaceholder}
            className="flex-1 min-h-[70px] w-full resize-none rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />

          <button
            type="submit"
            disabled={!manualText.trim() || isDetectingText}
            className="shrink-0 inline-flex min-h-[40px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-1.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            {isDetectingText ? t.detectingLang : t.readParagraph}
          </button>
        </form>
      )}
    </div>
  );
};
