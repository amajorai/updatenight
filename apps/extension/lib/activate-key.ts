interface EscapePress {
	defaultPrevented: boolean;
	isComposing: boolean;
	key: string;
	keyCode: number;
}

/**
 * Escape that closes the popup. Not the one that closes the word list of an
 * input method (Chinese, Japanese, Korean), or one a menu or field has used.
 */
export function closesPopup(event: EscapePress): boolean {
	if (event.key !== "Escape" || event.defaultPrevented) return false;
	return !(event.isComposing || event.keyCode === 229);
}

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
