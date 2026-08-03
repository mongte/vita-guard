import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  cancelPendingProduct,
  submitPendingProduct,
  type PendingProduct,
} from '@/entities/pending';

import { pendingKeys } from './use-pending-list';

function useInvalidatePending() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: pendingKeys.all });
}

export type SubmitPendingVars = {
  queryText?: string | null;
  barcode?: string | null;
  ocrText?: string | null;
  photoLocalUri?: string | null;
  photoContentType?: string | null;
};

/** Create open pending (+ optional match-photos upload). */
export function useSubmitPending() {
  const invalidate = useInvalidatePending();
  return useMutation({
    mutationFn: (vars: SubmitPendingVars) => submitPendingProduct(vars),
    onSuccess: (row: PendingProduct) => {
      void invalidate();
      return row;
    },
  });
}

/** Cancel open → cancelled only; best-effort photo delete. */
export function useCancelPending() {
  const invalidate = useInvalidatePending();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => cancelPendingProduct(id),
    onSuccess: (row) => {
      void invalidate();
      qc.setQueryData(pendingKeys.detail(row.id), row);
    },
  });
}
