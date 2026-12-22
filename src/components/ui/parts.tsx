import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type AccessibilityRole } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Decision } from '@/services/contracts';
import { decisionLabel, decisionTone } from '@/services/inquiry';

/** A centred message with an icon, used for empty lists, gates and finished tasks. */
export function EmptyState({ icon, tone = 'neutral', title, body, children }: {
  icon: IconName; tone?: 'neutral' | 'success' | 'danger'; title: string; body?: string; children?: ReactNode;
}) {
  const theme = useTheme();
  const fill = tone === 'success' ? theme.success : tone === 'danger' ? theme.danger : theme.backgroundElement;
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <View style={[styles.circle, { backgroundColor: fill }]}>
        <Icon name={icon} size={28} color={tone === 'neutral' ? 'primary' : 'onStatus'} />
      </View>
      <ThemedText type="subtitle" accessibilityRole="header" style={styles.center}>{title}</ThemedText>
      {body ? <ThemedText type="small" themeColor="textSecondary" style={styles.center}>{body}</ThemedText> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

/** Pending / Accepted / Rejected, as a filled pill. */
export function StatusPill({ status }: { status: Decision }) {
  const theme = useTheme();
  const tone = decisionTone(status);
  const bg = tone === 'accepted' ? theme.success : tone === 'rejected' ? theme.danger : theme.warning;
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <ThemedText type="caption" themeColor="onStatus" style={styles.pillText}>{decisionLabel(status)}</ThemedText>
    </View>
  );
}

/** A neutral label pill, such as Draft or Full. */
export function Tag({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'danger' | 'success' }) {
  const theme = useTheme();
  const bg = tone === 'danger' ? theme.danger : tone === 'success' ? theme.success : theme.backgroundSelected;
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <ThemedText type="caption" themeColor={tone === 'neutral' ? 'text' : 'onStatus'} style={styles.pillText}>{label}</ThemedText>
    </View>
  );
}

/** A settings-style row: label on the left, value or chevron on the right. */
export function ListRow({ label, detail, value, onPress, icon, right, danger, accessibilityLabel, accessibilityRole, selectableLabel }: {
  label: string; detail?: string; value?: string; onPress?: () => void; icon?: IconName; right?: ReactNode; danger?: boolean;
  accessibilityLabel?: string; accessibilityRole?: AccessibilityRole; selectableLabel?: boolean;
}) {
  const theme = useTheme();
  const body = (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      {icon ? <Icon name={icon} size={20} color={danger ? 'danger' : 'textSecondary'} /> : null}
      <View style={styles.flex}>
        <ThemedText type="small" themeColor={danger ? 'danger' : 'text'} selectable={selectableLabel}>{label}</ThemedText>
        {detail ? <ThemedText type="caption" themeColor="textSecondary">{detail}</ThemedText> : null}
      </View>
      {value ? <ThemedText type="small" themeColor="textSecondary" selectable style={styles.value} numberOfLines={1}>{value}</ThemedText> : null}
      {right}
      {onPress && !right ? <Icon name="forward" size={18} color="textSecondary" /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole={accessibilityRole ?? 'button'} accessibilityLabel={accessibilityLabel ?? (detail ? `${label}. ${detail}` : label)} onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}>
      {body}
    </Pressable>
  );
}

/** Initials in a circle. */
export function Avatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
  return (
    <View style={[styles.avatar, { backgroundColor: useTheme().primary }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ThemedText type="subtitle" themeColor="onPrimary">{initials}</ThemedText>
    </View>
  );
}

/** A grey block standing in for content that is still loading. */
export function Skeleton({ width = '100%', height = 14, radius = 6 }: { width?: number | `${number}%`; height?: number; radius?: number }) {
  return <View style={{ width, height, borderRadius: radius, backgroundColor: useTheme().backgroundElement }} />;
}

/** Placeholder for a listing card while the first page loads. */
export function ListingCardSkeleton() {
  const theme = useTheme();
  return (
    <View style={[styles.cardSkeleton, { borderColor: theme.border }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.cardPhoto, { backgroundColor: theme.backgroundElement }]} />
      <View style={styles.cardBody}>
        <Skeleton width="40%" height={16} />
        <Skeleton width="80%" />
        <Skeleton width="55%" height={12} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: 'center' },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five, paddingHorizontal: Spacing.three },
  circle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two },
  actions: { alignSelf: 'stretch', gap: Spacing.two, marginTop: Spacing.three, maxWidth: 360, width: '100%', marginHorizontal: 'auto' },
  pill: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: Radius.pill, alignSelf: 'flex-start' },
  pillText: { fontWeight: 700 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 52, paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  value: { maxWidth: '55%', textAlign: 'right' },
  pressed: { opacity: 0.7 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  cardSkeleton: { borderWidth: 1, borderRadius: Radius.card, overflow: 'hidden' },
  cardPhoto: { aspectRatio: 1.6 },
  cardBody: { padding: Spacing.three, gap: Spacing.two, minHeight: TouchTarget },
});
