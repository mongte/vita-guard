import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { matchProducts, type ProductMatch } from '@/entities/product';

const MIN_QUERY_LEN = 2;

export const productSearchKeys = {
  all: ['product-search'] as const,
  match: (q: string) => [...productSearchKeys.all, 'match', q] as const,
};

/**
 * Debounced caller supplies trimmed query; we skip short / empty strings.
 * Authenticated only (gate + RPC assert).
 */
export function useMatchProducts(query: string) {
  const normalized = useMemo(() => query.trim(), [query]);
  const enabled = normalized.length >= MIN_QUERY_LEN;

  return useQuery<ProductMatch[]>({
    queryKey: productSearchKeys.match(normalized),
    queryFn: () => matchProducts({ queryText: normalized }),
    enabled,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
}

export { MIN_QUERY_LEN };
