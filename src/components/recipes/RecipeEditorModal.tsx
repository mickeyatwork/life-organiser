import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, CornerLeftUp, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { RECIPE_CATEGORIES, type ParsedRecipeDraft } from '../../lib/recipeParser';
import { useData } from '../../contexts/DataContext';
import type { Recipe, RecipeIngredient, RecipeStep } from '../../types/database';

interface RecipeEditorModalProps {
  initialRecipe?: Recipe | null;
  initialDraft?: ParsedRecipeDraft | null;
  onClose: () => void;
  onSaved?: (recipeId: string) => void;
}

export function RecipeEditorModal({
  initialRecipe,
  initialDraft,
  onClose,
  onSaved,
}: RecipeEditorModalProps) {
  const { inventoryItems, itemPresets, addRecipe, updateRecipe } = useData();

  const knownShopItems = useMemo(() => {
    const names = new Set<string>();
    for (const p of itemPresets) names.add(p.name);
    for (const i of inventoryItems) names.add(i.name);
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [itemPresets, inventoryItems]);

  const [title, setTitle] = useState(initialRecipe?.title ?? initialDraft?.title ?? '');
  const [description, setDescription] = useState(
    initialRecipe?.description ?? initialDraft?.description ?? '',
  );
  const [category, setCategory] = useState(initialRecipe?.category ?? 'Dinner');
  const [servings, setServings] = useState(
    String(initialRecipe?.servings ?? initialDraft?.servings ?? 2),
  );
  const [prepMinutes, setPrepMinutes] = useState(
    initialRecipe?.prep_minutes != null
      ? String(initialRecipe.prep_minutes)
      : initialDraft?.prep_minutes != null
        ? String(initialDraft.prep_minutes)
        : '',
  );
  const [cookMinutes, setCookMinutes] = useState(
    initialRecipe?.cook_minutes != null
      ? String(initialRecipe.cook_minutes)
      : initialDraft?.cook_minutes != null
        ? String(initialDraft.cook_minutes)
        : '',
  );
  const [source, setSource] = useState(initialRecipe?.source ?? '');

  const [ingredients, setIngredients] = useState<RecipeIngredient[]>(() => {
    const seed = initialRecipe?.ingredients ?? initialDraft?.ingredients ?? [];
    return seed.length > 0
      ? seed
      : [{ id: crypto.randomUUID(), name: '', quantity: null, unit: '' }];
  });

  const [steps, setSteps] = useState<RecipeStep[]>(() => {
    const seed = initialRecipe?.steps ?? initialDraft?.steps ?? [];
    return seed.length > 0 ? seed : [{ id: crypto.randomUUID(), text: '' }];
  });

  interface EditorSnapshot {
    title: string;
    description: string;
    category: string;
    servings: string;
    prepMinutes: string;
    cookMinutes: string;
    source: string;
    ingredients: RecipeIngredient[];
    steps: RecipeStep[];
  }

  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);
  const lastTextSnapAtRef = useRef(0);
  const [saving, setSaving] = useState(false);

  const captureSnapshot = (): EditorSnapshot => ({
    title,
    description,
    category,
    servings,
    prepMinutes,
    cookMinutes,
    source,
    ingredients: ingredients.map((i) => ({ ...i })),
    steps: steps.map((s) => ({ ...s })),
  });

  const applySnapshot = (snap: EditorSnapshot) => {
    setTitle(snap.title);
    setDescription(snap.description);
    setCategory(snap.category);
    setServings(snap.servings);
    setPrepMinutes(snap.prepMinutes);
    setCookMinutes(snap.cookMinutes);
    setSource(snap.source);
    setIngredients(snap.ingredients);
    setSteps(snap.steps);
    lastTextSnapAtRef.current = 0;
  };

  const pushHistory = () => {
    lastTextSnapAtRef.current = 0;
    setRedoStack([]);
    setHistory((prev) => [...prev.slice(-39), captureSnapshot()]);
  };

  /** Groups rapid typing into a single undo step (~700ms window). */
  const pushTextHistory = () => {
    const now = Date.now();
    if (now - lastTextSnapAtRef.current > 700) {
      setRedoStack([]);
      setHistory((prev) => [...prev.slice(-39), captureSnapshot()]);
    }
    lastTextSnapAtRef.current = now;
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setRedoStack((prev) => [...prev.slice(-39), captureSnapshot()]);
    applySnapshot(previous);
    setHistory((prev) => prev.slice(0, -1));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistory((prev) => [...prev.slice(-39), captureSnapshot()]);
    applySnapshot(next);
    setRedoStack((prev) => prev.slice(0, -1));
  };

  const updateIngredient = (idx: number, patch: Partial<RecipeIngredient>) => {
    pushTextHistory();
    setIngredients((prev) => prev.map((ing, i) => (i === idx ? { ...ing, ...patch } : ing)));
  };

  const addIngredientRow = () => {
    pushHistory();
    setIngredients((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: '', quantity: null, unit: '' },
    ]);
  };

  const removeIngredientRow = (idx: number) => {
    pushHistory();
    setIngredients((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateStep = (idx: number, text: string) => {
    pushTextHistory();
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, text } : s)));
  };

  const addStepRow = () => {
    pushHistory();
    setSteps((prev) => [...prev, { id: crypto.randomUUID(), text: '' }]);
  };

  const removeStepRow = (idx: number) => {
    pushHistory();
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveStep = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= steps.length) return;
    pushHistory();
    setSteps((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const mergeStepUp = (idx: number) => {
    if (idx <= 0 || idx >= steps.length) return;
    pushHistory();
    setSteps((prev) => {
      const above = prev[idx - 1];
      const current = prev[idx];
      const mergedText = [above.text.trim(), current.text.trim()].filter(Boolean).join(' ');
      return prev
        .map((s, i) => (i === idx - 1 ? { ...s, text: mergedText } : s))
        .filter((_, i) => i !== idx);
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);

    const cleanedIngredients = ingredients
      .map((ing) => ({
        ...ing,
        name: ing.name.trim(),
        unit: ing.unit.trim(),
        notes: ing.notes?.trim() || undefined,
        shop_as: ing.shop_as?.trim() || undefined,
      }))
      .filter((ing) => ing.name.length > 0);

    const cleanedSteps = steps
      .map((s) => ({ ...s, text: s.text.trim() }))
      .filter((s) => s.text.length > 0);

    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      category,
      servings: Math.max(1, Number(servings) || 2),
      prep_minutes: prepMinutes !== '' ? Math.max(0, Number(prepMinutes) || 0) : null,
      cook_minutes: cookMinutes !== '' ? Math.max(0, Number(cookMinutes) || 0) : null,
      source: source.trim() || null,
      ingredients: cleanedIngredients,
      steps: cleanedSteps,
    };

    if (initialRecipe) {
      await updateRecipe(initialRecipe.id, payload);
      setSaving(false);
      onSaved?.(initialRecipe.id);
      onClose();
    } else {
      const created = await addRecipe(payload);
      setSaving(false);
      onSaved?.(created.id);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-5">
          <h2 className="text-lg font-bold text-slate-900">
            {initialRecipe
              ? 'Edit Recipe'
              : initialDraft
                ? 'Review Imported Recipe'
                : 'New Recipe'}
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo"
              className="flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo"
              className="flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Redo</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => {
                    pushTextHistory();
                    setTitle(e.target.value);
                  }}
                  placeholder="e.g. Creamy Garlic Pasta"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Category</label>
                <select
                  value={category}
                  onChange={(e) => {
                    pushHistory();
                    setCategory(e.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {RECIPE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Servings</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={servings}
                  onChange={(e) => {
                    pushTextHistory();
                    setServings(e.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Prep (mins)</label>
                <input
                  type="number"
                  min="0"
                  value={prepMinutes}
                  onChange={(e) => {
                    pushTextHistory();
                    setPrepMinutes(e.target.value);
                  }}
                  placeholder="15"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Cook (mins)</label>
                <input
                  type="number"
                  min="0"
                  value={cookMinutes}
                  onChange={(e) => {
                    pushTextHistory();
                    setCookMinutes(e.target.value);
                  }}
                  placeholder="25"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Short Description <span className="text-slate-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => {
                    pushTextHistory();
                    setDescription(e.target.value);
                  }}
                  placeholder="Quick weeknight favourite…"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Source <span className="text-slate-400">(book or URL)</span>
                </label>
                <input
                  type="text"
                  value={source}
                  onChange={(e) => {
                    pushTextHistory();
                    setSource(e.target.value);
                  }}
                  placeholder="e.g. BBC Good Food / Mum's cookbook"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {/* Ingredients Section */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Ingredients</h3>
                <button
                  type="button"
                  onClick={addIngredientRow}
                  className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Ingredient
                </button>
              </div>
              <datalist id="recipe-shop-as-suggestions">
                {knownShopItems.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <div className="space-y-2.5">
                {ingredients.map((ing, idx) => (
                  <div
                    key={ing.id}
                    className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={ing.quantity ?? ''}
                        onChange={(e) =>
                          updateIngredient(idx, {
                            quantity: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="Qty"
                        className="w-18 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={ing.unit}
                        onChange={(e) => updateIngredient(idx, { unit: e.target.value })}
                        placeholder="Unit"
                        className="w-20 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={ing.name}
                        onChange={(e) => updateIngredient(idx, { name: e.target.value })}
                        placeholder="Ingredient name (e.g. egg yolk)"
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => removeIngredientRow(idx)}
                        aria-label="Remove ingredient"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 pl-1">
                      <span className="shrink-0 text-[11px] font-medium text-slate-400">
                        Shop as:
                      </span>
                      <input
                        type="text"
                        list="recipe-shop-as-suggestions"
                        value={ing.shop_as ?? ''}
                        onChange={(e) => updateIngredient(idx, { shop_as: e.target.value })}
                        placeholder="Optional — e.g. Eggs (checks inventory & shopping list as this item)"
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 outline-none focus:border-slate-900"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Method Steps Section */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Method</h3>
                <button
                  type="button"
                  onClick={addStepRow}
                  className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Step
                </button>
              </div>
              <div className="space-y-2">
                {steps.map((step, idx) => (
                  <div key={step.id} className="flex items-start gap-2">
                    <span className="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <textarea
                      rows={2}
                      value={step.text}
                      onChange={(e) => updateStep(idx, e.target.value)}
                      placeholder={`Step ${idx + 1} instructions…`}
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveStep(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move step up"
                        title="Move step up"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStep(idx, 1)}
                        disabled={idx === steps.length - 1}
                        aria-label="Move step down"
                        title="Move step down"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => mergeStepUp(idx)}
                          aria-label={`Merge step ${idx + 1} into step ${idx}`}
                          title={`Merge into step ${idx}`}
                          className="rounded p-1 text-sky-600 hover:bg-sky-50"
                        >
                          <CornerLeftUp className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeStepRow(idx)}
                      aria-label="Remove step"
                      className="mt-1 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? 'Saving…' : initialRecipe ? 'Save Changes' : 'Save Recipe'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
