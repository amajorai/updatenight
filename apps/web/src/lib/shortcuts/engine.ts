import { type KeyPress, pressed, strokesOf } from "./keys";
import {
	SHORTCUT_IDS,
	type ShortcutId,
	type ShortcutScope,
	shortcutOf,
} from "./list";
import { lookAt, type Place } from "./place";

/** How long the second key of a sequence may take. */
export const SEQUENCE_MS = 1500;

const MODIFIERS = new Set([
	"Alt",
	"AltGraph",
	"CapsLock",
	"Control",
	"Meta",
	"Shift",
]);

/** What a part of the page does for a shortcut while it is there. */
export interface ShortcutAction {
	/**
	 * Left out when the part handles the keys itself: the shortcut is then only
	 * in the list behind "?". An answer of false leaves the keys to the page.
	 */
	run?: (event?: KeyboardEvent) => unknown;
	/** Whether it does something right now. */
	works?: () => boolean;
}

/** The scopes that a place lets through. */
function fits(scope: ShortcutScope, { layer, typing }: Place): boolean {
	if (scope === "always") {
		return true;
	}
	if (typing || layer === "covered") {
		return false;
	}
	return layer === "page" || scope !== "page";
}

/**
 * The keys of the site: what acts on them, and the one listener. There is one
 * for the whole site (`shortcuts`); the tests make their own.
 */
export function createShortcuts({
	look = lookAt,
	now = Date.now,
}: {
	look?: (event: Event) => Place;
	now?: () => number;
} = {}) {
	const held = new Map<ShortcutId, ShortcutAction[]>();
	/** The first key of a sequence, while the second may still come. */
	let started: { key: string; until: number } | null = null;

	/** The newest action of a shortcut that works right now. */
	function actionOf(id: ShortcutId): ShortcutAction | undefined {
		return held.get(id)?.findLast(({ works }) => works?.() !== false);
	}

	/** Acts, and keeps the keys from the browser when they were used. */
	function act(event: KeyboardEvent, id: ShortcutId, action: ShortcutAction) {
		// Keys held down come again, after the focus moved to a new window.
		if (event.repeat && !shortcutOf(id).repeats) {
			event.preventDefault();
			return;
		}
		if (action.run?.(event) !== false) {
			event.preventDefault();
		}
	}

	/** The shortcut whose keys `matches` knows, with what acts on it here. */
	function find(place: Place, matches: (keys: string) => boolean) {
		for (const id of SHORTCUT_IDS) {
			const { keys, scope } = shortcutOf(id);
			if (held.has(id) && fits(scope, place) && keys.some(matches)) {
				const action = actionOf(id);
				if (action?.run) {
					return { action, id };
				}
			}
		}
		return null;
	}

	function onKeyDown(event: KeyboardEvent) {
		if (
			event.defaultPrevented ||
			// The keys belong to the word an IME is putting together.
			event.isComposing ||
			event.keyCode === 229 ||
			MODIFIERS.has(event.key)
		) {
			return;
		}
		const place = look(event);
		const first = started && started.until > now() ? started.key : null;
		started = null;
		const plain = !(event.ctrlKey || event.metaKey || event.altKey);
		if (first && plain) {
			const second = find(place, (keys) => isSecond(event, keys, first));
			if (second) {
				act(event, second.id, second.action);
				return;
			}
			// A wrong second key does nothing: "G L" must not like a post where
			// there is no page behind it. Another G starts again.
		}
		const sequence = find(place, (keys) => isFirst(event, keys));
		if (sequence) {
			started = { key: firstKey(sequence.id), until: now() + SEQUENCE_MS };
			return;
		}
		if (first && plain) {
			return;
		}
		const single = find(place, (keys) => isSingle(event, keys));
		if (single) {
			act(event, single.id, single.action);
		}
	}

	return {
		/** Adds what acts on a shortcut. Returns how to take it away. */
		add(id: ShortcutId, action: ShortcutAction): () => void {
			held.set(id, [...(held.get(id) ?? []), action]);
			return () => {
				const left = held.get(id)?.filter((one) => one !== action) ?? [];
				if (left.length > 0) {
					held.set(id, left);
				} else {
					held.delete(id);
				}
			};
		},
		/**
		 * Listens for the keys. Give it the document. React listens there too,
		 * and from before any effect runs, so the key handlers of the page come
		 * first. Returns how to stop.
		 */
		listen(target: EventTarget): () => void {
			const listener = (event: Event) => onKeyDown(event as KeyboardEvent);
			target.addEventListener("keydown", listener);
			return () => target.removeEventListener("keydown", listener);
		},
		/** Does what the keys would do: for a menu row or a command. */
		run(id: ShortcutId): void {
			actionOf(id)?.run?.();
		},
		/** The shortcuts that work on such a layer right now, in list order. */
		working(layer: Place["layer"]): ShortcutId[] {
			return SHORTCUT_IDS.filter(
				(id) =>
					fits(shortcutOf(id).scope, { layer, typing: false }) &&
					actionOf(id) !== undefined
			);
		},
	};
}

function isSingle(event: KeyPress, keys: string): boolean {
	const [stroke, ...rest] = strokesOf(keys);
	return stroke !== undefined && rest.length === 0 && pressed(event, stroke);
}

function isFirst(event: KeyPress, keys: string): boolean {
	const [stroke, ...rest] = strokesOf(keys);
	return stroke !== undefined && rest.length > 0 && pressed(event, stroke);
}

function isSecond(event: KeyPress, keys: string, first: string): boolean {
	const [start, stroke] = strokesOf(keys);
	return start?.key === first && stroke !== undefined && pressed(event, stroke);
}

function firstKey(id: ShortcutId): string {
	return strokesOf(shortcutOf(id).keys[0] ?? "")[0]?.key ?? "";
}

export const shortcuts = createShortcuts();
