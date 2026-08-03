import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import {
  deleteIntakeLog,
  IntakeApiError,
  upsertIntakeLog,
  type IntakeStatus,
} from '@/entities/intake';
import { localDateIso, type StackTodayItem } from '@/entities/stack';
import { useAuth } from '@/features/auth/auth-context';
import { reconcileDoseAlarms } from '@/features/dose-alarms';
import { stackTodayKeys } from '@/features/stack-today';

import {
  enqueueIntakeMutation,
  flushIntakeQueue,
  newClientId,
} from './offline-queue';

export type CheckInAction = 'taken' | 'skipped' | 'undo';

function patchStackCache(
  items: StackTodayItem[] | undefined,
  stackItemId: string,
  intake: StackTodayItem['intake_today'],
): StackTodayItem[] | undefined {
  if (!items) return items;
  return items.map((item) =>
    item.stack_item_id === stackItemId ? { ...item, intake_today: intake } : item,
  );
}

function rescheduleFromCache(qc: ReturnType<typeof useQueryClient>): void {
  const queries = qc.getQueriesData<StackTodayItem[]>({ queryKey: stackTodayKeys.all });
  for (const [, data] of queries) {
    if (Array.isArray(data)) {
      void reconcileDoseAlarms(data);
      break;
    }
  }
}

/** Mount once (root layout) — flush offline LWW intake queue on session/foreground. */
export function useIntakeQueueFlush() {
  const qc = useQueryClient();
  const { session } = useAuth();

  const flush = useCallback(() => {
    void flushIntakeQueue().then(({ applied }) => {
      if (applied > 0) {
        void qc.invalidateQueries({ queryKey: stackTodayKeys.all });
      }
    });
  }, [qc]);

  useEffect(() => {
    if (!session) return;
    flush();
  }, [session, flush]);

  useEffect(() => {
    if (!session) return;
    const onChange = (next: AppStateStatus) => {
      if (next === 'active') flush();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [session, flush]);
}

/**
 * Model A check-in mutations with optimistic UI + offline LWW queue.
 */
export function useCheckIn() {
  const qc = useQueryClient();

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: stackTodayKeys.all });
  }, [qc]);

  const mutation = useMutation({
    mutationFn: async (input: {
      stackItemId: string;
      action: CheckInAction;
      takenOn?: string;
    }) => {
      const takenOn = input.takenOn?.trim() || localDateIso();
      const clientId = newClientId();
      const takenAt = new Date().toISOString();
      const updatedAt = Date.now();

      if (input.action === 'undo') {
        try {
          await deleteIntakeLog({ stackItemId: input.stackItemId, takenOn, clientId });
        } catch (e) {
          if (e instanceof IntakeApiError && e.code === 'network') {
            await enqueueIntakeMutation({
              clientId,
              updatedAt,
              type: 'delete',
              stackItemId: input.stackItemId,
              takenOn,
            });
            return { offline: true as const, action: input.action, takenOn };
          }
          throw e;
        }
        return { offline: false as const, action: input.action, takenOn };
      }

      const status: IntakeStatus = input.action === 'taken' ? 'taken' : 'skipped';
      try {
        await upsertIntakeLog({
          stackItemId: input.stackItemId,
          takenOn,
          status,
          takenAt,
          clientId,
          source: 'manual',
        });
      } catch (e) {
        if (e instanceof IntakeApiError && e.code === 'network') {
          await enqueueIntakeMutation({
            clientId,
            updatedAt,
            type: 'upsert',
            stackItemId: input.stackItemId,
            takenOn,
            status,
            takenAt,
            source: 'manual',
          });
          return { offline: true as const, action: input.action, takenOn, status };
        }
        throw e;
      }
      return { offline: false as const, action: input.action, takenOn, status };
    },
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: stackTodayKeys.all });
      const previous = qc.getQueriesData<StackTodayItem[]>({ queryKey: stackTodayKeys.all });

      const takenAt = new Date().toISOString();

      if (input.action === 'undo') {
        qc.setQueriesData<StackTodayItem[]>({ queryKey: stackTodayKeys.all }, (old) =>
          patchStackCache(old, input.stackItemId, null),
        );
      } else {
        qc.setQueriesData<StackTodayItem[]>({ queryKey: stackTodayKeys.all }, (old) =>
          patchStackCache(old, input.stackItemId, {
            status: input.action === 'taken' ? 'taken' : 'skipped',
            taken_at: takenAt,
            source: 'manual',
          }),
        );
      }
      rescheduleFromCache(qc);

      return { previous };
    },
    onError: (_err, _input, ctx) => {
      if (!ctx?.previous) return;
      for (const [key, data] of ctx.previous) {
        qc.setQueryData(key, data);
      }
      rescheduleFromCache(qc);
    },
    onSettled: () => {
      invalidate();
    },
  });

  return {
    checkIn: mutation.mutateAsync,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
