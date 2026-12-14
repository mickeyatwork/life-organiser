import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getCachedMeta, saveCachedMeta } from '../lib/offlineDb';
import {
  canEditFeature,
  canViewFeature,
  getEffectivePermissions,
} from '../lib/permissions';
import {
  DEFAULT_USER_PREFERENCES,
  FULL_FEATURE_PERMISSIONS,
  type FeatureKey,
  type FeaturePermissions,
  type Household,
  type Profile,
  type UserPreferences,
} from '../types/database';

export interface UserHouseholdMembership {
  household_id: string;
  role: 'owner' | 'member';
  permissions: FeaturePermissions;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  preferences: UserPreferences;
  households: Household[];
  memberships: Record<string, UserHouseholdMembership>;
  activeHousehold: Household | null;
  activeRole: 'owner' | 'member';
  activePermissions: FeaturePermissions;
  isOwner: boolean;
  canView: (feature: FeatureKey) => boolean;
  canEdit: (feature: FeatureKey) => boolean;
  setActiveHouseholdId: (id: string) => void;
  refreshHouseholds: () => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  updateProfileName: (displayName: string) => Promise<{ error: string | null }>;
  updateEmail: (newEmail: string) => Promise<{ error: string | null }>;
  updatePassword: (newPassword: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const HOUSEHOLDS_CACHE_KEY = 'cached_households';
const MEMBERSHIPS_CACHE_KEY = 'cached_memberships';
const ACTIVE_HOUSEHOLD_KEY = 'active_household_id';
const PROFILE_CACHE_KEY = 'cached_profile';

function normalizePreferences(raw?: Partial<UserPreferences> | null): UserPreferences {
  return {
    visibleTabs: {
      overview: raw?.visibleTabs?.overview ?? DEFAULT_USER_PREFERENCES.visibleTabs.overview,
      inventory: raw?.visibleTabs?.inventory ?? DEFAULT_USER_PREFERENCES.visibleTabs.inventory,
      shopping: raw?.visibleTabs?.shopping ?? DEFAULT_USER_PREFERENCES.visibleTabs.shopping,
      todos: raw?.visibleTabs?.todos ?? DEFAULT_USER_PREFERENCES.visibleTabs.todos,
      recipes: raw?.visibleTabs?.recipes ?? DEFAULT_USER_PREFERENCES.visibleTabs.recipes,
      reminders: raw?.visibleTabs?.reminders ?? DEFAULT_USER_PREFERENCES.visibleTabs.reminders,
    },
    notificationsEnabled: raw?.notificationsEnabled ?? DEFAULT_USER_PREFERENCES.notificationsEnabled,
    ...(raw?.shoppingCategoryOrder ? { shoppingCategoryOrder: raw.shoppingCategoryOrder } : {}),
    ...(raw?.customCategories ? { customCategories: raw.customCategories } : {}),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_USER_PREFERENCES);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [memberships, setMemberships] = useState<Record<string, UserHouseholdMembership>>({});
  const [activeHouseholdId, setActiveHouseholdIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadUserContext = useCallback(async (uid: string) => {
    const [cachedList, cachedMemberships, cachedActive, cachedProfile] = await Promise.all([
      getCachedMeta<Household[]>(`${HOUSEHOLDS_CACHE_KEY}:${uid}`),
      getCachedMeta<Record<string, UserHouseholdMembership>>(`${MEMBERSHIPS_CACHE_KEY}:${uid}`),
      getCachedMeta<string>(`${ACTIVE_HOUSEHOLD_KEY}:${uid}`),
      getCachedMeta<Profile>(`${PROFILE_CACHE_KEY}:${uid}`),
    ]);

    if (cachedList && cachedList.length > 0) {
      setHouseholds(cachedList);
      setActiveHouseholdIdState((prev) => prev ?? cachedActive ?? cachedList[0].id);
    }
    if (cachedMemberships) {
      setMemberships(cachedMemberships);
    }
    if (cachedProfile) {
      setProfile(cachedProfile);
      setPreferences(normalizePreferences(cachedProfile.preferences));
    }

    if (!isSupabaseConfigured || !navigator.onLine) return;

    const [householdsRes, membershipsRes, profileRes] = await Promise.all([
      supabase
        .from('households')
        .select('id, name, created_by, created_at')
        .order('created_at', { ascending: true }),
      supabase
        .from('household_members')
        .select('household_id, role, permissions')
        .eq('user_id', uid),
      supabase
        .from('profiles')
        .select('id, display_name, avatar_url, preferences, created_at')
        .eq('id', uid)
        .maybeSingle(),
    ]);

    if (!householdsRes.error && householdsRes.data) {
      const list = householdsRes.data as Household[];
      setHouseholds(list);
      await saveCachedMeta(`${HOUSEHOLDS_CACHE_KEY}:${uid}`, list);
      if (list.length > 0) {
        const preferred =
          (cachedActive && list.some((h) => h.id === cachedActive) && cachedActive) || list[0].id;
        setActiveHouseholdIdState((prev) =>
          prev && list.some((h) => h.id === prev) ? prev : preferred,
        );
      }
    }

    if (!membershipsRes.error && membershipsRes.data) {
      const map: Record<string, UserHouseholdMembership> = {};
      for (const row of membershipsRes.data as {
        household_id: string;
        role: 'owner' | 'member';
        permissions?: Partial<FeaturePermissions> | null;
      }[]) {
        map[row.household_id] = {
          household_id: row.household_id,
          role: row.role,
          permissions: getEffectivePermissions(row.role, row.permissions),
        };
      }
      setMemberships(map);
      await saveCachedMeta(`${MEMBERSHIPS_CACHE_KEY}:${uid}`, map);
    }

    if (!profileRes.error && profileRes.data) {
      const nextProfile = profileRes.data as Profile;
      setProfile(nextProfile);
      setPreferences(normalizePreferences(nextProfile.preferences));
      await saveCachedMeta(`${PROFILE_CACHE_KEY}:${uid}`, nextProfile);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await loadUserContext(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        void loadUserContext(nextSession.user.id);
      } else {
        setProfile(null);
        setPreferences(DEFAULT_USER_PREFERENCES);
        setHouseholds([]);
        setMemberships({});
        setActiveHouseholdIdState(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadUserContext]);

  const setActiveHouseholdId = useCallback(
    (id: string) => {
      setActiveHouseholdIdState(id);
      if (user) {
        void saveCachedMeta(`${ACTIVE_HOUSEHOLD_KEY}:${user.id}`, id);
      }
    },
    [user],
  );

  const refreshHouseholds = useCallback(async () => {
    if (user) {
      await loadUserContext(user.id);
    }
  }, [user, loadUserContext]);

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const nextPrefs = normalizePreferences({
        ...preferences,
        ...patch,
        visibleTabs: {
          ...preferences.visibleTabs,
          ...(patch.visibleTabs ?? {}),
        },
      });
      setPreferences(nextPrefs);

      if (!user) return;

      const updatedProfile: Profile = {
        id: user.id,
        display_name: profile?.display_name ?? null,
        avatar_url: profile?.avatar_url ?? null,
        created_at: profile?.created_at ?? new Date().toISOString(),
        preferences: nextPrefs,
      };
      setProfile(updatedProfile);
      await saveCachedMeta(`${PROFILE_CACHE_KEY}:${user.id}`, updatedProfile);

      if (isSupabaseConfigured && navigator.onLine) {
        await supabase.from('profiles').update({ preferences: nextPrefs }).eq('id', user.id);
      }
    },
    [preferences, profile, user],
  );

  const updateProfileName = useCallback(
    async (displayName: string): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      const trimmed = displayName.trim();
      if (!trimmed) return { error: 'Display name cannot be empty.' };
      if (!isSupabaseConfigured || !navigator.onLine) {
        return { error: 'You must be online to update your profile.' };
      }

      const [profileUpdate, authUpdate] = await Promise.all([
        supabase.from('profiles').update({ display_name: trimmed }).eq('id', user.id),
        supabase.auth.updateUser({ data: { display_name: trimmed } }),
      ]);

      const err = profileUpdate.error ?? authUpdate.error;
      if (err) return { error: err.message };

      const updatedProfile: Profile = {
        id: user.id,
        display_name: trimmed,
        avatar_url: profile?.avatar_url ?? null,
        created_at: profile?.created_at ?? new Date().toISOString(),
        preferences,
      };
      setProfile(updatedProfile);
      await saveCachedMeta(`${PROFILE_CACHE_KEY}:${user.id}`, updatedProfile);
      return { error: null };
    },
    [user, profile, preferences],
  );

  const updateEmail = useCallback(async (newEmail: string): Promise<{ error: string | null }> => {
    const trimmed = newEmail.trim();
    if (!trimmed) return { error: 'Please enter a valid email address.' };
    if (!isSupabaseConfigured || !navigator.onLine) {
      return { error: 'You must be online to update your email.' };
    }
    const { error } = await supabase.auth.updateUser({ email: trimmed });
    return { error: error ? error.message : null };
  }, []);

  const updatePassword = useCallback(
    async (newPassword: string): Promise<{ error: string | null }> => {
      if (newPassword.length < 6) {
        return { error: 'Password must be at least 6 characters.' };
      }
      if (!isSupabaseConfigured || !navigator.onLine) {
        return { error: 'You must be online to update your password.' };
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      return { error: error ? error.message : null };
    },
    [],
  );

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    setPreferences(DEFAULT_USER_PREFERENCES);
    setHouseholds([]);
    setMemberships({});
    setActiveHouseholdIdState(null);
  }, []);

  const activeHousehold =
    households.find((h) => h.id === activeHouseholdId) ?? households[0] ?? null;

  const activeMembership = activeHousehold ? memberships[activeHousehold.id] : undefined;
  const activeRole: 'owner' | 'member' =
    activeMembership?.role ??
    (activeHousehold && user && activeHousehold.created_by === user.id ? 'owner' : 'owner');
  const activePermissions: FeaturePermissions =
    activeMembership?.permissions ?? FULL_FEATURE_PERMISSIONS;
  const isOwner = activeRole === 'owner';

  const canView = useCallback(
    (feature: FeatureKey) => canViewFeature(activeRole, activePermissions, feature),
    [activeRole, activePermissions],
  );

  const canEdit = useCallback(
    (feature: FeatureKey) => canEditFeature(activeRole, activePermissions, feature),
    [activeRole, activePermissions],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        preferences,
        households,
        memberships,
        activeHousehold,
        activeRole,
        activePermissions,
        isOwner,
        canView,
        canEdit,
        setActiveHouseholdId,
        refreshHouseholds,
        updatePreferences,
        updateProfileName,
        updateEmail,
        updatePassword,
        signOut,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
