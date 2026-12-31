import { createWorker, OEM, PSM } from 'tesseract.js';
import { IRREGULAR_FORMS, LEXICON } from './lexicon';

export type PreprocessMode = 'auto' | 'grayscale' | 'adaptive' | 'invert' | 'original';

export interface CropRegion {
  x: number; // 0..1 normalized left
  y: number; // 0..1 normalized top
  width: number; // 0..1 normalized width
  height: number; // 0..1 normalized height
}

export interface PreprocessOptions {
  rotationDeg?: 0 | 90 | 180 | 270;
  mode?: Exclude<PreprocessMode, 'auto'>;
  highContrast?: boolean;
  crop?: CropRegion;
  /** Optional longest-edge cap for fast mobile recognition or script detection */
  maxEdge?: number;
}

export class OCRCancelledError extends Error {
  constructor() {
    super('स्कैन रद्द किया गया।');
    this.name = 'OCRCancelledError';
  }
}

export function isOCRCancelledError(err: unknown): boolean {
  return (
    err instanceof OCRCancelledError ||
    (err instanceof Error && (err.name === 'OCRCancelledError' || err.name === 'AbortError'))
  );
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new OCRCancelledError();
  }
}

/**
 * Unsharp-mask luminance sharpening to crisp up blurry mobile captures and compressed web screenshots
 * without clipping thin strokes like `i`, `l`, `e`, `t`.
 */
function applyUnsharpLuminance(lum: Uint8ClampedArray, width: number, height: number, amount = 0.45): void {
  if (width < 3 || height < 3 || amount <= 0) return;
  const copy = new Uint8ClampedArray(lum);

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    const prevRow = (y - 1) * width;
    const nextRow = (y + 1) * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const blur =
        (copy[prevRow + x - 1] +
          copy[prevRow + x] * 2 +
          copy[prevRow + x + 1] +
          copy[row + x - 1] * 2 +
          copy[idx] * 4 +
          copy[row + x + 1] * 2 +
          copy[nextRow + x - 1] +
          copy[nextRow + x] * 2 +
          copy[nextRow + x + 1]) /
        16;
      const sharpened = copy[idx] + amount * (copy[idx] - blur);
      lum[idx] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : Math.round(sharpened);
    }
  }
}

/**
 * Anti-aliased Bradley-Roth local adaptive shadow removal.
 * Removes uneven hand shadows and warm paper tint while keeping thin letter stems smooth for LSTM.
 */
function applyAdaptiveShadowRemoval(
  data: Uint8ClampedArray,
  width: number,
  height: number
): void {
  const total = width * height;
  const lum = new Uint8ClampedArray(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    lum[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
  }

  applyUnsharpLuminance(lum, width, height, 0.35);

  // Build 2D integral image of size (width + 1) x (height + 1)
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));

  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const lumOffset = (y - 1) * width;
    const intOffset = y * stride;
    const prevIntOffset = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += lum[lumOffset + (x - 1)];
      integral[intOffset + x] = integral[prevIntOffset + x] + rowSum;
    }
  }

  const radius = Math.max(14, Math.round(Math.min(width, height) / 24));

  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(height - 1, y + radius);
    const intY1 = y1 * stride;
    const intY2 = (y2 + 1) * stride;

    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(width - 1, x + radius);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);

      const sum =
        integral[intY2 + (x2 + 1)] -
        integral[intY1 + (x2 + 1)] -
        integral[intY2 + x1] +
        integral[intY1 + x1];

      const mean = sum / count;
      const idx = y * width + x;
      const val = lum[idx];
      const ratio = val / Math.max(mean, 1);

      // Gentle ramp preserves anti-aliasing on thin text strokes while clearing paper background
      let out: number;
      if (mean < 40 && val < 38) {
        out = 0;
      } else if (ratio >= 0.95) {
        out = 255;
      } else if (ratio <= 0.65) {
        out = 0;
      } else {
        out = Math.round(((ratio - 0.65) / (0.95 - 0.65)) * 255);
      }

      const p = idx * 4;
      data[p] = out;
      data[p + 1] = out;
      data[p + 2] = out;
      data[p + 3] = 255;
    }
  }
}

/**
 * Percentile contrast stretch + light unsharp sharpening for both clean book pages
 * and colorful/anti-aliased online website screenshots.
 */
function applySoftGrayscaleStretch(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  invert = false
): void {
  const total = width * height;
  const hist = new Uint32Array(256);
  const lum = new Uint8ClampedArray(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const rawLum = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
    const v = Math.min(255, Math.max(0, invert ? 255 - rawLum : rawLum));
    lum[i] = v;
    hist[v]++;
  }

  let acc = 0;
  let low = 0;
  let high = 255;
  const lowTarget = total * 0.02;
  const highTarget = total * 0.94;

  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= lowTarget) {
      low = b;
      break;
    }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= highTarget) {
      high = b;
      break;
    }
  }

  const span = Math.max(24, high - low);
  for (let i = 0; i < total; i++) {
    const norm = Math.max(0, Math.min(1, (lum[i] - low) / span));
    lum[i] = Math.round(Math.pow(norm, 1.1) * 255);
  }

  applyUnsharpLuminance(lum, width, height, 0.45);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const v = lum[i];
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = v;
    data[p + 3] = 255;
  }
}

/**
 * Checks whether an image has a dark background with bright/white text (e.g., dark-mode website screenshots).
 */
async function isImagePredominantlyDark(imageSrc: string, crop?: CropRegion): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = 160;
      const h = 160;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(false);
        return;
      }
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      const cx = crop ? crop.x * natW : 0;
      const cy = crop ? crop.y * natH : 0;
      const cw = crop ? crop.width * natW : natW;
      const ch = crop ? crop.height * natH : natH;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, cx, cy, Math.max(1, cw), Math.max(1, ch), 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);
      let darkCount = 0;
      let brightCount = 0;
      const total = w * h;
      for (let i = 0; i < total; i++) {
        const p = i * 4;
        const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        if (lum < 95) darkCount++;
        else if (lum > 155) brightCount++;
      }
      resolve(darkCount > total * 0.55 && brightCount > total * 0.04);
    };
    img.onerror = () => resolve(false);
    img.src = imageSrc;
  });
}

/**
 * Detects bright-background pages containing colored ink (e.g. green/blue/red storybook text)
 * so OCR can start in 'original' color mode on the first pass instead of wasting a retry.
 */
async function isColoredInkOnBrightPaper(imageSrc: string, crop?: CropRegion): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = 120;
      const h = 120;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(false);
        return;
      }
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      const cx = crop ? crop.x * natW : 0;
      const cy = crop ? crop.y * natH : 0;
      const cw = crop ? crop.width * natW : natW;
      const ch = crop ? crop.height * natH : natH;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, cx, cy, Math.max(1, cw), Math.max(1, ch), 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);

      let brightBg = 0;
      let coloredInk = 0;
      let neutralDarkInk = 0;
      const total = w * h;

      for (let i = 0; i < total; i++) {
        const p = i * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max - min;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        if (lum > 205 && sat < 35) {
          brightBg++;
        } else if (lum < 195 && sat >= 55) {
          coloredInk++;
        } else if (lum < 110 && sat < 30) {
          neutralDarkInk++;
        }
      }

      resolve(
        brightBg > total * 0.6 &&
          coloredInk > total * 0.008 &&
          coloredInk >= neutralDarkInk * 0.65
      );
    };
    img.onerror = () => resolve(false);
    img.src = imageSrc;
  });
}

export async function rotateImageDataUrl(
  imageSrc: string,
  rotationDeg: 0 | 90 | 180 | 270
): Promise<string> {
  if (rotationDeg === 0) return imageSrc;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      const scale = Math.min(1, 2600 / Math.max(natW, natH));
      const w = Math.max(1, Math.round(natW * scale));
      const h = Math.max(1, Math.round(natH * scale));
      const swapped = rotationDeg === 90 || rotationDeg === 270;

      const canvas = document.createElement('canvas');
      canvas.width = swapped ? h : w;
      canvas.height = swapped ? w : h;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(imageSrc);
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Image rotation failed'));
    img.src = imageSrc;
  });
}

