import { createWorker, OEM, PSM } from 'tesseract.js';

export interface PreprocessOptions {
  rotationDeg?: 0 | 90 | 180 | 270;
  highContrast?: boolean;
}

export async function preprocessImageForOCR(
  imageSrc: string,
  options: PreprocessOptions = {}
): Promise<string> {
  const { rotationDeg = 0, highContrast = true } = options;

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2000;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;

      const scale = Math.min(1, maxDim / Math.max(w, h));
      w = Math.round(w * scale);
      h = Math.round(h * scale);

      const rotated = rotationDeg === 90 || rotationDeg === 270;
      const canvas = document.createElement('canvas');
      canvas.width = rotated ? h : w;
      canvas.height = rotated ? w : h;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(imageSrc);
        return;
      }

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();

      if (highContrast) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;
        // Convert to clean grayscale + boost textbook print contrast
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          // S-curve contrast boost for crisp black text on paper
          let enhanced = (lum - 128) * 1.45 + 132;
          if (enhanced > 215) enhanced = 255;
          if (enhanced < 45) enhanced = 0;
          const clamped = Math.max(0, Math.min(255, enhanced));
          data[i] = clamped;
          data[i + 1] = clamped;
          data[i + 2] = clamped;
        }
        ctx.putImageData(imgData, 0, 0);
      }

      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Image could not be loaded for processing'));
    img.src = imageSrc;
  });
}

export async function runOfflineOCR(
  imageDataUrl: string,
  onProgress?: (progress: number, statusLabel: string) => void
): Promise<{ text: string; confidence: number }> {
  onProgress?.(5, 'ऑफ़लाइन OCR इंजन शुरू हो रहा है...');

  const workerUrl = new URL('ocr/worker.min.js', window.location.href).href;
  const coreUrl = new URL('ocr/core', window.location.href).href;
  const langUrl = new URL('ocr/lang', window.location.href).href;

  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: workerUrl,
    corePath: coreUrl,
    langPath: langUrl,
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
      tessedit_pageseg_mode: PSM.AUTO,
    });
    const result = await worker.recognize(imageDataUrl);
    onProgress?.(100, 'पहचान पूरी हुई!');
    return {
      text: cleanOCRText(result.data.text || ''),
      confidence: Math.round(result.data.confidence || 0),
    };
  } finally {
    await worker.terminate();
  }
}

export function cleanOCRText(rawText: string): string {
  if (!rawText) return '';

  let text = rawText
    .replace(/\r\n/g, '\n')
    // Join hyphenated line wraps from narrow book columns (e.g. "beau-\ntiful" -> "beautiful")
    .replace(/([A-Za-z])-\s*\n\s*([A-Za-z])/g, '$1$2')
    // Replace pipe / broken L-I artifacts and stray OCR symbols
    .replace(/[|]/g, 'I')
    .replace(/[_~^*•©®™<>\\]+/g, ' ')
    // Fix dotted letter glitches like w.a.t.e.r -> water
    .replace(/\b(?:[A-Za-z]\.){2,}[A-Za-z]\b/g, (m) => m.replace(/\./g, ''));

  // Merge spaced-out OCR letters like "t h e" or "w a t e r" while preserving real single words "I" and "a"
  text = text
    .split('\n')
    .map((line) =>
      line.replace(/\b([A-Za-z](?:[ \t]+[A-Za-z])+)\b/g, (match) => {
        const parts = match.trim().split(/\s+/);
        // Only leave unmerged if both tokens are valid standalone single-letter words ('I' or 'a')
        if (parts.length === 2 && parts.every((p) => p === 'I' || p.toLowerCase() === 'a')) {
          return match;
        }
        return parts.join('');
      })
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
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
