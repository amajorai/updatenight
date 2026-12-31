/** The cursor of a text field, or the part of its text that is selected. */
export interface TextPlace {
	end: number;
	start: number;
}

/**
 * A text with `piece` put in at the cursor, in place of what is selected, and
 * where the cursor is after it. Null when that is over the limit, so a piece
 * is never cut.
 */
export function insertText(
	text: string,
	{ end, start }: TextPlace,
	piece: string,
	max: number
): { cursor: number; text: string } | null {
	const next = text.slice(0, start) + piece + text.slice(end);
	return next.length > max
		? null
		: { cursor: start + piece.length, text: next };
}
