import { getSupabase, isSupabaseReady } from '@/shared/api/supabase';

import {
  pendingProductListSchema,
  pendingProductSchema,
  type CreatePendingInput,
  type PendingProduct,
} from './schemas';

/** Private bucket; path `{user_id}/{pending_id}.jpg` (KD11 / PR10a). */
export const MATCH_PHOTOS_BUCKET = 'match-photos';

export class PendingApiError extends Error {
  readonly code: string;

  constructor(message: string, code = 'unknown') {
    super(message);
    this.name = 'PendingApiError';
    this.code = code;
  }
}

function mapError(error: { message?: string; code?: string } | null): PendingApiError {
  const msg = error?.message ?? 'Pending request failed';
  if (msg.includes('not authenticated') || msg.includes('JWT')) {
    return new PendingApiError(msg, 'not_authenticated');
  }
  if (
    msg.includes('pending_products:') ||
    msg.includes('42501') ||
    error?.code === '42501'
  ) {
    return new PendingApiError(msg, 'forbidden');
  }
  if (error?.code === 'PGRST116' || msg.includes('0 rows')) {
    return new PendingApiError(msg, 'not_found');
  }
  return new PendingApiError(msg, error?.code ?? 'api_error');
}

async function requireUserId(): Promise<string> {
  const { data, error } = await getSupabase().auth.getUser();
  if (error || !data.user) {
    throw new PendingApiError(error?.message ?? 'not authenticated', 'not_authenticated');
  }
  return data.user.id;
}

/** Client UUID for pending id (photo upload-before-insert). */
export function newPendingId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  // Fallback (should be rare on Hermes / modern browsers)
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Canonical object path inside match-photos bucket. */
export function matchPhotoObjectPath(userId: string, pendingId: string, ext = 'jpg'): string {
  const safeExt = ext.replace(/^\./, '').toLowerCase() || 'jpg';
  return `${userId}/${pendingId}.${safeExt}`;
}

/**
 * Assert photo_path is under owner folder and filename stem = pendingId.
 * Mirrors pending_products_client_guard (O1) — defense in depth before REST insert.
 */
export function assertOwnMatchPhotoPath(
  photoPath: string,
  userId: string,
  pendingId: string,
): void {
  const path = photoPath.trim();
  const prefix = `${userId}/`;
  if (!path.startsWith(prefix)) {
    throw new PendingApiError(
      'photo_path must start with auth user folder',
      'validation',
    );
  }
  const rest = path.slice(prefix.length);
  if (!rest || rest.includes('/') || rest.includes('..')) {
    throw new PendingApiError(
      'photo_path must be a single object under owner folder',
      'validation',
    );
  }
  const stem = rest.includes('.') ? rest.slice(0, rest.lastIndexOf('.')) : rest;
  if (stem !== pendingId) {
    throw new PendingApiError(
      'photo_path filename stem must equal pending id',
      'validation',
    );
  }
}

/**
 * List current user's pending rows (newest first).
 * Owner RLS only — no service role.
 */
export async function listPendingProducts(options?: {
  status?: PendingProduct['status'] | PendingProduct['status'][];
  limit?: number;
}): Promise<PendingProduct[]> {
  if (!isSupabaseReady()) {
    throw new PendingApiError('Supabase is not configured', 'not_configured');
  }

  let q = getSupabase()
    .from('pending_products')
    .select(
      'id, user_id, query_text, barcode, ocr_text, photo_path, status, matched_product_id, enrichment, created_at, updated_at',
    )
    .order('created_at', { ascending: false })
    .limit(options?.limit ?? 50);

  if (options?.status) {
    const statuses = Array.isArray(options.status) ? options.status : [options.status];
    q = q.in('status', statuses);
  }

  const { data, error } = await q;
  if (error) throw mapError(error);

  const parsed = pendingProductListSchema.safeParse(data ?? []);
  if (!parsed.success) {
    throw new PendingApiError('Invalid pending_products list', 'parse_error');
  }
  return parsed.data;
}

export async function getPendingProduct(id: string): Promise<PendingProduct> {
  if (!isSupabaseReady()) {
    throw new PendingApiError('Supabase is not configured', 'not_configured');
  }

  const { data, error } = await getSupabase()
    .from('pending_products')
    .select(
      'id, user_id, query_text, barcode, ocr_text, photo_path, status, matched_product_id, enrichment, created_at, updated_at',
    )
    .eq('id', id)
    .maybeSingle();

  if (error) throw mapError(error);
  if (!data) {
    throw new PendingApiError('Pending not found', 'not_found');
  }

  const parsed = pendingProductSchema.safeParse(data);
  if (!parsed.success) {
    throw new PendingApiError('Invalid pending_products row', 'parse_error');
  }
  return parsed.data;
}

/**
 * Insert open pending (status forced open; matched/enrichment null).
 * photo_path is immutable after insert — upload photo first when attaching.
 */
