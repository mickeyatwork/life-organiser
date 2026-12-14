import type {
  InventoryItem,
  RecipeIngredient,
  RecipeStep,
  ShoppingListItem,
} from '../types/database';

export const RECIPE_CATEGORIES = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Dessert',
  'Snack',
  'Baking',
  'Soup & Salad',
  'Drinks',
  'Meal Prep',
  'Other',
] as const;

export interface ParsedRecipeDraft {
  title: string;
  description: string;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

const UNICODE_FRACTIONS: Record<string, number> = {
  '¼': 0.25,
  '½': 0.5,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 0.125,
  '⅜': 0.375,
  '⅝': 0.625,
  '⅞': 0.875,
};

const KNOWN_UNITS = new Set([
  'g',
  'gram',
  'grams',
  'kg',
  'kilogram',
  'kilograms',
  'ml',
  'l',
  'litre',
  'litres',
  'liter',
  'liters',
  'tsp',
  'teaspoon',
  'teaspoons',
  'tbsp',
  'tablespoon',
  'tablespoons',
  'cup',
  'cups',
  'oz',
  'lb',
  'lbs',
  'pinch',
  'clove',
  'cloves',
  'slice',
  'slices',
  'tin',
  'tins',
  'can',
  'cans',
  'pack',
  'packs',
  'bunch',
  'handful',
  'pcs',
  'piece',
  'pieces',
]);

function normalizeUnit(raw: string): string {
  const lower = raw.toLowerCase().replace(/\.$/, '');
  if (lower === 'gram' || lower === 'grams') return 'g';
  if (lower === 'kilogram' || lower === 'kilograms') return 'kg';
  if (lower === 'litre' || lower === 'litres' || lower === 'liter' || lower === 'liters') return 'L';
  if (lower === 'teaspoon' || lower === 'teaspoons') return 'tsp';
  if (lower === 'tablespoon' || lower === 'tablespoons') return 'tbsp';
  if (lower === 'piece' || lower === 'pieces') return 'pcs';
  return lower;
}

function parseLeadingNumber(token: string): number | null {
  let clean = token.trim();
  for (const [sym, val] of Object.entries(UNICODE_FRACTIONS)) {
    if (clean === sym) return Number(val.toFixed(2));
    if (clean.endsWith(sym)) {
      const whole = Number(clean.slice(0, -1));
      if (!Number.isNaN(whole)) return Number((whole + val).toFixed(2));
    }
  }
  if (/^\d+\/\d+$/.test(clean)) {
    const [num, den] = clean.split('/').map(Number);
    if (den > 0) return Number((num / den).toFixed(2));
  }
  clean = clean.replace(/,/g, '.');
  if (/^\d+(\.\d+)?$/.test(clean)) {
    return Number(clean);
  }
  return null;
}

export function parseIngredientLine(line: string): RecipeIngredient {
  const cleaned = line
    .replace(/^[-*•▪▫◦–—]\s*/, '')
    .replace(/^\[\s*[xX ]?\s*\]\s*/, '')
    .trim();

  // Handle compact quantity+unit like "200g flour" or "1.5kg potatoes"
  const compactMatch = cleaned.match(/^(\d+(?:[.,]\d+)?)\s*(g|kg|ml|l|oz|lb|lbs|tsp|tbsp)\b\s*(.*)$/i);
  if (compactMatch) {
    const qty = Number(compactMatch[1].replace(',', '.'));
    const unit = normalizeUnit(compactMatch[2]);
    const rest = compactMatch[3].trim();
    const [namePart, ...noteParts] = rest.split(',');
    return {
      id: crypto.randomUUID(),
      quantity: Number.isNaN(qty) ? null : qty,
      unit,
      name: (namePart || rest).trim(),
      notes: noteParts.join(',').trim() || undefined,
    };
  }

  const tokens = cleaned.split(/\s+/);
  let quantity: number | null = null;
  let idx = 0;

  if (tokens.length > 0) {
    const first = parseLeadingNumber(tokens[0]);
    if (first !== null) {
      quantity = first;
      idx = 1;
      // Mixed fraction like "1 1/2 cups"
      if (tokens.length > 1) {
        const second = parseLeadingNumber(tokens[1]);
        if (second !== null && second < 1) {
          quantity = Number((quantity + second).toFixed(2));
          idx = 2;
        }
      }
    }
  }

  let unit = '';
  if (idx < tokens.length) {
    const candidate = tokens[idx].toLowerCase().replace(/\.$/, '');
    if (KNOWN_UNITS.has(candidate)) {
      unit = normalizeUnit(candidate);
      idx += 1;
      if (tokens[idx]?.toLowerCase() === 'of') {
        idx += 1;
      }
    }
  }

  const remainder = tokens.slice(idx).join(' ').trim();
  const [namePart, ...noteParts] = remainder.split(',');
  return {
    id: crypto.randomUUID(),
    quantity,
    unit,
    name: (namePart || cleaned).trim(),
    notes: noteParts.join(',').trim() || undefined,
  };
}

function parseMinutes(text: string): number | null {
  let total = 0;
  const hrMatch = text.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b/i);
  const minMatch = text.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (hrMatch) total += Number(hrMatch[1]) * 60;
  if (minMatch) total += Number(minMatch[1]);
  return total > 0 ? total : null;
}

