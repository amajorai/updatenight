/** The list's width and the card's beside it, in pixels. */
export const LIST_WIDTH = 288;
const CARD_WIDTH = 320;
const LIST_HEIGHT = 320;
const LEAST_HEIGHT = 96;
/** Room kept free at the edge of the screen, and between list and words. */
const EDGE = 8;
const GAP = 6;
/** The names in the list line up with the word after the @. */
const INSET = 12;

export interface MentionPlace {
	bottom?: number;
	/** The side of the list with room for the card, if there is one. */
	card: "left" | "right" | null;
	left: number;
	maxHeight: number;
	right?: number;
	top?: number;
}

/** The part of the page that can be seen, above a phone's keyboard. */
export interface SeenArea {
	bottom: number;
	/** The height that `bottom` of a fixed box counts from. */
	height: number;
	top: number;
	width: number;
}

function cardSide(left: number, width: number): MentionPlace["card"] {
	if (left + LIST_WIDTH + CARD_WIDTH + EDGE * 2 <= width) {
		return "right";
	}
	return left >= CARD_WIDTH + EDGE * 2 ? "left" : null;
}

/** Under the @, or above it when there is more room there. */
export function placeList(
	at: { bottom: number; left: number; top: number },
	seen: SeenArea,
	phone: boolean
): MentionPlace {
	const below = seen.bottom - at.bottom - GAP - EDGE;
	const above = at.top - seen.top - GAP - EDGE;
	const up = below < LIST_HEIGHT && above > below;
	const maxHeight = Math.max(
		LEAST_HEIGHT,
		Math.min(LIST_HEIGHT, up ? above : below)
	);
	const vertical = up
		? { bottom: seen.height - at.top + GAP }
		: { top: at.bottom + GAP };
	if (phone) {
		return { ...vertical, card: null, left: EDGE, maxHeight, right: EDGE };
	}
	const left = Math.max(
		EDGE,
		Math.min(at.left - INSET, seen.width - LIST_WIDTH - EDGE)
	);
	return { ...vertical, card: cardSide(left, seen.width), left, maxHeight };
}

/** Whether two places are the same, so nothing has to be drawn again. */
export function samePlace(
	a: MentionPlace | null,
	b: MentionPlace | null
): boolean {
	if (!(a && b)) {
		return a === b;
	}
	return (
		a.bottom === b.bottom &&
		a.card === b.card &&
		a.left === b.left &&
		a.maxHeight === b.maxHeight &&
		a.right === b.right &&
		a.top === b.top
	);
}
