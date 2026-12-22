/**
 * Design tokens for the app (UI overhaul). Every colour a component uses comes from here, in light and
 * dark. Pairs used for text pass WCAG AA (4.5:1): primary text on `primary`, `primary` links on
 * `background`, status text on its status colour, and `textSecondary` on `backgroundElement`.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#111A15',
    background: '#FFFFFF',
    /** Cards, inputs and other raised surfaces. */
    backgroundElement: '#F2F5F3',
    /** Pressed and selected surfaces; also hairline borders. */
    backgroundSelected: '#E1E8E3',
    textSecondary: '#53605A',
    border: '#D9E2DC',
    /** Tinir green, from the wireframes. */
    primary: '#0B5D33',
    onPrimary: '#FFFFFF',
    /** A light wash of the primary colour for selected options, hero panels and info notices. */
    tint: '#E4F4E7',
    /** Soft green fill for type pills and highlighted cards; `primary` text sits on it. */
    accent: '#C8E8CE',
    /** The page backdrop behind cards on dashboards and forms. */
    canvas: '#F4F6F4',
    /** The site footer and other deep brand surfaces. */
    brand: '#06462A',
    onBrand: '#FFFFFF',
    danger: '#B42318',
    success: '#17703F',
    warning: '#94590A',
    /** Text on a danger, success or warning fill. */
    onStatus: '#FFFFFF',
    scrim: 'rgba(10, 26, 17, 0.55)',
    saved: '#D92D20',
  },
  dark: {
    text: '#EEF3EF',
    background: '#0D1310',
    backgroundElement: '#17201B',
    backgroundSelected: '#243029',
    textSecondary: '#A3B1A8',
    border: '#26332B',
    primary: '#6ED39A',
    onPrimary: '#06210F',
    tint: '#132A1C',
    accent: '#1E4430',
    canvas: '#101814',
    brand: '#0A2E1B',
    onBrand: '#EEF3EF',
    danger: '#F97066',
    success: '#47CD89',
    warning: '#F5B544',
    onStatus: '#0D1310',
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

export const Radius = { sm: 8, md: 10, lg: 14, card: 18, sheet: 20, pill: 999 } as const;

/** Minimum touch target (NFR2, NFR11). */
export const TouchTarget = 44;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
/** Wide pages (Browse, listing details, the owner dashboard) on desktop web, matching the wireframes. */
export const WideContentWidth = 1160;
/** Forms and single-column pages read best narrower than lists. */
export const FormWidth = 560;
/** Adding and editing a listing: wide enough for the step labels to fit on one line, as in the wireframes. */
export const ListingFormWidth = 720;
