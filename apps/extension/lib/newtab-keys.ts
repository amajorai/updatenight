// The keyboard shortcuts of the new tab page: what each key does, and the words
// for it. The keys themselves and the list behind "?" both read KEYS. They are
// the keys of the website (apps/web/src/lib/shortcuts/list.ts), so a person
// learns them once. Kept here as a small copy, because the store wants the
// extension's source to build on its own.

export type KeyId =
	| "clear"
	| "directory"
	| "help"
	| "home"
	| "move"
	| "news"
	| "next"
	| "open"
	| "openTab"
	| "previous"
	| "saved"
	| "search";

interface Key {
	id: KeyId;
	/** Each way to press it. A space is between the two presses of "g n". */
	keys: readonly string[];
	label: string;
	/** The browser or the element with the focus does it, not our listener. */
	own?: true;
}

export const KEYS: readonly Key[] = [
	{ id: "search", keys: ["/"], label: "Search" },
	{ id: "next", keys: ["j"], label: "Next item" },
	{ id: "previous", keys: ["k"], label: "Previous item" },
	{ id: "move", keys: ["up", "down", "left", "right"], label: "Move on from the chosen item" },
	{ id: "open", keys: ["enter"], label: "Open the chosen item", own: true },
	{ id: "openTab", keys: ["mod+enter"], label: "Open it in a new tab", own: true },
	{ id: "clear", keys: ["escape"], label: "Clear the search" },
	{ id: "home", keys: ["g h"], label: "Go to Update Night" },
	{ id: "news", keys: ["g n"], label: "Go to News" },
	{ id: "directory", keys: ["g d"], label: "Go to the directory" },
	{ id: "saved", keys: ["g b"], label: "Go to Saved" },
	{ id: "help", keys: ["?"], label: "Keyboard shortcuts" },
];

/** How long the second key of "g n" may take. */
export const SEQUENCE_MS = 1500;

/** The parts of a key press the shortcuts look at. */
export interface KeyPress {
	altKey: boolean;
	code: string;
	ctrlKey: boolean;
	key: string;
	metaKey: boolean;
	shiftKey: boolean;
}

const NAMES: Record<string, string> = {
	ArrowDown: "down",
	ArrowLeft: "left",
	ArrowRight: "right",
	ArrowUp: "up",
};
const CAPS: Record<string, string> = {
	down: "↓",
	enter: "Enter",
	escape: "Esc",
	left: "←",
	right: "→",
	up: "↑",
};
/** One letter of another script, such as Russian or Greek. */
const OTHER_SCRIPT = /^(?!\p{Script=Latin})\p{L}$/u;

/**
 * The name of the pressed key: "j", "down", "?". A keyboard of another script
 * has no j, so there the place of the key counts. Null with a key held that
 * makes it the browser's own shortcut.
 */
export function nameOf(event: KeyPress): string | null {
	if (event.altKey || event.ctrlKey || event.metaKey) return null;
	const placed = OTHER_SCRIPT.test(event.key) ? /^Key([A-Z])$/.exec(event.code)?.[1] : undefined;
	const name = NAMES[event.key] ?? (placed ?? event.key).toLowerCase();
	// Shift and a letter, or Shift and an arrow, mean something else.
	return event.shiftKey && (/^[a-z]$/.test(name) || event.key in NAMES) ? null : name;
}

/** What a key does, after `first` when that began a sequence. "first" begins one. */
export function keyFor(name: string, first: string | null): KeyId | "first" | null {
	const wanted = first ? `${first} ${name}` : name;
	const ours = KEYS.filter((key) => !key.own);
	const found = ours.find(({ keys }) => keys.includes(wanted));
	if (found) return found.id;
	return ours.some(({ keys }) => keys.some((key) => key.startsWith(`${name} `))) ? "first" : null;
}

/** The key caps of each press: [["G"], ["N"]], or [["⌘", "Enter"]] on a Mac. */
export function capsOf(keys: string, mac: boolean): string[][] {
	return keys.split(" ").map((press) =>
		press.split("+").map((part) => (part === "mod" ? (mac ? "⌘" : "Ctrl") : (CAPS[part] ?? part.toUpperCase())))
	);
}

export type Way = "down" | "left" | "next" | "previous" | "right" | "up";

/** Where an item stands in the window. */
export interface Box {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

const sameColumn = (a: Box, b: Box) => a.left < b.right && b.left < a.right;

/**
 * The item a key goes to from `at`, or -1 when there is none that way. J and K
 * follow the order of the page. An arrow goes the way it points: up and down
 * stay in the column, left and right go to the nearest item of the next one.
 */
export function stepFrom(boxes: readonly Box[], at: number, way: Way): number {
	if (way === "next") return at + 1 < boxes.length ? at + 1 : -1;
	if (way === "previous") return at - 1;
	const from = boxes[at];
	if (!from) return -1;
	let nearest = -1;
	let least = Number.POSITIVE_INFINITY;
	for (const [index, box] of boxes.entries()) {
		const fits = {
			down: sameColumn(from, box) && box.top > from.top,
			left: box.right <= from.left,
			right: box.left >= from.right,
			up: sameColumn(from, box) && box.top < from.top,
		}[way];
		const far = Math.abs(box.top - from.top);
		if (index !== at && fits && far < least) {
			least = far;
			nearest = index;
		}
	}
	return nearest;
}

/** The item to begin with: the first one that starts inside the window, else the first. */
export function firstOf(boxes: readonly Box[], height: number): number {
	const seen = boxes.findIndex(({ top }) => top >= 0 && top < height);
	return seen < 0 && boxes.length > 0 ? 0 : seen;
}
