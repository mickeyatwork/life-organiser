import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { DEFAULT_ITEM_UNIT, ITEM_UNITS, getAllCategories } from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import type { ItemPreset } from '../../types/database';

interface ManagePresetsModalProps {
  onClose: () => void;
}

export function ManagePresetsModal({ onClose }: ManagePresetsModalProps) {
  const { preferences } = useAuth();
  const { storageAreas, itemPresets, savePreset, updatePreset, deletePreset } = useData();
  const allCategories = getAllCategories(
    preferences.customCategories,
    preferences.shoppingCategoryOrder,
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Other');
  const [unit, setUnit] = useState<string>(DEFAULT_ITEM_UNIT);
  const [minQty, setMinQty] = useState('1');
  const [areaId, setAreaId] = useState('');
  const [saving, setSaving] = useState(false);

  const areaNameMap = useMemo(
    () => new Map(storageAreas.map((a) => [a.id, a.name])),
    [storageAreas],
  );

  const resetForm = () => {
    setEditingId(null);
    setCreating(false);
    setName('');
    setCategory('Other');
    setUnit(DEFAULT_ITEM_UNIT);
    setMinQty('1');
    setAreaId('');
  };

  const startCreate = () => {
    setEditingId(null);
    setCreating(true);
    setName('');
    setCategory('Other');
    setUnit(DEFAULT_ITEM_UNIT);
    setMinQty('1');
    setAreaId('');
  };

  const startEdit = (preset: ItemPreset) => {
    setCreating(false);
    setEditingId(preset.id);
    setName(preset.name);
    setCategory(preset.category);
    setUnit(preset.default_unit);
    setMinQty(String(preset.default_min_quantity));
    setAreaId(preset.default_storage_area_id ?? '');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const parsedMin = Math.max(0, Number(minQty) || 0);

    if (editingId) {
      await updatePreset(editingId, {
        name: name.trim(),
        category,
        default_unit: unit,
        default_min_quantity: parsedMin,
        default_storage_area_id: areaId || null,
      });
    } else {
      await savePreset({
        name: name.trim(),
        category,
        default_unit: unit,
        default_min_quantity: parsedMin,
        default_storage_area_id: areaId || null,
      });
    }

    setSaving(false);
    resetForm();
  };

  const handleDelete = async (preset: ItemPreset) => {
    if (!window.confirm(`Delete preset "${preset.name}"?`)) return;
    if (editingId === preset.id) resetForm();
    await deletePreset(preset.id);
  };

  const showForm = creating || Boolean(editingId);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-amber-500" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Manage Presets</h2>
              <p className="text-xs text-slate-500">
                Edit or remove saved quick-add defaults for inventory &amp; shopping
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {showForm ? (
            <form
              onSubmit={handleSubmit}
              className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {editingId ? 'Edit Preset' : 'New Preset'}
                </p>
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Cancel
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Item Name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Whole Milk, Eggs"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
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
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Default Unit
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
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

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Low Alert ≤
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={minQty}
                    onChange={(e) => setMinQty(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Default Area
                  </label>
                  <select
                    value={areaId}
                    onChange={(e) => setAreaId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="">None</option>
                    {storageAreas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Preset'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={startCreate}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                New Preset
              </button>
            </div>
          )}

          {itemPresets.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
              No saved presets yet. Create one above or check &quot;Save as a quick-add preset&quot;
              when adding an item.
            </p>
          ) : (
            <div className="space-y-2">
              {itemPresets.map((preset) => {
                const areaName = preset.default_storage_area_id
                  ? areaNameMap.get(preset.default_storage_area_id)
                  : null;
                return (
                  <div
                    key={preset.id}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                      editingId === preset.id
                        ? 'border-sky-300 bg-sky-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">{preset.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {preset.category} · {preset.default_unit}
                        {preset.default_min_quantity > 0
                          ? ` · Low ≤ ${preset.default_min_quantity}`
                          : ''}
                        {areaName ? ` · ${areaName}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(preset)}
                        aria-label={`Edit ${preset.name}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(preset)}
                        aria-label={`Delete ${preset.name}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-100 p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
