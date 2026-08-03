import { useQuery } from '@tanstack/react-query';

import { getMyStackToday, type StackTodayItem } from '@/entities/stack';
import { useAuth } from '@/features/auth/auth-context';

export const stackTodayKeys = {
  all: ['stack-today'] as const,
  list: (takenOn?: string | null) =>
    [...stackTodayKeys.all, 'list', takenOn ?? 'default'] as const,
};

/**
 * Home / Stack hydrate via get_my_stack_today only.
 * Omit takenOn to let the RPC use profiles.timezone calendar day.
 */
export function useMyStackToday(takenOn?: string | null) {
  const { session } = useAuth();
  const enabled = Boolean(session);

  return useQuery<StackTodayItem[]>({
    queryKey: stackTodayKeys.list(takenOn),
    queryFn: () => getMyStackToday(takenOn),
    enabled,
    staleTime: 30_000,
  });
}
