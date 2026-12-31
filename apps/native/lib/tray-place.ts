/** The side of a button that a finger hits well. */
export const TOUCH_SIZE = 44;
/** The room between the tray and the edges of the screen. */
const EDGE = 8;
/** The room between the tray and the heart. */
const GAP = 8;
/** The room around the buttons, with the line of the tray in it. */
export const TRAY_PADDING = 4;

/** A box on the screen, as measureInWindow gives it. */
export interface Anchor {
	height: number;
	width: number;
	x: number;
	y: number;
}

/**
 * Where the tray opens: above the heart, below it when there is no room, and
 * always inside the screen. On a narrow screen the buttons take a second row.
 */
export function trayPlace({
	anchor,
	buttons,
	insets,
	screen,
}: {
	anchor: Anchor;
	buttons: number;
	insets: { bottom: number; left: number; right: number; top: number };
	screen: { height: number; width: number };
}): { height: number; left: number; top: number; width: number } {
	const first = insets.left + EDGE;
	const last = screen.width - insets.right - EDGE;
	const fit = Math.floor((last - first - 2 * TRAY_PADDING) / TOUCH_SIZE);
	const columns = Math.max(1, Math.min(buttons, fit));
	const width = columns * TOUCH_SIZE + 2 * TRAY_PADDING;
	const height = Math.ceil(buttons / columns) * TOUCH_SIZE + 2 * TRAY_PADDING;
	const centered = anchor.x + (anchor.width - width) / 2;
	const above = anchor.y - GAP - height;
	const below = Math.min(
		anchor.y + anchor.height + GAP,
		screen.height - insets.bottom - EDGE - height,
	);
	return {
		height,
		left: Math.round(Math.max(first, Math.min(centered, last - width))),
		top: Math.round(above < insets.top + EDGE ? below : above),
		width,
	};
}
