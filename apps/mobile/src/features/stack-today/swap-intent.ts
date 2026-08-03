/**
 * In-memory swap intent for product-replace flow.
 * Set when user taps "제품 교체" on a stack item; consumed on confirm.
 * Avoids threading deep optional params through search → detail.
 */

export type SwapIntent = {
  stackItemId: string;
  /** Preserve 복용 기간 when swapping */
  startedAt: string | null;
  productName?: string;
};

let current: SwapIntent | null = null;

export function setSwapIntent(intent: SwapIntent | null): void {
  current = intent;
}

export function peekSwapIntent(): SwapIntent | null {
  return current;
}

export function takeSwapIntent(): SwapIntent | null {
  const v = current;
  current = null;
  return v;
}

export function clearSwapIntent(): void {
  current = null;
}