function isIngredientsHeader(line: string): boolean {
  return /^(?:ingredients|what you(?:'|’)ll need|shopping list)\s*:?$/i.test(line.trim());
}

function isMethodHeader(line: string): boolean {
  return /^(?:method|instructions|directions|steps|preparation|how to make(?: it)?)\s*:?$/i.test(
    line.trim(),
  );
}

function looksLikeIngredient(line: string): boolean {
  const trimmed = line.trim();
  if (/^[-*•▪▫◦]\s*/.test(trimmed)) return true;
  if (/^(\d+|[¼½¾⅓⅔⅛])\s*(\/\d+)?\s*(g|kg|ml|l|tsp|tbsp|cup|cups|oz|lb|clove|tin|can|pack|pinch|slice)/i.test(trimmed)) {
    return true;
  }
  return trimmed.length <= 55 && /^\d/.test(trimmed) && !/^\d+[.)]\s+[A-Z]/.test(trimmed);
}

function isStandaloneStepMarker(line: string): boolean {
  return /^(?:step\s*\d+\s*[:.)-]?|\d+[.)])$/i.test(line.trim());
}

function stripInlineStepPrefix(line: string): { matched: boolean; text: string } {
  const match = line.match(/^(?:step\s*\d+\s*[:.)-]\s*|\d+[.):-]\s+)(.+)$/i);
  if (!match) return { matched: false, text: line };
  return { matched: true, text: match[1].trim() };
}

function joinWrappedLine(prev: string, next: string): string {
  if (prev.endsWith('-') && /^[a-z]/.test(next)) {
    return `${prev.slice(0, -1)}${next}`;
  }
  return `${prev} ${next}`;
}

/**
 * Parses pasted or OCR-extracted recipe text into structured title, timings,
 * ingredients, and ordered method steps.
 */
