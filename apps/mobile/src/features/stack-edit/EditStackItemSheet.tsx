import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';

import {
  StackApiError,
  type StackTodayItem,
} from '@/entities/stack';
import {
  useDeactivateStackItem,
  useUpdateStackItem,
} from '@/features/stack-today';
import { setSwapIntent } from '@/features/stack-today/swap-intent';
import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text, View } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  visible: boolean;
  item: StackTodayItem | null;
  onClose: () => void;
  /** Navigate to search for product swap */
  onStartSwap?: () => void;
};

/**
 * Edit stack defaults: started_at, min_interval_hours override (KD30), deactivate, swap.
 */
export function EditStackItemSheet({
  visible,
  item,
  onClose,
  onStartSwap,
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const updateMutation = useUpdateStackItem();
  const deactivateMutation = useDeactivateStackItem();

  const [startedAt, setStartedAt] = useState('');
  const [intervalHours, setIntervalHours] = useState('');
  const [guidance, setGuidance] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setStartedAt(item.started_at?.slice(0, 10) ?? '');
    setIntervalHours(
      item.min_interval_hours != null ? String(item.min_interval_hours) : '',
    );
    setGuidance(item.interval_guidance_text ?? '');
    setError(null);
    updateMutation.reset();
    deactivateMutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset fields when item identity changes
  }, [item?.stack_item_id, visible]);

  if (!item) {
    return null;
  }

  const busy = updateMutation.isPending || deactivateMutation.isPending;
  const productName = item.product.name;

  function parseInterval(): number | null | undefined {
    const t = intervalHours.trim();
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n) || n <= 0) {
      throw new Error(ko.stack.invalidInterval);
    }
    return n;
  }

  async function onSave() {
    setError(null);
    try {
      const hours = parseInterval();
      const date = startedAt.trim();
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        setError(ko.stack.invalidDate);
        return;
      }
      await updateMutation.mutateAsync({
        stackItemId: item!.stack_item_id,
        patch: {
          startedAt: date || null,
          minIntervalHours: hours ?? null,
          intervalGuidanceText: guidance.trim() || null,
        },
      });
      onClose();
    } catch (e) {
      if (e instanceof Error && e.message === ko.stack.invalidInterval) {
        setError(ko.stack.invalidInterval);
        return;
      }
      setError(mapMutError(e));
    }
  }

  async function onDeactivate() {
    setError(null);
    try {
      await deactivateMutation.mutateAsync(item!.stack_item_id);
      onClose();
    } catch (e) {
      setError(mapMutError(e));
    }
  }

  function onSwap() {
    const current = item;
    if (!current) return;
    setSwapIntent({
      stackItemId: current.stack_item_id,
      startedAt: current.started_at,
      productName: current.product.name,
    });
    onClose();
    onStartSwap?.();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop} lightColor="rgba(15,23,42,0.45)" darkColor="rgba(0,0,0,0.6)">
        <View
          style={[styles.sheet, { borderColor: palette.border }]}
          lightColor={palette.background}
          darkColor={palette.background}
        >
          <Text style={styles.title}>{ko.stack.editTitle}</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]} numberOfLines={2}>
            {productName}
          </Text>

          <ScrollView style={styles.form} bounces={false} keyboardShouldPersistTaps="handled">
            <FieldLabel muted={palette.muted}>{ko.stack.startedAt}</FieldLabel>
            <TextInput
              value={startedAt}
              onChangeText={setStartedAt}
              placeholder="YYYY-MM-DD"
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
            <Text style={[styles.hint, { color: palette.muted }]}>
              {ko.stack.startedAtHint}
            </Text>

            <FieldLabel muted={palette.muted}>{ko.stack.minInterval}</FieldLabel>
            <TextInput
              value={intervalHours}
              onChangeText={setIntervalHours}
              placeholder={ko.stack.minIntervalPlaceholder}
              placeholderTextColor={palette.muted}
              keyboardType="decimal-pad"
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
            <Text style={[styles.hint, { color: palette.muted }]}>
              {ko.stack.minIntervalHint}
            </Text>

            <FieldLabel muted={palette.muted}>{ko.stack.intervalGuidance}</FieldLabel>
            <TextInput
              value={guidance}
              onChangeText={setGuidance}
              placeholder={ko.stack.intervalGuidancePlaceholder}
              placeholderTextColor={palette.muted}
              editable={!busy}
              multiline
              style={[
                styles.input,
                styles.inputMulti,
                {
                  color: palette.text,
                  borderColor: palette.border,
                  backgroundColor: palette.card,
                },
              ]}
            />
          </ScrollView>

          {error ? (
            <Text style={[styles.error, { color: palette.danger }]}>{error}</Text>
          ) : null}

          <View style={styles.actions} lightColor="transparent" darkColor="transparent">
            <Pressable
              style={[styles.btn, styles.btnGhost, { borderColor: palette.border }]}
              onPress={onClose}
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
              onPress={() => void onSave()}
              disabled={busy}
            >
              {busy && updateMutation.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnPrimaryText}>{ko.stack.save}</Text>
              )}
            </Pressable>
          </View>

          <Pressable
            style={[styles.secondaryBtn, { borderColor: palette.border }]}
            onPress={onSwap}
            disabled={busy}
          >
            <Text style={{ fontWeight: '600' }}>{ko.stack.swapProduct}</Text>
          </Pressable>

          <Pressable
            style={[styles.dangerBtn]}
            onPress={() => void onDeactivate()}
            disabled={busy}
          >
            {deactivateMutation.isPending ? (
              <ActivityIndicator color={palette.danger} />
            ) : (
              <Text style={{ fontWeight: '600', color: palette.danger }}>
                {ko.stack.deactivate}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function FieldLabel({
  children,
  muted,
}: {
  children: string;
  muted: string;
}) {
  return <Text style={[styles.label, { color: muted }]}>{children}</Text>;
}

function mapMutError(e: unknown): string {
  if (e instanceof StackApiError) {
    if (e.code === 'not_authenticated') return ko.search.loginRequired;
    if (e.code === 'not_configured') return ko.auth.notConfigured;
    if (e.code === 'already_in_stack') return ko.stack.alreadyInStack;
  }
  return ko.stack.saveFailed;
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
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginBottom: 4,
  },
  form: {
    maxHeight: 280,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inputMulti: {
    minHeight: 64,
    textAlignVertical: 'top',
  },
  hint: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
  },
  error: {
    fontSize: 13,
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
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtn: {
    paddingVertical: 12,
    alignItems: 'center',
  },
});
