import { describe, expect, it } from 'vitest';
import {
  computeStepAmount,
  findMissingLowStockItems,
  formatQuantity,
  getExpiryInfo,
  isAlreadyOnShoppingList,
  isLowStock,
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
    // Checked items do not count as still needing to be bought
    expect(isAlreadyOnShoppingList({ id: 'item-2', name: 'Eggs' }, shop)).toBe(false);
    expect(isAlreadyOnShoppingList({ id: 'item-3', name: 'Butter' }, shop)).toBe(false);
  });

  it('formats quantities and computes unit step amounts', () => {
    expect(formatQuantity(2.5, 'kg')).toBe('2.5 kg');
    expect(formatQuantity(3, 'pcs')).toBe('3 pcs');
    expect(computeStepAmount('g')).toBe(50);
    expect(computeStepAmount('kg')).toBe(0.5);
    expect(computeStepAmount('pcs')).toBe(1);
  });
});
