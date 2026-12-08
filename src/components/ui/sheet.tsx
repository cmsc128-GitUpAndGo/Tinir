import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type PressableProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/form';
import { FormWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const SCRIM_WEB_PROPS = Platform.OS === 'web'
  ? ({ tabIndex: -1, 'aria-hidden': true } as Partial<PressableProps>)
  : undefined;

/**
 * A bottom sheet for short tasks that belong to the screen under it: filters, a question, a confirmation.
 * Tapping outside or the close button dismisses it unless `busy`.
 */
export function Sheet({ visible, title, onClose, children, footer, busy }: {
  visible: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; busy?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const close = () => { if (!busy) onClose(); };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.root}>
        <Pressable
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]}
          {...SCRIM_WEB_PROPS}
        />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: insets.bottom + Spacing.three }]}>
          <View style={[styles.grab, { backgroundColor: theme.border }]} />
          <View style={styles.head}>
            <ThemedText type="subtitle" accessibilityRole="header" style={styles.title}>{title}</ThemedText>
            <IconButton icon="close" label="Close" onPress={close} disabled={busy} size={36} />
          </View>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%', maxWidth: FormWidth, alignSelf: 'center', maxHeight: '88%', borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet, paddingTop: Spacing.two,
  },
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  title: { flex: 1 },
  body: { flexGrow: 0 },
  bodyContent: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.three },
  footer: { flexDirection: 'row', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
});
