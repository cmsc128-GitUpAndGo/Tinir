import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { Fact } from '@/components/fact-grid';
import { ThemedText } from '@/components/themed-text';
import { TouchTarget } from '@/constants/theme';
import { useCampusDistance } from '@/hooks/use-campus-distance';
import { useViewer } from '@/lib/viewer-provider';
import { distanceLabel, hasValidCoordinates } from '@/services/campus-distance';
import type { ListingDetail } from '@/services/contracts';

/**
 * Distance from a listing to the campus (FR14), as a fact on the listing. Only verified students get it
 * (PRD §5); the server rejects everyone else on its own (NFR5). Renders nothing when there is nothing a
 * student can act on: no coordinates, or no campus set up yet.
 */
export function CampusDistance({ listing }: { listing: Pick<ListingDetail, 'id' | 'latitude' | 'longitude'> }) {
  const { viewer } = useViewer();
  if (viewer.kind !== 'member' || viewer.profile.role !== 'student' || !viewer.profile.email_verified) return null;
  if (!hasValidCoordinates(listing)) return null;
  return <DistanceFact key={viewer.profile.id} listingId={listing.id} />;
}

function DistanceFact({ listingId }: { listingId: string }) {
  const { state, retry } = useCampusDistance(listingId);
  if (state.status === 'not-configured') return null;
  if (state.status === 'loading') return <Fact value={<ActivityIndicator accessibilityLabel="Calculating campus distance" />} label="to campus" />;
  if (state.status === 'error') {
    return (
      <Fact label="to campus" value={(
        <Pressable accessibilityRole="button" accessibilityLabel={`Couldn’t get the campus distance. ${state.message} Try again`}
          onPress={retry} style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
          <ThemedText type="smallBold" themeColor="primary">Try again</ThemedText>
        </Pressable>
      )} />
    );
  }
  const first = state.distances[0];
  if (!first) return null;
  return <Fact value={distanceLabel(first.km)} label={`to ${first.campusName}, straight line`} />;
}

const styles = StyleSheet.create({
  retry: { minHeight: TouchTarget, minWidth: TouchTarget, justifyContent: 'center', alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
});
