import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FilterChip } from '@/components/filter-chip';
import { Button, Notice, TextField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Sheet } from '@/components/ui/sheet';
import { Spacing } from '@/constants/theme';
import { useAmenities } from '@/hooks/use-amenities';
import type { PropertyType } from '@/services/contracts';
import { propertyTypeLabel } from '@/services/listing-format';
import { activeFilterCount, KEYWORD_MAX, priceRangeLabel, type SearchErrors, type SearchForm } from '@/services/listing-search';

const TYPES: PropertyType[] = ['bedspace', 'room', 'apartment'];

/**
 * Keyword search plus type, price and amenity filters for Browse (FR12). Filters live in a sheet so the feed
 * stays in view on 360px phones (NFR2); the ones in use show as chips that remove themselves when tapped.
 */
export function SearchPanel({ form, errors, priceRangeActive, onChange, onClear }: {
  form: SearchForm;
  errors: SearchErrors;
  /** True once a valid price range is applied, so hidden-price listings are being left out. */
  priceRangeActive: boolean;
  onChange: (patch: Partial<SearchForm>) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(form);
  const price = priceRangeLabel(form);
  const toggleAmenity = (name: string) =>
    onChange({ amenities: form.amenities.includes(name) ? form.amenities.filter((a) => a !== name) : [...form.amenities, name] });

  return (
    <View style={styles.panel}>
      <TextField label="Search listings" hideLabel icon="search" value={form.q} onChangeText={(q) => onChange({ q })} error={errors.q}
        placeholder="Street, barangay or title" returnKeyType="search" autoCorrect={false} autoCapitalize="none"
        maxLength={KEYWORD_MAX} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        <FilterChip role="button" icon="filters" label={count ? `Filters · ${count}` : 'Filters'} selected={false}
          accessibilityLabel={count ? `Filters, ${count} on` : 'Filters'} onPress={() => setOpen(true)} />
        {form.type ? <FilterChip removable selected label={propertyTypeLabel(form.type)} onPress={() => onChange({ type: null })} /> : null}
        {price ? <FilterChip removable selected label={price} onPress={() => onChange({ minPrice: '', maxPrice: '' })} /> : null}
        {form.amenities.map((name) => <FilterChip key={name} removable selected label={name} onPress={() => toggleAmenity(name)} />)}
        {count > 1 ? (
          <Pressable accessibilityRole="button" onPress={onClear} style={styles.clear} hitSlop={8}>
            <ThemedText type="linkPrimary">Clear all</ThemedText>
          </Pressable>
        ) : null}
      </ScrollView>

      {(errors.minPrice || errors.maxPrice) && !open ? (
        <Notice tone="error">{errors.minPrice ?? errors.maxPrice}</Notice>
      ) : null}
      {priceRangeActive && (
        <Notice tone="info">Listings that don’t show a price are left out while a price range is set.</Notice>
      )}

      <Sheet visible={open} title="Filters" onClose={() => setOpen(false)}
        footer={(
          <>
            <View style={styles.flex}><Button variant="secondary" label="Clear all" onPress={onClear} disabled={!count} /></View>
            <View style={styles.flex}><Button label="Show places" onPress={() => setOpen(false)} /></View>
          </>
        )}>
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Property type">
          <ThemedText type="smallBold">Property type</ThemedText>
          <View style={styles.chips}>
            <FilterChip role="radio" label="Any" selected={form.type === null} onPress={() => onChange({ type: null })} />
            {TYPES.map((type) => (
              <FilterChip key={type} role="radio" label={propertyTypeLabel(type)} selected={form.type === type}
                onPress={() => onChange({ type })} />
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <ThemedText type="smallBold">Price, ₱</ThemedText>
          <View style={styles.prices}>
            <View style={styles.flex}>
              <TextField label="Minimum" value={form.minPrice} onChangeText={(minPrice) => onChange({ minPrice })}
                error={errors.minPrice} placeholder="0" keyboardType="decimal-pad" inputMode="decimal" maxLength={12} />
            </View>
            <View style={styles.flex}>
              <TextField label="Maximum" value={form.maxPrice} onChangeText={(maxPrice) => onChange({ maxPrice })}
                error={errors.maxPrice} placeholder="Any" keyboardType="decimal-pad" inputMode="decimal" maxLength={12} />
            </View>
          </View>
          <ThemedText type="caption" themeColor="textSecondary">Compares the listed amount, per month or per semester.</ThemedText>
        </View>

        <AmenityFilter selected={form.amenities} onToggle={toggleAmenity} />
      </Sheet>
    </View>
  );
}

function AmenityFilter({ selected, onToggle }: { selected: string[]; onToggle: (name: string) => void }) {
  const { names, status, retry } = useAmenities();
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">Amenities</ThemedText>
      {status === 'loading' && <ThemedText type="small" themeColor="textSecondary">Loading amenities…</ThemedText>}
      {status === 'error' && (
        <View style={styles.chips}>
          <ThemedText type="small" themeColor="textSecondary">Couldn’t load amenities.</ThemedText>
          <Button compact variant="ghost" label="Try again" onPress={retry} />
        </View>
      )}
      {status === 'ready' && (
        <View style={styles.chips}>
          {names.map((name) => <FilterChip key={name} label={name} selected={selected.includes(name)} onPress={() => onToggle(name)} />)}
        </View>
      )}
      {selected.length > 1 && (
        <ThemedText type="caption" themeColor="textSecondary">Shows listings that have all selected amenities.</ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: Spacing.two },
  flex: { flex: 1, minWidth: 0 },
  chipRow: { gap: Spacing.two, alignItems: 'center', paddingVertical: Spacing.one },
  clear: { minHeight: 36, justifyContent: 'center', paddingHorizontal: Spacing.one },
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  prices: { flexDirection: 'row', gap: Spacing.three },
});
