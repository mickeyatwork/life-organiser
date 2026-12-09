import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Layers,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  computeStepAmount,
  formatQuantity,
  getExpiryInfo,
  isLowStock,
} from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { getStorageAreaLabel } from './StorageAreaBadge';
import type { InventoryItem, StorageArea } from '../../types/database';

type SortField =
  | 'area'
  | 'name'
  | 'category'
  | 'quantity'
  | 'min_quantity'
  | 'expires_on'
  | 'status';
type SortDirection = 'asc' | 'desc';
type StatusFilter = 'all' | 'low' | 'expiring' | 'ok';

interface InventoryReportTableProps {
  search: string;
  onEdit: (item: InventoryItem) => void;
}

function getStatusSeverity(item: InventoryItem): number {
  const exp = getExpiryInfo(item.expires_on).status;
  if (exp === 'expired') return 0;
  if (exp === 'use_soon') return 1;
  if (isLowStock(item)) return 2;
  return 3;
}

function getStatusLabel(item: InventoryItem): string {
  const exp = getExpiryInfo(item.expires_on);
  if (exp.status === 'expired') return exp.label || 'Expired';
  if (exp.status === 'use_soon') return exp.label || 'Use soon';
  if (isLowStock(item)) return 'Low stock';
  return 'OK';
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function InventoryReportTable({ search, onEdit }: InventoryReportTableProps) {
  const { canEdit } = useAuth();
  const canEditInventory = canEdit('inventory');
  const { storageAreas, inventoryItems, updateInventoryItem, reorderStorageAreas } = useData();

  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [groupByArea, setGroupByArea] = useState(true);
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [showAreaOrderPanel, setShowAreaOrderPanel] = useState(false);

  const areaIndexMap = useMemo(
    () => new Map(storageAreas.map((a, idx) => [a.id, idx])),
    [storageAreas],
  );
  const areaMap = useMemo(
    () => new Map(storageAreas.map((a) => [a.id, a])),
    [storageAreas],
  );

  const categoriesInUse = useMemo(() => {
    const set = new Set(inventoryItems.map((i) => i.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [inventoryItems]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleMoveArea = async (areaId: string, delta: -1 | 1) => {
    const idx = storageAreas.findIndex((a) => a.id === areaId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= storageAreas.length) return;
    const nextOrder = storageAreas.map((a) => a.id);
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(target, 0, moved);
    await reorderStorageAreas(nextOrder);
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventoryItems.filter((item) => {
      if (areaFilter !== 'all' && item.storage_area_id !== areaFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;

      if (statusFilter !== 'all') {
        const exp = getExpiryInfo(item.expires_on).status;
        const low = isLowStock(item);
        const expiring = exp === 'expired' || exp === 'use_soon';
        if (statusFilter === 'low' && !low) return false;
        if (statusFilter === 'expiring' && !expiring) return false;
        if (statusFilter === 'ok' && (low || expiring)) return false;
      }

      if (q) {
        const areaName = areaMap.get(item.storage_area_id)?.name.toLowerCase() ?? '';
        const matches =
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.notes?.toLowerCase().includes(q) ?? false) ||
          areaName.includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [inventoryItems, areaFilter, categoryFilter, statusFilter, search, areaMap]);

  const sortedItems = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filteredItems].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'area': {
          const idxA = areaIndexMap.get(a.storage_area_id) ?? 999;
          const idxB = areaIndexMap.get(b.storage_area_id) ?? 999;
          cmp = idxA - idxB;
          if (cmp === 0) cmp = a.name.localeCompare(b.name);
          break;
        }
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'category':
          cmp = a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
          break;
        case 'quantity':
          cmp = a.quantity - b.quantity || a.name.localeCompare(b.name);
          break;
        case 'min_quantity':
          cmp = a.min_quantity - b.min_quantity || a.name.localeCompare(b.name);
          break;
        case 'expires_on': {
          const valA = a.expires_on ?? '9999-12-31';
          const valB = b.expires_on ?? '9999-12-31';
          cmp = valA.localeCompare(valB) || a.name.localeCompare(b.name);
          break;
        }
        case 'status':
          cmp = getStatusSeverity(a) - getStatusSeverity(b) || a.name.localeCompare(b.name);
          break;
      }
      return cmp * dir;
    });
  }, [filteredItems, sortField, sortDir, areaIndexMap]);

  const groupedSections = useMemo(() => {
    if (!groupByArea) return null;
    const byArea = new Map<string, InventoryItem[]>();
    for (const item of sortedItems) {
      const list = byArea.get(item.storage_area_id) ?? [];
      list.push(item);
      byArea.set(item.storage_area_id, list);
    }

    const sections: { area: StorageArea; items: InventoryItem[] }[] = [];
    for (const area of storageAreas) {
      const items = byArea.get(area.id) ?? [];
      if (items.length > 0 || (areaFilter === area.id && !search.trim())) {
        sections.push({ area, items });
      }
    }
    return sections;
  }, [groupByArea, sortedItems, storageAreas, areaFilter, search]);

  const hasActiveFilters =
    areaFilter !== 'all' || categoryFilter !== 'all' || statusFilter !== 'all';

  const handleResetFilters = () => {
    setAreaFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
  };

  const handleExportCsv = () => {
    const rows = groupByArea && groupedSections
      ? groupedSections.flatMap((s) => s.items)
      : sortedItems;
    const header = [
      'Storage Area',
      'Item',
      'Category',
      'Quantity',
      'Unit',
      'Low Alert',
      'One-Off',
      'Best Before',
      'Status',
      'Notes',
    ];
    const lines = [
      header.join(','),
      ...rows.map((item) =>
        [
          areaMap.get(item.storage_area_id)?.name ?? '',
          item.name,
          item.category,
          item.quantity,
          item.unit,
          item.min_quantity,
          item.auto_restock === false ? 'Yes' : 'No',
          item.expires_on ?? '',
          getStatusLabel(item),
          item.notes ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const adjustQuantity = (item: InventoryItem, delta: number) => {
    const next = Math.max(0, Number((item.quantity + delta).toFixed(2)));
    void updateInventoryItem(item.id, { quantity: next });
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-slate-900" />
    ) : (
      <ArrowDown className="h-3 w-3 text-slate-900" />
    );
  };

  const renderRow = (item: InventoryItem, showAreaColumn: boolean) => {
    const expiry = getExpiryInfo(item.expires_on);
    const low = isLowStock(item);
    const step = computeStepAmount(item.unit);
    const area = areaMap.get(item.storage_area_id);

    return (
      <tr key={item.id} className="border-t border-slate-100 hover:bg-slate-50/80">
        {showAreaColumn && (
          <td className="whitespace-nowrap px-3 py-2 text-xs font-medium text-slate-700">
            {area ? (
              <Link to={`/inventory/${area.id}`} className="text-sky-700 hover:underline">
                {area.name}
              </Link>
            ) : (
              '—'
            )}
          </td>
        )}
        <td className="px-3 py-2">
          <p className="text-xs font-semibold text-slate-900">{item.name}</p>
          {item.notes && <p className="text-[11px] text-slate-400">{item.notes}</p>}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">{item.category}</td>
        <td className="whitespace-nowrap px-3 py-2">
          {canEditInventory ? (
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5">
              <button
                type="button"
                onClick={() => adjustQuantity(item, -step)}
                aria-label={`Decrease ${item.name}`}
                className="flex h-5 w-5 items-center justify-center rounded bg-white text-slate-700 hover:bg-slate-100"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[3.5rem] px-1 text-center text-xs font-semibold text-slate-900">
                {formatQuantity(item.quantity, item.unit)}
              </span>
              <button
                type="button"
                onClick={() => adjustQuantity(item, step)}
                aria-label={`Increase ${item.name}`}
                className="flex h-5 w-5 items-center justify-center rounded bg-white text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <span className="text-xs font-semibold text-slate-800">
              {formatQuantity(item.quantity, item.unit)}
            </span>
          )}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">
          {item.auto_restock === false ? (
            <span className="text-slate-400">One-off</span>
          ) : item.min_quantity > 0 ? (
            `≤ ${formatQuantity(item.min_quantity, item.unit)}`
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">
          {item.expires_on ? (
            <span>{item.expires_on}</span>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <td className="whitespace-nowrap px-3 py-2">
          <div className="flex flex-wrap gap-1">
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
            {low && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                Low stock
              </span>
            )}
            {expiry.status !== 'expired' && expiry.status !== 'use_soon' && !low && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                OK
              </span>
            )}
          </div>
        </td>
        {canEditInventory && (
          <td className="whitespace-nowrap px-3 py-2 text-right">
            <button
              type="button"
              onClick={() => onEdit(item)}
              aria-label={`Edit ${item.name}`}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </td>
        )}
      </tr>
    );
  };

  const columnCount = (groupByArea ? 6 : 7) + (canEditInventory ? 1 : 0);

  return (
    <div className="space-y-3">
      {/* Report Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by storage area"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-slate-900"
          >
            <option value="all">All Storage Areas</option>
            {storageAreas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-slate-900"
          >
            <option value="all">All Categories</option>
            {categoriesInUse.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-slate-900"
          >
            <option value="all">All Statuses</option>
            <option value="low">Low Stock</option>
            <option value="expiring">Use Soon / Expired</option>
            <option value="ok">OK Only</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGroupByArea((g) => !g)}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              groupByArea
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {groupByArea ? 'Grouped by Area' : 'Flat Table'}
          </button>

          {canEditInventory && storageAreas.length > 1 && (
            <button
              type="button"
              onClick={() => setShowAreaOrderPanel((v) => !v)}
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                showAreaOrderPanel
                  ? 'border-sky-600 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Order Areas
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sortedItems.length === 0}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Optional Storage Area Reorder Panel */}
      {showAreaOrderPanel && canEditInventory && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold text-sky-950">
              Storage Area Display Order (saved automatically)
            </p>
            <button
              type="button"
              onClick={() => setShowAreaOrderPanel(false)}
              className="text-xs font-medium text-sky-800 hover:underline"
            >
              Done
            </button>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {storageAreas.map((area, idx) => (
              <div
                key={area.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-xs"
              >
                <span className="truncate font-medium text-slate-800">
                  {idx + 1}. {area.name}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => void handleMoveArea(area.id, -1)}
                    aria-label={`Move ${area.name} up`}
                    className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === storageAreas.length - 1}
                    onClick={() => void handleMoveArea(area.id, 1)}
                    aria-label={`Move ${area.name} down`}
                    className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary line */}
      <p className="px-1 text-xs text-slate-500">
        Showing <strong className="text-slate-700">{sortedItems.length}</strong> of{' '}
        {inventoryItems.length} item{inventoryItems.length === 1 ? '' : 's'}
        {storageAreas.length > 0 ? ` across ${storageAreas.length} storage areas` : ''}. Click any
        column header to sort.
      </p>

      {/* Spreadsheet Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <table className="w-full border-collapse text-left">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              {!groupByArea && (
                <th className="whitespace-nowrap px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleSort('area')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Storage Area
                    {renderSortIcon('area')}
                  </button>
                </th>
              )}
              <th className="whitespace-nowrap px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Item
                  {renderSortIcon('name')}
                </button>
              </th>
              <th className="whitespace-nowrap px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('category')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Category
                  {renderSortIcon('category')}
                </button>
              </th>
              <th className="whitespace-nowrap px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('quantity')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Qty
                  {renderSortIcon('quantity')}
                </button>
              </th>
              <th className="whitespace-nowrap px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('min_quantity')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Low Alert
                  {renderSortIcon('min_quantity')}
                </button>
              </th>
              <th className="whitespace-nowrap px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('expires_on')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Best Before
                  {renderSortIcon('expires_on')}
                </button>
              </th>
              <th className="whitespace-nowrap px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => handleSort('status')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  Status
                  {renderSortIcon('status')}
                </button>
              </th>
              {canEditInventory && <th className="px-3 py-2.5 text-right">Edit</th>}
            </tr>
          </thead>

          <tbody>
            {sortedItems.length === 0 ? (
              <tr>
                <td colSpan={columnCount} className="px-4 py-10 text-center text-sm text-slate-500">
                  No inventory items match the current filters.
                </td>
              </tr>
            ) : groupByArea && groupedSections ? (
              groupedSections.map(({ area, items }) => {
                const areaIdx = areaIndexMap.get(area.id) ?? 0;
                return (
                  <AreaGroupRows
                    key={area.id}
                    area={area}
                    items={items}
                    colSpan={columnCount}
                    canReorder={canEditInventory && storageAreas.length > 1}
                    isFirst={areaIdx === 0}
                    isLast={areaIdx === storageAreas.length - 1}
                    onMoveUp={() => void handleMoveArea(area.id, -1)}
                    onMoveDown={() => void handleMoveArea(area.id, 1)}
                    renderRow={(item) => renderRow(item, false)}
                  />
                );
              })
            ) : (
              sortedItems.map((item) => renderRow(item, true))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AreaGroupRows({
  area,
  items,
  colSpan,
  canReorder,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  renderRow,
}: {
  area: StorageArea;
  items: InventoryItem[];
  colSpan: number;
  canReorder: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  renderRow: (item: InventoryItem) => React.ReactNode;
}) {
  return (
    <>
      <tr className="border-t border-slate-200 bg-slate-100/80">
        <td colSpan={colSpan} className="px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link
                to={`/inventory/${area.id}`}
                className="text-xs font-bold text-slate-900 hover:text-sky-700 hover:underline"
              >
                {area.name}
              </Link>
              <span className="text-[11px] text-slate-500">
                {getStorageAreaLabel(area.type)} · {items.length} item
                {items.length === 1 ? '' : 's'}
              </span>
            </div>
            {canReorder && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={onMoveUp}
                  aria-label={`Move ${area.name} up`}
                  title="Move area up"
                  className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={isLast}
                  onClick={onMoveDown}
                  aria-label={`Move ${area.name} down`}
                  title="Move area down"
                  className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </td>
      </tr>
      {items.map((item) => renderRow(item))}
    </>
  );
}
