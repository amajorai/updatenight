interface KeyPress {
	currentTarget: unknown;
	key: string;
	preventDefault: () => void;
	target: unknown;
}

/**
 * Enter or Space on a card that acts as a button. A key pressed on a button
 * inside the card is for that button. Space must not scroll the list too.
 */
export function activates(event: KeyPress): boolean {
	if (event.target !== event.currentTarget) return false;
	if (event.key !== "Enter" && event.key !== " ") return false;
	event.preventDefault();
	return true;
}
