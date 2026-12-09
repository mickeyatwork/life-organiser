import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  PackageCheck,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DEFAULT_ITEM_UNIT, findMissingLowStockItems, formatQuantity } from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { ShoppingItemModal } from '../../components/shopping/ShoppingItemModal';
import { RestockReviewModal } from '../../components/shopping/RestockReviewModal';
import type { ShoppingListItem } from '../../types/database';

export function ShoppingListPage() {
  const { canEdit } = useAuth();
  const canEditShopping = canEdit('shopping');
  const {
    storageAreas,
    inventoryItems,
    itemPresets,
    shoppingListItems,
    addShoppingItem,
    toggleShoppingItem,
    deleteShoppingItem,
  } = useData();

  const [newItemName, setNewItemName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingListItem | null>(null);
  const [showRestockReview, setShowRestockReview] = useState(false);

  const areaNameMap = useMemo(
    () => new Map(storageAreas.map((a) => [a.id, a.name])),
    [storageAreas],
  );

  const missingLowStock = useMemo(
    () => findMissingLowStockItems(inventoryItems, shoppingListItems),
    [inventoryItems, shoppingListItems],
  );

  const unchecked = shoppingListItems.filter((s) => !s.is_checked);
  const checked = shoppingListItems.filter((s) => s.is_checked);

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newItemName.trim();
    if (!trimmed) return;

    // Auto-apply saved preset or existing inventory item defaults if name matches
    const matchedPreset = itemPresets.find(
      (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    const matchedInventory = !matchedPreset
      ? inventoryItems.find((i) => i.name.trim().toLowerCase() === trimmed.toLowerCase())
      : undefined;

    await addShoppingItem({
      name: trimmed,
      category: matchedPreset?.category ?? matchedInventory?.category ?? 'Other',
      quantity: 1,
      unit: matchedPreset?.default_unit ?? matchedInventory?.unit ?? DEFAULT_ITEM_UNIT,
      target_storage_area_id:
        matchedPreset?.default_storage_area_id ?? matchedInventory?.storage_area_id ?? null,
    });
    setNewItemName('');
  };

  const handlePullLowStock = async () => {
    for (const item of missingLowStock) {
      await addShoppingItem({
        name: item.name,
        category: item.category,
        quantity: Math.max(1, item.min_quantity || 1),
        unit: item.unit,
        inventory_item_id: item.id,
        target_storage_area_id: item.storage_area_id,
      });
    }
    setNotice(`Added ${missingLowStock.length} low-stock item(s) to your list.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">Shopping List</h1>
            {!canEditShopping && (
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                View only
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Check off items while shopping, then review &amp; restock into inventory when home
          </p>
        </div>

        {canEditShopping && (
          <div className="flex flex-wrap items-center gap-2">
            {missingLowStock.length > 0 && (
              <button
                type="button"
                onClick={() => void handlePullLowStock()}
                className="flex items-center gap-1.5 rounded-xl bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-200"
              >
                <Sparkles className="h-4 w-4" />
                Add {missingLowStock.length} Low-Stock
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Add with Details
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {canEditShopping && (
        <form onSubmit={handleQuickAdd} className="flex gap-2">
          <input
            type="text"
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            placeholder="Quick-add item (matches saved presets automatically)…"
            className="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-2xs outline-none focus:border-slate-900"
          />
          <button
            type="submit"
            className="flex items-center gap-1 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </form>
      )}

      {shoppingListItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">Your shopping list is empty</p>
          <p className="mt-1 text-xs text-slate-500">
            Quick-add items above, use &quot;Add with Details&quot; for size/storage, or pull low-stock items.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            {unchecked.map((item) => {
              const targetAreaName = item.target_storage_area_id
                ? areaNameMap.get(item.target_storage_area_id)
                : null;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs"
                >
                  <button
                    type="button"
                    disabled={!canEditShopping}
                    onClick={() => void toggleShoppingItem(item.id, true)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 border-slate-300" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>
                          {formatQuantity(item.quantity, item.unit)} · {item.category}
                        </span>
                        {targetAreaName && (
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                            → {targetAreaName}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  {canEditShopping && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditingItem(item)}
                        aria-label={`Edit ${item.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteShoppingItem(item.id)}
                        aria-label="Remove item"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {checked.length > 0 && (
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Checked ({checked.length})
                </p>
                {canEditShopping && (
                  <button
                    type="button"
                    onClick={() => setShowRestockReview(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <PackageCheck className="h-4 w-4" />
                    Review &amp; Restock ({checked.length})
                  </button>
                )}
              </div>

              {checked.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 opacity-75"
                >
                  <button
                    type="button"
                    onClick={() => void toggleShoppingItem(item.id, false)}
                    className="flex flex-1 items-center gap-3 text-left"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-600 line-through">{item.name}</p>
                      <p className="text-xs text-slate-400">
                        {formatQuantity(item.quantity, item.unit)}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteShoppingItem(item.id)}
                    aria-label="Remove item"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showAddModal && <ShoppingItemModal onClose={() => setShowAddModal(false)} />}

      {editingItem && (
        <ShoppingItemModal initial={editingItem} onClose={() => setEditingItem(null)} />
      )}

      {showRestockReview && (
        <RestockReviewModal
          checkedItems={checked}
          onClose={() => setShowRestockReview(false)}
          onComplete={(restockedCount, clearedCount, uncheckedCount) => {
            setShowRestockReview(false);
            const parts: string[] = [];
            if (restockedCount > 0) parts.push(`restocked ${restockedCount} item(s)`);
            if (clearedCount > 0) parts.push(`cleared ${clearedCount}`);
            if (uncheckedCount > 0) parts.push(`unchecked ${uncheckedCount} back to your list`);
            if (parts.length > 0) {
              const msg = parts.join(', ');
              setNotice(`${msg.charAt(0).toUpperCase() + msg.slice(1)}.`);
            }
          }}
        />
      )}
    </div>
  );
}
