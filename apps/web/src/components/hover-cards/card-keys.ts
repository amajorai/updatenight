/** What a key does in a hover card: go to a stop, or back to its trigger. */
export type CardMove =
	| { stop: number }
	/** Back to the trigger, and the card's own handling goes on. */
	| "trigger"
	/** Out of the card: on from the trigger to what follows it on the page. */
	| "leave"
	/** The browser does its own thing. */
	| null;

/**
 * Where a key takes the focus. The card stands at the end of the page, so
 * Tab alone would never reach its buttons: Tab on the trigger goes into the
 * open card, and the last stop goes on from the trigger.
 */
export function cardMove({
	at,
	count,
	key,
	shiftKey,
}: {
	/** The stop with the focus, or -1 on the trigger. */
	at: number;
	/** The links and buttons in the card. */
	count: number;
	key: string;
	shiftKey: boolean;
}): CardMove {
	if (at < 0) {
		return key === "Tab" && !shiftKey && count > 0 ? { stop: 0 } : null;
	}
	if (key === "Escape") {
		return "trigger";
	}
	if (key !== "Tab") {
		return null;
	}
	if (shiftKey) {
		return at === 0 ? "trigger" : null;
	}
	return at === count - 1 ? "leave" : null;
}

/** The links and buttons of an open card that show, in their order. */
export function cardStops(card: HTMLElement | null): HTMLElement[] {
	if (!card) {
		return [];
	}
	return [
		...card.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
	].filter((stop) => stop.getClientRects().length > 0);
}
