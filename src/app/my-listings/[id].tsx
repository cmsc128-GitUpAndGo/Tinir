import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, IconButton, Notice } from '@/components/form';
import { BasicsFields, LocationFields, PriceFields } from '@/components/listing-fields';
import { PhotoMoves, pickPhotos } from '@/components/photo-picker';
import { RoleGate } from '@/components/role-gate';
import { ActionBar, AppHeader, goBack, Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState, Tag } from '@/components/ui/parts';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { FormWidth, ListingFormWidth, Radius, Spacing } from '@/constants/theme';
import { useAmenities } from '@/hooks/use-amenities';
import { useChromeInsets } from '@/hooks/use-chrome-insets';
import { usePhotoUrl } from '@/hooks/use-photo-url';
import { useTheme } from '@/hooks/use-theme';
import { listings } from '@/services/backend';
import type { ManagedListing, Photo } from '@/services/contracts';
import { backendError } from '@/services/errors';
import { markListingsChanged } from '@/services/listing-changes';
import { PHOTO_MAX, photoProblem, toListingForm, validateDraft, validateListing, validateListingDetails, type ListingErrors, type ListingForm, type PickedPhoto } from '@/services/listing-form';
import { media } from '@/services/media';
import { findOwnListing } from '@/services/owner-listings';
import { movePhoto } from '@/services/photo-order';

/** FR10: an owner edits, publishes or archives one of their own listings. */
export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RoleGate area="my-listings">{(profile) => <EditListing key={`${profile.id}:${id}`} id={id} />}</RoleGate>;
}

type Load = { status: 'loading' } | { status: 'missing' } | { status: 'error'; message: string } | { status: 'ready'; listing: ManagedListing };

function EditListing({ id }: { id: string | undefined }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const amenities = useAmenities();

  useEffect(() => {
    if (!id) return;
    let active = true;
    findOwnListing(id, listings.own).then(
      (listing) => { if (active) setLoad(listing ? { status: 'ready', listing } : { status: 'missing' }); },
      (error) => { if (active) setLoad({ status: 'error', message: backendError(error).error.message }); },
    );
    return () => { active = false; };
  }, [id, attempt]);

  const header = <AppHeader title="Edit listing" back={() => goBack('/my-listings')} backLabel="Back to my listings" />;
  if (!id || load.status === 'missing') {
    return (
      <Screen pageTitle="Edit listing" width={FormWidth} header={header}>
        <EmptyState icon="listings" title="Listing not found" body="It may have been removed, or it belongs to another account.">
          <Button label="Back to my listings" onPress={() => router.replace('/my-listings')} />
        </EmptyState>
      </Screen>
    );
  }
  if (load.status === 'error') {
    return (
      <Screen pageTitle="Edit listing" width={FormWidth} header={header}>
        <EmptyState icon="error" title="Couldn’t load this listing" body={load.message}>
          <Button variant="secondary" label="Try again" onPress={() => {
            setLoad({ status: 'loading' });
            setAttempt((n) => n + 1);
            if (amenities.status === 'error') amenities.retry();
          }} />
        </EmptyState>
      </Screen>
    );
  }
  if (load.status === 'loading' || amenities.status === 'loading') {
    return (
      <Screen pageTitle="Edit listing" width={FormWidth} header={header}>
        <View style={styles.loading}><ActivityIndicator accessibilityLabel="Loading listing" /></View>
      </Screen>
    );
  }
  if (amenities.status === 'error') {
    return (
      <Screen pageTitle="Edit listing" width={FormWidth} header={header}>
        <EmptyState icon="error" title="Couldn’t load amenities" body="Try again so your listing’s amenities stay intact when you save.">
          <Button variant="secondary" label="Try again" onPress={amenities.retry} />
        </EmptyState>
      </Screen>
    );
  }
  const ids = Object.fromEntries(amenities.rows.map((row) => [row.name, row.id]));
  return (
    <Editor
      listing={load.listing}
      amenities={amenities}
      amenityIds={ids}
      onChange={(update) =>
        setLoad((prev) =>
          prev.status === 'ready'
            ? { status: 'ready', listing: typeof update === 'function' ? update(prev.listing) : update }
            : prev,
        )
      }
    />
  );
}

