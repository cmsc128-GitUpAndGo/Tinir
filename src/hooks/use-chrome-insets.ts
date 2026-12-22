import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomTabInset, Spacing } from '@/constants/theme';
import { useWindowWidth } from '@/hooks/use-window-width';

/** On web, at this width and up the tabs sit in a top bar with the Tinir name; below it they sit at the bottom. */
export const WEB_TOP_BAR_FROM = 768;
/** Height of the full-width web top bar from the wireframes. */
export const WEB_TOP_BAR_HEIGHT = 72;
/** Height of the web bottom tab bar, not counting the safe-area inset under it. */
export const WEB_BOTTOM_BAR_HEIGHT = 64;

/**
 * Space a screen leaves for the app chrome: the status bar and tab bar on native, and the web tab bar,
 * which is at the top on wide windows and at the bottom on phones (NFR2).
 */
export function useChromeInsets({ tabs = true }: { tabs?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const width = useWindowWidth();
  if (Platform.OS !== 'web') {
    return { top: insets.top, bottom: insets.bottom + (tabs ? BottomTabInset : 0), gap: Spacing.two };
  }
  const topBar = tabs && width >= WEB_TOP_BAR_FROM;
  return {
    top: topBar ? WEB_TOP_BAR_HEIGHT : insets.top + Spacing.three,
    bottom: insets.bottom + (tabs && !topBar ? WEB_BOTTOM_BAR_HEIGHT : 0) + Spacing.two,
    /** Space between the chrome and a page's first line; the web top bar has a border, so it needs more. */
    gap: topBar ? Spacing.four : Spacing.two,
  };
}
