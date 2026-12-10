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

/**
 * How far the Ask button and the toasts step up: the height of the tallest
 * box in view plus a gap, and nothing when no box is in view.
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
