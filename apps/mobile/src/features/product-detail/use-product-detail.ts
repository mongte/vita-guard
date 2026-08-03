import { useQuery } from '@tanstack/react-query';

import { getProductDetail, type ProductDetail } from '@/entities/product';

export const productDetailKeys = {
  all: ['product-detail'] as const,
  byId: (id: string) => [...productDetailKeys.all, id] as const,
};

export function useProductDetail(productId: string | undefined) {
  const id = productId?.trim() ?? '';
  return useQuery<ProductDetail | null>({
    queryKey: productDetailKeys.byId(id),
    queryFn: () => getProductDetail(id),
    enabled: id.length > 0,
    staleTime: 60_000,
  });
}