export async function preprocessImageForOCR(
  imageSrc: string,
  options: PreprocessOptions = {}
): Promise<string> {
  const { rotationDeg = 0, highContrast = true, crop } = options;
  const mode: Exclude<PreprocessMode, 'auto'> =
    options.mode ?? (highContrast ? 'grayscale' : 'original');

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;

      const preScale = Math.min(1, 3200 / Math.max(natW, natH));
      const baseW = Math.max(1, Math.round(natW * preScale));
      const baseH = Math.max(1, Math.round(natH * preScale));
      const rotated = rotationDeg === 90 || rotationDeg === 270;

      const rotCanvas = document.createElement('canvas');
      rotCanvas.width = rotated ? baseH : baseW;
      rotCanvas.height = rotated ? baseW : baseH;

      const rotCtx = rotCanvas.getContext('2d');
      if (!rotCtx) {
        resolve(imageSrc);
        return;
      }

      rotCtx.imageSmoothingEnabled = true;
      rotCtx.imageSmoothingQuality = 'high';
      rotCtx.save();
      rotCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
      rotCtx.rotate((rotationDeg * Math.PI) / 180);
      rotCtx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
      rotCtx.restore();

      const cx = crop ? Math.max(0, Math.min(0.95, crop.x)) : 0;
      const cy = crop ? Math.max(0, Math.min(0.95, crop.y)) : 0;
      const cwNorm = crop ? Math.max(0.05, Math.min(1 - cx, crop.width)) : 1;
      const chNorm = crop ? Math.max(0.05, Math.min(1 - cy, crop.height)) : 1;

      const srcX = Math.round(cx * rotCanvas.width);
      const srcY = Math.round(cy * rotCanvas.height);
      const srcW = Math.max(1, Math.round(cwNorm * rotCanvas.width));
      const srcH = Math.max(1, Math.round(chNorm * rotCanvas.height));

      // Scale image so letters hit Tesseract's sweet spot without bloating mobile CPU time
      const longest = Math.max(srcW, srcH);
      const maxEdge = options.maxEdge ?? 1800;
      const minUpscaleTarget = Math.min(1500, maxEdge);
      let scale = 1;
      if (longest < minUpscaleTarget * 0.9 && !options.maxEdge) {
        scale = Math.min(2.4, minUpscaleTarget / longest);
      } else if (longest > maxEdge) {
        scale = maxEdge / longest;
      }

      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));
      const pad = 24;

      const outCanvas = document.createElement('canvas');
      outCanvas.width = targetW + pad * 2;
      outCanvas.height = targetH + pad * 2;

      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) {
        resolve(imageSrc);
        return;
      }

      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(
        rotCanvas,
        srcX,
        srcY,
        srcW,
        srcH,
        pad,
        pad,
        targetW,
        targetH
      );

      if (mode !== 'original') {
        const innerData = outCtx.getImageData(pad, pad, targetW, targetH);
        if (mode === 'adaptive') {
          applyAdaptiveShadowRemoval(innerData.data, targetW, targetH);
        } else if (mode === 'invert') {
          applySoftGrayscaleStretch(innerData.data, targetW, targetH, true);
        } else {
          applySoftGrayscaleStretch(innerData.data, targetW, targetH, false);
        }
        outCtx.putImageData(innerData, pad, pad);
      }

      resolve(outCanvas.toDataURL('image/png'));
    };
    img.onerror = () =>
      reject(new Error('फ़ोटो फ़ाइल लोड नहीं हो सकी। कृपया JPG या PNG फ़ोटो चुनें।'));
    img.src = imageSrc;
  });
}

declare global {
  interface Window {
    __SINGLE_FILE_HTML__?: boolean;
    __OFFLINE_OCR_BUNDLE__?: {
      workerCode: string;
      coreCode: string;
      langBase64: string;
    };
  }
}

export interface RunOCROptions {
  singleBlock?: boolean;
}

export interface SmartOCRResult {
  text: string;
  confidence: number;
  dictRatio: number;
  usedMode: Exclude<PreprocessMode, 'auto'>;
}

async function createConfiguredWorker(
  onProgress?: (progress: number, statusLabel: string) => void
) {
  const embeddedBundle =
    typeof window !== 'undefined' ? window.__OFFLINE_OCR_BUNDLE__ : undefined;

  let blobWorkerUrl: string | null = null;
  const baseHref =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : window.location.href;

  let workerPath = new URL('ocr/worker.min.js', baseHref).href;
  let corePath = new URL('ocr/core', baseHref).href;
  let langPath = new URL('ocr/lang', baseHref).href;

  if (embeddedBundle) {
    const fetchShim = `(function(){
      var b64 = ${JSON.stringify(embeddedBundle.langBase64)};
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var origFetch = self.fetch ? self.fetch.bind(self) : null;
      self.fetch = function(input, init) {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        if (url.indexOf('eng.traineddata') !== -1) {
          return Promise.resolve(new Response(bytes.slice(), {
            status: 200,
            headers: { 'Content-Type': 'application/gzip' }
          }));
        }
        if (origFetch) return origFetch(input, init);
        return Promise.reject(new Error('Offline standalone mode'));
      };
    })();`;
    const workerBlob = new Blob(
      [fetchShim, '\n', embeddedBundle.coreCode, '\n', embeddedBundle.workerCode],
      { type: 'application/javascript' }
    );
    blobWorkerUrl = URL.createObjectURL(workerBlob);
    workerPath = blobWorkerUrl;
    corePath = 'https://offline.local/core';
    langPath = 'https://offline.local/lang';
  }

  const logger = (msg: { status?: string; progress?: number }) => {
    if (msg.status === 'recognizing text') {
      const pct = Math.min(96, Math.max(24, Math.round((msg.progress || 0) * 100)));
      onProgress?.(pct, `फ़ोटो से इंग्लिश पढ़ा जा रहा है... ${pct}%`);
    } else if (
      msg.status === 'loading tesseract core' ||
      msg.status === 'initializing tesseract'
    ) {
      onProgress?.(12, 'लोकल OCR इंजन तैयार हो रहा है...');
    } else if (msg.status === 'loading language traineddata') {
      onProgress?.(18, 'ऑफ़लाइन इंग्लिश शब्दकोश लोड हो रहा है...');
    }
  };

  try {
    const worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath,
      corePath,
      langPath,
      cacheMethod: embeddedBundle ? 'none' : 'write',
      workerBlobURL: false,
      gzip: true,
      logger,
    });
    return { worker, blobWorkerUrl };
  } catch {
    // Recovery retry with cache bypassed (fixes corrupted IndexedDB or strict iframe storage blocking)
    const worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath,
      corePath,
      langPath,
      cacheMethod: 'none',
      workerBlobURL: false,
      gzip: true,
      logger,
    });
    return { worker, blobWorkerUrl };
  }
}

function isKnownEnglishWord(word: string): boolean {
  const w = word.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, '');
  if (!w || w.length < 2) return false;
  if (LEXICON[w] || IRREGULAR_FORMS[w]) return true;
  if (w.endsWith("'s") && (LEXICON[w.slice(0, -2)] || IRREGULAR_FORMS[w.slice(0, -2)])) {
    return true;
  }
  if (w.endsWith('s') && w.length > 3 && LEXICON[w.slice(0, -1)]) return true;
  if (w.endsWith('ed') && w.length > 4 && (LEXICON[w.slice(0, -2)] || LEXICON[w.slice(0, -1)])) {
    return true;
  }
  if (w.endsWith('ing') && w.length > 5 && (LEXICON[w.slice(0, -3)] || LEXICON[w.slice(0, -3) + 'e'])) {
    return true;
  }
  return false;
}

