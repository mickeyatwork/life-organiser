import { supabase, isSupabaseConfigured } from './supabase';
import {
  getPendingMutations,
  removeMutation,
  type SyncMutation,
  type SyncTable,
} from './offlineDb';
import type {
  ImportantReminder,
  InventoryItem,
  ItemPreset,
  Recipe,
  ShoppingListItem,
  StorageArea,
  TodoItem,
} from '../types/database';

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
  lastError: string | null;
}

export interface HouseholdDataSet {
  storageAreas: StorageArea[];
  inventoryItems: InventoryItem[];
  itemPresets: ItemPreset[];
  shoppingListItems: ShoppingListItem[];
  todoItems: TodoItem[];
  recipes: Recipe[];
  importantReminders: ImportantReminder[];
}

const UPSERT_TABLE_RANK: Record<SyncTable, number> = {
  storage_areas: 0,
  inventory_items: 1,
  item_presets: 1,
  todo_items: 1,
  recipes: 1,
  important_reminders: 1,
  shopping_list_items: 2,
};

const DELETE_TABLE_RANK: Record<SyncTable, number> = {
  shopping_list_items: 0,
  inventory_items: 1,
  item_presets: 1,
  todo_items: 1,
  recipes: 1,
  important_reminders: 1,
  storage_areas: 2,
};

interface PostgrestLikeError {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}

export function extractSyncErrorMessage(err: unknown): string {
  if (!err) return 'Sync failed';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || 'Sync failed';
  if (typeof err === 'object') {
    const e = err as PostgrestLikeError;
    if (e.message) {
      return e.code ? `${e.message} (${e.code})` : e.message;
    }
  }
  return 'Sync failed';
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const message = extractSyncErrorMessage(err).toLowerCase();
  return (
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('network request failed') ||
    message.includes('load failed') ||
    message.includes('fetch failed')
  );
}

/**
 * Orders queued mutations so parent tables are upserted before child tables
 * and child tables are deleted before parent tables, preserving FIFO within each rank.
 */
