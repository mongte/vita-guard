import { useIsFocused } from '@react-navigation/native';
import type { BarcodeScanningResult } from 'expo-camera';
import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
} from 'react-native';

import { ProductApiError, type ProductMatch } from '@/entities/product';
import {
  OcrLabelButton,
  pickLabelImage,
  useMatchOcr,
  useOcrEnabled,
} from '@/features/ocr-label';
import {
  BarcodeCamera,
  CameraPermissionGate,
  useMatchBarcode,
} from '@/features/scan-barcode';
import { ProductResultRow } from '@/features/search-product';
import { normalizeBarcode } from '@/shared/lib/barcodes';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Phase =
  | { status: 'ready' }
  | { status: 'matching'; barcode: string }
  | { status: 'ocr_matching' }
  | { status: 'miss'; barcode: string }
  | { status: 'ocr_miss'; message: string }
  | { status: 'multi'; barcode: string; matches: ProductMatch[] }
  | { status: 'ocr_multi'; matches: ProductMatch[] }
  | { status: 'error'; barcode?: string; message: string };

/**
 * Barcode scan path (PR5 / G7) + optional OCR stretch (PR10d).
 * CameraView → match_products(query_barcode) exclusive →
 * hit → product detail; miss → “검색으로 찾기”.
 * OCR (ff_ocr_enabled only): label photo → tokens → match_products(ocr_tokens).
 */
