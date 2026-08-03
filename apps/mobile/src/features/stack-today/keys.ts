/** Query keys only — keep free of feature imports to avoid require cycles. */
export const stackTodayKeys = {
  all: ['stack-today'] as const,
  list: (takenOn?: string | null) =>
    [...stackTodayKeys.all, 'list', takenOn ?? 'default'] as const,
};
