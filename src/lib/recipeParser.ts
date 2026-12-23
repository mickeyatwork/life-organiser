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

const PREP_MODIFIERS = new Set([
  'fresh',
  'freshly',
  'chopped',
  'diced',
  'sliced',
  'minced',
  'grated',
  'crushed',
  'peeled',
  'halved',
  'quartered',
  'shredded',
  'cubed',
  'julienned',
  'trimmed',
  'rinsed',
  'drained',
  'sifted',
  'melted',
  'softened',
  'beaten',
  'whisked',
  'finely',
  'roughly',
  'thinly',
  'thickly',
  'small',
  'medium',
  'large',
  'big',
  'extra',
  'ripe',
  'raw',
  'cooked',
  'optional',
  'cracked',
  'coarse',
  'coarsely',
]);

const MEAT_HEAD_NOUNS = new Set(['beef', 'pork', 'lamb', 'turkey', 'chicken', 'veal']);

const INDIVISIBLE_COMPOUND_PHRASES = [
  'half and half',
  'mac and cheese',
  'macaroni and cheese',
  'sweet and sour',
  'pork and beans',
  'bread and butter',
  'cookies and cream',
  'salt and vinegar',
  'cheese and onion',
];

function stripServingSuffix(name: string): string {
  return name
    .replace(/(?:,\s*|\s+)(?:to taste|for seasoning|for serving|as needed|as required)\s*$/i, '')
    .trim();
}

/**
 * Splits a combined recipe ingredient line like "salt and pepper" or
 * "salt & freshly ground black pepper" into individual ingredient names so each
 * can be checked against inventory or added to the shopping list separately.
 */
export function splitCompoundIngredient(ingredientName: string): string[] {
  const cleaned = stripServingSuffix(ingredientName.trim());
  if (!cleaned) return [];

  const normalized = cleaned.toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ');
  if (INDIVISIBLE_COMPOUND_PHRASES.some((phrase) => normalized.includes(phrase))) {
    return [cleaned];
  }

  const parts = cleaned
    .split(/\s+(?:and|&)\s+/i)
    .map((part) => stripServingSuffix(part))
    .filter(Boolean);

  return parts.length > 1 ? parts : [cleaned];
}

/**
 * Words that turn a generic single-word ingredient into a fundamentally different item
 * (e.g. a recipe asking for "pepper" shouldn't match "Green Pepper", "butter" shouldn't
 * match "Peanut Butter", "milk" shouldn't match "Coconut Milk").
 */
const DISTINCT_VARIANT_MODIFIERS: Record<string, Set<string>> = {
  pepper: new Set([
    'green',
    'red',
    'yellow',
    'orange',
    'bell',
    'sweet',
    'chilli',
    'chili',
    'jalapeno',
    'cayenne',
    'roasted',
    'stuffed',
  ]),
  butter: new Set(['peanut', 'almond', 'cashew', 'cocoa', 'shea', 'apple', 'cookie']),
  milk: new Set(['coconut', 'condensed', 'evaporated']),
  flour: new Set(['almond', 'coconut', 'chickpea', 'corn', 'rice']),
};

function singularizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith('oes') && word.length > 4) {
    return word.slice(0, -2);
  }
  if (word.endsWith('ches') || word.endsWith('shes') || word.endsWith('xes')) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') && !word.endsWith('is')) {
    return word.slice(0, -1);
  }
  return word;
}

