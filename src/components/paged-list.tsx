import { useCallback, useState, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Platform, RefreshControl, StyleSheet, View, type FlatListProps } from 'react-native';

import { Button, Notice } from '@/components/form';
import { PageTitle } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SiteFooter } from '@/components/ui/brand';
import { EmptyState } from '@/components/ui/parts';
import type { IconName } from '@/components/ui/icon';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import type { usePagedFeed } from '@/hooks/use-listing-feed';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { useTheme } from '@/hooks/use-theme';
import { useWindowWidth } from '@/hooks/use-window-width';
import { countLabel, feedFailure, mergeVisibleIds, shouldLoadDeferredRow } from '@/services/listing-feed';

const TWO_COLUMN_WIDTH = 720;
const THREE_COLUMN_WIDTH = 1080;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 1 };

type Feed<T extends { id: string }> = ReturnType<typeof usePagedFeed<T>>;

/**
 * Tab screen showing a paged backend list, with loading, empty, error, load-more and pull-to-refresh states.
 * `noun` is `[singular, plural]`, e.g. `['listing', 'listings']`, used in status text.
 */
export function PagedList<T extends { id: string }>({
  pageTitle, feed, header, renderItem, noun, empty, grid, deferOffscreenContent, placeholder, overlay, hero, width: maxWidth = MaxContentWidth,
  canvas,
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
  /** A full-width banner on the primary tint, above the header, such as the Browse hero. It runs up to the page's top edge. */
  hero?: ReactNode;
  /** Content width cap; wide grids use `WideContentWidth`. */
  width?: number;
  /** A soft grey backdrop so white cards stand out. */
  canvas?: boolean;
}) {
  const theme = useTheme();
  const chrome = useChromeInsets();
  const width = useWindowWidth();
  const columns = !grid ? 1 : width >= THREE_COLUMN_WIDTH && maxWidth > MaxContentWidth ? 3 : width >= TWO_COLUMN_WIDTH ? 2 : 1;
  // Fixed widths keep a lone last card the same size as its row neighbours.
  const cardWidth = (Math.min(width, maxWidth) - Spacing.three * (columns + 1)) / columns;
  const siteFooter = Platform.OS === 'web';
  const capped = { maxWidth };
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
    <ThemedView style={[styles.screen, { paddingTop: chrome.top }, canvas && { backgroundColor: theme.canvas },
      // The space above the list continues the hero, so no strip of page background shows over it.
      hero ? { backgroundColor: theme.tint } : null]}>
      <PageTitle title={pageTitle} />
      <FlatList
        key={columns}
        data={feed.items}
        extraData={deferOffscreenContent ? seenRows : undefined}
        numColumns={columns}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <View style={columns > 1 ? { width: cardWidth } : [styles.full, styles.capped, capped]}>
            {renderItem(item, shouldLoadDeferredRow(item.id, index, columns, seenRows, Boolean(deferOffscreenContent)))}
          </View>
        )}
        viewabilityConfig={deferOffscreenContent ? VIEWABILITY_CONFIG : undefined}
        onViewableItemsChanged={deferOffscreenContent ? onViewableItemsChanged : undefined}
        columnWrapperStyle={columns > 1 ? [styles.row, styles.capped, capped] : undefined}
        style={[styles.list, hero ? { backgroundColor: theme.background } : null]}
        contentContainerStyle={[styles.content, { paddingTop: hero ? 0 : chrome.gap, paddingBottom: siteFooter ? 0 : chrome.bottom + Spacing.five }]}
        ListHeaderComponent={
          <View style={styles.headerWrap}>
            {hero}
            <View style={[styles.header, styles.capped, capped]}>
              {header}
              {failure === 'refresh' && (
                // A failed refresh leaves older records on screen; say so next to the header.
                <Notice tone="error" title={`Couldn’t refresh ${plural}`}>
                  <ThemedText type="small">{feed.error} What’s shown below may be out of date.</ThemedText>
                  <View style={styles.inline}><Button compact variant="secondary" label="Try again" onPress={feed.retry} /></View>
                </Notice>
              )}
            </View>
          </View>
        }
        ListEmptyComponent={
          firstLoad ? (
            <View style={[styles.capped, capped]}>{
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
              <View style={[styles.placeholder, columns > 1 && styles.row]} accessibilityLabel={`Loading ${plural}`} accessibilityLiveRegion="polite">
                {columns > 1
                  ? Array.from({ length: columns }, (_, column) => <View key={column} style={[styles.placeholder, { width: cardWidth }]}>{placeholder}</View>)
                  : placeholder}
              </View>
            ) : (
              <View style={styles.message} accessibilityLiveRegion="polite">
                <ActivityIndicator accessibilityLabel={`Loading ${plural}`} />
              </View>
            )
            }</View>
          ) : undefined
        }
        ListFooterComponentStyle={styles.footerCell}
        ListFooterComponent={
          <>
            {firstLoad ? null : (
              <View style={[styles.footer, styles.capped, capped]} accessibilityLiveRegion="polite">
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
            )}
            {siteFooter ? <View style={styles.siteFooter}><SiteFooter bottomInset={chrome.bottom} /></View> : null}
          </>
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
  content: { flexGrow: 1, width: '100%', gap: Spacing.three },
  capped: { width: '100%', alignSelf: 'center', paddingHorizontal: Spacing.three },
  headerWrap: { gap: Spacing.three, marginBottom: Spacing.one },
  header: { gap: Spacing.three },
  row: { flexDirection: 'row', gap: Spacing.three },
  full: { width: '100%' },
  footer: { alignItems: 'center', paddingVertical: Spacing.three, minHeight: 48, gap: Spacing.two },
  // On a short list the footer cell takes the leftover height and keeps the site footer at the bottom.
  footerCell: { flexGrow: 1 },
  siteFooter: { marginTop: 'auto' },
  message: { alignItems: 'center', paddingVertical: Spacing.five },
  placeholder: { gap: Spacing.three },
  inline: { alignSelf: 'flex-start' },
});
