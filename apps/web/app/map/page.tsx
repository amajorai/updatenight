import type { WorldMapResult } from "@updatenight/types/map-places";
import { MapPin } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { EmptyState } from "@/src/components/community/empty-state";
import { OwnPlaceNote } from "@/src/components/community/map/own-place-note";
import { PlacePeople } from "@/src/components/community/map/place-people";
import { WorldMap } from "@/src/components/community/map/world-map";
import {
	RULED,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { getServerSession } from "@/src/lib/auth-server";
import { placeName } from "@/src/lib/names";
import { getOwnProfile } from "@/src/lib/own-profile";
import { buildMetadata, COMMUNITY_INDEXABLE } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import { builderCount, EDIT_MAP_PLACE } from "@/src/lib/world-map";

export const metadata: Metadata = buildMetadata({
	description:
		"Where builders are in the world, by the country or city they chose to share.",
	noindex: !COMMUNITY_INDEXABLE,
	path: "/map",
	title: placeName("/map"),
});

async function getMap(): Promise<WorldMapResult | null> {
	try {
		return await serverFetch<WorldMapResult>("/api/community/map");
	} catch {
		return null;
	}
}

/** The viewer's own profile: null without one, undefined when it failed. */
async function getViewerProfile() {
	try {
		return (await getServerSession()) ? await getOwnProfile() : null;
	} catch {
		return;
	}
}

function MapBody({
	map,
	ownPlace,
}: {
	map: WorldMapResult | null;
	/** The viewer's own place, here on screens without the right column. */
	ownPlace: ReactNode;
}) {
	if (!map) {
		return (
			<>
				<p className="text-[14px] text-foreground/60">
					The map did not load. Try again in a minute.
				</p>
				<div className="mt-6 xl:hidden">{ownPlace}</div>
			</>
		);
	}
	if (map.places.length === 0) {
		return (
			<EmptyState
				actionHref={EDIT_MAP_PLACE}
				actionLabel="Edit your profile"
				description="Turn on the world map in your profile and pick a country or city."
				icon={MapPin}
				title="Nobody is on the map yet"
			/>
		);
	}
	return (
		<>
			<WorldMap places={map.places} />
			<p className="mt-2 text-[12px] text-foreground/60">
				Map shape: Natural Earth.
			</p>
			<div className="mt-6 xl:hidden">{ownPlace}</div>
			<div className="mt-10 flex items-baseline justify-between gap-3">
				<h2 className={SECTION_TITLE}>All places</h2>
				<span className={TAG}>{builderCount(map.total)}</span>
			</div>
			<ul className={`${RULED} mt-4 divide-y divide-border`}>
				{map.places.map((place) => (
					<li className="px-4 py-3 sm:px-5" key={place.id}>
						<PlacePeople place={place} />
					</li>
				))}
			</ul>
		</>
	);
}

/**
 * Where builders are. Only people with a public profile who turned the map
 * on are here, at the country or city they picked from a list.
 */
export default async function MapPage() {
	const [map, profile] = await Promise.all([getMap(), getViewerProfile()]);
	// Without the profile the note could say the wrong thing about their place.
	const ownPlace =
		profile === undefined ? null : <OwnPlaceNote profile={profile} />;
	return (
		<NetworkLayout active="talent" wideRail={ownPlace}>
			<PageHeader
				subtitle="Builders by the country or city they chose to share."
				title={placeName("/map")}
			/>
			<div className="mt-8">
				<MapBody map={map} ownPlace={ownPlace} />
			</div>
		</NetworkLayout>
	);
}
