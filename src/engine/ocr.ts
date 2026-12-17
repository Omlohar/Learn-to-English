import { createWorker, OEM, PSM } from 'tesseract.js';

export type PreprocessMode = 'adaptive' | 'grayscale' | 'original';

export interface CropRegion {
  x: number; // 0..1 normalized left
  y: number; // 0..1 normalized top
  width: number; // 0..1 normalized width
  height: number; // 0..1 normalized height
}

export interface PreprocessOptions {
  rotationDeg?: 0 | 90 | 180 | 270;
  mode?: PreprocessMode;
  highContrast?: boolean;
  crop?: CropRegion;
}

/**
 * Bradley-Roth local adaptive thresholding with smooth anti-aliased edge ramp.
 * Eliminates uneven shadows, hand shade, and yellow paper tint while keeping small letters sharp.
 */
function applyAdaptiveShadowRemoval(
  data: Uint8ClampedArray,
  width: number,
  height: number
): void {
  const total = width * height;
  const lum = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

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

  const radius = Math.max(12, Math.round(Math.min(width, height) / 26));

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

      let out: number;
      if (mean < 45 && val < 42) {
        out = 0;
      } else if (ratio >= 0.91) {
        out = 255;
      } else if (ratio <= 0.72) {
        out = 0;
      } else {
        out = Math.round(((ratio - 0.72) / (0.91 - 0.72)) * 255);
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
 * Percentile-based gentle contrast stretch for clean bright pages without shadows.
 */
function applySoftGrayscaleStretch(data: Uint8ClampedArray, total: number): void {
  const hist = new Uint32Array(256);
  const lum = new Uint8Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const v = Math.min(
      255,
      Math.max(0, Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]))
    );
    lum[i] = v;
    hist[v]++;
  }

  let acc = 0;
  let low = 0;
  let high = 255;
  const lowTarget = total * 0.02;
  const highTarget = total * 0.96;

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
    const boosted = Math.round(Math.pow(norm, 1.15) * 255);
    const p = i * 4;
    data[p] = boosted;
    data[p + 1] = boosted;
    data[p + 2] = boosted;
    data[p + 3] = 255;
  }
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
      const scale = Math.min(1, 2400 / Math.max(natW, natH));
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
  const mode: PreprocessMode = options.mode ?? (highContrast ? 'adaptive' : 'original');

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;

      const preScale = Math.min(1, 3000 / Math.max(natW, natH));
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

      // Scale cropped area into Tesseract LSTM sweet spot (1500..2200px longest side)
      const longest = Math.max(srcW, srcH);
      let scale = 1;
      if (longest < 1500) {
        scale = Math.min(2.2, 1650 / longest);
      } else if (longest > 2200) {
        scale = 2200 / longest;
      }

      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));
      const pad = 18;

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
        } else {
          applySoftGrayscaleStretch(innerData.data, targetW * targetH);
        }
        outCtx.putImageData(innerData, pad, pad);
      }

      resolve(outCanvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Image could not be loaded for processing'));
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

export async function runOfflineOCR(
  imageDataUrl: string,
  onProgress?: (progress: number, statusLabel: string) => void,
  options: RunOCROptions = {}
): Promise<{ text: string; confidence: number }> {
  onProgress?.(5, 'ऑफ़लाइन OCR इंजन शुरू हो रहा है...');

  const embeddedBundle =
    typeof window !== 'undefined' ? window.__OFFLINE_OCR_BUNDLE__ : undefined;

  let blobWorkerUrl: string | null = null;
  let workerPath = new URL('ocr/worker.min.js', window.location.href).href;
  let corePath = new URL('ocr/core', window.location.href).href;
  let langPath = new URL('ocr/lang', window.location.href).href;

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

  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath,
    corePath,
    langPath,
    cacheMethod: embeddedBundle ? 'none' : 'write',
    workerBlobURL: false,
    gzip: true,
    logger: (msg) => {
      if (msg.status === 'recognizing text') {
        const pct = Math.min(98, Math.max(20, Math.round((msg.progress || 0) * 100)));
        onProgress?.(pct, `फोटो से इंग्लिश पढ़ा जा रहा है... ${pct}%`);
      } else if (msg.status === 'loading tesseract core' || msg.status === 'initializing tesseract') {
        onProgress?.(12, 'लोकल भाषा पैक लोड हो रहा है...');
      } else if (msg.status === 'loading language traineddata') {
        onProgress?.(18, 'ऑफ़लाइन इंग्लिश शब्दकोश तैयार हो रहा है...');
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: options.singleBlock ? PSM.SINGLE_BLOCK : PSM.AUTO,
      preserve_interword_spaces: '1',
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

export function cleanOCRText(rawText: string): string {
  if (!rawText) return '';

  let text = rawText
    .replace(/\r\n/g, '\n')
    // Normalize smart quotes & dashes
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[—–]/g, '-')
    // Join hyphenated line wraps from narrow book columns (e.g. "beau-\ntiful" -> "beautiful")
    .replace(/([A-Za-z])-\s*\n\s*([A-Za-z])/g, '$1$2')
    // Replace pipe / broken L-I artifacts and stray OCR symbols
    .replace(/[|]/g, 'I')
    .replace(/[_~^*•©®™<>\\]+/g, ' ')
    // Fix dotted letter glitches like w.a.t.e.r -> water
    .replace(/\b(?:[A-Za-z]\.){2,}[A-Za-z]\b/g, (m) => m.replace(/\./g, ''));

  // Fix digits accidentally misread inside English words (safe without lookbehind)
  text = text.replace(/\b[A-Za-z015]{2,}\b/g, (token) => {
    if (/^\d+(st|nd|rd|th|s)$/i.test(token) || /^[A-Z]+\d+[A-Za-z]*$/.test(token)) {
      return token;
    }
    const letterCount = (token.match(/[A-Za-z]/g) || []).length;
    if (letterCount < 2) return token;
    return token.replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's');
  });

  // Merge spaced-out OCR letters like "t h e" or "w a t e r" and filter stray margin junk lines
  const lines = text.split('\n').map((line) => {
    const merged = line
      .replace(/\b([A-Za-z](?:[ \t]+[A-Za-z])+)\b/g, (match) => {
        const parts = match.trim().split(/\s+/);
        if (parts.length === 2 && parts.every((p) => p === 'I' || p.toLowerCase() === 'a')) {
          return match;
        }
        return parts.join('');
      })
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if (!merged) return '';
    if (!/[A-Za-z0-9]/.test(merged)) return '';
    if (merged.length <= 2 && !/^(I|a|A|\d+\.?)$/i.test(merged)) return '';
    return merged;
  });

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function splitIntoReadableLines(rawText: string): string[] {
  const cleaned = cleanOCRText(rawText);
  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n\n+/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const joined = para
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ');

    const sentences = joined.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
    if (sentences) {
      for (const s of sentences) {
        const trimmed = s.trim();
        if (trimmed.length >= 2) {
          lines.push(trimmed);
        }
      }
    }
  }

  return lines;
}

export function splitIntoParagraphs(rawText: string): string[] {
  const cleaned = cleanOCRText(rawText);
  if (!cleaned) return [];

  const blocks = cleaned.split(/\n\s*\n/);
  const paragraphs = blocks
    .map((block) =>
      block
        .split(/\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((p) => p.length >= 2);

  if (paragraphs.length > 0) {
    return paragraphs;
  }

  return [cleaned.replace(/\s+/g, ' ').trim()];
}