function scoreOCRReadability(cleanedText: string, confidence: number): {
  score: number;
  dictRatio: number;
  wordCount: number;
} {
  const tokens = cleanedText.match(/[A-Za-z']{2,}/g) || [];
  const wordCount = tokens.length;
  if (wordCount === 0) {
    return { score: 0, dictRatio: 0, wordCount: 0 };
  }
  let dictHits = 0;
  for (const tok of tokens) {
    if (isKnownEnglishWord(tok)) dictHits++;
  }
  const dictRatio = dictHits / wordCount;
  // Reward genuine English dictionary words + confidence + meaningful text length
  const lenFactor = Math.min(1, wordCount / 8);
  const score = (confidence * 0.55 + dictRatio * 100 * 0.45) * (0.45 + 0.55 * lenFactor);
  return { score, dictRatio, wordCount };
}

export async function runOfflineOCR(
  imageDataUrl: string,
  onProgress?: (progress: number, statusLabel: string) => void,
  options: RunOCROptions = {}
): Promise<{ text: string; confidence: number }> {
  onProgress?.(5, 'ऑफ़लाइन OCR इंजन शुरू हो रहा है...');
  const { worker, blobWorkerUrl } = await createConfiguredWorker(onProgress);

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: options.singleBlock ? PSM.SINGLE_BLOCK : PSM.AUTO,
      preserve_interword_spaces: '0',
      user_defined_dpi: '300',
    });
    const result = await worker.recognize(imageDataUrl);
    onProgress?.(100, 'पहचान पूरी हुई!');
    return {
      text: cleanOCRText(result.data.text || ''),
      confidence: Math.round(result.data.confidence || 0),
    };
  } finally {
    await worker.terminate();
    if (blobWorkerUrl) {
      URL.revokeObjectURL(blobWorkerUrl);
    }
  }
}

/**
 * Multi-pass smart offline OCR:
 * Tries soft sharpened grayscale first (best for both book photos and website screenshots),
 * and automatically falls back to shadow-removal, dark-mode invert, or single-block layout
 * if the initial pass has low English readability — reusing a single worker for speed.
 */
export async function runSmartOfflineOCR(
  imageSrc: string,
  options: {
    rotationDeg?: 0 | 90 | 180 | 270;
    mode?: PreprocessMode;
    crop?: CropRegion;
    signal?: AbortSignal;
  } = {},
  onProgress?: (progress: number, statusLabel: string) => void
): Promise<SmartOCRResult> {
  const { rotationDeg = 0, mode = 'auto', crop, signal } = options;
  throwIfAborted(signal);
  onProgress?.(5, 'फ़ोटो साफ़ और तेज़ किया जा रहा है...');

  const isAuto = mode === 'auto';
  const darkDetected = isAuto ? await isImagePredominantlyDark(imageSrc, crop) : false;
  throwIfAborted(signal);

  const firstMode: Exclude<PreprocessMode, 'auto'> = isAuto
    ? darkDetected
      ? 'invert'
      : 'grayscale'
    : mode;

  const firstImg = await preprocessImageForOCR(imageSrc, {
    rotationDeg,
    mode: firstMode,
    crop,
  });
  throwIfAborted(signal);

  onProgress?.(10, 'ऑफ़लाइन OCR इंजन शुरू हो रहा है...');
  const { worker, blobWorkerUrl } = await createConfiguredWorker(onProgress);
  const onAbort = () => {
    void worker.terminate();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const runPass = async (
    imgUrl: string,
    psm: PSM,
    passMode: Exclude<PreprocessMode, 'auto'>
  ): Promise<SmartOCRResult & { score: number; wordCount: number }> => {
    await worker.setParameters({
      tessedit_pageseg_mode: psm,
      preserve_interword_spaces: '0',
      user_defined_dpi: '300',
    });
    const res = await worker.recognize(imgUrl);
    const cleaned = cleanOCRText(res.data.text || '');
    const confidence = Math.round(res.data.confidence || 0);
    const metrics = scoreOCRReadability(cleaned, confidence);
    return {
      text: cleaned,
      confidence,
      dictRatio: metrics.dictRatio,
      usedMode: passMode,
      score: metrics.score,
      wordCount: metrics.wordCount,
    };
  };

  try {
    const initialPsm = crop ? PSM.SINGLE_BLOCK : PSM.AUTO;
    let best = await runPass(firstImg, initialPsm, firstMode);

    // If initial pass isn't already crisp & rich in real English words, try complementary passes
    const needsRetry =
      best.wordCount < 3 || best.confidence < 78 || best.dictRatio < 0.55;

    if (needsRetry) {
      const retryQueue: Array<{
        mode: Exclude<PreprocessMode, 'auto'>;
        psm: PSM;
        label: string;
      }> = [];

      if (isAuto) {
        retryQueue.push({
          mode: 'adaptive',
          psm: crop ? PSM.AUTO : PSM.SINGLE_BLOCK,
          label: 'शैडो हटाकर दोबारा जांच हो रही है...',
        });
        if (!darkDetected) {
          retryQueue.push({
            mode: 'invert',
            psm: PSM.SINGLE_BLOCK,
            label: 'डार्क बैकग्राउंड जांच हो रही है...',
          });
        } else {
          retryQueue.push({
            mode: 'grayscale',
            psm: PSM.SINGLE_BLOCK,
            label: 'हल्के ग्रे मोड से जांच हो रही है...',
          });
        }
      } else {
        retryQueue.push({
          mode: firstMode,
          psm: initialPsm === PSM.AUTO ? PSM.SINGLE_BLOCK : PSM.AUTO,
          label: 'बेहतर लेआउट से दोबारा पढ़ा जा रहा है...',
        });
        if (firstMode !== 'grayscale') {
          retryQueue.push({
            mode: 'grayscale',
            psm: PSM.SINGLE_BLOCK,
            label: 'साफ़ ग्रे फ़िल्टर से जांच हो रही है...',
          });
        }
      }

      for (const attempt of retryQueue) {
        onProgress?.(60, attempt.label);
        const processed = await preprocessImageForOCR(imageSrc, {
          rotationDeg,
          mode: attempt.mode,
          crop,
        });
        const candidate = await runPass(processed, attempt.psm, attempt.mode);
        if (candidate.score > best.score) {
          best = candidate;
        }
        if (best.confidence >= 82 && best.dictRatio >= 0.65 && best.wordCount >= 4) {
          break;
        }
      }
    }

    onProgress?.(100, 'पहचान पूरी हुई!');
    return {
      text: best.text,
      confidence: best.confidence,
      dictRatio: best.dictRatio,
      usedMode: best.usedMode,
    };
  } catch (err) {
    if (signal?.aborted) throw new OCRCancelledError();
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await worker.terminate().catch(() => {});
    if (blobWorkerUrl) {
      URL.revokeObjectURL(blobWorkerUrl);
    }
  }
}

function repairTokenWithLexicon(token: string): string {
  // Handle stray pipe glyphs '|' smartly instead of turning all pipes into 'I'
  let fixed = token;
  if (fixed.includes('|')) {
    fixed = fixed
      .replace(/([a-z])\|([a-z])/g, '$1l$2')
      .replace(/([a-z])\|/g, '$1l')
      .replace(/\|([a-z]{1,})/g, (_, rest: string) => {
        const lCand = `l${rest.toLowerCase()}`;
        const iCand = `i${rest.toLowerCase()}`;
        if (LEXICON[lCand] || IRREGULAR_FORMS[lCand]) return `l${rest}`;
        if (LEXICON[iCand] || IRREGULAR_FORMS[iCand]) return `I${rest}`;
        return `l${rest}`;
      })
      .replace(/^\|$/g, 'I')
      .replace(/\|/g, 'l');
  }

  // Fix digits accidentally misread inside alphabetic words (0 -> o, 1 -> l, 5 -> s)
  const twoCharFix: Record<string, string> = {
    '0f': 'of', '0F': 'OF', '0n': 'on', '0N': 'ON', '0r': 'or', '0R': 'OR',
    '1n': 'in', '1N': 'In', '1s': 'is', '1S': 'Is', '1t': 'it', '1T': 'It', '1f': 'if', '1F': 'If',
  };
  if (twoCharFix[fixed]) {
    fixed = twoCharFix[fixed];
  } else if (/[A-Za-z]/.test(fixed) && /[015]/.test(fixed)) {
    const letterCount = (fixed.match(/[A-Za-z]/g) || []).length;
    if (letterCount >= 2 && !/^\d+(st|nd|rd|th|s)$/i.test(fixed)) {
      fixed = fixed.replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's');
    }
  }

  const lower = fixed.toLowerCase();
  if (lower.length < 3 || LEXICON[lower] || IRREGULAR_FORMS[lower]) {
    return fixed;
  }

  // Safe dictionary-verified OCR repairs (try each occurrence separately AND global so "rnorning" -> "morning")
  const repairs: string[] = [];
  const addSingleAndGlobal = (from: string, to: string) => {
    let idx = fixed.indexOf(from);
    while (idx !== -1) {
      repairs.push(fixed.slice(0, idx) + to + fixed.slice(idx + from.length));
      idx = fixed.indexOf(from, idx + 1);
    }
    const all = fixed.split(from).join(to);
    if (all !== fixed) repairs.push(all);
  };
  if (fixed.includes('rn')) addSingleAndGlobal('rn', 'm');
  if (fixed.includes('vv')) addSingleAndGlobal('vv', 'w');
  if (fixed.includes('cl')) addSingleAndGlobal('cl', 'd');
  if (fixed.includes('RN')) addSingleAndGlobal('RN', 'M');
  if (fixed.startsWith('I') && fixed.length >= 3 && fixed[1] === fixed[1].toLowerCase()) {
    repairs.push(`l${fixed.slice(1)}`);
  }

  for (const cand of repairs) {
    const cLow = cand.toLowerCase();
    if (LEXICON[cLow] || IRREGULAR_FORMS[cLow]) {
      return cand;
    }
  }

  return fixed;
}

