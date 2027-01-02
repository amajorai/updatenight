/** Which way a key moves through a list. */
export type Direction = "down" | "left" | "next" | "previous" | "right" | "up";

/** Where a row stands in the window. */
export interface Box {
	bottom: number;
	left: number;
	top: number;
}

/** Whether `other` is on the line of `from`, beside it. */
function isBeside(from: Box, other: Box): boolean {
	const half = Math.min(from.bottom - from.top, other.bottom - other.top) / 2;
	return Math.abs(other.top - from.top) < half;
}

function isOnTheWay(from: Box, other: Box, direction: Direction): boolean {
	const beside = isBeside(from, other);
	switch (direction) {
		case "left":
			return beside && other.left < from.left;
		case "right":
			return beside && other.left > from.left;
		case "up":
			return !beside && other.top < from.top;
		default:
			return !beside && other.top > from.top;
	}
}

/**
 * The row a key goes to from `at`, or -1 at the end. J and K follow the order
 * of the list; an arrow goes the way it points, so that it also works in a
 * grid of cards.
 */
export function stepFrom(
	boxes: readonly Box[],
	at: number,
	direction: Direction
): number {
	if (direction === "next") {
		return at + 1 < boxes.length ? at + 1 : -1;
	}
	if (direction === "previous") {
		return at - 1;
	}
	const from = boxes[at];
	let nearest = -1;
	let least = Number.POSITIVE_INFINITY;
	for (const [index, box] of boxes.entries()) {
		if (from && index !== at && isOnTheWay(from, box, direction)) {
			const way = Math.abs(box.top - from.top) + Math.abs(box.left - from.left);
			if (way < least) {
				least = way;
				nearest = index;
			}
		}
	}
	return nearest;
}

/**
 * The row to begin with: the first that starts in the window, else the one
 * that fills it, else none.
 */
export function firstInView(boxes: readonly Box[], height: number): number {
	const starts = boxes.findIndex(({ top }) => top >= 0 && top < height);
	return starts < 0
		? boxes.findIndex(({ bottom, top }) => top < height && bottom > 0)
		: starts;
}
