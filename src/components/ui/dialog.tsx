import { Modal, Platform, Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const SCRIM_WEB_PROPS = Platform.OS === 'web'
  ? ({ tabIndex: -1, 'aria-hidden': true } as Partial<PressableProps>)
  : undefined;

type DialogAction = { label: string; onPress: () => void };

/**
 * A centred confirmation, as in the wireframes' "Are you sure you want to cancel?" and "Ready to publish your
 * listing?" prompts. `primary` is the green button on the right: the safe choice when the other one loses work.
 * Tapping outside or pressing Escape or Back calls `onClose`, which must change nothing.
 */
export function ConfirmDialog({ visible, icon, tone = 'primary', title, body, secondary, primary, onClose }: {
  visible: boolean; icon: IconName; tone?: 'primary' | 'warning'; title: string; body: string;
  secondary: DialogAction; primary: DialogAction; onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.scrim }]} {...SCRIM_WEB_PROPS} />
        <View accessibilityViewIsModal accessibilityRole="alert" style={[styles.card, { backgroundColor: theme.background }]}>
          <View style={styles.head}>
            <View style={[styles.icon, { backgroundColor: tone === 'warning' ? theme.warning : theme.primary }]}>
              <Icon name={icon} size={22} color={tone === 'warning' ? 'onStatus' : 'onPrimary'} />
            </View>
            <ThemedText type="subtitle" accessibilityRole="header" style={styles.flex}>{title}</ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">{body}</ThemedText>
          <View style={styles.actions}>
            <View style={styles.flex}><Button variant="secondary" label={secondary.label} onPress={secondary.onPress} /></View>
            <View style={styles.flex}><Button label={primary.label} onPress={primary.onPress} /></View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  card: { width: '100%', maxWidth: 440, borderRadius: Radius.card, padding: Spacing.four, gap: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
});
