import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Layers, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { findDuplicateInventoryGroups } from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { StorageAreaIcon, getStorageAreaLabel } from '../../components/inventory/StorageAreaBadge';
import { StorageAreaModal } from '../../components/inventory/StorageAreaModal';
import { AddItemModal } from '../../components/inventory/AddItemModal';
import { InventoryItemRow } from '../../components/inventory/InventoryItemRow';
import type { InventoryItem } from '../../types/database';

export function StorageAreaPage() {
  const { areaId } = useParams<{ areaId: string }>();
  const navigate = useNavigate();
  const { canEdit } = useAuth();
  const canEditInventory = canEdit('inventory');
  const {
    storageAreas,
    inventoryItems,
    updateStorageArea,
    deleteStorageArea,
    mergeDuplicateInventoryItems,
  } = useData();

  const area = storageAreas.find((a) => a.id === areaId);
  const [search, setSearch] = useState('');
  const [showAddItem, setShowAddItem] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editingArea, setEditingArea] = useState(false);
  const [merging, setMerging] = useState(false);

  const areaItems = useMemo(
    () => inventoryItems.filter((i) => i.storage_area_id === areaId),
    [inventoryItems, areaId],
  );

  const duplicateGroups = useMemo(() => findDuplicateInventoryGroups(areaItems), [areaItems]);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return areaItems.filter(
      (i) => !q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q),
    );
  }, [areaItems, search]);

  if (!area) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-slate-800">Storage area not found</p>
        <Link
          to="/inventory"
          className="mt-3 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Inventory
        </Link>
      </div>
    );
  }

  const handleDeleteArea = async () => {
    if (!window.confirm(`Delete "${area.name}" and all items inside it?`)) return;
    await deleteStorageArea(area.id);
    navigate('/inventory', { replace: true });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/inventory"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <StorageAreaIcon type={area.type} />
          <div>
            <h1 className="text-xl font-bold text-slate-900">{area.name}</h1>
            <p className="text-xs text-slate-500">
              {getStorageAreaLabel(area.type)}
              {area.notes ? ` · ${area.notes}` : ''}
            </p>
          </div>
        </div>

        {canEditInventory ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingArea(true)}
              aria-label="Edit storage area"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteArea()}
              aria-label="Delete storage area"
              className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowAddItem(true)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Add Item
            </button>
          </div>
        ) : (
          <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
            View only
          </span>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Filter items in ${area.name}…`}
          className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm shadow-2xs outline-none focus:border-slate-900"
        />
      </div>

      {canEditInventory && duplicateGroups.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <span>
            Duplicate entries found in {area.name} (e.g.{' '}
            <strong>{duplicateGroups[0][0].name}</strong>). Combine them to sum quantities?
          </span>
          <button
            type="button"
            disabled={merging}
            onClick={async () => {
              setMerging(true);
              await mergeDuplicateInventoryItems(area.id);
              setMerging(false);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-sky-700 px-3 py-1.5 font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
          >
            <Layers className="h-3.5 w-3.5" />
            {merging ? 'Merging…' : 'Merge Duplicates'}
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            {search ? 'No matching items in this area.' : `${area.name} is empty.`}
          </p>
          {!search && (
            <button
              type="button"
              onClick={() => setShowAddItem(true)}
              className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              + Add First Item
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <InventoryItemRow key={item.id} item={item} onEdit={setEditingItem} />
          ))}
        </div>
      )}

      {showAddItem && (
        <AddItemModal defaultStorageAreaId={area.id} onClose={() => setShowAddItem(false)} />
      )}

      {editingItem && (
        <AddItemModal
          defaultStorageAreaId={area.id}
          initialItem={editingItem}
          onClose={() => setEditingItem(null)}
        />
      )}

      {editingArea && (
        <StorageAreaModal
          initial={area}
          onClose={() => setEditingArea(false)}
          onSave={async (data) => {
            await updateStorageArea(area.id, data);
          }}
        />
      )}
    </div>
  );
}
