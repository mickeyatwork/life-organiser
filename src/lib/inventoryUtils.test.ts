import { describe, expect, it } from 'vitest';
import {
  computeStepAmount,
  findDuplicateInventoryGroups,
  findDuplicateInventoryItem,
  findDuplicateShoppingItem,
  findMissingLowStockItems,
  formatQuantity,
  getAllCategories,
  getExpiryInfo,
  getShoppingSuggestions,
  isAlreadyOnShoppingList,
  isBuiltInCategory,
  isLowStock,
  pickEarliestExpiry,
  sortShoppingItemsByCategory,
} from './inventoryUtils';
import type { InventoryItem, ShoppingListItem } from '../types/database';

const baseItem: InventoryItem = {
  id: 'item-1',
  household_id: 'hh-1',
  storage_area_id: 'area-1',
  name: 'Milk',
  category: 'Dairy & Eggs',
  quantity: 1,
  unit: 'L',
  min_quantity: 1,
  expires_on: null,
  barcode: null,
  notes: null,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
};

describe('getExpiryInfo', () => {
  const ref = new Date(2026, 10, 27); // Nov 27, 2026

  it('returns none when expires_on is null', () => {
    expect(getExpiryInfo(null, ref)).toEqual({
      status: 'none',
      daysRemaining: null,
      label: null,
    });
  });

  it('flags past dates as expired', () => {
    const info = getExpiryInfo('2026-11-25', ref);
    expect(info.status).toBe('expired');
    expect(info.daysRemaining).toBe(-2);
    expect(info.label).toBe('Expired 2d ago');
  });

  it('flags dates within 3 days as use_soon', () => {
    expect(getExpiryInfo('2026-11-27', ref).status).toBe('use_soon');
    expect(getExpiryInfo('2026-11-30', ref).status).toBe('use_soon');
  });

  it('flags dates beyond 3 days as fresh', () => {
    const info = getExpiryInfo('2026-12-05', ref);
    expect(info.status).toBe('fresh');
    expect(info.daysRemaining).toBe(8);
  });
});

