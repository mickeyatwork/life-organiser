import { useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Clock,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { filterTodos, getDueDateInfo } from '../../lib/todoUtils';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { TodoModal } from '../../components/todos/TodoModal';
import type { TodoHorizon, TodoItem } from '../../types/database';

type HorizonTab = TodoHorizon | 'all';

const PRIORITY_STYLES = {
  high: 'bg-rose-500',
  medium: 'bg-amber-400',
  low: 'bg-slate-300',
} as const;

export function TodosPage() {
  const { user, canEdit } = useAuth();
  const canEditSharedTodos = canEdit('todos');
  const { todoItems, addTodoItem, toggleTodoItem, deleteTodoItem } = useData();

  const canModifyTask = (task: TodoItem) =>
    task.is_personal ? task.created_by === user?.id : canEditSharedTodos;

  const [tab, setTab] = useState<HorizonTab>('immediate');
  const [showCompleted, setShowCompleted] = useState(true);
  const [quickTitle, setQuickTitle] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<TodoItem | null>(null);

  const visibleTasks = useMemo(
    () => filterTodos(todoItems, tab, showCompleted),
    [todoItems, tab, showCompleted],
  );

  const activeTasks = visibleTasks.filter((t) => !t.is_completed);
  const completedTasks = visibleTasks.filter((t) => t.is_completed);

  const immediateOpenCount = todoItems.filter(
    (t) => t.horizon === 'immediate' && !t.is_completed,
  ).length;
  const longTermOpenCount = todoItems.filter(
    (t) => t.horizon === 'long_term' && !t.is_completed,
  ).length;

  const defaultHorizon: TodoHorizon = tab === 'long_term' ? 'long_term' : 'immediate';

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    await addTodoItem({
      title: quickTitle.trim(),
      horizon: defaultHorizon,
      priority: 'medium',
      is_personal: true,
    });
    setQuickTitle('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">To-Do List</h1>
          <p className="text-sm text-slate-500">
            Track immediate tasks and longer-term goals with due dates & reminders
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </div>

      {/* Horizon Tabs + Show Completed */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'immediate', label: `Immediate (${immediateOpenCount})` },
              { id: 'long_term', label: `Long-Term (${longTermOpenCount})` },
              { id: 'all', label: 'All Tasks' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={showCompleted}
            onChange={(e) => setShowCompleted(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Show completed
        </label>
      </div>

      {/* Quick-Add Bar */}
      <form onSubmit={handleQuickAdd} className="flex gap-2">
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder={
            defaultHorizon === 'immediate'
              ? 'Quick-add an immediate task…'
              : 'Quick-add a long-term task…'
          }
          className="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-2xs outline-none focus:border-slate-900"
        />
        <button
          type="submit"
          className="flex items-center gap-1 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Add
        </button>
      </form>

      {/* Active Tasks */}
      {activeTasks.length === 0 && completedTasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">No tasks here yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Use the quick-add bar above or click New Task to add due dates, notes, and reminders.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {activeTasks.length > 0 && (
            <div className="space-y-2">
              {activeTasks.map((task) => (
                <TodoRow
                  key={task.id}
                  task={task}
                  canModify={canModifyTask(task)}
                  onToggle={(done) => void toggleTodoItem(task.id, done)}
                  onEdit={() => setEditingTask(task)}
                  onDelete={() => void deleteTodoItem(task.id)}
                />
              ))}
            </div>
          )}

          {showCompleted && completedTasks.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Completed ({completedTasks.length})
              </p>
              {completedTasks.map((task) => (
                <TodoRow
                  key={task.id}
                  task={task}
                  canModify={canModifyTask(task)}
                  onToggle={(done) => void toggleTodoItem(task.id, done)}
                  onEdit={() => setEditingTask(task)}
                  onDelete={() => void deleteTodoItem(task.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {showModal && (
        <TodoModal defaultHorizon={defaultHorizon} onClose={() => setShowModal(false)} />
      )}

      {editingTask && (
        <TodoModal
          defaultHorizon={editingTask.horizon}
          initial={editingTask}
          onClose={() => setEditingTask(null)}
        />
      )}
    </div>
  );
}

function TodoRow({
  task,
  canModify,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: TodoItem;
  canModify: boolean;
  onToggle: (completed: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const due = getDueDateInfo(task.due_date);

  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 shadow-2xs transition ${
        task.is_completed
          ? 'border-slate-200 bg-slate-50 opacity-75'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <button
          type="button"
          disabled={!canModify}
          onClick={() => onToggle(!task.is_completed)}
          aria-label={task.is_completed ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" done`}
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition disabled:cursor-default ${
            task.is_completed
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-slate-300 bg-white hover:border-slate-500'
          }`}
        >
          {task.is_completed && <Check className="h-3.5 w-3.5" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_STYLES[task.priority]}`}
              title={`Priority: ${task.priority}`}
            />
            <p
              className={`text-sm font-semibold ${
                task.is_completed ? 'text-slate-500 line-through' : 'text-slate-900'
              }`}
            >
              {task.title}
            </p>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {task.horizon === 'immediate' ? 'Immediate' : 'Long-Term'}
            </span>
            {task.is_personal ? (
              <span
                title="Personal task"
                className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500"
              >
                <Lock className="h-3 w-3" />
                Personal
              </span>
            ) : (
              <span
                title="Shared with household"
                className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700"
              >
                <Users className="h-3 w-3" />
                Shared
              </span>
            )}
          </div>

          {task.notes && (
            <p className="mt-1 whitespace-pre-line text-xs text-slate-500">{task.notes}</p>
          )}

          {(due.label || task.remind_at) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
              {due.label && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                    due.status === 'overdue' && !task.is_completed
                      ? 'bg-rose-100 text-rose-800'
                      : due.status === 'today' && !task.is_completed
                        ? 'bg-orange-100 text-orange-800'
                        : due.status === 'soon' && !task.is_completed
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  {due.label} ({task.due_date})
                </span>
              )}
              {task.remind_at && !task.is_completed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
                  <Bell className="h-3 w-3" />
                  {new Date(task.remind_at).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
              {task.is_completed && task.completed_at && (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock className="h-3 w-3" />
                  Done {new Date(task.completed_at).toLocaleDateString()}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {canModify && (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${task.title}`}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${task.title}`}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
