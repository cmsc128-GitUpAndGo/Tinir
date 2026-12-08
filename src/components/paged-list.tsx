import { useCallback, useState, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View, type FlatListProps } from 'react-native';

import { Button, Notice } from '@/components/form';
import { PageTitle } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { EmptyState } from '@/components/ui/parts';
import type { IconName } from '@/components/ui/icon';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import type { usePagedFeed } from '@/hooks/use-listing-feed';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { useTheme } from '@/hooks/use-theme';
import { useWindowWidth } from '@/hooks/use-window-width';
import { countLabel, feedFailure, mergeVisibleIds, shouldLoadDeferredRow } from '@/services/listing-feed';

const TWO_COLUMN_WIDTH = 720;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 1 };

type Feed<T extends { id: string }> = ReturnType<typeof usePagedFeed<T>>;

/**
 * Tab screen showing a paged backend list, with loading, empty, error, load-more and pull-to-refresh states.
 * `noun` is `[singular, plural]`, e.g. `['listing', 'listings']`, used in status text.
 */
export function PagedList<T extends { id: string }>({
  pageTitle, feed, header, renderItem, noun, empty, grid, deferOffscreenContent, placeholder, overlay,
}: {
  pageTitle: string;
  feed: Feed<T>;
  header: ReactNode;
  renderItem: (item: T, loadDeferredContent: boolean) => ReactElement;
  noun: [string, string];
  empty: { icon: IconName; title: string; body: string; action?: { label: string; onPress: () => void } };
  /** Lay items out in two columns on wide screens. */
  grid?: boolean;
  /** Let rows start optional work when they first enter the viewport. */
  deferOffscreenContent?: boolean;
  /** Shown in place of rows during the first load, such as skeleton cards. */
  placeholder?: ReactNode;
  /** Drawn over the list, such as a toast. */
  overlay?: ReactNode;
}) {
  const theme = useTheme();
  const chrome = useChromeInsets();
  const width = useWindowWidth();
  const columns = grid && width >= TWO_COLUMN_WIDTH ? 2 : 1;
  // Fixed widths keep a lone last card the same size as its row neighbours.
  const cardWidth = (Math.min(width, MaxContentWidth) - Spacing.three * (columns + 1)) / columns;
  const firstLoad = feed.items.length === 0;
  const revalidating = feed.status === 'revalidating';
  const showingResults = feed.status === 'ready' || revalidating;
  const failure = feedFailure(feed);
  const plural = noun[1];
  const [seenRows, setSeenRows] = useState<ReadonlySet<string>>(() => new Set<string>());
  const onViewableItemsChanged = useCallback<NonNullable<FlatListProps<T>['onViewableItemsChanged']>>(({ viewableItems }) => {
    setSeenRows((current) => mergeVisibleIds(current, viewableItems));
  }, []);

  return (
    <ThemedView style={[styles.screen, { paddingTop: chrome.top }]}>
      <PageTitle title={pageTitle} />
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
        contentContainerStyle={[styles.content, { paddingBottom: chrome.bottom + Spacing.five }]}
        ListHeaderComponent={
          <View style={styles.header}>
            {header}
            {failure === 'refresh' && (
              // A failed refresh leaves older records on screen; say so next to the header.
              <Notice tone="error" title={`Couldn’t refresh ${plural}`}>
                <ThemedText type="small">{feed.error} What’s shown below may be out of date.</ThemedText>
                <View style={styles.inline}><Button compact variant="secondary" label="Try again" onPress={feed.retry} /></View>
              </Notice>
            )}
          </View>
        }
        ListEmptyComponent={
          firstLoad ? (
            feed.status === 'error' ? (
              <EmptyState icon="error" title={`Couldn’t load ${plural}`} body={feed.error ?? undefined}>
                <Button variant="secondary" label="Try again" onPress={feed.retry} />
              </EmptyState>
            ) : showingResults ? (
              feed.hasMore ? (
                <EmptyState icon={empty.icon} title={`No ${plural} shown yet`}
                  body={`None of the loaded ${plural} match this view yet. Load more to check the next page.`}>
                  <Button variant="secondary" label="Load more" onPress={feed.loadMore} disabled={revalidating} />
                </EmptyState>
              ) : (
                <EmptyState icon={empty.icon} title={empty.title} body={empty.body}>
                  {empty.action ? <Button label={empty.action.label} onPress={empty.action.onPress} /> : null}
                </EmptyState>
              )
            ) : placeholder ? (
              <View style={styles.placeholder} accessibilityLabel={`Loading ${plural}`} accessibilityLiveRegion="polite">{placeholder}</View>
            ) : (
              <View style={styles.message} accessibilityLiveRegion="polite">
                <ActivityIndicator accessibilityLabel={`Loading ${plural}`} />
              </View>
            )
          ) : undefined
        }
        ListFooterComponent={
          firstLoad ? undefined : (
            <View style={styles.footer} accessibilityLiveRegion="polite">
              {feed.status === 'loading-more' && <ActivityIndicator accessibilityLabel={`Loading more ${plural}`} />}
              {failure === 'more' && (
                <Notice tone="error" title={`Couldn’t load more ${plural}`}>
                  <ThemedText type="small">{feed.error}</ThemedText>
                  <View style={styles.inline}><Button compact variant="secondary" label="Try again" onPress={feed.retry} /></View>
                </Notice>
              )}
              {showingResults && feed.hasMore && <Button variant="secondary" label="Load more" onPress={feed.loadMore} disabled={revalidating} />}
              {showingResults && !feed.hasMore && (
                <ThemedText type="caption" themeColor="textSecondary">That’s all {countLabel(feed.items.length, noun)}.</ThemedText>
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
      {overlay}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { flex: 1 },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.three, paddingTop: Spacing.two, gap: Spacing.three },
  header: { gap: Spacing.three, marginBottom: Spacing.one },
  row: { gap: Spacing.three },
  full: { width: '100%' },
  footer: { alignItems: 'center', paddingVertical: Spacing.three, minHeight: 48, gap: Spacing.two },
  message: { alignItems: 'center', paddingVertical: Spacing.five },
  placeholder: { gap: Spacing.three },
  inline: { alignSelf: 'flex-start' },
});
