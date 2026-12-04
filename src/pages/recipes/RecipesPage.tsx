import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Plus, Search, Upload, Users } from 'lucide-react';
import { RECIPE_CATEGORIES, type ParsedRecipeDraft } from '../../lib/recipeParser';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { RecipeEditorModal } from '../../components/recipes/RecipeEditorModal';
import { RecipeImportModal } from '../../components/recipes/RecipeImportModal';

export function RecipesPage() {
  const { canEdit } = useAuth();
  const canEditRecipes = canEdit('recipes');
  const { recipes } = useData();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [showEditor, setShowEditor] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importedDraft, setImportedDraft] = useState<ParsedRecipeDraft | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      if (categoryFilter !== 'All' && r.category !== categoryFilter) return false;
      if (!q) return true;
      const inTitle = r.title.toLowerCase().includes(q);
      const inDesc = r.description?.toLowerCase().includes(q) ?? false;
      const inIngredients = r.ingredients.some((i) => i.name.toLowerCase().includes(q));
      return inTitle || inDesc || inIngredients;
    });
  }, [recipes, search, categoryFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">Recipes</h1>
            {!canEditRecipes && (
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                View only
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Store favourite recipes, import from text or photos &amp; check ingredients against inventory
          </p>
        </div>

        {canEditRecipes && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Import
            </button>
            <button
              type="button"
              onClick={() => {
                setImportedDraft(null);
                setShowEditor(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              New Recipe
            </button>
          </div>
        )}
      </div>

      {/* Search & Category Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search recipes by name or ingredient…"
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm shadow-2xs outline-none focus:border-slate-900"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['All', ...RECIPE_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <BookOpen className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="text-sm font-semibold text-slate-800">
            {recipes.length === 0 ? 'No recipes saved yet' : 'No recipes match your filter'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add a recipe manually, paste one from a website, or snap a photo of a cookbook page.
          </p>
          {canEditRecipes && recipes.length === 0 && (
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800"
              >
                Import Text / Photo
              </button>
              <button
                type="button"
                onClick={() => setShowEditor(true)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                + New Recipe
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((recipe) => {
            const totalMins = (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
            return (
              <Link
                key={recipe.id}
                to={`/recipes/${recipe.id}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-slate-400"
              >
                <div>
                  <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                    {recipe.category}
                  </span>
                  <h2 className="mt-2 line-clamp-2 text-base font-bold text-slate-900">
                    {recipe.title}
                  </h2>
                  {recipe.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{recipe.description}</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    Serves {recipe.servings}
                  </span>
                  {totalMins > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {totalMins}m
                    </span>
                  )}
                  <span>{recipe.ingredients.length} ingredients</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {showImport && (
        <RecipeImportModal
          onClose={() => setShowImport(false)}
          onParsed={(draft) => {
            setShowImport(false);
            setImportedDraft(draft);
            setShowEditor(true);
          }}
        />
      )}

      {showEditor && (
        <RecipeEditorModal
          initialDraft={importedDraft}
          onClose={() => {
            setShowEditor(false);
            setImportedDraft(null);
          }}
          onSaved={(id) => navigate(`/recipes/${id}`)}
        />
      )}
    </div>
  );
}
