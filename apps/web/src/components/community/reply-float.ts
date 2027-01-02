/**
 * The numbers behind the floating reply box: how far the on-screen keyboard
 * covers the page, how tall the textarea grows, and how far the Ask button
 * and the toasts step up to stay clear of the box.
 */

/** The textarea grows to this height (about six lines), then scrolls. */
export const REPLY_MAX_HEIGHT = 160;
/** Below this, a shrunken visual viewport is browser chrome, not a keyboard. */
export const KEYBOARD_MIN_INSET = 120;
/** The gap kept between the box and whatever steps up above it. */
export const REPLY_LIFT_GAP = 12;
/** The gap between the box and the keyboard. */
export const KEYBOARD_GAP = 8;

/** The part of the layout viewport the on-screen keyboard covers, in px. */
export function keyboardInset(viewport: {
	layoutHeight: number;
	viewportHeight: number;
	viewportOffsetTop: number;
}): number {
	const covered =
		viewport.layoutHeight -
		viewport.viewportHeight -
		viewport.viewportOffsetTop;
	return Number.isFinite(covered) ? Math.max(0, Math.round(covered)) : 0;
}

/**
 * The box's own distance from the bottom edge while the keyboard is up, or
 * null when the stylesheet's resting distance (above the tab bar) applies.
 *
 * A sticky box measures from the inner edge of the page's scroll area, which
 * on a phone already stops `scrollerPadding` px above the screen's edge, so
 * that padding comes off.
 */
export function keyboardBottom(
	inset: number,
	scrollerPadding = 0
): number | null {
	return inset >= KEYBOARD_MIN_INSET
		? Math.max(0, inset + KEYBOARD_GAP - scrollerPadding)
		: null;
}

/** The height the textarea takes for its content, and whether it scrolls. */
export function fitTextarea(
	contentHeight: number,
	max: number = REPLY_MAX_HEIGHT
): { height: number; scrolls: boolean } {
	return {
		height: Math.min(contentHeight, max),
		scrolls: contentHeight > max,
	};
}

/** The round Ask button, as in agent-popup.css. */
const BUTTON_SIZE = 52;
/** From this width the button stands 24px from both edges of the corner. */
const WIDE_SCREEN = 1024;
/** Below this width a toast takes the whole width of the screen. */
const TOAST_FULL_WIDTH = 600;
/** The width of a toast on wider screens. */
const TOAST_WIDTH = 356;

/** The part of the screen, from its bottom right corner, that must stay free. */
export interface Corner {
	height: number;
	width: number;
}

/**
 * The corner the Ask button stands in, and the one the toasts come up in, each
 * with the gap around it. Below 1024px both stand above the tab bar.
 */
export function corners(screenWidth: number): {
	button: Corner;
	toasts: Corner;
} {
	const wide = screenWidth >= WIDE_SCREEN;
	const side = wide ? 24 : 16;
	const height = (wide ? 24 : 120) + BUTTON_SIZE + REPLY_LIFT_GAP;
	return {
		button: { height, width: side + BUTTON_SIZE + REPLY_LIFT_GAP },
		toasts: {
			height,
			width:
				screenWidth < TOAST_FULL_WIDTH
					? screenWidth
					: side + TOAST_WIDTH + REPLY_LIFT_GAP,
		},
	};
}

/** Cuts the screen down to a corner, as an observer's `rootMargin`. */
export function cornerMargin(
	corner: Corner,
	screen: { height: number; width: number }
): string {
	const top = Math.max(0, Math.round(screen.height - corner.height));
	const left = Math.max(0, Math.round(screen.width - corner.width));
	return `-${top}px 0px 0px -${left}px`;
}

/** Whether a box on the screen lies in a corner, even partly. */
export function reachesInto(
	corner: Corner,
	box: {
		bottom: number;
		height: number;
		left: number;
		right: number;
		top: number;
	},
	screen: { height: number; width: number }
): boolean {
	return (
		box.height > 0 &&
		box.bottom > screen.height - corner.height &&
		box.top < screen.height &&
		box.right > screen.width - corner.width &&
		box.left < screen.width
	);
}

/**
 * How far the Ask button or the toasts step up: the height of the tallest box
 * in their corner plus a gap, and nothing when the corner is free.
 */
export function replyLift(heights: Iterable<number>): number {
	let tallest = 0;
	for (const height of heights) {
		tallest = Math.max(tallest, height);
	}
	return tallest > 0 ? Math.round(tallest) + REPLY_LIFT_GAP : 0;
}

/** Whether Send can be pressed. */
export function canSendReply(body: string, saving: boolean): boolean {
	return body.trim().length > 0 && !saving;
}
