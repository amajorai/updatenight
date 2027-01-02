import { type NamedPlace, placeName } from "../names";
import { ariaKeys, type KeyPress, keyText, pressed, strokesOf } from "./keys";

/**
 * Where a shortcut works.
 *
 *   always  on every page, also while typing and over a dialog
 *   page    on the page itself: not while typing, not behind a dialog
 *   item    the same, and also on an entry that is open over a list
 *   own     only in the part of the page that handles it, such as the video
 *           player or the composer; the list says its keys, the part acts
 */
export type ShortcutScope = "always" | "item" | "own" | "page";

export type ShortcutGroup =
	| "Everywhere"
	| "Go to"
	| "Lists and items"
	| "Video, after a click on it"
	| "While you write";

export interface Shortcut {
	group: ShortcutGroup;
	/** Each way to press it: "mod+k", "?", or a sequence, "g n". */
	keys: readonly string[];
	/** What it does, in the words of the button or the page. */
	label: string;
	/** The page it opens. */
	path?: NamedPlace | "/";
	/** Held down, the keys go on and on. */
	repeats?: boolean;
	scope: ShortcutScope;
	/** More words that find it in a search. */
	words?: string;
}

function goTo(letter: string, path: NamedPlace | "/", words?: string) {
	return {
		group: "Go to",
		keys: [`g ${letter}`],
		label: path === "/" ? "Home" : placeName(path),
		path,
		scope: "page",
		words,
	} as const satisfies Shortcut;
}

const inVideo = { group: "Video, after a click on it", scope: "own" } as const;
const writing = { group: "While you write", scope: "own" } as const;
const inList = { group: "Lists and items", scope: "item" } as const;

/**
 * Every keyboard shortcut of the site. The keys themselves, the tooltips, the
 * menus, the commands of Ctrl+K and the list behind "?" all read this, so a
 * shortcut is added, changed or taken away here and nowhere else.
 */
export const SHORTCUTS = {
	search: {
		group: "Everywhere",
		keys: ["mod+k"],
		label: "Search",
		scope: "always",
		words: "find command menu",
	},
	help: {
		group: "Everywhere",
		keys: ["?"],
		label: "Keyboard shortcuts",
		scope: "item",
		words: "help keys hotkeys",
	},
	write: {
		group: "Everywhere",
		keys: ["c"],
		label: "Write a post",
		scope: "page",
		words: "compose new create",
	},
	bar: {
		group: "Everywhere",
		keys: ["/"],
		label: "Write in the bar at the bottom",
		scope: "page",
		words: "post reply search composer",
	},

	"go.home": goTo("h", "/", "feed"),
	"go.directory": goTo("d", "/directory", "tools skills mcp"),
	"go.news": goTo("n", "/news", "stories"),
	"go.projects": goTo("p", "/projects"),
	"go.launches": goTo("l", "/launches"),
	"go.people": goTo("t", "/talent", "talent"),
	"go.stacks": goTo("s", "/stacks"),
	"go.challenges": goTo("e", "/events", "events"),
	"go.jobs": goTo("j", "/jobs"),
	"go.leaderboard": goTo("r", "/leaderboard", "ranking"),
	"go.saved": goTo("b", "/library", "library bookmarks"),
	"go.messages": goTo("m", "/messages", "inbox"),
	"go.insights": goTo("i", "/insights", "views"),
	"go.profile": goTo("y", "/profile", "you"),
	"go.account": goTo("a", "/account", "settings"),

	"list.next": {
		...inList,
		keys: ["j"],
		label: "Next item",
		repeats: true,
		words: "down",
	},
	"list.previous": {
		...inList,
		keys: ["k"],
		label: "Previous item",
		repeats: true,
		words: "up",
	},
	"list.arrows": {
		...inList,
		keys: ["down", "up", "left", "right"],
		label: "Move on from the chosen item",
		repeats: true,
	},
	"list.open": {
		...inList,
		keys: ["enter"],
		label: "Open the chosen item",
		scope: "own",
	},
	"item.like": { ...inList, keys: ["l"], label: "Like", words: "heart" },
	"item.save": { ...inList, keys: ["s"], label: "Save", words: "bookmark" },

	"composer.send": { ...writing, keys: ["mod+enter"], label: "Send" },
	"composer.size": {
		...writing,
		keys: ["mod+shift+e"],
		label: "Write in a larger box, or move it back",
	},
	"composer.mode": {
		...writing,
		keys: ["tab"],
		label: "Next tab of the bar, while it is empty",
	},
	"article.save": { ...writing, keys: ["mod+s"], label: "Save the draft" },
	"article.bold": { ...writing, keys: ["mod+b"], label: "Bold" },
	"article.italic": { ...writing, keys: ["mod+i"], label: "Italic" },
	"article.link": { ...writing, keys: ["mod+k"], label: "Add a link" },

	"video.play": { ...inVideo, keys: ["space", "k"], label: "Play or pause" },
	"video.mute": { ...inVideo, keys: ["m"], label: "Sound on or off" },
	"video.full": { ...inVideo, keys: ["f"], label: "Full screen" },
	"video.back": { ...inVideo, keys: ["left"], label: "Back a little" },
	"video.forward": { ...inVideo, keys: ["right"], label: "Forward a little" },
	"video.louder": { ...inVideo, keys: ["up"], label: "Louder" },
	"video.quieter": { ...inVideo, keys: ["down"], label: "Quieter" },
	"video.part": {
		...inVideo,
		keys: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
		label: "Jump to a tenth of the video",
	},
} as const satisfies Record<string, Shortcut>;

export type ShortcutId = keyof typeof SHORTCUTS;

export const SHORTCUT_IDS = Object.keys(SHORTCUTS) as ShortcutId[];

export function shortcutOf(id: ShortcutId): Shortcut {
	return SHORTCUTS[id];
}

/** Whether a key press is this shortcut, for a part that handles its own. */
export function isShortcut(event: KeyPress, id: ShortcutId): boolean {
	return shortcutOf(id).keys.some((keys) => {
		const [stroke, ...rest] = strokesOf(keys);
		return stroke !== undefined && rest.length === 0 && pressed(event, stroke);
	});
}

/** The keys of a shortcut in a line of text: "G then N" or "Ctrl+K". */
export function shortcutText(id: ShortcutId, mac = false): string {
	return keyText(shortcutOf(id).keys[0] ?? "", mac);
}

/** A tooltip with the keys behind its words: "Save (S)". */
export function withKeys(words: string, id: ShortcutId, mac = false): string {
	return `${words} (${shortcutText(id, mac)})`;
}

/** The keys of a shortcut for `aria-keyshortcuts`. */
export function shortcutAria(id: ShortcutId): string | undefined {
	return ariaKeys(shortcutOf(id).keys[0] ?? "");
}

/** The shortcut that opens a page, if it has one. */
export function shortcutTo(path: string): ShortcutId | undefined {
	return SHORTCUT_IDS.find((id) => shortcutOf(id).path === path);
}

/** Whether the words somebody typed find the shortcut. */
export function isFound(id: ShortcutId, query: string): boolean {
	const { group, keys, label, words = "" } = shortcutOf(id);
	const text = [label, words, group, ...keys.map((one) => keyText(one, false))]
		.join(" ")
		.toLowerCase();
	return query
		.toLowerCase()
		.split(" ")
		.every((word) => text.includes(word));
}
