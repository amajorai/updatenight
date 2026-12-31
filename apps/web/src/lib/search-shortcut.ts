/** One letter of another script, such as Russian, Greek or Hebrew. */
const OTHER_SCRIPT_LETTER = /^(?!\p{Script=Latin})[\p{L}\p{M}]$/u;

/**
 * Ctrl+K, or Cmd+K on a Mac. Caps Lock makes the key a "K". A keyboard of
 * another script has no k, so there the place of the key counts. On a Latin
 * keyboard only the letter counts: with Dvorak, that place types a "t".
 */
export function isSearchShortcut(event: KeyboardEvent): boolean {
	if (
		!(event.metaKey || event.ctrlKey) ||
		event.altKey ||
		event.shiftKey ||
		// The keys belong to the word an IME is putting together.
		event.isComposing ||
		event.keyCode === 229
	) {
		return false;
	}
	return (
		event.key.toLowerCase() === "k" ||
		(event.code === "KeyK" && OTHER_SCRIPT_LETTER.test(event.key))
	);
}

/**
 * Runs `act` for the search shortcut, unless the page already used the keys:
 * in the text of an article they make a link. Returns how to stop.
 *
 * Give it the document. React listens there too, and from before any effect
 * runs, so the key handlers of the page come first.
 */
export function listenForSearchShortcut(
	target: EventTarget,
	act: () => void
): () => void {
	function onKeyDown(event: Event) {
		if (event.defaultPrevented || !isSearchShortcut(event as KeyboardEvent)) {
			return;
		}
		event.preventDefault();
		// Keys held down come again, after the focus moved to a new window.
		if (!(event as KeyboardEvent).repeat) {
			act();
		}
	}
	target.addEventListener("keydown", onKeyDown);
	return () => target.removeEventListener("keydown", onKeyDown);
}