export function ScanPage() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const matchBarcode = useMatchBarcode();
  const matchOcr = useMatchOcr();
  const ocrEnabled = useOcrEnabled();

  const [phase, setPhase] = useState<Phase>({ status: 'ready' });
  const lockedRef = useRef(false);

  const goSearch = useCallback(() => {
    router.push('/(tabs)/search' as Href);
  }, [router]);

  const resetScan = useCallback(() => {
    lockedRef.current = false;
    setPhase({ status: 'ready' });
    matchBarcode.reset();
    matchOcr.reset();
  }, [matchBarcode, matchOcr]);

  // Resume scanning when tab regains focus (after detail back-nav).
  useEffect(() => {
    if (isFocused) {
      lockedRef.current = false;
      setPhase({ status: 'ready' });
    } else {
      lockedRef.current = true;
    }
  }, [isFocused]);

  const handleScan = useCallback(
    (result: BarcodeScanningResult) => {
      if (lockedRef.current || !isFocused) return;
      const barcode = normalizeBarcode(result.data);
      if (!barcode) return;

      lockedRef.current = true;
      setPhase({ status: 'matching', barcode });

      matchBarcode.mutate(barcode, {
        onSuccess: ({ barcode: b, matches }) => {
          if (matches.length === 0) {
            setPhase({ status: 'miss', barcode: b });
            return;
          }
          if (matches.length === 1) {
            const only = matches[0];
            if (only) {
              router.push(`/product/${only.product_id}` as Href);
              // Stay locked until focus returns (useEffect reset).
              return;
            }
          }
          setPhase({ status: 'multi', barcode: b, matches });
        },
        onError: (err) => {
          let message: string = ko.scan.error;
          if (err instanceof ProductApiError) {
            if (err.code === 'rate_limit') message = ko.search.rateLimited;
            else if (err.code === 'not_authenticated') message = ko.search.loginRequired;
            else if (err.code === 'not_configured') message = ko.auth.notConfigured;
          }
          setPhase({ status: 'error', barcode, message });
        },
      });
    },
    [isFocused, matchBarcode, router],
  );

  const handleOcr = useCallback(async () => {
    // OCR is opt-in UI (ff_ocr_enabled); allow from ready or barcode-miss
    // even when lockedRef is true (barcode path sets lock on miss).
    if (!isFocused || !ocrEnabled) return;

    lockedRef.current = true;
    const picked = await pickLabelImage('camera');
    if (!picked.ok) {
      lockedRef.current = false;
      if (picked.reason === 'cancelled') {
        setPhase({ status: 'ready' });
        return;
      }
      if (picked.reason === 'permission') {
        setPhase({ status: 'error', message: ko.ocr.permission });
        return;
      }
      setPhase({ status: 'error', message: ko.ocr.error });
      return;
    }

    setPhase({ status: 'ocr_matching' });
    matchOcr.mutate(picked.uri, {
      onSuccess: ({ matches, extracted }) => {
        if (extracted.engine === 'stub') {
          setPhase({ status: 'ocr_miss', message: ko.ocr.stubUnavailable });
          return;
        }
        if (extracted.tokens.length === 0) {
          setPhase({ status: 'ocr_miss', message: ko.ocr.noTokens });
          return;
        }
        if (matches.length === 0) {
          setPhase({ status: 'ocr_miss', message: ko.ocr.missBody });
          return;
        }
        if (matches.length === 1) {
          const only = matches[0];
          if (only) {
            router.push(`/product/${only.product_id}` as Href);
            return;
          }
        }
        setPhase({ status: 'ocr_multi', matches });
      },
      onError: (err) => {
        let message: string = ko.ocr.error;
        if (err instanceof ProductApiError) {
          if (err.code === 'rate_limit') message = ko.search.rateLimited;
          else if (err.code === 'not_authenticated') message = ko.search.loginRequired;
          else if (err.code === 'not_configured') message = ko.auth.notConfigured;
        }
        setPhase({ status: 'error', message });
      },
    });
  }, [isFocused, matchOcr, ocrEnabled, router]);

  function onSelectMatch(item: ProductMatch) {
    router.push(`/product/${item.product_id}` as Href);
  }

  // Web / unsupported: no native barcode camera — search fallback.
  if (Platform.OS === 'web') {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>{ko.scan.title}</Text>
        <Text style={[styles.subtitle, { color: palette.muted }]}>{ko.scan.webUnsupported}</Text>
        <Pressable
          style={[styles.cta, { backgroundColor: palette.tint }]}
          onPress={goSearch}
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>{ko.scan.searchFallback}</Text>
        </Pressable>
      </View>
    );
  }

  const scanningEnabled =
    isFocused && phase.status === 'ready' && !lockedRef.current;
  const showCamera =
    phase.status === 'ready' ||
    phase.status === 'matching' ||
    phase.status === 'ocr_matching';

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{ko.scan.title}</Text>
      <Text style={[styles.subtitle, { color: palette.muted }]}>{ko.scan.subtitle}</Text>

      <CameraPermissionGate onFallbackSearch={goSearch}>
        <View style={styles.cameraBox} lightColor="transparent" darkColor="transparent">
          {showCamera ? (
            <BarcodeCamera enabled={scanningEnabled} onBarcodeScanned={handleScan} />
          ) : null}

          {phase.status === 'matching' ? (
            <View style={styles.overlayCard} lightColor={palette.card} darkColor={palette.card}>
              <ActivityIndicator color={palette.tint} />
              <Text style={[styles.status, { color: palette.muted }]}>
                {ko.scan.matching} ({phase.barcode})
              </Text>
            </View>
          ) : null}

          {phase.status === 'ocr_matching' ? (
            <View style={styles.overlayCard} lightColor={palette.card} darkColor={palette.card}>
              <ActivityIndicator color={palette.tint} />
              <Text style={[styles.status, { color: palette.muted }]}>{ko.ocr.matching}</Text>
            </View>
          ) : null}

          {phase.status === 'miss' ? (
            <View
              style={[styles.resultCard, { borderColor: palette.border }]}
              lightColor={palette.card}
              darkColor={palette.card}
            >
              <Text style={styles.resultTitle}>{ko.scan.missTitle}</Text>
              <Text style={[styles.status, { color: palette.muted }]}>
                {ko.scan.missBody(phase.barcode)}
              </Text>
              <Pressable
                style={[styles.cta, { backgroundColor: palette.tint }]}
                onPress={goSearch}
                accessibilityRole="button"
              >
                <Text style={styles.ctaText}>{ko.scan.searchFallback}</Text>
              </Pressable>
              {ocrEnabled ? (
                <OcrLabelButton onPress={() => void handleOcr()} />
              ) : null}
              <Pressable
                style={[styles.ghost, { borderColor: palette.border }]}
                onPress={resetScan}
                accessibilityRole="button"
              >
                <Text style={{ fontWeight: '600' }}>{ko.scan.rescan}</Text>
              </Pressable>
            </View>
          ) : null}

          {phase.status === 'ocr_miss' ? (
            <View
              style={[styles.resultCard, { borderColor: palette.border }]}
              lightColor={palette.card}
              darkColor={palette.card}
            >
              <Text style={styles.resultTitle}>{ko.ocr.missTitle}</Text>
              <Text style={[styles.status, { color: palette.muted }]}>{phase.message}</Text>
              <Pressable
                style={[styles.cta, { backgroundColor: palette.tint }]}
                onPress={goSearch}
                accessibilityRole="button"
              >
                <Text style={styles.ctaText}>{ko.scan.searchFallback}</Text>
              </Pressable>
              <Pressable
                style={[styles.ghost, { borderColor: palette.border }]}
                onPress={resetScan}
                accessibilityRole="button"
              >
                <Text style={{ fontWeight: '600' }}>{ko.scan.rescan}</Text>
              </Pressable>
            </View>
          ) : null}

          {phase.status === 'multi' ? (
            <View style={styles.multiBox} lightColor="transparent" darkColor="transparent">
              <Text style={styles.resultTitle}>{ko.scan.multiTitle}</Text>
              <Text style={[styles.status, { color: palette.muted }]}>
                {ko.scan.multiBody(phase.barcode)}
              </Text>
              <FlatList
                data={phase.matches}
                keyExtractor={(item) => item.product_id}
                contentContainerStyle={styles.list}
                renderItem={({ item }) => (
                  <ProductResultRow item={item} onPress={onSelectMatch} />
                )}
                ItemSeparatorComponent={() => (
                  <View style={styles.sep} lightColor="transparent" darkColor="transparent" />
                )}
              />
              <Pressable
                style={[styles.ghost, { borderColor: palette.border }]}
                onPress={resetScan}
                accessibilityRole="button"
              >
                <Text style={{ fontWeight: '600' }}>{ko.scan.rescan}</Text>
              </Pressable>
            </View>
          ) : null}

          {phase.status === 'ocr_multi' ? (
            <View style={styles.multiBox} lightColor="transparent" darkColor="transparent">
              <Text style={styles.resultTitle}>{ko.ocr.multiTitle}</Text>
              <Text style={[styles.status, { color: palette.muted }]}>{ko.ocr.multiBody}</Text>
              <FlatList
                data={phase.matches}
                keyExtractor={(item) => item.product_id}
                contentContainerStyle={styles.list}
                renderItem={({ item }) => (
                  <ProductResultRow item={item} onPress={onSelectMatch} />
                )}
                ItemSeparatorComponent={() => (
                  <View style={styles.sep} lightColor="transparent" darkColor="transparent" />
                )}
              />
              <Pressable
                style={[styles.ghost, { borderColor: palette.border }]}
                onPress={resetScan}
                accessibilityRole="button"
              >
                <Text style={{ fontWeight: '600' }}>{ko.scan.rescan}</Text>
              </Pressable>
            </View>
          ) : null}

          {phase.status === 'error' ? (
            <View
              style={[styles.resultCard, { borderColor: palette.border }]}
              lightColor={palette.card}
              darkColor={palette.card}
            >
              <Text style={[styles.resultTitle, { color: palette.danger }]}>
                {phase.message}
              </Text>
              <Pressable
                style={[styles.cta, { backgroundColor: palette.tint }]}
                onPress={resetScan}
                accessibilityRole="button"
              >
                <Text style={styles.ctaText}>{ko.common.retry}</Text>
              </Pressable>
              <Pressable
                style={[styles.ghost, { borderColor: palette.border }]}
                onPress={goSearch}
                accessibilityRole="button"
              >
                <Text style={{ fontWeight: '600' }}>{ko.scan.searchFallback}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </CameraPermissionGate>

      {ocrEnabled && phase.status === 'ready' ? (
        <View style={styles.ocrRow} lightColor="transparent" darkColor="transparent">
          <OcrLabelButton onPress={() => void handleOcr()} />
        </View>
      ) : null}

      <Text style={[styles.disclaimer, { color: palette.muted }]}>
        {ko.legal.disclaimerShort}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 12,
    lineHeight: 18,
  },
  cameraBox: {
    flex: 1,
    minHeight: 280,
    gap: 12,
  },
  overlayCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  resultCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 12,
    justifyContent: 'center',
  },
  multiBox: {
    flex: 1,
    gap: 8,
  },
  resultTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  status: {
    fontSize: 13,
    lineHeight: 18,
  },
  cta: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  ghost: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  list: {
    paddingVertical: 4,
  },
  sep: {
    height: 8,
  },
  ocrRow: {
    marginTop: 10,
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 8,
  },
});
