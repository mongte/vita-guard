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

export const authFunnel = {
  loginViewed: () => emit('auth_login_viewed'),
  otpRequested: () => emit('auth_otp_requested'),
  otpRequestFailed: (reason?: string) =>
    emit('auth_otp_request_failed', reason ? { reason: truncate(reason) } : undefined),
  otpScreenViewed: () => emit('auth_otp_screen_viewed'),
  otpVerifyAttempt: () => emit('auth_otp_verify_attempt'),
  otpVerifySuccess: () => emit('auth_otp_verify_success'),
  otpVerifyFailed: (reason?: string) =>
    emit('auth_otp_verify_failed', reason ? { reason: truncate(reason) } : undefined),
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

function truncate(s: string, max = 80): string {
  // Error messages only — never pass user content here.
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}
