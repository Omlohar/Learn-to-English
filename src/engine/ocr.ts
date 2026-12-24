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

      // Scale image so small book/website letters reach Tesseract's ~30-45px cap-height sweet spot
      const longest = Math.max(srcW, srcH);
      let scale = 1;
      if (longest < 1900) {
        scale = Math.min(2.6, 2100 / longest);
      } else if (longest > 2600) {
        scale = 2600 / longest;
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
  } = {},
  onProgress?: (progress: number, statusLabel: string) => void
): Promise<SmartOCRResult> {
  const { rotationDeg = 0, mode = 'auto', crop } = options;
  onProgress?.(5, 'फ़ोटो साफ़ और तेज़ किया जा रहा है...');

  const isAuto = mode === 'auto';
  const darkDetected = isAuto ? await isImagePredominantlyDark(imageSrc, crop) : false;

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

  onProgress?.(10, 'ऑफ़लाइन OCR इंजन शुरू हो रहा है...');
  const { worker, blobWorkerUrl } = await createConfiguredWorker(onProgress);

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
  } finally {
    await worker.terminate();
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
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/[_~^*©®™<>\\[\]{}]+/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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
  noticeHi?: string;
}

const REMOTE_TESSDATA_URL = 'https://tessdata.projectnaptha.com/4.0.0';

function mapOsdScriptToFamily(scriptName: string): import('./languages').ScriptFamily {
  const s = (scriptName || '').toLowerCase();
  if (s.includes('devanagari')) return 'devanagari';
  if (s.includes('arabic')) return 'arabic';
  if (s.includes('cyrillic')) return 'cyrillic';
  if (s.includes('japanese') || s.includes('hiragana') || s.includes('katakana')) return 'japanese';
  if (s.includes('han') || s.includes('chinese')) return 'han';
  if (s.includes('hangul') || s.includes('korean')) return 'korean';
  if (s.includes('thai')) return 'thai';
  return 'latin';
}

async function createRemoteLangWorker(
  tesseractLang: string,
  onProgress?: (progress: number, statusLabel: string) => void,
  progressLabel = 'भाषा OCR डेटा लोड हो रहा है...'
) {
  const baseHref =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : window.location.href;
  const embeddedBundle =
    typeof window !== 'undefined' ? window.__OFFLINE_OCR_BUNDLE__ : undefined;

  let blobWorkerUrl: string | null = null;
  let workerPath = new URL('ocr/worker.min.js', baseHref).href;
  let corePath = new URL('ocr/core', baseHref).href;

  if (embeddedBundle) {
    const workerBlob = new Blob(
      [embeddedBundle.coreCode, '\n', embeddedBundle.workerCode],
      { type: 'application/javascript' }
    );
    blobWorkerUrl = URL.createObjectURL(workerBlob);
    workerPath = blobWorkerUrl;
    corePath = 'https://offline.local/core';
  }

  const worker = await createWorker(tesseractLang, OEM.LSTM_ONLY, {
    workerPath,
    corePath,
    langPath: REMOTE_TESSDATA_URL,
    cacheMethod: 'write',
    workerBlobURL: false,
    gzip: false,
    logger: (msg: { status?: string; progress?: number }) => {
      if (msg.status === 'recognizing text') {
        const pct = Math.min(96, Math.max(30, Math.round((msg.progress || 0) * 100)));
        onProgress?.(pct, `फ़ोटो पढ़ी जा रही है... ${pct}%`);
      } else if (msg.status === 'loading language traineddata') {
        onProgress?.(18, progressLabel);
      }
    },
  });
  return { worker, blobWorkerUrl };
}

/**
 * Smart multi-language OCR with automatic script & language detection:
 * - If sourceSelection === 'en': runs the fast 100% offline bundled English OCR.
 * - If sourceSelection === 'auto':
 *   1) When online, probes script via Tesseract OSD (`osd.traineddata`, cached after first use).
 *   2) Runs matching script OCR (`eng` offline bundle for Latin, CDN-cached pack for Devanagari/Arabic/Cyrillic/CJK/Korean/Thai).
 *   3) Detects exact language from extracted text (+ optional online `sl=auto` confirmation).
 * - If sourceSelection is a specific non-English language: uses its Tesseract pack when online.
 */
