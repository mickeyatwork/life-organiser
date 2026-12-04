/**
 * Pre-processes a recipe photo or screenshot on an offscreen canvas:
 * - Resizes oversized photos to keep OCR fast
 * - Applies optional 90-degree rotations
 * - Optionally converts to grayscale with contrast stretch for clearer printed text
 */
export async function preprocessImageForOcr(
  file: File,
  options: { rotationDeg?: number; enhanceContrast?: boolean } = {},
): Promise<Blob> {
  const { rotationDeg = 0, enhanceContrast = true } = options;
  const imgUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load image'));
      el.src = imgUrl;
    });

    const maxDim = 2000;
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

    if (enhanceContrast) {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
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
      canvas.toBlob((b) => resolve(b), 'image/png', 0.95),
    );
    if (!blob) throw new Error('Failed to export processed image');
    return blob;
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

/**
 * Lazily loads tesseract.js only when needed and extracts English text from an image blob.
 */
export async function extractTextFromImage(
  image: Blob,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(image);
    return data.text.trim();
  } finally {
    await worker.terminate();
  }
}
