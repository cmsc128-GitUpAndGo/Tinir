import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExistingPhotos } from '@/components/existing-photos';
import { Button, Notice } from '@/components/form';
import { ListingFormFields, Section } from '@/components/listing-form-fields';
import { PhotoPicker } from '@/components/photo-picker';
import { RoleGate } from '@/components/role-gate';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useAmenities } from '@/hooks/use-amenities';
import { useOwnListing } from '@/hooks/use-own-listing';
import { listings } from '@/services/backend';
import type { ManagedListing } from '@/services/contracts';
import {
  canEdit, changedFields, formFromListing, initialEditProgress, inputFromListing, photoPlanProblem, saveListingEdit,
  type EditApi, type EditProgress, type EditStep,
} from '@/services/listing-edit';
import { markListingsChanged } from '@/services/listing-changes';
import { validateListing, type ListingErrors, type ListingForm, type PickedPhoto } from '@/services/listing-form';
import { media } from '@/services/media';

const api: EditApi = {
  update: listings.update,
  // Web hands over the browser File; native uploads stream the local file by URI.
  upload: (id: string, photo: PickedPhoto) => media.upload(id, photo.file ?? { uri: photo.uri, name: photo.name, type: photo.type }),
  removePhoto: media.remove,
};

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/my-listings'));

function stepLabel(step: EditStep): string {
  if (step.step === 'saving') return 'Saving your changes…';
  if (step.step === 'removing') return 'Removing photos…';
  return `Uploading photo ${step.index} of ${step.total}…`;
}

/** FR10: a verified owner edits one of their own listings: details, photos, price visibility and availability. */
export default function EditListingScreen() {
  return <RoleGate area="my-listings">{(profile) => <EditLoader key={profile.id} />}</RoleGate>;
}

function EditLoader() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, retry } = useOwnListing(id);
  const amenities = useAmenities();

  if (state.status === 'loading' || (state.status === 'ready' && amenities.status === 'loading')) {
    return <Layout title="Edit listing"><ActivityIndicator accessibilityLabel="Loading your listing" /></Layout>;
  }
  if (state.status === 'error') {
    return (
      <Layout title="Edit listing">
        <Notice tone="error">{state.message}</Notice>
        <Button label="Try again" onPress={retry} />
      </Layout>
    );
  }
  if (state.status === 'missing') {
    return (
      <Layout title="Edit listing">
        <Notice tone="info">We couldn’t find that listing among yours.</Notice>
        <Button variant="secondary" label="Back to my listings" onPress={() => router.dismissTo('/my-listings')} />
      </Layout>
    );
  }
  if (!canEdit(state.listing)) {
    return (
      <Layout title="Edit listing">
        <Notice tone="info">
          {state.listing.status === 'archived'
            ? 'This listing is archived. Archived listings can’t be edited or shown to students again.'
            : 'Only published listings can be edited.'}
        </Notice>
        <Button variant="secondary" label="Back to my listings" onPress={() => router.dismissTo('/my-listings')} />
      </Layout>
    );
  }
  // The amenity list is needed to show which amenities are ticked; without it a save could drop them.
  if (amenities.status === 'error') {
    return (
      <Layout title="Edit listing">
        <Notice tone="error">Couldn’t load the amenity list, so this listing can’t be edited yet.</Notice>
        <Button label="Try again" onPress={amenities.retry} />
      </Layout>
    );
  }
  return <EditForm key={state.listing.id} listing={state.listing} reference={amenities.rows} />;
}

