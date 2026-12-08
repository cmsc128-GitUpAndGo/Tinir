import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { PHOTO_MAX, photoProblem, type PickedPhoto } from '@/services/listing-form';
import { movePhoto } from '@/services/photo-order';

let counter = 0;

function toPicked(asset: ImagePicker.ImagePickerAsset): PickedPhoto {
  const file = asset.file;
  return {
    key: `${Date.now()}-${counter++}`,
    uri: asset.uri,
    name: asset.fileName ?? file?.name ?? 'photo',
    type: asset.mimeType ?? file?.type ?? '',
    size: asset.fileSize ?? file?.size ?? null,
    file,
  };
}

/** Opens the photo library for up to `room` images, in the order picked. */
export async function pickPhotos(room: number): Promise<PickedPhoto[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: room,
    orderedSelection: true,
    exif: false,
    // Hands over JPEG for HEIC library photos on iOS, which the upload rules accept.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets.slice(0, room).map(toPicked);
}

/**
 * FR9 photo selection as a grid. The first photo is the cover. Files are checked against the upload rules as
 * they are picked; the media function checks them again and strips their metadata.
 */
export function PhotoPicker({ photos, onChange, error, status, disabled, max = PHOTO_MAX }: {
  photos: PickedPhoto[];
  onChange: (photos: PickedPhoto[]) => void;
  error?: string;
  /** Per-photo upload state from the last attempt: stored, or why it failed. */
  status: { uploaded: Record<string, string>; errors: Record<string, string> };
  disabled?: boolean;
  /** How many photos may be picked; lower when some are already stored. */
  max?: number;
}) {
  const theme = useTheme();
  const [pickError, setPickError] = useState<string | null>(null);
  const room = max - photos.length;

  const pick = async () => {
    setPickError(null);
    try {
      const picked = await pickPhotos(room);
      if (picked.length) onChange([...photos, ...picked]);
    } catch {
      setPickError('Couldn’t open your photos. Check photo access in settings and try again.');
    }
  };
  const move = (from: number, to: number) => onChange(movePhoto(photos, from, to));

  return (
    <View style={styles.group}>
      <ThemedText type="caption" themeColor="textSecondary">
        Add up to {PHOTO_MAX} photos, 5 MB each. The first one is the cover students see. We remove location info from your photos.
      </ThemedText>
      <View style={styles.grid}>
        {photos.map((photo, index) => {
          const problem = photoProblem(photo) ?? status.errors[photo.key];
          const stored = Boolean(status.uploaded[photo.key]);
          return (
            <View key={photo.key} style={styles.cell}>
              <View style={[styles.tile, { borderColor: problem ? theme.danger : theme.border }]}>
                <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors
                  accessibilityLabel={`Photo ${index + 1}${index === 0 ? ', cover' : ''}${stored ? ', uploaded' : ''}`} />
                {index === 0 ? <View style={styles.cover}><ThemedText type="caption" style={styles.coverText}>Cover</ThemedText></View> : null}
                <View style={styles.remove}>
                  <IconButton icon="close" label={`Remove photo ${index + 1}`} tone="overlay" size={28} disabled={disabled}
                    onPress={() => onChange(photos.filter((p) => p.key !== photo.key))} />
                </View>
              </View>
              <PhotoMoves index={index} count={photos.length} disabled={disabled} onMove={(to) => move(index, to)}
                status={stored ? <Icon name="success" size={16} color="success" /> : null} />
              {problem ? <ThemedText type="caption" themeColor="danger" numberOfLines={3}>{problem}</ThemedText> : null}
            </View>
          );
        })}
        {room > 0 ? (
          <View style={styles.cell}>
            <Pressable accessibilityRole="button" accessibilityLabel={photos.length ? 'Add more photos' : 'Add photos'} disabled={disabled}
              onPress={() => void pick()} style={({ pressed }) => [styles.tile, styles.add, { borderColor: theme.border }, (pressed || disabled) && styles.pressed]}>
              <Icon name="photo" size={24} color="primary" />
              <ThemedText type="caption" themeColor="primary" style={styles.bold}>{photos.length ? 'Add more' : 'Add photos'}</ThemedText>
            </Pressable>
          </View>
        ) : null}
      </View>
      {room <= 0 ? <ThemedText type="caption" themeColor="textSecondary">You’ve added the maximum of {PHOTO_MAX} photos.</ThemedText> : null}
      {pickError ? <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{pickError}</ThemedText> : null}
      {error ? <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{error}</ThemedText> : null}
    </View>
  );
}

/**
 * Arrows to move a photo one place, and "Make cover" to move it to the front (FR9, FR10). Shared by the
 * new-listing picker and the edit screen's stored photos.
 */
export function PhotoMoves({ index, count, disabled, onMove, status }: {
  index: number; count: number; disabled?: boolean; onMove: (to: number) => void; status?: ReactNode;
}) {
  if (count < 2) {
    return status ? <View style={styles.statusOnly}>{status}</View> : null;
  }
  return (
    <View style={styles.controls}>
      <View style={styles.moves}>
        <IconButton icon="back" label={`Move photo ${index + 1} earlier`} size={32} tone="plain" disabled={disabled || index === 0}
          onPress={() => onMove(index - 1)} />
        {status}
        <IconButton icon="forward" label={`Move photo ${index + 1} later`} size={32} tone="plain" disabled={disabled || index === count - 1}
          onPress={() => onMove(index + 1)} />
      </View>
      {index > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Make photo ${index + 1} the cover`} disabled={disabled}
          onPress={() => onMove(0)} style={({ pressed }) => [styles.makeCover, (pressed || disabled) && styles.pressed]}>
          <ThemedText type="caption" themeColor="primary" style={styles.bold}>Make cover</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { gap: Spacing.two },
  statusOnly: { alignItems: 'center', paddingTop: Spacing.one },
  makeCover: { minHeight: TouchTarget, alignItems: 'center', justifyContent: 'center' },
  group: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  cell: { width: '31%', flexGrow: 1, maxWidth: 160, gap: Spacing.one },
  tile: { aspectRatio: 1, borderRadius: Radius.md, borderWidth: 1, overflow: 'hidden' },
  add: { borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  cover: { position: 'absolute', left: 6, bottom: 6, backgroundColor: 'rgba(14,17,22,0.7)', borderRadius: 4, paddingHorizontal: 6 },
  coverText: { color: '#FFFFFF', fontWeight: 700 },
  remove: { position: 'absolute', top: 4, right: 4 },
  moves: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pressed: { opacity: 0.6 },
  bold: { fontWeight: 700 },
});
