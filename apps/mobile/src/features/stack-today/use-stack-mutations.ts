import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  addToStack,
  deactivateStackItem,
  swapStackProduct,
  updateStackItem,
  type AddToStackInput,
  type SwapStackProductInput,
  type UpdateStackItemInput,
} from '@/entities/stack';
import { useDoseAlarmSync } from '@/features/dose-alarms/dose-alarm-context';
import { cancelDoseAlarmsForItem } from '@/features/dose-alarms/schedule';

import { stackTodayKeys } from './keys';

function useInvalidateStackToday() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: stackTodayKeys.all });
}

export function useAddToStack() {
  const qc = useQueryClient();
  const { ensurePermissionAndSync } = useDoseAlarmSync();

  return useMutation({
    mutationFn: (input: AddToStackInput) => addToStack(input),
    onSuccess: async () => {
      // Wait for stack-today refetch so reconcile sees the new item
      await qc.invalidateQueries({ queryKey: stackTodayKeys.all });
      // Permission grant path (trigger #4): request then reconcile after grant (I2)
      await ensurePermissionAndSync();
    },
  });
}

export function useUpdateStackItem() {
  const invalidate = useInvalidateStackToday();
  return useMutation({
    mutationFn: ({
      stackItemId,
      patch,
    }: {
      stackItemId: string;
      patch: UpdateStackItemInput;
    }) => updateStackItem(stackItemId, patch),
    onSuccess: () => {
      void invalidate();
    },
  });
}

export function useDeactivateStackItem() {
  const invalidate = useInvalidateStackToday();
  return useMutation({
    mutationFn: async (stackItemId: string) => {
      await deactivateStackItem(stackItemId);
      await cancelDoseAlarmsForItem(stackItemId);
    },
    onSuccess: () => {
      void invalidate();
    },
  });
}

export function useSwapStackProduct() {
  const qc = useQueryClient();
  const { ensurePermissionAndSync } = useDoseAlarmSync();

  return useMutation({
    mutationFn: (input: SwapStackProductInput) => swapStackProduct(input),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: stackTodayKeys.all });
      // New row may have schedule times — request permission + reconcile (parity with add)
      await ensurePermissionAndSync();
    },
  });
}
