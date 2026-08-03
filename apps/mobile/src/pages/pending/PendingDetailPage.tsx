import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';

import { PendingApiError } from '@/entities/pending';
import {
  statusLabel,
  useCancelPending,
  usePendingDetail,
} from '@/features/pending-queue';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  pendingId: string;
};

/**
 * Pending status (deep link vitaguard://pending/:id). Cancel open only.
 */
export function PendingDetailPage({ pendingId }: Props) {
  const router = useRouter();
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const { data, isLoading, isError, error, refetch } = usePendingDetail(pendingId);
  const cancel = useCancelPending();
  const [actionError, setActionError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={palette.tint} size="large" />
        <Text style={[styles.status, { color: palette.muted }]}>{ko.common.loading}</Text>
      </View>
    );
  }

  if (isError || !data) {
    const msg =
      error instanceof PendingApiError && error.code === 'not_found'
        ? ko.pending.notFound
        : error instanceof PendingApiError && error.code === 'not_configured'
          ? ko.auth.notConfigured
          : ko.pending.loadFailed;
    return (
      <View style={styles.center}>
        <Text style={[styles.status, { color: palette.danger }]}>{msg}</Text>
        <Pressable onPress={() => void refetch()}>
          <Text style={{ color: palette.tint, fontWeight: '600' }}>{ko.common.retry}</Text>
        </Pressable>
        <Pressable
          style={{ marginTop: 12 }}
          onPress={() => router.replace('/pending' as Href)}
        >
          <Text style={{ color: palette.muted }}>{ko.pending.backToQueue}</Text>
        </Pressable>
      </View>
    );
  }

  const canCancel = data.status === 'open' && !cancel.isPending;

  async function handleCancel() {
    setActionError(null);
    try {
      await cancel.mutateAsync(pendingId);
      await refetch();
    } catch (e) {
      if (e instanceof PendingApiError && e.code === 'invalid_status') {
        setActionError(ko.pending.cannotCancel);
      } else {
        setActionError(ko.pending.cancelFailed);
      }
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>{ko.pending.detailTitle}</Text>
      <Text style={[styles.subtitle, { color: palette.muted }]}>
        {ko.pending.detailSubtitle}
      </Text>

      <View
        style={[styles.card, { borderColor: palette.border }]}
        lightColor={palette.card}
        darkColor={palette.card}
      >
        <Field label={ko.pending.statusLabel} value={statusLabel(data.status)} muted={palette.muted} />
        <Field
          label={ko.pending.queryLabel}
          value={data.query_text}
          muted={palette.muted}
        />
        <Field
          label={ko.pending.barcodeLabel}
          value={data.barcode}
          muted={palette.muted}
        />
        <Field
          label={ko.pending.photoLabel}
          value={data.photo_path ? ko.pending.hasPhoto : ko.pending.noPhoto}
          muted={palette.muted}
        />
        <Field
          label={ko.pending.createdLabel}
          value={data.created_at?.slice(0, 19).replace('T', ' ') ?? null}
          muted={palette.muted}
        />
      </View>

      <Text style={[styles.note, { color: palette.muted }]}>{ko.pending.retentionNote}</Text>

      {actionError ? (
        <Text style={[styles.status, { color: palette.danger }]}>{actionError}</Text>
      ) : null}

      {data.status === 'open' ? (
        <Pressable
          style={[
            styles.dangerBtn,
            { borderColor: palette.danger, opacity: canCancel ? 1 : 0.6 },
          ]}
          onPress={() => void handleCancel()}
          disabled={!canCancel}
          accessibilityRole="button"
        >
          {cancel.isPending ? (
            <ActivityIndicator color={palette.danger} />
          ) : (
            <Text style={{ color: palette.danger, fontWeight: '700' }}>
              {ko.pending.cancelCta}
            </Text>
          )}
        </Pressable>
      ) : null}

      <Pressable
        style={[styles.ghost, { borderColor: palette.border }]}
        onPress={() => router.push('/pending' as Href)}
      >
        <Text style={{ fontWeight: '600' }}>{ko.pending.backToQueue}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Field({
  label,
  value,
  muted,
}: {
  label: string;
  value: string | null | undefined;
  muted: string;
}) {
  const display = value?.trim() ? value : ko.confirm.notAvailable;
  const empty = !value?.trim();
  return (
    <View style={styles.field} lightColor="transparent" darkColor="transparent">
      <Text style={[styles.fieldLabel, { color: muted }]}>{label}</Text>
      <Text style={[styles.fieldValue, empty && { color: muted }]}>{display}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
    gap: 12,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  field: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e2e8f0',
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  fieldValue: {
    fontSize: 15,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
  },
  status: {
    fontSize: 13,
    lineHeight: 18,
  },
  dangerBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  ghost: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
});
