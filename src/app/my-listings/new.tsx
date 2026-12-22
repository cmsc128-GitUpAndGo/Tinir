import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/components/form';
import { ListingCard } from '@/components/listing-card';
import { BasicsFields, LocationFields, PriceFields } from '@/components/listing-fields';
import { PhotoPicker } from '@/components/photo-picker';
import { RoleGate } from '@/components/role-gate';
import { ActionBar, AppHeader, goBack, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/parts';
import { FormWidth, ListingFormWidth, Radius, Spacing } from '@/constants/theme';
import { useAmenities } from '@/hooks/use-amenities';
import { useTheme } from '@/hooks/use-theme';
import { listings } from '@/services/backend';
import type { Listing, ManagedListing } from '@/services/contracts';
import { markListingsChanged } from '@/services/listing-changes';
import { emptyListing, LISTING_STEPS, stepErrors, validateDraft, validateListing, type ListingErrors, type ListingForm, type PickedPhoto } from '@/services/listing-form';
import { initialProgress, publishListing, saveDraft, type PublishApi, type PublishProgress, type PublishStep } from '@/services/listing-publish';
import { centavos } from '@/services/listing-search';
import { media } from '@/services/media';

const api: PublishApi = {
  create: listings.create,
  update: listings.update,
  upload: (id: string, photo: PickedPhoto) => media.upload(id, photo.file ?? { uri: photo.uri }),
  removePhoto: media.remove,
  reorderPhotos: listings.reorderPhotos,
  publish: listings.publish,
};

/** FR9: a verified owner publishes a listing with details, photos and a price-visibility choice, or saves it as a draft. */
export default function NewListingScreen() {
  return <RoleGate area="my-listings">{() => <NewListing />}</RoleGate>;
}

type Phase =
  | { kind: 'editing' }
  | { kind: 'publishing'; step: PublishStep }
  | { kind: 'failed'; message: string; stage: 'save' | 'photos' | 'publish' }
  | { kind: 'published'; listing: ManagedListing }
  | { kind: 'draftSaved' };

/** Sends the owner to the first step that has a problem. */
const firstStepWith = (errors: ListingErrors) => LISTING_STEPS.findIndex((_, index) => Object.keys(stepErrors(errors, index)).length > 0);

/** Four steps, each checked before Continue; the last uploads photos and publishes (FR9, NFR12). */
function NewListing() {
  const theme = useTheme();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<ListingForm>(emptyListing);
  const [errors, setErrors] = useState<ListingErrors>({});
  const [photoErrors, setPhotoErrors] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>({ kind: 'editing' });
  // Kept across attempts so a retry reuses the draft and skips photos already stored.
  const progress = useRef<PublishProgress>(initialProgress);
  const [saved, setSaved] = useState<PublishProgress>(initialProgress);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'leave' | 'publish' | null>(null);
  // What the server already has: nothing at first, then the form as it was when the draft was last saved.
  const [savedForm, setSavedForm] = useState(() => JSON.stringify(emptyListing));
  const dirty = JSON.stringify(form) !== savedForm;

  const set = <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => {
    setForm((current) => ({
      ...current,
      [key]: value,
      // A changed location has to be checked on the map again.
      ...(key === 'coordinates' ? { coordinatesConfirmed: false } : {}),
    }));
    setErrors((current) => ({ ...current, [key]: undefined, ...(key === 'coordinates' ? { coordinatesConfirmed: undefined } : {}) }));
  };

  const next = () => {
    const checked = validateListing(form);
    const here = checked.ok ? {} : stepErrors(checked.errors, step);
    if (Object.keys(here).length) { setErrors(here); return; }
    setErrors({});
    setStep((value) => value + 1);
  };

  const publish = async () => {
    const checked = validateListing(form);
    if (!checked.ok) {
      setErrors(checked.errors);
      const first = firstStepWith(checked.errors);
      if (first >= 0) setStep(first);
      return;
    }
    setPhotoErrors({});
    setDraftError(null);
    setPhase({ kind: 'publishing', step: { step: 'saving' } });
    const result = await publishListing(checked.input, form.photos, progress.current, api, (current) => setPhase({ kind: 'publishing', step: current }));
    progress.current = result.progress;
    setSaved(result.progress);
    if (result.status === 'published') {
      markListingsChanged();
      setPhase({ kind: 'published', listing: result.listing });
      return;
    }
    setPhotoErrors(result.photoErrors);
    setPhase({ kind: 'failed', message: result.message, stage: result.stage });
  };

  /**
   * Keeps an unfinished listing in My listings, visible only to the owner (FR9, FR10). It needs a title, type and
   * address; anything else entered must be valid. Saving again updates the same draft.
   */
  const saveAsDraft = async () => {
    setDraftError(null);
    const checked = validateDraft(form);
    if (!checked.ok) {
      setErrors(checked.errors);
      const first = firstStepWith(checked.errors);
      if (first >= 0) setStep(first);
      return;
    }
    setPhotoErrors({});
    setSavingDraft(true);
    const result = await saveDraft(checked.input, form.photos, progress.current, api);
    setSavingDraft(false);
    progress.current = result.progress;
    setSaved(result.progress);
    if (result.status === 'saved') {
      markListingsChanged();
      setSavedForm(JSON.stringify(form));
      setPhase({ kind: 'draftSaved' });
      return;
    }
    setPhotoErrors(result.photoErrors);
    setDraftError(result.message);
  };

  const leave = () => (dirty ? setConfirm('leave') : goBack('/my-listings'));
  const back = () => (step > 0 ? setStep(step - 1) : leave());
  const askPublish = () => {
    const checked = validateListing(form);
    if (!checked.ok) { void publish(); return; }
    setConfirm('publish');
  };

  if (phase.kind === 'publishing') return <Publishing step={phase.step} total={form.photos.length} />;
  if (phase.kind === 'published') return <Published listing={phase.listing} cover={form.photos[0]?.uri} />;
  if (phase.kind === 'draftSaved') return <DraftSaved title={form.title.trim()} onKeepEditing={() => setPhase({ kind: 'editing' })} />;
  if (phase.kind === 'failed') {
    return (
      <Screen pageTitle="New listing" width={FormWidth} header={<AppHeader title="New listing" back={() => goBack('/my-listings')} backLabel="Back to my listings" />}>
        <EmptyState icon="error" tone="danger" title="Couldn’t publish yet"
          body={saved.draftId ? `${phase.message} Nothing you entered was lost.` : phase.message}>
          <Button label="Try publishing again" onPress={() => void publish()} />
          {phase.stage === 'photos' ? <Button variant="secondary" label="Review photos" onPress={() => { setStep(3); setPhase({ kind: 'editing' }); }} /> : null}
          {saved.draftId ? <Button variant="secondary" label="Finish later" onPress={() => router.dismissTo('/my-listings')} /> : null}
        </EmptyState>
      </Screen>
    );
  }

  const last = step === LISTING_STEPS.length - 1;
  const fieldProps = { form, errors, set };
  return (
    <Screen
      // A new step starts at the top of the page.
      key={step}
      pageTitle="Add a listing"
      width={ListingFormWidth}
      canvas
      header={(
        <AppHeader back={back} backLabel={step > 0 ? 'Previous step' : 'Back to my listings'}
          right={<Button compact variant="ghost" label="Cancel" accessibilityLabel="Cancel adding this listing" onPress={leave} />} />
      )}
      footer={(
        <ActionBar width={ListingFormWidth}>
          <View style={styles.flex}><Button variant="secondary" label="Back" disabled={savingDraft} onPress={back} /></View>
          <View style={styles.flex}>
            <Button variant="secondary" label="Save as draft" busy={savingDraft}
              accessibilityHint="Keeps it in My listings. Only you can see a draft." onPress={() => void saveAsDraft()} />
          </View>
          <View style={styles.flex}>
            {last
              ? <Button label="Publish" disabled={savingDraft} onPress={askPublish} />
              : <Button label="Next" disabled={savingDraft} onPress={next} />}
          </View>
        </ActionBar>
      )}>
      <View style={styles.stepHead}>
        <ThemedText type="title" themeColor="primary" accessibilityRole="header" style={styles.pageTitle}>Add a listing</ThemedText>
        <StepBar step={step} />
      </View>
      <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
        <ThemedText type="subtitle" accessibilityRole="header">{LISTING_STEPS[step].title}</ThemedText>
        {Object.values(errors).some(Boolean) ? <Notice tone="error">Some details need fixing. They’re marked below.</Notice> : null}
        {draftError ? <Notice tone="error">{`Couldn’t save the draft. ${draftError}`}</Notice> : null}
        {step === 0 && <BasicsFields {...fieldProps} />}
        {step === 1 && <LocationFields {...fieldProps} />}
        {step === 2 && <PriceFields {...fieldProps} />}
        {step === 3 && (
          <>
            <PhotoPicker photos={form.photos} onChange={(photos) => set('photos', photos)} error={errors.photos}
              status={{ uploaded: saved.uploaded, errors: photoErrors }} />
            <Preview form={form} />
          </>
        )}
      </View>
      <ConfirmDialog visible={confirm === 'leave'} icon="warning" tone="warning" title="Leave without saving?"
        body={saved.draftId
          ? 'Your draft is in My listings, but changes since it was last saved will be lost.'
          : 'This listing isn’t finished. If you leave now, what you entered is lost. Save it as a draft to finish later.'}
        secondary={{ label: 'Leave page', onPress: () => { setConfirm(null); goBack('/my-listings'); } }}
        primary={{ label: 'Keep adding', onPress: () => setConfirm(null) }} onClose={() => setConfirm(null)} />
      <ConfirmDialog visible={confirm === 'publish'} icon="check" title="Ready to publish your listing?"
        body="Check the details first. Once published, students can find and inquire about this listing right away. You can edit it or take it down later."
        secondary={{ label: 'Go back', onPress: () => setConfirm(null) }}
        primary={{ label: 'Yes, publish', onPress: () => { setConfirm(null); void publish(); } }} onClose={() => setConfirm(null)} />
    </Screen>
  );
}

/** The wireframes' labelled progress: one bar per step, filled up to the current one. */
function StepBar({ step }: { step: number }) {
  const theme = useTheme();
  return (
    <View style={styles.steps} accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: LISTING_STEPS.length, now: step + 1, text: `Step ${step + 1} of ${LISTING_STEPS.length}, ${LISTING_STEPS[step].label}` }}>
      {LISTING_STEPS.map((item, index) => (
        <View key={item.label} style={styles.stepItem}>
          <View style={[styles.stepBar, { backgroundColor: index <= step ? theme.primary : theme.backgroundSelected }]} />
          <ThemedText type="caption" themeColor={index <= step ? 'primary' : 'textSecondary'} style={index === step && styles.bold} numberOfLines={2}>
            {index + 1}. {item.label}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

/** How the card will look to students, from what the owner has entered so far. */
function Preview({ form }: { form: ListingForm }) {
  const { rows } = useAmenities();
  const amount = centavos(form.price);
  const validAmount = amount !== null && !Number.isNaN(amount) && amount > 0 ? amount : null;
  const listing: Listing = {
    id: 'preview', title: form.title.trim() || 'Your title', property_type: form.type ?? 'room', area: form.area,
    price_visible: form.priceVisible, price_amount: validAmount, price_period: form.pricePeriod,
    availability_status: form.availability, photos: [], created_at: '', updated_at: '',
    amenities: rows.filter((row) => form.amenityIds.includes(row.id)).map((row) => row.name),
  };
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">How students will see it</ThemedText>
      <View style={styles.preview}><ListingCard listing={listing} link={false} coverUri={form.photos[0]?.uri} /></View>
    </View>
  );
}

function Publishing({ step, total }: { step: PublishStep; total: number }) {
  const order = ['saving', 'uploading', 'publishing'] as const;
  const at = order.indexOf(step.step);
  const rows = [
    { label: 'Save the draft', done: at > 0, active: at === 0 },
    { label: step.step === 'uploading' ? `Adding photos, ${step.index} of ${step.total}` : `Add ${total} ${total === 1 ? 'photo' : 'photos'}`, done: at > 1, active: at === 1 },
    { label: 'Publish', done: false, active: at === 2 },
  ];
  return (
    <Screen pageTitle="Publishing" width={FormWidth} header={<AppHeader title="Publishing" />}>
      <View style={styles.group} accessibilityLiveRegion="polite">
        <ThemedText type="title" accessibilityRole="header">Putting your listing online</ThemedText>
        <ThemedText themeColor="textSecondary">Keep the app open. Your draft is saved first, so nothing is lost if this stops.</ThemedText>
      </View>
      <View>
        {rows.map((row) => (
          <View key={row.label} style={styles.progressRow}>
            {row.done ? <Icon name="success" size={20} color="success" /> : row.active ? <ActivityIndicator /> : <Icon name="forward" size={20} color="textSecondary" />}
            <ThemedText type={row.active ? 'smallBold' : 'small'} themeColor={row.done || row.active ? 'text' : 'textSecondary'}>{row.label}</ThemedText>
          </View>
        ))}
      </View>
    </Screen>
  );
}

function Published({ listing, cover }: { listing: ManagedListing; cover?: string }) {
  return (
    <Screen pageTitle="Listing published" width={FormWidth} header={<AppHeader title="New listing" />}>
      <EmptyState icon="check" tone="success" title="Your listing is live"
        body={`Students can find “${listing.title}” now. Their questions show up under Inquiries.`}>
        {cover ? <Image source={{ uri: cover }} style={styles.publishedPhoto} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
        <Button label="View listing" onPress={() => router.replace(`/listing/${listing.id}`)} />
        <Button variant="secondary" label="Back to my listings" onPress={() => router.dismissTo('/my-listings')} />
      </EmptyState>
    </Screen>
  );
}

function DraftSaved({ title, onKeepEditing }: { title: string; onKeepEditing: () => void }) {
  return (
    <Screen pageTitle="Draft saved" width={FormWidth} header={<AppHeader title="New listing" />}>
      <EmptyState icon="check" tone="success" title="Draft saved"
        body={`“${title}” is under Unpublished in My listings. Only you can see it until you publish it.`}>
        <Button label="Back to my listings" onPress={() => router.dismissTo('/my-listings')} />
        <Button variant="secondary" label="Keep editing" onPress={onKeepEditing} />
      </EmptyState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: Spacing.two },
  bold: { fontWeight: 700 },
  stepHead: { gap: Spacing.three },
  pageTitle: { fontWeight: 800 },
  steps: { flexDirection: 'row', gap: Spacing.two },
  stepItem: { flex: 1, minWidth: 0, gap: Spacing.one },
  stepBar: { height: 8, borderRadius: 4 },
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.four, gap: Spacing.four },
  preview: { width: '100%', maxWidth: 360 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 52 },
  publishedPhoto: { width: '100%', aspectRatio: 2, borderRadius: Radius.lg },
});