export function sortMutationsForSync(mutations: SyncMutation[]): SyncMutation[] {
  return [...mutations].sort((a, b) => {
    if (a.operation !== b.operation) {
      return a.operation === 'upsert' ? -1 : 1;
    }
    const rankMap = a.operation === 'upsert' ? UPSERT_TABLE_RANK : DELETE_TABLE_RANK;
    const rankDiff = rankMap[a.table] - rankMap[b.table];
    if (rankDiff !== 0) return rankDiff;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

function upsertById<T extends { id: string }>(items: T[], record: T): T[] {
  const exists = items.some((i) => i.id === record.id);
  return exists ? items.map((i) => (i.id === record.id ? record : i)) : [...items, record];
}

/**
 * Overlays pending offline mutations on top of a fetched household dataset so
 * background refreshes / Realtime updates never wipe out unsynced local changes.
 */
export function applyPendingMutationsToData(
  base: HouseholdDataSet,
  mutations: SyncMutation[],
): HouseholdDataSet {
  if (mutations.length === 0) return base;

  let storageAreas = [...base.storageAreas];
  let inventoryItems = [...base.inventoryItems];
  let itemPresets = [...base.itemPresets];
  let shoppingListItems = [...base.shoppingListItems];
  let todoItems = [...base.todoItems];
  let recipes = [...base.recipes];
  let importantReminders = [...base.importantReminders];

  const chronological = [...mutations].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  for (const m of chronological) {
    if (m.operation === 'upsert' && m.payload) {
      switch (m.table) {
        case 'storage_areas':
          storageAreas = upsertById(storageAreas, m.payload as unknown as StorageArea);
          break;
        case 'inventory_items':
          inventoryItems = upsertById(inventoryItems, m.payload as unknown as InventoryItem);
          break;
        case 'item_presets':
          itemPresets = upsertById(itemPresets, m.payload as unknown as ItemPreset);
          break;
        case 'shopping_list_items':
          shoppingListItems = upsertById(
            shoppingListItems,
            m.payload as unknown as ShoppingListItem,
          );
          break;
        case 'todo_items':
          todoItems = upsertById(todoItems, m.payload as unknown as TodoItem);
          break;
        case 'recipes':
          recipes = upsertById(recipes, m.payload as unknown as Recipe);
          break;
        case 'important_reminders':
          importantReminders = upsertById(
            importantReminders,
            m.payload as unknown as ImportantReminder,
          );
          break;
      }
    } else if (m.operation === 'delete') {
      switch (m.table) {
        case 'storage_areas':
          storageAreas = storageAreas.filter((a) => a.id !== m.recordId);
          inventoryItems = inventoryItems.filter((i) => i.storage_area_id !== m.recordId);
          break;
        case 'inventory_items':
          inventoryItems = inventoryItems.filter((i) => i.id !== m.recordId);
          break;
        case 'item_presets':
          itemPresets = itemPresets.filter((p) => p.id !== m.recordId);
          break;
        case 'shopping_list_items':
          shoppingListItems = shoppingListItems.filter((s) => s.id !== m.recordId);
          break;
        case 'todo_items':
          todoItems = todoItems.filter((t) => t.id !== m.recordId);
          break;
        case 'recipes':
          recipes = recipes.filter((r) => r.id !== m.recordId);
          break;
        case 'important_reminders':
          importantReminders = importantReminders.filter((r) => r.id !== m.recordId);
          break;
      }
    }
  }

  storageAreas.sort(
    (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at),
  );
  inventoryItems.sort((a, b) => a.name.localeCompare(b.name));
  itemPresets.sort((a, b) => a.name.localeCompare(b.name));
  shoppingListItems.sort(
    (a, b) => Number(a.is_checked) - Number(b.is_checked) || b.created_at.localeCompare(a.created_at),
  );
  todoItems.sort(
    (a, b) =>
      Number(a.is_completed) - Number(b.is_completed) || b.created_at.localeCompare(a.created_at),
  );
  recipes.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  importantReminders.sort((a, b) => a.due_date.localeCompare(b.due_date));

  return {
    storageAreas,
    inventoryItems,
    itemPresets,
    shoppingListItems,
    todoItems,
    recipes,
    importantReminders,
  };
}

export async function applyMutationToSupabase(mutation: SyncMutation): Promise<void> {
  if (mutation.operation === 'upsert') {
    if (!mutation.payload) return;
    const { error } = await supabase
      .from(mutation.table)
      .upsert(mutation.payload, { onConflict: 'id' });
    if (!error) return;

    // Fallback 1: if the remote DB hasn't run migration 0003 (auto_restock column), retry without it
    if (
      mutation.table === 'inventory_items' &&
      'auto_restock' in mutation.payload &&
      (error.code === 'PGRST204' ||
        error.code === '42703' ||
        error.message?.toLowerCase().includes('auto_restock'))
    ) {
      const rest = { ...mutation.payload };
      delete rest.auto_restock;
      const retry = await supabase.from(mutation.table).upsert(rest, { onConflict: 'id' });
      if (!retry.error) return;
      throw retry.error;
    }

    // Fallback 2: if a shopping list item references a deleted inventory item / area, null out the FK
    if (mutation.table === 'shopping_list_items' && error.code === '23503') {
      const rest: Record<string, unknown> = { ...mutation.payload, inventory_item_id: null };
      if (error.details?.includes('target_storage_area_id')) {
        rest.target_storage_area_id = null;
      }
      const retry = await supabase.from(mutation.table).upsert(rest, { onConflict: 'id' });
      if (!retry.error) return;
      throw retry.error;
    }

    throw error;
  } else {
    const { error } = await supabase
      .from(mutation.table)
      .delete()
      .eq('id', mutation.recordId);
    if (error) throw error;
  }
}

/**
 * Flushes queued offline mutations for a household in dependency-safe order.
 * Stops early on network drops, but continues past isolated server errors so one
 * bad mutation does not block unrelated items from syncing.
 */
export async function flushSyncQueue(householdId: string): Promise<SyncResult> {
  if (!isSupabaseConfigured || !navigator.onLine) {
    const pending = await getPendingMutations(householdId);
    return { syncedCount: 0, failedCount: pending.length, lastError: null };
  }

  const queue = sortMutationsForSync(await getPendingMutations(householdId));
  let syncedCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;

  for (let i = 0; i < queue.length; i += 1) {
    const mutation = queue[i];
    try {
      await applyMutationToSupabase(mutation);
      await removeMutation(mutation.id);
      syncedCount += 1;
    } catch (err) {
      const message = extractSyncErrorMessage(err);
      lastError = message;
      if (isNetworkError(err)) {
        return {
          syncedCount,
          failedCount: failedCount + (queue.length - i),
          lastError: message,
        };
      }
      failedCount += 1;
    }
  }

  return { syncedCount, failedCount, lastError };
}