export function cleanOCRText(rawText: string): string {
  if (!rawText) return '';

  const text = rawText
    .replace(/\r\n/g, '\n')
    // Normalize smart quotes & dashes
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[—–]/g, '-')
    // Remove common border/illustration OCR noise
    .replace(/[_~^*•©®™<>\\[\]{}]+/g, ' ')
    // Fix dotted letter glitches like w.a.t.e.r -> water
    .replace(/\b(?:[A-Za-z]\.){2,}[A-Za-z]\b/g, (m) => m.replace(/\./g, ''));

  // Repair OCR glyph slips and merge spaced-out letters while keeping every physical line break
  const lines = text.split('\n').map((line) => {
    const repaired = line
      .split(/(\s+)/)
      .map((part) => {
        if (!part || /^\s+$/.test(part)) return part;
        const m = part.match(/^([^A-Za-z0-9|']*)([A-Za-z0-9|'-]+)([^A-Za-z0-9|']*)$/);
        if (!m) return part;
        return `${m[1]}${repairTokenWithLexicon(m[2])}${m[3]}`;
      })
      .join('');

    // Merge single-space-separated OCR letters ("t h e   q u i c k" -> "the quick") while preserving 2+ space word gaps
    const merged = repaired
      .replace(/\b([A-Za-z](?: [A-Za-z])+)\b/g, (match) => {
        const parts = match.trim().split(' ');
        if (parts.length === 2 && parts.every((p) => p === 'I' || p.toLowerCase() === 'a')) {
          return match;
        }
        return parts.join('');
      })
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if (!merged) return '';
    if (!/[A-Za-z0-9]/.test(merged)) return '';
    // Drop isolated 1-2 char non-word noise, keeping real short words ("He", "Go", "No", "Oh", "I", "a", numbers)
    if (merged.length <= 2 && !/^(?:[A-Za-z]{2}|I|a|A|\d+\.?)$/.test(merged)) return '';
    return merged;
  });

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function splitIntoReadableLines(rawText: string): string[] {
  const cleaned = cleanOCRText(rawText);
  if (!cleaned) return [];

  return cleaned
    .split(/\n+/)
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter((l) => l.length >= 1);
}

export function splitIntoParagraphs(rawText: string): string[] {
  const cleaned = cleanOCRText(rawText);
  if (!cleaned) return [];

  const blocks = cleaned.split(/\n\s*\n/);
  const paragraphs = blocks
    .map((block) =>
      block
        .split(/\n/)
        .map((l) => l.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
    )
    .filter((p) => p.length >= 1);

  if (paragraphs.length > 0) {
    return paragraphs;
  }

  return [cleaned];
}

export function cleanMultilingualOCRText(rawText: string): string {
  if (!rawText) return '';
  let text = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[_~^*©®™<>\\[\]{}]+/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Remove spurious ASCII spaces between CJK characters (no regex lookbehind)
  const cjkRange = '[\u3000-\u30FF\u4E00-\u9FFF\uFF00-\uFFEF]';
  const cjkGapRe = new RegExp(`(${cjkRange})[ \\t]+(${cjkRange})`, 'g');
  let prev = '';
  while (prev !== text) {
    prev = text;
    text = text.replace(cjkGapRe, '$1$2');
  }
  // Remove stray spaces between CJK characters and common sentence punctuation
  text = text
    .replace(new RegExp(`(${cjkRange})[ \\t]+([!?.,:;'"“”‘’])`, 'g'), '$1$2')
    .replace(new RegExp(`([“‘"'])[ \\t]+(${cjkRange})`, 'g'), '$1$2')
    .replace(new RegExp(`([!?.,:;'"”’])[ \\t]+(${cjkRange})`, 'g'), '$1$2');

  return text.trim();
}

export function splitIntoParagraphsForSource(rawText: string, sourceLang: import('./languages').SourceLangCode): string[] {
  if (sourceLang === 'en') return splitIntoParagraphs(rawText);
  const cleaned = cleanMultilingualOCRText(rawText);
  if (!cleaned) return [];
  const blocks = cleaned.split(/\n\s*\n/);
  const paragraphs = blocks
    .map((b) =>
      b
        .split(/\n/)
        .map((l) => l.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
    )
    .filter((p) => p.length >= 1);
  return paragraphs.length > 0 ? paragraphs : [cleaned];
}

export function splitIntoReadableLinesForSource(rawText: string, sourceLang: import('./languages').SourceLangCode): string[] {
  if (sourceLang === 'en') return splitIntoReadableLines(rawText);
  const cleaned = cleanMultilingualOCRText(rawText);
  if (!cleaned) return [];
  return cleaned
    .split(/\n+/)
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter((l) => l.length >= 1);
}

export interface AutoDetectOCRResult extends SmartOCRResult {
  detectedLang: import('./languages').SourceLangCode;
  detectionConfidence: 'high' | 'medium' | 'low';
  offlineFallbackUsed?: boolean;
  needsManualLangChoice?: boolean;
  noticeHi?: string;
}

const FAST_TESSDATA_BASE_URL = 'https://tessdata.projectnaptha.com/4.0.0_fast';
const OSD_FALLBACK_URL =
  'https://cdn.jsdelivr.net/npm/@tesseract.js-data/osd/4.0.0/osd.traineddata.gz';
const LEGACY_CORE_CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0';
const TESSDATA_CACHE_NAME = 'padhoguide-tessdata-v1';

const KNOWN_FAST_PACK_BYTES: Record<string, number> = {
  osd: 4320130,
  san: 5714903,
  hin: 922758,
  mar: 1013450,
  nep: 536654,
  guj: 744232,
  ben: 551932,
  asm: 1479972,
  pan: 337475,
  ori: 1071298,
  tam: 1348402,
  tel: 1259167,
  kan: 1925512,
  mal: 2193284,
  urd: 1034754,
};

function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function mapOsdScriptToFamily(scriptName: string): import('./languages').ScriptFamily | null {
  const s = (scriptName || '').toLowerCase().trim();
  if (!s) return null;
  if (s.includes('devanagari')) return 'devanagari';
  if (s.includes('bengali')) return 'bengali';
  if (s.includes('gurmukhi') || s.includes('punjabi')) return 'gurmukhi';
  if (s.includes('gujarati')) return 'gujarati';
  if (s.includes('oriya') || s.includes('odia')) return 'odia';
  if (s.includes('tamil')) return 'tamil';
  if (s.includes('telugu')) return 'telugu';
  if (s.includes('kannada')) return 'kannada';
  if (s.includes('malayalam')) return 'malayalam';
  if (s.includes('arabic')) return 'arabic';
  if (s.includes('latin')) return 'latin';
  return null;
}

function getUnsupportedOsdScriptLabel(scriptName: string): string | null {
  const s = (scriptName || '').toLowerCase().trim();
  if (s.includes('han') || s.includes('chinese')) return 'चीनी (Chinese)';
  if (s.includes('japanese') || s.includes('hiragana') || s.includes('katakana')) return 'जापानी (Japanese)';
  if (s.includes('hangul') || s.includes('korean')) return 'कोरियाई (Korean)';
  if (s.includes('thai')) return 'थाई (Thai)';
  if (s.includes('cyrillic')) return 'रूसी / सिरिलिक (Cyrillic)';
  if (s.includes('greek')) return 'ग्रीक (Greek)';
  if (s.includes('hebrew')) return 'हिब्रू (Hebrew)';
  if (s.includes('armenian')) return 'आर्मेनियाई (Armenian)';
  if (s.includes('georgian')) return 'जॉर्जियाई (Georgian)';
  if (s.includes('ethiopic')) return 'अम्हारिक (Ethiopic)';
  if (s.includes('myanmar')) return 'बर्मी (Myanmar)';
  if (s.includes('khmer')) return 'खमेर (Khmer)';
  if (s.includes('lao')) return 'लाओ (Lao)';
  if (s.includes('sinhala')) return 'सिंहली (Sinhala)';
  if (s.includes('tibetan')) return 'तिब्बती (Tibetan)';
  return null;
}

function getFastPackUrls(tesseractLang: string): string[] {
  const primary = `${FAST_TESSDATA_BASE_URL}/${tesseractLang}.traineddata.gz`;
  if (tesseractLang === 'osd') {
    return [primary, OSD_FALLBACK_URL];
  }
  return [primary];
}

/**
 * Fetches a fast gzipped `.traineddata.gz` pack with permanent CacheStorage caching,
 * real streaming byte progress (MB & %), idle stall protection, and instant AbortSignal cancellation.
 */
async function fetchTessdataWithProgress(
  tesseractLang: string,
  progressLabel: string,
  progressStart: number,
  progressEnd: number,
  onProgress?: (progress: number, statusLabel: string) => void,
  signal?: AbortSignal
): Promise<Uint8Array> {
  throwIfAborted(signal);
  const urls = getFastPackUrls(tesseractLang);
  const cacheKeyUrl = urls[0];

  // 1) Instant hit from permanent browser CacheStorage
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(TESSDATA_CACHE_NAME);
      const cached = await cache.match(cacheKeyUrl);
      if (cached) {
        const buf = await cached.arrayBuffer();
        if (buf.byteLength > 1000) {
          onProgress?.(progressEnd, `${progressLabel} (फ़ोन से तुरंत लोड हुआ)`);
          return new Uint8Array(buf);
        }
      }
    } catch {
      // CacheStorage unavailable in restricted contexts — proceed to network
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('इंटरनेट बंद है और यह भाषा पैक फ़ोन में सेव नहीं है।');
  }

  let lastError: Error | null = null;
  for (const url of urls) {
    throwIfAborted(signal);
    const localController = new AbortController();
    let stalled = false;
    let idleTimer: number | null = null;

    const resetIdleTimer = () => {
      if (idleTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(idleTimer);
      }
      if (typeof window !== 'undefined') {
        idleTimer = window.setTimeout(() => {
          stalled = true;
          localController.abort();
        }, 20000);
      }
    };

    const onExternalAbort = () => localController.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      resetIdleTimer();
      onProgress?.(progressStart, `${progressLabel}...`);
      const res = await fetch(url, { signal: localController.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const headerLen = Number(res.headers.get('content-length') || 0);
      const expectedTotal = headerLen > 0 ? headerLen : KNOWN_FAST_PACK_BYTES[tesseractLang] || 0;

      let bytes: Uint8Array;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let loaded = 0;
        let lastUiUpdate = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            loaded += value.byteLength;
            resetIdleTimer();

            const now = Date.now();
            if (now - lastUiUpdate > 120) {
              lastUiUpdate = now;
              const sizeMismatch = expectedTotal > 0 && loaded > expectedTotal * 1.05;
              const frac =
                expectedTotal > 0 && !sizeMismatch ? Math.min(0.99, loaded / expectedTotal) : 0.45;
              const barPct = Math.round(progressStart + (progressEnd - progressStart) * frac);
              const sizeLabel =
                expectedTotal > 0 && !sizeMismatch
                  ? `${formatMB(loaded)} / ${formatMB(expectedTotal)}`
                  : formatMB(loaded);
              onProgress?.(barPct, `${progressLabel}: ${sizeLabel}`);
            }
          }
        }

        bytes = new Uint8Array(loaded);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        const buf = await res.arrayBuffer();
        bytes = new Uint8Array(buf);
      }

      if (bytes.byteLength < 1000) {
        throw new Error('Incomplete language pack');
      }

      // Persist permanently for instant offline reuse next time
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(TESSDATA_CACHE_NAME);
          await cache.put(
            cacheKeyUrl,
            new Response(bytes.slice(), {
              status: 200,
              headers: { 'Content-Type': 'application/gzip' },
            })
          );
        } catch {
          // ignore quota errors
        }
      }

      onProgress?.(progressEnd, `${progressLabel} तैयार!`);
      return bytes;
    } catch (err) {
      if (signal?.aborted) {
        throw new OCRCancelledError();
      }
      lastError = stalled
        ? new Error('इंटरनेट बहुत धीमा है — डाउनलोड रुक गया।')
        : err instanceof Error
          ? err
          : new Error('Download failed');
    } finally {
      if (idleTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(idleTimer);
      }
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw lastError || new Error('Language pack download failed');
}

async function createRemoteLangWorker(
  tesseractLang: string,
  opts: {
    oem?: OEM;
    legacyCore?: boolean;
    progressLabel: string;
    progressStart: number;
    progressEnd: number;
    onProgress?: (progress: number, statusLabel: string) => void;
    signal?: AbortSignal;
    recognizeBasePct?: number;
  }
) {
  const {
    oem = OEM.LSTM_ONLY,
    legacyCore = false,
    progressLabel,
    progressStart,
    progressEnd,
    onProgress,
    signal,
    recognizeBasePct = 50,
  } = opts;

  const packBytes = await fetchTessdataWithProgress(
    tesseractLang,
    progressLabel,
    progressStart,
    progressEnd,
    onProgress,
    signal
  );
  throwIfAborted(signal);

  const baseHref =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : window.location.href;
  const embeddedBundle =
    typeof window !== 'undefined' ? window.__OFFLINE_OCR_BUNDLE__ : undefined;

  const langBlobUrl = URL.createObjectURL(
    new Blob([packBytes.slice()], { type: 'application/gzip' })
  );
  const workerScriptUrl = new URL('ocr/worker.min.js', baseHref).href;
  const corePath = legacyCore
    ? LEGACY_CORE_CDN_URL
    : embeddedBundle
      ? 'https://offline.local/core'
      : new URL('ocr/core', baseHref).href;
  const langFileName = `${tesseractLang}.traineddata.gz`;

  // 3-layer fetch shim: CacheStorage (permanent) -> zero-copy Blob URL -> direct fast CDN URL
  const cacheKeyUrl = getFastPackUrls(tesseractLang)[0];
  const fetchShim = `(function(){
    var targetFile = ${JSON.stringify(langFileName)};
    var langBlob = ${JSON.stringify(langBlobUrl)};
    var cacheName = ${JSON.stringify(TESSDATA_CACHE_NAME)};
    var cacheUrl = ${JSON.stringify(cacheKeyUrl)};
    var origFetch = self.fetch ? self.fetch.bind(self) : null;
    self.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.indexOf(targetFile) !== -1 && origFetch) {
        var tryBlob = function() {
          return origFetch(langBlob).catch(function() { return origFetch(cacheUrl); });
        };
        if (typeof self.caches !== 'undefined') {
          return self.caches.open(cacheName)
            .then(function(c) { return c.match(cacheUrl); })
            .then(function(r) { return r || tryBlob(); })
            .catch(tryBlob);
        }
        return tryBlob();
      }
      if (origFetch) return origFetch(input, init);
      return Promise.reject(new Error('Fetch unavailable'));
    };
  })();`;

  const workerParts: BlobPart[] =
    embeddedBundle && !legacyCore
      ? [fetchShim, '\n', embeddedBundle.coreCode, '\n', embeddedBundle.workerCode]
      : [fetchShim, '\nimportScripts(', JSON.stringify(workerScriptUrl), ');'];

  const blobWorkerUrl = URL.createObjectURL(
    new Blob(workerParts, { type: 'application/javascript' })
  );

  let workerError: unknown = null;
  let initTimer: number | null = null;
  try {
    if (legacyCore) {
      onProgress?.(progressEnd, 'ऑटो लिपि पहचान इंजन तैयार हो रहा है...');
    }
    const initTimeoutMs = legacyCore ? 28000 : 18000;
    const workerPromise = createWorker(tesseractLang, oem, {
      workerPath: blobWorkerUrl,
      corePath,
      langPath: 'https://padhoguide.local/lang',
      cacheMethod: 'none',
      workerBlobURL: false,
      gzip: true,
      legacyCore,
      legacyLang: legacyCore,
      errorHandler: (err) => {
        workerError = err;
      },
      logger: (msg: { status?: string; progress?: number }) => {
        if (msg.status === 'recognizing text') {
          const span = 96 - recognizeBasePct;
          const pct = Math.min(96, Math.round(recognizeBasePct + (msg.progress || 0) * span));
          onProgress?.(pct, `फ़ोटो पढ़ी जा रही है... ${pct}%`);
        }
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      if (typeof window !== 'undefined') {
        initTimer = window.setTimeout(
          () => reject(new Error('OCR इंजन शुरू होने में बहुत समय लग रहा है।')),
          initTimeoutMs
        );
      }
    });
    const worker = await Promise.race([workerPromise, timeoutPromise]);
    if (initTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(initTimer);
      initTimer = null;
    }

    if (signal?.aborted) {
      await worker.terminate().catch(() => {});
      throw new OCRCancelledError();
    }
    if (workerError) {
      await worker.terminate().catch(() => {});
      throw new Error(String(workerError));
    }

    const cleanup = async () => {
      await worker.terminate().catch(() => {});
      URL.revokeObjectURL(blobWorkerUrl);
      URL.revokeObjectURL(langBlobUrl);
    };

    return { worker, cleanup };
  } catch (err) {
    if (initTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(initTimer);
    }
    URL.revokeObjectURL(blobWorkerUrl);
    URL.revokeObjectURL(langBlobUrl);
    if (signal?.aborted) throw new OCRCancelledError();
    throw err;
  }
}

function defaultLangForScript(
  family: import('./languages').ScriptFamily
): import('./languages').SourceLangCode {
  switch (family) {
    case 'devanagari':
      return 'hi';
    case 'bengali':
      return 'bn';
    case 'gurmukhi':
      return 'pa';
    case 'gujarati':
      return 'gu';
    case 'odia':
      return 'or';
    case 'tamil':
      return 'ta';
    case 'telugu':
      return 'te';
    case 'kannada':
      return 'kn';
    case 'malayalam':
      return 'ml';
    case 'arabic':
      return 'ur';
    default:
      return 'en';
  }
}

/**
 * Smart multi-language OCR with fast gzipped packs (`4.0.0_fast`), working legacy OSD
 * auto-detection, live MB progress, permanent CacheStorage reuse, and instant cancel support.
 */
export async function runSmartMultilingualOCR(
  imageSrc: string,
  sourceSelection: import('./languages').SourceLangSelection,
  onProgress?: (progress: number, statusLabel: string) => void,
  options: {
    rotationDeg?: 0 | 90 | 180 | 270;
    mode?: PreprocessMode;
    crop?: CropRegion;
    signal?: AbortSignal;
  } = {}
): Promise<AutoDetectOCRResult> {
  const { getSourceLanguage } = await import('./languages');
  const {
    detectLanguageFromText,
    detectLanguageOnline,
    getTesseractLangForScript,
    isScriptCompatibleWithLang,
  } = await import('./sourceDetect');

  const { rotationDeg = 0, crop, mode: requestedMode = 'auto', signal } = options;
  throwIfAborted(signal);

  const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;
  // Monotonic progress guard so multi-pass retries never jump the progress bar backwards
  let highWaterPct = 0;
  const reportProgress = (pct: number, label: string) => {
    const safePct = Math.max(highWaterPct, Math.min(100, pct));
    highWaterPct = safePct;
    onProgress?.(safePct, label);
  };

  // Fast path: explicit English -> 100% offline bundled engine
  if (sourceSelection === 'en') {
    const res = await runSmartOfflineOCR(
      imageSrc,
      { rotationDeg, mode: requestedMode, crop, signal },
      reportProgress
    );
    return {
      ...res,
      detectedLang: 'en',
      detectionConfidence: 'high',
    };
  }

  const [darkDetected, coloredInkDetected] =
    requestedMode === 'auto'
      ? await Promise.all([
          isImagePredominantlyDark(imageSrc, crop),
          isColoredInkOnBrightPaper(imageSrc, crop),
        ])
      : [false, false];
  throwIfAborted(signal);
  const activeMode: Exclude<PreprocessMode, 'auto'> =
    requestedMode === 'auto'
      ? darkDetected
        ? 'invert'
        : coloredInkDetected
          ? 'original'
          : 'grayscale'
      : requestedMode;

  reportProgress(4, 'फ़ोटो साफ़ की जा रही है...');
  const processed = await preprocessImageForOCR(imageSrc, {
    rotationDeg,
    mode: activeMode,
    crop,
  });
  throwIfAborted(signal);

  // Explicit non-English language selected (skips OSD completely — fastest path!)
  if (sourceSelection !== 'auto') {
    const srcInfo = getSourceLanguage(sourceSelection);
    let cleanupFn: (() => Promise<void>) | null = null;
    try {
      const { worker, cleanup } = await createRemoteLangWorker(srcInfo.tesseractLang, {
        oem: OEM.LSTM_ONLY,
        legacyCore: false,
        progressLabel: `${srcInfo.labelHi} OCR पैक`,
        progressStart: 8,
        progressEnd: 46,
        recognizeBasePct: 48,
        onProgress: reportProgress,
        signal,
      });
      cleanupFn = cleanup;
      const onAbort = () => {
        void cleanup();
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        await worker.setParameters({
          tessedit_pageseg_mode: crop ? PSM.SINGLE_BLOCK : PSM.AUTO,
          user_defined_dpi: '300',
        });
        const ocr = await worker.recognize(processed);
        throwIfAborted(signal);
        let cleaned = cleanMultilingualOCRText(ocr.data.text || '');
        let conf = Math.round(ocr.data.confidence || 0);
        let usedMode: Exclude<PreprocessMode, 'auto'> = activeMode;

        // Colored text on bright paper reads sharper in original color (skip if already tried first)
        if ((!cleaned || conf < 89) && requestedMode === 'auto' && activeMode !== 'original') {
          reportProgress(82, 'बेहतर स्पष्टता के लिए कलर जांच...');
          const colorImg = await preprocessImageForOCR(imageSrc, {
            rotationDeg,
            mode: 'original',
            crop,
          });
          throwIfAborted(signal);
          const colorOcr = await worker.recognize(colorImg);
          const colorCleaned = cleanMultilingualOCRText(colorOcr.data.text || '');
          const colorConf = Math.round(colorOcr.data.confidence || 0);
          if (colorCleaned.length >= 2 && colorConf >= conf) {
            cleaned = colorCleaned;
            conf = colorConf;
            usedMode = 'original';
          }
        }

        onProgress?.(100, 'पहचान पूरी हुई!');
        return {
          text: cleaned,
          confidence: conf,
          dictRatio: conf >= 70 ? 0.8 : 0.5,
          usedMode,
          detectedLang: sourceSelection,
          detectionConfidence: 'high',
        };
      } finally {
        signal?.removeEventListener('abort', onAbort);
        await cleanupFn();
        cleanupFn = null;
      }
    } catch (err) {
      if (cleanupFn) await cleanupFn();
      if (isOCRCancelledError(err) || signal?.aborted) {
        throw new OCRCancelledError();
      }
      if (!isOnlineNow) {
        const fallback = await runSmartOfflineOCR(
          imageSrc,
          { rotationDeg, mode: requestedMode, crop, signal },
          onProgress
        );
        return {
          ...fallback,
          detectedLang: sourceSelection,
          detectionConfidence: 'low',
          offlineFallbackUsed: true,
          needsManualLangChoice: true,
          noticeHi: `इंटरनेट बंद है और ${srcInfo.labelHi} पैक फ़ोन में सेव नहीं है। पहली बार नेट चालू करके "${srcInfo.labelHi}" से स्कैन करें।`,
        };
      }
      throw new Error(
        `${srcInfo.labelHi} OCR पैक डाउनलोड नहीं हो पाया${err instanceof Error && err.message ? ` (${err.message})` : ''}।`
      );
    }
  }

  // AUTO-DETECT mode: Step 1 -> fast legacy OSD script detection (1400px preserves small book text!)
  let detectedFamily: import('./languages').ScriptFamily | null = null;
  let osdScriptConfidence = 0;
  let unsupportedOsdLabel: string | null = null;
  let osdErrorMsg = '';
  try {
    const osdImage = await preprocessImageForOCR(imageSrc, {
      rotationDeg,
      mode: activeMode,
      crop,
      maxEdge: 1400,
    });
    throwIfAborted(signal);
    const { worker: osdWorker, cleanup: osdCleanup } = await createRemoteLangWorker('osd', {
      oem: OEM.TESSERACT_ONLY,
      legacyCore: true,
      progressLabel: 'ऑटो भाषा पहचान पैक',
      progressStart: 6,
      progressEnd: 32,
      onProgress: reportProgress,
      signal,
    });
    const onOsdAbort = () => {
      void osdCleanup();
    };
    signal?.addEventListener('abort', onOsdAbort, { once: true });
    let detectTimer: number | null = null;
    try {
      reportProgress(34, 'फ़ोटो की लिपि पहचानी जा रही है...');
      const detectPromise = osdWorker.detect(osdImage);
      const detectTimeout = new Promise<never>((_, reject) => {
        if (typeof window !== 'undefined') {
          detectTimer = window.setTimeout(() => reject(new Error('लिपि पहचान समय-सीमा पार।')), 12000);
        }
      });
      const osdRes = await Promise.race([detectPromise, detectTimeout]);
      throwIfAborted(signal);
      if (osdRes?.data?.script) {
        const rawScript = String(osdRes.data.script);
        osdScriptConfidence = Number(osdRes.data.script_confidence || 0);
        detectedFamily = mapOsdScriptToFamily(rawScript);
        if (!detectedFamily) {
          unsupportedOsdLabel = getUnsupportedOsdScriptLabel(rawScript);
        }
      }
    } finally {
      if (detectTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(detectTimer);
      }
      signal?.removeEventListener('abort', onOsdAbort);
      await osdCleanup();
    }
  } catch (err) {
    if (isOCRCancelledError(err) || signal?.aborted) {
      throw new OCRCancelledError();
    }
    osdErrorMsg = err instanceof Error ? err.message : '';
    detectedFamily = null;
  }

  // Short-circuit immediately when OSD confidently identifies an unsupported world script
  // (avoids wasting seconds running offline English OCR and generating garbage Latin output)
  if (!detectedFamily && unsupportedOsdLabel && osdScriptConfidence >= 0.8) {
    onProgress?.(100, 'लिपि पहचानी गई');
    return {
      text: '',
      confidence: 0,
      dictRatio: 0,
      usedMode: activeMode,
      detectedLang: 'en',
      detectionConfidence: 'low',
      offlineFallbackUsed: true,
      needsManualLangChoice: true,
      noticeHi: `यह फ़ोटो ${unsupportedOsdLabel} लिपि की पहचानी गई है। अभी ऐप में केवल इंग्लिश और 14 भारतीय भाषाएँ उपलब्ध हैं।`,
    };
  }

  // Step 2 -> If OSD confidently detected a supported Indian script (Devanagari, Bengali, Urdu, Tamil, etc.)
  if (detectedFamily && detectedFamily !== 'latin') {
    const tessLang = getTesseractLangForScript(detectedFamily);
    const fallbackLang = defaultLangForScript(detectedFamily);
    const packLabels: Record<string, string> = {
      devanagari: 'देवनागरी OCR पैक',
      bengali: 'बांग्ला OCR पैक',
      gurmukhi: 'पंजाबी OCR पैक',
      gujarati: 'गुजराती OCR पैक',
      odia: 'ओडिया OCR पैक',
      tamil: 'तमिल OCR पैक',
      telugu: 'तेलुगु OCR पैक',
      kannada: 'कन्नड़ OCR पैक',
      malayalam: 'मलयालम OCR पैक',
      arabic: 'उर्दू OCR पैक',
    };
    const packLabel = packLabels[detectedFamily] || 'OCR पैक';

    let cleanupFn: (() => Promise<void>) | null = null;
    try {
      const { worker, cleanup } = await createRemoteLangWorker(tessLang, {
        oem: OEM.LSTM_ONLY,
        legacyCore: false,
        progressLabel: packLabel,
        progressStart: 38,
        progressEnd: 62,
        recognizeBasePct: 64,
        onProgress: reportProgress,
        signal,
      });
      cleanupFn = cleanup;
      const onAbort = () => {
        void cleanup();
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        await worker.setParameters({
          tessedit_pageseg_mode: crop ? PSM.SINGLE_BLOCK : PSM.AUTO,
          user_defined_dpi: '300',
        });
        const ocr = await worker.recognize(processed);
        throwIfAborted(signal);
        let cleaned = cleanMultilingualOCRText(ocr.data.text || '');
        let conf = Math.round(ocr.data.confidence || 0);
        let usedMode: Exclude<PreprocessMode, 'auto'> = activeMode;

        // Retry original color only if we haven't already started in original mode
        if ((!cleaned || conf < 89) && requestedMode === 'auto' && activeMode !== 'original') {
          reportProgress(84, 'बेहतर स्पष्टता के लिए कलर जांच...');
          const colorImg = await preprocessImageForOCR(imageSrc, {
            rotationDeg,
            mode: 'original',
            crop,
          });
          throwIfAborted(signal);
          const colorOcr = await worker.recognize(colorImg);
          const colorCleaned = cleanMultilingualOCRText(colorOcr.data.text || '');
          const colorConf = Math.round(colorOcr.data.confidence || 0);
          if (colorCleaned.length >= 2 && colorConf >= conf) {
            cleaned = colorCleaned;
            conf = colorConf;
            usedMode = 'original';
          }
        }

        const localDet = detectLanguageFromText(cleaned);
        let finalLang: import('./languages').SourceLangCode = localDet.lang || fallbackLang;
        let onlineConfirmed = false;

        if (
          isOnlineNow &&
          localDet.confidence !== 'high' &&
          (detectedFamily === 'devanagari' || detectedFamily === 'bengali')
        ) {
          // Confirm Devanagari (hi/mr/ne/sa) or Bengali/Assamese
          const onlineDet = await detectLanguageOnline(cleaned, signal);
          if (onlineDet && isScriptCompatibleWithLang(cleaned, onlineDet)) {
            finalLang = onlineDet;
            onlineConfirmed = true;
          }
        }

        // Native-pack refinement for shared Indian scripts (Devanagari hi->mr/ne/sa, Bengali bn->as)
        const refinedTessLang = getSourceLanguage(finalLang).tesseractLang;
        const shouldRefineNative =
          isOnlineNow &&
          refinedTessLang !== tessLang &&
          finalLang !== fallbackLang &&
          (localDet.confidence === 'high' || onlineConfirmed) &&
          (conf < 88 ||
            (finalLang === 'mr' && cleaned.includes('ळ')) ||
            (finalLang === 'as' && /[ৰৱ]/.test(cleaned)));

        if (shouldRefineNative) {
          signal?.removeEventListener('abort', onAbort);
          if (cleanupFn) {
            await cleanupFn();
            cleanupFn = null;
          }
          const nativeInfo = getSourceLanguage(finalLang);
          let nativeCleanup: (() => Promise<void>) | null = null;
          const onNativeAbort = () => {
            if (nativeCleanup) void nativeCleanup();
          };
          signal?.addEventListener('abort', onNativeAbort, { once: true });
          try {
            reportProgress(88, `${nativeInfo.labelHi} पैक से साफ़ पढ़ाई...`);
            const { worker: nativeWorker, cleanup: nClean } = await createRemoteLangWorker(
              refinedTessLang,
              {
                oem: OEM.LSTM_ONLY,
                legacyCore: false,
                progressLabel: `${nativeInfo.labelHi} OCR पैक`,
                progressStart: 88,
                progressEnd: 94,
                recognizeBasePct: 94,
                onProgress: reportProgress,
                signal,
              }
            );
            nativeCleanup = nClean;
            await nativeWorker.setParameters({
              tessedit_pageseg_mode: crop ? PSM.SINGLE_BLOCK : PSM.AUTO,
              user_defined_dpi: '300',
            });
            const refinedImg =
              usedMode === activeMode
                ? processed
                : await preprocessImageForOCR(imageSrc, {
                    rotationDeg,
                    mode: usedMode,
                    crop,
                  });
            throwIfAborted(signal);
            const refinedOcr = await nativeWorker.recognize(refinedImg);
            throwIfAborted(signal);
            const refinedCleaned = cleanMultilingualOCRText(refinedOcr.data.text || '');
            const refinedConf = Math.round(refinedOcr.data.confidence || 0);
            if (
              refinedCleaned.length >= Math.max(2, Math.floor(cleaned.length * 0.7)) &&
              refinedConf >= conf - 2
            ) {
              cleaned = refinedCleaned;
              conf = refinedConf;
            }
          } catch (refineErr) {
            if (isOCRCancelledError(refineErr) || signal?.aborted) {
              throw new OCRCancelledError();
            }
            // Keep first-pass result cleanly if native refinement pack cannot load
          } finally {
            signal?.removeEventListener('abort', onNativeAbort);
            if (nativeCleanup) {
              await nativeCleanup();
              nativeCleanup = null;
            }
          }
        }

        onProgress?.(100, 'पहचान पूरी हुई!');
        return {
          text: cleaned,
          confidence: conf,
          dictRatio: conf >= 65 ? 0.8 : 0.5,
          usedMode,
          detectedLang: finalLang,
          detectionConfidence: onlineConfirmed ? 'high' : localDet.confidence,
        };
      } finally {
        signal?.removeEventListener('abort', onAbort);
        if (cleanupFn) {
          await cleanupFn();
          cleanupFn = null;
        }
      }
    } catch (err) {
      if (cleanupFn) await cleanupFn();
      if (isOCRCancelledError(err) || signal?.aborted) {
        throw new OCRCancelledError();
      }
      throw new Error(
        `${packLabel} डाउनलोड नहीं हो पाया${err instanceof Error && err.message ? ` (${err.message})` : ''}। नीचे से सीधी भाषा चुनकर फिर कोशिश करें।`
      );
    }
  }

  // Step 3 -> OSD detected Latin OR OSD failed/was inconclusive: run fast offline English OCR
  reportProgress(40, 'अक्षर पढ़े जा रहे हैं...');
  const enRes = await runSmartOfflineOCR(
    imageSrc,
    { rotationDeg, mode: requestedMode, crop, signal },
    (pct, label) => {
      const scaled = Math.min(92, Math.max(40, Math.round(40 + pct * 0.5)));
      reportProgress(scaled, label);
    }
  );
  throwIfAborted(signal);

  const localDet = detectLanguageFromText(enRes.text);
  const osdLowConfidenceLatin =
    detectedFamily === 'latin' && osdScriptConfidence > 0 && osdScriptConfidence < 1.2;

  const confidentUnsupportedOsd =
    Boolean(unsupportedOsdLabel) &&
    (osdScriptConfidence >= 0.8 || (enRes.confidence < 65 && enRes.dictRatio < 0.35)) &&
    !(enRes.confidence >= 78 && enRes.dictRatio >= 0.6);

  // Never silently pretend Gujarati/Punjabi/Odia/foreign/illustrated text is English!
  const looksNonLatinGarbage =
    confidentUnsupportedOsd ||
    ((detectedFamily === null || osdLowConfidenceLatin) &&
      (enRes.text.trim().length < 6 || (enRes.confidence < 62 && enRes.dictRatio < 0.28))) ||
    (enRes.text.trim().length >= 2 && enRes.confidence < 52 && enRes.dictRatio < 0.22);

  if (looksNonLatinGarbage) {
    return {
      ...enRes,
      detectedLang: 'en',
      detectionConfidence: 'low',
      offlineFallbackUsed: true,
      needsManualLangChoice: true,
      noticeHi: confidentUnsupportedOsd && unsupportedOsdLabel
        ? `यह फ़ोटो ${unsupportedOsdLabel} लिपि की पहचानी गई है। अभी ऐप में केवल इंग्लिश और 14 भारतीय भाषाएँ उपलब्ध हैं।`
        : osdErrorMsg
          ? `ऑटो भाषा पहचान पैक लोड नहीं हो पाया (${osdErrorMsg})। ऊपर से भाषा चुनें — बिना इंतज़ार के सीधा तेज़ स्कैन होगा।`
          : 'फ़ोटो की लिपि साफ़ पहचान में नहीं आई (गुजराती / पंजाबी / ओडिया और चित्र वाली किताबों में ऊपर से सीधे अपनी भाषा चुनें)।',
    };
  }

  onProgress?.(100, 'पहचान पूरी हुई!');
  return {
    ...enRes,
    detectedLang: 'en',
    detectionConfidence: enRes.confidence >= 65 ? 'high' : 'medium',
  };
}
