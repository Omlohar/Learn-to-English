import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  Crop,
  Image as ImageIcon,
  RotateCcw,
  RotateCw,
  ScanText,
  Upload,
} from 'lucide-react';
import { SAMPLE_CHAPTERS, SampleChapter, generateSampleBookPhotoDataUrl } from '../data/samples';
import { TargetLangCode, getTargetLanguage } from '../engine/languages';
import {
  CropRegion,
  PreprocessMode,
  rotateImageDataUrl,
  runSmartOfflineOCR,
} from '../engine/ocr';

interface PhotoScannerWorkspaceProps {
  onOpenCamera: () => void;
  selectedImage: string | null;
  pendingAutoScan: boolean;
  onClearPendingAutoScan: () => void;
  onImageSelected: (dataUrl: string | null, autoScan?: boolean) => void;
  onChapterReady: (title: string, rawText: string, source: 'camera' | 'upload' | 'text' | 'sample') => void;
  targetLang?: TargetLangCode;
}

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
}) => {
  const langInfo = getTargetLanguage(targetLang);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSourceRef = useRef<'camera' | 'upload'>('camera');
  const [subTab, setSubTab] = useState<InputSubTab>('photo');
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [rotatedPreview, setRotatedPreview] = useState<string | null>(null);
  const [preprocessMode, setPreprocessMode] = useState<PreprocessMode>('auto');
  const [cropOpen, setCropOpen] = useState<boolean>(false);
  const [cropTrim, setCropTrim] = useState<CropTrim>(DEFAULT_TRIM);
  const [autoScanOnPhoto, setAutoScanOnPhoto] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrStatus, setOcrStatus] = useState<string>('');
  const [ocrError, setOcrError] = useState<string>('');
  const [lowConfidenceDraft, setLowConfidenceDraft] = useState<{
    confidence: number;
    text: string;
    source: 'camera' | 'upload';
  } | null>(null);
  const [manualTitle, setManualTitle] = useState<string>('');
  const [manualText, setManualText] = useState<string>('');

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

  const runOCRForImage = useCallback(
    async (
      imgSrc: string,
      rot: 0 | 90 | 180 | 270,
      mode: PreprocessMode,
      trim: CropTrim,
      sourceType: 'camera' | 'upload'
    ) => {
      if (!imgSrc || isProcessing) return;
      setIsProcessing(true);
      setOcrError('');
      setLowConfidenceDraft(null);
      setOcrProgress(4);
      setOcrStatus(
        mode === 'auto'
          ? 'फ़ोटो को साफ़ व शार्प किया जा रहा है...'
          : mode === 'invert'
            ? 'डार्क बैकग्राउंड साफ़ किया जा रहा है...'
            : 'फ़ोटो साफ़ किया जा रहा है...'
      );

      try {
        const cropRegion = trimToCropRegion(trim);
        const { text, confidence, dictRatio } = await runSmartOfflineOCR(
          imgSrc,
          {
            rotationDeg: rot,
            mode,
            crop: cropRegion,
          },
          (pct, label) => {
            setOcrProgress(pct);
            setOcrStatus(label);
          }
        );

        const cleanText = text.trim();
        if (!cleanText || cleanText.length < 3) {
          setOcrError(
            'फ़ोटो में साफ़ इंग्लिश शब्द नहीं मिल सके। कृपया फ़ोटो घुमाएँ, केवल टेक्स्ट वाला हिस्सा क्रॉप करें, या "डार्क फ़ोटो" मोड से स्कैन करें।'
          );
          return;
        }

        // Only pause for manual review if both confidence and dictionary-word match are genuinely very low
        if (confidence > 0 && confidence < 52 && dictRatio < 0.35) {
          setLowConfidenceDraft({
            confidence,
            text: cleanText,
            source: sourceType,
          });
          return;
        }

        const firstLine = cleanText.split('\n')[0]?.trim() || 'स्कैन किया गया अध्याय';
        const title = firstLine.length > 36 ? `${firstLine.slice(0, 36)}...` : firstLine;
        onChapterReady(title, cleanText, sourceType);
      } catch (err) {
        const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
        setOcrError(
          `फ़ोटो स्कैन नहीं हो सका${detail}। कृपया दूसरी साफ़ JPG/PNG फ़ोटो चुनें या टेक्स्ट पेस्ट करें।`
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [isProcessing, onChapterReady]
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
      setSubTab('photo');
      lastSourceRef.current = 'upload';
      onImageSelected(photoUrl, autoScanOnPhoto);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed) return;
    onChapterReady(manualTitle.trim() || 'मेरा इंग्लिश पाठ', trimmed, 'text');
  };

  const updateTrim = (side: keyof CropTrim, val: number) => {
    setCropTrim((prev) => {
      const next = { ...prev, [side]: val };
      if (next.left + next.right > 80) {
        if (side === 'left') next.left = 80 - next.right;
        else next.right = 80 - next.left;
      }
      if (next.top + next.bottom > 80) {
        if (side === 'top') next.top = 80 - next.bottom;
        else next.bottom = 80 - next.top;
      }
      return next;
    });
  };

  return (
    <div className="space-y-3">
      {/* Compact Action Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
        <p className="text-[11px] font-semibold text-emerald-700">
          28 भाषाएँ · बिना API खर्च · फ़ोन ऑफ़लाइन मोड
        </p>
        <h1 className="font-display mt-0.5 text-base font-bold text-slate-900">
          किताब की फ़ोटो लें, तुरंत पढ़ना व {langInfo.labelHi} अर्थ देखें
        </h1>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenCamera}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Camera className="h-4 w-4 shrink-0" />
            फ़ोटो खींचें
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="h-4 w-4 shrink-0" />
            गैलरी से चुनें
          </button>
        </div>

        <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
          <input
            type="checkbox"
            checked={autoScanOnPhoto}
            onChange={(e) => setAutoScanOnPhoto(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
          />
          फ़ोटो लेते ही अपने आप स्कैन करें (क्रॉप के लिए बंद रखें)
        </label>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />
      </section>

      {/* Segmented Mode Tabs inside Mobile App Frame */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/80 p-1">
        <button
          type="button"
          onClick={() => setSubTab('photo')}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'photo' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          फ़ोटो स्कैन
        </button>
        <button
          type="button"
          onClick={() => setSubTab('samples')}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'samples' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          सैंपल पाठ
        </button>
        <button
          type="button"
          onClick={() => setSubTab('paste')}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'paste' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          टेक्स्ट लिखें
        </button>
      </div>

      {/* Tab 1: Photo Preview & OCR */}
      {subTab === 'photo' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
          {selectedImage ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  फ़ोटो प्रीव्यू {hasCrop ? '(क्रॉप सक्रिय)' : ''}
                </span>
                {!isProcessing && (
                  <button
                    type="button"
                    onClick={() => {
                      onImageSelected(null, false);
                      setOcrError('');
                      setLowConfidenceDraft(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    हटाएँ
                  </button>
                )}
              </div>

              {/* WYSIWYG Preview with Crop Shading Overlay */}
              <div className="flex h-[220px] sm:h-[280px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
                <div className="relative inline-flex max-h-full max-w-full items-center justify-center">
                  <img
                    src={rotatedPreview || selectedImage}
                    alt="चयनित किताब के पन्ने की फ़ोटो"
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
                    className="max-h-[200px] sm:max-h-[260px] w-auto rounded-lg object-contain"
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

              {/* Preprocessing Mode Selector */}
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-600">
                  स्कैन फ़िल्टर (किताब व वेबसाइट स्क्रीनशॉट दोनों के लिए):
                </span>
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('auto')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      preprocessMode === 'auto'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    स्मार्ट ऑटो
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('grayscale')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      preprocessMode === 'grayscale'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    साफ़ ग्रे
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('adaptive')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      preprocessMode === 'adaptive'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    शैडो हटाएँ
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setPreprocessMode('invert')}
                    className={`rounded-lg py-1.5 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                      preprocessMode === 'invert'
                        ? 'bg-white text-blue-800 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    डार्क फ़ोटो
                  </button>
                </div>
              </div>

              {/* Optional 4-Edge Crop Sliders */}
              {cropOpen && (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-emerald-950">
                      केवल ज़रूरी पैराग्राफ रखें (आस-पास का कचरा काटें)
                    </span>
                    {hasCrop && (
                      <button
                        type="button"
                        onClick={() => setCropTrim(DEFAULT_TRIM)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        रीसेट
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-700">
                    <label className="flex flex-col gap-0.5">
                      <span>ऊपर से काटें ({cropTrim.top}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={45}
                        value={cropTrim.top}
                        onChange={(e) => updateTrim('top', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span>नीचे से काटें ({cropTrim.bottom}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={45}
                        value={cropTrim.bottom}
                        onChange={(e) => updateTrim('bottom', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span>बाएँ से काटें ({cropTrim.left}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={45}
                        value={cropTrim.left}
                        onChange={(e) => updateTrim('left', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span>दाएँ से काटें ({cropTrim.right}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={45}
                        value={cropTrim.right}
                        onChange={(e) => updateTrim('right', Number(e.target.value))}
                        className="accent-emerald-700"
                      />
                    </label>
                  </div>
                </div>
              )}

              {isProcessing && (
                <div className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <div className="flex items-center justify-between text-xs font-medium text-blue-900">
                    <span>{ocrStatus}</span>
                    <span className="tabular-nums">{ocrProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200">
                    <div
                      className="h-full bg-blue-700 transition-all duration-200"
                      style={{ width: `${ocrProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {ocrError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {ocrError}
                </div>
              )}

              {/* Low-Confidence Review Box */}
              {lowConfidenceDraft && !isProcessing && (
                <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                  <div className="flex items-start gap-2 text-xs text-amber-950">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        पहचान थोड़ी धुंधली रही (स्पष्टता {lowConfidenceDraft.confidence}%)
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-900 leading-relaxed">
                        अगर शब्द गलत दिखें तो फ़ोटो क्रॉप करें, &quot;साफ़ ग्रे&quot; फ़िल्टर चुनें, या नीचे सही करके पढ़ें:
                      </p>
                    </div>
                  </div>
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
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const txt = lowConfidenceDraft.text.trim();
                        if (!txt) return;
                        const firstLine = txt.split('\n')[0]?.trim() || 'स्कैन किया गया पाठ';
                        const title =
                          firstLine.length > 36 ? `${firstLine.slice(0, 36)}...` : firstLine;
                        onChapterReady(title, txt, lowConfidenceDraft.source);
                      }}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      यह टेक्स्ट पढ़ें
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
                      दोबारा स्कैन
                    </button>
                  </div>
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
                  घुमाएँ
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
                  क्रॉप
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
                  {isProcessing ? 'स्कैन जारी...' : 'पूरा स्कैन करें'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[250px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-5 text-center">
              <ImageIcon className="h-9 w-9 text-slate-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-800">
                अभी कोई फ़ोटो नहीं चुनी गई है
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                अच्छी रोशनी में किताब को सीधा रखकर फ़ोटो लें। टेढ़ी फ़ोटो या छाया आने पर &quot;क्रॉप&quot; व &quot;शैडो हटाएँ&quot; से तुरंत साफ़ स्कैन होगा।
              </p>
              <button
                type="button"
                onClick={() => handleTestSamplePhoto(SAMPLE_CHAPTERS[0])}
                className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <BookOpen className="h-4 w-4 text-blue-700" />
                सैंपल पेज फ़ोटो से टेस्ट करें
              </button>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Sample Chapters */}
      {subTab === 'samples' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 divide-y divide-slate-100">
          {SAMPLE_CHAPTERS.map((sample) => (
            <div
              key={sample.id}
              className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {sample.titleHi}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {sample.title} · {sample.level}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChapterReady(sample.titleHi, sample.text, 'sample')}
                className="inline-flex min-h-[38px] items-center rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 shrink-0"
              >
                पढ़ें
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Tab 3: Paste English Paragraph */}
      {subTab === 'paste' && (
        <form
          onSubmit={handleManualSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5"
        >
          <input
            type="text"
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
            placeholder="पाठ का नाम (वैकल्पिक)"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />

          <textarea
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            rows={6}
            placeholder="पूरा इंग्लिश पैराग्राफ यहाँ लिखें या पेस्ट करें..."
            className="w-full rounded-xl border border-slate-300 p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />

          <button
            type="submit"
            disabled={!manualText.trim()}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            पूरा पैराग्राफ एक साथ पढ़ें
          </button>
        </form>
      )}
    </div>
  );
};
