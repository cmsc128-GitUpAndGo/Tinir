import * as Location from 'expo-location';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { FilterChip } from '@/components/filter-chip';
import { Button, Checkbox, Choice, Segmented, TextField, ToggleRow } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { useAmenities } from '@/hooks/use-amenities';
import type { PropertyType } from '@/services/contracts';
import { formatCoordinates, LIMITS, parseLocation, type ListingErrors, type ListingForm } from '@/services/listing-form';
import { mapUrl } from '@/services/listing-format';

const TYPES: { value: PropertyType; label: string; description: string }[] = [
  { value: 'bedspace', label: 'Bedspace', description: 'A bed in a shared room.' },
  { value: 'room', label: 'Room', description: 'A private room in a shared house.' },
  { value: 'apartment', label: 'Apartment', description: 'A whole unit.' },
];

export type FieldsProps = {
  form: ListingForm;
  errors: ListingErrors;
  set: <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => void;
  busy?: boolean;
};

/** Title, type, description, house rules and amenities (FR9). */
export function BasicsFields({ form, errors, set, busy }: FieldsProps) {
  return (
    <>
      <TextField label="Title" value={form.title} onChangeText={(v) => set('title', v)} error={errors.title}
        hint="Students see this first." placeholder="e.g. Quiet room near the UPV gate" maxLength={LIMITS.title} editable={!busy} />
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Property type">
        <ThemedText type="smallBold">Property type</ThemedText>
        {TYPES.map((type) => (
          <Choice key={type.value} label={type.label} description={type.description} selected={form.type === type.value}
            disabled={busy} onPress={() => set('type', type.value)} />
        ))}
        {errors.type ? <ThemedText type="caption" themeColor="danger">{errors.type}</ThemedText> : null}
      </View>
      <TextField label="Description" value={form.description} onChangeText={(v) => set('description', v)} error={errors.description}
        optional multiline maxLength={LIMITS.description} editable={!busy} placeholder="What’s the place like? What’s nearby?" />
      <TextField label="House rules" value={form.houseRules} onChangeText={(v) => set('houseRules', v)} error={errors.houseRules}
        optional multiline maxLength={LIMITS.houseRules} placeholder="e.g. Curfew at 10 PM, no pets" editable={!busy} />
      <Amenities selected={form.amenityIds} disabled={busy}
        onToggle={(id) => set('amenityIds', form.amenityIds.includes(id) ? form.amenityIds.filter((a) => a !== id) : [...form.amenityIds, id])} />
    </>
  );
}

/** Opens a web page: a new tab on web, the in-app browser on native. */
async function openExternal(url: string) {
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else await openBrowserAsync(url);
}

/**
 * Address, area and the map pin (FR9, FR14). The pin comes from pasted coordinates, a pasted map link, or the
 * device's location, and the owner checks it on a map before it counts.
 */
export function LocationFields({ form, errors, set, busy }: FieldsProps) {
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const point = parseLocation(form.coordinates);
  const map = point ? mapUrl(point) : null;

  const locate = async () => {
    setLocateError(null);
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocateError('Location access is off. Paste a Google Maps link instead.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({});
      set('coordinates', formatCoordinates(position.coords));
    } catch {
      setLocateError('Couldn’t get your location. Paste a Google Maps link instead.');
    } finally {
      setLocating(false);
    }
  };

  return (
    <>
      <TextField label="Street address" value={form.address} onChangeText={(v) => set('address', v)} error={errors.address}
        autoComplete="street-address" maxLength={LIMITS.address} editable={!busy} />
      <TextField label="Area shown on cards" value={form.area} onChangeText={(v) => set('area', v)} error={errors.area} optional
        hint="A general area, e.g. Sapa, Miagao." maxLength={LIMITS.area} editable={!busy} />
      <View style={styles.group}>
        <TextField label="Map pin" value={form.coordinates} onChangeText={(v) => set('coordinates', v)} error={errors.coordinates}
          hint="Open the place in Google Maps, tap Share, and paste the link here."
          placeholder="Google Maps link" autoCapitalize="none" autoCorrect={false} editable={!busy} />
        <Button variant="secondary" icon="locate" label="Use my current location" busy={locating} disabled={busy}
          accessibilityHint="Use this when you are at the place" onPress={() => void locate()} />
        {locateError ? <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{locateError}</ThemedText> : null}
      </View>
      {point && map ? (
        <View style={styles.group}>
          <ThemedText type="caption" themeColor="textSecondary">Pin added.</ThemedText>
          <Pressable accessibilityRole="link" accessibilityHint="Opens the pin on a map" onPress={() => void openExternal(map)}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <Icon name="map" size={16} color="primary" />
            <ThemedText type="linkPrimary">Check this pin on the map</ThemedText>
          </Pressable>
          <Checkbox label="The map pin shows my property" checked={form.coordinatesConfirmed} disabled={busy}
            error={errors.coordinatesConfirmed} onPress={() => set('coordinatesConfirmed', !form.coordinatesConfirmed)} />
        </View>
      ) : null}
    </>
  );
}

/** Price visibility, amount, period, availability and open slots (FR6, FR9, FR10). */
export function PriceFields({ form, errors, set, busy }: FieldsProps) {
  return (
    <>
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Price visibility">
        <ThemedText type="smallBold">Price visibility</ThemedText>
        <Choice label="Show the price" description="Everyone browsing sees the amount." selected={form.priceVisible}
          disabled={busy} onPress={() => set('priceVisible', true)} />
        <Choice label="Hide the price" description="Students see “Contact for price”." selected={!form.priceVisible}
          disabled={busy} onPress={() => set('priceVisible', false)} />
      </View>
      <TextField label="Price, ₱" value={form.price} onChangeText={(v) => set('price', v)} error={errors.price}
        optional={!form.priceVisible} hint={form.priceVisible ? undefined : 'Kept private while the price is hidden.'}
        placeholder="e.g. 2,500" keyboardType="decimal-pad" editable={!busy} />
      <Segmented label="Price period" value={form.pricePeriod} disabled={busy} onChange={(v) => set('pricePeriod', v)}
        options={[{ value: 'monthly', label: 'Per month' }, { value: 'semester', label: 'Per semester' }]} />
      <ToggleRow label="Open for new tenants" disabled={busy}
        description={form.availability === 'available' ? 'Students can see there’s space.' : 'Shown as full. Turn this on when space opens up.'}
        value={form.availability === 'available'} onChange={(open) => set('availability', open ? 'available' : 'full')} />
      <TextField label="Open slots" value={form.slots} onChangeText={(v) => set('slots', v)} error={errors.slots} optional
        keyboardType="number-pad" maxLength={3} editable={!busy} />
    </>
  );
}

function Amenities({ selected, onToggle, disabled }: { selected: string[]; onToggle: (id: string) => void; disabled?: boolean }) {
  const { rows, status, retry } = useAmenities();
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">Amenities <ThemedText type="small" themeColor="textSecondary">(optional)</ThemedText></ThemedText>
      {status === 'loading' && <ThemedText type="small" themeColor="textSecondary">Loading amenities…</ThemedText>}
      {status === 'error' && (
        <View style={styles.chips}>
          <ThemedText type="small" themeColor="textSecondary">Couldn’t load amenities.</ThemedText>
          <Button compact variant="ghost" label="Try again" onPress={retry} />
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

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  link: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
});
