import { describe, expect, it } from 'vitest';
import {
  applyPendingMutationsToData,
  extractSyncErrorMessage,
  sortMutationsForSync,
  type HouseholdDataSet,
} from './syncEngine';
import type { SyncMutation } from './offlineDb';
import type { InventoryItem, StorageArea } from '../types/database';

const emptyData: HouseholdDataSet = {
  storageAreas: [],
  inventoryItems: [],
  itemPresets: [],
  shoppingListItems: [],
  todoItems: [],
  recipes: [],
  importantReminders: [],
};

const sampleArea: StorageArea = {
  id: 'area-1',
  household_id: 'hh-1',
  name: 'Fridge',
  type: 'fridge',
  notes: null,
  sort_order: 0,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const sampleItem: InventoryItem = {
  id: 'item-1',
  household_id: 'hh-1',
  storage_area_id: 'area-1',
  name: 'Milk',
  category: 'Dairy & Eggs',
  quantity: 2,
  unit: 'L',
  min_quantity: 1,
  auto_restock: true,
  expires_on: null,
  barcode: null,
  notes: null,
  created_at: '2026-12-01T10:05:00Z',
  updated_at: '2026-12-01T10:05:00Z',
};

describe('syncEngine helpers', () => {
  it('extracts error messages from PostgrestError objects and Error instances', () => {
    expect(
      extractSyncErrorMessage({
        message: "Could not find the 'auto_restock' column",
        code: 'PGRST204',
      }),
    ).toBe("Could not find the 'auto_restock' column (PGRST204)");
    expect(extractSyncErrorMessage(new Error('Network down'))).toBe('Network down');
    expect(extractSyncErrorMessage(null)).toBe('Sync failed');
  });

  it('orders upserts parent-first and deletes child-first', () => {
    const mutations: SyncMutation[] = [
      {
        id: 'm1',
        householdId: 'hh-1',
        table: 'shopping_list_items',
        operation: 'upsert',
        recordId: 'shop-1',
        payload: {},
        createdAt: '2026-12-01T10:00:01Z',
      },
      {
        id: 'm2',
        householdId: 'hh-1',
        table: 'inventory_items',
        operation: 'upsert',
        recordId: 'item-1',
        payload: {},
        createdAt: '2026-12-01T10:00:02Z',
      },
      {
        id: 'm3',
        householdId: 'hh-1',
        table: 'storage_areas',
        operation: 'upsert',
        recordId: 'area-1',
        payload: {},
        createdAt: '2026-12-01T10:00:03Z',
      },
      {
        id: 'm4',
        householdId: 'hh-1',
        table: 'storage_areas',
        operation: 'delete',
        recordId: 'area-old',
        createdAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 'm5',
        householdId: 'hh-1',
        table: 'inventory_items',
        operation: 'delete',
        recordId: 'item-old',
        createdAt: '2026-12-01T10:00:04Z',
      },
    ];

    const sorted = sortMutationsForSync(mutations);
    expect(sorted.map((m) => m.id)).toEqual(['m3', 'm2', 'm1', 'm5', 'm4']);
  });

  it('preserves pending local mutations on top of fetched server data', () => {
    const serverData: HouseholdDataSet = {
      ...emptyData,
      storageAreas: [sampleArea],
      inventoryItems: [sampleItem],
    };

    const newItem: InventoryItem = {
      ...sampleItem,
      id: 'item-2',
      name: 'Apples',
      quantity: 4,
    };

    const pending: SyncMutation[] = [
      {
        id: 'm1',
        householdId: 'hh-1',
        table: 'inventory_items',
        operation: 'upsert',
        recordId: 'item-2',
        payload: newItem as unknown as Record<string, unknown>,
        createdAt: '2026-12-01T10:10:00Z',
      },
      {
        id: 'm2',
        householdId: 'hh-1',
        table: 'inventory_items',
        operation: 'delete',
        recordId: 'item-1',
        createdAt: '2026-12-01T10:11:00Z',
      },
    ];

    const merged = applyPendingMutationsToData(serverData, pending);
    expect(merged.inventoryItems).toHaveLength(1);
    expect(merged.inventoryItems[0].id).toBe('item-2');
    expect(merged.inventoryItems[0].name).toBe('Apples');
  });
});
