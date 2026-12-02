import { useCallback, useState, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, View, type FlatListProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Notice } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import type { usePagedFeed } from '@/hooks/use-listing-feed';
import { useTheme } from '@/hooks/use-theme';
import { useWindowWidth } from '@/hooks/use-window-width';
import { feedFailure, mergeVisibleIds, shouldLoadDeferredRow } from '@/services/listing-feed';

const TWO_COLUMN_WIDTH = 720;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 1 };

type Feed<T extends { id: string }> = ReturnType<typeof usePagedFeed<T>>;

/**
 * Tab screen showing a paged backend list, with loading, empty, error, load-more and pull-to-refresh states.
 * `noun` is the plural used in status text, e.g. "listings".
 */
export function PagedList<T extends { id: string }>({ feed, header, renderItem, noun, empty, grid, deferOffscreenContent }: {
  feed: Feed<T>;
  header: ReactNode;
  renderItem: (item: T, loadDeferredContent: boolean) => ReactElement;
  noun: string;
  empty: { title: string; body: string; action?: { label: string; onPress: () => void } };
  /** Lay items out in two columns on wide screens. */
  grid?: boolean;
  /** Let rows start optional work when they first enter the viewport. */
  deferOffscreenContent?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const width = useWindowWidth();
  const columns = grid && width >= TWO_COLUMN_WIDTH ? 2 : 1;
  // Fixed widths keep a lone last card the same size as its row neighbours.
  const cardWidth = (Math.min(width, MaxContentWidth) - Spacing.three * (columns + 1)) / columns;
  const firstLoad = feed.items.length === 0;
  const revalidating = feed.status === 'revalidating';
  const showingResults = feed.status === 'ready' || revalidating;
  const failure = feedFailure(feed);
  const [seenRows, setSeenRows] = useState<ReadonlySet<string>>(() => new Set<string>());
  const onViewableItemsChanged = useCallback<NonNullable<FlatListProps<T>['onViewableItemsChanged']>>(({ viewableItems }) => {
    setSeenRows((current) => mergeVisibleIds(current, viewableItems));
  }, []);

  return (
    <ThemedView style={styles.screen}>
      <FlatList
        key={columns}
        data={feed.items}
        extraData={deferOffscreenContent ? seenRows : undefined}
        numColumns={columns}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <View style={columns > 1 ? { width: cardWidth } : styles.full}>
            {renderItem(item, shouldLoadDeferredRow(item.id, index, columns, seenRows, Boolean(deferOffscreenContent)))}
          </View>
        )}
        viewabilityConfig={deferOffscreenContent ? VIEWABILITY_CONFIG : undefined}
        onViewableItemsChanged={deferOffscreenContent ? onViewableItemsChanged : undefined}
        columnWrapperStyle={columns > 1 ? styles.row : undefined}
        style={styles.list}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Platform.OS === 'web' ? Spacing.six + Spacing.three : insets.top + Spacing.three,
            paddingBottom: insets.bottom + BottomTabInset + Spacing.four,
          },
        ]}
        ListHeaderComponent={
          <View style={styles.header}>
            {header}
            {failure === 'refresh' && (
              // A failed refresh leaves older records on screen; say so next to the header's refresh control.
              <Notice tone="error">
                <ThemedText type="smallBold">Couldn’t refresh {noun}</ThemedText>
                <ThemedText type="small">{feed.error} What’s shown below may be out of date.</ThemedText>
                <ListButton label="Try again" onPress={feed.retry} />
              </Notice>
            )}
          </View>
        }
        ListEmptyComponent={
          firstLoad ? (
            <ListMessage
              busy={feed.status === 'loading' || feed.status === 'refreshing'}
              title={feed.status === 'error' ? `Couldn’t load ${noun}` : showingResults ? empty.title : `Loading ${noun}…`}
              body={feed.status === 'error' ? feed.error : showingResults ? empty.body : null}
              action={feed.status === 'error' ? { label: 'Try again', onPress: feed.retry } : showingResults ? empty.action : undefined}
            />
          ) : undefined
        }
        ListFooterComponent={
          firstLoad ? undefined : (
            <View style={styles.footer} accessibilityLiveRegion="polite">
              {feed.status === 'loading-more' && <ActivityIndicator accessibilityLabel={`Loading more ${noun}`} />}
              {failure === 'more' && (
                <ListMessage title={`Couldn’t load more ${noun}`} body={feed.error} action={{ label: 'Try again', onPress: feed.retry }} />
              )}
              {showingResults && feed.hasMore && <ListButton label="Load more" onPress={feed.loadMore} disabled={revalidating} />}
              {showingResults && !feed.hasMore && (
                <ThemedText type="small" themeColor="textSecondary">You’ve seen all {feed.items.length} {noun}.</ThemedText>
              )}
            </View>
          )
        }
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl refreshing={feed.status === 'refreshing'} onRefresh={feed.refresh} tintColor={theme.textSecondary} />
        }
      />
    </ThemedView>
  );
}

function ListMessage({ title, body, busy, action }: {
  title: string; body?: string | null; busy?: boolean; action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.message} accessibilityLiveRegion="polite">
      {busy && <ActivityIndicator />}
      <ThemedText type="smallBold">{title}</ThemedText>
      {body ? <ThemedText type="small" themeColor="textSecondary" style={styles.center}>{body}</ThemedText> : null}
      {action && <ListButton label={action.label} onPress={action.onPress} />}
    </View>
  );
}

function ListButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <ThemedView type="backgroundSelected" style={styles.buttonInner}>
        <ThemedText type="smallBold">{label}</ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { flex: 1 },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.three, gap: Spacing.three },
  header: { gap: Spacing.two, marginBottom: Spacing.two },
  row: { gap: Spacing.three },
  full: { width: '100%' },
  footer: { alignItems: 'center', paddingVertical: Spacing.three, minHeight: 48 },
  message: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five },
  center: { textAlign: 'center' },
  button: { minHeight: 44, borderRadius: Spacing.three, overflow: 'hidden' },
  buttonInner: { minHeight: 44, paddingHorizontal: Spacing.four, justifyContent: 'center', borderRadius: Spacing.three },
  pressed: { opacity: 0.7 },
});
