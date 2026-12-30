"use client";

import type { WorldMapPlace } from "@updatenight/types/map-places";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import {
	builderCount,
	MAP_RATIO,
	mapMarkers,
	markerLabel,
	markerPoint,
	openingLeft,
} from "@/src/lib/world-map";
import { PlacePeople } from "./place-people";

/** The land as a mask, so it takes the colour of the light or dark theme. */
const LAND: CSSProperties = {
	maskImage: "url(/images/world-map.svg)",
	maskSize: "100% 100%",
	WebkitMaskImage: "url(/images/world-map.svg)",
	WebkitMaskSize: "100% 100%",
};

/**
 * The map with a button on each place that has builders: a popover on
 * desktop, the bottom drawer on phones. Places too near to tap apart share a
 * button. On phones and tablets the map is wider than the screen, so a finger
 * can hit each button: it scrolls sideways and opens where most builders are.
 */
export function WorldMap({ places }: { places: WorldMapPlace[] }) {
	const box = useRef<HTMLElement>(null);

	useLayoutEffect(() => {
		const map = box.current;
		if (!map || map.scrollWidth <= map.clientWidth) {
			return;
		}
		const shown = (map.clientWidth / map.scrollWidth) * 100;
		map.scrollLeft =
			(openingLeft(mapMarkers(places), shown) / 100) * map.scrollWidth;
	}, [places]);

	return (
		<section
			aria-label="Map of the places with builders"
			className="overflow-x-auto overscroll-x-contain rounded-2xl bg-frame"
			ref={box}
		>
			<div
				className="relative min-w-[55rem] xl:min-w-0"
				style={{ aspectRatio: MAP_RATIO }}
			>
				<div
					aria-hidden="true"
					className="absolute inset-0 bg-foreground/15"
					style={LAND}
				/>
				{mapMarkers(places).map((marker) => {
					const [head] = marker.places;
					const label = markerLabel(marker);
					const { left, top } = markerPoint(head);
					return (
						<PopoverDrawer key={head.id}>
							<PopoverDrawerTrigger
								aria-label={`${label}: ${builderCount(marker.count)}`}
								className="absolute flex h-7 min-w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-foreground px-1 font-medium text-[12px] text-background tabular-nums outline-none ring-2 ring-background transition-transform hover:scale-110 focus-visible:ring-4 focus-visible:ring-ring motion-reduce:transition-none max-xl:after:absolute max-xl:after:-inset-2"
								style={{ left: `${left}%`, top: `${top}%` }}
								type="button"
							>
								{marker.count > 99 ? "99+" : marker.count}
							</PopoverDrawerTrigger>
							<PopoverDrawerContent className="max-h-80 w-80 overflow-y-auto">
								<PopoverDrawerTitle className="sr-only">
									{label}
								</PopoverDrawerTitle>
								{marker.places.map((place) => (
									<PlacePeople heading="p" key={place.id} place={place} />
								))}
							</PopoverDrawerContent>
						</PopoverDrawer>
					);
				})}
			</div>
		</section>
	);
}
