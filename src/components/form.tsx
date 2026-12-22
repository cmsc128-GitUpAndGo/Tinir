import { useId, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Platform, Pressable, StyleSheet, Switch, TextInput, View,
  type SwitchProps, type TextInputProps,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Colors, Radius, Spacing, TouchTarget } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type FieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  /** Adds a Show/Hide toggle for password fields. */
  secret?: boolean;
  /** An icon drawn inside the field, before the text. */
  icon?: IconName;
  /** Hides the visible label; it is still read out. */
  hideLabel?: boolean;
};

export function TextField({ label, error, hint, optional, secret, icon, hideLabel, ...input }: FieldProps) {
  const theme = useTheme();
  const labelId = useId();
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  const describedBy = error ?? hint;
  const border = error ? theme.danger : focused ? theme.primary : theme.border;
  return (
    <View style={styles.field}>
      {!hideLabel && (
        <ThemedText type="smallBold" nativeID={labelId}>
          {label}
          {optional ? <ThemedText type="small" themeColor="textSecondary"> (optional)</ThemedText> : null}
        </ThemedText>
      )}
      <View style={styles.inputRow}>
        {icon ? <View style={styles.leading} pointerEvents="none"><Icon name={icon} size={18} color="textSecondary" /></View> : null}
        <TextInput
          {...input}
          accessibilityLabel={label}
          accessibilityLabelledBy={hideLabel ? undefined : labelId}
          accessibilityHint={describedBy}
          aria-invalid={Boolean(error)}
          secureTextEntry={secret ? hidden : input.secureTextEntry}
          placeholderTextColor={theme.textSecondary}
          onFocus={(event) => { setFocused(true); input.onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); input.onBlur?.(event); }}
          style={[
            styles.input,
            icon && styles.withIcon,
            secret && styles.withToggle,
            input.multiline && styles.multiline,
            { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: border },
          ]}
        />
        {secret && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            onPress={() => setHidden((value) => !value)}
            style={styles.toggle}
            hitSlop={8}>
            <ThemedText type="linkPrimary">{hidden ? 'Show' : 'Hide'}</ThemedText>
          </Pressable>
        )}
      </View>
      {error ? (
        <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{error}</ThemedText>
      ) : hint ? (
        <ThemedText type="caption" themeColor="textSecondary">{hint}</ThemedText>
      ) : null}
    </View>
  );
}

/** One option of a radio group, drawn as a card. */
export function Choice({ label, description, selected, onPress, disabled }: {
  label: string; description: string; selected: boolean; onPress: () => void; disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
      accessibilityLabel={`${label}. ${description}`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        { backgroundColor: selected ? theme.tint : theme.background, borderColor: selected ? theme.primary : theme.border },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.radio, { borderColor: selected ? theme.primary : theme.textSecondary, borderWidth: selected ? 6 : 2 }]} />
      <View style={styles.choiceText}>
        <ThemedText type="smallBold">{label}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">{description}</ThemedText>
      </View>
    </Pressable>
  );
}

/** A labelled two-to-four-way switch, such as Per month / Per semester. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled }: {
  label: string; options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; disabled?: boolean;
}) {
  const theme = useTheme();
  const groupId = useId();
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold" nativeID={groupId}>{label}</ThemedText>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} accessibilityLabelledBy={groupId}
        style={[styles.segmented, { backgroundColor: theme.backgroundElement }]}>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: Boolean(disabled) }}
              disabled={disabled} onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.segment,
                on && { backgroundColor: theme.background, borderColor: theme.border },
                pressed && styles.pressed,
              ]}>
              <ThemedText type="smallBold" themeColor={on ? 'text' : 'textSecondary'}>{option.label}</ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Underlined tabs that switch what a list shows, such as Published / Unpublished. */
