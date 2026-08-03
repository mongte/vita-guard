import {
  CameraView,
  type BarcodeScanningResult,
  type BarcodeType,
} from 'expo-camera';
import { StyleSheet, View as RNView } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Text, View } from '@/shared/ui/Themed';

import { PRODUCT_BARCODE_TYPES } from './constants';

type Props = {
  enabled: boolean;
  onBarcodeScanned: (result: BarcodeScanningResult) => void;
  barcodeTypes?: BarcodeType[];
};

/**
 * CameraView barcode preview (KD1).
 * Parent should unmount or set enabled=false when tab unfocused / after lock.
 */
export function BarcodeCamera({
  enabled,
  onBarcodeScanned,
  barcodeTypes = PRODUCT_BARCODE_TYPES,
}: Props) {
  return (
    <View style={styles.wrap} lightColor="#000" darkColor="#000">
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes }}
        onBarcodeScanned={enabled ? onBarcodeScanned : undefined}
      />
      <RNView style={styles.overlay} pointerEvents="none">
        <RNView style={styles.frame} />
        <Text style={styles.hint}>{ko.scan.aimHint}</Text>
      </RNView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 16,
  },
  camera: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  frame: {
    width: 240,
    height: 140,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
    borderRadius: 12,
    backgroundColor: 'transparent',
  },
  hint: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: 20,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
