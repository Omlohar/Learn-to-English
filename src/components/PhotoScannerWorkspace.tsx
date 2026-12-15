import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Contrast,
  Image as ImageIcon,
  RotateCw,
  ScanText,
  Upload,
} from 'lucide-react';
import { SAMPLE_CHAPTERS, SampleChapter, generateSampleBookPhotoDataUrl } from '../data/samples';
import { preprocessImageForOCR, runOfflineOCR } from '../engine/ocr';

interface PhotoScannerWorkspaceProps {
  onOpenCamera: () => void;
  selectedImage: string | null;
  pendingAutoScan: boolean;
  onClearPendingAutoScan: () => void;
  onImageSelected: (dataUrl: string | null, autoScan?: boolean) => void;
  onChapterReady: (title: string, rawText: string, source: 'camera' | 'upload' | 'text' | 'sample') => void;
}

type InputSubTab = 'photo' | 'samples' | 'paste';

export const PhotoScannerWorkspace: React.FC<PhotoScannerWorkspaceProps> = ({
  onOpenCamera,
  selectedImage,
  pendingAutoScan,
  onClearPendingAutoScan,
  onImageSelected,
  onChapterReady,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [subTab, setSubTab] = useState<InputSubTab>('photo');
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [highContrast, setHighContrast] = useState<boolean>(true);
  const [autoScanOnPhoto, setAutoScanOnPhoto] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrStatus, setOcrStatus] = useState<string>('');
  const [ocrError, setOcrError] = useState<string>('');
  const [manualTitle, setManualTitle] = useState<string>('');
  const [manualText, setManualText] = useState<string>('');

  const runOCRForImage = useCallback(
    async (
      imgSrc: string,
      rot: 0 | 90 | 180 | 270,
      contrast: boolean,
      sourceType: 'camera' | 'upload'
    ) => {
      if (!imgSrc || isProcessing) return;
      setIsProcessing(true);
      setOcrError('');
      setOcrProgress(4);
      setOcrStatus('फ़ोटो साफ़ किया जा रहा है...');

      try {
        const cleanedImg = await preprocessImageForOCR(imgSrc, {
          rotationDeg: rot,
          highContrast: contrast,
        });

        const { text } = await runOfflineOCR(cleanedImg, (pct, label) => {
          setOcrProgress(pct);
          setOcrStatus(label);
        });

        const cleanText = text.trim();
        if (!cleanText || cleanText.length < 3) {
          setOcrError(
            'फ़ोटो में साफ़ इंग्लिश शब्द नहीं मिले। कृपया रोशनी में सीधी फ़ोटो लें या फ़ोटो घुमाकर दोबारा स्कैन करें।'
          );
          return;
        }

        const firstLine = cleanText.split('\n')[0]?.trim() || 'स्कैन किया गया अध्याय';
        const title = firstLine.length > 36 ? `${firstLine.slice(0, 36)}...` : firstLine;
        onChapterReady(title, cleanText, sourceType);
      } catch {
        setOcrError('ऑफ़लाइन OCR में समस्या आई। कृपया दूसरी साफ़ फ़ोटो चुनें या टेक्स्ट पेस्ट करें।');
      } finally {
        setIsProcessing(false);
      }
    },
    [isProcessing, onChapterReady]
  );

  useEffect(() => {
    if (selectedImage && pendingAutoScan && autoScanOnPhoto && !isProcessing) {
      onClearPendingAutoScan();
      setRotation(0);
      setSubTab('photo');
      runOCRForImage(selectedImage, 0, highContrast, 'camera');
    } else if (pendingAutoScan && !autoScanOnPhoto) {
      onClearPendingAutoScan();
    }
  }, [
    selectedImage,
    pendingAutoScan,
    autoScanOnPhoto,
    isProcessing,
    highContrast,
    onClearPendingAutoScan,
    runOCRForImage,
  ]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrError('');
    setRotation(0);
    setSubTab('photo');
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
      setOcrError('');
      setSubTab('photo');
      onImageSelected(photoUrl, autoScanOnPhoto);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed) return;
    onChapterReady(manualTitle.trim() || 'मेरा इंग्लिश पाठ', trimmed, 'text');
  };

  return (
    <div className="space-y-3">
      {/* Compact Action Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
        <p className="text-[11px] font-semibold text-emerald-700">
          100% ऑफ़लाइन · बिना इंटरनेट · शून्य API खर्च
        </p>
        <h1 className="font-display mt-0.5 text-base font-bold text-slate-900">
          किताब की फ़ोटो लें, तुरंत पढ़ना व हिंदी अर्थ देखें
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
          फ़ोटो चुनते ही अपने आप पूरा पैराग्राफ स्कैन करें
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
                <span className="text-xs font-semibold text-slate-700">फ़ोटो प्रीव्यू</span>
                {!isProcessing && (
                  <button
                    type="button"
                    onClick={() => {
                      onImageSelected(null, false);
                      setOcrError('');
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    हटाएँ
                  </button>
                )}
              </div>

              <div className="flex h-[220px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
                <img
                  src={selectedImage}
                  alt="चयनित किताब के पन्ने की फ़ोटो"
                  referrerPolicy="no-referrer"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    filter: highContrast ? 'grayscale(100%) contrast(140%)' : 'none',
                  }}
                  className="max-h-full w-auto rounded-lg object-contain transition-transform duration-200"
                />
              </div>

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

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => setRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  घुमाएँ
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => setHighContrast((v) => !v)}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                    highContrast
                      ? 'border-blue-700 bg-blue-50 text-blue-800'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <Contrast className="h-3.5 w-3.5" />
                  फ़िल्टर
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => runOCRForImage(selectedImage, rotation, highContrast, 'upload')}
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
                ऊपर &quot;फ़ोटो खींचें&quot; दबाएँ। फ़ोटो लेते ही पूरा पैराग्राफ एक साथ स्कैन हो जाएगा।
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
