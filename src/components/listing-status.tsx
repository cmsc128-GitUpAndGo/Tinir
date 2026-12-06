import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { statusAnnouncement, statusInfo, type ListingStatus } from '@/services/listing-status';

/** One colour per stage. The label is always shown too, so colour is never the only signal (NFR11). */
export const STATUS_COLOR: Record<ListingStatus, string> = {
  draft: '#B54708',
  published: '#067647',
  archived: '#475467',
};

/**
 * The stage of one of the owner's listings: a coloured label and one line on what it means for students.
 * Read as a single item by screen readers, ahead of the card it describes (FR10).
 */
export function StatusHeader({ status }: { status: ListingStatus }) {
  const info = statusInfo(status);
  return (
    <View accessible accessibilityLabel={statusAnnouncement(status)} style={styles.row}>
      <View style={[styles.badge, { backgroundColor: STATUS_COLOR[status] }]}>
        <ThemedText type="smallBold" style={styles.badgeText}>{info.label.toUpperCase()}</ThemedText>
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.summary}>{info.summary}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  badge: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.half, borderRadius: Spacing.two },
  badgeText: { color: '#ffffff' },
  summary: { flexShrink: 1 },
});
