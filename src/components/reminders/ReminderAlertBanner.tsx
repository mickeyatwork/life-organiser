import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, Check, Clock, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import {
  addDaysToDate,
  formatDisplayDate,
  formatIsoDate,
  getReminderStatus,
} from '../../lib/reminderUtils';
import { RenewReminderModal } from './RenewReminderModal';
import type { ImportantReminder } from '../../types/database';

interface ReminderAlertBannerProps {
  reminders: ImportantReminder[];
}

export function ReminderAlertBanner({ reminders }: ReminderAlertBannerProps) {
  const { user, canEdit } = useAuth();
  const { snoozeReminder, archiveReminder } = useData();
  const [renewing, setRenewing] = useState<ImportantReminder | null>(null);

  if (reminders.length === 0) return null;

  const canModify = (rem: ImportantReminder) =>
    rem.is_personal ? rem.created_by === user?.id : canEdit('reminders');

  const todayIso = formatIsoDate(new Date());

  return (
    <>
      <section className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 shadow-2xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-200/80 text-amber-900">
              <BellRing className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-amber-950">
                {reminders.length} Important Reminder{reminders.length === 1 ? '' : 's'} Need Attention
              </h2>
              <p className="text-xs text-amber-800/90">
                Renewal or check-by dates have reached their reminder window
              </p>
            </div>
          </div>
          <Link
            to="/reminders"
            className="flex items-center gap-1 text-xs font-semibold text-amber-900 hover:underline"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="space-y-2">
          {reminders.slice(0, 3).map((rem) => {
            const info = getReminderStatus(rem);
            const editable = canModify(rem);
            return (
              <div
                key={rem.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        info.status === 'overdue'
                          ? 'bg-rose-100 text-rose-800'
                          : info.status === 'due_today'
                            ? 'bg-orange-100 text-orange-800'
                            : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {info.label}
                    </span>
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {rem.title}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    Due {formatDisplayDate(rem.due_date)}
                    {rem.provider ? ` • ${rem.provider}` : ''}
                    {rem.cost ? ` • ${rem.cost}` : ''}
                  </p>
                </div>

                {editable && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {rem.recurrence !== 'none' ? (
                      <button
                        type="button"
                        onClick={() => setRenewing(rem)}
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Renew
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void archiveReminder(rem.id, true)}
                        className="flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <Check className="h-3 w-3" />
                        Done
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void snoozeReminder(rem.id, addDaysToDate(todayIso, 7))}
                      title="Snooze for 7 days"
                      className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Clock className="h-3 w-3" />
                      7d
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {reminders.length > 3 && (
            <p className="pt-0.5 text-center text-xs text-amber-900">
              +{reminders.length - 3} more reminder{reminders.length - 3 === 1 ? '' : 's'} in{' '}
              <Link to="/reminders" className="font-semibold underline">
                Important Reminders
              </Link>
            </p>
          )}
        </div>
      </section>

      {renewing && (
        <RenewReminderModal reminder={renewing} onClose={() => setRenewing(null)} />
      )}
    </>
  );
}
