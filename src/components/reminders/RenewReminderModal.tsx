import { useState, type FormEvent } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { computeNextCycleDates, getRecurrenceLabel } from '../../lib/reminderUtils';
import type { ImportantReminder } from '../../types/database';

interface RenewReminderModalProps {
  reminder: ImportantReminder;
  onClose: () => void;
}

export function RenewReminderModal({ reminder, onClose }: RenewReminderModalProps) {
  const { updateReminder } = useData();
  const nextDates = computeNextCycleDates(reminder);

  const [dueDate, setDueDate] = useState(nextDates.due_date);
  const [remindOn, setRemindOn] = useState(nextDates.remind_on ?? '');
  const [cost, setCost] = useState(reminder.cost ?? '');
  const [notes, setNotes] = useState(reminder.notes ?? '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dueDate) return;
    setSaving(true);
    await updateReminder(reminder.id, {
      due_date: dueDate,
      remind_on: remindOn || null,
      cost: cost.trim() || null,
      notes: notes.trim() || null,
      snoozed_until: null,
      is_archived: false,
    });
    setSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <RefreshCw className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Renew Reminder</h2>
              <p className="text-xs text-slate-500">
                {reminder.title} ({getRecurrenceLabel(reminder.recurrence, reminder.recurrence_months)})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Next Due / Renewal Date
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Next Reminder Date
              </label>
              <input
                type="date"
                value={remindOn}
                onChange={(e) => setRemindOn(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Updated Cost / Amount <span className="text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              placeholder="e.g. £38/mo"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Notes <span className="text-slate-400">(optional)</span>
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !dueDate}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              {saving ? 'Updating…' : 'Confirm Renewal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
