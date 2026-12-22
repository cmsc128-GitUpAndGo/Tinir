import * as Location from 'expo-location';
import { openBrowserAsync } from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { FilterChip } from '@/components/filter-chip';
import { Button, Checkbox, Choice, Segmented, TextField, ToggleRow } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Radius, Spacing } from '@/constants/theme';
import { useAmenities } from '@/hooks/use-amenities';
import { useTheme } from '@/hooks/use-theme';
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

export type BasicsFieldsProps = FieldsProps & {
  amenities?: ReturnType<typeof useAmenities>;
};

/** Title, type, description, house rules and amenities (FR9). */
export function BasicsFields({ form, errors, set, busy, amenities }: BasicsFieldsProps) {
  const onToggleAmenity = (id: string) =>
    set('amenityIds', form.amenityIds.includes(id) ? form.amenityIds.filter((a) => a !== id) : [...form.amenityIds, id]);
  return (
    <>
      <TextField label="Title" value={form.title} onChangeText={(v) => set('title', v)} error={errors.title}
        hint="Students see this first." placeholder="e.g. Quiet room near the UPV gate" maxLength={LIMITS.title} editable={!busy} />
      <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel="Property type">
        <ThemedText type="smallBold">Property type</ThemedText>
        <View style={styles.options}>
          {TYPES.map((type) => (
            <TypeOption key={type.value} label={type.label} description={type.description} selected={form.type === type.value}
              error={Boolean(errors.type)} disabled={busy} onPress={() => set('type', type.value)} />
          ))}
        </View>
        {errors.type ? <ThemedText type="caption" themeColor="danger">{errors.type}</ThemedText>
          : <ThemedText type="caption" themeColor="textSecondary">
            {TYPES.find((type) => type.value === form.type)?.description ?? 'Choose the kind of space students would rent.'}
          </ThemedText>}
      </View>
      <TextField label="Description" value={form.description} onChangeText={(v) => set('description', v)} error={errors.description}
        optional multiline maxLength={LIMITS.description} editable={!busy} placeholder="What’s the place like? What’s nearby?" />
      <TextField label="House rules" value={form.houseRules} onChangeText={(v) => set('houseRules', v)} error={errors.houseRules}
        optional multiline maxLength={LIMITS.houseRules} placeholder="e.g. Curfew at 10 PM, no pets" editable={!busy} />
      {amenities ? (
        <AmenitiesView amenities={amenities} selected={form.amenityIds} disabled={busy} onToggle={onToggleAmenity} />
      ) : (
        <AmenitiesLoader selected={form.amenityIds} disabled={busy} onToggle={onToggleAmenity} />
      )}
    </>
  );
}

/** One property type, drawn as the wireframes' outlined option button. */
function TypeOption({ label, description, selected, error, disabled, onPress }: {
  label: string; description: string; selected: boolean; error: boolean; disabled?: boolean; onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
      accessibilityLabel={`${label}. ${description}`} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { borderColor: selected ? theme.primary : error ? theme.danger : theme.border, backgroundColor: selected ? theme.tint : theme.background },
        pressed && styles.pressed,
      ]}>
      <ThemedText type="smallBold" themeColor={selected ? 'primary' : 'text'}>{label}</ThemedText>
    </Pressable>
  );
}

/** Opens a web page: a new tab on web, the in-app browser on native. */
async function openExternal(url: string) {
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener,noreferrer');
  else await openBrowserAsync(url);
}

const LOCATION_TIMEOUT_MS = 15_000;

function getWebPosition(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      (error) => reject(error),
      { enableHighAccuracy: true, timeout: LOCATION_TIMEOUT_MS, maximumAge: 30_000 },
    );
  });
}

/**
 * Address, area and the map pin (FR9, FR14). The pin comes from pasted coordinates, a pasted map link, or the
 * device's location, and the owner checks it on a map before it counts.
 */
