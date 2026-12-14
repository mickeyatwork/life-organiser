export type StorageAreaType = 'fridge' | 'freezer' | 'cupboard' | 'pantry' | 'other';
export type TodoHorizon = 'immediate' | 'long_term';
export type TodoPriority = 'low' | 'medium' | 'high';
export type NavTabKey = 'overview' | 'inventory' | 'shopping' | 'todos' | 'recipes' | 'reminders';
export type FeatureKey = 'inventory' | 'shopping' | 'todos' | 'recipes' | 'reminders';
export type FeatureAccessLevel = 'none' | 'view' | 'edit';

export interface FeaturePermissions {
  inventory: FeatureAccessLevel;
  shopping: FeatureAccessLevel;
  todos: FeatureAccessLevel;
  recipes: FeatureAccessLevel;
  reminders: FeatureAccessLevel;
}

export const EMPTY_FEATURE_PERMISSIONS: FeaturePermissions = {
  inventory: 'none',
  shopping: 'none',
  todos: 'none',
  recipes: 'none',
  reminders: 'none',
};

export const FULL_FEATURE_PERMISSIONS: FeaturePermissions = {
  inventory: 'edit',
  shopping: 'edit',
  todos: 'edit',
  recipes: 'edit',
  reminders: 'edit',
};

export interface VisibleTabsPreferences {
  overview: boolean;
  inventory: boolean;
  shopping: boolean;
  todos: boolean;
  recipes: boolean;
  reminders: boolean;
}

export interface UserPreferences {
  visibleTabs: VisibleTabsPreferences;
  notificationsEnabled: boolean;
  shoppingCategoryOrder?: string[];
  customCategories?: string[];
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  visibleTabs: {
    overview: true,
    inventory: true,
    shopping: true,
    todos: true,
    recipes: true,
    reminders: true,
  },
  notificationsEnabled: false,
};

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  preferences?: UserPreferences | null;
  created_at: string;
}

export interface Household {
  id: string;
  name: string;
  created_by: string | null;
  created_at: string;
}

export interface HouseholdMember {
  household_id: string;
  user_id: string;
  role: 'owner' | 'member';
  permissions?: FeaturePermissions | null;
  joined_at: string;
  profiles?: Pick<Profile, 'display_name' | 'avatar_url'> | null;
}

export interface HouseholdInvite {
  code: string;
  household_id: string;
  created_by: string | null;
  label?: string | null;
  default_permissions?: FeaturePermissions | null;
  expires_at: string;
  created_at: string;
}

export interface StorageArea {
  id: string;
  household_id: string;
  name: string;
  type: StorageAreaType;
  notes: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface InventoryItem {
  id: string;
  household_id: string;
  storage_area_id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  min_quantity: number;
  auto_restock?: boolean;
  expires_on: string | null;
  barcode: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ItemPreset {
  id: string;
  household_id: string;
  name: string;
  category: string;
  default_unit: string;
  default_min_quantity: number;
  default_storage_area_id: string | null;
  created_at: string;
}

export interface ShoppingListItem {
  id: string;
  household_id: string;
  inventory_item_id: string | null;
  target_storage_area_id: string | null;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  is_checked: boolean;
  created_at: string;
  updated_at: string;
}

export interface TodoItem {
  id: string;
  household_id: string;
  created_by: string;
  title: string;
  notes: string | null;
  horizon: TodoHorizon;
  priority: TodoPriority;
  due_date: string | null;
  remind_at: string | null;
  is_personal: boolean;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeIngredient {
  id: string;
  name: string;
  quantity: number | null;
  unit: string;
  notes?: string;
  /** Optional override for what item to check in inventory / add to the shopping list (e.g. "Eggs" for "egg yolk"). */
  shop_as?: string;
}

export interface RecipeStep {
  id: string;
  text: string;
}

export interface Recipe {
  id: string;
  household_id: string;
  created_by: string | null;
  title: string;
  description: string | null;
  category: string;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  source: string | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  created_at: string;
  updated_at: string;
}

export type ReminderRecurrence = 'none' | 'monthly' | 'yearly' | 'custom_months';

export const REMINDER_CATEGORIES = [
  'Subscriptions',
  'Utilities & Bills',
  'Insurance',
  'Car & Travel',
  'Home & Property',
  'Documents & IDs',
  'Finance',
  'Other',
] as const;

export interface ImportantReminder {
  id: string;
  household_id: string;
  created_by: string;
  title: string;
  category: string;
  due_date: string;
  remind_on: string | null;
  recurrence: ReminderRecurrence;
  recurrence_months: number | null;
  provider: string | null;
  reference_number: string | null;
  cost: string | null;
  url: string | null;
  notes: string | null;
  is_personal: boolean;
  is_archived: boolean;
  snoozed_until: string | null;
  created_at: string;
  updated_at: string;
}