type ListingUpdate = ManagedListing | ((current: ManagedListing) => ManagedListing);

function Editor({ listing, amenities, amenityIds, onChange }: {
  listing: ManagedListing;
  amenities: ReturnType<typeof useAmenities>;
  amenityIds: Record<string, string>;
  onChange: (update: ListingUpdate) => void;
}) {
  const archived = listing.status === 'archived';
  const draft = listing.status === 'draft';
  const chrome = useChromeInsets({ tabs: true });
  const { toast, show } = useToast(chrome.bottom + (archived ? 0 : 72));
  const [form, setForm] = useState<ListingForm>(() => toListingForm(listing, amenityIds));
  const [errors, setErrors] = useState<ListingErrors>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'save' | 'publish' | 'archive' | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const set = <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => {
    setDirty(true);
    setForm((current) => ({ ...current, [key]: value, ...(key === 'coordinates' ? { coordinatesConfirmed: false } : {}) }));
    setErrors((current) => ({ ...current, [key]: undefined, ...(key === 'coordinates' ? { coordinatesConfirmed: undefined } : {}) }));
  };

  /**
   * Saves the form; resolves false when a field needs fixing or the save failed. Saving a draft only needs a
   * title, type and address; publishing it, or saving a live listing, needs every detail (FR9, FR10).
   */
  const save = async (kind: 'save' | 'publish'): Promise<boolean> => {
    setError(null);
    const checked =
      draft && kind === 'save'
        ? validateDraft(form, { existingPhotos: listing.photos.length })
        : draft && kind === 'publish'
          ? validateListing(form, { existingPhotos: listing.photos.length })
          : validateListingDetails(form);
    if (!checked.ok) { setErrors(checked.errors); setError('Some details need fixing. They’re marked below.'); return false; }
    try {
      onChange(await listings.update(listing.id, checked.input));
      markListingsChanged();
      setDirty(false);
      return true;
    } catch (failure) {
      setError(backendError(failure).error.message);
      return false;
    }
  };

  const run = async (kind: 'save' | 'publish') => {
    setBusy(kind);
    try {
      if (!(await save(kind))) return;
      if (kind === 'save') { show({ message: 'Changes saved' }); return; }
      const published = await listings.publish(listing.id);
      markListingsChanged();
      onChange(published);
      show({ message: 'Your listing is live' });
    } catch (failure) {
      setError(backendError(failure).error.message);
    } finally {
      setBusy(null);
    }
  };

  /** Asks before dropping edits that haven't been saved. Photo changes are saved as they happen, so they don't count. */
  const leave = () => (dirty ? setConfirmLeave(true) : goBack('/my-listings'));

  /** Asks before a draft goes live; missing details are pointed out first, without asking. */
  const askPublish = () => {
    if (validateListing(form, { existingPhotos: listing.photos.length }).ok) setConfirmPublish(true);
    else void run('publish');
  };

  const archive = async () => {
    setBusy('archive');
    try {
      await listings.archive(listing.id);
      markListingsChanged();
      setArchiving(false);
      router.dismissTo('/my-listings');
    } catch (failure) {
      setError(backendError(failure).error.message);
      setArchiving(false);
    } finally {
      setBusy(null);
    }
  };

  const actionsDisabled = Boolean(busy) || photoBusy;
  const fieldProps = { form, errors, set, busy: Boolean(busy) || archived };
  return (
    <View style={styles.flex}>
      <Screen
        pageTitle={`Edit ${listing.title}`}
        width={ListingFormWidth}
        canvas
        header={<AppHeader back={leave} backLabel="Back to my listings"
          right={listing.status === 'published' ? (
            <IconButton icon="view" tone="plain" label="See it as students do" onPress={() => router.push(`/listing/${listing.id}`)} />
          ) : undefined} />}
        footer={archived ? undefined : (
          <ActionBar width={ListingFormWidth}>
            {draft ? (
              <>
                <View style={styles.flex}><Button variant="secondary" label="Save as draft" busy={busy === 'save'} disabled={actionsDisabled} onPress={() => void run('save')} /></View>
                <View style={styles.flex}><Button label="Publish" busy={busy === 'publish'} disabled={actionsDisabled} onPress={askPublish} /></View>
              </>
            ) : (
              <View style={styles.flex}><Button label={dirty ? 'Save changes' : 'Saved'} busy={busy === 'save'} disabled={actionsDisabled || !dirty} onPress={() => void run('save')} /></View>
            )}
          </ActionBar>
        )}>
        <View style={styles.summary}>
          <ThemedText type="title" themeColor="primary" accessibilityRole="header" style={styles.pageTitle}>Edit listing</ThemedText>
          <View style={styles.name}>
            <ThemedText type="section" style={styles.shrink}>{listing.title}</ThemedText>
            <Tag label={listing.status === 'published' ? 'Active' : draft ? 'Draft' : 'Taken down'} tone={listing.status === 'published' ? 'success' : 'neutral'} />
          </View>
        </View>
        {archived ? <Notice tone="info">This listing was taken down. Students can’t see it, and it can’t be changed or put back up.</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}

        <Section title="Price and availability"><PriceFields {...fieldProps} /></Section>
        <Section title="About the place"><BasicsFields {...fieldProps} amenities={amenities} /></Section>
        <Section title="Location"><LocationFields {...fieldProps} /></Section>
        <Section title="Photos">
          <StoredPhotos
            listing={listing}
            archived={archived}
            disabled={archived || Boolean(busy)}
            error={errors.photos}
            onBusyChange={setPhotoBusy}
            onChange={(update) => {
              onChange(update);
              setErrors((current) => (current.photos ? { ...current, photos: undefined } : current));
            }}
            notify={(message) => show({ message })}
          />
        </Section>

        {!archived ? (
          <Section title="Take it down">
            <ThemedText type="small" themeColor="textSecondary">
              This removes the listing for good. If it’s only full for now, turn off “Open for new tenants” instead.
            </ThemedText>
            <Button variant="danger" icon="archive" label="Take down listing" disabled={actionsDisabled} onPress={() => setArchiving(true)} />
          </Section>
        ) : null}
      </Screen>
      {toast}

      <ConfirmDialog visible={confirmLeave} icon="warning" tone="warning" title="Leave without saving?"
        body="Your changes to this listing haven’t been saved. If you leave now, they’ll be lost."
        secondary={{ label: 'Leave page', onPress: () => { setConfirmLeave(false); goBack('/my-listings'); } }}
        primary={{ label: 'Keep editing', onPress: () => setConfirmLeave(false) }} onClose={() => setConfirmLeave(false)} />

      <ConfirmDialog visible={confirmPublish} icon="check" title="Ready to publish your listing?"
        body="Your changes are saved first. Once published, students can find and inquire about this listing right away. You can edit it or take it down later."
        secondary={{ label: 'Go back', onPress: () => setConfirmPublish(false) }}
        primary={{ label: 'Yes, publish', onPress: () => { setConfirmPublish(false); void run('publish'); } }}
        onClose={() => setConfirmPublish(false)} />

      <Sheet visible={archiving} title={`Take down “${listing.title}”?`} onClose={() => setArchiving(false)} busy={busy === 'archive'}
        footer={(
          <>
            <View style={styles.flex}><Button variant="secondary" label="Cancel" disabled={busy === 'archive'} onPress={() => setArchiving(false)} /></View>
            <View style={styles.flex}><Button variant="dangerSolid" label="Take down listing" busy={busy === 'archive'} onPress={() => void archive()} /></View>
          </>
        )}>
        <ThemedText>
          Students won’t see it anymore, even if they saved it. Messages about it stay in your inquiries. Once it’s taken
          down, it can’t be changed or put back up.
        </ThemedText>
      </Sheet>
    </View>
  );
}