function EditForm({ listing, reference }: { listing: ManagedListing; reference: { id: string; name: string }[] }) {
  const before = useMemo(() => inputFromListing(listing, reference), [listing, reference]);
  const [form, setForm] = useState<ListingForm>(() => formFromListing(listing, reference));
  const [errors, setErrors] = useState<ListingErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [step, setStep] = useState<EditStep | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [photoErrors, setPhotoErrors] = useState<Record<string, string>>({});
  // Kept across attempts so a retry skips photos already uploaded or removed.
  const progress = useRef<EditProgress>(initialEditProgress);
  const [saved, setSaved] = useState<EditProgress>(initialEditProgress);
  const busy = step !== null;

  const set = <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => {
    setForm((current) => ({
      ...current,
      [key]: value,
      // A changed location has to be checked on the map again.
      ...(key === 'coordinates' ? { coordinatesConfirmed: false } : {}),
    }));
    setErrors((current) => ({ ...current, [key]: undefined, ...(key === 'coordinates' ? { coordinatesConfirmed: undefined } : {}) }));
  };

  const toggleRemoved = (photoId: string) => {
    setRemoved((current) => {
      const next = new Set(current);
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
    setErrors((current) => ({ ...current, photos: undefined }));
  };

  const submit = async () => {
    setFormError(null);
    const checked = validateListing(form, { existingPhotos: listing.photos.length - removed.size });
    if (!checked.ok) {
      setErrors(checked.errors);
      setFormError('Check the highlighted fields.');
      return;
    }
    const plan = photoPlanProblem({ existing: listing.photos.length, removing: removed.size, adding: form.photos.length });
    if (plan) {
      setErrors({ photos: plan });
      setFormError('Check the photos.');
      return;
    }
    const unchanged = !Object.keys(changedFields(before, checked.input)).length && !removed.size && !form.photos.length && !saved.removed.length;
    if (unchanged) {
      goBack();
      return;
    }
    setPhotoErrors({});
    const result = await saveListingEdit(listing, before, checked.input, { remove: [...removed], add: form.photos }, progress.current, api, setStep);
    setStep(null);
    progress.current = result.progress;
    setSaved(result.progress);
    // Anything saved before a later step failed is already live, so other screens should load it again.
    if (result.status === 'saved' || result.stage !== 'details') markListingsChanged(listing.id, result.status === 'saved' ? 'Changes saved.' : undefined);
    if (result.status === 'saved') {
      // Pop this screen so My listings is the one on top, not a second copy of it.
      router.dismissTo('/my-listings');
      return;
    }
    setPhotoErrors(result.photoErrors);
    setFormError(result.message);
  };

  const priceWillHide = listing.price_visible && !form.priceVisible;
  const keptPhotos = listing.photos.filter((photo) => !removed.has(photo.id));

  return (
    <Layout title="Edit listing">
      <ListingFormFields form={form} errors={errors} busy={busy} onChange={set}
        onToggleCoordinatesConfirmed={() => { setForm((c) => ({ ...c, coordinatesConfirmed: !c.coordinatesConfirmed })); setErrors((c) => ({ ...c, coordinatesConfirmed: undefined })); }} />
      {priceWillHide && <Notice tone="info">Right after you save, students will see “Contact owner for price” instead of the amount.</Notice>}

      <Section title="Photos">
        <ExistingPhotos photos={listing.photos} removed={removed} onToggle={toggleRemoved} disabled={busy} />
        <PhotoPicker photos={form.photos} onChange={(photos) => set('photos', photos)} error={errors.photos} reserved={keptPhotos.length}
          status={{ uploaded: saved.uploaded, errors: photoErrors }} disabled={busy} />
      </Section>

      {step && (
        <View accessibilityLiveRegion="polite">
          <Notice tone="info">{stepLabel(step)}</Notice>
        </View>
      )}
      {formError && !busy ? <Notice tone="error">{formError}</Notice> : null}
      <Button label="Save changes" onPress={submit} busy={busy} />
      <Button variant="secondary" label="Cancel" onPress={goBack} disabled={busy} />
    </Layout>
  );
}

function Layout({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ThemedView style={styles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.content, {
        paddingTop: Platform.OS === 'web' ? Spacing.six + Spacing.three : insets.top + Spacing.four,
        paddingBottom: insets.bottom + BottomTabInset + Spacing.four,
      }]}>
        <Pressable accessibilityRole="link" onPress={goBack} style={styles.link}>
          <ThemedText type="linkPrimary">‹ My listings</ThemedText>
        </Pressable>
        <ThemedText type="subtitle" accessibilityRole="header">{title}</ThemedText>
        {children}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: Spacing.three, gap: Spacing.four },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
