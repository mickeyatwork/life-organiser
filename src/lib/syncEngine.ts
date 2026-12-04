import { supabase, isSupabaseConfigured } from './supabase';
import {
  getPendingMutations,
  removeMutation,
  type SyncMutation,
} from './offlineDb';

export interface SyncResult {
  syncedCount: number;
  failedCount: number;
  lastError: string | null;
}

async function applyMutationToSupabase(mutation: SyncMutation): Promise<void> {
  if (mutation.operation === 'upsert') {
    if (!mutation.payload) return;
    const { error } = await supabase
      .from(mutation.table)
      .upsert(mutation.payload, { onConflict: 'id' });
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from(mutation.table)
      .delete()
      .eq('id', mutation.recordId);
    if (error) throw error;
  }
}

/**
 * Flushes all queued offline mutations for a household in FIFO order.
 * Stops if the network drops or a server error occurs so order is preserved.
 */
export async function flushSyncQueue(householdId: string): Promise<SyncResult> {
  if (!isSupabaseConfigured || !navigator.onLine) {
    const pending = await getPendingMutations(householdId);
    return { syncedCount: 0, failedCount: pending.length, lastError: null };
  }

  const queue = await getPendingMutations(householdId);
  let syncedCount = 0;

  for (const mutation of queue) {
    try {
      await applyMutationToSupabase(mutation);
      await removeMutation(mutation.id);
      syncedCount += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sync failed';
      return {
        syncedCount,
        failedCount: queue.length - syncedCount,
        lastError: message,
      };
    }
  }

  return { syncedCount, failedCount: 0, lastError: null };
}