/** Photos already stored on the listing: rearrange them, pick the cover, remove one, or add more up to the limit (FR10). */
function StoredPhotos({ listing, archived, disabled, error, onBusyChange, onChange, notify }: {
  listing: ManagedListing;
  archived: boolean;
  disabled: boolean;
  error?: string;
  onBusyChange: (busy: boolean) => void;
  onChange: (update: ListingUpdate) => void;
  notify: (message: string) => void;
}) {
  const [uploading, setUploading] = useState<{ index: number; total: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const mutating = uploading !== null || moving || removingId !== null;
  const controlsDisabled = disabled || mutating;
  const photos = [...listing.photos].sort((a, b) => a.sort_order - b.sort_order);
  const room = PHOTO_MAX - photos.length;
  // A published listing keeps at least one photo (FR9).
  const lastOne = listing.status === 'published' && photos.length <= 1;

  useEffect(() => {
    onBusyChange(mutating);
  }, [mutating, onBusyChange]);

  useEffect(() => () => { onBusyChange(false); }, [onBusyChange]);

  const move = async (from: number, to: number) => {
    if (controlsDisabled) return;
    setMoving(true);
    try {
      const updated = await listings.reorderPhotos(listing.id, movePhoto(photos, from, to).map((photo) => photo.id));
      onChange(updated);
      markListingsChanged();
      notify(to === 0 ? 'Cover photo changed' : 'Photo moved');
    } catch (failure) {
      notify(`Couldn’t move the photo. ${backendError(failure).error.message}`);
    } finally {
      setMoving(false);
    }
  };

  const remove = async (photo: Photo) => {
    if (controlsDisabled) return;
    setRemovingId(photo.id);
    try {
      await media.remove(listing.id, photo.id);
      // The server closes the gap, so the photos after it move up one place.
      onChange((current) => {
        const ordered = [...current.photos].sort((a, b) => a.sort_order - b.sort_order);
        return {
          ...current,
          photos: ordered.filter((p) => p.id !== photo.id).map((p, index) => ({ ...p, sort_order: index })),
        };
      });
      markListingsChanged();
      notify('Photo removed');
    } catch (failure) {
      notify(`Couldn’t remove the photo. ${backendError(failure).error.message}`);
    } finally {
      setRemovingId(null);
    }
  };

  const add = async () => {
    if (controlsDisabled) return;
    let picked: PickedPhoto[];
    try {
      picked = await pickPhotos(room);
    } catch {
      notify('Couldn’t open your photos. Check photo access in settings and try again.');
      return;
    }
    if (!picked.length) return;
    const usable = picked.filter((photo) => !photoProblem(photo));
    if (usable.length < picked.length) notify('Some photos were skipped. Use JPG, PNG, or WebP pictures under 5 MB.');
    const added: Photo[] = [];
    for (const [index, photo] of usable.entries()) {
      setUploading({ index: index + 1, total: usable.length });
      try {
        const { id } = await media.upload(listing.id, photo.file ?? { uri: photo.uri });
        added.push({ id, sort_order: (photos.at(-1)?.sort_order ?? -1) + 1 + added.length });
      } catch (failure) {
        notify(`A photo didn’t upload. ${backendError(failure).error.message}`);
        break;
      }
    }
    setUploading(null);
    if (added.length) {
      onChange((current) => {
        const lastOrder = [...current.photos].sort((a, b) => a.sort_order - b.sort_order).at(-1)?.sort_order ?? -1;
        const appended = added.map((photo, index) => ({ ...photo, sort_order: lastOrder + 1 + index }));
        return { ...current, photos: [...current.photos, ...appended] };
      });
      markListingsChanged();
      notify(added.length === 1 ? 'Photo added' : `${added.length} photos added`);
    }
  };

  return (
    <View style={styles.group}>
      <View style={styles.grid}>
        {photos.map((photo, index) => (
          <StoredPhoto key={photo.id} photo={photo} index={index} count={photos.length} disabled={controlsDisabled}
            removable={!lastOne} onRemove={() => void remove(photo)}
            onMove={archived || photos.length < 2 ? undefined : (to) => void move(index, to)} />
        ))}
        {room > 0 && !archived ? <AddTile onPress={() => void add()} disabled={controlsDisabled} busy={uploading} /> : null}
      </View>
      {lastOne ? <ThemedText type="caption" themeColor="textSecondary">A published listing needs at least one photo. Add another before removing this one.</ThemedText> : null}
      {error ? <ThemedText type="caption" themeColor="danger" accessibilityLiveRegion="polite">{error}</ThemedText> : null}
    </View>
  );
}

function StoredPhoto({ photo, index, count, disabled, removable, onRemove, onMove }: {
  photo: Photo; index: number; count: number; disabled: boolean; removable: boolean; onRemove: () => void;
  /** Left out when the photos can't be rearranged. */
  onMove?: (to: number) => void;
}) {
  const theme = useTheme();
  const { url } = usePhotoUrl(photo.id);
  return (
    <View style={styles.cell}>
      <View style={[styles.tile, styles.tileCenter, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        {url ? (
          <Image source={{ uri: url, cacheKey: `listing-photo-${photo.id}` }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150}
            accessibilityIgnoresInvertColors
            accessibilityLabel={`Photo ${index + 1}${index === 0 ? ', cover' : ''}`} />
        ) : (
          <Icon name="photo" size={24} color="textSecondary" />
        )}
        {index === 0 ? <View style={styles.cover}><ThemedText type="caption" style={styles.coverText}>Cover</ThemedText></View> : null}
        {!disabled && removable ? (
          <View style={styles.remove}>
            <IconButton icon="close" label={`Remove photo ${index + 1}`} tone="overlay" size={28} onPress={onRemove} />
          </View>
        ) : null}
      </View>
      {onMove ? <PhotoMoves index={index} count={count} disabled={disabled} onMove={onMove} /> : null}
    </View>
  );
}

function AddTile({ onPress, disabled, busy }: { onPress: () => void; disabled: boolean; busy: { index: number; total: number } | null }) {
  const theme = useTheme();
  return (
    <View style={styles.cell}>
      <Pressable accessibilityRole="button" accessibilityLabel="Add photos" disabled={disabled} onPress={onPress}
        style={({ pressed }) => [styles.tile, styles.add, { borderColor: theme.border }, (pressed || disabled) && styles.pressed]}>
        {busy ? <ActivityIndicator accessibilityLabel={`Uploading photo ${busy.index} of ${busy.total}`} /> : <Icon name="photo" size={24} color="primary" />}
        <ThemedText type="caption" themeColor="primary" style={styles.bold}>{busy ? `${busy.index} of ${busy.total}` : 'Add photos'}</ThemedText>
      </Pressable>
    </View>
  );
}

/** One group of fields in a white card, like a step of the add-listing wizard. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.section, { backgroundColor: theme.background, borderColor: theme.border }]}>
      <ThemedText type="subtitle" accessibilityRole="header">{title}</ThemedText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { paddingVertical: Spacing.six, alignItems: 'center' },
  summary: { gap: Spacing.two },
  section: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.four, gap: Spacing.four },
  pageTitle: { fontWeight: 800 },
  name: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  shrink: { flexShrink: 1 },
  group: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  cell: { width: '31%', flexGrow: 1, maxWidth: 160, gap: Spacing.one },
  tile: { aspectRatio: 1, borderRadius: Radius.md, borderWidth: 1, overflow: 'hidden' },
  tileCenter: { alignItems: 'center', justifyContent: 'center' },
  add: { borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  cover: { position: 'absolute', left: 6, bottom: 6, backgroundColor: 'rgba(14,17,22,0.7)', borderRadius: 4, paddingHorizontal: 6 },
  coverText: { color: '#FFFFFF', fontWeight: 700 },
  remove: { position: 'absolute', top: 4, right: 4 },
  pressed: { opacity: 0.6 },
  bold: { fontWeight: 700 },
});
