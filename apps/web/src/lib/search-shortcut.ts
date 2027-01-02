import { isShortcut } from "./shortcuts/list";

/**
 * Ctrl+K, or Cmd+K on a Mac, for a part of the page that uses the same keys
 * itself: in the text of an article they make a link. The header opens the
 * search with them (shortcuts/engine.ts).
 */
export function isSearchShortcut(event: KeyboardEvent): boolean {
	return (
		isShortcut(event, "search") &&
		// The keys belong to the word an IME is putting together.
		!event.isComposing &&
		event.keyCode !== 229
	);
}
