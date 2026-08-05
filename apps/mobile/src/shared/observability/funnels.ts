/**
 * Product funnel helpers (design §Observability).
 * Call sites stay free of stringly-typed event names.
 *
 * Funnels (MVP):
 * - auth: login → OTP send → verify success
 * - match: search/barcode → select → confirm (stack add)
 * - habit: notif permission, watch enable
 * - trust: confirmed/possible impressions (later screens)
 *
 * Never attach email, query text, or product names (PII / catalog scrape risk).
 */

import { track } from './analytics';
import type { AnalyticsProps } from './types';

function emit(event: string, props?: AnalyticsProps): void {
  track(event, props);
}

// ── Auth funnel ──────────────────────────────────────────────
// Failure reasons are stable codes only — never free-form error.message (PII risk).

export type AuthFailReason =
  | 'send_failed'
  | 'verify_failed'
  | 'invalid_token'
  | 'otp_expired'
  | 'rate_limited'
  | 'exception'
  | 'unknown';

/**
 * Map Auth/GoTrue error `code` (or status) to a small stable enum.
 * Do not pass `error.message` — it is not a non-PII contract.
 */
export function mapAuthFailReason(
  error: { code?: string; status?: number } | null | undefined,
  fallback: AuthFailReason = 'unknown',
): AuthFailReason {
  const code = (error?.code ?? '').toLowerCase();
  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    code === 'too_many_requests' ||
    error?.status === 429
  ) {
    return 'rate_limited';
  }
  if (
    code === 'otp_expired' ||
    code === 'expired_token' ||
    code.includes('expired')
  ) {
    return 'otp_expired';
  }
  if (
    code === 'invalid_token' ||
    code === 'otp_disabled' ||
    code === 'token_not_found' ||
    code.includes('invalid')
  ) {
    return 'invalid_token';
  }
  return fallback;
}

export const authFunnel = {
  loginViewed: () => emit('auth_login_viewed'),
  otpRequested: () => emit('auth_otp_requested'),
  otpRequestFailed: (reason: AuthFailReason = 'send_failed') =>
    emit('auth_otp_request_failed', { reason }),
  otpScreenViewed: () => emit('auth_otp_screen_viewed'),
  otpVerifyAttempt: () => emit('auth_otp_verify_attempt'),
  otpVerifySuccess: () => emit('auth_otp_verify_success'),
  otpVerifyFailed: (reason: AuthFailReason = 'verify_failed') =>
    emit('auth_otp_verify_failed', { reason }),
  /** Successful resend only — pair with otpRequested from sendOtp. */
  otpResend: () => emit('auth_otp_resend'),
  signedOut: () => emit('auth_signed_out'),
} as const;

// ── Match funnel (search / barcode → confirm) ────────────────
// Helpers only — product search/stack UI lands in later PRs.

export type MatchSource = 'text' | 'barcode' | 'ocr';

export const matchFunnel = {
  searchStarted: (props?: { source?: MatchSource; query_len?: number }) =>
    emit('match_search_started', props),
  searchCompleted: (props: {
    source?: MatchSource;
    result_count: number;
    latency_ms?: number;
  }) => emit('match_search_completed', props),
  searchZeroResults: (props?: { source?: MatchSource }) =>
    emit('match_search_zero_results', props),
  searchRateLimited: (props?: { rpc?: string }) =>
    emit('match_search_rate_limited', props),
  resultSelected: (props?: { rank?: number; source?: MatchSource }) =>
    emit('match_result_selected', props),
  /** User confirmed product before stack add (KD7). */
  matchConfirmed: (props?: { source?: MatchSource }) =>
    emit('match_confirmed', props),
  matchRejected: (props?: { source?: MatchSource }) =>
    emit('match_rejected', props),
  barcodeScanned: () => emit('match_barcode_scanned'),
  barcodeMiss: () => emit('match_barcode_miss'),
  /** barcode miss → user opened search (conversion). */
  barcodeMissToSearch: () => emit('match_barcode_miss_to_search'),
  pendingSubmitted: () => emit('match_pending_submitted'),
} as const;

// ── Habit / Trust funnel stubs (later PRs) ────────────────────

export const habitFunnel = {
  notifPermissionPrompted: () => emit('habit_notif_permission_prompted'),
  notifPermissionGranted: () => emit('habit_notif_permission_granted'),
  notifPermissionDenied: () => emit('habit_notif_permission_denied'),
  watchEnabled: () => emit('habit_watch_enabled'),
  watchDisabled: () => emit('habit_watch_disabled'),
  checkInTaken: () => emit('habit_checkin_taken'),
  checkInUndo: () => emit('habit_checkin_undo'),
} as const;

export const trustFunnel = {
  confirmedImpression: () => emit('trust_confirmed_impression'),
  possibleImpression: () => emit('trust_possible_impression'),
  confirmedOpened: () => emit('trust_confirmed_opened'),
  possibleOpened: () => emit('trust_possible_opened'),
} as const;

// ── Alarm schedule funnel (confirm two-step / multi-dose) ─────
// No product names; product_id ok if needed later.
// QA: docs/qa-local-alarms.md — soft-cap multi-item, rolling :dN, Model A.
// Events: alarm_defaults_parsed | alarm_schedule_confirmed |
//         alarm_interval_clash_ack | alarm_soft_cap_warning (KD-S17 rising edge).

export type AlarmDefaultsSource = 'structured' | 'heuristic' | 'fallback_0900';

export const alarmFunnel = {
  /**
   * Catalog/parser defaults prefilled when Confirm sheet opens (or product changes).
   * Fires in the open/prefill effect (step resets to 1); step 2 reuses the same state.
   */
  defaultsParsed: (p: {
    source: AlarmDefaultsSource;
    times_count: number;
    frequency_n?: number | null;
  }) => emit('alarm_defaults_parsed', p),
  /** Add/swap schedule write committed (including alarms_disabled). */
  scheduleConfirmed: (p: {
    times_count: number;
    days_count: number;
    alarms_disabled: boolean;
    mode: 'add' | 'swap';
  }) => emit('alarm_schedule_confirmed', p),
  /** User acknowledged interval clash and saved anyway. */
  clashAck: () => emit('alarm_interval_clash_ack'),
  /**
   * Projected weekly slots (times × days × stackItemCount) exceeded IOS_PENDING_SOFT_CAP (56).
   * Emit once per rising edge in AlarmSchedulePicker — advisory only; schedule may use rolling7.
   * Confirm passes post-write stack size via stackItemCount (add N+1, swap N). Without it, max is 6×7=42.
   */
  softCapWarning: (p: { projected_weekly: number }) =>
    emit('alarm_soft_cap_warning', p),
} as const;

// ── Product view funnel (summary | detail dual mode) ─────────
// Entry `from` is set at Scan/Search call sites (?from=). Trust issue
// deep links use ?issueId= only (never view=summary). No product names.

export type ProductViewEntry = 'scan' | 'search' | 'push' | 'link' | 'unknown';
export type ProductViewModeEvent = 'summary' | 'detail';

export const productFunnel = {
  /** Product detail focused with catalog data loaded. */
  viewModeImpression: (p: {
    mode: ProductViewModeEvent;
    from: ProductViewEntry;
    has_issue_id: boolean;
  }) => emit('product_view_mode_impression', p),
  /** User switched 요약|상세 segment. */
  viewModeToggle: (p: {
    from_mode: ProductViewModeEvent;
    to_mode: ProductViewModeEvent;
  }) => emit('product_view_mode_toggle', p),
} as const;
