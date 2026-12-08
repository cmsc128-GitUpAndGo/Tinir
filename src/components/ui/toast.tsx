import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Toast = { message: string; action?: { label: string; onPress: () => void } };

const SHOW_MS = 5000;

/**
 * A short confirmation with an optional action such as Undo. Returns the element to render near the bottom
 * of the screen and a `show` function. Screen readers hear it through a live region.
 */
export function useToast(bottom = 0) {
  const theme = useTheme();
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((next: Toast) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(next);
    timer.current = setTimeout(() => {
      timer.current = null;
      setToast(null);
    }, SHOW_MS);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const element = toast ? (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottom + Spacing.three }]}>
      <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={[styles.toast, { backgroundColor: theme.text }]}>
        <ThemedText type="smallBold" style={[styles.flex, { color: theme.background }]}>{toast.message}</ThemedText>
        {toast.action ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              const action = toast.action;
              if (timer.current) {
                clearTimeout(timer.current);
                timer.current = null;
              }
              setToast(null);
              action?.onPress();
            }}>
            <ThemedText type="smallBold" style={{ color: theme.background, textDecorationLine: 'underline' }}>{toast.action.label}</ThemedText>
          </Pressable>
        ) : null}
      </View>
    </View>
  ) : null;

  return { toast: element, show };
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: Spacing.three, right: Spacing.three, alignItems: 'center' },
  toast: {
    width: '100%', maxWidth: 520, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48,
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: Radius.md,
  },
  flex: { flex: 1 },
});