function tokenizeIngredientName(name: string, stripPrepModifiers: boolean): string[] {
  const cleaned = stripServingSuffix(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return [];
  const meaningful = cleaned
    .split(/\s+/)
    .filter((tok) => tok && !/^\d+(?:g|kg|ml|l|oz|lb|lbs|pk|pack|packs)?$/.test(tok))
    .map(singularizeWord);

  if (!stripPrepModifiers) return meaningful;
  const head = meaningful[meaningful.length - 1];
  const withoutPrep = meaningful.filter((tok) => {
    if (PREP_MODIFIERS.has(tok)) return false;
    if (tok === 'ground' && !MEAT_HEAD_NOUNS.has(head)) return false;
    return true;
  });
  return withoutPrep.length > 0 ? withoutPrep : meaningful;
}

function getIngredientMatchScore(ingredientName: string, storedName: string): number {
  const targetTokens = tokenizeIngredientName(ingredientName, true);
  const storedTokens = tokenizeIngredientName(storedName, false);
  if (targetTokens.length === 0 || storedTokens.length === 0) return 0;

  // Exact normalized token match (e.g. "green peppers" <-> "Green Pepper")
  if (
    targetTokens.length === storedTokens.length &&
    targetTokens.every((tok, idx) => tok === storedTokens[idx])
  ) {
    return 2;
  }

  // Subset match: every token in the requested ingredient must appear in the stored item,
  // and the head noun (last token) must match so "milk" matches "Whole Milk" but not
  // "Milk Chocolate", and "green pepper" never matches "Pepper" or "Black Pepper".
  const targetHead = targetTokens[targetTokens.length - 1];
  const storedHead = storedTokens[storedTokens.length - 1];
  if (targetHead !== storedHead) return 0;

  const storedSet = new Set(storedTokens);
  if (!targetTokens.every((tok) => storedSet.has(tok))) return 0;

  // Guard against generic single-word requests matching a distinct compound variant
  if (targetTokens.length === 1) {
    const excluded = DISTINCT_VARIANT_MODIFIERS[targetHead];
    if (excluded && storedTokens.slice(0, -1).some((tok) => excluded.has(tok))) {
      return 0;
    }
  }

  return 1;
}

function matchSingleIngredientInInventory(
  ingredientName: string,
  inventoryItems: InventoryItem[],
): InventoryItem | null {
  const target = ingredientName.trim();
  if (!target) return null;

  let best: InventoryItem | null = null;
  let bestScore = 0;
  for (const item of inventoryItems) {
    if (item.quantity <= 0) continue;
    const score = getIngredientMatchScore(target, item.name);
    if (score > bestScore) {
      best = item;
      bestScore = score;
      if (score === 2) break;
    }
  }
  return best;
}

/**
 * Checks if a recipe ingredient appears to be in stock in the user's Inventory.
 * Compound ingredients like "salt and pepper" are considered in stock only if every part is in stock.
 */
export function matchIngredientInInventory(
  ingredientName: string,
  inventoryItems: InventoryItem[],
): InventoryItem | null {
  const target = ingredientName.trim();
  if (!target) return null;

  const directMatch = matchSingleIngredientInInventory(target, inventoryItems);
  if (directMatch) return directMatch;

  const parts = splitCompoundIngredient(target);
  if (parts.length <= 1) return null;

  let firstMatch: InventoryItem | null = null;
  for (const part of parts) {
    const match = matchSingleIngredientInInventory(part, inventoryItems);
    if (!match) return null;
    if (!firstMatch) firstMatch = match;
  }
  return firstMatch;
}

function matchSingleIngredientOnShoppingList(
  ingredientName: string,
  shoppingItems: ShoppingListItem[],
): ShoppingListItem | null {
  const target = ingredientName.trim();
  if (!target) return null;

  let best: ShoppingListItem | null = null;
  let bestScore = 0;
  for (const item of shoppingItems) {
    if (item.is_checked) continue;
    const score = getIngredientMatchScore(target, item.name);
    if (score > bestScore) {
      best = item;
      bestScore = score;
      if (score === 2) break;
    }
  }
  return best;
}

/**
 * Checks if a recipe ingredient is already on the unchecked Shopping List.
 * Compound ingredients like "salt and pepper" match if every part is on the list.
 */
export function matchIngredientOnShoppingList(
  ingredientName: string,
  shoppingItems: ShoppingListItem[],
): ShoppingListItem | null {
  const target = ingredientName.trim();
  if (!target) return null;

  const directMatch = matchSingleIngredientOnShoppingList(target, shoppingItems);
  if (directMatch) return directMatch;

  const parts = splitCompoundIngredient(target);
  if (parts.length <= 1) return null;

  let firstMatch: ShoppingListItem | null = null;
  for (const part of parts) {
    const match = matchSingleIngredientOnShoppingList(part, shoppingItems);
    if (!match) return null;
    if (!firstMatch) firstMatch = match;
  }
  return firstMatch;
}

export interface IngredientPartStatus {
  name: string;
  inStock: boolean;
  onList: boolean;
}

export interface IngredientStockSummary {
  status: 'in_stock' | 'partial' | 'missing';
  inStockCount: number;
  totalParts: number;
  parts: IngredientPartStatus[];
  onList: boolean;
}

/**
 * Evaluates full, partial, or missing stock status for a recipe ingredient,
 * including per-part breakdown for compound ingredients like "salt and pepper".
 */
export function getIngredientStockSummary(
  ingredientName: string,
  inventoryItems: InventoryItem[],
  shoppingItems: ShoppingListItem[],
): IngredientStockSummary {
  const target = ingredientName.trim();
  if (!target) {
    return { status: 'missing', inStockCount: 0, totalParts: 1, parts: [], onList: false };
  }

  if (matchSingleIngredientInInventory(target, inventoryItems)) {
    return { status: 'in_stock', inStockCount: 1, totalParts: 1, parts: [], onList: false };
  }

  const splitParts = splitCompoundIngredient(target);
  if (splitParts.length <= 1) {
    return {
      status: 'missing',
      inStockCount: 0,
      totalParts: 1,
      parts: [],
      onList: Boolean(matchSingleIngredientOnShoppingList(target, shoppingItems)),
    };
  }

  const parts: IngredientPartStatus[] = splitParts.map((name) => {
    const inStock = Boolean(matchSingleIngredientInInventory(name, inventoryItems));
    const onList = !inStock && Boolean(matchSingleIngredientOnShoppingList(name, shoppingItems));
    return { name, inStock, onList };
  });

  const inStockCount = parts.filter((p) => p.inStock).length;
  const totalParts = parts.length;
  const status =
    inStockCount === totalParts ? 'in_stock' : inStockCount > 0 ? 'partial' : 'missing';
  const missingParts = parts.filter((p) => !p.inStock);
  const allMissingOnList = missingParts.length > 0 && missingParts.every((p) => p.onList);

  return {
    status,
    inStockCount,
    totalParts,
    parts,
    onList: allMissingOnList,
  };
}