export function Tabs<T extends string>({ label, options, value, onChange }: {
  label: string; options: { value: T; label: string; count?: number }[]; value: T; onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.tabs, { borderBottomColor: theme.border }]}>
      {options.map((option) => {
        const on = option.value === value;
        const count = typeof option.count === 'number' ? ` (${option.count})` : '';
        return (
          <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={`${option.label}${count}`} onPress={() => onChange(option.value)}
            style={({ pressed }) => [styles.tab, { borderBottomColor: on ? theme.primary : 'transparent' }, pressed && styles.pressed]}>
            <ThemedText type="smallBold" themeColor={on ? 'text' : 'textSecondary'}>{option.label}{count}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const TOGGLE_SWITCH_WEB_PROPS = Platform.OS === 'web'
  ? ({ activeThumbColor: '#FFFFFF', tabIndex: -1, 'aria-hidden': true } as Partial<SwitchProps>)
  : undefined;

/** An on/off setting with its label and a short explanation, such as "Open for new tenants". */
export function ToggleRow({ label, description, value, onChange, disabled }: {
  label: string; description?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      accessibilityLabel={description ? `${label}. ${description}` : label} disabled={disabled} onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.toggleRow, { borderColor: theme.border }, pressed && styles.pressed]}>
      <View style={styles.choiceText}>
        <ThemedText type="smallBold">{label}</ThemedText>
        {description ? <ThemedText type="caption" themeColor="textSecondary">{description}</ThemedText> : null}
      </View>
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Switch value={value} disabled={disabled} accessible={false} importantForAccessibility="no-hide-descendants"
          trackColor={{ true: theme.success, false: theme.backgroundSelected }} thumbColor="#FFFFFF" {...TOGGLE_SWITCH_WEB_PROPS} />
      </View>
    </Pressable>
  );
}

/** A checkbox row with its label. */
export function Checkbox({ label, checked, onPress, disabled, error }: {
  label: string; checked: boolean; onPress: () => void; disabled?: boolean; error?: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled: Boolean(disabled) }} disabled={disabled}
        onPress={onPress} style={({ pressed }) => [styles.checkRow, pressed && styles.pressed]}>
        <View style={[styles.box, { borderColor: error ? theme.danger : checked ? theme.primary : theme.textSecondary, backgroundColor: checked ? theme.primary : 'transparent' }]}>
          {checked ? <Icon name="check" size={14} color="onPrimary" /> : null}
        </View>
        <ThemedText type="small" style={styles.flex}>{label}</ThemedText>
      </Pressable>
      {error ? <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{error}</ThemedText> : null}
    </View>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerSolid' | 'ghost';

export function Button({ label, onPress, busy, disabled, variant = 'primary', icon, compact, accessibilityLabel, accessibilityHint }: {
  label: string; onPress: () => void; busy?: boolean; disabled?: boolean; variant?: ButtonVariant; icon?: IconName;
  /** 40 px tall instead of 48, for headers and action bars. */
  compact?: boolean;
  accessibilityLabel?: string; accessibilityHint?: string;
}) {
  const theme = useTheme();
  const inactive = busy || disabled;
  const look = {
    primary: { bg: theme.primary, fg: 'onPrimary', border: theme.primary },
    secondary: { bg: theme.backgroundElement, fg: 'text', border: theme.border },
    danger: { bg: theme.background, fg: 'danger', border: theme.border },
    dangerSolid: { bg: theme.danger, fg: 'onStatus', border: theme.danger },
    ghost: { bg: 'transparent', fg: 'primary', border: 'transparent' },
  }[variant] as { bg: string; fg: 'onPrimary' | 'text' | 'danger' | 'onStatus' | 'primary'; border: string };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(busy) }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        { backgroundColor: look.bg, borderColor: look.border },
        (pressed || inactive) && styles.dimmed,
      ]}>
      {busy ? <ActivityIndicator color={theme[look.fg]} /> : icon ? <Icon name={icon} size={18} color={look.fg} /> : null}
      <ThemedText type="smallBold" themeColor={look.fg}>{label}</ThemedText>
    </Pressable>
  );
}

/**
 * A round icon-only button. `label` is what screen readers announce. On photos, `photo` is the wireframes' white
 * circle for a listing's own actions, and `overlay` is the dark one for moving between or removing photos.
 */
export function IconButton({ icon, label, onPress, tone = 'surface', size = 40, iconColor, disabled, selected }: {
  icon: IconName; label: string; onPress: () => void; tone?: 'surface' | 'overlay' | 'photo' | 'plain'; size?: number;
  iconColor?: string; disabled?: boolean; selected?: boolean;
}) {
  const theme = useTheme();
  const bg = tone === 'overlay' ? 'rgba(14,17,22,0.55)' : tone === 'photo' ? '#FFFFFF' : tone === 'surface' ? theme.backgroundElement : 'transparent';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(disabled), selected }}
      disabled={disabled} onPress={onPress} hitSlop={Math.max(0, (TouchTarget - size) / 2)}
      style={({ pressed }) => [styles.iconButton, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }, (pressed || disabled) && styles.dimmed]}>
      <Icon name={icon} size={Math.round(size * 0.5)} tint={iconColor ?? (tone === 'overlay' ? '#FFFFFF' : tone === 'photo' ? Colors.light.primary : theme.text)} />
    </Pressable>
  );
}

const NOTICE_ICON: Record<'info' | 'error' | 'success' | 'warning', IconName> = { info: 'info', error: 'error', success: 'success', warning: 'error' };

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'error' | 'success' | 'warning'; title?: string; children?: ReactNode }) {
  const theme = useTheme();
  const iconColor = tone === 'error' ? 'danger' : tone === 'success' ? 'success' : tone === 'warning' ? 'warning' : 'primary';
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion={tone === 'error' ? undefined : 'polite'}
      style={[styles.notice, { backgroundColor: tone === 'info' ? theme.tint : theme.backgroundElement }]}>
      <Icon name={NOTICE_ICON[tone]} size={18} color={iconColor} style={styles.noticeIcon} />
      <View style={styles.noticeBody}>
        {title ? <ThemedText type="smallBold">{title}</ThemedText> : null}
        {typeof children === 'string' ? <ThemedText type="small">{children}</ThemedText> : children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: Spacing.one },
  flex: { flex: 1 },
  inputRow: { justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.three, fontSize: 16 },
  withIcon: { paddingLeft: 44 },
  withToggle: { paddingRight: 64 },
  leading: { position: 'absolute', left: Spacing.three, zIndex: 1 },
  multiline: { minHeight: 120, paddingTop: Spacing.three, paddingBottom: Spacing.three, textAlignVertical: 'top' },
  toggle: { position: 'absolute', right: Spacing.three, minHeight: TouchTarget, justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: 1, minHeight: 64 },
  choiceText: { flex: 1, gap: Spacing.half },
  radio: { width: 20, height: 20, borderRadius: 10 },
  segmented: { flexDirection: 'row', padding: 3, borderRadius: Radius.md, gap: 3 },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm, borderWidth: 1, borderColor: 'transparent' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: TouchTarget, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: 1, minHeight: 64 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: TouchTarget },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  button: {
    minHeight: 48, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: Spacing.four, flexDirection: 'row',
    gap: Spacing.two, alignItems: 'center', justifyContent: 'center',
  },
  compact: { minHeight: 40, paddingHorizontal: Spacing.three },
  iconButton: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  dimmed: { opacity: 0.55 },
  notice: { flexDirection: 'row', gap: Spacing.two, borderRadius: Radius.md, padding: Spacing.three },
  noticeIcon: { marginTop: 1 },
  noticeBody: { flex: 1, gap: Spacing.one },
});