describe('low stock and shopping list helpers', () => {
  it('detects low stock when min_quantity > 0 and quantity <= min_quantity unless one-off', () => {
    expect(isLowStock({ quantity: 1, min_quantity: 1 })).toBe(true);
    expect(isLowStock({ quantity: 2, min_quantity: 1 })).toBe(false);
    expect(isLowStock({ quantity: 0, min_quantity: 0 })).toBe(false);
    expect(isLowStock({ quantity: 0, min_quantity: 2, auto_restock: false })).toBe(false);
  });

  it('filters out low stock items already on the shopping list', () => {
    const inv: InventoryItem[] = [
      baseItem,
      { ...baseItem, id: 'item-2', name: 'Eggs', quantity: 2, min_quantity: 6 },
    ];
    const shop: ShoppingListItem[] = [
      {
        id: 'shop-1',
        household_id: 'hh-1',
        inventory_item_id: 'item-1',
        target_storage_area_id: 'area-1',
        name: 'Milk',
        category: 'Dairy & Eggs',
        quantity: 1,
        unit: 'L',
        is_checked: false,
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
      },
    ];
    const missing = findMissingLowStockItems(inv, shop);
    expect(missing).toHaveLength(1);
    expect(missing[0].name).toBe('Eggs');
  });

  it('detects whether an inventory item is already on the unchecked shopping list', () => {
    const shop: ShoppingListItem[] = [
      {
        id: 'shop-1',
        household_id: 'hh-1',
        inventory_item_id: 'item-1',
        target_storage_area_id: 'area-1',
        name: 'Milk',
        category: 'Dairy & Eggs',
        quantity: 1,
        unit: 'L',
        is_checked: false,
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
      },
      {
        id: 'shop-2',
        household_id: 'hh-1',
        inventory_item_id: null,
        target_storage_area_id: 'area-1',
        name: 'Eggs',
        category: 'Dairy & Eggs',
        quantity: 6,
        unit: 'pcs',
        is_checked: true,
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
      },
    ];
    expect(isAlreadyOnShoppingList({ id: 'item-1', name: 'Whole Milk' }, shop)).toBe(true);
    expect(isAlreadyOnShoppingList({ id: 'item-99', name: '  milk ' }, shop)).toBe(true);
    // Checked items still count as on the shopping list until deleted or restocked
    expect(isAlreadyOnShoppingList({ id: 'item-2', name: 'Eggs' }, shop)).toBe(true);
    expect(isAlreadyOnShoppingList({ id: 'item-3', name: 'Butter' }, shop)).toBe(false);
  });

  it('does not flag low stock when combined stock across storage areas exceeds min_quantity', () => {
    const kitchenPeas: InventoryItem = {
      ...baseItem,
      id: 'peas-kitchen',
      storage_area_id: 'kitchen-freezer',
      name: 'Frozen Peas',
      quantity: 1,
      min_quantity: 1,
    };
    const garagePeas: InventoryItem = {
      ...baseItem,
      id: 'peas-garage',
      storage_area_id: 'garage-freezer',
      name: 'Frozen Peas',
      quantity: 5,
      min_quantity: 1,
    };
    const allItems = [kitchenPeas, garagePeas];
    expect(isLowStock(kitchenPeas, allItems)).toBe(false);
    expect(findMissingLowStockItems(allItems, [])).toHaveLength(0);

    // When combined total across both areas drops to <= min_quantity, flag once
    const lowTotalItems = [
      { ...kitchenPeas, quantity: 1, min_quantity: 2 },
      { ...garagePeas, quantity: 1, min_quantity: 2 },
    ];
    expect(isLowStock(lowTotalItems[0], lowTotalItems)).toBe(true);
    expect(findMissingLowStockItems(lowTotalItems, [])).toHaveLength(1);
  });

  it('does not show a low-stock alert for items that are checked off on the shopping list', () => {
    const inv: InventoryItem[] = [baseItem];
    const checkedShop: ShoppingListItem[] = [
      {
        id: 'shop-checked',
        household_id: 'hh-1',
        inventory_item_id: 'item-1',
        target_storage_area_id: 'area-1',
        name: 'Milk',
        category: 'Dairy & Eggs',
        quantity: 1,
        unit: 'L',
        is_checked: true,
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
      },
    ];
    expect(findMissingLowStockItems(inv, checkedShop)).toHaveLength(0);
    // Once deleted from the shopping list, it appears as missing low stock again
    expect(findMissingLowStockItems(inv, [])).toHaveLength(1);
  });

  it('finds duplicate unchecked shopping items and sorts shopping items by item type', () => {
    const items: ShoppingListItem[] = [
      {
        id: 's1',
        household_id: 'hh-1',
        inventory_item_id: null,
        target_storage_area_id: null,
        name: 'Pasta',
        category: 'Dry Goods',
        quantity: 1,
        unit: 'packs',
        is_checked: false,
        created_at: '2026-11-20T10:00:00Z',
        updated_at: '2026-11-20T10:00:00Z',
      },
      {
        id: 's2',
        household_id: 'hh-1',
        inventory_item_id: null,
        target_storage_area_id: null,
        name: 'Apples',
        category: 'Produce',
        quantity: 1,
        unit: 'bags',
        is_checked: false,
        created_at: '2026-11-20T10:01:00Z',
        updated_at: '2026-11-20T10:01:00Z',
      },
      {
        id: 's3',
        household_id: 'hh-1',
        inventory_item_id: null,
        target_storage_area_id: null,
        name: 'Milk',
        category: 'Dairy & Eggs',
        quantity: 2,
        unit: 'L',
        is_checked: false,
        created_at: '2026-11-20T10:02:00Z',
        updated_at: '2026-11-20T10:02:00Z',
      },
      {
        id: 's4',
        household_id: 'hh-1',
        inventory_item_id: null,
        target_storage_area_id: null,
        name: 'Bananas',
        category: 'Produce',
        quantity: 1,
        unit: 'packs',
        is_checked: true,
        created_at: '2026-11-20T10:03:00Z',
        updated_at: '2026-11-20T10:03:00Z',
      },
    ];

    expect(findDuplicateShoppingItem({ name: '  milk ' }, items)?.id).toBe('s3');
    // Checked items should not dedupe against new additions
    expect(findDuplicateShoppingItem({ name: 'Bananas' }, items)).toBeNull();

    const sorted = sortShoppingItemsByCategory(items.filter((i) => !i.is_checked));
    expect(sorted.map((i) => i.name)).toEqual(['Apples', 'Milk', 'Pasta']);

    const customSorted = sortShoppingItemsByCategory(
      items.filter((i) => !i.is_checked),
      ['Dry Goods', 'Produce', 'Dairy & Eggs'],
    );
    expect(customSorted.map((i) => i.name)).toEqual(['Pasta', 'Apples', 'Milk']);

    expect(isBuiltInCategory('Produce')).toBe(true);
    expect(isBuiltInCategory('Toiletries')).toBe(false);
    const allCats = getAllCategories(['Toiletries', 'Pet Food'], ['Toiletries', 'Bakery']);
    expect(allCats[0]).toBe('Toiletries');
    expect(allCats[1]).toBe('Bakery');
    expect(allCats).toContain('Pet Food');
    expect(allCats).toContain('Produce');
  });

  it('formats quantities and computes unit step amounts', () => {
    expect(formatQuantity(2.5, 'kg')).toBe('2.5 kg');
    expect(formatQuantity(3, 'pcs')).toBe('3 pcs');
    expect(computeStepAmount('g')).toBe(50);
    expect(computeStepAmount('kg')).toBe(0.5);
    expect(computeStepAmount('pcs')).toBe(1);
  });

  it('suggests matching shopping items in realtime ranked by prefix and source', () => {
    const suggestions = getShoppingSuggestions('mil', {
      itemPresets: [
        {
          id: 'p-1',
          household_id: 'hh-1',
          name: 'Whole Milk',
          category: 'Dairy & Eggs',
          default_unit: 'L',
          default_min_quantity: 1,
          default_storage_area_id: 'area-1',
          created_at: '',
        },
      ],
      inventoryItems: [
        baseItem, // "Milk"
        { ...baseItem, id: 'item-2', name: 'Almond Milk', quantity: 0 },
      ],
      shoppingListItems: [
        {
          id: 'shop-1',
          household_id: 'hh-1',
          inventory_item_id: 'item-1',
          target_storage_area_id: 'area-1',
          name: 'Milk',
          category: 'Dairy & Eggs',
          quantity: 2,
          unit: 'L',
          is_checked: false,
          created_at: '',
          updated_at: '',
        },
      ],
    });

    expect(suggestions.map((s) => s.name)).toEqual(['Milk', 'Whole Milk', 'Almond Milk']);
    expect(suggestions[0].onListQty).toBe(2);
    expect(suggestions[0].inStockQty).toBe(1);
    expect(suggestions[1].source).toBe('preset');
    expect(getShoppingSuggestions('   ', { itemPresets: [], inventoryItems: [], shoppingListItems: [] })).toEqual([]);
  });

  it('finds duplicate inventory items in the same storage area and picks earliest expiry', () => {
    const milkA: InventoryItem = { ...baseItem, id: 'm1', name: 'Milk', unit: 'bottles', quantity: 1 };
    const milkB: InventoryItem = { ...baseItem, id: 'm2', name: ' milk ', unit: 'Bottles', quantity: 1 };
    const milkOtherArea: InventoryItem = {
      ...baseItem,
      id: 'm3',
      storage_area_id: 'area-2',
      name: 'Milk',
      unit: 'bottles',
      quantity: 1,
    };
    const milkDiffUnit: InventoryItem = { ...baseItem, id: 'm4', name: 'Milk', unit: 'L', quantity: 2 };

    expect(
      findDuplicateInventoryItem(
        { storage_area_id: 'area-1', name: 'Milk', unit: 'bottles' },
        [milkA, milkOtherArea, milkDiffUnit],
      )?.id,
    ).toBe('m1');
    expect(
      findDuplicateInventoryItem(
        { storage_area_id: 'area-1', name: 'Milk', unit: 'packs' },
        [milkA],
      ),
    ).toBeNull();

    const groups = findDuplicateInventoryGroups([milkA, milkB, milkOtherArea, milkDiffUnit]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((i) => i.id)).toEqual(['m1', 'm2']);

    expect(pickEarliestExpiry('2026-12-10', '2026-12-05')).toBe('2026-12-05');
    expect(pickEarliestExpiry(null, '2026-12-05')).toBe('2026-12-05');
    expect(pickEarliestExpiry('2026-12-10', null)).toBe('2026-12-10');
  });
});
