import { useQuery } from '@tanstack/react-query';

import {
  getPendingProduct,
  listPendingProducts,
  type PendingProduct,
  type PendingStatus,
} from '@/entities/pending';
import { useAuth } from '@/features/auth/auth-context';

export const pendingKeys = {
  all: ['pending-products'] as const,
  list: (filter: string) => [...pendingKeys.all, 'list', filter] as const,
  detail: (id: string) => [...pendingKeys.all, 'detail', id] as const,
};

/**
 * Owner pending queue (open-first UX). Authenticated only.
 */
export function usePendingList(options?: {
  /** Default: open + in-flight review statuses for the unmatched queue. */
  statuses?: PendingStatus[];
  limit?: number;
}) {
  const { session } = useAuth();
  const statuses =
    options?.statuses ??
    (['open', 'enriching', 'needs_review'] as PendingStatus[]);
  const filterKey = statuses.slice().sort().join(',') || 'all';

  return useQuery<PendingProduct[]>({
    queryKey: pendingKeys.list(filterKey),
    queryFn: () =>
      listPendingProducts({
        status: statuses,
        limit: options?.limit ?? 50,
      }),
    enabled: Boolean(session),
    staleTime: 30_000,
  });
}

export function usePendingDetail(id: string | null | undefined) {
  const { session } = useAuth();
  const enabled = Boolean(session && id);

  return useQuery<PendingProduct>({
    queryKey: pendingKeys.detail(id ?? ''),
    queryFn: () => getPendingProduct(id!),
    enabled,
    staleTime: 15_000,
  });
}
