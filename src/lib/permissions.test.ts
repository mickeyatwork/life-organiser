import { describe, expect, it } from 'vitest';
import {
  canEditFeature,
  canViewFeature,
  getEffectivePermissions,
  hasAnySharedFeature,
  normalizePermissions,
} from './permissions';
import { EMPTY_FEATURE_PERMISSIONS, type FeaturePermissions } from '../types/database';

describe('permissions helpers', () => {
  const sample: FeaturePermissions = {
    inventory: 'view',
    shopping: 'edit',
    todos: 'none',
    recipes: 'view',
    reminders: 'none',
  };

  it('grants owners full view and edit access regardless of permissions object', () => {
    expect(canViewFeature('owner', EMPTY_FEATURE_PERMISSIONS, 'inventory')).toBe(true);
    expect(canEditFeature('owner', EMPTY_FEATURE_PERMISSIONS, 'todos')).toBe(true);
    expect(getEffectivePermissions('owner', EMPTY_FEATURE_PERMISSIONS)).toEqual({
      inventory: 'edit',
      shopping: 'edit',
      todos: 'edit',
      recipes: 'edit',
      reminders: 'edit',
    });
  });

  it('enforces none / view / edit levels for non-owner members', () => {
    expect(canViewFeature('member', sample, 'inventory')).toBe(true);
    expect(canEditFeature('member', sample, 'inventory')).toBe(false);

    expect(canViewFeature('member', sample, 'shopping')).toBe(true);
    expect(canEditFeature('member', sample, 'shopping')).toBe(true);

    expect(canViewFeature('member', sample, 'todos')).toBe(false);
    expect(canEditFeature('member', sample, 'todos')).toBe(false);
  });

  it('checks whether at least one feature is shared and normalizes invalid inputs', () => {
    expect(hasAnySharedFeature(EMPTY_FEATURE_PERMISSIONS)).toBe(false);
    expect(hasAnySharedFeature(sample)).toBe(true);
    expect(normalizePermissions({ inventory: 'view' })).toEqual({
      inventory: 'view',
      shopping: 'none',
      todos: 'none',
      recipes: 'none',
      reminders: 'none',
    });
  });
});
