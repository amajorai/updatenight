import type { WorldMapResult } from "@updatenight/types/map-places";
import { MapPin } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/src/components/community/empty-state";
import { PlacePeople } from "@/src/components/community/map/place-people";
import { WorldMap } from "@/src/components/community/map/world-map";
import { RailNote } from "@/src/components/community/rail-note";
import {
	RULED,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { placeName } from "@/src/lib/names";
import { buildMetadata, COMMUNITY_INDEXABLE } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";
import { builderCount } from "@/src/lib/world-map";

const EDIT_PROFILE = "/portfolio?sheet=edit";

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

function MapBody({ map }: { map: WorldMapResult | null }) {
	if (!map) {
		return (
			<p className="text-[14px] text-foreground/55">
				The map did not load. Try again in a minute.
			</p>
		);
	}
	if (map.places.length === 0) {
		return (
			<EmptyState
				actionHref={EDIT_PROFILE}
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
			<p className="mt-2 text-[12px] text-foreground/45">
				Map shape: Natural Earth.
			</p>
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
	const map = await getMap();
	return (
		<NetworkLayout
			active="talent"
			rightRail={
				<RailNote
					href={EDIT_PROFILE}
					linkLabel="Edit your profile"
					title="Add yourself"
				>
					Turn on the world map in your profile and pick a country or city. It
					is off until you do.
				</RailNote>
			}
		>
			<PageHeader
				subtitle="Builders by the country or city they chose to share."
				title={placeName("/map")}
			/>
			<div className="mt-8">
				<MapBody map={map} />
			</div>
		</NetworkLayout>
	);
}
