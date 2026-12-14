import type {
  NavTabKey,
  TodoHorizon,
  TodoItem,
  TodoPriority,
  VisibleTabsPreferences,
} from '../types/database';

export type DueStatus = 'none' | 'overdue' | 'today' | 'soon' | 'upcoming';

export interface DueDateInfo {
  status: DueStatus;
  daysRemaining: number | null;
  label: string | null;
}

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function getDueDateInfo(dueDate: string | null, referenceDate = new Date()): DueDateInfo {
  if (!dueDate) {
    return { status: 'none', daysRemaining: null, label: null };
  }

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const [year, month, day] = dueDate.split('-').map(Number);
  if (!year || !month || !day) {
    return { status: 'none', daysRemaining: null, label: null };
  }

  const target = new Date(year, month - 1, day);
  const daysRemaining = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    return {
      status: 'overdue',
      daysRemaining,
      label: daysRemaining === -1 ? 'Overdue by 1d' : `Overdue by ${Math.abs(daysRemaining)}d`,
    };
  }
  if (daysRemaining === 0) {
    return { status: 'today', daysRemaining: 0, label: 'Due today' };
  }
  if (daysRemaining <= 3) {
    return {
      status: 'soon',
      daysRemaining,
      label: daysRemaining === 1 ? 'Due tomorrow' : `Due in ${daysRemaining}d`,
    };
  }
  return { status: 'upcoming', daysRemaining, label: `Due in ${daysRemaining}d` };
}

export function sortTodos(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) => {
    if (a.is_completed !== b.is_completed) {
      return a.is_completed ? 1 : -1;
    }
    if (a.due_date && b.due_date && a.due_date !== b.due_date) {
      return a.due_date.localeCompare(b.due_date);
    }
    if (a.due_date && !b.due_date) return -1;
    if (!a.due_date && b.due_date) return 1;

    const prioDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (prioDiff !== 0) return prioDiff;

    return b.created_at.localeCompare(a.created_at);
  });
}

export function filterTodos(
  items: TodoItem[],
  horizon: TodoHorizon | 'all',
  showCompleted: boolean,
): TodoItem[] {
  return sortTodos(
    items.filter((item) => {
      if (horizon !== 'all' && item.horizon !== horizon) return false;
      if (!showCompleted && item.is_completed) return false;
      return true;
    }),
  );
}

const TAB_ROUTES: Record<NavTabKey, string> = {
  overview: '/',
  inventory: '/inventory',
  shopping: '/shopping',
  todos: '/todos',
  recipes: '/recipes',
  reminders: '/reminders',
};

export function getFirstVisibleRoute(visibleTabs: VisibleTabsPreferences): string {
  const order: NavTabKey[] = ['overview', 'inventory', 'shopping', 'todos', 'recipes', 'reminders'];
  for (const key of order) {
    if (visibleTabs[key]) return TAB_ROUTES[key];
  }
  return '/settings';
}

export function countVisibleTabs(visibleTabs: VisibleTabsPreferences): number {
  return Object.values(visibleTabs).filter(Boolean).length;
}
