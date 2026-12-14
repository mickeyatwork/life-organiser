import { useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import {
  addDaysToDate,
  formatDisplayDate,
  formatIsoDate,
  getRecurrenceLabel,
  getReminderStatus,
  normalizeExternalUrl,
  sortReminders,
} from '../../lib/reminderUtils';
import { ReminderModal } from '../../components/reminders/ReminderModal';
import { RenewReminderModal } from '../../components/reminders/RenewReminderModal';
import { REMINDER_CATEGORIES, type ImportantReminder } from '../../types/database';

type FilterTab = 'action_needed' | 'upcoming' | 'all' | 'archived';

export function RemindersPage() {
  const { user, canEdit } = useAuth();
  const canEditShared = canEdit('reminders');
  const {
    importantReminders,
    snoozeReminder,
    archiveReminder,
    deleteReminder,
  } = useData();

  const [tab, setTab] = useState<FilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ImportantReminder | null>(null);
  const [renewing, setRenewing] = useState<ImportantReminder | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const canModify = (rem: ImportantReminder) =>
    rem.is_personal ? rem.created_by === user?.id : canEditShared;

  const sorted = useMemo(() => sortReminders(importantReminders), [importantReminders]);

  const counts = useMemo(() => {
    let actionNeeded = 0;
    let upcoming = 0;
    let archived = 0;
    for (const rem of sorted) {
      const info = getReminderStatus(rem);
      if (info.status === 'archived') {
        archived += 1;
      } else if (info.isPromptActive) {
        actionNeeded += 1;
      } else {
        upcoming += 1;
      }
    }
    return {
      actionNeeded,
      upcoming,
      active: actionNeeded + upcoming,
      archived,
    };
  }, [sorted]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sorted.filter((rem) => {
      const info = getReminderStatus(rem);
      if (tab === 'action_needed' && !info.isPromptActive) return false;
      if (tab === 'upcoming' && (info.status === 'archived' || info.isPromptActive)) return false;
      if (tab === 'all' && info.status === 'archived') return false;
      if (tab === 'archived' && info.status !== 'archived') return false;

      if (categoryFilter !== 'All' && rem.category !== categoryFilter) return false;

      if (q) {
        const haystack = [
          rem.title,
          rem.category,
          rem.provider,
          rem.reference_number,
          rem.cost,
          rem.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sorted, tab, categoryFilter, search]);

  const handleCopyRef = async (rem: ImportantReminder) => {
    if (!rem.reference_number) return;
    await navigator.clipboard.writeText(rem.reference_number);
    setCopiedId(rem.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === rem.id ? null : prev)), 1500);
  };

  const handleDelete = async (rem: ImportantReminder) => {
    if (!window.confirm(`Delete "${rem.title}"?`)) return;
    await deleteReminder(rem.id);
  };

  const todayIso = formatIsoDate(new Date());

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Important Reminders</h1>
          <p className="text-sm text-slate-500">
            Track contract renewals, subscriptions, insurance, and key check-by dates
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          New Reminder
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `Active (${counts.active})` },
            { id: 'action_needed', label: `Action Needed (${counts.actionNeeded})` },
            { id: 'upcoming', label: `Upcoming (${counts.upcoming})` },
            { id: 'archived', label: `Archived (${counts.archived})` },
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

      {/* Search + Category Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, provider, account #, or notes…"
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm shadow-2xs outline-none focus:border-slate-900"
          />
        </div>
        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-2xs outline-none focus:border-slate-900"
        >
          <option value="All">All Categories</option>
          {REMINDER_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Reminders List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <CalendarClock className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-slate-800">
            {search.trim() || categoryFilter !== 'All'
              ? 'No matching reminders'
              : tab === 'action_needed'
                ? 'Nothing urgent right now'
                : tab === 'archived'
                  ? 'No archived reminders'
                  : 'No important reminders yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Save broadband/Sky renewals, insurance policies, MOT dates, or any important deadline
            with a reminder date and key details.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rem) => {
            const info = getReminderStatus(rem);
            const editable = canModify(rem);
            const safeUrl = normalizeExternalUrl(rem.url);
            const badgeStyle =
              info.status === 'archived'
                ? 'bg-slate-100 text-slate-600'
                : info.status === 'overdue'
                  ? 'bg-rose-100 text-rose-800'
                  : info.status === 'due_today'
                    ? 'bg-orange-100 text-orange-800'
                    : info.isPromptActive
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-sky-50 text-sky-800';

            return (
              <article
                key={rem.id}
                className={`rounded-2xl border bg-white p-4 shadow-2xs transition ${
                  info.isPromptActive
                    ? 'border-amber-300 ring-1 ring-amber-200/70'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeStyle}`}>
                        {info.label}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {rem.category}
                      </span>
                      {rem.recurrence !== 'none' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                          <RefreshCw className="h-2.5 w-2.5" />
                          {getRecurrenceLabel(rem.recurrence, rem.recurrence_months)}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {rem.is_personal ? (
                          <>
                            <Lock className="h-2.5 w-2.5" />
                            Personal
                          </>
                        ) : (
                          <>
                            <Users className="h-2.5 w-2.5 text-sky-600" />
                            Shared
                          </>
                        )}
                      </span>
                      {info.isSnoozed && rem.snoozed_until && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          <BellOff className="h-2.5 w-2.5" />
                          Snoozed until {formatDisplayDate(rem.snoozed_until)}
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-bold text-slate-900">{rem.title}</h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">
                        Due: {formatDisplayDate(rem.due_date)}
                      </span>
                      {rem.remind_on && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Bell className="h-3 w-3" />
                          Remind from {formatDisplayDate(rem.remind_on)}
                        </span>
                      )}
                    </div>
                  </div>

                  {editable && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(rem)}
                        aria-label="Edit reminder"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(rem)}
                        aria-label="Delete reminder"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Structured Key Details */}
                {(rem.provider || rem.cost || rem.reference_number || safeUrl) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    {rem.provider && (
                      <span>
                        <span className="text-slate-400">Provider:</span>{' '}
                        <strong className="font-semibold text-slate-900">{rem.provider}</strong>
                      </span>
                    )}
                    {rem.cost && (
                      <span>
                        <span className="text-slate-400">Cost:</span>{' '}
                        <strong className="font-semibold text-slate-900">{rem.cost}</strong>
                      </span>
                    )}
                    {rem.reference_number && (
                      <span className="inline-flex items-center gap-1">
                        <span className="text-slate-400">Ref:</span>{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                          {rem.reference_number}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyRef(rem)}
                          title="Copy reference number"
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                        >
                          {copiedId === rem.id ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </span>
                    )}
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                      >
                        Open portal
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                {rem.notes && (
                  <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                    {rem.notes}
                  </p>
                )}

                {/* Quick Actions */}
                {editable && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {!rem.is_archived ? (
                      <>
                        {rem.recurrence !== 'none' && (
                          <button
                            type="button"
                            onClick={() => setRenewing(rem)}
                            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Renew Cycle
                          </button>
                        )}
                        {info.isPromptActive && (
                          <>
                            <button
                              type="button"
                              onClick={() => void snoozeReminder(rem.id, addDaysToDate(todayIso, 3))}
                              className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Snooze 3d
                            </button>
                            <button
                              type="button"
                              onClick={() => void snoozeReminder(rem.id, addDaysToDate(todayIso, 7))}
                              className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Snooze 7d
                            </button>
                          </>
                        )}
                        {info.isSnoozed && (
                          <button
                            type="button"
                            onClick={() => void snoozeReminder(rem.id, null)}
                            className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Bell className="h-3.5 w-3.5" />
                            Unsnooze
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void archiveReminder(rem.id, true)}
                          className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          {rem.recurrence === 'none' ? 'Mark Done' : 'Archive'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void archiveReminder(rem.id, false)}
                        className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {(showModal || editing) && (
        <ReminderModal
          initial={editing}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
        />
      )}

      {renewing && (
        <RenewReminderModal reminder={renewing} onClose={() => setRenewing(null)} />
      )}
    </div>
  );
}
