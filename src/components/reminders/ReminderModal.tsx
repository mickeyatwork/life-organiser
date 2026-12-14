import { useState, type FormEvent } from 'react';
import { Lock, Users, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { computeRemindOnFromLeadDays } from '../../lib/reminderUtils';
import {
  REMINDER_CATEGORIES,
  type ImportantReminder,
  type ReminderRecurrence,
} from '../../types/database';

interface ReminderModalProps {
  initial?: ImportantReminder | null;
  onClose: () => void;
}

const LEAD_PRESETS = [
  { days: 7, label: '1 wk before' },
  { days: 14, label: '2 wks before' },
  { days: 30, label: '30d before' },
  { days: 60, label: '60d before' },
];

export function ReminderModal({ initial, onClose }: ReminderModalProps) {
  const { canEdit } = useAuth();
  const canShareReminders = canEdit('reminders');
  const { addReminder, updateReminder } = useData();

  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'Subscriptions');
  const [dueDate, setDueDate] = useState(initial?.due_date ?? '');
  const [remindOn, setRemindOn] = useState(initial?.remind_on ?? '');
  const [recurrence, setRecurrence] = useState<ReminderRecurrence>(initial?.recurrence ?? 'none');
  const [recurrenceMonths, setRecurrenceMonths] = useState(
    String(initial?.recurrence_months ?? 18),
  );
  const [provider, setProvider] = useState(initial?.provider ?? '');
  const [referenceNumber, setReferenceNumber] = useState(initial?.reference_number ?? '');
  const [cost, setCost] = useState(initial?.cost ?? '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [shareWithHousehold, setShareWithHousehold] = useState(
    initial ? !initial.is_personal : false,
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueDate) return;
    setSaving(true);

    const parsedMonths =
      recurrence === 'custom_months'
        ? Math.max(1, parseInt(recurrenceMonths, 10) || 12)
        : null;

    const payload = {
      title: title.trim(),
      category,
      due_date: dueDate,
      remind_on: remindOn || null,
      recurrence,
      recurrence_months: parsedMonths,
      provider: provider.trim() || null,
      reference_number: referenceNumber.trim() || null,
      cost: cost.trim() || null,
      url: url.trim() || null,
      notes: notes.trim() || null,
      is_personal: !shareWithHousehold,
    };

    if (initial) {
      await updateReminder(initial.id, {
        ...payload,
        // Clear snooze if dates were adjusted
        snoozed_until:
          initial.due_date !== dueDate || initial.remind_on !== (remindOn || null)
            ? null
            : initial.snoozed_until,
      });
    } else {
      await addReminder(payload);
    }

    setSaving(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {initial ? 'Edit Important Reminder' : 'New Important Reminder'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Title</label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sky Broadband Renewal, Car Insurance, MOT"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-900"
              >
                {REMINDER_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Due / Renewal Date
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="block text-sm font-medium text-slate-700">
                Reminder Date <span className="font-normal text-slate-400">(when to prompt)</span>
              </label>
              {remindOn && (
                <button
                  type="button"
                  onClick={() => setRemindOn('')}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              type="date"
              value={remindOn}
              onChange={(e) => setRemindOn(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-900"
            />
            {dueDate && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LEAD_PRESETS.map((preset) => {
                  const target = computeRemindOnFromLeadDays(dueDate, preset.days);
                  const active = remindOn === target;
                  return (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => setRemindOn(target)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Recurrence</label>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { value: 'none', label: 'One-off' },
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'yearly', label: 'Yearly' },
                  { value: 'custom_months', label: 'Custom' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRecurrence(opt.value)}
                  className={`rounded-xl border py-2 text-xs font-semibold transition ${
                    recurrence === opt.value
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {recurrence === 'custom_months' && (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-xs text-slate-600">Repeat every</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={recurrenceMonths}
                  onChange={(e) => setRecurrenceMonths(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-slate-900"
                />
                <span className="text-xs text-slate-600">months (e.g. 6, 18, 24)</span>
              </div>
            )}
          </div>

          {/* Key Details */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Key Details <span className="font-normal normal-case text-slate-400">(optional)</span>
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Provider</label>
                <input
                  type="text"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  placeholder="e.g. Sky, BT, Admiral"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Cost / Amount
                </label>
                <input
                  type="text"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  placeholder="e.g. £42/mo or £480/yr"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Account / Reference #
                </label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g. Policy or account no."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Portal / Website Link
                </label>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="e.g. sky.com/manage"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notice period, target renewal price, cancellation steps, etc."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {canShareReminders && (
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
              <div className="flex items-center gap-2.5">
                {shareWithHousehold ? (
                  <Users className="h-4 w-4 text-sky-600" />
                ) : (
                  <Lock className="h-4 w-4 text-slate-500" />
                )}
                <div>
                  <p className="font-medium text-slate-800">Share with household</p>
                  <p className="text-[11px] text-slate-500">
                    {shareWithHousehold
                      ? 'Visible to household members with Reminders access'
                      : 'Private to you (default)'}
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={shareWithHousehold}
                onChange={(e) => setShareWithHousehold(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim() || !dueDate}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {saving ? 'Saving…' : initial ? 'Save Changes' : 'Save Reminder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
