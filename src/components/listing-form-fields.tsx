import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';

import { ExternalLink } from '@/components/external-link';
import { FilterChip } from '@/components/filter-chip';
import { Choice, ERROR_COLOR, TextField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAmenities } from '@/hooks/use-amenities';
import type { PropertyType } from '@/services/contracts';
import { LIMITS, parseCoordinates, type ListingErrors, type ListingForm } from '@/services/listing-form';
import { mapUrl } from '@/services/listing-format';

const TYPES: { value: PropertyType; label: string; description: string }[] = [
  { value: 'bedspace', label: 'Bedspace', description: 'A bed in a shared room.' },
  { value: 'room', label: 'Room', description: 'A private room in a shared house.' },
  { value: 'apartment', label: 'Apartment', description: 'A whole unit.' },
];

/**
 * The listing details an owner fills in: about the place, location, and price and availability (FR9, FR10).
 * Photos are handled by the screen that uses this, because creating and editing treat them differently.
 */
export function ListingFormFields({ form, errors, busy, onChange, onToggleCoordinatesConfirmed }: {
  form: ListingForm;
  errors: ListingErrors;
  busy: boolean;
  onChange: <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => void;
  onToggleCoordinatesConfirmed: () => void;
}) {
  const point = parseCoordinates(form.coordinates);
  const map = point ? mapUrl(point) : null;
  return (
    <>
      <Section title="About the place">
        <TextField label="Title" value={form.title} onChangeText={(v) => onChange('title', v)} error={errors.title}
          placeholder="e.g. Quiet room near the UPV gate" maxLength={LIMITS.title} editable={!busy} />
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Property type">
          <ThemedText type="smallBold">Property type</ThemedText>
          {TYPES.map((type) => (
            <Choice key={type.value} label={type.label} description={type.description} selected={form.type === type.value}
              onPress={() => !busy && onChange('type', type.value)} />
          ))}
          <FieldError message={errors.type} />
        </View>
        <TextField label="Description" value={form.description} onChangeText={(v) => onChange('description', v)} error={errors.description}
          optional multiline maxLength={LIMITS.description} editable={!busy} />
        <TextField label="House rules" value={form.houseRules} onChangeText={(v) => onChange('houseRules', v)} error={errors.houseRules}
          optional multiline maxLength={LIMITS.houseRules} placeholder="e.g. Curfew at 10 PM, no pets" editable={!busy} />
        <Amenities selected={form.amenityIds} disabled={busy}
          onToggle={(id) => onChange('amenityIds', form.amenityIds.includes(id) ? form.amenityIds.filter((a) => a !== id) : [...form.amenityIds, id])} />
      </Section>

      <Section title="Location">
        <TextField label="Address" value={form.address} onChangeText={(v) => onChange('address', v)} error={errors.address}
          autoComplete="street-address" maxLength={LIMITS.address} editable={!busy} />
        <TextField label="Area" value={form.area} onChangeText={(v) => onChange('area', v)} error={errors.area} optional
          hint="A general area shown on listing cards, e.g. Sapa, Miagao." maxLength={LIMITS.area} editable={!busy} />
        <TextField label="Map coordinates" value={form.coordinates} onChangeText={(v) => onChange('coordinates', v)} error={errors.coordinates}
          hint="In a map app, press and hold the place, then copy its latitude and longitude." placeholder="10.643500, 122.228500"
          autoCapitalize="none" autoCorrect={false} keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} editable={!busy} />
        {map && (
          <View style={styles.group}>
            <ExternalLink href={map}><ThemedText type="linkPrimary">Check this pin on the map ↗</ThemedText></ExternalLink>
            <FilterChip label="The map pin shows my property" selected={form.coordinatesConfirmed} onPress={() => !busy && onToggleCoordinatesConfirmed()} />
            <FieldError message={errors.coordinatesConfirmed} />
          </View>
        )}
      </Section>

      <Section title="Price and availability">
        <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Price visibility">
          <ThemedText type="smallBold">Price visibility</ThemedText>
          <Choice label="Hide the price" description="Students see “Contact owner for price”." selected={!form.priceVisible}
            onPress={() => !busy && onChange('priceVisible', false)} />
          <Choice label="Show the price" description="Everyone browsing sees the amount." selected={form.priceVisible}
            onPress={() => !busy && onChange('priceVisible', true)} />
        </View>
        <TextField label="Price (₱)" value={form.price} onChangeText={(v) => onChange('price', v)} error={errors.price}
          optional={!form.priceVisible} hint={form.priceVisible ? undefined : 'Optional. Kept private while the price is hidden.'}
          placeholder="e.g. 2,500" keyboardType="decimal-pad" editable={!busy} />
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Price period">
          <FilterChip role="radio" label="Per month" selected={form.pricePeriod === 'monthly'} onPress={() => !busy && onChange('pricePeriod', 'monthly')} />
          <FilterChip role="radio" label="Per semester" selected={form.pricePeriod === 'semester'} onPress={() => !busy && onChange('pricePeriod', 'semester')} />
        </View>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Availability">
          <FilterChip role="radio" label="Available" selected={form.availability === 'available'} onPress={() => !busy && onChange('availability', 'available')} />
          <FilterChip role="radio" label="Full" selected={form.availability === 'full'} onPress={() => !busy && onChange('availability', 'full')} />
        </View>
        <TextField label="Open slots" value={form.slots} onChangeText={(v) => onChange('slots', v)} error={errors.slots} optional
          keyboardType="number-pad" maxLength={3} editable={!busy} />
      </Section>
    </>
  );
}

function Amenities({ selected, onToggle, disabled }: { selected: string[]; onToggle: (id: string) => void; disabled: boolean }) {
  const { rows, status, retry } = useAmenities();
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">Amenities <ThemedText type="small" themeColor="textSecondary">(optional)</ThemedText></ThemedText>
      {status === 'loading' && <ThemedText type="small" themeColor="textSecondary">Loading amenities…</ThemedText>}
      {status === 'error' && (
        <View style={styles.chips}>
          <ThemedText type="small" themeColor="textSecondary">Couldn’t load amenities.</ThemedText>
          <Pressable accessibilityRole="button" onPress={retry} style={styles.link}><ThemedText type="linkPrimary">Try again</ThemedText></Pressable>
        </View>
      )}
      {status === 'ready' && (
        <View style={styles.chips}>
          {rows.map((row) => <FilterChip key={row.id} label={row.name} selected={selected.includes(row.id)} onPress={() => !disabled && onToggle(row.id)} />)}
        </View>
      )}
    </View>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <ThemedText type="small" style={{ color: ERROR_COLOR }} accessibilityLiveRegion="polite">{message}</ThemedText> : null;
}

/** A titled block of fields. Shared with the screens that add their own sections (photos, actions). */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="smallBold" themeColor="textSecondary" accessibilityRole="header">{title.toUpperCase()}</ThemedText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
