/**
 * Design tokens for the app (UI overhaul). Every colour a component uses comes from here, in light and
 * dark. Pairs used for text pass WCAG AA (4.5:1): primary text on `primary`, `primary` links on
 * `background`, status text on its status colour, and `textSecondary` on `backgroundElement`.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#0E1116',
    background: '#FFFFFF',
    /** Cards, inputs and other raised surfaces. */
    backgroundElement: '#F4F5F7',
    /** Pressed and selected surfaces; also hairline borders. */
    backgroundSelected: '#E3E5E9',
    textSecondary: '#5B616B',
    border: '#E3E5E9',
    primary: '#1A6DDB',
    onPrimary: '#FFFFFF',
    /** A light wash of the primary colour for selected options and info notices. */
    tint: '#EAF2FD',
    danger: '#B42318',
    success: '#067647',
    warning: '#B54708',
    /** Text on a danger, success or warning fill. */
    onStatus: '#FFFFFF',
    scrim: 'rgba(14, 17, 22, 0.5)',
    saved: '#D92D20',
  },
  dark: {
    text: '#F3F4F6',
    background: '#0E1116',
    backgroundElement: '#1A1D23',
    backgroundSelected: '#2A2E36',
    textSecondary: '#A3A9B3',
    border: '#2A2E36',
    primary: '#4C9AFF',
    onPrimary: '#0E1116',
    tint: '#16243A',
    danger: '#F97066',
    success: '#47CD89',
    warning: '#FDB022',
    onStatus: '#0E1116',
    scrim: 'rgba(0, 0, 0, 0.6)',
    saved: '#FF8A80',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Palette = { [K in ThemeColor]: string };

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

/** 4 pt spacing scale. */
export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = { sm: 8, md: 10, lg: 12, sheet: 20, pill: 999 } as const;

/** Minimum touch target (NFR2, NFR11). */
export const TouchTarget = 44;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
/** Forms and single-column pages read best narrower than lists. */
export const FormWidth = 560;
