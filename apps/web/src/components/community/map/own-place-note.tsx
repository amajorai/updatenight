import type { PublicBuilderProfile } from "@updatenight/types";
import { mapPlaceOf } from "@updatenight/types/map-places";
import { RailNote } from "@/src/components/community/rail-note";
import { EDIT_MAP_PLACE, placeLabel } from "@/src/lib/world-map";

/**
 * The map as it is for the person who looks at it: where everyone sees them
 * and how to change that, or how to add themselves. A server component, as
 * the list of places is too big to send for one name.
 */
export function OwnPlaceNote({
	profile,
}: {
	/** Null for a visitor and for a member without a profile. */
	profile: PublicBuilderProfile | null;
}) {
	const place = profile?.onMap ? mapPlaceOf(profile.mapPlace ?? "") : undefined;
	if (place) {
		return (
			<RailNote
				href={EDIT_MAP_PLACE}
				linkLabel="Change your place"
				title="You are on the map"
			>
				Everyone can see you at {placeLabel(place)}. Pick another place or turn
				the map off in your profile.
			</RailNote>
		);
	}
	if (profile && !profile.isPublic) {
		return (
			<RailNote
				href={EDIT_MAP_PLACE}
				linkLabel="Edit your profile"
				title="Your profile is hidden"
			>
				The map only has public profiles. Show yours in public discovery first,
				then turn on the world map.
			</RailNote>
		);
	}
	return (
		<RailNote
			href={EDIT_MAP_PLACE}
			linkLabel="Edit your profile"
			title="Add yourself"
		>
			Turn on the world map in your profile and pick a country or city. It is
			off until you do.
		</RailNote>
	);
}
