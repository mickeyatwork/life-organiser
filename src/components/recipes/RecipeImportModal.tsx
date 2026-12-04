import { useEffect, useState, type ChangeEvent } from 'react';
import { Camera, FileText, RotateCw, Sparkles, Upload, X } from 'lucide-react';
import { parseRecipeText, type ParsedRecipeDraft } from '../../lib/recipeParser';
import { extractTextFromImage, preprocessImageForOcr } from '../../lib/imageOcr';

interface RecipeImportModalProps {
  onClose: () => void;
  onParsed: (draft: ParsedRecipeDraft) => void;
}

export function RecipeImportModal({ onClose, onParsed }: RecipeImportModalProps) {
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [rawText, setRawText] = useState('');

  // Image OCR state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [enhanceContrast, setEnhanceContrast] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setRotation(0);
    setError(null);
  };

  const handleRunOcr = async () => {
    if (!imageFile) return;
    setError(null);
    setExtracting(true);
    setProgress(0);
    try {
      const processed = await preprocessImageForOcr(imageFile, {
        rotationDeg: rotation,
        enhanceContrast,
      });
      const text = await extractTextFromImage(processed, (pct) => setProgress(pct));
      if (!text) {
        setError('No readable text was detected. Try rotating or taking a clearer photo.');
      } else {
        setRawText(text);
        setMode('text');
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

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Import Recipe</h2>
            <p className="text-xs text-slate-500">
              Paste recipe text or extract text from a cookbook photo / screenshot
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
            Paste Text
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
            From Photo / Screenshot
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
              <label className="block text-xs font-medium text-slate-600">
                Paste your recipe below (title, ingredients, and method)
              </label>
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
              {!previewUrl ? (
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-slate-400">
                  <Upload className="h-8 w-8 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-800">
                    Upload a recipe image or take a photo
                  </p>
                  <p className="text-xs text-slate-500">
                    Cookbook pages, printed cards, or screenshots (runs privately in your browser)
                  </p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="flex max-h-64 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-950 p-2">
                    <img
                      src={previewUrl}
                      alt="Recipe preview"
                      style={{ transform: `rotate(${rotation}deg)` }}
                      className={`max-h-60 object-contain transition ${
                        enhanceContrast ? 'contrast-125 grayscale' : ''
                      }`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRotation((r) => (r + 90) % 360)}
                        className="flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Rotate 90°
                      </button>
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

                    <button
                      type="button"
                      onClick={() => setImageFile(null)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      Choose another
                    </button>
                  </div>

                  {extracting && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-medium text-slate-600">
                        <span>Reading text from image…</span>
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

        <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>

          {mode === 'image' ? (
            <button
              type="button"
              disabled={!imageFile || extracting}
              onClick={() => void handleRunOcr()}
              className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
            >
              <Sparkles className="h-4 w-4" />
              {extracting ? 'Extracting…' : 'Extract Text'}
            </button>
          ) : (
            <button
              type="button"
              disabled={!rawText.trim()}
              onClick={handleOrganise}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <Sparkles className="h-4 w-4" />
              Organise Recipe
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
