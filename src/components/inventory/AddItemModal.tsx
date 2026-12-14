import { useState, type FormEvent } from 'react';
import { Camera, Sparkles, X } from 'lucide-react';
import {
  DEFAULT_ITEM_UNIT,
  ITEM_UNITS,
  getAllCategories,
  type BarcodeProductInfo,
} from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import type { InventoryItem } from '../../types/database';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ManagePresetsModal } from './ManagePresetsModal';

interface AddItemModalProps {
  defaultStorageAreaId: string;
  initialItem?: InventoryItem | null;
  onClose: () => void;
}

export function AddItemModal({
  defaultStorageAreaId,
  initialItem,
  onClose,
}: AddItemModalProps) {
  const { preferences } = useAuth();
  const { storageAreas, itemPresets, addInventoryItem, updateInventoryItem, savePreset } =
    useData();
  const allCategories = getAllCategories(
    preferences.customCategories,
    preferences.shoppingCategoryOrder,
  );

  const [storageAreaId, setStorageAreaId] = useState(
    initialItem?.storage_area_id ?? defaultStorageAreaId,
  );
  const [name, setName] = useState(initialItem?.name ?? '');
  const [category, setCategory] = useState(initialItem?.category ?? 'Other');
  const [quantity, setQuantity] = useState(initialItem ? String(initialItem.quantity) : '1');
  const [unit, setUnit] = useState(initialItem?.unit ?? DEFAULT_ITEM_UNIT);
  const [minQuantity, setMinQuantity] = useState(
    initialItem ? String(initialItem.min_quantity) : '0',
  );
  const [autoRestock, setAutoRestock] = useState(initialItem?.auto_restock !== false);
  const [expiresOn, setExpiresOn] = useState(initialItem?.expires_on ?? '');
  const [barcode, setBarcode] = useState(initialItem?.barcode ?? '');
  const [notes, setNotes] = useState(initialItem?.notes ?? '');
  const [saveAsPreset, setSaveAsPreset] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [managePresetsOpen, setManagePresetsOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleApplyPreset = (presetId: string) => {
    const preset = itemPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setName(preset.name);
    setCategory(preset.category);
    setUnit(preset.default_unit);
    setMinQuantity(String(preset.default_min_quantity));
    if (preset.default_storage_area_id) {
      setStorageAreaId(preset.default_storage_area_id);
    }
  };

  const handleBarcodeDetected = (code: string, product: BarcodeProductInfo | null) => {
    setScannerOpen(false);
    setBarcode(code);
    if (product) {
      setName(product.name);
      setCategory(product.category);
      setScanNotice(`Matched "${product.name}" from barcode ${code}`);
    } else {
      setScanNotice(`Scanned ${code} (not found in Open Food Facts — enter name manually).`);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !storageAreaId) return;
    setSaving(true);

    const parsedQty = Math.max(0, Number(quantity) || 0);
    const parsedMin = autoRestock ? Math.max(0, Number(minQuantity) || 0) : 0;

    if (initialItem) {
      await updateInventoryItem(initialItem.id, {
        storage_area_id: storageAreaId,
        name: name.trim(),
        category,
        quantity: parsedQty,
        unit,
        min_quantity: parsedMin,
        auto_restock: autoRestock,
        expires_on: expiresOn || null,
        barcode: barcode || null,
        notes: notes.trim() || null,
      });
    } else {
      await addInventoryItem({
        storage_area_id: storageAreaId,
        name: name.trim(),
        category,
        quantity: parsedQty,
        unit,
        min_quantity: parsedMin,
        auto_restock: autoRestock,
        expires_on: expiresOn || null,
        barcode: barcode || null,
        notes: notes.trim() || null,
      });
      if (saveAsPreset) {
        await savePreset({
          name: name.trim(),
          category,
          default_unit: unit,
          default_min_quantity: parsedMin,
          default_storage_area_id: storageAreaId,
        });
      }
    }

    setSaving(false);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
        <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {initialItem ? 'Edit Item' : 'Add Item'}
            </h2>
            <div className="flex items-center gap-2">
              {!initialItem && (
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Camera className="h-4 w-4" />
                  Scan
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

          {!initialItem && itemPresets.length > 0 && (
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="flex items-center gap-1 text-xs font-medium text-slate-500">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Quick-Add Presets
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

          {scanNotice && (
            <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              {scanNotice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Item Name</label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Whole Milk, Frozen Peas"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Storage Area</label>
                <select
                  value={storageAreaId}
                  onChange={(e) => setStorageAreaId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                >
                  {storageAreas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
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
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Quantity</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Unit</label>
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
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Low Alert ≤</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  disabled={!autoRestock}
                  value={autoRestock ? minQuantity : '0'}
                  onChange={(e) => setMinQuantity(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={!autoRestock}
                onChange={(e) => setAutoRestock(!e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              One-off item (don&apos;t flag as low stock or suggest restocking)
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Best Before <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  type="date"
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Notes <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Opened"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            {!initialItem && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={saveAsPreset}
                  onChange={(e) => setSaveAsPreset(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Save as a quick-add preset for next time
              </label>
            )}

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
                {saving ? 'Saving…' : initialItem ? 'Save Changes' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={handleBarcodeDetected}
        />
      )}

      {managePresetsOpen && <ManagePresetsModal onClose={() => setManagePresetsOpen(false)} />}
    </>
  );
}
