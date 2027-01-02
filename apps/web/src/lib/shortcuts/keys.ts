/** One letter of another script, such as Russian, Greek or Hebrew. */
const OTHER_SCRIPT_LETTER = /^(?!\p{Script=Latin})[\p{L}\p{M}]$/u;
const LETTER = /^[a-z]$/;

/** The parts of a key press the shortcuts look at, React's or the browser's. */
export interface KeyPress {
	altKey: boolean;
	code: string;
	ctrlKey: boolean;
	key: string;
	metaKey: boolean;
	shiftKey: boolean;
}

/** What the list calls the keys that type nothing. */
const NAMES: Record<string, string> = {
	" ": "space",
	ArrowDown: "down",
	ArrowLeft: "left",
	ArrowRight: "right",
	ArrowUp: "up",
	Enter: "enter",
	Tab: "tab",
};

/** How those keys look on a key cap. */
const CAPS: Record<string, string> = {
	down: "↓",
	enter: "Enter",
	left: "←",
	right: "→",
	space: "Space",
	tab: "Tab",
	up: "↑",
};

/** And how `aria-keyshortcuts` spells them. */
const ARIA: Record<string, string> = {
	down: "ArrowDown",
	enter: "Enter",
	left: "ArrowLeft",
	right: "ArrowRight",
	space: "Space",
	tab: "Tab",
	up: "ArrowUp",
};

/** The name of the pressed key as the list writes it: "k", "up", "space". */
export function keyName(key: string): string {
	return NAMES[key] ?? key.toLowerCase();
}

/** One press of the list, taken apart: "mod+shift+e". */
interface Stroke {
	key: string;
	mod: boolean;
	shift: boolean;
}

/**
 * Takes the keys of the list apart. A space is between the presses of a
 * sequence ("g n"), a plus between the keys of one press ("mod+k"). "mod" is
 * Ctrl, and the Command key on a Mac.
 */
export function strokesOf(keys: string): Stroke[] {
	return keys.split(" ").map((stroke) => {
		const parts = stroke.split("+");
		return {
			key: parts.at(-1) ?? "",
			mod: parts.includes("mod"),
			shift: parts.includes("shift"),
		};
	});
}

/**
 * Whether the pressed keys are this stroke. Caps Lock makes a "k" a "K". A
 * keyboard of another script has no k, so there the place of the key counts.
 * On a Latin keyboard only the letter counts: with Dvorak, that place types a
 * "t". Signs such as ? and / need Shift on some keyboards and not on others,
 * so Shift does not count for them.
 */
export function pressed(event: KeyPress, { key, mod, shift }: Stroke): boolean {
	if (event.altKey || mod !== Boolean(event.ctrlKey || event.metaKey)) {
		return false;
	}
	const letter = LETTER.test(key);
	if ((letter || key in CAPS || shift) && shift !== Boolean(event.shiftKey)) {
		return false;
	}
	return (
		keyName(event.key) === key ||
		(letter &&
			event.code === `Key${key.toUpperCase()}` &&
			OTHER_SCRIPT_LETTER.test(event.key))
	);
}

/** The key caps of each press: [["G"], ["N"]], [["Ctrl", "K"]] or [["⌘", "K"]]. */
export function keyCaps(keys: string, mac: boolean): string[][] {
	return strokesOf(keys).map(({ key, mod, shift }) => {
		const held = mac
			? [shift && "⇧", mod && "⌘"]
			: [mod && "Ctrl", shift && "Shift"];
		return [
			...held.filter((cap) => cap !== false),
			CAPS[key] ?? key.toUpperCase(),
		];
	});
}

/** The keys in a line of text: "G then N", "Ctrl+K" or "⌘K". */
export function keyText(keys: string, mac: boolean): string {
	return keyCaps(keys, mac)
		.map((caps) => caps.join(mac ? "" : "+"))
		.join(" then ");
}

/** For `aria-keyshortcuts`, which has no way to write a sequence. */
export function ariaKeys(keys: string): string | undefined {
	const [first, ...rest] = strokesOf(keys);
	if (!first || rest.length > 0) {
		return;
	}
	const { key, mod, shift } = first;
	const name = ARIA[key] ?? key.toUpperCase();
	const end = shift ? `Shift+${name}` : name;
	return mod ? `Control+${end} Meta+${end}` : end;
}
