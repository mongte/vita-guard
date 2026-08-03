import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';

import type { DeleteIntakeInput, UpsertIntakeInput } from './schemas';

export class IntakeApiError extends Error {
  readonly code: string;

  constructor(message: string, code = 'unknown') {
    super(message);
    this.name = 'IntakeApiError';
    this.code = code;
  }
}

function mapError(error: { message?: string; code?: string } | null): IntakeApiError {
  const msg = error?.message ?? 'Intake request failed';
  if (msg.includes('not authenticated') || msg.includes('JWT') || error?.code === 'PGRST301') {
    return new IntakeApiError(msg, 'not_authenticated');
  }
  if (error?.code === '23505' || msg.includes('duplicate key')) {
    return new IntakeApiError(msg, 'conflict');
  }
  if (msg.includes('Network') || msg.includes('fetch') || error?.code === 'NETWORK_ERROR') {
    return new IntakeApiError(msg, 'network');
  }
  return new IntakeApiError(msg, error?.code ?? 'api_error');
}

function isNetworkLike(error: unknown): boolean {
  if (error instanceof IntakeApiError) {
    return error.code === 'network';
  }
  if (error instanceof TypeError) return true;
  if (error && typeof error === 'object' && 'message' in error) {
    const m = String((error as { message: string }).message).toLowerCase();
    return (
      m.includes('network') ||
      m.includes('fetch') ||
      m.includes('offline') ||
      m.includes('failed to fetch')
    );
  }
  return false;
}

async function requireUserId(): Promise<string> {
  const { data, error } = await getSupabase().auth.getUser();
  if (error || !data.user) {
    throw new IntakeApiError(error?.message ?? 'not authenticated', 'not_authenticated');
  }
  return data.user.id;
}

/**
 * Model A upsert — one row per (stack_item_id, taken_on).
 * Uses client_id for offline idempotency (LWW on conflict).
 */
export async function upsertIntakeLog(input: UpsertIntakeInput): Promise<void> {
  if (!isSupabaseReady()) {
    throw new IntakeApiError('Supabase is not configured', 'not_configured');
  }

  const userId = await requireUserId();
  const takenAt = input.takenAt?.trim() || new Date().toISOString();
  const row = {
    user_id: userId,
    stack_item_id: input.stackItemId,
    taken_on: input.takenOn,
    taken_at: takenAt,
    status: input.status,
    source: input.source ?? 'manual',
    client_id: input.clientId ?? null,
  };

  try {
    const { error } = await getSupabase()
      .from('intake_logs')
      .upsert(row, { onConflict: 'stack_item_id,taken_on' });

    if (error) {
      // Fallback for unique client_id race or missing onConflict support: update then insert
      if (error.code === '23505' || error.message?.includes('duplicate')) {
        const { error: updErr } = await getSupabase()
          .from('intake_logs')
          .update({
            status: input.status,
            taken_at: takenAt,
            source: input.source ?? 'manual',
            client_id: input.clientId ?? null,
          })
          .eq('stack_item_id', input.stackItemId)
          .eq('taken_on', input.takenOn);

        if (updErr) throw mapError(updErr);
        return;
      }
      throw mapError(error);
    }
  } catch (e) {
    if (isNetworkLike(e)) {
      throw new IntakeApiError(
        e instanceof Error ? e.message : 'network error',
        'network',
      );
    }
    throw e instanceof IntakeApiError ? e : mapError(e as { message?: string });
  }
}

/** Taken undo (preferred): DELETE row for the local day. */
export async function deleteIntakeLog(input: DeleteIntakeInput): Promise<void> {
  if (!isSupabaseReady()) {
    throw new IntakeApiError('Supabase is not configured', 'not_configured');
  }

  await requireUserId();

  try {
    const { error } = await getSupabase()
      .from('intake_logs')
      .delete()
      .eq('stack_item_id', input.stackItemId)
      .eq('taken_on', input.takenOn);

    if (error) throw mapError(error);
  } catch (e) {
    if (isNetworkLike(e)) {
      throw new IntakeApiError(
        e instanceof Error ? e.message : 'network error',
        'network',
      );
    }
    throw e instanceof IntakeApiError ? e : mapError(e as { message?: string });
  }
}

export { isNetworkLike };
