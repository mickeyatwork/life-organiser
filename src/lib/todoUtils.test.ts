import { describe, expect, it } from 'vitest';
import {
  countVisibleTabs,
  filterTodos,
  getDueDateInfo,
  getFirstVisibleRoute,
  sortTodos,
} from './todoUtils';
import type { TodoItem } from '../types/database';

const baseTodo: TodoItem = {
  id: 't-1',
  household_id: 'hh-1',
  created_by: 'u-1',
  title: 'Pay electric bill',
  notes: null,
  horizon: 'immediate',
  priority: 'medium',
  due_date: null,
  remind_at: null,
  is_personal: true,
  is_completed: false,
  completed_at: null,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
};

describe('getDueDateInfo', () => {
  const ref = new Date(2026, 10, 27); // Nov 27, 2026

  it('detects overdue, today, soon, and upcoming dates', () => {
    expect(getDueDateInfo(null, ref).status).toBe('none');
    expect(getDueDateInfo('2026-11-25', ref)).toMatchObject({
      status: 'overdue',
      label: 'Overdue by 2d',
    });
    expect(getDueDateInfo('2026-11-27', ref)).toMatchObject({
      status: 'today',
      label: 'Due today',
    });
    expect(getDueDateInfo('2026-11-28', ref)).toMatchObject({
      status: 'soon',
      label: 'Due tomorrow',
    });
    expect(getDueDateInfo('2026-12-10', ref).status).toBe('upcoming');
  });
});

describe('sortTodos and filterTodos', () => {
  it('places incomplete tasks before completed and sorts by due date then priority', () => {
    const items: TodoItem[] = [
      { ...baseTodo, id: 'done', is_completed: true, priority: 'high' },
      { ...baseTodo, id: 'low', priority: 'low', due_date: null },
      { ...baseTodo, id: 'due-early', priority: 'low', due_date: '2026-11-28' },
      { ...baseTodo, id: 'high', priority: 'high', due_date: null },
    ];
    const sorted = sortTodos(items);
    expect(sorted.map((t) => t.id)).toEqual(['due-early', 'high', 'low', 'done']);
  });

  it('filters by horizon and completion state', () => {
    const items: TodoItem[] = [
      { ...baseTodo, id: '1', horizon: 'immediate', is_completed: false },
      { ...baseTodo, id: '2', horizon: 'long_term', is_completed: false },
      { ...baseTodo, id: '3', horizon: 'immediate', is_completed: true },
    ];
    expect(filterTodos(items, 'immediate', false).map((t) => t.id)).toEqual(['1']);
    expect(filterTodos(items, 'long_term', false).map((t) => t.id)).toEqual(['2']);
    expect(filterTodos(items, 'all', true)).toHaveLength(3);
  });
});

describe('visible tabs helpers', () => {
  it('picks the first visible route and counts enabled tabs', () => {
    expect(
      getFirstVisibleRoute({
        overview: false,
        inventory: false,
        shopping: false,
        todos: true,
        recipes: false,
        reminders: false,
      }),
    ).toBe('/todos');
    expect(
      countVisibleTabs({
        overview: true,
        inventory: true,
        shopping: false,
        todos: true,
        recipes: true,
        reminders: true,
      }),
    ).toBe(5);
  });
});
