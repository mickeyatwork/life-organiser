import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Layers, Plus, Search, Sparkles, Table2 } from 'lucide-react';
import {
  findDuplicateInventoryGroups,
  getExpiryInfo,
  isLowStock,
} from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { StorageAreaIcon, getStorageAreaLabel } from '../../components/inventory/StorageAreaBadge';
import { StorageAreaModal } from '../../components/inventory/StorageAreaModal';
import { InventoryItemRow } from '../../components/inventory/InventoryItemRow';
import { InventoryReportTable } from '../../components/inventory/InventoryReportTable';
import { AddItemModal } from '../../components/inventory/AddItemModal';
import { ManagePresetsModal } from '../../components/inventory/ManagePresetsModal';
import type { InventoryItem } from '../../types/database';

type FilterMode = 'areas' | 'report' | 'all' | 'expiring' | 'low';

export function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialFilter = (searchParams.get('filter') as FilterMode) || 'areas';

  const { canEdit } = useAuth();
  const canEditInventory = canEdit('inventory');
  const { storageAreas, inventoryItems, addStorageArea, mergeDuplicateInventoryItems } = useData();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>(initialFilter);
  const [showAreaModal, setShowAreaModal] = useState(false);
  const [showPresetsModal, setShowPresetsModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [merging, setMerging] = useState(false);

  const duplicateGroups = useMemo(
    () => findDuplicateInventoryGroups(inventoryItems),
    [inventoryItems],
  );

  const areaNameMap = useMemo(
    () => new Map(storageAreas.map((a) => [a.id, a.name])),
    [storageAreas],
  );

  const handleFilterChange = (next: FilterMode) => {
    setFilter(next);
    if (next === 'areas') {
      setSearchParams({});
    } else {
      setSearchParams({ filter: next });
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventoryItems.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'expiring') {
        const exp = getExpiryInfo(item.expires_on);
        return exp.status === 'expired' || exp.status === 'use_soon';
      }
      if (filter === 'low') {
        return isLowStock(item, inventoryItems);
      }
      return true;
    });
  }, [inventoryItems, search, filter]);

  const showReport = filter === 'report';
  const showItemsList = !showReport && (search.trim().length > 0 || filter !== 'areas');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">Inventory</h1>
            {!canEditInventory && (
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                View only
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">Manage your fridges, freezers, cupboards & pantries</p>
        </div>
        {canEditInventory && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPresetsModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Sparkles className="h-4 w-4 text-amber-500" />
              Presets
            </button>
            <button
              type="button"
              onClick={() => setShowAreaModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Add Area
            </button>
          </div>
        )}
      </div>

      {/* Search & Filter Pills */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search all items by name or category…"
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm shadow-2xs outline-none focus:border-slate-900"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'areas', label: 'Storage Areas' },
              { id: 'report', label: 'Full Overview' },
              { id: 'all', label: `All Items (${inventoryItems.length})` },
              { id: 'expiring', label: 'Use Soon / Expired' },
              { id: 'low', label: 'Low Stock' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleFilterChange(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.id === 'report' && <Table2 className="h-3.5 w-3.5" />}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {canEditInventory && duplicateGroups.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <span>
            {duplicateGroups.length} duplicate item group
            {duplicateGroups.length === 1 ? '' : 's'} found (e.g.{' '}
            <strong>{duplicateGroups[0][0].name}</strong>). Combine matching items in the same
            storage area?
          </span>
          <button
            type="button"
            disabled={merging}
            onClick={async () => {
              setMerging(true);
              await mergeDuplicateInventoryItems();
              setMerging(false);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-sky-700 px-3 py-1.5 font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
          >
            <Layers className="h-3.5 w-3.5" />
            {merging ? 'Merging…' : 'Merge Duplicates'}
          </button>
        </div>
      )}

      {showReport ? (
        <InventoryReportTable search={search} onEdit={setEditingItem} />
      ) : showItemsList ? (
        <div className="space-y-2">
          {filteredItems.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No matching items found.
            </p>
          ) : (
            filteredItems.map((item) => (
              <InventoryItemRow
                key={item.id}
                item={item}
                areaName={areaNameMap.get(item.storage_area_id)}
                onEdit={setEditingItem}
              />
            ))
          )}
        </div>
      ) : storageAreas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">No storage areas yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Create areas like "Kitchen Fridge", "Garage Freezer", or "Spice Cupboard".
          </p>
          <button
            type="button"
            onClick={() => setShowAreaModal(true)}
            className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
          >
            + Add Storage Area
          </button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {storageAreas.map((area) => {
            const areaItems = inventoryItems.filter((i) => i.storage_area_id === area.id);
            const expiringCount = areaItems.filter((i) => {
              const s = getExpiryInfo(i.expires_on).status;
              return s === 'expired' || s === 'use_soon';
            }).length;
            const lowCount = areaItems.filter((i) => isLowStock(i, inventoryItems)).length;

            return (
              <Link
                key={area.id}
                to={`/inventory/${area.id}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-slate-400"
              >
                <div className="flex items-start gap-3">
                  <StorageAreaIcon type={area.type} />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-bold text-slate-900">{area.name}</h2>
                    <p className="text-xs text-slate-500">{getStorageAreaLabel(area.type)}</p>
                    {area.notes && (
                      <p className="mt-1 truncate text-xs text-slate-400">{area.notes}</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
                  <span className="font-semibold text-slate-700">
                    {areaItems.length} item{areaItems.length === 1 ? '' : 's'}
                  </span>
                  {expiringCount > 0 && (
                    <span className="rounded-full bg-orange-100 px-2 py-0.5 font-semibold text-orange-800">
                      {expiringCount} expiring
                    </span>
                  )}
                  {lowCount > 0 && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                      {lowCount} low
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {showAreaModal && (
        <StorageAreaModal
          onClose={() => setShowAreaModal(false)}
          onSave={async (data) => {
            await addStorageArea(data);
          }}
        />
      )}

      {showPresetsModal && <ManagePresetsModal onClose={() => setShowPresetsModal(false)} />}

      {editingItem && (
        <AddItemModal
          defaultStorageAreaId={editingItem.storage_area_id}
          initialItem={editingItem}
          onClose={() => setEditingItem(null)}
        />
      )}
    </div>
  );
}
