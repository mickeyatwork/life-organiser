import { describe, expect, it } from 'vitest';
import {
  formatIngredient,
  getIngredientShopName,
  getIngredientStockSummary,
  matchIngredientInInventory,
  matchIngredientOnShoppingList,
  parseIngredientLine,
  parseRecipeText,
  scaleIngredientQuantity,
  splitCompoundIngredient,
} from './recipeParser';
import type { InventoryItem, ShoppingListItem } from '../types/database';

describe('parseIngredientLine', () => {
  it('parses compact metric quantities and notes', () => {
    const ing = parseIngredientLine('200g plain flour, sifted');
    expect(ing.quantity).toBe(200);
    expect(ing.unit).toBe('g');
    expect(ing.name).toBe('plain flour');
    expect(ing.notes).toBe('sifted');
  });

  it('parses fractions and spaced units', () => {
    const ing = parseIngredientLine('- 1 1/2 tbsp olive oil');
    expect(ing.quantity).toBe(1.5);
    expect(ing.unit).toBe('tbsp');
    expect(ing.name).toBe('olive oil');
  });

  it('parses unicode fractions', () => {
    const ing = parseIngredientLine('½ tsp salt');
    expect(ing.quantity).toBe(0.5);
    expect(ing.unit).toBe('tsp');
    expect(ing.name).toBe('salt');
  });
});

describe('parseRecipeText', () => {
  it('organises a full pasted recipe with headers and timings', () => {
    const raw = `
      Simple Pancakes
      Serves 4
      Prep: 10 mins
      Cook: 15 mins

      Ingredients:
      - 200g plain flour
      - 2 eggs
      - 300ml milk

      Method:
      1. Whisk the flour, eggs, and milk together until smooth.
      2. Heat a pan and cook each pancake for 2 minutes per side.
    `;
    const parsed = parseRecipeText(raw);
    expect(parsed.title).toBe('Simple Pancakes');
    expect(parsed.servings).toBe(4);
    expect(parsed.prep_minutes).toBe(10);
    expect(parsed.cook_minutes).toBe(15);
    expect(parsed.ingredients).toHaveLength(3);
    expect(parsed.ingredients[0]).toMatchObject({ quantity: 200, unit: 'g', name: 'plain flour' });
    expect(parsed.steps).toHaveLength(2);
    expect(parsed.steps[0].text).toContain('Whisk the flour');
  });

  it('groups standalone "Step 1" headers and wrapped multi-line step text cleanly', () => {
    const raw = `
      Quick Stir Fry

      Ingredients:
      - 200g noodles

      Step 1
      do the first bit of prep
      and chop the vegetables finely

      Step 2
      cook it all up in a hot wok
      until tender
    `;
    const parsed = parseRecipeText(raw);
    expect(parsed.steps).toHaveLength(2);
    expect(parsed.steps[0].text).toBe('do the first bit of prep and chop the vegetables finely');
    expect(parsed.steps[1].text).toBe('cook it all up in a hot wok until tender');
  });
});

