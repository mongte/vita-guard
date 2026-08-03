import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ko } from '@/shared/i18n/ko';
import { Colors } from '@/shared/ui/colors';
import { Text } from '@/shared/ui/Themed';
import { useColorScheme } from '@/shared/ui/useColorScheme';

type Props = {
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** Ghost outline style for secondary placement under barcode. */
  variant?: 'primary' | 'ghost';
};

/**
 * Optional OCR entry (PR10d). Only mount when ff_ocr_enabled.
 */
export function OcrLabelButton({
  busy = false,
  disabled = false,
  onPress,
  variant = 'ghost',
}: Props) {
  const scheme = useColorScheme() ?? 'light';
  const palette = Colors[scheme];
  const isPrimary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        isPrimary
          ? { backgroundColor: palette.tint }
          : { borderColor: palette.border, borderWidth: 1 },
        (disabled || busy) && styles.disabled,
        pressed && !disabled && !busy ? { opacity: 0.85 } : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={isPrimary ? '#ffffff' : palette.tint} />
      ) : (
        <Text
          style={[
            styles.label,
            { color: isPrimary ? '#ffffff' : palette.tint },
          ]}
        >
          {ko.ocr.cta}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  label: {
    fontWeight: '600',
    fontSize: 14,
  },
  disabled: {
    opacity: 0.5,
  },
});
