import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { StyleProp, ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import type { ThemeColor } from '@/constants/theme';

type SymbolName = Extract<SymbolViewProps['name'], object>;

/**
 * One icon set for every platform: SF Symbols on iOS, Material Symbols on Android and web (expo-symbols).
 * Names are semantic so screens never pick platform names themselves.
 */
const ICONS = {
  home: { ios: 'house', android: 'home', web: 'home' },
  saved: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
  // The Material Symbols font draws outlines only, so the saved state uses a heart with a check mark there.
  savedOn: { ios: 'heart.fill', android: 'heart_check', web: 'heart_check' },
  inquiries: { ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' },
  account: { ios: 'person.crop.circle', android: 'person', web: 'person' },
  listings: { ios: 'list.bullet.rectangle', android: 'home_work', web: 'home_work' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  filters: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  forward: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  phone: { ios: 'phone', android: 'call', web: 'call' },
  mail: { ios: 'envelope', android: 'mail', web: 'mail' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  success: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  error: { ios: 'exclamationmark.circle', android: 'error', web: 'error' },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  lock: { ios: 'lock', android: 'lock', web: 'lock' },
  pin: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  locate: { ios: 'location', android: 'my_location', web: 'my_location' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  photo: { ios: 'photo.on.rectangle', android: 'add_photo_alternate', web: 'add_photo_alternate' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  calendar: { ios: 'calendar', android: 'event', web: 'event' },
  archive: { ios: 'archivebox', android: 'archive', web: 'archive' },
  delete: { ios: 'trash', android: 'delete', web: 'delete' },
  up: { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' },
  down: { ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  map: { ios: 'map', android: 'map', web: 'map' },
  view: { ios: 'eye', android: 'visibility', web: 'visibility' },
} satisfies Record<string, SymbolName>;

export type IconName = keyof typeof ICONS;

/** A decorative icon; give the control around it the accessible label. */
export function Icon({ name, size = 20, color = 'text', tint, style }: {
  name: IconName;
  size?: number;
  color?: ThemeColor;
  /** A literal colour, for icons drawn on photos. */
  tint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <SymbolView
      name={ICONS[name] as SymbolName}
      size={size}
      tintColor={tint ?? theme[color]}
      type="monochrome"
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
