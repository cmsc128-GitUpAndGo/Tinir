import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { ERROR_COLOR } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { usePhotoUrl } from '@/hooks/use-photo-url';
import { useTheme } from '@/hooks/use-theme';
import type { Photo } from '@/services/contracts';

/**
 * The photos already stored on a listing (FR10). An owner can mark one for removal and change their mind;
 * nothing is deleted until the changes are saved. The first photo is the cover, and the server keeps their order.
 */
export function ExistingPhotos({ photos, removed, onToggle, disabled }: {
  photos: Photo[];
  removed: ReadonlySet<string>;
  onToggle: (photoId: string) => void;
  disabled?: boolean;
}) {
  const ordered = [...photos].sort((a, b) => a.sort_order - b.sort_order);
  if (!ordered.length) return null;
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">Current photos</ThemedText>
      {ordered.map((photo, index) => (
        <Row key={photo.id} photo={photo} index={index} removing={removed.has(photo.id)} onToggle={() => onToggle(photo.id)} disabled={disabled} />
      ))}
    </View>
  );
}

function Row({ photo, index, removing, onToggle, disabled }: { photo: Photo; index: number; removing: boolean; onToggle: () => void; disabled?: boolean }) {
  const theme = useTheme();
  const { url, failed } = usePhotoUrl(photo.id);
  const label = `Photo ${index + 1}${index === 0 ? ', cover' : ''}`;
  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundElement, borderColor: removing ? ERROR_COLOR : 'transparent' }]}>
      {url
        ? <Image source={{ uri: url, cacheKey: `listing-photo-${photo.id}` }} style={[styles.thumb, removing && styles.dimmed]} contentFit="cover" accessibilityIgnoresInvertColors accessibilityLabel={label} />
        : <View style={[styles.thumb, { backgroundColor: theme.backgroundSelected }]} accessibilityLabel={label}><ThemedText type="small" themeColor="textSecondary">{failed ? 'No preview' : '…'}</ThemedText></View>}
      <View style={styles.info}>
        <ThemedText type="small">{index === 0 ? 'Cover photo' : `Photo ${index + 1}`}</ThemedText>
        {removing ? <ThemedText type="small" style={{ color: ERROR_COLOR }}>Will be removed when you save.</ThemedText> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={removing ? `Keep photo ${index + 1}` : `Remove photo ${index + 1}`}
          accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onToggle} hitSlop={4}
          style={({ pressed }) => [styles.action, (pressed || disabled) && styles.dimmed]}>
          <ThemedText type="linkPrimary">{removing ? 'Keep photo' : 'Remove'}</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.three, padding: Spacing.two, borderRadius: Spacing.three, borderWidth: 2, alignItems: 'center' },
  thumb: { width: 72, height: 72, borderRadius: Spacing.two, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, minWidth: 0, gap: Spacing.half },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  dimmed: { opacity: 0.5 },
});
