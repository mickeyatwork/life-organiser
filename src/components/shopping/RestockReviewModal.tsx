import { useState, type FormEvent } from 'react';
import { CheckSquare, PackageCheck, X } from 'lucide-react';
import { ITEM_UNITS, getAllCategories } from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData, type RestockEntry } from '../../contexts/DataContext';
import type { ShoppingListItem } from '../../types/database';

interface RestockReviewModalProps {
  checkedItems: ShoppingListItem[];
  onClose: () => void;
  onComplete: (restockedCount: number, clearedCount: number, uncheckedCount: number) => void;
}

interface DraftRow {
  shoppingItemId: string;
  inventoryItemId: string | null;
  name: string;
  category: string;
  quantity: string;
  unit: string;
  destination: string; // storage_area_id, '__clear__', or '__uncheck__'
  previousDestination: string;
  expiresOn: string;
  saveAsPreset: boolean;
}

export function RestockReviewModal({
  checkedItems,
  onClose,
  onComplete,
}: RestockReviewModalProps) {
  const { preferences } = useAuth();
  const { storageAreas, itemPresets, restockShoppingItems } = useData();
  const [submitting, setSubmitting] = useState(false);

  const allCategories = getAllCategories(
    preferences.customCategories,
    preferences.shoppingCategoryOrder,
  );

  const [rows, setRows] = useState<DraftRow[]>(() =>
    checkedItems.map((item) => {
      const matchedPreset = itemPresets.find(
        (p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase(),
      );
      const defaultArea =
        item.target_storage_area_id ?? matchedPreset?.default_storage_area_id ?? '';
      const resolvedDestination = defaultArea || (storageAreas[0]?.id ?? '__clear__');
      return {
        shoppingItemId: item.id,
        inventoryItemId: item.inventory_item_id,
        name: item.name,
        category: item.category,
        quantity: String(item.quantity),
        unit: item.unit,
        destination: resolvedDestination,
        previousDestination: resolvedDestination,
        expiresOn: '',
        saveAsPreset: false,
      };
    }),
  );

  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkDestination, setBulkDestination] = useState('');
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

  const updateRow = (index: number, patch: Partial<DraftRow>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const toggleSelectRow = (shoppingItemId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(shoppingItemId)) {
        next.delete(shoppingItemId);
      } else {
        next.add(shoppingItemId);
      }
      return next;
    });
    setBulkNotice(null);
  };

  const allSelected = rows.length > 0 && selectedIds.size === rows.length;

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(rows.map((r) => r.shoppingItemId)));
    }
    setBulkNotice(null);
  };

  const handleApplyBulk = () => {
    if (selectedIds.size === 0 || (!bulkDestination && !bulkCategory)) return;
    const count = selectedIds.size;
    setRows((prev) =>
      prev.map((row) => {
        if (!selectedIds.has(row.shoppingItemId)) return row;
        const patch: Partial<DraftRow> = {};
        if (bulkDestination) {
          patch.destination = bulkDestination;
          if (bulkDestination !== '__uncheck__') {
            patch.previousDestination = bulkDestination;
          }
        }
        if (bulkCategory) {
          patch.category = bulkCategory;
        }
        return { ...row, ...patch };
      }),
    );
    const changes: string[] = [];
    if (bulkDestination) {
      const areaName = storageAreas.find((a) => a.id === bulkDestination)?.name;
      changes.push(
        bulkDestination === '__clear__'
          ? 'just clear'
          : bulkDestination === '__uncheck__'
            ? 'uncheck'
            : (areaName ?? 'storage area'),
      );
    }
    if (bulkCategory) {
      changes.push(bulkCategory);
    }
    setBulkNotice(`Updated ${count} item${count === 1 ? '' : 's'} → ${changes.join(' · ')}.`);
    setSelectedIds(new Set());
    setBulkDestination('');
    setBulkCategory('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    const entries: RestockEntry[] = rows.map((row) => ({
      shoppingItemId: row.shoppingItemId,
      action:
        row.destination === '__uncheck__'
          ? 'uncheck'
          : row.destination === '__clear__'
            ? 'clear_only'
            : 'restock',
      inventoryItemId: row.inventoryItemId,
      targetStorageAreaId:
        row.destination === '__clear__' || row.destination === '__uncheck__'
          ? null
          : row.destination,
      name: row.name,
      category: row.category,
      quantity: Math.max(0.01, Number(row.quantity) || 1),
      unit: row.unit,
      expiresOn: row.expiresOn || null,
      saveAsPreset: row.saveAsPreset,
    }));

    const restockedCount = await restockShoppingItems(entries);
    const uncheckedCount = entries.filter((e) => e.action === 'uncheck').length;
    const clearedCount = entries.length - restockedCount - uncheckedCount;
    setSubmitting(false);
    onComplete(restockedCount, clearedCount, uncheckedCount);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Restock Review</h2>
              <p className="text-xs text-slate-500">
                Confirm quantities, types, and where each purchased item goes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setMultiSelectMode((prev) => {
                    if (prev) {
                      setSelectedIds(new Set());
                      setBulkDestination('');
                      setBulkCategory('');
                      setBulkNotice(null);
                    }
                    return !prev;
                  });
                }}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  multiSelectMode
                    ? 'border-sky-600 bg-sky-50 text-sky-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                {multiSelectMode ? 'Done Selecting' : 'Multi-select'}
              </button>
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

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          {multiSelectMode && (
            <div className="space-y-2.5 border-b border-sky-200 bg-sky-50/80 px-5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-100"
                  >
                    {allSelected ? 'Deselect All' : 'Select All'}
                  </button>
                  <span className="text-xs font-semibold text-sky-900">
                    {selectedIds.size} of {rows.length} selected
                  </span>
                </div>
                {bulkNotice && (
                  <span className="text-xs font-medium text-emerald-800">{bulkNotice}</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkDestination}
                  onChange={(e) => setBulkDestination(e.target.value)}
                  aria-label="Bulk storage area"
                  className="min-w-[150px] flex-1 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="">Storage area (no change)</option>
                  {storageAreas.map((area) => (
                    <option key={area.id} value={area.id}>
                      Put in: {area.name}
                    </option>
                  ))}
                  <option value="__clear__">Don&apos;t add to inventory (just clear)</option>
                  <option value="__uncheck__">Uncheck (keep on shopping list)</option>
                </select>

                <select
                  value={bulkCategory}
                  onChange={(e) => setBulkCategory(e.target.value)}
                  aria-label="Bulk item type"
                  className="min-w-[140px] flex-1 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="">Item type (no change)</option>
                  {allCategories.map((c) => (
                    <option key={c} value={c}>
                      Type: {c}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleApplyBulk}
                  disabled={selectedIds.size === 0 || (!bulkDestination && !bulkCategory)}
                  className="rounded-xl bg-sky-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-40"
                >
                  Apply to Selected
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            {rows.map((row, idx) => {
              const isUnchecking = row.destination === '__uncheck__';
              const isClearingOnly = row.destination === '__clear__';
              const showRestockFields = !isClearingOnly && !isUnchecking;
              const isSelected = selectedIds.has(row.shoppingItemId);
              return (
                <div
                  key={row.shoppingItemId}
                  className={`space-y-3 rounded-2xl border p-3.5 transition ${
                    multiSelectMode && isSelected
                      ? 'border-sky-400 bg-sky-50/40 ring-2 ring-sky-100'
                      : isUnchecking
                        ? 'border-amber-200 bg-amber-50/50 opacity-80'
                        : isClearingOnly
                          ? 'border-slate-200 bg-slate-50 opacity-80'
                          : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-2.5">
                      {multiSelectMode ? (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(row.shoppingItemId)}
                          aria-label={`Select ${row.name} for bulk edit`}
                          className="h-4 w-4 rounded border-sky-400 text-sky-600"
                        />
                      ) : (
                        <input
                          type="checkbox"
                          checked={!isUnchecking}
                          onChange={(e) => {
                            if (e.target.checked) {
                              updateRow(idx, {
                                destination:
                                  row.previousDestination !== '__uncheck__'
                                    ? row.previousDestination
                                    : (storageAreas[0]?.id ?? '__clear__'),
                              });
                            } else {
                              updateRow(idx, {
                                previousDestination: row.destination,
                                destination: '__uncheck__',
                              });
                            }
                          }}
                          aria-label={`Include ${row.name} in restock`}
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                        />
                      )}
                      <span
                        className={`text-sm font-bold ${
                          isUnchecking ? 'text-slate-500 line-through' : 'text-slate-900'
                        }`}
                      >
                        {row.name}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {row.category}
                      </span>
                    </label>
                    <select
                      value={row.destination}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateRow(idx, {
                          destination: val,
                          ...(val !== '__uncheck__' ? { previousDestination: val } : {}),
                        });
                      }}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      {storageAreas.map((area) => (
                        <option key={area.id} value={area.id}>
                          Put in: {area.name}
                        </option>
                      ))}
                      <option value="__clear__">Don&apos;t add to inventory (just clear)</option>
                      <option value="__uncheck__">Uncheck (keep on shopping list)</option>
                    </select>
                  </div>

                  {isUnchecking && (
                    <p className="text-xs text-amber-800">
                      Will be unchecked and kept on your shopping list without restocking inventory.
                    </p>
                  )}

                  {showRestockFields && (
                    <>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">
                            Qty
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={row.quantity}
                            onChange={(e) => updateRow(idx, { quantity: e.target.value })}
                            className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">
                            Unit
                          </label>
                          <select
                            value={row.unit}
                            onChange={(e) => updateRow(idx, { unit: e.target.value })}
                            className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                          >
                            {!ITEM_UNITS.includes(row.unit as (typeof ITEM_UNITS)[number]) && (
                              <option value={row.unit}>{row.unit}</option>
                            )}
                            {ITEM_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">
                            Type
                          </label>
                          <select
                            value={row.category}
                            onChange={(e) => updateRow(idx, { category: e.target.value })}
                            className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                          >
                            {!allCategories.includes(row.category) && (
                              <option value={row.category}>{row.category}</option>
                            )}
                            {allCategories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">
                            Best Before
                          </label>
                          <input
                            type="date"
                            value={row.expiresOn}
                            onChange={(e) => updateRow(idx, { expiresOn: e.target.value })}
                            className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      {!row.inventoryItemId && (
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={row.saveAsPreset}
                            onChange={(e) => updateRow(idx, { saveAsPreset: e.target.checked })}
                            className="h-3.5 w-3.5 rounded border-slate-300"
                          />
                          Remember default unit &amp; storage area as a preset
                        </label>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 p-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <PackageCheck className="h-4 w-4" />
              {submitting ? 'Restocking…' : 'Confirm Restock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
