import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  enqueueMutation,
  getHouseholdSnapshot,
  getPendingMutations,
  saveHouseholdSnapshot,
  type SyncTable,
} from '../lib/offlineDb';
import {
  applyMutationToSupabase,
  applyPendingMutationsToData,
  extractSyncErrorMessage,
  flushSyncQueue,
} from '../lib/syncEngine';
import {
  DEFAULT_ITEM_UNIT,
  findDuplicateInventoryGroups,
  findDuplicateInventoryItem,
  findDuplicateShoppingItem,
  getTotalStockForItem,
  isAlreadyOnShoppingList,
  isLowStock,
  pickEarliestExpiry,
} from '../lib/inventoryUtils';
import { useAuth } from './AuthContext';
import type {
  ImportantReminder,
  InventoryItem,
  ItemPreset,
  Recipe,
  RecipeIngredient,
  RecipeStep,
  ReminderRecurrence,
  ShoppingListItem,
  StorageArea,
  StorageAreaType,
  TodoHorizon,
  TodoItem,
  TodoPriority,
} from '../types/database';

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'error';

export interface RestockEntry {
  shoppingItemId: string;
  action: 'restock' | 'clear_only' | 'uncheck';
  inventoryItemId?: string | null;
  targetStorageAreaId?: string | null;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  expiresOn?: string | null;
  saveAsPreset?: boolean;
}

