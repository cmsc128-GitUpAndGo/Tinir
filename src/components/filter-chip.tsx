import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * A toggle chip. `role` says whether it is one choice of several or an independent option. With `removable`
 * a selected chip shows a close mark and reads as "Remove …", for the active-filter row.
 */
export function FilterChip({ label, selected, onPress, role = 'checkbox', removable, icon, accessibilityLabel, disabled }: {
  label: string; selected: boolean; onPress: () => void; role?: 'checkbox' | 'radio' | 'button'; removable?: boolean; icon?: IconName;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ disabled, checked: role === 'button' ? undefined : selected }}
      accessibilityLabel={accessibilityLabel ?? (removable ? `Remove filter: ${label}` : label)}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? theme.primary : theme.background, borderColor: selected ? theme.primary : theme.border },
        pressed && styles.pressed,
      ]}>
      {icon ? <Icon name={icon} size={16} color={selected ? 'onPrimary' : 'text'} /> : null}
      <ThemedText type="smallBold" themeColor={selected ? 'onPrimary' : 'text'}>{label}</ThemedText>
      {removable && selected ? <Icon name="close" size={14} color="onPrimary" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 36, paddingHorizontal: Spacing.three, borderRadius: Radius.pill, borderWidth: 1, flexDirection: 'row',
    alignItems: 'center', gap: Spacing.one,
  },
  pressed: { opacity: 0.75 },
});
