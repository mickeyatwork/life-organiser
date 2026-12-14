import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ImportantReminder,
  InventoryItem,
  ItemPreset,
  Recipe,
  ShoppingListItem,
  StorageArea,
  TodoItem,
} from '../types/database';

export type SyncTable =
  | 'storage_areas'
  | 'inventory_items'
  | 'item_presets'
  | 'shopping_list_items'
  | 'todo_items'
  | 'recipes'
  | 'important_reminders';
export type SyncOperation = 'upsert' | 'delete';

export interface SyncMutation {
  id: string;
  householdId: string;
  table: SyncTable;
  operation: SyncOperation;
  recordId: string;
  payload?: Record<string, unknown>;
  createdAt: string;
}

export interface HouseholdSnapshot {
  householdId: string;
  storageAreas: StorageArea[];
  inventoryItems: InventoryItem[];
  itemPresets: ItemPreset[];
  shoppingListItems: ShoppingListItem[];
  todoItems?: TodoItem[];
  recipes?: Recipe[];
  importantReminders?: ImportantReminder[];
  updatedAt: string;
}

interface LifeOrganiserDB extends DBSchema {
  snapshots: {
    key: string;
    value: HouseholdSnapshot;
  };
  sync_queue: {
    key: string;
    value: SyncMutation;
    indexes: { 'by-household': string; 'by-created': string };
  };
  meta: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'life-organiser-offline';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<LifeOrganiserDB>> | null = null;

export function getOfflineDb(): Promise<IDBPDatabase<LifeOrganiserDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LifeOrganiserDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('snapshots')) {
          db.createObjectStore('snapshots', { keyPath: 'householdId' });
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const queue = db.createObjectStore('sync_queue', { keyPath: 'id' });
          queue.createIndex('by-household', 'householdId');
          queue.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
      },
    });
  }
  return dbPromise;
}

export async function getHouseholdSnapshot(householdId: string): Promise<HouseholdSnapshot | null> {
  const db = await getOfflineDb();
  return (await db.get('snapshots', householdId)) ?? null;
}

export async function saveHouseholdSnapshot(snapshot: HouseholdSnapshot): Promise<void> {
  const db = await getOfflineDb();
  await db.put('snapshots', snapshot);
}

export async function enqueueMutation(mutation: SyncMutation): Promise<void> {
  const db = await getOfflineDb();
  const existing = await db.getAllFromIndex('sync_queue', 'by-household', mutation.householdId);
  // Coalesce consecutive upserts for the same record, or drop earlier upsert if deleted
  const duplicate = existing.find(
    (m) => m.table === mutation.table && m.recordId === mutation.recordId,
  );
  const tx = db.transaction('sync_queue', 'readwrite');
  if (duplicate) {
    await tx.store.delete(duplicate.id);
  }
  // Preserve original createdAt when coalescing upserts so parent records stay ahead of children
  const toStore: SyncMutation =
    duplicate && duplicate.operation === 'upsert' && mutation.operation === 'upsert'
      ? { ...mutation, createdAt: duplicate.createdAt }
      : mutation;
  await tx.store.put(toStore);
  await tx.done;
}

export async function clearPendingMutations(householdId: string): Promise<void> {
  const db = await getOfflineDb();
  const existing = await db.getAllFromIndex('sync_queue', 'by-household', householdId);
  const tx = db.transaction('sync_queue', 'readwrite');
  for (const m of existing) {
    await tx.store.delete(m.id);
  }
  await tx.done;
}

export async function getPendingMutations(householdId: string): Promise<SyncMutation[]> {
  const db = await getOfflineDb();
  const all = await db.getAllFromIndex('sync_queue', 'by-household', householdId);
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeMutation(id: string): Promise<void> {
  const db = await getOfflineDb();
  await db.delete('sync_queue', id);
}

export async function saveCachedMeta<T>(key: string, value: T): Promise<void> {
  const db = await getOfflineDb();
  await db.put('meta', value, key);
}

export async function getCachedMeta<T>(key: string): Promise<T | null> {
  const db = await getOfflineDb();
  const val = await db.get('meta', key);
  return (val as T | undefined) ?? null;
}
