import { ScanPage } from '@/pages/scan';

/**
 * Thin Expo Router tab — barcode scan entry (G7 / PR5).
 * Auth gated via root useAuthGate (ff_anon_search OFF).
 */
export default function ScanScreen() {
  return <ScanPage />;
}