export function parseRecipeText(rawText: string): ParsedRecipeDraft {
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');

  let title = '';
  let servings = 2;
  let prepMinutes: number | null = null;
  let cookMinutes: number | null = null;

  const ingredientLines: string[] = [];
  const stepLines: string[] = [];
  const metaLines: string[] = [];

  let section: 'header' | 'ingredients' | 'method' = 'header';
  let currentStep = '';
  let awaitingStepBody = false;

  const flushCurrentStep = () => {
    const trimmed = currentStep.trim();
    if (trimmed) {
      stepLines.push(trimmed);
    }
    currentStep = '';
  };

  for (const rawLine of rawLines) {
    const line = rawLine.trim();

    // Blank line: flushes the active step paragraph (unless we just saw a "Step 1" header)
    if (!line) {
      if (section === 'method' && !awaitingStepBody) {
        flushCurrentStep();
      }
      continue;
    }

    if (isIngredientsHeader(line)) {
      flushCurrentStep();
      section = 'ingredients';
      continue;
    }
    if (isMethodHeader(line)) {
      flushCurrentStep();
      section = 'method';
      continue;
    }

    // Metadata extraction (servings, prep time, cook time)
    const servesMatch =
      line.match(/(?:serves|servings|yield)\s*:?\s*(\d+)/i) || line.match(/^(\d+)\s*servings?$/i);
    if (servesMatch && section === 'header') {
      servings = Math.max(1, Number(servesMatch[1]));
      continue;
    }
    const prepMatch = line.match(/prep(?:\s*time)?\s*:?\s*(.+)/i);
    if (prepMatch && section === 'header') {
      const mins = parseMinutes(prepMatch[1]);
      if (mins !== null) {
        prepMinutes = mins;
        continue;
      }
    }
    const cookMatch = line.match(/cook(?:\s*time)?\s*:?\s*(.+)/i);
    if (cookMatch && section === 'header') {
      const mins = parseMinutes(cookMatch[1]);
      if (mins !== null) {
        cookMinutes = mins;
        continue;
      }
    }

    if (section === 'ingredients') {
      if (isStandaloneStepMarker(line)) {
        section = 'method';
        flushCurrentStep();
        awaitingStepBody = true;
      } else {
        ingredientLines.push(line);
      }
    } else if (section === 'method') {
      if (isStandaloneStepMarker(line)) {
        flushCurrentStep();
        awaitingStepBody = true;
        continue;
      }

      const inline = stripInlineStepPrefix(line);
      if (inline.matched) {
        flushCurrentStep();
        currentStep = inline.text;
        awaitingStepBody = false;
      } else if (awaitingStepBody || !currentStep) {
        currentStep = line;
        awaitingStepBody = false;
      } else {
        currentStep = joinWrappedLine(currentStep, line);
      }
    } else {
      if (!title) {
        title = line.replace(/^#+\s*/, '');
      } else if (isStandaloneStepMarker(line)) {
        section = 'method';
        awaitingStepBody = true;
      } else if (looksLikeIngredient(line)) {
        section = 'ingredients';
        ingredientLines.push(line);
      } else if (stripInlineStepPrefix(line).matched) {
        section = 'method';
        currentStep = stripInlineStepPrefix(line).text;
        awaitingStepBody = false;
      } else {
        metaLines.push(line);
      }
    }
  }

  flushCurrentStep();

  // Fallback if no explicit Method header was found: long non-ingredient lines become steps
  if (stepLines.length === 0 && metaLines.length > 0) {
    for (const ml of metaLines) {
      if (ml.length > 35) {
        stepLines.push(ml);
      }
    }
  }

  return {
    title: title || 'Imported Recipe',
    description: stepLines.length === 0 ? '' : metaLines.join(' ').slice(0, 240),
    servings,
    prep_minutes: prepMinutes,
    cook_minutes: cookMinutes,
    ingredients: ingredientLines.map(parseIngredientLine),
    steps: stepLines
      .filter((s) => s.length > 0)
      .map((text) => ({ id: crypto.randomUUID(), text })),
  };
}

export function scaleIngredientQuantity(
  quantity: number | null,
  baseServings: number,
  targetServings: number,
): number | null {
  if (quantity === null || baseServings <= 0) return quantity;
  const scaled = (quantity * targetServings) / baseServings;
  return Number(scaled.toFixed(2));
}

export function formatIngredient(
  ing: RecipeIngredient,
  baseServings = 1,
  targetServings = 1,
): string {
  const scaled = scaleIngredientQuantity(ing.quantity, baseServings, targetServings);
  const qtyStr =
    scaled !== null
      ? Number.isInteger(scaled)
        ? scaled.toString()
        : Number(scaled.toFixed(2)).toString()
      : '';
  const unitStr = ing.unit ? ing.unit : '';
  const prefix = [qtyStr, unitStr].filter(Boolean).join(' ');
  const main = prefix ? `${prefix} ${ing.name}` : ing.name;
  return ing.notes ? `${main}, ${ing.notes}` : main;
}

/**
 * Returns the item name used when checking inventory or adding to the shopping list
 * (prefers `shop_as` override, e.g. "Eggs" for "egg yolk").
 */
export function getIngredientShopName(ing: Pick<RecipeIngredient, 'name' | 'shop_as'>): string {
  return ing.shop_as?.trim() || ing.name.trim();
}

/**
 * Checks if a recipe ingredient appears to be in stock in the user's Inventory.
 */
export function matchIngredientInInventory(
  ingredientName: string,
  inventoryItems: InventoryItem[],
): InventoryItem | null {
  const target = ingredientName.trim().toLowerCase();
  if (!target) return null;
  return (
    inventoryItems.find((item) => {
      if (item.quantity <= 0) return false;
      const invName = item.name.trim().toLowerCase();
      return invName === target || invName.includes(target) || target.includes(invName);
    }) ?? null
  );
}

/**
 * Checks if a recipe ingredient is already on the unchecked Shopping List.
 */
export function matchIngredientOnShoppingList(
  ingredientName: string,
  shoppingItems: ShoppingListItem[],
): ShoppingListItem | null {
  const target = ingredientName.trim().toLowerCase();
  if (!target) return null;
  return (
    shoppingItems.find((item) => {
      if (item.is_checked) return false;
      const shopName = item.name.trim().toLowerCase();
      return shopName === target || shopName.includes(target) || target.includes(shopName);
    }) ?? null
  );
}
