import type { BarcodeType } from 'expo-camera';

/**
 * Commercial product barcodes only (KD1 CameraView path).
 * QR omitted — reduces marketing-code noise on packaging.
 */
export const PRODUCT_BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'itf14',
];
