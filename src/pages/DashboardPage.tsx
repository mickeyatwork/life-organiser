import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarClock,
  Check,
  CheckSquare,
  Clock,
  Package,
  Search,
  ShoppingCart,
} from 'lucide-react';
import { formatQuantity, getExpiryInfo, isLowStock } from '../lib/inventoryUtils';
import { getDueDateInfo, sortTodos } from '../lib/todoUtils';
import {
  formatDisplayDate,
  getReminderStatus,
  sortReminders,
} from '../lib/reminderUtils';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { InventoryItemRow } from '../components/inventory/InventoryItemRow';
import { AddItemModal } from '../components/inventory/AddItemModal';
import { ReminderAlertBanner } from '../components/reminders/ReminderAlertBanner';
import type { InventoryItem } from '../types/database';

export function DashboardPage() {
  const { profile, activeHousehold, isOwner, preferences, canView, canEdit } = useAuth();
  const {
    storageAreas,
    inventoryItems,
    shoppingListItems,
    todoItems,
    recipes,
    toggleShoppingItem,
    importantReminders,
    toggleTodoItem,
    loading,
  } = useData();
  const [search, setSearch] = useState('');
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);

  const showInventory = preferences.visibleTabs.inventory && canView('inventory');
  const showShopping = preferences.visibleTabs.shopping && canView('shopping');
  const showTodos = preferences.visibleTabs.todos && canView('todos');
  const showRecipes = preferences.visibleTabs.recipes && canView('recipes');
  const showReminders = preferences.visibleTabs.reminders && canView('reminders');

  const areaNameMap = useMemo(
    () => new Map(storageAreas.map((a) => [a.id, a.name])),
    [storageAreas],
  );

  const expiringItems = useMemo(
    () =>
      inventoryItems.filter((i) => {
        const exp = getExpiryInfo(i.expires_on);
        return exp.status === 'expired' || exp.status === 'use_soon';
      }),
    [inventoryItems],
  );

  const lowStockItems = useMemo(
    () => inventoryItems.filter((i) => isLowStock(i, inventoryItems)),
    [inventoryItems],
  );

  const openTodos = useMemo(
    () => sortTodos(todoItems.filter((t) => !t.is_completed)),
    [todoItems],
  );

  const immediateOpenCount = useMemo(
    () => openTodos.filter((t) => t.horizon === 'immediate').length,
    [openTodos],
  );

  const longTermOpenCount = useMemo(
    () => openTodos.filter((t) => t.horizon === 'long_term').length,
    [openTodos],
  );

  const overdueTodosCount = useMemo(
    () =>
      openTodos.filter((t) => {
        const s = getDueDateInfo(t.due_date).status;
        return s === 'overdue' || s === 'today';
      }).length,
    [openTodos],
  );

  const uncheckedShopping = useMemo(
    () => shoppingListItems.filter((s) => !s.is_checked),
    [shoppingListItems],
  );
  const checkedShoppingCount = shoppingListItems.length - uncheckedShopping.length;

  const searchAreaResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !showInventory) return [];
    return storageAreas.filter(
      (a) =>
        a.name.toLowerCase().includes(q) || (a.notes?.toLowerCase().includes(q) ?? false),
    );
  }, [storageAreas, search, showInventory]);

  const activeReminders = useMemo(
    () => sortReminders(importantReminders.filter((r) => !r.is_archived)),
    [importantReminders],
  );
  const promptedReminders = useMemo(
    () => activeReminders.filter((r) => getReminderStatus(r).isPromptActive),
    [activeReminders],
  );
  const upcomingRemindersCount = activeReminders.length - promptedReminders.length;

  const searchInventoryResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !showInventory) return [];
    return inventoryItems.filter((i) => {
      const areaName = areaNameMap.get(i.storage_area_id)?.toLowerCase() ?? '';
      return (
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.notes?.toLowerCase().includes(q) ?? false) ||
        areaName.includes(q)
      );
    });
  }, [inventoryItems, areaNameMap, search, showInventory]);

  const searchShoppingResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !showShopping) return [];
    return shoppingListItems.filter((s) => {
      const targetArea = s.target_storage_area_id
        ? areaNameMap.get(s.target_storage_area_id)?.toLowerCase() ?? ''
        : '';
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        targetArea.includes(q)
      );
    });
  }, [shoppingListItems, areaNameMap, search, showShopping]);

  const searchTodoResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !showTodos) return [];
    return todoItems.filter(
      (t) =>
        t.title.toLowerCase().includes(q) || (t.notes?.toLowerCase().includes(q) ?? false),
    );
  }, [todoItems, search, showTodos]);

  const searchRecipeResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !showRecipes) return [];
    return recipes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.description?.toLowerCase().includes(q) ?? false) ||
        (r.source?.toLowerCase().includes(q) ?? false) ||
        r.ingredients.some(
          (ing) =>
            ing.name.toLowerCase().includes(q) || (ing.notes?.toLowerCase().includes(q) ?? false),
        ) ||
        r.steps.some((step) => step.text.toLowerCase().includes(q)),
    );
  }, [recipes, search, showRecipes]);

  const searchReminderResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !showReminders) return [];
    return importantReminders.filter((r) => {
      const hay = [r.title, r.category, r.provider, r.reference_number, r.notes]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [importantReminders, search, showReminders]);

  const totalSearchResults =
    searchAreaResults.length +
    searchInventoryResults.length +
    searchShoppingResults.length +
    searchTodoResults.length +
    searchRecipeResults.length +
    searchReminderResults.length;

  if (loading) {
    return <p className="py-10 text-center text-sm text-slate-500">Loading your home…</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-900">
            {isOwner
              ? profile?.display_name
                ? `Welcome back, ${profile.display_name}`
                : 'Home Overview'
              : activeHousehold?.name ?? 'Shared Space'}
          </h1>
          {!isOwner && (
            <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800">
              Shared with you
            </span>
          )}
        </div>
        <p className="text-sm text-slate-500">
          {isOwner
            ? 'Summary of your life. Jump straight into any tab below or from the navbar.'
            : 'Showing the sections shared with you in this space.'}
        </p>
      </div>

      {/* Global Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search inventory, shopping list, tasks, recipes, and reminders…"
          className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm shadow-2xs outline-none focus:border-slate-900"
        />
      </div>

      {!search.trim() && showReminders && promptedReminders.length > 0 && (
        <ReminderAlertBanner reminders={promptedReminders} />
      )}

      {search.trim() ? (
        totalSearchResults === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No results matching &quot;{search.trim()}&quot; across your tools.
          </p>
        ) : (
          <div className="space-y-5">
            {searchAreaResults.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">
                  Storage Areas ({searchAreaResults.length})
                </h2>
                <div className="space-y-2">
                  {searchAreaResults.map((area) => (
                    <Link
                      key={area.id}
                      to={`/inventory/${area.id}`}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs hover:border-slate-400"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{area.name}</p>
                        {area.notes && (
                          <p className="truncate text-xs text-slate-500">{area.notes}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-sky-700">Open</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {searchInventoryResults.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">
                  Inventory ({searchInventoryResults.length})
                </h2>
                <div className="space-y-2">
                  {searchInventoryResults.map((item) => (
                    <InventoryItemRow
                      key={item.id}
                      item={item}
                      areaName={areaNameMap.get(item.storage_area_id)}
                      onEdit={setEditingItem}
                    />
                  ))}
                </div>
              </section>
            )}

            {searchShoppingResults.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">
                  Shopping List ({searchShoppingResults.length})
                </h2>
                <div className="space-y-2">
                  {searchShoppingResults.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs"
                    >
                      <button
                        type="button"
                        disabled={!canEdit('shopping')}
                        onClick={() => void toggleShoppingItem(item.id, !item.is_checked)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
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
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-semibold ${
                              item.is_checked ? 'text-slate-400 line-through' : 'text-slate-900'
                            }`}
                          >
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatQuantity(item.quantity, item.unit)} · {item.category}
                          </p>
                        </div>
                      </button>
                      <Link
                        to="/shopping"
                        className="shrink-0 text-xs font-semibold text-sky-700 hover:underline"
                      >
                        Open
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {searchReminderResults.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">
                  Important Reminders ({searchReminderResults.length})
                </h2>
                <div className="space-y-2">
                  {searchReminderResults.map((rem) => {
                    const info = getReminderStatus(rem);
                    return (
                      <div
                        key={rem.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {rem.title}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            Due {formatDisplayDate(rem.due_date)} ({info.label})
                            {rem.provider ? ` • ${rem.provider}` : ''}
                            {rem.cost ? ` • ${rem.cost}` : ''}
                          </p>
                        </div>
                        <Link
                          to="/reminders"
                          className="shrink-0 text-xs font-semibold text-sky-700 hover:underline"
                        >
                          Open
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {searchTodoResults.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">
                  Tasks ({searchTodoResults.length})
                </h2>
                <div className="space-y-2">
                  {searchTodoResults.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs"
                    >
                      <button
                        type="button"
                        disabled={!canEdit('todos')}
                        onClick={() => void toggleTodoItem(task.id, !task.is_completed)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${
                            task.is_completed
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300'
                          }`}
                        >
                          {task.is_completed && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <span
                          className={`truncate text-sm font-semibold ${
                            task.is_completed ? 'text-slate-400 line-through' : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </span>
                      </button>
                      <Link
                        to="/todos"
                        className="shrink-0 text-xs font-semibold text-sky-700 hover:underline"
                      >
                        Open
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {searchRecipeResults.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">
                  Recipes ({searchRecipeResults.length})
                </h2>
                <div className="space-y-2">
                  {searchRecipeResults.map((recipe) => (
                    <Link
                      key={recipe.id}
                      to={`/recipes/${recipe.id}`}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs hover:border-slate-400"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {recipe.title}
                          </p>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            {recipe.category}
                          </span>
                        </div>
                        {recipe.description && (
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {recipe.description}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-sky-700">Open</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Inventory Feature Summary Card */}
          {showInventory && (
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                      <Package className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Inventory</h2>
                      <p className="text-xs text-slate-500">
                        {storageAreas.length} storage area{storageAreas.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  {!canEdit('inventory') && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      View only
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-lg font-bold text-slate-900">{inventoryItems.length}</p>
                    <p className="text-[11px] text-slate-500">Items</p>
                  </div>
                  <div
                    className={`rounded-xl p-2.5 ${
                      expiringItems.length > 0 ? 'bg-orange-50 text-orange-900' : 'bg-slate-50 text-slate-900'
                    }`}
                  >
                    <p className="text-lg font-bold">{expiringItems.length}</p>
                    <p className="text-[11px] opacity-75">Use Soon</p>
                  </div>
                  <div
                    className={`rounded-xl p-2.5 ${
                      lowStockItems.length > 0 ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-900'
                    }`}
                  >
                    <p className="text-lg font-bold">{lowStockItems.length}</p>
                    <p className="text-[11px] opacity-75">Low</p>
                  </div>
                </div>

                {(expiringItems.length > 0 || lowStockItems.length > 0) && (
                  <div className="space-y-1 text-xs">
                    {expiringItems.length > 0 && (
                      <p className="flex items-center gap-1.5 text-orange-800">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          Expiring: {expiringItems.slice(0, 2).map((i) => i.name).join(', ')}
                          {expiringItems.length > 2 ? ` +${expiringItems.length - 2}` : ''}
                        </span>
                      </p>
                    )}
                    {lowStockItems.length > 0 && (
                      <p className="flex items-center gap-1.5 text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          Low stock: {lowStockItems.slice(0, 2).map((i) => i.name).join(', ')}
                          {lowStockItems.length > 2 ? ` +${lowStockItems.length - 2}` : ''}
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              <Link
                to="/inventory"
                className="mt-5 flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open Inventory
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          )}

          {/* To-Do List Feature Summary Card */}
          {showTodos && (
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                      <CheckSquare className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">To-Do List</h2>
                      <p className="text-xs text-slate-500">
                        {openTodos.length} open task{openTodos.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  {!canEdit('todos') && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      View only
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-lg font-bold text-slate-900">{immediateOpenCount}</p>
                    <p className="text-[11px] text-slate-500">Immediate</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-lg font-bold text-slate-900">{longTermOpenCount}</p>
                    <p className="text-[11px] text-slate-500">Long-Term</p>
                  </div>
                  <div
                    className={`rounded-xl p-2.5 ${
                      overdueTodosCount > 0 ? 'bg-rose-50 text-rose-900' : 'bg-slate-50 text-slate-900'
                    }`}
                  >
                    <p className="text-lg font-bold">{overdueTodosCount}</p>
                    <p className="text-[11px] opacity-75">Due / Late</p>
                  </div>
                </div>

                {openTodos.length > 0 && (
                  <ul className="space-y-1.5 text-xs">
                    {openTodos.slice(0, 3).map((task) => {
                      const due = getDueDateInfo(task.due_date);
                      return (
                        <li key={task.id} className="flex items-center justify-between gap-2 text-slate-700">
                          <span className="truncate font-medium">• {task.title}</span>
                          {due.label && (
                            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-500">
                              <Calendar className="h-3 w-3" />
                              {due.label}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <Link
                to="/todos"
                className="mt-5 flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open To-Do List
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          )}

          {/* Shopping List Feature Summary Card */}
          {showShopping && (
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                      <ShoppingCart className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Shopping List</h2>
                      <p className="text-xs text-slate-500">
                        {uncheckedShopping.length} item{uncheckedShopping.length === 1 ? '' : 's'} to buy
                      </p>
                    </div>
                  </div>
                  {!canEdit('shopping') && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      View only
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-lg font-bold text-slate-900">{uncheckedShopping.length}</p>
                    <p className="text-[11px] text-slate-500">To Buy</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-900">
                    <p className="text-lg font-bold">{checkedShoppingCount}</p>
                    <p className="text-[11px] opacity-75">Checked</p>
                  </div>
                </div>

                {uncheckedShopping.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-700">
                    {uncheckedShopping.slice(0, 3).map((item) => (
                      <li key={item.id} className="truncate font-medium">
                        • {item.name}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <Link
                to="/shopping"
                className="mt-5 flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open Shopping List
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          )}

          {/* Recipes Feature Summary Card */}
          {showRecipes && (
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Recipes</h2>
                      <p className="text-xs text-slate-500">
                        {recipes.length} saved recipe{recipes.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  {!canEdit('recipes') && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      View only
                    </span>
                  )}
                </div>

                {recipes.length > 0 && (
                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {recipes.slice(0, 3).map((recipe) => (
                      <li key={recipe.id} className="flex items-center justify-between gap-2">
                        <Link
                          to={`/recipes/${recipe.id}`}
                          className="truncate font-medium hover:text-sky-700 hover:underline"
                        >
                          • {recipe.title}
                        </Link>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {recipe.category}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <Link
                to="/recipes"
                className="mt-5 flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open Recipes
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          )}

          {/* Important Reminders Feature Summary Card */}
          {showReminders && (
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                      <CalendarClock className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Important Reminders</h2>
                      <p className="text-xs text-slate-500">
                        {activeReminders.length} active date{activeReminders.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  {!canEdit('reminders') && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      View only
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div
                    className={`rounded-xl p-2.5 ${
                      promptedReminders.length > 0
                        ? 'bg-amber-50 text-amber-900'
                        : 'bg-slate-50 text-slate-900'
                    }`}
                  >
                    <p className="text-lg font-bold">{promptedReminders.length}</p>
                    <p className="text-[11px] opacity-75">Action Needed</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-lg font-bold text-slate-900">{upcomingRemindersCount}</p>
                    <p className="text-[11px] text-slate-500">Upcoming</p>
                  </div>
                </div>

                {activeReminders.length > 0 && (
                  <ul className="space-y-1.5 text-xs">
                    {activeReminders.slice(0, 3).map((rem) => {
                      const info = getReminderStatus(rem);
                      return (
                        <li
                          key={rem.id}
                          className="flex items-center justify-between gap-2 text-slate-700"
                        >
                          <span className="truncate font-medium">• {rem.title}</span>
                          <span
                            className={`shrink-0 text-[11px] ${
                              info.isPromptActive
                                ? 'font-semibold text-amber-800'
                                : 'text-slate-500'
                            }`}
                          >
                            {info.label}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <Link
                to="/reminders"
                className="mt-5 flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open Reminders
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          )}
        </div>
      )}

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
