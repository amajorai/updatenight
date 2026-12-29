"use client";

import type { WorldMapPlace } from "@updatenight/types/map-places";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import type { CSSProperties } from "react";
import {
	builderCount,
	MAP_RATIO,
	mapMarkers,
	mapPoint,
	markerLabel,
} from "@/src/lib/world-map";
import { PlacePeople } from "./place-people";

/** The land as a mask, so it takes the colour of the light or dark theme. */
const LAND: CSSProperties = {
	maskImage: "url(/images/world-map.svg)",
	maskSize: "100% 100%",
	WebkitMaskImage: "url(/images/world-map.svg)",
	WebkitMaskSize: "100% 100%",
};

/** Keeps a marker's whole circle on the map, `edge` percent from its rim. */
function onMap(percent: number, edge: number): string {
	return `${Math.min(100 - edge, Math.max(edge, percent))}%`;
}

/**
 * The map with a button on each place that has builders: a popover on
 * desktop, the bottom drawer on phones. Places too near to tap apart share a
 * button. On a narrow screen the map keeps its width and scrolls sideways.
 */
export function WorldMap({ places }: { places: WorldMapPlace[] }) {
	return (
		<div className="overflow-x-auto overscroll-x-contain rounded-2xl bg-frame">
			<div
				className="relative min-w-[44rem]"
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
					const { left, top } = mapPoint(head);
					return (
						<PopoverDrawer key={head.id}>
							<PopoverDrawerTrigger
								aria-label={`${label}: ${builderCount(marker.count)}`}
								className="absolute flex h-7 min-w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-foreground px-1 font-medium text-[12px] text-background tabular-nums outline-none ring-2 ring-background transition-transform hover:scale-110 focus-visible:ring-4 focus-visible:ring-ring motion-reduce:transition-none"
								style={{ left: onMap(left, 2.5), top: onMap(top, 6) }}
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
		</div>
	);
}
