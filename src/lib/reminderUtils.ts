import type { ImportantReminder, ReminderRecurrence } from '../types/database';

export type ReminderStatus =
  | 'archived'
  | 'overdue'
  | 'due_today'
  | 'action_needed'
  | 'upcoming';

export interface ReminderStatusInfo {
  status: ReminderStatus;
  daysUntilDue: number;
  isSnoozed: boolean;
  isPromptActive: boolean;
  label: string;
}

const DEFAULT_LEAD_DAYS_WHEN_UNSET = 14;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function parseLocalDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(dateStr: string | null | undefined): string {
  const d = parseLocalDate(dateStr);
  if (!d) return '';
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function addDaysToDate(dateStr: string, days: number): string {
  const base = parseLocalDate(dateStr);
  if (!base) return dateStr;
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return formatIsoDate(next);
}

export function addMonthsToDate(dateStr: string, months: number): string {
  const base = parseLocalDate(dateStr);
  if (!base) return dateStr;
  const targetYear = base.getFullYear();
  const targetMonthIndex = base.getMonth() + months;
  const normalized = new Date(targetYear, targetMonthIndex, 1);
  const lastDayOfTargetMonth = new Date(
    normalized.getFullYear(),
    normalized.getMonth() + 1,
    0,
  ).getDate();
  const clampedDay = Math.min(base.getDate(), lastDayOfTargetMonth);
  return formatIsoDate(new Date(normalized.getFullYear(), normalized.getMonth(), clampedDay));
}

export function computeRemindOnFromLeadDays(dueDate: string, leadDays: number): string {
  return addDaysToDate(dueDate, -Math.max(0, leadDays));
}

export function getRecurrenceMonths(
  recurrence: ReminderRecurrence,
  customMonths?: number | null,
): number | null {
  if (recurrence === 'monthly') return 1;
  if (recurrence === 'yearly') return 12;
  if (recurrence === 'custom_months') {
    return customMonths && customMonths > 0 ? customMonths : 12;
  }
  return null;
}

export function getRecurrenceLabel(
  recurrence: ReminderRecurrence,
  customMonths?: number | null,
): string {
  if (recurrence === 'monthly') return 'Monthly';
  if (recurrence === 'yearly') return 'Yearly';
  if (recurrence === 'custom_months') {
    const m = customMonths && customMonths > 0 ? customMonths : 12;
    return m === 1 ? 'Monthly' : `Every ${m} mo`;
  }
  return 'One-off';
}

export function computeNextCycleDates(
  reminder: Pick<ImportantReminder, 'due_date' | 'remind_on' | 'recurrence' | 'recurrence_months'>,
): { due_date: string; remind_on: string | null } {
  const months = getRecurrenceMonths(reminder.recurrence, reminder.recurrence_months);
  if (!months) {
    return { due_date: reminder.due_date, remind_on: reminder.remind_on };
  }

  const nextDue = addMonthsToDate(reminder.due_date, months);
  if (!reminder.remind_on) {
    return { due_date: nextDue, remind_on: null };
  }

  const oldDueDate = parseLocalDate(reminder.due_date);
  const oldRemindDate = parseLocalDate(reminder.remind_on);
  if (!oldDueDate || !oldRemindDate) {
    return { due_date: nextDue, remind_on: null };
  }

  const leadDays = Math.round((oldDueDate.getTime() - oldRemindDate.getTime()) / MS_PER_DAY);
  const nextRemind = addDaysToDate(nextDue, -leadDays);
  return { due_date: nextDue, remind_on: nextRemind };
}

export function getReminderStatus(
  reminder: ImportantReminder,
  referenceDate = new Date(),
): ReminderStatusInfo {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const due = parseLocalDate(reminder.due_date);
  const daysUntilDue = due ? Math.round((due.getTime() - today.getTime()) / MS_PER_DAY) : 0;

  if (reminder.is_archived) {
    return {
      status: 'archived',
      daysUntilDue,
      isSnoozed: false,
      isPromptActive: false,
      label: 'Archived',
    };
  }

  const snoozeDate = parseLocalDate(reminder.snoozed_until);
  const isSnoozed = Boolean(snoozeDate && today.getTime() < snoozeDate.getTime());

  let status: ReminderStatus;
  let label: string;

  if (daysUntilDue < 0) {
    status = 'overdue';
    label =
      daysUntilDue === -1
        ? 'Overdue by 1d'
        : `Overdue by ${Math.abs(daysUntilDue)}d`;
  } else if (daysUntilDue === 0) {
    status = 'due_today';
    label = 'Due today';
  } else {
    const remindDate = parseLocalDate(reminder.remind_on);
    const withinRemindWindow = remindDate
      ? today.getTime() >= remindDate.getTime()
      : daysUntilDue <= DEFAULT_LEAD_DAYS_WHEN_UNSET;

    status = withinRemindWindow ? 'action_needed' : 'upcoming';
    label = daysUntilDue === 1 ? 'Due tomorrow' : `Due in ${daysUntilDue}d`;
  }

  const isPromptActive =
    !isSnoozed &&
    (status === 'overdue' || status === 'due_today' || status === 'action_needed');

  return {
    status,
    daysUntilDue,
    isSnoozed,
    isPromptActive,
    label,
  };
}

export function sortReminders(
  items: ImportantReminder[],
  referenceDate = new Date(),
): ImportantReminder[] {
  return [...items].sort((a, b) => {
    if (a.is_archived !== b.is_archived) {
      return a.is_archived ? 1 : -1;
    }

    const aInfo = getReminderStatus(a, referenceDate);
    const bInfo = getReminderStatus(b, referenceDate);

    if (aInfo.isPromptActive !== bInfo.isPromptActive) {
      return aInfo.isPromptActive ? -1 : 1;
    }

    if (a.due_date !== b.due_date) {
      return a.due_date.localeCompare(b.due_date);
    }

    return a.title.localeCompare(b.title);
  });
}

export function normalizeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return null;
  return `https://${trimmed}`;
}
