import { useMemo, useState, type FormEvent } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  DEFAULT_ITEM_UNIT,
  ITEM_UNITS,
  getAllCategories,
  getShoppingSuggestions,
  type ShoppingSuggestion,
} from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { ManagePresetsModal } from '../inventory/ManagePresetsModal';
import type { ShoppingListItem } from '../../types/database';

interface ShoppingItemModalProps {
  initial?: ShoppingListItem | null;
  onClose: () => void;
}

export function ShoppingItemModal({ initial, onClose }: ShoppingItemModalProps) {
  const { preferences } = useAuth();
  const {
    storageAreas,
    itemPresets,
    inventoryItems,
    shoppingListItems,
    recipes,
    addShoppingItem,
    updateShoppingItem,
  } = useData();
  const allCategories = getAllCategories(
    preferences.customCategories,
    preferences.shoppingCategoryOrder,
  );

  const [name, setName] = useState(initial?.name ?? '');
  const [nameFocused, setNameFocused] = useState(false);
  const [category, setCategory] = useState(initial?.category ?? 'Other');
  const [quantity, setQuantity] = useState(initial ? String(initial.quantity) : '1');
  const [unit, setUnit] = useState(initial?.unit ?? DEFAULT_ITEM_UNIT);
  const [targetAreaId, setTargetAreaId] = useState(initial?.target_storage_area_id ?? '');
  const [managePresetsOpen, setManagePresetsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const nameSuggestions = useMemo(
    () =>
      initial
        ? []
        : getShoppingSuggestions(
            name,
            { itemPresets, inventoryItems, shoppingListItems, recipes },
            6,
          ),
    [initial, name, itemPresets, inventoryItems, shoppingListItems, recipes],
  );

  const handleApplySuggestion = (s: ShoppingSuggestion) => {
    setName(s.name);
    setCategory(s.category);
    setUnit(s.unit);
    setTargetAreaId(s.targetStorageAreaId ?? '');
    setNameFocused(false);
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = itemPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setName(preset.name);
    setCategory(preset.category);
    setUnit(preset.default_unit);
    setTargetAreaId(preset.default_storage_area_id ?? '');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const parsedQty = Math.max(0.01, Number(quantity) || 1);

    if (initial) {
      await updateShoppingItem(initial.id, {
        name: name.trim(),
        category,
        quantity: parsedQty,
        unit,
        target_storage_area_id: targetAreaId || null,
      });
    } else {
      await addShoppingItem({
        name: name.trim(),
        category,
        quantity: parsedQty,
        unit,
        target_storage_area_id: targetAreaId || null,
      });
    }

    setSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {initial ? 'Edit Shopping Item' : 'Add Shopping Item'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!initial && itemPresets.length > 0 && (
          <div className="mb-4">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="flex items-center gap-1 text-xs font-medium text-slate-500">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Saved Presets
              </p>
              <button
                type="button"
                onClick={() => setManagePresetsOpen(true)}
                className="text-xs font-semibold text-sky-700 hover:underline"
              >
                Manage
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {itemPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleApplyPreset(p.id)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-100"
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <label className="mb-1 block text-sm font-medium text-slate-700">Item Name</label>
            <input
              type="text"
              required
              autoFocus
              autoComplete="off"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameFocused(true);
              }}
              onFocus={() => setNameFocused(true)}
              onBlur={() => setNameFocused(false)}
              placeholder="e.g. Whole Milk, Chicken Breast"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-slate-900"
            />
            {nameFocused && nameSuggestions.length > 0 && (
              <ul className="absolute left-0 right-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                {nameSuggestions.map((s) => (
                  <li key={s.key}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleApplySuggestion(s);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="truncate font-semibold text-slate-900">{s.name}</span>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {s.category} · {s.unit}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Quantity</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Unit / Size</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                {!ITEM_UNITS.includes(unit as (typeof ITEM_UNITS)[number]) && (
                  <option value={unit}>{unit}</option>
                )}
                {ITEM_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                {!allCategories.includes(category) && (
                  <option value={category}>{category}</option>
                )}
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Default Storage
              </label>
              <select
                value={targetAreaId}
                onChange={(e) => setTargetAreaId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="">Ask on restock</option>
                {storageAreas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
              {saving ? 'Saving…' : initial ? 'Save Changes' : 'Add to List'}
            </button>
          </div>
        </form>
      </div>
      {managePresetsOpen && <ManagePresetsModal onClose={() => setManagePresetsOpen(false)} />}
    </div>
  );
}
