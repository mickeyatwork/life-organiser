import {
  EMPTY_FEATURE_PERMISSIONS,
  FULL_FEATURE_PERMISSIONS,
  type FeatureAccessLevel,
  type FeatureKey,
  type FeaturePermissions,
} from '../types/database';

function isValidLevel(val: unknown): val is FeatureAccessLevel {
  return val === 'none' || val === 'view' || val === 'edit';
}

export function normalizePermissions(
  raw?: Partial<FeaturePermissions> | null,
  fallback: FeaturePermissions = EMPTY_FEATURE_PERMISSIONS,
): FeaturePermissions {
  return {
    inventory: isValidLevel(raw?.inventory) ? raw.inventory : fallback.inventory,
    shopping: isValidLevel(raw?.shopping) ? raw.shopping : fallback.shopping,
    todos: isValidLevel(raw?.todos) ? raw.todos : fallback.todos,
    recipes: isValidLevel(raw?.recipes) ? raw.recipes : fallback.recipes,
    reminders: isValidLevel(raw?.reminders) ? raw.reminders : fallback.reminders,
  };
}

export function canViewFeature(
  role: 'owner' | 'member',
  permissions: FeaturePermissions,
  feature: FeatureKey,
): boolean {
  if (role === 'owner') return true;
  const level = permissions[feature];
  return level === 'view' || level === 'edit';
}

export function canEditFeature(
  role: 'owner' | 'member',
  permissions: FeaturePermissions,
  feature: FeatureKey,
): boolean {
  if (role === 'owner') return true;
  return permissions[feature] === 'edit';
}

export function hasAnySharedFeature(permissions: FeaturePermissions): boolean {
  return (
    permissions.inventory !== 'none' ||
    permissions.shopping !== 'none' ||
    permissions.todos !== 'none' ||
    permissions.recipes !== 'none' ||
    permissions.reminders !== 'none'
  );
}

export function getEffectivePermissions(
  role: 'owner' | 'member',
  raw?: Partial<FeaturePermissions> | null,
): FeaturePermissions {
  if (role === 'owner') return FULL_FEATURE_PERMISSIONS;
  return normalizePermissions(raw, {
    inventory: 'edit',
    shopping: 'edit',
    todos: 'none',
    recipes: 'edit',
    reminders: 'none',
  });
}
