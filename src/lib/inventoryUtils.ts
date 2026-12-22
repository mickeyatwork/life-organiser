import type {
  InventoryItem,
  ItemPreset,
  Recipe,
  ShoppingListItem,
  StorageAreaType,
} from '../types/database';

export const ITEM_CATEGORIES = [
  'Produce',
  'Dairy & Eggs',
  'Meat & Fish',
  'Chilled',
  'Frozen',
  'Dry Goods',
  'Condiments & Sauces',
  'Bakery',
  'Drinks',
  'Snacks',
  'Household',
  'Other',
] as const;

export const DEFAULT_ITEM_UNIT = 'packs';

export const ITEM_UNITS = [
  'packs',
  'pcs',
  'g',
  'kg',
  'ml',
  'L',
  'bags',
  'bottles',
  'jars',
  'tins',
  'boxes',
] as const;

export const STORAGE_AREA_TYPES: { value: StorageAreaType; label: string }[] = [
  { value: 'fridge', label: 'Fridge' },
  { value: 'freezer', label: 'Freezer' },
  { value: 'cupboard', label: 'Cupboard' },
  { value: 'pantry', label: 'Pantry' },
  { value: 'other', label: 'Other' },
];

export type ExpiryStatus = 'none' | 'fresh' | 'use_soon' | 'expired';

export interface ExpiryInfo {
  status: ExpiryStatus;
  daysRemaining: number | null;
  label: string | null;
}

/**
 * Computes expiry status relative to a reference date (defaults to today).
 * Items expiring within 3 days are flagged as `use_soon`.
 */
export function getExpiryInfo(expiresOn: string | null, referenceDate = new Date()): ExpiryInfo {
  if (!expiresOn) {
    return { status: 'none', daysRemaining: null, label: null };
  }

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const [year, month, day] = expiresOn.split('-').map(Number);
  if (!year || !month || !day) {
    return { status: 'none', daysRemaining: null, label: null };
  }
  const target = new Date(year, month - 1, day);
  const diffMs = target.getTime() - today.getTime();
  const daysRemaining = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    return {
      status: 'expired',
      daysRemaining,
      label: daysRemaining === -1 ? 'Expired yesterday' : `Expired ${Math.abs(daysRemaining)}d ago`,
    };
  }
  if (daysRemaining === 0) {
    return { status: 'use_soon', daysRemaining: 0, label: 'Expires today' };
  }
  if (daysRemaining <= 3) {
    return {
      status: 'use_soon',
      daysRemaining,
      label: daysRemaining === 1 ? '1d left' : `${daysRemaining}d left`,
    };
  }
  return { status: 'fresh', daysRemaining, label: `${daysRemaining}d left` };
}

/**
 * Computes the combined stock quantity across all storage areas for items with the same name.
 */
export function getTotalStockForItem(
  item: Pick<InventoryItem, 'name' | 'quantity'>,
  allInventoryItems?: Pick<InventoryItem, 'name' | 'quantity'>[],
): number {
  if (!allInventoryItems || allInventoryItems.length === 0) {
    return item.quantity;
  }
  const normalizedName = item.name.trim().toLowerCase();
  if (!normalizedName) return item.quantity;
  let total = 0;
  let matched = false;
  for (const other of allInventoryItems) {
    if (other.name.trim().toLowerCase() === normalizedName) {
      total += other.quantity;
      matched = true;
    }
  }
  return matched ? Number(total.toFixed(2)) : item.quantity;
}

export function isLowStock(
  item:
    | Pick<InventoryItem, 'name' | 'quantity' | 'min_quantity' | 'auto_restock'>
    | Pick<InventoryItem, 'quantity' | 'min_quantity' | 'auto_restock'>,
  allInventoryItems?: Pick<InventoryItem, 'name' | 'quantity'>[],
): boolean {
  if (item.auto_restock === false) return false;
  if (item.min_quantity <= 0) return false;
  const effectiveQty =
    allInventoryItems && 'name' in item
      ? getTotalStockForItem(item, allInventoryItems)
      : item.quantity;
  return effectiveQty <= item.min_quantity;
}

export function formatQuantity(quantity: number, unit: string): string {
  const rounded = Number.isInteger(quantity) ? quantity.toString() : Number(quantity.toFixed(2)).toString();
  return `${rounded} ${unit}`;
}

export function computeStepAmount(unit: string): number {
  if (unit === 'g' || unit === 'ml') return 50;
  if (unit === 'kg' || unit === 'L') return 0.5;
  return 1;
}

/**
 * Checks whether an inventory item is already on the shopping list (checked or unchecked).
 * Checked items still count as on the list until deleted or restocked.
 */
