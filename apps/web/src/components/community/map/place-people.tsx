import type { WorldMapPlace } from "@updatenight/types/map-places";
import Link from "next/link";
import { AVATAR } from "@/src/components/gallery/gallery-classes";
import { personPagePath } from "@/src/lib/person-page";
import { builderCount, placeLabel } from "@/src/lib/world-map";

/** One place with its builders, on the map's card and in the list under it. */
export function PlacePeople({
	heading: Heading = "h3",
	place,
}: {
	/** "p" where the place is not a heading of the page. */
	heading?: "h3" | "p";
	place: WorldMapPlace;
}) {
	const more = place.count - place.people.length;
	return (
		<div>
			<div className="flex items-baseline justify-between gap-3">
				<Heading className="min-w-0 font-medium text-[15px] text-foreground">
					{placeLabel(place)}
				</Heading>
				<span className="shrink-0 text-[13px] text-foreground/60 tabular-nums">
					{builderCount(place.count)}
				</span>
			</div>
			<ul className="mt-2 flex flex-wrap gap-x-4">
				{place.people.map(({ handle, name }) => (
					<li className="min-w-0 max-w-full" key={handle}>
						<Link
							className="flex min-h-11 items-center gap-2 rounded-lg text-[14px] text-foreground/75 outline-none hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
							href={personPagePath(handle)}
						>
							<span
								aria-hidden="true"
								className={`${AVATAR} size-7 text-[12px]`}
							>
								{Array.from(name)[0]?.toUpperCase()}
							</span>
							<span className="truncate">{name}</span>
						</Link>
					</li>
				))}
			</ul>
			{more > 0 && (
				<p className="mt-1 text-[13px] text-foreground/60">And {more} more.</p>
			)}
		</div>
	);
}
