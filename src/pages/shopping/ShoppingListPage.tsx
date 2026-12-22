import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  ArrowUpDown,
  Check,
  ListOrdered,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_ITEM_UNIT,
  ITEM_CATEGORIES,
  findMissingLowStockItems,
  formatQuantity,
  getShoppingSuggestions,
  isBuiltInCategory,
  normalizeCategoryOrder,
  sortShoppingItemsByCategory,
  type ShoppingSuggestion,
} from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { SortableList } from '../../components/common/SortableList';
import { ShoppingItemModal } from '../../components/shopping/ShoppingItemModal';
import { RestockReviewModal } from '../../components/shopping/RestockReviewModal';
import type { ShoppingListItem } from '../../types/database';

type ShoppingSortMode = 'category' | 'recent';

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 10;

export function ShoppingListPage() {
  const { canEdit, preferences, updatePreferences } = useAuth();
  const canEditShopping = canEdit('shopping');
  const {
    storageAreas,
    inventoryItems,
    itemPresets,
    shoppingListItems,
    recipes,
    addShoppingItem,
    updateShoppingItem,
    toggleShoppingItem,
    deleteShoppingItem,
    updateInventoryItem,
    updatePreset,
  } = useData();

  const [newItemName, setNewItemName] = useState('');
  const [suggestionsFocused, setSuggestionsFocused] = useState(false);
  const [highlightedSuggestionIdx, setHighlightedSuggestionIdx] = useState(-1);
  const [notice, setNotice] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<ShoppingSortMode>('category');
  const [showOrderPanel, setShowOrderPanel] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [typeError, setTypeError] = useState<string | null>(null);
  const [editingType, setEditingType] = useState<string | null>(null);
  const [editingTypeDraft, setEditingTypeDraft] = useState('');
  const [actionItemId, setActionItemId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingListItem | null>(null);
  const [showRestockReview, setShowRestockReview] = useState(false);

  const customCategories = useMemo(
    () => preferences.customCategories ?? [],
    [preferences.customCategories],
  );

  const categoryOrder = useMemo(
    () => normalizeCategoryOrder(preferences.shoppingCategoryOrder, customCategories),
    [preferences.shoppingCategoryOrder, customCategories],
  );

  const handleReorderCategories = async (nextOrder: string[]) => {
    await updatePreferences({ shoppingCategoryOrder: nextOrder });
  };

  const handleResetCategoryOrder = async () => {
    await updatePreferences({ shoppingCategoryOrder: [...ITEM_CATEGORIES, ...customCategories] });
  };

  const handleAddCustomType = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTypeName.trim();
    if (!trimmed) return;
    if (categoryOrder.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setTypeError(`"${trimmed}" already exists.`);
      return;
    }
    setTypeError(null);
    const nextCustoms = [...customCategories, trimmed];
    const nextOrder = [...categoryOrder];
    const otherIdx = nextOrder.findIndex((c) => c.toLowerCase() === 'other');
    if (otherIdx >= 0) {
      nextOrder.splice(otherIdx, 0, trimmed);
    } else {
      nextOrder.push(trimmed);
    }
    await updatePreferences({
      customCategories: nextCustoms,
      shoppingCategoryOrder: nextOrder,
    });
    setNewTypeName('');
  };

  const handleRenameCustomType = async (oldName: string) => {
    if (isBuiltInCategory(oldName)) return;
    const trimmed = editingTypeDraft.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase() === oldName.toLowerCase()) {
      setEditingType(null);
      setTypeError(null);
      return;
    }
    if (
      categoryOrder.some(
        (c) => c.toLowerCase() === trimmed.toLowerCase() && c.toLowerCase() !== oldName.toLowerCase(),
      )
    ) {
      setTypeError(`"${trimmed}" already exists.`);
      return;
    }
    setTypeError(null);
    const nextCustoms = customCategories.map((c) =>
      c.toLowerCase() === oldName.toLowerCase() ? trimmed : c,
    );
    const nextOrder = categoryOrder.map((c) =>
      c.toLowerCase() === oldName.toLowerCase() ? trimmed : c,
    );
    await updatePreferences({
      customCategories: nextCustoms,
      shoppingCategoryOrder: nextOrder,
    });
    // Keep existing shopping items, inventory items, and presets in sync with the renamed type
    for (const s of shoppingListItems) {
      if (s.category.toLowerCase() === oldName.toLowerCase()) {
        await updateShoppingItem(s.id, { category: trimmed });
      }
    }
    for (const inv of inventoryItems) {
      if (inv.category.toLowerCase() === oldName.toLowerCase()) {
        await updateInventoryItem(inv.id, { category: trimmed });
      }
    }
    for (const p of itemPresets) {
      if (p.category.toLowerCase() === oldName.toLowerCase()) {
        await updatePreset(p.id, { category: trimmed });
      }
    }
    setEditingType(null);
    setEditingTypeDraft('');
  };

  const handleDeleteCustomType = async (cat: string) => {
    if (isBuiltInCategory(cat)) return;
    if (!window.confirm(`Delete custom type "${cat}"? Items using it will be moved to "Other".`)) {
      return;
    }
    setTypeError(null);
    if (editingType === cat) setEditingType(null);
    const nextCustoms = customCategories.filter((c) => c.toLowerCase() !== cat.toLowerCase());
    const nextOrder = categoryOrder.filter((c) => c.toLowerCase() !== cat.toLowerCase());
    await updatePreferences({
      customCategories: nextCustoms,
      shoppingCategoryOrder: nextOrder,
    });
    for (const s of shoppingListItems) {
      if (s.category.toLowerCase() === cat.toLowerCase()) {
        await updateShoppingItem(s.id, { category: 'Other' });
      }
    }
    for (const inv of inventoryItems) {
      if (inv.category.toLowerCase() === cat.toLowerCase()) {
        await updateInventoryItem(inv.id, { category: 'Other' });
      }
    }
    for (const p of itemPresets) {
      if (p.category.toLowerCase() === cat.toLowerCase()) {
        await updatePreset(p.id, { category: 'Other' });
      }
    }
  };

  const areaNameMap = useMemo(
    () => new Map(storageAreas.map((a) => [a.id, a.name])),
    [storageAreas],
  );

  const missingLowStock = useMemo(
    () => findMissingLowStockItems(inventoryItems, shoppingListItems),
    [inventoryItems, shoppingListItems],
  );

  const unchecked = useMemo(() => {
    const raw = shoppingListItems.filter((s) => !s.is_checked);
    return sortMode === 'category'
      ? sortShoppingItemsByCategory(raw, categoryOrder, customCategories)
      : raw;
  }, [shoppingListItems, sortMode, categoryOrder, customCategories]);

  const uncheckedGroups = useMemo(() => {
    if (sortMode !== 'category') return null;
    const groups: { category: string; items: ShoppingListItem[] }[] = [];
    for (const item of unchecked) {
      const cat = item.category || 'Other';
      const last = groups[groups.length - 1];
      if (last && last.category === cat) {
        last.items.push(item);
      } else {
        groups.push({ category: cat, items: [item] });
      }
    }
    return groups;
  }, [unchecked, sortMode]);

  const checked = useMemo(
    () => shoppingListItems.filter((s) => s.is_checked),
    [shoppingListItems],
  );

  useEffect(() => {
    if (!actionItemId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionItemId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actionItemId]);

  const suggestions = useMemo(
    () =>
      getShoppingSuggestions(newItemName, {
        itemPresets,
        inventoryItems,
        shoppingListItems,
        recipes,
      }),
    [newItemName, itemPresets, inventoryItems, shoppingListItems, recipes],
  );

  const showSuggestions = suggestionsFocused && suggestions.length > 0;

  const handleAddSuggestion = async (suggestion: ShoppingSuggestion) => {
    const outcome = await addShoppingItem({
      name: suggestion.name,
      category: suggestion.category,
      quantity: 1,
      unit: suggestion.unit,
      inventory_item_id: suggestion.inventoryItemId,
      target_storage_area_id: suggestion.targetStorageAreaId,
    });
    if (outcome === 'incremented') {
      setNotice(`"${suggestion.name}" is already on your list — increased quantity by +1.`);
    } else {
      setNotice(null);
    }
    setNewItemName('');
    setHighlightedSuggestionIdx(-1);
    setSuggestionsFocused(false);
  };

  const handleQuickAddKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedSuggestionIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedSuggestionIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setSuggestionsFocused(false);
      setHighlightedSuggestionIdx(-1);
    } else if (e.key === 'Enter' && highlightedSuggestionIdx >= 0) {
      const selected = suggestions[highlightedSuggestionIdx];
      if (selected) {
        e.preventDefault();
        void handleAddSuggestion(selected);
      }
    }
  };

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

    const outcome = await addShoppingItem({
      name: trimmed,
      category: matchedPreset?.category ?? matchedInventory?.category ?? 'Other',
      quantity: 1,
      unit: matchedPreset?.default_unit ?? matchedInventory?.unit ?? DEFAULT_ITEM_UNIT,
      target_storage_area_id:
        matchedPreset?.default_storage_area_id ?? matchedInventory?.storage_area_id ?? null,
    });
    if (outcome === 'incremented') {
      setNotice(`"${trimmed}" is already on your list — increased quantity by +1.`);
    } else {
      setNotice(null);
    }
    setNewItemName('');
    setHighlightedSuggestionIdx(-1);
    setSuggestionsFocused(false);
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

  const renderShoppingRow = (item: ShoppingListItem) => (
    <ShoppingRowCard
      key={item.id}
      item={item}
      targetAreaName={
        item.target_storage_area_id ? (areaNameMap.get(item.target_storage_area_id) ?? null) : null
      }
      canEdit={canEditShopping}
      actionsOpen={actionItemId === item.id}
      onOpenActions={() => setActionItemId(item.id)}
      onCloseActions={() => setActionItemId(null)}
      onToggle={() => {
        setActionItemId(null);
        void toggleShoppingItem(item.id, !item.is_checked);
      }}
      onEdit={() => {
        setActionItemId(null);
        setEditingItem(item);
      }}
      onDelete={() => {
        setActionItemId(null);
        void deleteShoppingItem(item.id);
      }}
    />
  );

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
            Tap to check off while shopping
            {canEditShopping ? ' · Hold or right-click an item to edit or delete' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSortMode((m) => (m === 'category' ? 'recent' : 'category'))}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {sortMode === 'category' ? 'By Type' : 'Newest First'}
          </button>
          {sortMode === 'category' && (
            <button
              type="button"
              onClick={() => setShowOrderPanel((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                showOrderPanel
                  ? 'border-sky-600 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              Aisle Order
            </button>
          )}
          {canEditShopping && (
            <>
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
            </>
          )}
        </div>
      </div>

      {showOrderPanel && sortMode === 'category' && (
        <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-sky-950">Shopping Aisle Order &amp; Item Types</p>
              <p className="text-[11px] text-sky-800">
                Drag the handle to slide aisles into order, or add your own custom types (built-in
                types cannot be edited or deleted).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleResetCategoryOrder()}
                className="flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Order
              </button>
              <button
                type="button"
                onClick={() => setShowOrderPanel(false)}
                className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>

          <form onSubmit={handleAddCustomType} className="flex gap-2">
            <input
              type="text"
              value={newTypeName}
              onChange={(e) => {
                setNewTypeName(e.target.value);
                if (typeError) setTypeError(null);
              }}
              placeholder="Add custom item type (e.g. Toiletries, Pet Food)…"
              className="flex-1 rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              className="flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Type
            </button>
          </form>

          {typeError && <p className="text-xs font-medium text-rose-700">{typeError}</p>}

          <SortableList
            items={categoryOrder}
            getKey={(cat) => cat}
            getLabel={(cat) => cat}
            onReorder={handleReorderCategories}
            renderContent={(cat, idx) => {
              const builtIn = isBuiltInCategory(cat);
              const isEditingThis = editingType === cat;
              if (isEditingThis) {
                return (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRenameCustomType(cat);
                    }}
                    className="flex flex-1 items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={editingTypeDraft}
                      onChange={(e) => setEditingTypeDraft(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-0.5 text-xs outline-none focus:border-slate-900"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingType(null)}
                      aria-label="Cancel rename"
                      className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                );
              }
              return (
                <>
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="w-5 text-[11px] font-semibold text-slate-400">{idx + 1}.</span>
                    <span className="truncate font-medium text-slate-800">{cat}</span>
                    {!builtIn && (
                      <span className="shrink-0 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                        Custom
                      </span>
                    )}
                  </div>
                  {!builtIn && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingType(cat);
                          setEditingTypeDraft(cat);
                          setTypeError(null);
                        }}
                        aria-label={`Edit ${cat}`}
                        title="Rename custom type"
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomType(cat)}
                        aria-label={`Delete ${cat}`}
                        title="Delete custom type"
                        className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </>
              );
            }}
          />
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {canEditShopping && (
        <div className="relative">
          <form onSubmit={handleQuickAdd} className="flex gap-2">
            <input
              type="text"
              value={newItemName}
              onChange={(e) => {
                setNewItemName(e.target.value);
                setSuggestionsFocused(true);
                setHighlightedSuggestionIdx(-1);
              }}
              onFocus={() => setSuggestionsFocused(true)}
              onBlur={() => setSuggestionsFocused(false)}
              onKeyDown={handleQuickAddKeyDown}
              autoComplete="off"
              role="combobox"
              aria-expanded={showSuggestions}
              aria-autocomplete="list"
              aria-controls="shopping-quick-add-suggestions"
              placeholder="Quick-add or search saved items (presets, inventory, recipes)…"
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

          {showSuggestions && (
            <ul
              id="shopping-quick-add-suggestions"
              role="listbox"
              className="absolute left-0 right-0 z-30 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white py-1.5 shadow-lg"
            >
              {suggestions.map((suggestion, idx) => {
                const areaName = suggestion.targetStorageAreaId
                  ? areaNameMap.get(suggestion.targetStorageAreaId)
                  : null;
                const isHighlighted = idx === highlightedSuggestionIdx;
                return (
                  <li key={suggestion.key} role="option" aria-selected={isHighlighted}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void handleAddSuggestion(suggestion);
                      }}
                      onMouseEnter={() => setHighlightedSuggestionIdx(idx)}
                      className={`flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition ${
                        isHighlighted ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {suggestion.name}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {suggestion.category} · {suggestion.unit}
                          {areaName ? ` · → ${areaName}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {suggestion.onListQty !== null && (
                          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                            On list ({suggestion.onListQty})
                          </span>
                        )}
                        {suggestion.inStockQty !== null && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              suggestion.inStockQty > 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {suggestion.inStockQty > 0
                              ? `In stock (${formatQuantity(suggestion.inStockQty, suggestion.unit)})`
                              : 'Out of stock'}
                          </span>
                        )}
                        {suggestion.source === 'preset' && suggestion.inStockQty === null && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                            Preset
                          </span>
                        )}
                        {suggestion.source === 'recipe' && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Recipe
                          </span>
                        )}
                        <Plus className="h-3.5 w-3.5 text-slate-400" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {shoppingListItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">Your shopping list is empty</p>
          <p className="mt-1 text-xs text-slate-500">
            Quick-add items above, use &quot;Add with Details&quot; for size/storage, or pull
            low-stock items.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {sortMode === 'category' && uncheckedGroups ? (
            <div className="space-y-4">
              {uncheckedGroups.map((group) => (
                <div key={group.category} className="space-y-2">
                  <p className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {group.category} ({group.items.length})
                  </p>
                  <div className="space-y-2">{group.items.map(renderShoppingRow)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">{unchecked.map(renderShoppingRow)}</div>
          )}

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

              {checked.map(renderShoppingRow)}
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

function ShoppingRowCard({
  item,
  targetAreaName,
  canEdit,
  actionsOpen,
  onOpenActions,
  onCloseActions,
  onToggle,
  onEdit,
  onDelete,
}: {
  item: ShoppingListItem;
  targetAreaName: string | null;
  canEdit: boolean;
  actionsOpen: boolean;
  onOpenActions: () => void;
  onCloseActions: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef(0);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  };

  useEffect(() => clearTimer, []);

  const triggerLongPressActions = () => {
    clearTimer();
    suppressClickUntilRef.current = Date.now() + 700;
    onOpenActions();
  };

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (!canEdit || e.button === 2) return;
    clearTimer();
    startPosRef.current = { x: e.clientX, y: e.clientY };
    timerRef.current = window.setTimeout(() => {
      triggerLongPressActions();
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!startPosRef.current) return;
    const dx = Math.abs(e.clientX - startPosRef.current.x);
    const dy = Math.abs(e.clientY - startPosRef.current.y);
    if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
      clearTimer();
    }
  };

  const handleClick = () => {
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      return;
    }
    if (actionsOpen) {
      onCloseActions();
      return;
    }
    if (canEdit) {
      onToggle();
    }
  };

  return (
    <div
      onContextMenu={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        triggerLongPressActions();
      }}
      className={`overflow-hidden rounded-2xl border shadow-2xs transition ${
        actionsOpen
          ? 'border-sky-300 bg-white ring-2 ring-sky-100'
          : item.is_checked
            ? 'border-slate-200 bg-slate-50 opacity-80'
            : 'border-slate-200 bg-white'
      }`}
    >
      <button
        type="button"
        disabled={!canEdit}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={clearTimer}
        onPointerCancel={clearTimer}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'touch') clearTimer();
        }}
        onClick={handleClick}
        style={{ WebkitTouchCallout: 'none' }}
        className="flex w-full select-none items-center gap-3 px-4 py-3 text-left disabled:cursor-default"
      >
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${
            item.is_checked
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-slate-300'
          }`}
        >
          {item.is_checked && <Check className="h-3.5 w-3.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-semibold ${
              item.is_checked ? 'text-slate-500 line-through' : 'text-slate-900'
            }`}
          >
            {item.name}
          </p>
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

      {actionsOpen && canEdit && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-3 py-2">
          <span className="text-[11px] font-medium text-slate-500">Item actions</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onEdit}
              className="flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={onCloseActions}
              aria-label="Close actions"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