export function isAlreadyOnShoppingList(
  item: Pick<InventoryItem, 'id' | 'name'>,
  shoppingItems: ShoppingListItem[],
): boolean {
  const normalizedName = item.name.trim().toLowerCase();
  return shoppingItems.some(
    (s) => s.inventory_item_id === item.id || s.name.trim().toLowerCase() === normalizedName,
  );
}

/**
 * Finds an existing inventory item in the same storage area with the same name and unit.
 */
export function findDuplicateInventoryItem(
  input: { storage_area_id: string; name: string; unit?: string },
  inventoryItems: InventoryItem[],
): InventoryItem | null {
  const normalizedName = input.name.trim().toLowerCase();
  const normalizedUnit = (input.unit || DEFAULT_ITEM_UNIT).trim().toLowerCase();
  if (!normalizedName || !input.storage_area_id) return null;
  return (
    inventoryItems.find(
      (item) =>
        item.storage_area_id === input.storage_area_id &&
        item.name.trim().toLowerCase() === normalizedName &&
        item.unit.trim().toLowerCase() === normalizedUnit,
    ) ?? null
  );
}

/**
 * Returns the earlier of two YYYY-MM-DD expiry dates (or whichever is non-null).
 */
export function pickEarliestExpiry(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

/**
 * Groups duplicate inventory items sharing the same storage area, normalized name, and unit.
 * Only groups with 2 or more entries are returned.
 */
export function findDuplicateInventoryGroups(inventoryItems: InventoryItem[]): InventoryItem[][] {
  const groups = new Map<string, InventoryItem[]>();
  for (const item of inventoryItems) {
    const key = `${item.storage_area_id}::${item.name.trim().toLowerCase()}::${item.unit.trim().toLowerCase()}`;
    const list = groups.get(key);
    if (list) {
      list.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return Array.from(groups.values()).filter((g) => g.length > 1);
}

/**
 * Finds an existing unchecked shopping list item matching by inventory link or normalized name.
 */
export function findDuplicateShoppingItem(
  input: { name: string; inventory_item_id?: string | null },
  shoppingItems: ShoppingListItem[],
): ShoppingListItem | null {
  const normalizedName = input.name.trim().toLowerCase();
  if (!normalizedName && !input.inventory_item_id) return null;
  return (
    shoppingItems.find(
      (s) =>
        !s.is_checked &&
        ((input.inventory_item_id && s.inventory_item_id === input.inventory_item_id) ||
          s.name.trim().toLowerCase() === normalizedName),
    ) ?? null
  );
}

const BUILT_IN_CATEGORY_SET = new Set<string>(ITEM_CATEGORIES.map((c) => c.toLowerCase()));

export function isBuiltInCategory(category: string): boolean {
  return BUILT_IN_CATEGORY_SET.has(category.trim().toLowerCase());
}

/**
 * Returns a complete, deduplicated list of item categories (built-in + custom)
 * respecting a user's custom aisle order and dropping removed custom categories.
 */
export function normalizeCategoryOrder(
  customOrder?: string[] | null,
  customCategories?: string[] | null,
): string[] {
  const validCustoms: string[] = [];
  const validKeys = new Set<string>(BUILT_IN_CATEGORY_SET);

  for (const cat of customCategories ?? []) {
    const trimmed = cat.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || validKeys.has(key)) continue;
    validKeys.add(key);
    validCustoms.push(trimmed);
  }

  const allDefaults = [...ITEM_CATEGORIES, ...validCustoms];
  if (!customOrder || customOrder.length === 0) {
    return allDefaults;
  }

  // Map lowercase key -> canonical display name (built-in or custom)
  const canonicalMap = new Map<string, string>(
    allDefaults.map((c) => [c.toLowerCase(), c]),
  );

  const seen = new Set<string>();
  const result: string[] = [];
  for (const cat of customOrder) {
    const key = cat.trim().toLowerCase();
    const canonical = canonicalMap.get(key);
    if (!canonical || seen.has(key)) continue;
    seen.add(key);
    result.push(canonical);
  }
  for (const cat of allDefaults) {
    const key = cat.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cat);
    }
  }
  return result;
}

export function getAllCategories(
  customCategories?: string[] | null,
  customOrder?: string[] | null,
): string[] {
  return normalizeCategoryOrder(customOrder, customCategories);
}

export function getCategoryOrderIndex(
  category: string,
  customOrder?: string[] | null,
  customCategories?: string[] | null,
): number {
  const key = category.trim().toLowerCase();
  const normalized = normalizeCategoryOrder(customOrder, customCategories);
  const idx = normalized.findIndex((c) => c.toLowerCase() === key);
  return idx >= 0 ? idx : normalized.length;
}

