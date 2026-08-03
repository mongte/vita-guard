import { useQuery } from '@tanstack/react-query';

import { DEFAULT_APP_CONFIG, getAppConfig } from '@/entities/app-config';

export const appConfigKeys = {
  all: ['app-config'] as const,
};

/**
 * Remote kill-switch for OCR stretch (ff_ocr_enabled, default false).
 * Fails closed: any error / offline → disabled.
 */
export function useOcrEnabled(): boolean {
  const { data } = useQuery({
    queryKey: appConfigKeys.all,
    queryFn: getAppConfig,
    staleTime: 10 * 60_000,
    placeholderData: DEFAULT_APP_CONFIG,
  });

  return (data ?? DEFAULT_APP_CONFIG).ff_ocr_enabled === true;
}
