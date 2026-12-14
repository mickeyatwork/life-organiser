import { useState } from 'react';
import {
  ArrowRightLeft,
  Minus,
  MoreVertical,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import {
  computeStepAmount,
  formatQuantity,
  getExpiryInfo,
  isLowStock,
} from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import type { InventoryItem } from '../../types/database';

interface InventoryItemRowProps {
  item: InventoryItem;
  areaName?: string;
  onEdit: (item: InventoryItem) => void;
}

export function InventoryItemRow({ item, areaName, onEdit }: InventoryItemRowProps) {
  const { canEdit } = useAuth();
  const canEditInventory = canEdit('inventory');
  const {
    storageAreas,
    inventoryItems,
    updateInventoryItem,
    deleteInventoryItem,
    addShoppingItem,
  } = useData();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moving, setMoving] = useState(false);

  const expiry = getExpiryInfo(item.expires_on);
  const low = isLowStock(item, inventoryItems);
  const step = computeStepAmount(item.unit);

  const adjustQuantity = (delta: number) => {
    const next = Math.max(0, Number((item.quantity + delta).toFixed(2)));
    void updateInventoryItem(item.id, { quantity: next });
  };

  const handleAddToShoppingList = async () => {
    await addShoppingItem({
      name: item.name,
      category: item.category,
      quantity: Math.max(1, item.min_quantity || 1),
      unit: item.unit,
      inventory_item_id: item.id,
      target_storage_area_id: item.storage_area_id,
    });
    setMenuOpen(false);
  };

  const handleMoveToArea = async (targetAreaId: string) => {
    await updateInventoryItem(item.id, { storage_area_id: targetAreaId });
    setMoving(false);
    setMenuOpen(false);
  };

  return (
    <div className="relative flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-semibold text-slate-900">{item.name}</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {item.category}
          </span>
          {areaName && (
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
              {areaName}
            </span>
          )}
          {item.auto_restock === false && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
              One-off
            </span>
          )}
          {low && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              Low stock
            </span>
          )}
          {expiry.status === 'expired' && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
              {expiry.label}
            </span>
          )}
          {expiry.status === 'use_soon' && (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-800">
              {expiry.label}
            </span>
          )}
          {expiry.status === 'fresh' && expiry.label && (
            <span className="text-[11px] text-slate-400">{expiry.label}</span>
          )}
        </div>

        {item.notes && <p className="mt-0.5 text-xs text-slate-500">{item.notes}</p>}

        {canEditInventory && item.quantity === 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-slate-600">
              {item.auto_restock === false ? 'Finished!' : 'Used up!'}
            </span>
            {item.auto_restock !== false && (
              <button
                type="button"
                onClick={() => void handleAddToShoppingList()}
                className="rounded-lg bg-sky-600 px-2.5 py-1 font-semibold text-white hover:bg-sky-700"
              >
                + Shopping List
              </button>
            )}
            <button
              type="button"
              onClick={() => void deleteInventoryItem(item.id)}
              className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-200"
            >
              Remove
            </button>
          </div>
        )}
      </div>

      {/* Quantity Steppers & Actions */}
      <div className="flex items-center justify-between gap-2 sm:justify-end">
        {canEditInventory ? (
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => adjustQuantity(-step)}
              aria-label={`Decrease ${item.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs hover:bg-slate-100 active:scale-95"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-[4.5rem] px-2 text-center text-sm font-semibold text-slate-900">
              {formatQuantity(item.quantity, item.unit)}
            </span>
            <button
              type="button"
              onClick={() => adjustQuantity(step)}
              aria-label={`Increase ${item.name}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs hover:bg-slate-100 active:scale-95"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-800">
            {formatQuantity(item.quantity, item.unit)}
          </span>
        )}

        {canEditInventory && (
          <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((o) => !o);
              setMoving(false);
            }}
            aria-label="Item actions"
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              {!moving ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit(item);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Item
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddToShoppingList()}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    Add to Shopping List
                  </button>
                  {storageAreas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setMoving(true)}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      Move to Area…
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void deleteInventoryItem(item.id);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </>
              ) : (
                <div className="space-y-1">
                  <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">Move to:</p>
                  {storageAreas
                    .filter((a) => a.id !== item.storage_area_id)
                    .map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => void handleMoveToArea(a.id)}
                        className="block w-full truncate rounded-lg px-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {a.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