/**
 * Sorts shopping list items by item type/category (respecting an optional custom aisle order)
 * and alphabetically by name within each category.
 */
export function sortShoppingItemsByCategory(
  items: ShoppingListItem[],
  customOrder?: string[] | null,
  customCategories?: string[] | null,
): ShoppingListItem[] {
  const orderList = normalizeCategoryOrder(customOrder, customCategories);
  const orderMap = new Map(orderList.map((c, idx) => [c.toLowerCase(), idx]));
  const fallback = orderList.length;
  return [...items].sort((a, b) => {
    const rankA = orderMap.get(a.category.trim().toLowerCase()) ?? fallback;
    const rankB = orderMap.get(b.category.trim().toLowerCase()) ?? fallback;
    if (rankA !== rankB) return rankA - rankB;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Finds low-stock inventory items (using combined stock across all storage areas)
 * that are not already on the shopping list (whether unchecked or checked).
 */
export function findMissingLowStockItems(
  inventoryItems: InventoryItem[],
  shoppingItems: ShoppingListItem[],
): InventoryItem[] {
  const linkedInventoryIds = new Set(
    shoppingItems.filter((s) => s.inventory_item_id).map((s) => s.inventory_item_id!),
  );
  const listedNames = new Set(shoppingItems.map((s) => s.name.trim().toLowerCase()));
  const seenNames = new Set<string>();

  const result: InventoryItem[] = [];
  for (const item of inventoryItems) {
    const key = item.name.trim().toLowerCase();
    if (
      isLowStock(item, inventoryItems) &&
      !linkedInventoryIds.has(item.id) &&
      !listedNames.has(key) &&
      !seenNames.has(key)
    ) {
      seenNames.add(key);
      result.push(item);
    }
  }
  return result;
}

export interface ShoppingSuggestion {
  key: string;
  name: string;
  category: string;
  unit: string;
  targetStorageAreaId: string | null;
  inventoryItemId: string | null;
  source: 'preset' | 'inventory' | 'shopping' | 'recipe';
  inStockQty: number | null;
  onListQty: number | null;
}

/**
 * Returns realtime item suggestions for the shopping list based on what the user is typing.
 * Pulls from saved presets, inventory items, existing shopping list items, and recipe ingredients,
 * deduplicated by name and ranked by prefix match then word match then substring match.
 */
export function getShoppingSuggestions(
  query: string,
  sources: {
    itemPresets: ItemPreset[];
    inventoryItems: InventoryItem[];
    shoppingListItems: ShoppingListItem[];
    recipes?: Recipe[];
  },
  limit = 8,
): ShoppingSuggestion[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return [];

  const byKey = new Map<string, ShoppingSuggestion>();

  // Aggregate total stock per normalized inventory item name
  const stockByName = new Map<string, { qty: number; unit: string; item: InventoryItem }>();
  for (const inv of sources.inventoryItems) {
    const key = inv.name.trim().toLowerCase();
    if (!key) continue;
    const existing = stockByName.get(key);
    if (existing) {
      existing.qty = Number((existing.qty + inv.quantity).toFixed(2));
    } else {
      stockByName.set(key, { qty: inv.quantity, unit: inv.unit, item: inv });
    }
  }

  // Track unchecked shopping list items
  const onListByName = new Map<string, ShoppingListItem>();
  for (const s of sources.shoppingListItems) {
    if (s.is_checked) continue;
    const key = s.name.trim().toLowerCase();
    if (key && !onListByName.has(key)) {
      onListByName.set(key, s);
    }
  }

  // 1. Saved presets (highest priority metadata)
  for (const preset of sources.itemPresets) {
    const key = preset.name.trim().toLowerCase();
    if (!key || byKey.has(key)) continue;
    const stock = stockByName.get(key);
    const onList = onListByName.get(key);
    byKey.set(key, {
      key,
      name: preset.name.trim(),
      category: preset.category,
      unit: preset.default_unit,
      targetStorageAreaId: preset.default_storage_area_id ?? stock?.item.storage_area_id ?? null,
      inventoryItemId: stock?.item.id ?? null,
      source: 'preset',
      inStockQty: stock ? stock.qty : null,
      onListQty: onList ? onList.quantity : null,
    });
  }

  // 2. Inventory items
  for (const [key, stock] of stockByName) {
    if (byKey.has(key)) continue;
    const onList = onListByName.get(key);
    byKey.set(key, {
      key,
      name: stock.item.name.trim(),
      category: stock.item.category,
      unit: stock.item.unit,
      targetStorageAreaId: stock.item.storage_area_id,
      inventoryItemId: stock.item.id,
      source: 'inventory',
      inStockQty: stock.qty,
      onListQty: onList ? onList.quantity : null,
    });
  }

  // 3. Existing shopping list items (including checked ones as recent history)
  for (const s of sources.shoppingListItems) {
    const key = s.name.trim().toLowerCase();
    if (!key || byKey.has(key)) continue;
    const onList = onListByName.get(key);
    byKey.set(key, {
      key,
      name: s.name.trim(),
      category: s.category,
      unit: s.unit,
      targetStorageAreaId: s.target_storage_area_id,
      inventoryItemId: s.inventory_item_id,
      source: 'shopping',
      inStockQty: null,
      onListQty: onList ? onList.quantity : null,
    });
  }

  // 4. Recipe ingredients (shop_as or name)
  for (const recipe of sources.recipes ?? []) {
    for (const ing of recipe.ingredients) {
      const displayName = (ing.shop_as?.trim() || ing.name.trim());
      const key = displayName.toLowerCase();
      if (!key || byKey.has(key)) continue;
      byKey.set(key, {
        key,
        name: displayName,
        category: 'Other',
        unit: ing.unit || DEFAULT_ITEM_UNIT,
        targetStorageAreaId: null,
        inventoryItemId: null,
        source: 'recipe',
        inStockQty: null,
        onListQty: null,
      });
    }
  }

  const sourcePriority: Record<ShoppingSuggestion['source'], number> = {
    preset: 0,
    inventory: 1,
    shopping: 2,
    recipe: 3,
  };

  const matched: { item: ShoppingSuggestion; matchRank: number }[] = [];
  for (const item of byKey.values()) {
    if (!item.key.includes(normalizedQuery)) continue;
    let matchRank = 2;
    if (item.key.startsWith(normalizedQuery)) {
      matchRank = 0;
    } else if (item.key.split(/\s+/).some((word) => word.startsWith(normalizedQuery))) {
      matchRank = 1;
    }
    matched.push({ item, matchRank });
  }

  matched.sort((a, b) => {
    if (a.matchRank !== b.matchRank) return a.matchRank - b.matchRank;
    if (sourcePriority[a.item.source] !== sourcePriority[b.item.source]) {
      return sourcePriority[a.item.source] - sourcePriority[b.item.source];
    }
    return a.item.name.localeCompare(b.item.name);
  });

  return matched.slice(0, limit).map((m) => m.item);
}

export interface BarcodeProductInfo {
  name: string;
  category: string;
  barcode: string;
}

function mapOpenFoodFactsCategory(tags?: string[]): string {
  if (!tags || tags.length === 0) return 'Other';
  const joined = tags.join(' ').toLowerCase();
  if (joined.includes('dairy') || joined.includes('milk') || joined.includes('cheese') || joined.includes('egg')) {
    return 'Dairy & Eggs';
  }
  if (joined.includes('meat') || joined.includes('poultry') || joined.includes('fish') || joined.includes('seafood')) {
    return 'Meat & Fish';
  }
  if (joined.includes('frozen')) return 'Frozen';
  if (joined.includes('beverage') || joined.includes('drink') || joined.includes('juice') || joined.includes('water')) {
    return 'Drinks';
  }
  if (joined.includes('bread') || joined.includes('bakery') || joined.includes('pastry')) return 'Bakery';
  if (joined.includes('sauce') || joined.includes('condiment') || joined.includes('spice')) {
    return 'Condiments & Sauces';
  }
  if (joined.includes('snack') || joined.includes('chocolate') || joined.includes('biscuit')) return 'Snacks';
  if (joined.includes('fruit') || joined.includes('vegetable') || joined.includes('produce')) return 'Produce';
  if (joined.includes('pasta') || joined.includes('rice') || joined.includes('cereal') || joined.includes('flour')) {
    return 'Dry Goods';
  }
  return 'Other';
}

/**
 * Looks up a barcode on Open Food Facts (public read API, no API key required).
 * Returns null when offline or when product is not found.
 */
export async function lookupBarcode(barcode: string): Promise<BarcodeProductInfo | null> {
  if (!navigator.onLine) return null;
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,categories_tags`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        brands?: string;
        categories_tags?: string[];
      };
    };
    if (data.status !== 1 || !data.product?.product_name) return null;
    const brand = data.product.brands?.split(',')[0]?.trim();
    const productName = data.product.product_name.trim();
    const name = brand && !productName.toLowerCase().includes(brand.toLowerCase())
      ? `${brand} ${productName}`
      : productName;

    return {
      name,
      category: mapOpenFoodFactsCategory(data.product.categories_tags),
      barcode,
    };
  } catch {
    return null;
  }
}
