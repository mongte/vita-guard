import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  deleteIntakeLog,
  IntakeApiError,
  upsertIntakeLog,
  type IntakeStatus,
} from '@/entities/intake';

const QUEUE_KEY = 'vita-guard:intake-mutation-queue-v1';

export type QueuedIntakeMutation = {
  clientId: string;
  /** LWW timestamp (ms) */
  updatedAt: number;
  type: 'upsert' | 'delete';
  stackItemId: string;
  takenOn: string;
  status?: IntakeStatus;
  takenAt?: string;
  source?: 'manual' | 'alarm' | 'widget';
};

function dayKey(stackItemId: string, takenOn: string): string {
  return `${stackItemId}|${takenOn}`;
}

export async function loadIntakeQueue(): Promise<QueuedIntakeMutation[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as QueuedIntakeMutation[];
  } catch {
    return [];
  }
}

async function saveIntakeQueue(queue: QueuedIntakeMutation[]): Promise<void> {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

/**
 * Enqueue with LWW: keep only the latest mutation per (stackItemId, takenOn).
 */
export async function enqueueIntakeMutation(
  mutation: QueuedIntakeMutation,
): Promise<void> {
  const queue = await loadIntakeQueue();
  const key = dayKey(mutation.stackItemId, mutation.takenOn);
  const next = queue.filter(
    (m) => dayKey(m.stackItemId, m.takenOn) !== key || m.updatedAt > mutation.updatedAt,
  );
  // Drop older same-day entries, then append if this is newest
  const remaining = next.filter((m) => dayKey(m.stackItemId, m.takenOn) !== key);
  const existing = queue.find((m) => dayKey(m.stackItemId, m.takenOn) === key);
  if (existing && existing.updatedAt > mutation.updatedAt) {
    await saveIntakeQueue(remaining.concat(existing));
    return;
  }
  remaining.push(mutation);
  await saveIntakeQueue(remaining);
}

export async function clearIntakeQueue(): Promise<void> {
  await AsyncStorage.removeItem(QUEUE_KEY);
}

/**
 * Flush offline LWW queue. Stops on network error; drops auth/config errors after attempt.
 * Returns number of mutations applied.
 */
export async function flushIntakeQueue(): Promise<{ applied: number; remaining: number }> {
  const queue = await loadIntakeQueue();
  if (queue.length === 0) return { applied: 0, remaining: 0 };

  // Sort oldest first so LWW last-write wins on server
  const sorted = [...queue].sort((a, b) => a.updatedAt - b.updatedAt);
  const remaining: QueuedIntakeMutation[] = [];
  let applied = 0;

  for (const m of sorted) {
    try {
      if (m.type === 'delete') {
        await deleteIntakeLog({
          stackItemId: m.stackItemId,
          takenOn: m.takenOn,
          clientId: m.clientId,
        });
      } else {
        await upsertIntakeLog({
          stackItemId: m.stackItemId,
          takenOn: m.takenOn,
          status: m.status ?? 'taken',
          takenAt: m.takenAt,
          clientId: m.clientId,
          source: m.source ?? 'manual',
        });
      }
      applied += 1;
    } catch (e) {
      if (e instanceof IntakeApiError && e.code === 'network') {
        remaining.push(m);
        // Keep rest too
        const idx = sorted.indexOf(m);
        remaining.push(...sorted.slice(idx + 1));
        break;
      }
      if (e instanceof IntakeApiError && e.code === 'not_authenticated') {
        remaining.push(m, ...sorted.slice(sorted.indexOf(m) + 1));
        break;
      }
      // conflict / other: drop (server state wins or unrecoverable)
    }
  }

  await saveIntakeQueue(remaining);
  return { applied, remaining: remaining.length };
}

export function newClientId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // Fallback UUID v4-ish
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