interface DataContextValue {
  storageAreas: StorageArea[];
  inventoryItems: InventoryItem[];
  itemPresets: ItemPreset[];
  shoppingListItems: ShoppingListItem[];
  todoItems: TodoItem[];
  recipes: Recipe[];
  importantReminders: ImportantReminder[];
  loading: boolean;
  isOnline: boolean;
  pendingCount: number;
  syncStatus: SyncStatus;
  lastSyncError: string | null;
  syncNow: () => Promise<void>;
  addStorageArea: (input: { name: string; type: StorageAreaType; notes?: string }) => Promise<StorageArea>;
  updateStorageArea: (id: string, patch: Partial<Pick<StorageArea, 'name' | 'type' | 'notes'>>) => Promise<void>;
  reorderStorageAreas: (orderedIds: string[]) => Promise<void>;
  deleteStorageArea: (id: string) => Promise<void>;
  addInventoryItem: (input: {
    storage_area_id: string;
    name: string;
    category: string;
    quantity: number;
    unit: string;
    min_quantity?: number;
    auto_restock?: boolean;
    expires_on?: string | null;
    barcode?: string | null;
    notes?: string | null;
  }) => Promise<InventoryItem>;
  updateInventoryItem: (
    id: string,
    patch: Partial<Omit<InventoryItem, 'id' | 'household_id' | 'created_at'>>,
  ) => Promise<void>;
  deleteInventoryItem: (id: string) => Promise<void>;
  mergeDuplicateInventoryItems: (areaId?: string) => Promise<number>;
  savePreset: (input: {
    name: string;
    category: string;
    default_unit: string;
    default_min_quantity?: number;
    default_storage_area_id?: string | null;
  }) => Promise<void>;
  updatePreset: (
    id: string,
    patch: Partial<
      Pick<
        ItemPreset,
        'name' | 'category' | 'default_unit' | 'default_min_quantity' | 'default_storage_area_id'
      >
    >,
  ) => Promise<void>;
  deletePreset: (id: string) => Promise<void>;
  addShoppingItem: (input: {
    name: string;
    category?: string;
    quantity?: number;
    unit?: string;
    inventory_item_id?: string | null;
    target_storage_area_id?: string | null;
  }) => Promise<'added' | 'incremented'>;
  updateShoppingItem: (
    id: string,
    patch: Partial<
      Pick<
        ShoppingListItem,
        'name' | 'category' | 'quantity' | 'unit' | 'target_storage_area_id' | 'is_checked'
      >
    >,
  ) => Promise<void>;
  toggleShoppingItem: (id: string, is_checked: boolean) => Promise<void>;
  deleteShoppingItem: (id: string) => Promise<void>;
  restockShoppingItems: (entries: RestockEntry[]) => Promise<number>;
  addTodoItem: (input: {
    title: string;
    notes?: string | null;
    horizon: TodoHorizon;
    priority?: TodoPriority;
    due_date?: string | null;
    remind_at?: string | null;
    is_personal?: boolean;
  }) => Promise<TodoItem>;
  updateTodoItem: (
    id: string,
    patch: Partial<Omit<TodoItem, 'id' | 'household_id' | 'created_by' | 'created_at'>>,
  ) => Promise<void>;
  toggleTodoItem: (id: string, is_completed: boolean) => Promise<void>;
  deleteTodoItem: (id: string) => Promise<void>;
  addRecipe: (input: {
    title: string;
    description?: string | null;
    category: string;
    servings: number;
    prep_minutes?: number | null;
    cook_minutes?: number | null;
    source?: string | null;
    ingredients: RecipeIngredient[];
    steps: RecipeStep[];
  }) => Promise<Recipe>;
  updateRecipe: (
    id: string,
    patch: Partial<Omit<Recipe, 'id' | 'household_id' | 'created_by' | 'created_at'>>,
  ) => Promise<void>;
  deleteRecipe: (id: string) => Promise<void>;
  addReminder: (input: {
    title: string;
    category?: string;
    due_date: string;
    remind_on?: string | null;
    recurrence?: ReminderRecurrence;
    recurrence_months?: number | null;
    provider?: string | null;
    reference_number?: string | null;
    cost?: string | null;
    url?: string | null;
    notes?: string | null;
    is_personal?: boolean;
  }) => Promise<ImportantReminder>;
  updateReminder: (
    id: string,
    patch: Partial<Omit<ImportantReminder, 'id' | 'household_id' | 'created_by' | 'created_at'>>,
  ) => Promise<void>;
  snoozeReminder: (id: string, snoozedUntil: string | null) => Promise<void>;
  archiveReminder: (id: string, isArchived: boolean) => Promise<void>;
  deleteReminder: (id: string) => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, activeHousehold, canEdit } = useAuth();
  const householdId = activeHousehold?.id ?? null;

  const [storageAreas, setStorageAreas] = useState<StorageArea[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [itemPresets, setItemPresets] = useState<ItemPreset[]>([]);
  const [shoppingListItems, setShoppingListItems] = useState<ShoppingListItem[]>([]);
  const [todoItems, setTodoItems] = useState<TodoItem[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [importantReminders, setImportantReminders] = useState<ImportantReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const syncInFlightRef = useRef(false);

  const stateRef = useRef({
    storageAreas,
    inventoryItems,
    itemPresets,
    shoppingListItems,
    todoItems,
    recipes,
    importantReminders,
  });
  stateRef.current = {
    storageAreas,
    inventoryItems,
    itemPresets,
    shoppingListItems,
    todoItems,
    recipes,
    importantReminders,
  };

  const persistSnapshot = useCallback(
    async (
      hid: string,
      next: {
        storageAreas: StorageArea[];
        inventoryItems: InventoryItem[];
        itemPresets: ItemPreset[];
        shoppingListItems: ShoppingListItem[];
        todoItems: TodoItem[];
        recipes: Recipe[];
        importantReminders: ImportantReminder[];
      },
    ) => {
      await saveHouseholdSnapshot({
        householdId: hid,
        ...next,
        updatedAt: new Date().toISOString(),
      });
    },
    [],
  );

  const refreshPendingCount = useCallback(async (hid: string) => {
    const pending = await getPendingMutations(hid);
    setPendingCount(pending.length);
  }, []);

  const fetchFromSupabase = useCallback(
    async (hid: string) => {
      if (!isSupabaseConfigured || !navigator.onLine) return;

      const [areasRes, itemsRes, presetsRes, shoppingRes, todosRes, recipesRes, remindersRes] =
        await Promise.all([
          supabase
            .from('storage_areas')
            .select('*')
            .eq('household_id', hid)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true }),
          supabase
            .from('inventory_items')
            .select('*')
            .eq('household_id', hid)
            .order('name', { ascending: true }),
          supabase
            .from('item_presets')
            .select('*')
            .eq('household_id', hid)
            .order('name', { ascending: true }),
          supabase
            .from('shopping_list_items')
            .select('*')
            .eq('household_id', hid)
            .order('is_checked', { ascending: true })
            .order('created_at', { ascending: false }),
          supabase
            .from('todo_items')
            .select('*')
            .eq('household_id', hid)
            .order('is_completed', { ascending: true })
            .order('created_at', { ascending: false }),
          supabase
            .from('recipes')
            .select('*')
            .eq('household_id', hid)
            .order('updated_at', { ascending: false }),
          supabase
            .from('important_reminders')
            .select('*')
            .eq('household_id', hid)
            .order('is_archived', { ascending: true })
            .order('due_date', { ascending: true }),
        ]);

      if (areasRes.error || itemsRes.error || presetsRes.error || shoppingRes.error) {
        return;
      }

      const serverData = {
        storageAreas: (areasRes.data ?? []) as StorageArea[],
        inventoryItems: (itemsRes.data ?? []) as InventoryItem[],
        itemPresets: (presetsRes.data ?? []) as ItemPreset[],
        shoppingListItems: (shoppingRes.data ?? []) as ShoppingListItem[],
        todoItems: todosRes.error ? stateRef.current.todoItems : ((todosRes.data ?? []) as TodoItem[]),
        recipes: recipesRes.error ? stateRef.current.recipes : ((recipesRes.data ?? []) as Recipe[]),
        importantReminders: remindersRes.error
          ? stateRef.current.importantReminders
          : ((remindersRes.data ?? []) as ImportantReminder[]),
      };

      const pending = await getPendingMutations(hid);
      const next = applyPendingMutationsToData(serverData, pending);

      stateRef.current = next;
      setStorageAreas(next.storageAreas);
      setInventoryItems(next.inventoryItems);
      setItemPresets(next.itemPresets);
      setShoppingListItems(next.shoppingListItems);
      setTodoItems(next.todoItems);
      setRecipes(next.recipes);
      setPendingCount(pending.length);
      setImportantReminders(next.importantReminders);
      await persistSnapshot(hid, next);
    },
    [persistSnapshot],
  );

  const syncNow = useCallback(async () => {
    if (!householdId || !isSupabaseConfigured || !navigator.onLine) return;
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setSyncing(true);
    try {
      const result = await flushSyncQueue(householdId);
      setLastSyncError(result.lastError);
      await refreshPendingCount(householdId);
      await fetchFromSupabase(householdId);
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
    }
  }, [householdId, refreshPendingCount, fetchFromSupabase]);

  useEffect(() => {
    if (!householdId) {
      const empty = {
        storageAreas: [],
        inventoryItems: [],
        itemPresets: [],
        shoppingListItems: [],
        todoItems: [],
        recipes: [],
        importantReminders: [],
      };
      stateRef.current = empty;
      setStorageAreas([]);
      setInventoryItems([]);
      setItemPresets([]);
      setShoppingListItems([]);
      setTodoItems([]);
      setRecipes([]);
      setImportantReminders([]);
      setPendingCount(0);
      setLastSyncError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    (async () => {
      const [snapshot, pending] = await Promise.all([
        getHouseholdSnapshot(householdId),
        getPendingMutations(householdId),
      ]);
      if (!cancelled) {
        if (snapshot || pending.length > 0) {
          const base = {
            storageAreas: snapshot?.storageAreas ?? [],
            inventoryItems: snapshot?.inventoryItems ?? [],
            itemPresets: snapshot?.itemPresets ?? [],
            shoppingListItems: snapshot?.shoppingListItems ?? [],
            todoItems: snapshot?.todoItems ?? [],
            recipes: snapshot?.recipes ?? [],
            importantReminders: snapshot?.importantReminders ?? [],
          };
          const merged = applyPendingMutationsToData(base, pending);
          stateRef.current = merged;
          setStorageAreas(merged.storageAreas);
          setInventoryItems(merged.inventoryItems);
          setItemPresets(merged.itemPresets);
          setShoppingListItems(merged.shoppingListItems);
          setTodoItems(merged.todoItems);
          setRecipes(merged.recipes);
          setImportantReminders(merged.importantReminders);
        }
        setPendingCount(pending.length);
        setLoading(false);
      }
      await syncNow();
    })();

    return () => {
      cancelled = true;
    };
  }, [householdId, syncNow]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  useEffect(() => {
    if (!householdId || !isSupabaseConfigured || !isOnline) return;

    const channel = supabase
      .channel(`household-${householdId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'storage_areas', filter: `household_id=eq.${householdId}` },
        () => void fetchFromSupabase(householdId),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'inventory_items', filter: `household_id=eq.${householdId}` },
        () => void fetchFromSupabase(householdId),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shopping_list_items', filter: `household_id=eq.${householdId}` },
        () => void fetchFromSupabase(householdId),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'todo_items', filter: `household_id=eq.${householdId}` },
        () => void fetchFromSupabase(householdId),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'recipes', filter: `household_id=eq.${householdId}` },
        () => void fetchFromSupabase(householdId),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'important_reminders', filter: `household_id=eq.${householdId}` },
        () => void fetchFromSupabase(householdId),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [householdId, isOnline, fetchFromSupabase]);

  const mutate = useCallback(
    async (
      table: SyncTable,
      operation: 'upsert' | 'delete',
      recordId: string,
      payload?: Record<string, unknown>,
    ) => {
      if (!householdId) return;
      const mutation = {
        id: crypto.randomUUID(),
        householdId,
        table,
        operation,
        recordId,
        payload,
        createdAt: new Date().toISOString(),
      };

      if (isSupabaseConfigured && navigator.onLine) {
        try {
          await applyMutationToSupabase(mutation);
          return;
        } catch (err) {
          const message = extractSyncErrorMessage(err);
          console.error(`[Sync] ${operation} on ${table} failed:`, err);
          setLastSyncError(message);
        }
      }

      await enqueueMutation(mutation);
      await refreshPendingCount(householdId);
    },
    [householdId, refreshPendingCount],
  );

  const addStorageArea: DataContextValue['addStorageArea'] = useCallback(
    async (input) => {
      if (!householdId) throw new Error('No active household');
      const now = new Date().toISOString();
      const area: StorageArea = {
        id: crypto.randomUUID(),
        household_id: householdId,
        name: input.name.trim(),
        type: input.type,
        notes: input.notes?.trim() || null,
        sort_order: stateRef.current.storageAreas.length,
        created_at: now,
        updated_at: now,
      };
      const nextAreas = [...stateRef.current.storageAreas, area];
      stateRef.current = { ...stateRef.current, storageAreas: nextAreas };
      setStorageAreas(nextAreas);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('storage_areas', 'upsert', area.id, area as unknown as Record<string, unknown>);
      return area;
    },
    [householdId, persistSnapshot, mutate],
  );

  const updateStorageArea: DataContextValue['updateStorageArea'] = useCallback(
    async (id, patch) => {
      if (!householdId) return;
      const existing = stateRef.current.storageAreas.find((a) => a.id === id);
      if (!existing) return;
      const updated: StorageArea = {
        ...existing,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      const nextAreas = stateRef.current.storageAreas.map((a) => (a.id === id ? updated : a));
      stateRef.current = { ...stateRef.current, storageAreas: nextAreas };
      setStorageAreas(nextAreas);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('storage_areas', 'upsert', id, updated as unknown as Record<string, unknown>);
    },
    [householdId, persistSnapshot, mutate],
  );

  const deleteStorageArea: DataContextValue['deleteStorageArea'] = useCallback(
    async (id) => {
      if (!householdId) return;
      const nextAreas = stateRef.current.storageAreas.filter((a) => a.id !== id);
      const nextItems = stateRef.current.inventoryItems.filter((i) => i.storage_area_id !== id);
      stateRef.current = {
        ...stateRef.current,
        storageAreas: nextAreas,
        inventoryItems: nextItems,
      };
      setStorageAreas(nextAreas);
      setInventoryItems(nextItems);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('storage_areas', 'delete', id);
    },
    [householdId, persistSnapshot, mutate],
  );

  const reorderStorageAreas: DataContextValue['reorderStorageAreas'] = useCallback(
    async (orderedIds) => {
      if (!householdId || orderedIds.length === 0) return;
      const now = new Date().toISOString();
      const byId = new Map(stateRef.current.storageAreas.map((a) => [a.id, a]));
      const reordered: StorageArea[] = [];
      const changed: StorageArea[] = [];

      orderedIds.forEach((id, idx) => {
        const area = byId.get(id);
        if (!area) return;
        if (area.sort_order !== idx) {
          const updated: StorageArea = { ...area, sort_order: idx, updated_at: now };
          reordered.push(updated);
          changed.push(updated);
        } else {
          reordered.push(area);
        }
        byId.delete(id);
      });

      for (const area of byId.values()) {
        const idx = reordered.length;
        if (area.sort_order !== idx) {
          const updated: StorageArea = { ...area, sort_order: idx, updated_at: now };
          reordered.push(updated);
          changed.push(updated);
        } else {
          reordered.push(area);
        }
      }

      if (changed.length === 0) return;

      stateRef.current = { ...stateRef.current, storageAreas: reordered };
      setStorageAreas(reordered);
      await persistSnapshot(householdId, stateRef.current);
      for (const area of changed) {
        await mutate('storage_areas', 'upsert', area.id, area as unknown as Record<string, unknown>);
      }
    },
    [householdId, persistSnapshot, mutate],
  );

  const addShoppingItem: DataContextValue['addShoppingItem'] = useCallback(
    async (input) => {
      if (!householdId) return 'added';
      const trimmedName = input.name.trim();
      const now = new Date().toISOString();

      // Dedupe against existing unchecked items on the shopping list: increment by requested quantity (default +1)
      const existing = findDuplicateShoppingItem(
        { name: trimmedName, inventory_item_id: input.inventory_item_id },
        stateRef.current.shoppingListItems,
      );
      if (existing) {
        const incrementBy = input.quantity && input.quantity > 0 ? input.quantity : 1;
        const updated: ShoppingListItem = {
          ...existing,
          quantity: Number((existing.quantity + incrementBy).toFixed(2)),
          inventory_item_id: existing.inventory_item_id ?? input.inventory_item_id ?? null,
          target_storage_area_id:
            existing.target_storage_area_id ?? input.target_storage_area_id ?? null,
          category:
            existing.category === 'Other' && input.category && input.category !== 'Other'
              ? input.category
              : existing.category,
          updated_at: now,
        };
        const nextShopping = stateRef.current.shoppingListItems.map((s) =>
          s.id === existing.id ? updated : s,
        );
        stateRef.current = { ...stateRef.current, shoppingListItems: nextShopping };
        setShoppingListItems(nextShopping);
        await persistSnapshot(householdId, stateRef.current);
        await mutate(
          'shopping_list_items',
          'upsert',
          existing.id,
          updated as unknown as Record<string, unknown>,
        );
        return 'incremented';
      }

      const item: ShoppingListItem = {
        id: crypto.randomUUID(),
        household_id: householdId,
        inventory_item_id: input.inventory_item_id ?? null,
        target_storage_area_id: input.target_storage_area_id ?? null,
        name: trimmedName,
        category: input.category || 'Other',
        quantity: Math.max(1, input.quantity ?? 1),
        unit: input.unit || DEFAULT_ITEM_UNIT,
        is_checked: false,
        created_at: now,
        updated_at: now,
      };
      const nextShopping = [item, ...stateRef.current.shoppingListItems];
      stateRef.current = { ...stateRef.current, shoppingListItems: nextShopping };
      setShoppingListItems(nextShopping);
      await persistSnapshot(householdId, stateRef.current);
      await mutate(
        'shopping_list_items',
        'upsert',
        item.id,
        item as unknown as Record<string, unknown>,
      );
      return 'added';
    },
    [householdId, persistSnapshot, mutate],
  );

  const addInventoryItem: DataContextValue['addInventoryItem'] = useCallback(
    async (input) => {
      if (!householdId) throw new Error('No active household');
      const now = new Date().toISOString();
      const trimmedName = input.name.trim();
      const resolvedUnit = input.unit || DEFAULT_ITEM_UNIT;
      const incomingQty = Math.max(0, input.quantity);
      const incomingNotes = input.notes?.trim() || null;

      // Group/merge with an existing item in the same storage area with the same name & unit
      const existing = findDuplicateInventoryItem(
        {
          storage_area_id: input.storage_area_id,
          name: trimmedName,
          unit: resolvedUnit,
        },
        stateRef.current.inventoryItems,
      );

      if (existing) {
        const mergedNotes =
          existing.notes && incomingNotes && existing.notes !== incomingNotes
            ? `${existing.notes}; ${incomingNotes}`
            : (existing.notes ?? incomingNotes);
        const updated: InventoryItem = {
          ...existing,
          category:
            existing.category === 'Other' && input.category && input.category !== 'Other'
              ? input.category
              : existing.category,
          quantity: Number((existing.quantity + incomingQty).toFixed(2)),
          min_quantity:
            input.auto_restock === false
              ? existing.min_quantity
              : Math.max(existing.min_quantity, Math.max(0, input.min_quantity ?? 0)),
          expires_on: pickEarliestExpiry(existing.expires_on, input.expires_on || null),
          barcode: existing.barcode ?? input.barcode ?? null,
          notes: mergedNotes,
          updated_at: now,
        };
        const nextItems = stateRef.current.inventoryItems.map((i) =>
          i.id === existing.id ? updated : i,
        );
        stateRef.current = { ...stateRef.current, inventoryItems: nextItems };
        setInventoryItems(nextItems);
        await persistSnapshot(householdId, stateRef.current);
        await mutate(
          'inventory_items',
          'upsert',
          updated.id,
          updated as unknown as Record<string, unknown>,
        );
        return updated;
      }

      const item: InventoryItem = {
        id: crypto.randomUUID(),
        household_id: householdId,
        storage_area_id: input.storage_area_id,
        name: trimmedName,
        category: input.category || 'Other',
        quantity: incomingQty,
        unit: resolvedUnit,
        min_quantity: input.auto_restock === false ? 0 : Math.max(0, input.min_quantity ?? 0),
        auto_restock: input.auto_restock ?? true,
        expires_on: input.expires_on || null,
        barcode: input.barcode || null,
        notes: incomingNotes,
        created_at: now,
        updated_at: now,
      };
      const nextItems = [...stateRef.current.inventoryItems, item].sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      stateRef.current = { ...stateRef.current, inventoryItems: nextItems };
      setInventoryItems(nextItems);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('inventory_items', 'upsert', item.id, item as unknown as Record<string, unknown>);
      return item;
    },
    [householdId, persistSnapshot, mutate],
  );

  const mergeDuplicateInventoryItems: DataContextValue['mergeDuplicateInventoryItems'] =
    useCallback(
      async (areaId) => {
        if (!householdId) return 0;
        const scoped = areaId
          ? stateRef.current.inventoryItems.filter((i) => i.storage_area_id === areaId)
          : stateRef.current.inventoryItems;
        const groups = findDuplicateInventoryGroups(scoped);
        if (groups.length === 0) return 0;

        const now = new Date().toISOString();
        const updatesById = new Map<string, InventoryItem>();
        const deleteIds = new Set<string>();
        const redirectIds = new Map<string, string>();

        for (const group of groups) {
          const sorted = [...group].sort((a, b) => {
            if (b.min_quantity !== a.min_quantity) return b.min_quantity - a.min_quantity;
            return a.created_at.localeCompare(b.created_at);
          });
          const primary = sorted[0];
          const duplicates = sorted.slice(1);

          let totalQty = primary.quantity;
          let earliestExpiry = primary.expires_on;
          let maxMinQty = primary.min_quantity;
          let category = primary.category;
          let barcode = primary.barcode;
          const noteParts: string[] = primary.notes ? [primary.notes] : [];

          for (const dup of duplicates) {
            totalQty += dup.quantity;
            earliestExpiry = pickEarliestExpiry(earliestExpiry, dup.expires_on);
            maxMinQty = Math.max(maxMinQty, dup.min_quantity);
            if (category === 'Other' && dup.category && dup.category !== 'Other') {
              category = dup.category;
            }
            if (!barcode && dup.barcode) {
              barcode = dup.barcode;
            }
            if (dup.notes && !noteParts.includes(dup.notes)) {
              noteParts.push(dup.notes);
            }
            deleteIds.add(dup.id);
            redirectIds.set(dup.id, primary.id);
          }

          updatesById.set(primary.id, {
            ...primary,
            category,
            quantity: Number(totalQty.toFixed(2)),
            min_quantity: maxMinQty,
            expires_on: earliestExpiry,
            barcode,
            notes: noteParts.length > 0 ? noteParts.join('; ') : null,
            updated_at: now,
          });
        }

        const nextItems = stateRef.current.inventoryItems
          .filter((i) => !deleteIds.has(i.id))
          .map((i) => updatesById.get(i.id) ?? i);

        const updatedShoppingItems: ShoppingListItem[] = [];
        const nextShopping = stateRef.current.shoppingListItems.map((s) => {
          if (s.inventory_item_id && redirectIds.has(s.inventory_item_id)) {
            const updated: ShoppingListItem = {
              ...s,
              inventory_item_id: redirectIds.get(s.inventory_item_id)!,
              updated_at: now,
            };
            updatedShoppingItems.push(updated);
            return updated;
          }
          return s;
        });

        stateRef.current = {
          ...stateRef.current,
          inventoryItems: nextItems,
          shoppingListItems: nextShopping,
        };
        setInventoryItems(nextItems);
        setShoppingListItems(nextShopping);
        await persistSnapshot(householdId, stateRef.current);

        for (const updated of updatesById.values()) {
          await mutate(
            'inventory_items',
            'upsert',
            updated.id,
            updated as unknown as Record<string, unknown>,
          );
        }
        for (const updatedShop of updatedShoppingItems) {
          await mutate(
            'shopping_list_items',
            'upsert',
            updatedShop.id,
            updatedShop as unknown as Record<string, unknown>,
          );
        }
        for (const delId of deleteIds) {
          await mutate('inventory_items', 'delete', delId);
        }

        return deleteIds.size;
      },
      [householdId, persistSnapshot, mutate],
    );

  const deleteInventoryItem: DataContextValue['deleteInventoryItem'] = useCallback(
    async (id) => {
      if (!householdId) return;
      const nextItems = stateRef.current.inventoryItems.filter((i) => i.id !== id);
      const nextShopping = stateRef.current.shoppingListItems.map((s) =>
        s.inventory_item_id === id ? { ...s, inventory_item_id: null } : s,
      );
      stateRef.current = {
        ...stateRef.current,
        inventoryItems: nextItems,
        shoppingListItems: nextShopping,
      };
      setInventoryItems(nextItems);
      setShoppingListItems(nextShopping);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('inventory_items', 'delete', id);
    },
    [householdId, persistSnapshot, mutate],
  );

  const updateInventoryItem: DataContextValue['updateInventoryItem'] = useCallback(
    async (id, patch) => {
      if (!householdId) return;
      const existing = stateRef.current.inventoryItems.find((i) => i.id === id);
      if (!existing) return;

      const nextQuantity =
        patch.quantity !== undefined ? Math.max(0, patch.quantity) : existing.quantity;
      const updated: InventoryItem = {
        ...existing,
        ...patch,
        quantity: nextQuantity,
        updated_at: new Date().toISOString(),
      };

      const wasLow = isLowStock(existing, stateRef.current.inventoryItems);

      // When any stock item is marked as 0, remove it from the storage area.
      // Unless it is a one-off item (auto_restock === false) or there is still sufficient
      // stock of the same item in other storage areas, auto-add it to the shopping list.
      if (nextQuantity === 0) {
        const remainingItems = stateRef.current.inventoryItems.filter((i) => i.id !== id);
        const remainingTotal = getTotalStockForItem(
          { name: updated.name, quantity: 0 },
          remainingItems,
        );
        const shouldAutoRestock =
          updated.auto_restock !== false &&
          (remainingTotal === 0 ||
            (updated.min_quantity > 0 && remainingTotal <= updated.min_quantity));
        if (
          shouldAutoRestock &&
          canEdit('shopping') &&
          !isAlreadyOnShoppingList(updated, stateRef.current.shoppingListItems)
        ) {
          await addShoppingItem({
            name: updated.name,
            category: updated.category,
            quantity: Math.max(1, updated.min_quantity || 1),
            unit: updated.unit,
            inventory_item_id: null,
            target_storage_area_id: updated.storage_area_id,
          });
        }
        await deleteInventoryItem(id);
        return;
      }

      const nextItems = stateRef.current.inventoryItems.map((i) => (i.id === id ? updated : i));
      const nowLow = isLowStock(updated, nextItems);
      stateRef.current = { ...stateRef.current, inventoryItems: nextItems };
      setInventoryItems(nextItems);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('inventory_items', 'upsert', id, updated as unknown as Record<string, unknown>);

      // Auto-add to the shopping list when overall stock across all areas transitions into low stock.
      if (
        nowLow &&
        !wasLow &&
        canEdit('shopping') &&
        !isAlreadyOnShoppingList(updated, stateRef.current.shoppingListItems)
      ) {
        await addShoppingItem({
          name: updated.name,
          category: updated.category,
          quantity: Math.max(1, updated.min_quantity || 1),
          unit: updated.unit,
          inventory_item_id: updated.id,
          target_storage_area_id: updated.storage_area_id,
        });
      }
    },
    [householdId, canEdit, addShoppingItem, deleteInventoryItem, persistSnapshot, mutate],
  );

  const savePreset: DataContextValue['savePreset'] = useCallback(
    async (input) => {
      if (!householdId) return;
      const preset: ItemPreset = {
        id: crypto.randomUUID(),
        household_id: householdId,
        name: input.name.trim(),
        category: input.category || 'Other',
        default_unit: input.default_unit || DEFAULT_ITEM_UNIT,
        default_min_quantity: Math.max(0, input.default_min_quantity ?? 1),
        default_storage_area_id: input.default_storage_area_id ?? null,
        created_at: new Date().toISOString(),
      };
      const nextPresets = [...stateRef.current.itemPresets, preset].sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      stateRef.current = { ...stateRef.current, itemPresets: nextPresets };
      setItemPresets(nextPresets);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('item_presets', 'upsert', preset.id, preset as unknown as Record<string, unknown>);
    },
    [householdId, persistSnapshot, mutate],
  );

  const updatePreset: DataContextValue['updatePreset'] = useCallback(
    async (id, patch) => {
      if (!householdId) return;
      const existing = stateRef.current.itemPresets.find((p) => p.id === id);
      if (!existing) return;
      const updated: ItemPreset = {
        ...existing,
        ...patch,
        name: patch.name !== undefined ? patch.name.trim() : existing.name,
        default_min_quantity:
          patch.default_min_quantity !== undefined
            ? Math.max(0, patch.default_min_quantity)
            : existing.default_min_quantity,
      };
      const nextPresets = stateRef.current.itemPresets
        .map((p) => (p.id === id ? updated : p))
        .sort((a, b) => a.name.localeCompare(b.name));
      stateRef.current = { ...stateRef.current, itemPresets: nextPresets };
      setItemPresets(nextPresets);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('item_presets', 'upsert', id, updated as unknown as Record<string, unknown>);
    },
    [householdId, persistSnapshot, mutate],
  );

  const deletePreset: DataContextValue['deletePreset'] = useCallback(
    async (id) => {
      if (!householdId) return;
      const nextPresets = stateRef.current.itemPresets.filter((p) => p.id !== id);
      stateRef.current = { ...stateRef.current, itemPresets: nextPresets };
      setItemPresets(nextPresets);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('item_presets', 'delete', id);
    },
    [householdId, persistSnapshot, mutate],
  );

  const updateShoppingItem: DataContextValue['updateShoppingItem'] = useCallback(
    async (id, patch) => {
      if (!householdId) return;
      const existing = stateRef.current.shoppingListItems.find((s) => s.id === id);
      if (!existing) return;
      const updated: ShoppingListItem = {
        ...existing,
        ...patch,
        quantity: patch.quantity !== undefined ? Math.max(0.01, patch.quantity) : existing.quantity,
        updated_at: new Date().toISOString(),
      };
      const nextShopping = stateRef.current.shoppingListItems.map((s) =>
        s.id === id ? updated : s,
      );
      stateRef.current = { ...stateRef.current, shoppingListItems: nextShopping };
      setShoppingListItems(nextShopping);
      await persistSnapshot(householdId, stateRef.current);
      await mutate(
        'shopping_list_items',
        'upsert',
        id,
        updated as unknown as Record<string, unknown>,
      );
    },
    [householdId, persistSnapshot, mutate],
  );

  const toggleShoppingItem: DataContextValue['toggleShoppingItem'] = useCallback(
    async (id, is_checked) => {
      await updateShoppingItem(id, { is_checked });
    },
    [updateShoppingItem],
  );

  const deleteShoppingItem: DataContextValue['deleteShoppingItem'] = useCallback(
    async (id) => {
      if (!householdId) return;
      const nextShopping = stateRef.current.shoppingListItems.filter((s) => s.id !== id);
      stateRef.current = { ...stateRef.current, shoppingListItems: nextShopping };
      setShoppingListItems(nextShopping);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('shopping_list_items', 'delete', id);
    },
    [householdId, persistSnapshot, mutate],
  );

  const restockShoppingItems: DataContextValue['restockShoppingItems'] = useCallback(
    async (entries) => {
      if (!householdId || entries.length === 0) return 0;

      let restocked = 0;
      for (const entry of entries) {
        if (entry.action === 'uncheck') {
          await toggleShoppingItem(entry.shoppingItemId, false);
          continue;
        }
        if (entry.action === 'restock' && entry.targetStorageAreaId) {
          const linkedInv = entry.inventoryItemId
            ? stateRef.current.inventoryItems.find((i) => i.id === entry.inventoryItemId)
            : null;
          const existingInv =
            linkedInv &&
            linkedInv.storage_area_id === entry.targetStorageAreaId &&
            linkedInv.unit.trim().toLowerCase() === entry.unit.trim().toLowerCase()
              ? linkedInv
              : findDuplicateInventoryItem(
                  {
                    storage_area_id: entry.targetStorageAreaId,
                    name: entry.name,
                    unit: entry.unit,
                  },
                  stateRef.current.inventoryItems,
                );

          if (existingInv) {
            await updateInventoryItem(existingInv.id, {
              category: entry.category,
              quantity: Number((existingInv.quantity + entry.quantity).toFixed(2)),
              expires_on: pickEarliestExpiry(existingInv.expires_on, entry.expiresOn || null),
            });
          } else {
            await addInventoryItem({
              storage_area_id: entry.targetStorageAreaId,
              name: entry.name,
              category: entry.category,
              quantity: entry.quantity,
              unit: entry.unit,
              expires_on: entry.expiresOn || null,
            });
          }

          if (entry.saveAsPreset) {
            await savePreset({
              name: entry.name,
              category: entry.category,
              default_unit: entry.unit,
              default_min_quantity: 1,
              default_storage_area_id: entry.targetStorageAreaId,
            });
          }
          restocked += 1;
        }
        await deleteShoppingItem(entry.shoppingItemId);
      }
      return restocked;
    },
    [
      householdId,
      toggleShoppingItem,
      updateInventoryItem,
      addInventoryItem,
      savePreset,
      deleteShoppingItem,
    ],
  );

  const addTodoItem: DataContextValue['addTodoItem'] = useCallback(
    async (input) => {
      if (!householdId || !user) throw new Error('No active household or user');
      const now = new Date().toISOString();
      const item: TodoItem = {
        id: crypto.randomUUID(),
        household_id: householdId,
        created_by: user.id,
        title: input.title.trim(),
        notes: input.notes?.trim() || null,
        horizon: input.horizon,
        priority: input.priority ?? 'medium',
        due_date: input.due_date || null,
        remind_at: input.remind_at || null,
        is_personal: input.is_personal ?? true,
        is_completed: false,
        completed_at: null,
        created_at: now,
        updated_at: now,
      };
      const nextTodos = [item, ...stateRef.current.todoItems];
      stateRef.current = { ...stateRef.current, todoItems: nextTodos };
      setTodoItems(nextTodos);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('todo_items', 'upsert', item.id, item as unknown as Record<string, unknown>);
      return item;
    },
    [householdId, user, persistSnapshot, mutate],
  );

  const updateTodoItem: DataContextValue['updateTodoItem'] = useCallback(
    async (id, patch) => {
      if (!householdId) return;
      const existing = stateRef.current.todoItems.find((t) => t.id === id);
      if (!existing) return;
      const updated: TodoItem = {
        ...existing,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      const nextTodos = stateRef.current.todoItems.map((t) => (t.id === id ? updated : t));
      stateRef.current = { ...stateRef.current, todoItems: nextTodos };
      setTodoItems(nextTodos);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('todo_items', 'upsert', id, updated as unknown as Record<string, unknown>);
    },
    [householdId, persistSnapshot, mutate],
  );

  const toggleTodoItem: DataContextValue['toggleTodoItem'] = useCallback(
    async (id, is_completed) => {
      await updateTodoItem(id, {
        is_completed,
        completed_at: is_completed ? new Date().toISOString() : null,
      });
    },
    [updateTodoItem],
  );

  const deleteTodoItem: DataContextValue['deleteTodoItem'] = useCallback(
    async (id) => {
      if (!householdId) return;
      const nextTodos = stateRef.current.todoItems.filter((t) => t.id !== id);
      stateRef.current = { ...stateRef.current, todoItems: nextTodos };
      setTodoItems(nextTodos);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('todo_items', 'delete', id);
    },
    [householdId, persistSnapshot, mutate],
  );

  const addRecipe: DataContextValue['addRecipe'] = useCallback(
    async (input) => {
      if (!householdId) throw new Error('No active household');
      const now = new Date().toISOString();
      const recipe: Recipe = {
        id: crypto.randomUUID(),
        household_id: householdId,
        created_by: user?.id ?? null,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        category: input.category || 'Dinner',
        servings: Math.max(1, input.servings || 2),
        prep_minutes: input.prep_minutes ?? null,
        cook_minutes: input.cook_minutes ?? null,
        source: input.source?.trim() || null,
        ingredients: input.ingredients,
        steps: input.steps,
        created_at: now,
        updated_at: now,
      };
      const nextRecipes = [recipe, ...stateRef.current.recipes];
      stateRef.current = { ...stateRef.current, recipes: nextRecipes };
      setRecipes(nextRecipes);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('recipes', 'upsert', recipe.id, recipe as unknown as Record<string, unknown>);
      return recipe;
    },
    [householdId, user, persistSnapshot, mutate],
  );

  const updateRecipe: DataContextValue['updateRecipe'] = useCallback(
    async (id, patch) => {
      if (!householdId) return;
      const existing = stateRef.current.recipes.find((r) => r.id === id);
      if (!existing) return;
      const updated: Recipe = {
        ...existing,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      const nextRecipes = stateRef.current.recipes.map((r) => (r.id === id ? updated : r));
      stateRef.current = { ...stateRef.current, recipes: nextRecipes };
      setRecipes(nextRecipes);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('recipes', 'upsert', id, updated as unknown as Record<string, unknown>);
    },
    [householdId, persistSnapshot, mutate],
  );

  const deleteRecipe: DataContextValue['deleteRecipe'] = useCallback(
    async (id) => {
      if (!householdId) return;
      const nextRecipes = stateRef.current.recipes.filter((r) => r.id !== id);
      stateRef.current = { ...stateRef.current, recipes: nextRecipes };
      setRecipes(nextRecipes);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('recipes', 'delete', id);
    },
    [householdId, persistSnapshot, mutate],
  );

  const addReminder: DataContextValue['addReminder'] = useCallback(
    async (input) => {
      if (!householdId || !user) throw new Error('No active household or user');
      const now = new Date().toISOString();
      const reminder: ImportantReminder = {
        id: crypto.randomUUID(),
        household_id: householdId,
        created_by: user.id,
        title: input.title.trim(),
        category: input.category || 'Subscriptions',
        due_date: input.due_date,
        remind_on: input.remind_on || null,
        recurrence: input.recurrence ?? 'none',
        recurrence_months:
          input.recurrence === 'custom_months' ? (input.recurrence_months ?? 12) : null,
        provider: input.provider?.trim() || null,
        reference_number: input.reference_number?.trim() || null,
        cost: input.cost?.trim() || null,
        url: input.url?.trim() || null,
        notes: input.notes?.trim() || null,
        is_personal: input.is_personal ?? true,
        is_archived: false,
        snoozed_until: null,
        created_at: now,
        updated_at: now,
      };
      const nextReminders = [reminder, ...stateRef.current.importantReminders];
      stateRef.current = { ...stateRef.current, importantReminders: nextReminders };
      setImportantReminders(nextReminders);
      await persistSnapshot(householdId, stateRef.current);
      await mutate(
        'important_reminders',
        'upsert',
        reminder.id,
        reminder as unknown as Record<string, unknown>,
      );
      return reminder;
    },
    [householdId, user, persistSnapshot, mutate],
  );

  const updateReminder: DataContextValue['updateReminder'] = useCallback(
    async (id, patch) => {
      if (!householdId) return;
      const existing = stateRef.current.importantReminders.find((r) => r.id === id);
      if (!existing) return;
      const updated: ImportantReminder = {
        ...existing,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      const nextReminders = stateRef.current.importantReminders.map((r) =>
        r.id === id ? updated : r,
      );
      stateRef.current = { ...stateRef.current, importantReminders: nextReminders };
      setImportantReminders(nextReminders);
      await persistSnapshot(householdId, stateRef.current);
      await mutate(
        'important_reminders',
        'upsert',
        id,
        updated as unknown as Record<string, unknown>,
      );
    },
    [householdId, persistSnapshot, mutate],
  );

  const snoozeReminder: DataContextValue['snoozeReminder'] = useCallback(
    async (id, snoozedUntil) => {
      await updateReminder(id, { snoozed_until: snoozedUntil });
    },
    [updateReminder],
  );

  const archiveReminder: DataContextValue['archiveReminder'] = useCallback(
    async (id, isArchived) => {
      await updateReminder(id, {
        is_archived: isArchived,
        snoozed_until: null,
      });
    },
    [updateReminder],
  );

  const deleteReminder: DataContextValue['deleteReminder'] = useCallback(
    async (id) => {
      if (!householdId) return;
      const nextReminders = stateRef.current.importantReminders.filter((r) => r.id !== id);
      stateRef.current = { ...stateRef.current, importantReminders: nextReminders };
      setImportantReminders(nextReminders);
      await persistSnapshot(householdId, stateRef.current);
      await mutate('important_reminders', 'delete', id);
    },
    [householdId, persistSnapshot, mutate],
  );

  const syncStatus: SyncStatus = !isOnline
    ? 'offline'
    : syncing
      ? 'syncing'
      : lastSyncError
        ? 'error'
        : 'synced';

  return (
    <DataContext.Provider
      value={{
        storageAreas,
        inventoryItems,
        itemPresets,
        shoppingListItems,
        todoItems,
        recipes,
        importantReminders,
        loading,
        isOnline,
        pendingCount,
        syncStatus,
        lastSyncError,
        syncNow,
        addStorageArea,
        updateStorageArea,
        reorderStorageAreas,
        deleteStorageArea,
        addInventoryItem,
        updateInventoryItem,
        deleteInventoryItem,
        mergeDuplicateInventoryItems,
        savePreset,
        updatePreset,
        deletePreset,
        addShoppingItem,
        updateShoppingItem,
        toggleShoppingItem,
        deleteShoppingItem,
        restockShoppingItems,
        addTodoItem,
        updateTodoItem,
        toggleTodoItem,
        deleteTodoItem,
        addRecipe,
        updateRecipe,
        deleteRecipe,
        addReminder,
        updateReminder,
        snoozeReminder,
        archiveReminder,
        deleteReminder,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
