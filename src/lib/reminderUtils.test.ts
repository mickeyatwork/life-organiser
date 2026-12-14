import { describe, expect, it } from 'vitest';
import {
  addDaysToDate,
  addMonthsToDate,
  computeNextCycleDates,
  computeRemindOnFromLeadDays,
  getReminderStatus,
  normalizeExternalUrl,
  sortReminders,
} from './reminderUtils';
import type { ImportantReminder } from '../types/database';

const baseReminder: ImportantReminder = {
  id: 'rem-1',
  household_id: 'hh-1',
  created_by: 'u-1',
  title: 'Sky Broadband Renewal',
  category: 'Subscriptions',
  due_date: '2026-12-31',
  remind_on: '2026-12-01',
  recurrence: 'yearly',
  recurrence_months: null,
  provider: 'Sky',
  reference_number: 'SKY-12345',
  cost: '£42/mo',
  url: 'https://sky.com',
  notes: 'Call retention team 30 days before',
  is_personal: true,
  is_archived: false,
  snoozed_until: null,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
};

describe('getReminderStatus', () => {
  const ref = new Date(2026, 11, 9); // Dec 9, 2026

  it('detects overdue, due_today, action_needed, upcoming, snoozed, and archived', () => {
    expect(
      getReminderStatus({ ...baseReminder, due_date: '2026-12-06', remind_on: '2026-11-20' }, ref),
    ).toMatchObject({
      status: 'overdue',
      isPromptActive: true,
      label: 'Overdue by 3d',
    });

    expect(
      getReminderStatus({ ...baseReminder, due_date: '2026-12-09', remind_on: '2026-12-01' }, ref),
    ).toMatchObject({
      status: 'due_today',
      isPromptActive: true,
      label: 'Due today',
    });

    expect(
      getReminderStatus({ ...baseReminder, due_date: '2026-12-31', remind_on: '2026-12-01' }, ref),
    ).toMatchObject({
      status: 'action_needed',
      isPromptActive: true,
      label: 'Due in 22d',
    });

    expect(
      getReminderStatus({ ...baseReminder, due_date: '2027-03-01', remind_on: '2027-02-01' }, ref),
    ).toMatchObject({
      status: 'upcoming',
      isPromptActive: false,
    });

    expect(
      getReminderStatus(
        {
          ...baseReminder,
          due_date: '2026-12-31',
          remind_on: '2026-12-01',
          snoozed_until: '2026-12-15',
        },
        ref,
      ),
    ).toMatchObject({
      status: 'action_needed',
      isSnoozed: true,
      isPromptActive: false,
    });

    expect(
      getReminderStatus({ ...baseReminder, is_archived: true }, ref),
    ).toMatchObject({
      status: 'archived',
      isPromptActive: false,
      label: 'Archived',
    });
  });

  it('falls back to 14-day window when remind_on is not set', () => {
    expect(
      getReminderStatus({ ...baseReminder, due_date: '2026-12-20', remind_on: null }, ref),
    ).toMatchObject({
      status: 'action_needed',
      isPromptActive: true,
    });
    expect(
      getReminderStatus({ ...baseReminder, due_date: '2027-01-15', remind_on: null }, ref),
    ).toMatchObject({
      status: 'upcoming',
      isPromptActive: false,
    });
  });
});

describe('date math & recurrence', () => {
  it('clamps end-of-month dates safely when advancing months', () => {
    expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsToDate('2028-01-31', 1)).toBe('2028-02-29'); // leap year
    expect(addDaysToDate('2026-12-09', 7)).toBe('2026-12-16');
    expect(computeRemindOnFromLeadDays('2026-12-31', 30)).toBe('2026-12-01');
  });

  it('computes next cycle dates and preserves lead-time offset', () => {
    expect(
      computeNextCycleDates({
        due_date: '2026-12-31',
        remind_on: '2026-12-01',
        recurrence: 'yearly',
        recurrence_months: null,
      }),
    ).toEqual({
      due_date: '2027-12-31',
      remind_on: '2027-12-01',
    });

    expect(
      computeNextCycleDates({
        due_date: '2026-12-15',
        remind_on: '2026-11-15',
        recurrence: 'custom_months',
        recurrence_months: 18,
      }),
    ).toEqual({
      due_date: '2028-06-15',
      remind_on: '2028-05-16',
    });
  });
});

describe('sortReminders & normalizeExternalUrl', () => {
  const ref = new Date(2026, 11, 9);

  it('orders active prompts first, then upcoming by due date, then archived', () => {
    const items: ImportantReminder[] = [
      { ...baseReminder, id: 'archived', is_archived: true, due_date: '2026-12-01' },
      { ...baseReminder, id: 'upcoming', due_date: '2027-02-01', remind_on: '2027-01-15' },
      { ...baseReminder, id: 'due-soon', due_date: '2026-12-20', remind_on: '2026-12-01' },
      { ...baseReminder, id: 'overdue', due_date: '2026-12-05', remind_on: '2026-11-20' },
    ];
    expect(sortReminders(items, ref).map((r) => r.id)).toEqual([
      'overdue',
      'due-soon',
      'upcoming',
      'archived',
    ]);
  });

  it('normalizes safe external URLs and rejects unsafe schemes', () => {
    expect(normalizeExternalUrl('sky.com/manage')).toBe('https://sky.com/manage');
    expect(normalizeExternalUrl('https://bt.com')).toBe('https://bt.com');
    expect(normalizeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeExternalUrl('   ')).toBeNull();
  });
});
