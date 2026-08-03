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
import {
  cancelDoseAlarmsForItem,
  requestDosePermissions,
} from '@/features/dose-alarms';

import { stackTodayKeys } from './use-my-stack-today';

function useInvalidateStackToday() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: stackTodayKeys.all });
}

export function useAddToStack() {
  const invalidate = useInvalidateStackToday();
  return useMutation({
    mutationFn: (input: AddToStackInput) => addToStack(input),
    onSuccess: () => {
      // First alarm enable path — request permission (Korean UX in Settings/Home banner)
      void requestDosePermissions();
      void invalidate();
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
  const invalidate = useInvalidateStackToday();
  return useMutation({
    mutationFn: (input: SwapStackProductInput) => swapStackProduct(input),
    onSuccess: () => {
      void invalidate();
    },
  });
}