export async function runSmartMultilingualOCR(
  imageSrc: string,
  sourceSelection: import('./languages').SourceLangSelection,
  onProgress?: (progress: number, statusLabel: string) => void,
  options: { rotationDeg?: 0 | 90 | 180 | 270; mode?: PreprocessMode; crop?: CropRegion } = {}
): Promise<AutoDetectOCRResult> {
  const { getSourceLanguage } = await import('./languages');
  const {
    detectLanguageFromText,
    detectLanguageOnline,
    getTesseractLangForScript,
  } = await import('./sourceDetect');

  const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;

  // Fast path: explicit English -> 100% offline bundled engine
  if (sourceSelection === 'en') {
    const res = await runSmartOfflineOCR(imageSrc, options, onProgress);
    return {
      ...res,
      detectedLang: 'en',
      detectionConfidence: 'high',
    };
  }

  // Offline guard for non-English / auto-detect
  if (!isOnlineNow) {
    const res = await runSmartOfflineOCR(imageSrc, options, onProgress);
    const localDet = detectLanguageFromText(res.text);
    return {
      ...res,
      detectedLang: sourceSelection === 'auto' ? localDet.lang : sourceSelection,
      detectionConfidence: sourceSelection === 'auto' ? localDet.confidence : 'medium',
      offlineFallbackUsed: true,
      noticeHi:
        'इंटरनेट बंद है — इसलिए फ़ोटो ऑफ़लाइन इंग्लिश OCR से स्कैन हुई। दूसरी भाषाओं की फ़ोटो के लिए पहली बार नेट चालू रखें।',
    };
  }

  const rotationDeg = options.rotationDeg ?? 0;
  const crop = options.crop;
  const requestedMode = options.mode ?? 'auto';
  const darkDetected =
    requestedMode === 'auto' ? await isImagePredominantlyDark(imageSrc, crop) : false;
  const activeMode: Exclude<PreprocessMode, 'auto'> =
    requestedMode === 'auto' ? (darkDetected ? 'invert' : 'grayscale') : requestedMode;

  onProgress?.(6, 'फ़ोटो साफ़ की जा रही है...');
  const processed = await preprocessImageForOCR(imageSrc, {
    rotationDeg,
    mode: activeMode,
    crop,
  });

  // Explicit non-English language selected
  if (sourceSelection !== 'auto') {
    const srcInfo = getSourceLanguage(sourceSelection);
    onProgress?.(12, `${srcInfo.labelHi} OCR पैक तैयार हो रहा है...`);
    let blobUrl: string | null = null;
    try {
      const { worker, blobWorkerUrl } = await createRemoteLangWorker(
        srcInfo.tesseractLang,
        onProgress,
        `${srcInfo.labelHi} OCR डेटा पहली बार डाउनलोड हो रहा है...`
      );
      blobUrl = blobWorkerUrl;
      try {
        await worker.setParameters({
          tessedit_pageseg_mode: crop ? PSM.SINGLE_BLOCK : PSM.AUTO,
          user_defined_dpi: '300',
        });
        const ocr = await worker.recognize(processed);
        const cleaned = cleanMultilingualOCRText(ocr.data.text || '');
        const conf = Math.round(ocr.data.confidence || 0);
        onProgress?.(100, 'पहचान पूरी हुई!');
        return {
          text: cleaned,
          confidence: conf,
          dictRatio: conf >= 70 ? 0.8 : 0.5,
          usedMode: activeMode,
          detectedLang: sourceSelection,
          detectionConfidence: 'high',
        };
      } finally {
        await worker.terminate();
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }
    } catch {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      const fallback = await runSmartOfflineOCR(imageSrc, options, onProgress);
      return {
        ...fallback,
        detectedLang: sourceSelection,
        detectionConfidence: 'low',
        offlineFallbackUsed: true,
        noticeHi: `${srcInfo.labelHi} OCR पैक डाउनलोड नहीं हो पाया। इंटरनेट जाँचें या टेक्स्ट पेस्ट करें।`,
      };
    }
  }

  // AUTO-DETECT mode: Step 1 -> detect script family via Tesseract OSD
  let detectedFamily: import('./languages').ScriptFamily = 'latin';
  let osdBlobUrl: string | null = null;
  try {
    onProgress?.(10, 'फ़ोटो की भाषा/लिपि अपने आप पहचानी जा रही है...');
    const { worker: osdWorker, blobWorkerUrl } = await createRemoteLangWorker(
      'osd',
      onProgress,
      'ऑटो भाषा पहचान पैक लोड हो रहा है...'
    );
    osdBlobUrl = blobWorkerUrl;
    try {
      const osdRes = await osdWorker.detect(processed);
      if (osdRes?.data?.script) {
        detectedFamily = mapOsdScriptToFamily(osdRes.data.script);
      }
    } finally {
      await osdWorker.terminate();
      if (osdBlobUrl) URL.revokeObjectURL(osdBlobUrl);
    }
  } catch {
    if (osdBlobUrl) URL.revokeObjectURL(osdBlobUrl);
    detectedFamily = 'latin';
  }

  // Step 2 -> If Latin, run fast bundled English OCR first (also handles es/fr/de/pt/it/tr/id/vi well for language ID!)
  if (detectedFamily === 'latin') {
    const enRes = await runSmartOfflineOCR(imageSrc, options, onProgress);
    const localDet = detectLanguageFromText(enRes.text);
    const onlineDet = await detectLanguageOnline(enRes.text);
    const finalLang = onlineDet || localDet.lang;

    // If a non-English Latin language with diacritics was detected, re-run with its native Tesseract pack for sharper accents
    if (finalLang !== 'en' && getSourceLanguage(finalLang).scriptFamily === 'latin') {
      const langInfo = getSourceLanguage(finalLang);
      let langBlobUrl: string | null = null;
      try {
        onProgress?.(55, `${langInfo.labelHi} भाषा पहचानी गई — साफ़ दोबारा स्कैन...`);
        const { worker, blobWorkerUrl } = await createRemoteLangWorker(
          langInfo.tesseractLang,
          onProgress,
          `${langInfo.labelHi} अक्षर पैक लोड हो रहा है...`
        );
        langBlobUrl = blobWorkerUrl;
        try {
          await worker.setParameters({
            tessedit_pageseg_mode: crop ? PSM.SINGLE_BLOCK : PSM.AUTO,
            user_defined_dpi: '300',
          });
          const refined = await worker.recognize(processed);
          const cleaned = cleanMultilingualOCRText(refined.data.text || '');
          if (cleaned.length >= Math.max(3, Math.floor(enRes.text.length * 0.6))) {
            onProgress?.(100, 'पहचान पूरी हुई!');
            return {
              text: cleaned,
              confidence: Math.round(refined.data.confidence || enRes.confidence),
              dictRatio: 0.85,
              usedMode: activeMode,
              detectedLang: finalLang,
              detectionConfidence: onlineDet ? 'high' : localDet.confidence,
            };
          }
        } finally {
          await worker.terminate();
          if (langBlobUrl) URL.revokeObjectURL(langBlobUrl);
        }
      } catch {
        if (langBlobUrl) URL.revokeObjectURL(langBlobUrl);
      }
    }

    return {
      ...enRes,
      detectedLang: finalLang,
      detectionConfidence: onlineDet ? 'high' : localDet.confidence,
    };
  }

  // Non-Latin script detected (Devanagari/Sanskrit, Arabic/Persian, Cyrillic/Russian, Chinese, Japanese, Korean, Thai)
  const tessLang = getTesseractLangForScript(detectedFamily);
  let scriptBlobUrl: string | null = null;
  try {
    onProgress?.(25, 'सही लिपि पहचानी गई — फ़ोटो पढ़ी जा रही है...');
    const { worker, blobWorkerUrl } = await createRemoteLangWorker(
      tessLang,
      onProgress,
      'उस भाषा का OCR पैक लोड हो रहा है...'
    );
    scriptBlobUrl = blobWorkerUrl;
    try {
      await worker.setParameters({
        tessedit_pageseg_mode: crop ? PSM.SINGLE_BLOCK : PSM.AUTO,
        user_defined_dpi: '300',
      });
      const ocr = await worker.recognize(processed);
      const cleaned = cleanMultilingualOCRText(ocr.data.text || '');
      const localDet = detectLanguageFromText(cleaned);
      const onlineDet = await detectLanguageOnline(cleaned);
      const finalLang = onlineDet || localDet.lang;
      const conf = Math.round(ocr.data.confidence || 0);
      onProgress?.(100, 'पहचान पूरी हुई!');
      return {
        text: cleaned,
        confidence: conf,
        dictRatio: conf >= 65 ? 0.8 : 0.5,
        usedMode: activeMode,
        detectedLang: finalLang,
        detectionConfidence: onlineDet ? 'high' : localDet.confidence,
      };
    } finally {
      await worker.terminate();
      if (scriptBlobUrl) URL.revokeObjectURL(scriptBlobUrl);
    }
  } catch {
    if (scriptBlobUrl) URL.revokeObjectURL(scriptBlobUrl);
    const fallback = await runSmartOfflineOCR(imageSrc, options, onProgress);
    const fallbackLang =
      detectedFamily === 'devanagari'
        ? 'sa'
        : detectedFamily === 'arabic'
          ? 'ar'
          : detectedFamily === 'cyrillic'
            ? 'ru'
            : detectedFamily === 'japanese'
              ? 'ja'
              : detectedFamily === 'han'
                ? 'zh-CN'
                : detectedFamily === 'korean'
                  ? 'ko'
                  : 'th';
    return {
      ...fallback,
      detectedLang: fallbackLang,
      detectionConfidence: 'low',
      offlineFallbackUsed: true,
      noticeHi: 'उस लिपि का OCR पैक डाउनलोड नहीं हो पाया — कृपया इंटरनेट जाँचें या टेक्स्ट पेस्ट करें।',
    };
  }
}
