import type { KeyboardEvent } from "react";

/** What the open @ list does with a key; true when it took the key. */
export interface MentionKeys {
	onKey: (event: KeyboardEvent) => boolean;
	/** Tab comes through the editor, which has its own use for it in a list. */
	onTab: () => boolean;
}

const byEditor = new WeakMap<object, MentionKeys>();

export function mentionKeys(editor: object): MentionKeys | undefined {
	return byEditor.get(editor);
}

/** Hands the keys of an editor to its open list. Returns how to end that. */
export function holdMentionKeys(editor: object, keys: MentionKeys): () => void {
	byEditor.set(editor, keys);
	return () => {
		if (byEditor.get(editor) === keys) {
			byEditor.delete(editor);
		}
	};
}

/** A key typed while an IME is still putting a word together. */
function isComposing(event: KeyboardEvent): boolean {
	return event.nativeEvent.isComposing || event.keyCode === 229;
}

/** What a key means to the list, or null for a key that is not its own. */
export function mentionKeyAction(
	event: KeyboardEvent
): "close" | "down" | "pick" | "up" | null {
	const held = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
	if (held || isComposing(event)) {
		return null;
	}
	switch (event.key) {
		case "ArrowDown":
			return "down";
		case "ArrowUp":
			return "up";
		case "Enter":
		case "Tab":
			return "pick";
		case "Escape":
			return "close";
		default:
			return null;
	}
}