describe('scaling and inventory matching', () => {
  it('scales ingredient quantities cleanly', () => {
    expect(scaleIngredientQuantity(200, 2, 4)).toBe(400);
    expect(scaleIngredientQuantity(1, 2, 1)).toBe(0.5);
    expect(
      formatIngredient({ id: '1', name: 'milk', quantity: 200, unit: 'ml' }, 2, 4),
    ).toBe('400 ml milk');
  });

  it('matches in-stock inventory items by name', () => {
    const inv: InventoryItem[] = [
      {
        id: 'inv-1',
        household_id: 'hh-1',
        storage_area_id: 'area-1',
        name: 'Whole Milk',
        category: 'Dairy & Eggs',
        quantity: 2,
        unit: 'L',
        min_quantity: 1,
        expires_on: null,
        barcode: null,
        notes: null,
        created_at: '',
        updated_at: '',
      },
    ];
    expect(matchIngredientInInventory('milk', inv)?.id).toBe('inv-1');
    expect(matchIngredientInInventory('butter', inv)).toBeNull();
  });

  it('does not falsely match distinct variants like green pepper against pepper or black pepper', () => {
    const makeInv = (id: string, name: string): InventoryItem => ({
      id,
      household_id: 'hh-1',
      storage_area_id: 'area-1',
      name,
      category: 'Condiments & Sauces',
      quantity: 1,
      unit: 'jars',
      min_quantity: 0,
      expires_on: null,
      barcode: null,
      notes: null,
      created_at: '',
      updated_at: '',
    });

    const inv = [
      makeInv('inv-pepper', 'Black Pepper'),
      makeInv('inv-generic-pepper', 'Pepper'),
      makeInv('inv-pb', 'Peanut Butter'),
      makeInv('inv-garlic-powder', 'Garlic Powder'),
      makeInv('inv-milk-choc', 'Milk Chocolate'),
    ];

    expect(matchIngredientInInventory('green pepper', inv)).toBeNull();
    expect(matchIngredientInInventory('red pepper', inv)).toBeNull();
    expect(matchIngredientInInventory('butter', inv)).toBeNull();
    expect(matchIngredientInInventory('garlic', inv)).toBeNull();
    expect(matchIngredientInInventory('milk', inv)).toBeNull();

    // Still matches valid variants and prep-modified ingredients
    expect(matchIngredientInInventory('black pepper', inv)?.id).toBe('inv-pepper');
    expect(matchIngredientInInventory('pepper', inv)?.id).toBe('inv-generic-pepper');
    expect(matchIngredientInInventory('diced green pepper', [makeInv('inv-gp', 'Green Peppers')])?.id).toBe(
      'inv-gp',
    );
    expect(matchIngredientInInventory('pepper', [makeInv('inv-gp', 'Green Pepper')])).toBeNull();
  });

  it('checks compound ingredients like salt and pepper as separate entities', () => {
    const makeInv = (id: string, name: string): InventoryItem => ({
      id,
      household_id: 'hh-1',
      storage_area_id: 'area-1',
      name,
      category: 'Condiments & Sauces',
      quantity: 1,
      unit: 'jars',
      min_quantity: 0,
      expires_on: null,
      barcode: null,
      notes: null,
      created_at: '',
      updated_at: '',
    });

    const saltAndBlackPepper = [makeInv('inv-salt', 'Sea Salt'), makeInv('inv-pepper', 'Black Pepper')];
    const saltOnly = [makeInv('inv-salt', 'Sea Salt')];

    expect(splitCompoundIngredient('salt and pepper')).toEqual(['salt', 'pepper']);
    expect(splitCompoundIngredient('salt & freshly ground black pepper to taste')).toEqual([
      'salt',
      'freshly ground black pepper',
    ]);
    expect(splitCompoundIngredient('sweet and sour sauce')).toEqual(['sweet and sour sauce']);

    // Both salt and pepper in stock -> matches
    expect(matchIngredientInInventory('salt and pepper', saltAndBlackPepper)).not.toBeNull();
    expect(matchIngredientInInventory('salt & pepper', saltAndBlackPepper)).not.toBeNull();
    expect(
      matchIngredientInInventory('salt and freshly ground black pepper to taste', saltAndBlackPepper),
    ).not.toBeNull();

    // Only salt in stock -> not in stock
    expect(matchIngredientInInventory('salt and pepper', saltOnly)).toBeNull();

    // Compound with green pepper still requires green pepper, not black pepper
    expect(matchIngredientInInventory('salt and green pepper', saltAndBlackPepper)).toBeNull();

    // Partial stock summary reports 1/2 in stock with per-part breakdown
    const partial = getIngredientStockSummary('salt and pepper', saltOnly, [
      {
        id: 'shop-pepper',
        household_id: 'hh-1',
        inventory_item_id: null,
        target_storage_area_id: null,
        name: 'Black Pepper',
        category: 'Condiments & Sauces',
        quantity: 1,
        unit: 'jars',
        is_checked: false,
        created_at: '',
        updated_at: '',
      },
    ]);
    expect(partial.status).toBe('partial');
    expect(partial.inStockCount).toBe(1);
    expect(partial.totalParts).toBe(2);
    expect(partial.parts).toEqual([
      { name: 'salt', inStock: true, onList: false },
      { name: 'pepper', inStock: false, onList: true },
    ]);
  });

  it('resolves shop_as ingredient overrides and matches shopping list items', () => {
    expect(getIngredientShopName({ name: 'egg yolk', shop_as: 'Eggs' })).toBe('Eggs');
    expect(getIngredientShopName({ name: 'egg yolk' })).toBe('egg yolk');

    const shop: ShoppingListItem[] = [
      {
        id: 'shop-1',
        household_id: 'hh-1',
        inventory_item_id: null,
        target_storage_area_id: null,
        name: 'Free Range Eggs',
        category: 'Dairy & Eggs',
        quantity: 1,
        unit: 'packs',
        is_checked: false,
        created_at: '',
        updated_at: '',
      },
    ];
    const shopName = getIngredientShopName({ name: 'egg yolk', shop_as: 'Eggs' });
    expect(matchIngredientOnShoppingList(shopName, shop)?.id).toBe('shop-1');
  });
});
