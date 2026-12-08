import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Modal, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { usePhotoUrl } from '@/hooks/use-photo-url';
import { useTheme } from '@/hooks/use-theme';
import type { Photo } from '@/services/contracts';

/**
 * Swipeable listing photos (FR6), full width at the top of a listing. Photos are requested one ahead of the
 * one shown, so opening a listing does not fetch all ten signed URLs at once. Previous/Next buttons make it
 * usable without swiping, and tapping a photo opens it full screen (NFR11). `overlay` draws on top, such as
 * the back and save buttons.
 */
export function PhotoGallery({ photos, title, overlay, height = 280 }: { photos: Photo[]; title: string; overlay?: ReactNode; height?: number }) {
  const ordered = [...photos].sort((a, b) => a.sort_order - b.sort_order);
  const [viewer, setViewer] = useState<number | null>(null);
  const theme = useTheme();

  if (ordered.length === 0) {
    return (
      <View style={[styles.frame, { height, backgroundColor: theme.backgroundElement }]}>
        <View style={styles.center}>
          <Icon name="photo" size={28} color="textSecondary" />
          <ThemedText type="small" themeColor="textSecondary">No photos yet</ThemedText>
        </View>
        {overlay}
      </View>
    );
  }

  return (
    <>
      <Pager photos={ordered} title={title} height={height} onOpen={setViewer} overlay={overlay} />
      <Modal visible={viewer !== null} animationType="fade" onRequestClose={() => setViewer(null)} statusBarTranslucent>
        {viewer !== null ? <FullScreen key={viewer} photos={ordered} title={title} start={viewer} onClose={() => setViewer(null)} /> : null}
      </Modal>
    </>
  );
}

function Pager({ photos, title, height, onOpen, overlay, start = 0, fill }: {
  photos: Photo[]; title: string; height?: number; onOpen?: (index: number) => void; overlay?: ReactNode; start?: number;
  /** Fill the parent and letterbox photos, for the full-screen viewer. */
  fill?: boolean;
}) {
  const scroller = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(start);
  const [reached, setReached] = useState(start);
  const indexRef = useRef(start);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  const show = (next: number, animated = true) => {
    const clamped = Math.max(0, Math.min(photos.length - 1, next));
    indexRef.current = clamped;
    setIndex(clamped);
    setReached((value) => Math.max(value, clamped));
    scroller.current?.scrollTo({ x: clamped * width, animated });
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const current = Math.round(event.nativeEvent.contentOffset.x / width);
    if (current !== index && current >= 0 && current < photos.length) {
      indexRef.current = current;
      setIndex(current);
      setReached((value) => Math.max(value, current));
    }
  };

  return (
    <View style={[styles.frame, fill ? styles.fill : { height }]}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        setWidth(next);
        if (next > 0) {
          requestAnimationFrame(() => scroller.current?.scrollTo({ x: indexRef.current * next, animated: false }));
        }
      }}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        accessibilityLabel={`Photos of ${title}`}>
        {photos.map((photo, i) => (
          <Pressable key={photo.id} style={{ width, height: '100%' }} disabled={!onOpen} onPress={() => onOpen?.(i)}
            accessibilityRole={onOpen ? 'imagebutton' : 'image'} accessibilityHint={onOpen ? 'Opens the photo full screen' : undefined}
            accessibilityLabel={`Photo ${i + 1} of ${photos.length} of ${title}`}>
            <GalleryPhoto id={i <= reached + 1 ? photo.id : undefined} fit={fill ? 'contain' : 'cover'} />
          </Pressable>
        ))}
      </ScrollView>
      {photos.length > 1 && (
        <>
          <View style={styles.counter} pointerEvents="none">
            <ThemedText type="caption" style={styles.counterText} accessibilityLiveRegion="polite">
              {index + 1} / {photos.length}
            </ThemedText>
          </View>
          {index > 0 && <View style={[styles.arrow, styles.left]}><IconButton icon="back" label="Previous photo" tone="overlay" onPress={() => show(index - 1)} /></View>}
          {index < photos.length - 1 && <View style={[styles.arrow, styles.right]}><IconButton icon="forward" label="Next photo" tone="overlay" onPress={() => show(index + 1)} /></View>}
        </>
      )}
      {overlay}
    </View>
  );
}

function FullScreen({ photos, title, start, onClose }: { photos: Photo[]; title: string; start: number; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.viewer}>
      <Pager photos={photos} title={title} start={start} fill />
      <View style={[styles.close, { top: insets.top + Spacing.two }]}>
        <IconButton icon="close" label="Close photos" tone="overlay" onPress={onClose} />
      </View>
    </View>
  );
}

function GalleryPhoto({ id, fit }: { id: string | undefined; fit: 'cover' | 'contain' }) {
  const { url, failed } = usePhotoUrl(id);
  const theme = useTheme();
  if (url && id) {
    return (
      <Image
        source={{ uri: url, cacheKey: `listing-photo-${id}` }}
        style={StyleSheet.absoluteFill}
        contentFit={fit}
        cachePolicy="memory-disk"
        transition={200}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: fit === 'contain' ? '#000' : theme.backgroundElement }]}>
      {failed ? <ThemedText type="small" themeColor="textSecondary">Photo unavailable</ThemedText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden' },
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  counter: {
    position: 'absolute', bottom: Spacing.two, right: Spacing.two, backgroundColor: 'rgba(14,17,22,0.6)',
    paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 999,
  },
  counterText: { color: '#ffffff', fontWeight: 600 },
  arrow: { position: 'absolute', top: '50%', marginTop: -20 },
  left: { left: Spacing.two },
  right: { right: Spacing.two },
  viewer: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', left: Spacing.three },
});
