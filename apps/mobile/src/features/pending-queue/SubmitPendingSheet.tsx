import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';

import { PendingApiError } from '@/entities/pending';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

import { useSubmitPending } from './use-pending-mutations';

export type SubmitPendingPrefill = {
  queryText?: string | null;
  barcode?: string | null;
  ocrText?: string | null;
};

type Props = {
  visible: boolean;
  prefill?: SubmitPendingPrefill | null;
  onClose: () => void;
  onSuccess?: (pendingId: string) => void;
};

type PhotoPick = {
  uri: string;
  contentType: string;
};

/**
 * Unmatched → open pending (G8). Optional photo to private match-photos bucket.
 * Client open/cancel only — no promote.
 */
export function SubmitPendingSheet({
  visible,
  prefill,
  onClose,
  onSuccess,
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const submit = useSubmitPending();

  const [queryText, setQueryText] = useState('');
  const [barcode, setBarcode] = useState('');
  const [photo, setPhoto] = useState<PhotoPick | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setQueryText(prefill?.queryText?.trim() ?? '');
    setBarcode(prefill?.barcode?.trim() ?? '');
    setPhoto(null);
    setError(null);
    submit.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when sheet opens
  }, [visible, prefill?.queryText, prefill?.barcode]);

  const busy = submit.isPending;

  async function pickPhoto() {
    setError(null);
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setError(ko.pending.photoPermissionDenied);
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        allowsEditing: false,
        exif: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const mime = asset.mimeType ?? 'image/jpeg';
      setPhoto({ uri: asset.uri, contentType: mime });
    } catch {
      setError(ko.pending.photoPickFailed);
    }
  }

  async function handleSubmit() {
    setError(null);
    const q = queryText.trim();
    const b = barcode.trim();
    if (!q && !b) {
      setError(ko.pending.needQueryOrBarcode);
      return;
    }

    try {
      const row = await submit.mutateAsync({
        queryText: q || null,
        barcode: b || null,
        ocrText: prefill?.ocrText ?? null,
        photoLocalUri: photo?.uri ?? null,
        photoContentType: photo?.contentType ?? null,
      });
      onSuccess?.(row.id);
      onClose();
    } catch (e) {
      setError(mapSubmitError(e));
    }
  }

  function handleClose() {
    if (busy) return;
    setError(null);
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop} lightColor="rgba(15,23,42,0.45)" darkColor="rgba(0,0,0,0.6)">
        <View
          style={[styles.sheet, { borderColor: palette.border }]}
          lightColor={palette.background}
          darkColor={palette.background}
        >
          <Text style={styles.title}>{ko.pending.submitTitle}</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>
            {ko.pending.submitSubtitle}
          </Text>

          <ScrollView style={styles.form} bounces={false} keyboardShouldPersistTaps="handled">
            <Text style={[styles.label, { color: palette.muted }]}>
              {ko.pending.queryLabel}
            </Text>
            <TextInput
              value={queryText}
              onChangeText={setQueryText}
              placeholder={ko.pending.queryPlaceholder}
              placeholderTextColor={palette.muted}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            />

            <Text style={[styles.label, { color: palette.muted }]}>
              {ko.pending.barcodeLabel}
            </Text>
            <TextInput
              value={barcode}
              onChangeText={setBarcode}
              placeholder={ko.pending.barcodePlaceholder}
              placeholderTextColor={palette.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="number-pad"
              editable={!busy}
              style={[
                styles.input,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            />

            <Text style={[styles.label, { color: palette.muted }]}>
              {ko.pending.photoLabel}
            </Text>
            <Text style={[styles.hint, { color: palette.muted }]}>
              {ko.pending.photoPrivacy}
            </Text>
            <Pressable
              style={[styles.photoBtn, { borderColor: palette.border }]}
              onPress={() => void pickPhoto()}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={{ fontWeight: '600', color: palette.tint }}>
                {photo ? ko.pending.photoChange : ko.pending.photoAttach}
              </Text>
            </Pressable>
            {photo ? (
              <View style={styles.photoRow} lightColor="transparent" darkColor="transparent">
                <Text style={[styles.hint, { color: palette.muted, flex: 1 }]} numberOfLines={1}>
                  {ko.pending.photoAttached}
                </Text>
                <Pressable onPress={() => setPhoto(null)} disabled={busy}>
                  <Text style={{ color: palette.danger, fontWeight: '600' }}>
                    {ko.pending.photoRemove}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>

          {error ? (
            <Text style={[styles.error, { color: palette.danger }]}>{error}</Text>
          ) : null}

          <View style={styles.actions} lightColor="transparent" darkColor="transparent">
            <Pressable
              style={[styles.btn, styles.btnGhost, { borderColor: palette.border }]}
              onPress={handleClose}
              disabled={busy}
            >
              <Text style={{ fontWeight: '600' }}>{ko.common.cancel}</Text>
            </Pressable>
            <Pressable
              style={[
                styles.btn,
                styles.btnPrimary,
                { backgroundColor: palette.tint, opacity: busy ? 0.7 : 1 },
              ]}
              onPress={() => void handleSubmit()}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnPrimaryText}>{ko.pending.submitCta}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function mapSubmitError(e: unknown): string {
  if (e instanceof PendingApiError) {
    if (e.code === 'not_authenticated') return ko.search.loginRequired;
    if (e.code === 'not_configured') return ko.auth.notConfigured;
    if (e.code === 'validation') return ko.pending.needQueryOrBarcode;
    if (e.code === 'storage_upload') return ko.pending.photoUploadFailed;
    if (e.code === 'forbidden') return ko.pending.forbidden;
  }
  return ko.pending.submitFailed;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
    maxHeight: '90%',
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  form: {
    maxHeight: 360,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 6,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  photoBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  error: {
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  btn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  btnGhost: {
    borderWidth: 1,
  },
  btnPrimary: {},
  btnPrimaryText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
