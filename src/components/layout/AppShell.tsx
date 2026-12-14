import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Cloud,
  CloudOff,
  Home,
  Package,
  RefreshCw,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { useTodoNotifications } from '../../hooks/useTodoNotifications';
import { getReminderStatus } from '../../lib/reminderUtils';
import { InstallPromptBanner } from '../pwa/InstallPromptBanner';
import type { FeatureKey } from '../../types/database';

const FEATURE_TABS: {
  key: FeatureKey;
  to: string;
  label: string;
  icon: typeof Package;
}[] = [
  { key: 'inventory', to: '/inventory', label: 'Inventory', icon: Package },
  { key: 'shopping', to: '/shopping', label: 'Shopping', icon: ShoppingCart },
  { key: 'recipes', to: '/recipes', label: 'Recipes', icon: BookOpen },
  { key: 'todos', to: '/todos', label: 'To-Do', icon: CheckSquare },
  { key: 'reminders', to: '/reminders', label: 'Reminders', icon: CalendarClock },
];

export function AppShell() {
  const {
    households,
    memberships,
    activeHousehold,
    setActiveHouseholdId,
    preferences,
    canView,
  } = useAuth();
  const { syncStatus, pendingCount, lastSyncError, syncNow, shoppingListItems, todoItems, importantReminders } =
    useData();
  const location = useLocation();
  const navigate = useNavigate();
  useTodoNotifications();

  const visibleFeatureTabs = FEATURE_TABS.filter(
    (item) => preferences.visibleTabs[item.key] && canView(item.key),
  );
  const uncheckedCount = shoppingListItems.filter((s) => !s.is_checked).length;
  const openTodosCount = todoItems.filter((t) => !t.is_completed).length;
  const activeRemindersCount = importantReminders.filter(
    (r) => getReminderStatus(r).isPromptActive,
  ).length;
  const onSettingsPage = location.pathname.startsWith('/settings');
  const returnTo = (location.state as { from?: string } | null)?.from || '/';

  const handleSettingsToggle = () => {
    if (onSettingsPage) {
      navigate(returnTo);
    } else {
      navigate('/settings', { state: { from: location.pathname } });
    }
  };

  const getBadgeCount = (key: FeatureKey) => {
    if (key === 'shopping') return uncheckedCount;
    if (key === 'todos') return openTodosCount;
    if (key === 'reminders') return activeRemindersCount;
    return 0;
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4 md:px-6">
          {/* Left: Brand, Space Switcher & Navigation */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link to="/" className="flex shrink-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-sky-400">
                LO
              </div>
              {households.length <= 1 && (
                <div className="hidden min-w-0 sm:block">
                  <p className="truncate text-sm font-bold leading-tight text-slate-900">
                    Life Organiser
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {activeHousehold?.name ?? 'My Home'}
                  </p>
                </div>
              )}
            </Link>

            {households.length > 1 && (
              <select
                aria-label="Switch active space"
                value={activeHousehold?.id ?? ''}
                onChange={(e) => {
                  setActiveHouseholdId(e.target.value);
                  if (!onSettingsPage) navigate('/');
                }}
                className="max-w-[150px] truncate rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-slate-900 sm:max-w-[190px]"
              >
                {households.map((h) => {
                  const role = memberships[h.id]?.role;
                  return (
                    <option key={h.id} value={h.id}>
                      {h.name}
                      {role === 'member' ? ' (Shared)' : ''}
                    </option>
                  );
                })}
              </select>
            )}

            {onSettingsPage ? (
              <Link
                to={returnTo}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to App</span>
              </Link>
            ) : (
              <>
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    `flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <Home className="h-4 w-4" />
                  <span>Home</span>
                </NavLink>

                {/* Desktop Feature Tabs */}
                <nav aria-label="Main sections" className="hidden items-center gap-1 md:flex">
                  {visibleFeatureTabs.map((item) => {
                    const badge = getBadgeCount(item.key);
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={({ isActive }) =>
                          `flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                            isActive
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`
                        }
                      >
                        <item.icon className="h-4 w-4" />
                        <span>{item.label}</span>
                        {badge > 0 && (
                          <span className="rounded-full bg-sky-500 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                            {badge}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </nav>
              </>
            )}
          </div>

          {/* Right: Sync Status + Settings Cog */}
          <div className="flex shrink-0 items-center gap-2">
            <SyncStatusPill
              status={syncStatus}
              pendingCount={pendingCount}
              lastError={lastSyncError}
              onSync={syncNow}
            />
            <button
              type="button"
              onClick={handleSettingsToggle}
              aria-label={onSettingsPage ? 'Close settings' : 'Settings'}
              title={onSettingsPage ? 'Back to App' : 'Settings'}
              className={`rounded-xl p-2 transition ${
                onSettingsPage
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Mobile Feature Tabs Row (hidden on Settings so Settings is independent) */}
        {!onSettingsPage && visibleFeatureTabs.length > 0 && (
          <nav
            aria-label="Feature tabs"
            className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 px-3 py-2 md:hidden"
          >
            {visibleFeatureTabs.map((item) => {
              const badge = getBadgeCount(item.key);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`
                  }
                >
                  <item.icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {badge > 0 && (
                    <span className="rounded-full bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                      {badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 md:p-6">
        <InstallPromptBanner />
        <Outlet />
      </main>
    </div>
  );
}

function SyncStatusPill({
  status,
  pendingCount,
  lastError,
  onSync,
}: {
  status: 'synced' | 'syncing' | 'offline' | 'error';
  pendingCount: number;
  lastError: string | null;
  onSync: () => Promise<void>;
}) {
  if (status === 'offline') {
    return (
      <div className="flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
        <CloudOff className="h-3.5 w-3.5" />
        <span>Offline{pendingCount > 0 ? ` (${pendingCount})` : ''}</span>
      </div>
    );
  }

  if (status === 'syncing') {
    return (
      <div className="flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-900">
        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        <span>Syncing…</span>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <button
        type="button"
        onClick={() => void onSync()}
        title={lastError ? `Sync error: ${lastError}` : 'Sync failed — click to retry'}
        className="flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-medium text-rose-900 hover:bg-rose-200"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        <span>Retry{pendingCount > 0 ? ` (${pendingCount})` : ''}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void onSync()}
      title="Synced with cloud"
      className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
    >
      <Cloud className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">
        {pendingCount > 0 ? `Sync (${pendingCount})` : 'Synced'}
      </span>
    </button>
  );
}