export function LocationFields({ form, errors, set, busy }: FieldsProps) {
  const mounted = useRef(true);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const point = parseLocation(form.coordinates);
  const map = point ? mapUrl(point) : null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const locate = async () => {
    setLocateError(null);
    setLocating(true);
    if (Platform.OS === 'web') {
      try {
        const coords = await getWebPosition();
        if (mounted.current) set('coordinates', formatCoordinates(coords));
      } catch (error) {
        if (!mounted.current) return;
        const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code: number }).code : null;
        if (code === 1) {
          setLocateError('Location access is off. Allow location in your browser, or paste coordinates instead.');
        } else if (code === 3) {
          setLocateError('Finding your location took too long. Try again, or paste coordinates instead.');
        } else {
          setLocateError('Couldn’t get your location. Paste coordinates or a full Google Maps URL instead.');
        }
      } finally {
        if (mounted.current) setLocating(false);
      }
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const servicesOn = await Location.hasServicesEnabledAsync();
      if (!mounted.current) return;
      if (!servicesOn) {
        setLocateError('Location services are turned off on your device. Turn them on in settings, or paste coordinates instead.');
        return;
      }
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (!mounted.current) return;
      if (status !== 'granted') {
        setLocateError('Location access is off. Paste coordinates or a full Google Maps URL instead.');
        return;
      }
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), LOCATION_TIMEOUT_MS);
      });
      const position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        timeout,
      ]);
      if (mounted.current) set('coordinates', formatCoordinates(position.coords));
    } catch (error) {
      if (!mounted.current) return;
      const timedOut = error instanceof Error && error.message === 'timeout';
      setLocateError(
        timedOut
          ? 'Finding your location took too long. Try again, or paste coordinates instead.'
          : 'Couldn’t get your location. Paste coordinates or a full Google Maps URL instead.',
      );
    } finally {
      if (timer) clearTimeout(timer);
      if (mounted.current) setLocating(false);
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
          hint="Long-press the place in Google Maps to copy its coordinates (e.g. 10.6435, 122.2285), or paste a full browser Google Maps URL. Short maps.app.goo.gl share links don’t include coordinates."
          placeholder="10.6435, 122.2285 or full Google Maps URL" autoCapitalize="none" autoCorrect={false} editable={!busy} />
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

function AmenitiesLoader({ selected, onToggle, disabled }: { selected: string[]; onToggle: (id: string) => void; disabled?: boolean }) {
  const amenities = useAmenities();
  return <AmenitiesView amenities={amenities} selected={selected} onToggle={onToggle} disabled={disabled} />;
}

function AmenitiesView({ amenities, selected, onToggle, disabled }: {
  amenities: ReturnType<typeof useAmenities>; selected: string[]; onToggle: (id: string) => void; disabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const { rows, status, retry } = amenities;
  const term = query.trim().toLowerCase();
  const available = rows.filter((row) => !selected.includes(row.id));
  const matches = available.filter((row) => row.name.toLowerCase().includes(term));

  function addAmenity(id: string) {
    onToggle(id);
    setQuery('');
  }

  function addMatchingAmenity(value: string) {
    const match = available.find((row) => row.name.toLowerCase() === value.trim().toLowerCase());
    if (disabled || !match) return false;
    addAmenity(match.id);
    return true;
  }

  return (
    <View style={styles.group}>
      {(status !== 'ready' || rows.length === 0) && (
        <ThemedText type="smallBold">Amenities <ThemedText type="small" themeColor="textSecondary">(optional)</ThemedText></ThemedText>
      )}
      {status === 'loading' && <ThemedText type="small" themeColor="textSecondary">Loading amenities…</ThemedText>}
      {(status === 'error' || (status === 'ready' && rows.length === 0)) && (
        <View style={styles.chips}>
          <ThemedText type="small" themeColor="textSecondary">
            {status === 'error' ? 'Couldn’t load amenities.' : 'No amenities are available right now.'}
          </ThemedText>
          <Button compact variant="ghost" label="Try again" onPress={retry} />
        </View>
      )}
      {status === 'ready' && rows.length > 0 && (
        <>
          <TextField label="Amenities" optional value={query} placeholder="Search amenities" editable={!disabled}
            autoCorrect={false} returnKeyType="done" submitBehavior="submit"
            onChangeText={(value) => {
              if (!value.endsWith(' ') || !addMatchingAmenity(value)) setQuery(value);
            }}
            onSubmitEditing={({ nativeEvent }) => { addMatchingAmenity(nativeEvent.text); }} />
          {selected.length > 0 && (
            <View style={styles.chips}>
              {rows.filter((row) => selected.includes(row.id)).map((row) => (
                <FilterChip key={row.id} label={row.name} selected removable role="button" disabled={disabled}
                  accessibilityLabel={`Remove ${row.name}`} onPress={() => onToggle(row.id)} />
              ))}
            </View>
          )}
          {matches.length > 0 ? (
            <View style={styles.chips}>
              {matches.map((row) => (
                <FilterChip key={row.id} label={row.name} selected={false} role="button" disabled={disabled}
                  accessibilityLabel={`Add ${row.name}`} onPress={() => addAmenity(row.id)} />
              ))}
            </View>
          ) : term ? (
            <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
              No matching amenities to add.
            </ThemedText>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  option: {
    flexGrow: 1, flexBasis: 120, minHeight: 48, borderWidth: 2, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
});
