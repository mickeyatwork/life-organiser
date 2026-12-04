export interface NormalizedCropRect {
  /** Left offset in [0, 1] relative to the rotated image width */
  x: number;
  /** Top offset in [0, 1] relative to the rotated image height */
  y: number;
  /** Width in (0, 1] relative to the rotated image width */
  width: number;
  /** Height in (0, 1] relative to the rotated image height */
  height: number;
}

async function loadImageElement(file: File): Promise<HTMLImageElement> {
  const imgUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load image'));
      el.src = imgUrl;
    });
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

function drawRotatedToCanvas(
  img: HTMLImageElement,
  rotationDeg: number,
  maxDim: number,
): HTMLCanvasElement {
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const drawW = Math.round(img.width * scale);
  const drawH = Math.round(img.height * scale);

  const normalizedRot = ((rotationDeg % 360) + 360) % 360;
  const swap = normalizedRot === 90 || normalizedRot === 270;

  const canvas = document.createElement('canvas');
  canvas.width = swap ? drawH : drawW;
  canvas.height = swap ? drawW : drawH;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normalizedRot * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return canvas;
}

/**
 * Renders a rotated preview data URL so interactive crop coordinates map 1:1
 * with the rotated canvas used for OCR.
 */
export async function renderRotatedPreview(file: File, rotationDeg = 0): Promise<string> {
  const img = await loadImageElement(file);
  const canvas = drawRotatedToCanvas(img, rotationDeg, 1200);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/**
 * Cleans common Tesseract OCR artifacts from cookbook photos & screenshots:
 * - Fixes temperatures like "180©" -> "180°C"
 * - Converts leading circular-bullet/icon misreads (©, ®, ¢, §, |) into "- "
 * - Removes stray non-recipe symbols and symbol-only noise lines
 */
export function cleanOcrText(raw: string): string {
  const rawLines = raw.replace(/\r\n/g, '\n').split('\n');
  const cleaned: string[] = [];

  for (const line of rawLines) {
    let s = line.trim();
    if (!s) {
      if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '') {
        cleaned.push('');
      }
      continue;
    }

    // Fix oven temperatures misread as copyright/registered symbol (e.g. "180©" -> "180°C")
    s = s.replace(/\b(\d{2,3})\s*[©®](?=\s|$|[.,;)])/g, '$1°C');
    s = s.replace(/\b(\d{2,3})\s*[°º]\s*([CFcf])\b/g, (_m, deg: string, unit: string) => {
      return `${deg}°${unit.toUpperCase()}`;
    });

    // Convert leading bullet/checkbox/icon misreads into a clean dash bullet
    s = s.replace(/^[©®™¢§•○◦▪▫|]+\s+/, '- ');

    // Remove remaining stray OCR symbols that don't appear in recipes
    s = s.replace(/[©®™§¢¬~|_]+/g, ' ');

    // Collapse repeated horizontal spaces
    s = s.replace(/\s{2,}/g, ' ').trim();

    // Drop pure-punctuation/symbol noise lines (no letters or numbers)
    if (!/[a-zA-Z0-9]/.test(s)) continue;

    // Drop isolated single-character noise lines (e.g. stray "l" or "I" from a border)
    if (s.length === 1 && !/\d/.test(s)) continue;

    cleaned.push(s);
  }

  return cleaned.join('\n').trim();
}

/**
 * Pre-processes a recipe photo or screenshot on an offscreen canvas:
 * - Resizes oversized photos to keep OCR fast
 * - Applies optional 90-degree rotations
 * - Optionally crops to a normalized region selected by the user and upscales small crops
 * - Optionally converts to grayscale with contrast stretch for clearer printed text
 */
export async function preprocessImageForOcr(
  file: File,
  options: {
    rotationDeg?: number;
    enhanceContrast?: boolean;
    crop?: NormalizedCropRect | null;
  } = {},
): Promise<Blob> {
  const { rotationDeg = 0, enhanceContrast = false, crop = null } = options;
  const img = await loadImageElement(file);
  const rotated = drawRotatedToCanvas(img, rotationDeg, 2200);

  let workingCanvas = rotated;

  if (crop && crop.width > 0.02 && crop.height > 0.02) {
    const sx = Math.max(0, Math.round(crop.x * rotated.width));
    const sy = Math.max(0, Math.round(crop.y * rotated.height));
    const sw = Math.max(1, Math.min(rotated.width - sx, Math.round(crop.width * rotated.width)));
    const sh = Math.max(1, Math.min(rotated.height - sy, Math.round(crop.height * rotated.height)));

    // Upscale small cropped regions so Tesseract sees larger, sharper glyphs (~30px+)
    const upscale = sw < 1100 ? Math.min(2, 2200 / Math.max(sw, sh)) : 1;
    const outW = Math.round(sw * upscale);
    const outH = Math.round(sh * upscale);

    const cropped = document.createElement('canvas');
    cropped.width = outW;
    cropped.height = outH;
    const cCtx = cropped.getContext('2d');
    if (!cCtx) throw new Error('Canvas 2D context unavailable');
    cCtx.imageSmoothingEnabled = true;
    cCtx.imageSmoothingQuality = 'high';
    cCtx.drawImage(rotated, sx, sy, sw, sh, 0, 0, outW, outH);
    workingCanvas = cropped;
  }

  if (enhanceContrast) {
    const ctx = workingCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    const imageData = ctx.getImageData(0, 0, workingCanvas.width, workingCanvas.height);
    const data = imageData.data;
    const contrast = 1.45;
    const intercept = 128 * (1 - contrast);

    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const boosted = Math.max(0, Math.min(255, gray * contrast + intercept));
      data[i] = boosted;
      data[i + 1] = boosted;
      data[i + 2] = boosted;
    }
    ctx.putImageData(imageData, 0, 0);
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    workingCanvas.toBlob((b) => resolve(b), 'image/png', 0.95),
  );
  if (!blob) throw new Error('Failed to export processed image');
  return blob;
}

/**
 * Lazily loads tesseract.js only when needed and extracts cleaned English text from an image blob.
 */
export async function extractTextFromImage(
  image: Blob,
  onProgress?: (percent: number) => void,
  options: { isCropped?: boolean } = {},
): Promise<string> {
  const { createWorker, PSM } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: options.isCropped ? PSM.SINGLE_BLOCK : PSM.AUTO,
    });
    const { data } = await worker.recognize(image);
    return cleanOcrText(data.text);
  } finally {
    await worker.terminate();
  }
}
