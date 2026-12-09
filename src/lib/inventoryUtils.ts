import type { InventoryItem, ShoppingListItem, StorageAreaType } from '../types/database';

export const ITEM_CATEGORIES = [
  'Produce',
  'Dairy & Eggs',
  'Meat & Fish',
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

export function isLowStock(
  item: Pick<InventoryItem, 'quantity' | 'min_quantity' | 'auto_restock'>,
): boolean {
  if (item.auto_restock === false) return false;
  return item.min_quantity > 0 && item.quantity <= item.min_quantity;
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
 * Checks whether an inventory item is already represented as an unchecked item on the shopping list.
 */
export function isAlreadyOnShoppingList(
  item: Pick<InventoryItem, 'id' | 'name'>,
  shoppingItems: ShoppingListItem[],
): boolean {
  const normalizedName = item.name.trim().toLowerCase();
  return shoppingItems.some(
    (s) =>
      !s.is_checked &&
      (s.inventory_item_id === item.id || s.name.trim().toLowerCase() === normalizedName),
  );
}

/**
 * Finds low-stock inventory items that are not already represented on the shopping list.
 */
export function findMissingLowStockItems(
  inventoryItems: InventoryItem[],
  shoppingItems: ShoppingListItem[],
): InventoryItem[] {
  const linkedInventoryIds = new Set(
    shoppingItems.filter((s) => !s.is_checked && s.inventory_item_id).map((s) => s.inventory_item_id!),
  );
  const activeNames = new Set(
    shoppingItems.filter((s) => !s.is_checked).map((s) => s.name.trim().toLowerCase()),
  );

  return inventoryItems.filter(
    (item) =>
      isLowStock(item) &&
      !linkedInventoryIds.has(item.id) &&
      !activeNames.has(item.name.trim().toLowerCase()),
  );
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
