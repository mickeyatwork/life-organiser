import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Minus,
  Pencil,
  Plus,
  ShoppingCart,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import {
  formatIngredient,
  getIngredientShopName,
  getIngredientStockSummary,
  matchIngredientInInventory,
  scaleIngredientQuantity,
  splitCompoundIngredient,
} from '../../lib/recipeParser';
import { DEFAULT_ITEM_UNIT } from '../../lib/inventoryUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useWakeLock } from '../../hooks/useWakeLock';
import { RecipeEditorModal } from '../../components/recipes/RecipeEditorModal';

export function RecipeDetailPage() {
  const { recipeId } = useParams<{ recipeId: string }>();
  const navigate = useNavigate();
  const { canEdit } = useAuth();
  const canEditRecipes = canEdit('recipes');
  const canEditShopping = canEdit('shopping');
  const {
    recipes,
    inventoryItems,
    itemPresets,
    shoppingListItems,
    updateRecipe,
    deleteRecipe,
    addShoppingItem,
  } = useData();
  const wakeLock = useWakeLock();

  const recipe = recipes.find((r) => r.id === recipeId);
  const [servings, setServings] = useState<number | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState(false);
  const [mappingIngId, setMappingIngId] = useState<string | null>(null);
  const [mappingDraft, setMappingDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const activeServings = servings ?? recipe?.servings ?? 2;

  const knownShopItems = useMemo(() => {
    const names = new Set<string>();
    for (const p of itemPresets) names.add(p.name);
    for (const i of inventoryItems) names.add(i.name);
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [itemPresets, inventoryItems]);

  const ingredientMatches = useMemo(() => {
    if (!recipe) return [];
    return recipe.ingredients.map((ing) => {
      const shopName = getIngredientShopName(ing);
      const stock = getIngredientStockSummary(shopName, inventoryItems, shoppingListItems);
      return {
        ing,
        shopName,
        stock,
      };
    });
  }, [recipe, inventoryItems, shoppingListItems]);

  const missingFromInventory = ingredientMatches.filter((m) => m.stock.status !== 'in_stock');
  const hasSomeInStock = ingredientMatches.some((m) => m.stock.status !== 'missing');

  if (!recipe) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-slate-800">Recipe not found</p>
        <Link
          to="/recipes"
          className="mt-3 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Recipes
        </Link>
      </div>
    );
  }

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${recipe.title}"?`)) return;
    await deleteRecipe(recipe.id);
    navigate('/recipes', { replace: true });
  };

  const handleSaveShopAs = async (ingId: string) => {
    const cleaned = mappingDraft.trim() || undefined;
    const nextIngredients = recipe.ingredients.map((ing) =>
      ing.id === ingId ? { ...ing, shop_as: cleaned } : ing,
    );
    await updateRecipe(recipe.id, { ingredients: nextIngredients });
    setMappingIngId(null);
    setMappingDraft('');
  };

  const handleAddIngredientsToShopping = async (mode: 'missing' | 'all') => {
    const toAdd = mode === 'missing' ? missingFromInventory : ingredientMatches;
    if (toAdd.length === 0) return;

    let addedCount = 0;
    for (const { ing, shopName } of toAdd) {
      const parts = ing.shop_as ? [shopName] : splitCompoundIngredient(shopName);
      const targetNames =
        mode === 'missing' && parts.length > 1
          ? parts.filter((part) => !matchIngredientInInventory(part, inventoryItems))
          : parts;

      for (const itemName of targetNames) {
        const matchedPreset = itemPresets.find(
          (p) => p.name.trim().toLowerCase() === itemName.toLowerCase(),
        );
        const matchedInv = !matchedPreset
          ? inventoryItems.find((i) => i.name.trim().toLowerCase() === itemName.toLowerCase())
          : undefined;
        const scaled = scaleIngredientQuantity(ing.quantity, recipe.servings, activeServings);
        const amount = scaled && scaled > 0 ? scaled : 1;
        await addShoppingItem({
          name: itemName,
          category: matchedPreset?.category ?? matchedInv?.category ?? 'Other',
          quantity: amount,
          unit: ing.unit || matchedPreset?.default_unit || matchedInv?.unit || DEFAULT_ITEM_UNIT,
          target_storage_area_id:
            matchedPreset?.default_storage_area_id ?? matchedInv?.storage_area_id ?? null,
        });
        addedCount += 1;
      }
    }
    setNotice(
      mode === 'missing'
        ? `Added ${addedCount} missing ingredient(s) to your Shopping List.`
        : `Added ${addedCount} ingredient(s) to your Shopping List.`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Link
            to="/recipes"
            className="mt-0.5 rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              {recipe.category}
            </span>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{recipe.title}</h1>
            {recipe.description && (
              <p className="mt-1 text-sm text-slate-600">{recipe.description}</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              {recipe.prep_minutes != null && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Prep {recipe.prep_minutes}m
                </span>
              )}
              {recipe.cook_minutes != null && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Cook {recipe.cook_minutes}m
                </span>
              )}
              {recipe.source && <span>Source: {recipe.source}</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {wakeLock.supported && (
            <button
              type="button"
              onClick={wakeLock.toggle}
              aria-pressed={wakeLock.enabled}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                wakeLock.enabled
                  ? 'border-amber-300 bg-amber-100 text-amber-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              {wakeLock.enabled ? 'Screen On' : 'Keep Screen On'}
            </button>
          )}
          {canEditRecipes && (
            <>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                aria-label="Delete recipe"
                className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Ingredients Column */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Ingredients</h2>
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setServings(Math.max(1, activeServings - 1))}
                aria-label="Decrease servings"
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="inline-flex items-center gap-1 px-2 text-xs font-semibold text-slate-800">
                <Users className="h-3 w-3" />
                {activeServings}
              </span>
              <button
                type="button"
                onClick={() => setServings(activeServings + 1)}
                aria-label="Increase servings"
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {ingredientMatches.length === 0 ? (
            <p className="text-xs text-slate-500">No ingredients listed.</p>
          ) : (
            <>
              <datalist id="recipe-detail-shop-as">
                {knownShopItems.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <ul className="space-y-2 text-sm">
                {ingredientMatches.map(({ ing, stock }) => {
                  const isMapping = mappingIngId === ing.id;
                  return (
                    <li key={ing.id} className="space-y-1.5 rounded-xl bg-slate-50 px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="text-slate-800">
                            {formatIngredient(ing, recipe.servings, activeServings)}
                          </span>
                          {ing.shop_as && !isMapping && (
                            <p className="text-[11px] text-slate-500">
                              Shops as:{' '}
                              <span className="font-semibold text-slate-700">{ing.shop_as}</span>
                            </p>
                          )}
                          {stock.status === 'partial' && stock.parts.length > 1 && !isMapping && (
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                              {stock.parts.map((part, idx) => (
                                <span key={`${part.name}-${idx}`} className="inline-flex items-center gap-1">
                                  {idx > 0 && <span className="text-slate-300">·</span>}
                                  {part.inStock ? (
                                    <span className="font-medium text-emerald-700">✓ {part.name}</span>
                                  ) : part.onList ? (
                                    <span className="font-medium text-sky-700">
                                      {part.name} (on list)
                                    </span>
                                  ) : (
                                    <span className="font-medium text-amber-800">
                                      Missing: {part.name}
                                    </span>
                                  )}
                                </span>
                              ))}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {stock.status === 'in_stock' && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              In stock
                            </span>
                          )}
                          {stock.status === 'partial' && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                              {stock.inStockCount}/{stock.totalParts} in stock
                            </span>
                          )}
                          {stock.status === 'missing' && stock.onList && (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                              On list
                            </span>
                          )}
                          {canEditRecipes && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isMapping) {
                                  setMappingIngId(null);
                                } else {
                                  setMappingIngId(ing.id);
                                  setMappingDraft(ing.shop_as ?? '');
                                }
                              }}
                              title="Define how to shop for this ingredient"
                              className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                            >
                              {ing.shop_as ? 'Edit' : 'Shop as'}
                            </button>
                          )}
                        </div>
                      </div>

                      {isMapping && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveShopAs(ing.id);
                          }}
                          className="flex items-center gap-1.5 pt-1"
                        >
                          <input
                            type="text"
                            list="recipe-detail-shop-as"
                            autoFocus
                            value={mappingDraft}
                            onChange={(e) => setMappingDraft(e.target.value)}
                            placeholder="e.g. Eggs (leave blank to reset)"
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-slate-900"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Save
                          </button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {canEditShopping && ingredientMatches.length > 0 && (
            <div className="space-y-2">
              {missingFromInventory.length > 0 && hasSomeInStock ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleAddIngredientsToShopping('missing')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    Add {missingFromInventory.length} Missing to Shopping List
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddIngredientsToShopping('all')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Add All {ingredientMatches.length} Ingredients
                  </button>
                </>
              ) : missingFromInventory.length === 0 ? (
                <>
                  <p className="text-center text-xs font-medium text-emerald-700">
                    All ingredients are currently in stock
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleAddIngredientsToShopping('all')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    Add All to Shopping List Anyway
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleAddIngredientsToShopping('all')}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  Add All to Shopping List
                </button>
              )}
            </div>
          )}
        </section>

        {/* Method Column */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="text-base font-bold text-slate-900">Method</h2>
          {recipe.steps.length === 0 ? (
            <p className="text-xs text-slate-500">No method steps added yet.</p>
          ) : (
            <ol className="space-y-3">
              {recipe.steps.map((step, idx) => {
                const done = Boolean(checkedSteps[step.id]);
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setCheckedSteps((prev) => ({ ...prev, [step.id]: !prev[step.id] }))
                      }
                      className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                        done
                          ? 'border-emerald-200 bg-emerald-50/50 opacity-75'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          done ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                      </span>
                      <p
                        className={`text-sm leading-relaxed ${
                          done ? 'text-slate-500 line-through' : 'text-slate-800'
                        }`}
                      >
                        {step.text}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {editing && <RecipeEditorModal initialRecipe={recipe} onClose={() => setEditing(false)} />}
    </div>
  );
}
