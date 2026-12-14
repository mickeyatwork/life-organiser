import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { getReminderStatus } from '../lib/reminderUtils';

const NOTIFIED_STORAGE_KEY = 'todo_notified_ids_v1';

function getNotifiedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_STORAGE_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function saveNotifiedSet(ids: Set<string>) {
  try {
    localStorage.setItem(NOTIFIED_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Checks pending todo reminders and active important reminders every 60 seconds
 * while the app is open and fires browser Notification API alerts when enabled.
 */
export function useTodoNotifications() {
  const { preferences } = useAuth();
  const { todoItems, importantReminders } = useData();

  useEffect(() => {
    if (!preferences.notificationsEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const checkReminders = () => {
      const now = Date.now();
      const notified = getNotifiedSet();
      let changed = false;

      for (const task of todoItems) {
        if (task.is_completed || !task.remind_at) continue;
        const remindTime = new Date(task.remind_at).getTime();
        if (Number.isNaN(remindTime)) continue;

        const key = `${task.id}:${task.remind_at}`;
        if (remindTime <= now && !notified.has(key)) {
          new Notification(`Reminder: ${task.title}`, {
            body: task.notes || (task.due_date ? `Due ${task.due_date}` : 'Task reminder'),
            icon: '/icon.svg',
          });
          notified.add(key);
          changed = true;
        }
      }

      for (const rem of importantReminders) {
        const info = getReminderStatus(rem);
        if (!info.isPromptActive) continue;

        const key = `important:${rem.id}:${rem.due_date}:${rem.remind_on ?? ''}:${rem.snoozed_until ?? ''}`;
        if (!notified.has(key)) {
          const details = [rem.provider, info.label, rem.cost].filter(Boolean).join(' • ');
          new Notification(`Important Reminder: ${rem.title}`, {
            body: details || rem.notes || `Due ${rem.due_date}`,
            icon: '/icon.svg',
          });
          notified.add(key);
          changed = true;
        }
      }

      if (changed) {
        saveNotifiedSet(notified);
      }
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 60_000);
    return () => window.clearInterval(interval);
  }, [preferences.notificationsEnabled, todoItems, importantReminders]);
}
