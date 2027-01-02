import { useEffect, useRef } from "react";
import { WEB_BASE } from "@/lib/config";
import { firstOf, keyFor, nameOf, SEQUENCE_MS, stepFrom, type Way } from "@/lib/newtab-keys";
import { LIBRARY_URL } from "@/lib/self-library";

/** The stories, tools, saves and results: each is one link. */
const ITEMS = "main a.nt-story, main a.lib-item";

const PAGES = { directory: `${WEB_BASE}/directory`, home: WEB_BASE, news: `${WEB_BASE}/news`, saved: LIBRARY_URL };
const WAYS = { next: "next", previous: "previous" } as const;

/**
 * Moves the focus to the next item that way. The chosen item is the link with
 * the focus, so Enter opens it and Ctrl+Enter opens it in a new tab without
 * code of ours, and a screen reader says what it is. False when there is none.
 */
export function moveChoice(way: Way): boolean {
	const items = [...document.querySelectorAll<HTMLElement>(ITEMS)].filter((item) => item.getClientRects().length > 0);
	const boxes = items.map((item) => item.getBoundingClientRect());
	const at = items.findIndex((item) => item === document.activeElement);
	const item = items[at < 0 ? firstOf(boxes, window.innerHeight) : stepFrom(boxes, at, way)];
	item?.focus({ focusVisible: true, preventScroll: true } as FocusOptions);
	item?.scrollIntoView({ block: "nearest" });
	return item !== undefined;
}

interface Actions {
	/** Null while there is no search to clear. */
	clear: (() => void) | null;
	help: () => void;
	search: () => void;
}

export function useKeys(actions: Actions): void {
	const latest = useRef(actions);
	latest.current = actions;

	useEffect(() => {
		/** The first key of "g n", while the second may still come. */
		let started: { name: string; until: number } | null = null;

		/** False when the key is not for us after all. */
		function act(id: ReturnType<typeof keyFor>, name: string): boolean {
			const { clear, help, search } = latest.current;
			switch (id) {
				case "search":
					search();
					return true;
				case "help":
					help();
					return true;
				case "clear":
					clear?.();
					return clear !== null;
				case "next":
				case "previous":
					moveChoice(WAYS[id]);
					return true;
				case "move":
					// An arrow scrolls the page until an item is chosen.
					if (!document.activeElement?.matches(ITEMS)) return false;
					// Above the first item is the search.
					if (!moveChoice(name as Way) && name === "up") search();
					return true;
				case "directory":
				case "home":
				case "news":
				case "saved":
					location.assign(PAGES[id]);
					return true;
				default:
					return false;
			}
		}

		function onKeyDown(event: KeyboardEvent) {
			if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
			if (["Alt", "Control", "Meta", "Shift"].includes(event.key)) return;
			const first = started && started.until > Date.now() ? started.name : null;
			started = null;
			// The list of shortcuts is open, or somebody types.
			if (document.querySelector("dialog[open]") || event.target instanceof HTMLInputElement) return;
			const name = nameOf(event);
			if (name === null) return;
			const id = keyFor(name, first);
			if (id === "first") started = { name, until: Date.now() + SEQUENCE_MS };
			// Keys held down go on through the items, and do nothing else again.
			else if (event.repeat && id !== "next" && id !== "previous" && id !== "move") return;
			else if (act(id, name)) event.preventDefault();
		}

		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, []);
}
