import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import {
  Camera,
  Check,
  Crop,
  FileText,
  Plus,
  RotateCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { parseRecipeText, type ParsedRecipeDraft } from '../../lib/recipeParser';
import {
  extractTextFromImage,
  preprocessImageForOcr,
  renderRotatedPreview,
  type NormalizedCropRect,
} from '../../lib/imageOcr';

interface RecipeImportModalProps {
  onClose: () => void;
  onParsed: (draft: ParsedRecipeDraft) => void;
}

interface QueuedImage {
  id: string;
  file: File;
  rotation: number;
  extractedCount: number;
}

export function RecipeImportModal({ onClose, onParsed }: RecipeImportModalProps) {
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [rawText, setRawText] = useState('');

  // Multi-image state
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [enhanceContrast, setEnhanceContrast] = useState(false);

  // Interactive crop state (normalized 0..1)
  const [crop, setCrop] = useState<NormalizedCropRect | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // OCR progress / feedback
  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [extractBanner, setExtractBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeImage = images[activeIndex] ?? null;

  useEffect(() => {
    if (!activeImage) {
      setPreviewUrl(null);
      setCrop(null);
      return;
    }
    let cancelled = false;
    setCrop(null);
    renderRotatedPreview(activeImage.file, activeImage.rotation)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError('Could not preview this image.');
      });
    return () => {
      cancelled = true;
    };
  }, [activeImage]);

  const handleFilesSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    if (fileList.length === 0) return;

    const added: QueuedImage[] = fileList.map((file) => ({
      id: crypto.randomUUID(),
      file,
      rotation: 0,
      extractedCount: 0,
    }));

    setImages((prev) => {
      const next = [...prev, ...added];
      setActiveIndex(prev.length); // jump to first newly added image
      return next;
    });
    setError(null);
    e.target.value = '';
  };

  const handleRotateActive = () => {
    if (!activeImage) return;
    setImages((prev) =>
      prev.map((img, i) =>
        i === activeIndex ? { ...img, rotation: (img.rotation + 90) % 360 } : img,
      ),
    );
  };

  const handleRemoveImage = (idx: number) => {
    setImages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setActiveIndex((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const getRelativePoint = (e: PointerEvent<HTMLDivElement>) => {
    const el = imgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const pt = getRelativePoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(pt);
    setCrop({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    setCrop({
      x: Math.min(dragStart.x, pt.x),
      y: Math.min(dragStart.y, pt.y),
      width: Math.abs(pt.x - dragStart.x),
      height: Math.abs(pt.y - dragStart.y),
    });
  };

  const handlePointerUp = () => {
    if (!dragStart) return;
    setDragStart(null);
    setCrop((prev) => (prev && prev.width > 0.03 && prev.height > 0.03 ? prev : null));
  };

  const handleRunOcr = async () => {
    if (!activeImage) return;
    setError(null);
    setExtractBanner(null);
    setExtracting(true);
    setProgress(0);
    try {
      const processed = await preprocessImageForOcr(activeImage.file, {
        rotationDeg: activeImage.rotation,
        enhanceContrast,
        crop,
      });
      const text = await extractTextFromImage(processed, (pct) => setProgress(pct));
      if (!text) {
        setError('No readable text was detected in that area. Try adjusting your selection or rotating.');
      } else {
        setRawText((prev) => (prev.trim() ? `${prev.trim()}\n\n${text}` : text));
        setImages((prev) =>
          prev.map((img, i) =>
            i === activeIndex ? { ...img, extractedCount: img.extractedCount + 1 } : img,
          ),
        );
        setCrop(null);
        setExtractBanner(
          `Extracted text added! Select another region/photo to append more, or review & organise.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image text extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleOrganise = () => {
    if (!rawText.trim()) return;
    const draft = parseRecipeText(rawText);
    onParsed(draft);
  };

  const hasCrop = Boolean(crop && crop.width > 0.03 && crop.height > 0.03);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Import Recipe</h2>
            <p className="text-xs text-slate-500">
              Paste text or crop &amp; extract across one or multiple photos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex gap-2 border-b border-slate-100 px-5 py-3">
          <button
            type="button"
            onClick={() => setMode('text')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              mode === 'text'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="h-4 w-4" />
            Text {rawText.trim() ? `(${rawText.trim().split('\n').length} lines)` : ''}
          </button>
          <button
            type="button"
            onClick={() => setMode('image')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              mode === 'image'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Camera className="h-4 w-4" />
            Photos / Screenshots {images.length > 0 ? `(${images.length})` : ''}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          {extractBanner && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              <span>{extractBanner}</span>
              <button
                type="button"
                onClick={() => setMode('text')}
                className="rounded-lg bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
              >
                Review Text
              </button>
            </div>
          )}

          {mode === 'text' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-600">
                  Recipe text (paste directly or review text extracted from your photos)
                </label>
                {rawText.trim() && (
                  <button
                    type="button"
                    onClick={() => setRawText('')}
                    className="text-xs font-medium text-rose-600 hover:underline"
                  >
                    Clear text
                  </button>
                )}
              </div>
              <textarea
                rows={11}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`Example:\nClassic Spaghetti Bolognese\nServes 4\nPrep: 15 mins\nCook: 45 mins\n\nIngredients:\n- 500g minced beef\n- 1 onion, diced\n- 400g chopped tomatoes\n\nMethod:\n1. Fry the onion until soft.\n2. Brown the beef and stir in the tomatoes.`}
                className="w-full rounded-xl border border-slate-300 p-3.5 text-sm outline-none focus:border-slate-900"
              />
            </div>
          ) : (
            <div className="space-y-4">
              {images.length === 0 ? (
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-slate-400">
                  <Upload className="h-8 w-8 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-800">
                    Upload one or more recipe photos / screenshots
                  </p>
                  <p className="text-xs text-slate-500">
                    Select multiple pages at once if your recipe spans two photos
                  </p>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFilesSelected}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="space-y-3">
                  {/* Multi-page Strip */}
                  <div className="flex flex-wrap items-center gap-2">
                    {images.map((img, idx) => (
                      <div
                        key={img.id}
                        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          idx === activeIndex
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveIndex(idx)}
                          className="flex items-center gap-1"
                        >
                          <span>Photo {idx + 1}</span>
                          {img.extractedCount > 0 && (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          aria-label={`Remove Photo ${idx + 1}`}
                          className="ml-0.5 rounded p-0.5 opacity-70 hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    <label className="flex cursor-pointer items-center gap-1 rounded-xl border border-dashed border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <Plus className="h-3.5 w-3.5" />
                      Add Photo
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleFilesSelected}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {/* Interactive Crop Canvas */}
                  {previewUrl && (
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Crop className="h-3.5 w-3.5 text-sky-600" />
                        <span>
                          Drag over the image to select just the ingredients or method (optional —
                          leave unselected to scan the whole photo).
                        </span>
                      </p>
                      <div className="flex justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-950 p-2">
                        <div
                          onPointerDown={handlePointerDown}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          onPointerCancel={handlePointerUp}
                          className="relative inline-block cursor-crosshair select-none touch-none"
                        >
                          <img
                            ref={imgRef}
                            src={previewUrl}
                            alt="Recipe preview"
                            draggable={false}
                            className={`max-h-72 max-w-full object-contain ${
                              enhanceContrast ? 'contrast-125 grayscale' : ''
                            }`}
                          />
                          {crop && crop.width > 0 && crop.height > 0 && (
                            <div
                              style={{
                                left: `${crop.x * 100}%`,
                                top: `${crop.y * 100}%`,
                                width: `${crop.width * 100}%`,
                                height: `${crop.height * 100}%`,
                              }}
                              className="pointer-events-none absolute border-2 border-sky-400 bg-sky-400/20 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Image Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRotateActive}
                        className="flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Rotate 90°
                      </button>
                      {hasCrop && (
                        <button
                          type="button"
                          onClick={() => setCrop(null)}
                          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Clear Selection
                        </button>
                      )}
                      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={enhanceContrast}
                          onChange={(e) => setEnhanceContrast(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        Enhance contrast
                      </label>
                    </div>
                  </div>

                  {extracting && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-medium text-slate-600">
                        <span>
                          Reading text from {hasCrop ? 'selected region' : 'full image'}…
                        </span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full bg-sky-600 transition-all"
                          style={{ width: `${Math.max(8, progress)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-4">
          <div className="text-xs text-slate-500">
            {rawText.trim()
              ? `${rawText.trim().split('\n').length} line(s) ready to organise`
              : 'No text collected yet'}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>

            {mode === 'image' && activeImage && (
              <button
                type="button"
                disabled={extracting}
                onClick={() => void handleRunOcr()}
                className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4" />
                {extracting
                  ? 'Extracting…'
                  : hasCrop
                    ? 'Extract Selection'
                    : 'Extract Full Photo'}
              </button>
            )}

            {(mode === 'text' || rawText.trim().length > 0) && (
              <button
                type="button"
                disabled={!rawText.trim() || extracting}
                onClick={handleOrganise}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4" />
                Organise Recipe
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