export async function createPendingProduct(
  input: CreatePendingInput,
): Promise<PendingProduct> {
  if (!isSupabaseReady()) {
    throw new PendingApiError('Supabase is not configured', 'not_configured');
  }

  const userId = await requireUserId();
  const queryText = input.queryText?.trim() || null;
  const barcode = input.barcode?.trim() || null;
  const ocrText = input.ocrText?.trim() || null;
  const photoPath = input.photoPath?.trim() || null;
  const id = input.id ?? newPendingId();

  if (!queryText && !barcode && !ocrText) {
    throw new PendingApiError(
      'At least one of queryText, barcode, or ocrText is required',
      'validation',
    );
  }

  // O1: never accept a foreign-folder photo_path (DB trigger also enforces)
  if (photoPath) {
    assertOwnMatchPhotoPath(photoPath, userId, id);
  }

  const row = {
    id,
    user_id: userId,
    query_text: queryText,
    barcode,
    ocr_text: ocrText,
    photo_path: photoPath,
    status: 'open' as const,
    matched_product_id: null,
    enrichment: null,
  };

  const { data, error } = await getSupabase()
    .from('pending_products')
    .insert(row)
    .select(
      'id, user_id, query_text, barcode, ocr_text, photo_path, status, matched_product_id, enrichment, created_at, updated_at',
    )
    .single();

  if (error) throw mapError(error);

  const parsed = pendingProductSchema.safeParse(data);
  if (!parsed.success) {
    throw new PendingApiError('Invalid pending insert response', 'parse_error');
  }
  return parsed.data;
}

/**
 * Cancel own open pending (only client write). Optionally delete match photo.
 * Delete-after-match for promote is service-role only (see storage migration notes).
 */
export async function cancelPendingProduct(id: string): Promise<PendingProduct> {
  if (!isSupabaseReady()) {
    throw new PendingApiError('Supabase is not configured', 'not_configured');
  }

  // Read first for photo cleanup path
  const existing = await getPendingProduct(id);
  if (existing.status !== 'open') {
    throw new PendingApiError('Only open pending can be cancelled', 'invalid_status');
  }

  const { data, error } = await getSupabase()
    .from('pending_products')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('status', 'open')
    .select(
      'id, user_id, query_text, barcode, ocr_text, photo_path, status, matched_product_id, enrichment, created_at, updated_at',
    )
    .single();

  if (error) throw mapError(error);

  const parsed = pendingProductSchema.safeParse(data);
  if (!parsed.success) {
    throw new PendingApiError('Invalid pending cancel response', 'parse_error');
  }

  // Best-effort photo delete (privacy; ignore failures)
  if (existing.photo_path) {
    try {
      await deleteMatchPhoto(existing.photo_path);
    } catch {
      // non-fatal
    }
  }

  return parsed.data;
}

/**
 * Upload optional label photo before pending insert.
 * Returns object path for pending_products.photo_path (not a public URL).
 *
 * Retention: delete on client cancel; service-role delete-after-match / 7d TTL
 * for still-open (documented in migration — not client promote).
 */
export async function uploadMatchPhoto(params: {
  pendingId: string;
  /** Local file URI (file:// or content://) or data URI. */
  localUri: string;
  contentType?: string;
}): Promise<string> {
  if (!isSupabaseReady()) {
    throw new PendingApiError('Supabase is not configured', 'not_configured');
  }

  const userId = await requireUserId();
  const contentType = params.contentType ?? 'image/jpeg';
  const ext =
    contentType.includes('png')
      ? 'png'
      : contentType.includes('webp')
        ? 'webp'
        : 'jpg';
  const objectPath = matchPhotoObjectPath(userId, params.pendingId, ext);

  let body: ArrayBuffer;
  try {
    const res = await fetch(params.localUri);
    body = await res.arrayBuffer();
  } catch (e) {
    throw new PendingApiError(
      e instanceof Error ? e.message : 'Failed to read photo',
      'photo_read',
    );
  }

  if (body.byteLength === 0) {
    throw new PendingApiError('Empty photo', 'validation');
  }
  if (body.byteLength > 5 * 1024 * 1024) {
    throw new PendingApiError('Photo exceeds 5MB limit', 'validation');
  }

  const { error } = await getSupabase().storage
    .from(MATCH_PHOTOS_BUCKET)
    .upload(objectPath, body, {
      contentType,
      upsert: false,
    });

  if (error) {
    throw new PendingApiError(error.message, 'storage_upload');
  }

  return objectPath;
}

export async function deleteMatchPhoto(objectPath: string): Promise<void> {
  if (!isSupabaseReady()) {
    throw new PendingApiError('Supabase is not configured', 'not_configured');
  }
  const path = objectPath.replace(/^\/+/, '');
  if (!path) return;

  const { error } = await getSupabase().storage.from(MATCH_PHOTOS_BUCKET).remove([path]);
  if (error) {
    throw new PendingApiError(error.message, 'storage_delete');
  }
}

/**
 * Full submit: optional photo upload then open insert.
 * Rolls back storage object if insert fails after upload.
 */
export async function submitPendingProduct(input: {
  queryText?: string | null;
  barcode?: string | null;
  ocrText?: string | null;
  photoLocalUri?: string | null;
  photoContentType?: string | null;
}): Promise<PendingProduct> {
  const pendingId = newPendingId();
  let photoPath: string | null = null;

  if (input.photoLocalUri?.trim()) {
    photoPath = await uploadMatchPhoto({
      pendingId,
      localUri: input.photoLocalUri.trim(),
      contentType: input.photoContentType ?? 'image/jpeg',
    });
  }

  try {
    return await createPendingProduct({
      id: pendingId,
      queryText: input.queryText,
      barcode: input.barcode,
      ocrText: input.ocrText,
      photoPath,
    });
  } catch (e) {
    if (photoPath) {
      try {
        await deleteMatchPhoto(photoPath);
      } catch {
        // non-fatal cleanup
      }
    }
    throw e;
  }
}
