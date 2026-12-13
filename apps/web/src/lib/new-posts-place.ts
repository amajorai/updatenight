/** At this width and under (px), the new posts pill is pinned to the screen from the start. */
export const PILL_PHONE_MAX = 767;

/** The same as a media query, for `matchMedia`. */
export const PILL_PHONE_QUERY = `(max-width: ${PILL_PHONE_MAX}px)`;

/**
 * Where the new posts pill sits. `fixed`: pinned to the top of the screen
 * (phones, from the start). `beside`: on the feed tab row, right of the
 * tabs, while the tabs are not scrolled under the top. `pinned`: at the top
 * of the feed as it scrolls.
 */
export type PillPlacement = "fixed" | "beside" | "pinned";

export function pillPlacement({
	tabsTop,
	viewTop,
	width,
}: {
	/** The top of the tab row, on screen. */
	tabsTop: number;
	/** The top of the visible area of the feed. */
	viewTop: number;
	/** The width of the window. */
	width: number;
}): PillPlacement {
	if (width <= PILL_PHONE_MAX) {
		return "fixed";
	}
	return tabsTop >= viewTop ? "beside" : "pinned";
}

/**
 * How the pill comes in: a fade and a short drop over 200ms, a fade only
 * for people who turn motion off.
 */
export const PILL_MOTION =
	"transition-[opacity,translate] duration-200 starting:opacity-0 motion-safe:starting:-translate-y-2 motion-reduce:transition-opacity";

/**
 * The layer of the pill pinned on phones: over the feed and its banners
 * (up to z-30), under the scrims (z-40) and the sheets, drawers and menus
 * (z-50) that open over the page.
 */
export const PILL_LAYER = "z-[35]";
