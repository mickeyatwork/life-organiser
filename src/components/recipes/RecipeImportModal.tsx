import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import {
  Camera,
  Check,
  Crop,
  FileText,
  Plus,
  Redo2,
  RotateCw,
  Sparkles,
  Trash2,
  Undo2,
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
  crop: NormalizedCropRect | null;
  extractedCount: number;
}

type DragInteraction =
  | { kind: 'draw'; startX: number; startY: number }
  | { kind: 'move'; startX: number; startY: number; initial: NormalizedCropRect }
  | {
      kind: 'resize';
      corner: 'nw' | 'ne' | 'sw' | 'se';
      initial: NormalizedCropRect;
    };

const MIN_CROP_SIZE = 0.04;

export function RecipeImportModal({ onClose, onParsed }: RecipeImportModalProps) {
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [rawText, setRawText] = useState('');
  const [textHistory, setTextHistory] = useState<string[]>([]);
  const [textRedoStack, setTextRedoStack] = useState<string[]>([]);
  const lastTextSnapAtRef = useRef(0);

  const updateRawTextWithUndo = (nextText: string, grouped = false) => {
    const now = Date.now();
    if (!grouped || now - lastTextSnapAtRef.current > 700) {
      setTextRedoStack([]);
      setTextHistory((prev) => [...prev.slice(-29), rawText]);
    }
    lastTextSnapAtRef.current = grouped ? now : 0;
    setRawText(nextText);
  };

  const handleUndoText = () => {
    if (textHistory.length === 0) return;
    const previous = textHistory[textHistory.length - 1];
    setTextRedoStack((prev) => [...prev.slice(-29), rawText]);
    setRawText(previous);
    setTextHistory((prev) => prev.slice(0, -1));
    lastTextSnapAtRef.current = 0;
    setExtractBanner(null);
  };

  const handleRedoText = () => {
    if (textRedoStack.length === 0) return;
    const next = textRedoStack[textRedoStack.length - 1];
    setTextHistory((prev) => [...prev.slice(-29), rawText]);
    setRawText(next);
    setTextRedoStack((prev) => prev.slice(0, -1));
    lastTextSnapAtRef.current = 0;
  };

  // Multi-image state (each photo remembers its own rotation & crop selection)
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [enhanceContrast, setEnhanceContrast] = useState(false);

  // Interactive crop drag state
  const [drag, setDrag] = useState<DragInteraction | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // OCR progress / feedback
  const [extracting, setExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [extractBanner, setExtractBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeImage = images[activeIndex] ?? null;
  const activeCrop = activeImage?.crop ?? null;
  const activeFile = activeImage?.file ?? null;
  const activeRotation = activeImage?.rotation ?? 0;

  useEffect(() => {
    if (!activeFile) {
      setPreviewUrl(null);
      return;
    }
    let cancelled = false;
    renderRotatedPreview(activeFile, activeRotation)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError('Could not preview this image.');
      });
    return () => {
      cancelled = true;
    };
  }, [activeFile, activeRotation]);

  const setActiveCrop = (nextCrop: NormalizedCropRect | null) => {
    setImages((prev) =>
      prev.map((img, i) => (i === activeIndex ? { ...img, crop: nextCrop } : img)),
    );
  };

  const handleFilesSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    if (fileList.length === 0) return;

    const added: QueuedImage[] = fileList.map((file) => ({
      id: crypto.randomUUID(),
      file,
      rotation: 0,
      crop: null,
      extractedCount: 0,
    }));

    setImages((prev) => {
      const next = [...prev, ...added];
      setActiveIndex(prev.length);
      return next;
    });
    setError(null);
    e.target.value = '';
  };

  const handleRotateActive = () => {
    if (!activeImage) return;
    setImages((prev) =>
      prev.map((img, i) =>
        i === activeIndex ? { ...img, rotation: (img.rotation + 90) % 360, crop: null } : img,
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

  const getRelativePoint = (e: PointerEvent<HTMLElement>) => {
    const el = imgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleCanvasPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // Only draw a brand-new selection when no crop exists yet — keeps existing selection sticky!
    if (activeCrop) return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ kind: 'draw', startX: pt.x, startY: pt.y });
    setActiveCrop({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleMovePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!activeCrop) return;
    e.stopPropagation();
    const pt = getRelativePoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ kind: 'move', startX: pt.x, startY: pt.y, initial: activeCrop });
  };

  const handleResizePointerDown =
    (corner: 'nw' | 'ne' | 'sw' | 'se') => (e: PointerEvent<HTMLDivElement>) => {
      if (!activeCrop) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'resize', corner, initial: activeCrop });
    };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const pt = getRelativePoint(e);
    if (!pt) return;

    if (drag.kind === 'draw') {
      setActiveCrop({
        x: Math.min(drag.startX, pt.x),
        y: Math.min(drag.startY, pt.y),
        width: Math.abs(pt.x - drag.startX),
        height: Math.abs(pt.y - drag.startY),
      });
    } else if (drag.kind === 'move') {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      const nextX = Math.max(0, Math.min(1 - drag.initial.width, drag.initial.x + dx));
      const nextY = Math.max(0, Math.min(1 - drag.initial.height, drag.initial.y + dy));
      setActiveCrop({ ...drag.initial, x: nextX, y: nextY });
    } else if (drag.kind === 'resize') {
      const { x, y, width, height } = drag.initial;
      const right = x + width;
      const bottom = y + height;

      let left = x;
      let top = y;
      let nextRight = right;
      let nextBottom = bottom;

      if (drag.corner === 'nw' || drag.corner === 'sw') {
        left = Math.min(pt.x, right - MIN_CROP_SIZE);
      }
      if (drag.corner === 'ne' || drag.corner === 'se') {
        nextRight = Math.max(pt.x, x + MIN_CROP_SIZE);
      }
      if (drag.corner === 'nw' || drag.corner === 'ne') {
        top = Math.min(pt.y, bottom - MIN_CROP_SIZE);
      }
      if (drag.corner === 'sw' || drag.corner === 'se') {
        nextBottom = Math.max(pt.y, y + MIN_CROP_SIZE);
      }

      setActiveCrop({
        x: Math.max(0, left),
        y: Math.max(0, top),
        width: Math.min(1, nextRight) - Math.max(0, left),
        height: Math.min(1, nextBottom) - Math.max(0, top),
      });
    }
  };

  const handlePointerUp = () => {
    if (!drag) return;
    const wasDrawing = drag.kind === 'draw';
    setDrag(null);
    if (
      wasDrawing &&
      activeCrop &&
      (activeCrop.width < MIN_CROP_SIZE || activeCrop.height < MIN_CROP_SIZE)
    ) {
      setActiveCrop(null);
    }
  };

  const runOcrForTargets = async (targetIndices: number[]) => {
    if (targetIndices.length === 0) return;
    setError(null);
    setExtractBanner(null);
    setExtracting(true);
    setProgress(0);

    const extractedParts: string[] = [];
    const succeededIndices = new Set<number>();

    try {
      for (let step = 0; step < targetIndices.length; step++) {
        const idx = targetIndices[step];
        const img = images[idx];
        if (!img) continue;

        const hasImgCrop = Boolean(
          img.crop && img.crop.width >= MIN_CROP_SIZE && img.crop.height >= MIN_CROP_SIZE,
        );
        setExtractStatus(
          targetIndices.length > 1
            ? `Reading Photo ${idx + 1} of ${images.length} (${hasImgCrop ? 'selection' : 'full photo'})…`
            : `Reading text from ${hasImgCrop ? 'selected region' : 'full photo'}…`,
        );
        setProgress(0);

        const processed = await preprocessImageForOcr(img.file, {
          rotationDeg: img.rotation,
          enhanceContrast,
          crop: hasImgCrop ? img.crop : null,
        });
        const text = await extractTextFromImage(
          processed,
          (pct) => setProgress(pct),
          { isCropped: hasImgCrop },
        );

        if (text) {
          extractedParts.push(text);
          succeededIndices.add(idx);
        }
      }

      if (extractedParts.length === 0) {
        setError(
          'No readable text was detected. Try adjusting your selection or rotating the photo.',
        );
      } else {
        const combined = extractedParts.join('\n\n');
        updateRawTextWithUndo(rawText.trim() ? `${rawText.trim()}\n\n${combined}` : combined);
        setImages((prev) =>
          prev.map((img, i) =>
            succeededIndices.has(i) ? { ...img, extractedCount: img.extractedCount + 1 } : img,
          ),
        );
        setExtractBanner(
          succeededIndices.size > 1
            ? `Extracted text from ${succeededIndices.size} photos! Review text or click Organise Recipe.`
            : 'Extracted text added! Scan another region/photo or click Organise Recipe.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image text extraction failed.');
    } finally {
      setExtracting(false);
      setExtractStatus('');
    }
  };

  const handleExtractActive = () => void runOcrForTargets([activeIndex]);

  const handleExtractAll = () => {
    const indices = images.map((_, i) => i);
    void runOcrForTargets(indices);
  };

  const handleOrganise = () => {
    if (!rawText.trim()) return;
    const draft = parseRecipeText(rawText);
    onParsed(draft);
  };

  const hasCrop = Boolean(
    activeCrop && activeCrop.width >= MIN_CROP_SIZE && activeCrop.height >= MIN_CROP_SIZE,
  );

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
          <div className="flex items-center gap-1.5">
            {(textHistory.length > 0 || textRedoStack.length > 0) && (
              <>
                <button
                  type="button"
                  onClick={handleUndoText}
                  disabled={textHistory.length === 0}
                  title="Undo"
                  className="flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Undo</span>
                </button>
                <button
                  type="button"
                  onClick={handleRedoText}
                  disabled={textRedoStack.length === 0}
                  title="Redo"
                  className="flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Redo</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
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

          {mode === 'text' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-600">
                  Recipe text (paste directly or review text extracted from your photos)
                </label>
                {rawText.trim() && (
                  <button
                    type="button"
                    onClick={() => updateRawTextWithUndo('')}
                    className="text-xs font-medium text-rose-600 hover:underline"
                  >
                    Clear text
                  </button>
                )}
              </div>
              <textarea
                rows={11}
                value={rawText}
                onChange={(e) => updateRawTextWithUndo(e.target.value, true)}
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
                          {img.crop && <Crop className="h-3 w-3 text-sky-400" />}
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

                  {/* Interactive Sticky Crop Canvas */}
                  {previewUrl && (
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Crop className="h-3.5 w-3.5 text-sky-600" />
                        <span>
                          {hasCrop
                            ? 'Drag inside the box to move or drag the corner handles to resize. Selection stays saved per photo.'
                            : 'Drag over the image to select a region (or leave unselected to scan the whole photo).'}
                        </span>
                      </p>
                      <div className="flex justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-950 p-2">
                        <div
                          onPointerDown={handleCanvasPointerDown}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          onPointerCancel={handlePointerUp}
                          className={`relative inline-block select-none touch-none ${
                            hasCrop ? 'cursor-default' : 'cursor-crosshair'
                          }`}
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
                          {activeCrop && activeCrop.width > 0 && activeCrop.height > 0 && (
                            <div
                              onPointerDown={handleMovePointerDown}
                              style={{
                                left: `${activeCrop.x * 100}%`,
                                top: `${activeCrop.y * 100}%`,
                                width: `${activeCrop.width * 100}%`,
                                height: `${activeCrop.height * 100}%`,
                              }}
                              className="absolute cursor-move border-2 border-sky-400 bg-sky-400/15 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
                            >
                              {/* 4 Touch-Friendly Corner Resize Handles */}
                              <div
                                onPointerDown={handleResizePointerDown('nw')}
                                className="absolute -top-2.5 -left-2.5 h-5 w-5 cursor-nwse-resize rounded-full border-2 border-white bg-sky-500 shadow"
                              />
                              <div
                                onPointerDown={handleResizePointerDown('ne')}
                                className="absolute -top-2.5 -right-2.5 h-5 w-5 cursor-nesw-resize rounded-full border-2 border-white bg-sky-500 shadow"
                              />
                              <div
                                onPointerDown={handleResizePointerDown('sw')}
                                className="absolute -bottom-2.5 -left-2.5 h-5 w-5 cursor-nesw-resize rounded-full border-2 border-white bg-sky-500 shadow"
                              />
                              <div
                                onPointerDown={handleResizePointerDown('se')}
                                className="absolute -right-2.5 -bottom-2.5 h-5 w-5 cursor-nwse-resize rounded-full border-2 border-white bg-sky-500 shadow"
                              />
                            </div>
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
                          onClick={() => setActiveCrop(null)}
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
                        <span>{extractStatus || 'Reading text…'}</span>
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

        {extractBanner && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
            <span>{extractBanner}</span>
            {mode === 'image' && (
              <button
                type="button"
                onClick={() => setMode('text')}
                className="rounded-lg bg-emerald-700 px-3 py-1 font-semibold text-white hover:bg-emerald-800"
              >
                Review Text
              </button>
            )}
          </div>
        )}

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
              <>
                {images.length > 1 ? (
                  <>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={handleExtractActive}
                      className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-40"
                    >
                      This Photo Only
                    </button>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={handleExtractAll}
                      className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
                    >
                      <Sparkles className="h-4 w-4" />
                      {extracting ? 'Extracting…' : `Extract All (${images.length})`}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={handleExtractActive}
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
              </>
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
