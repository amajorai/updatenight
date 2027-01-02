import { FOLLOW_TARGET_KINDS, type FollowTargetKind } from "@updatenight/types";
import { authReturnPath } from "@/src/lib/auth-return-path";
import { isBarePage } from "@/src/lib/nav";
import { ONBOARDING_PATH } from "@/src/lib/self-library";

/**
 * What a signed-out person pressed (Save, Like, Follow), kept while they
 * sign in or create an account, and done once when they are back on the page
 * they were on. It is kept in this tab only, for half an hour, and is never
 * read from an address: a link somebody else made cannot bring an action.
 */
export type PendingAction =
	| { do: "follow"; key: string; kind: FollowTargetKind; name?: string }
	| { do: "like-item"; id: string; type: "entry" | "news" }
	| { do: "like-post"; id: string }
	| { do: "message"; handle: string; name?: string }
	| { do: "post" }
	| { do: "react"; emoji: string; id: string }
	| { do: "reply"; to: { handle: string; id: string } | null }
	| { do: "save-entry"; id: string; name?: string }
	| { do: "save-item"; id: string; type: "news" | "post" }
	| { do: "vote"; id: string }
	/** The session ended while sending: only opens the box again. */
	| { do: "write" };

export interface KeptAction {
	action: PendingAction;
	at: number;
	/** The page the person was on, where it is done. */
	path: string;
}

export const PENDING_ACTION_KEY = "un:pending-action";
export const PENDING_ACTION_MS = 30 * 60_000;

const OBJECT_ID = /^[a-f\d]{24}$/i;
const HANDLE = /^[\w-]{1,60}$/;
const PATH_MAX = 2000;
const NAME_MAX = 120;
const KEY_MAX = 120;
const EMOJI_MAX = 32;

type Loose = Record<string, unknown>;

const isLoose = (value: unknown): value is Loose =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is string =>
	typeof value === "string" && OBJECT_ID.test(value);

const isHandle = (value: unknown): value is string =>
	typeof value === "string" && HANDLE.test(value);

const isShort = (value: unknown, max: number): value is string =>
	typeof value === "string" && value.length > 0 && value.length <= max;

/** The name of what was pressed, left out when it is not a usable one. */
function named(value: Loose): { name?: string } {
	return isShort(value.name, NAME_MAX) ? { name: value.name } : {};
}

function followOf(value: Loose): PendingAction | null {
	const { key } = value;
	const kind = FOLLOW_TARGET_KINDS.find((one) => one === value.kind);
	// "." and ".." would lead to another address of the API.
	return kind && isShort(key, KEY_MAX) && key !== "." && key !== ".."
		? { do: "follow", key, kind, ...named(value) }
		: null;
}

function replyOf({ to }: Loose): PendingAction | null {
	if (to === null) {
		return { do: "reply", to };
	}
	return isLoose(to) && isId(to.id) && isHandle(to.handle)
		? { do: "reply", to: { handle: to.handle, id: to.id } }
		: null;
}

/** How each action is read back; anything that does not fit is dropped. */
const READERS: Record<
	PendingAction["do"],
	(value: Loose) => PendingAction | null
> = {
	follow: followOf,
	"like-item": ({ id, type }) =>
		isId(id) && (type === "entry" || type === "news")
			? { do: "like-item", id, type }
			: null,
	"like-post": ({ id }) => (isId(id) ? { do: "like-post", id } : null),
	message: (value) =>
		isHandle(value.handle)
			? { do: "message", handle: value.handle, ...named(value) }
			: null,
	post: () => ({ do: "post" }),
	react: ({ emoji, id }) =>
		isId(id) && isShort(emoji, EMOJI_MAX) ? { do: "react", emoji, id } : null,
	reply: replyOf,
	"save-entry": (value) =>
		isId(value.id) ? { do: "save-entry", id: value.id, ...named(value) } : null,
	"save-item": ({ id, type }) =>
		isId(id) && (type === "news" || type === "post")
			? { do: "save-item", id, type }
			: null,
	vote: ({ id }) => (isId(id) ? { do: "vote", id } : null),
	write: () => ({ do: "write" }),
};

function actionOf(value: unknown): PendingAction | null {
	if (!(isLoose(value) && typeof value.do === "string")) {
		return null;
	}
	return Object.hasOwn(READERS, value.do)
		? READERS[value.do as PendingAction["do"]](value)
		: null;
}

/** A page of this site that is not itself a sign-in page. */
function isPagePath(path: unknown): path is string {
	return (
		isShort(path, PATH_MAX) &&
		authReturnPath(path) === path &&
		!isBarePage(pathnameOf(path)) &&
		pathnameOf(path) !== ONBOARDING_PATH
	);
}

export function pathnameOf(path: string): string {
	return new URL(path, "https://updatenight.invalid").pathname;
}

/** What was kept, when it is whole and not too old. */
export function keptActionOf(
	stored: string | null,
	now: number
): KeptAction | null {
	if (!stored) {
		return null;
	}
	try {
		const kept: unknown = JSON.parse(stored);
		if (!(isLoose(kept) && typeof kept.at === "number")) {
			return null;
		}
		const { at, path } = kept;
		const action = actionOf(kept.action);
		return action &&
			isPagePath(path) &&
			now >= at &&
			now - at <= PENDING_ACTION_MS
			? { action, at, path }
			: null;
	} catch {
		return null;
	}
}

/**
 * Where the action that was kept in this very page load stands: "asked" when
 * it was pressed, "seen" once a sign-in page was shown for it. Null after a
 * new load, which is what every sign in ends with.
 */
export type AskedHere = "asked" | "seen" | null;

let askedHere: AskedHere = null;

export function actionAskedHere(): AskedHere {
	return askedHere;
}

/** A sign-in page is on screen for the action pressed in this page load. */
export function signInShown(): void {
	if (askedHere === "asked") {
		askedHere = "seen";
	}
}

/** Keeps what was pressed on `path`. The last press wins. */
export function rememberAction(action: PendingAction, path: string): void {
	try {
		const kept: KeptAction = {
			action,
			at: Date.now(),
			path: authReturnPath(path),
		};
		window.sessionStorage.setItem(PENDING_ACTION_KEY, JSON.stringify(kept));
		askedHere = "asked";
	} catch {
		// Storage is off: the person signs in and presses once more.
	}
}

/** What is kept now, without taking it. */
export function peekAction(): KeptAction | null {
	if (typeof window === "undefined") {
		return null;
	}
	try {
		return keptActionOf(
			window.sessionStorage.getItem(PENDING_ACTION_KEY),
			Date.now()
		);
	} catch {
		return null;
	}
}

export function forgetAction(): void {
	askedHere = null;
	try {
		window.sessionStorage.removeItem(PENDING_ACTION_KEY);
	} catch {
		// Storage is off: nothing was kept.
	}
}

/** Takes what is kept: gone before it is done, so it is never done twice. */
export function takeAction(): KeptAction | null {
	const kept = peekAction();
	forgetAction();
	return kept;
}

/**
 * The action a sign-in page is about: the one kept for the page it leads back
 * to. Another `redirect` is another visit, and says nothing of it.
 */
export function pendingActionFor(
	redirect: string | undefined
): PendingAction | null {
	const kept = redirect ? peekAction() : null;
	return kept && kept.path === redirect ? kept.action : null;
}

/** Where the onboarding of a new account leads on to, null without an action. */
export function pendingReturnPath(): string | null {
	return peekAction()?.path ?? null;
}

/**
 * What to do with a kept action on the page that shows now:
 * - "wait" while the person signs in, picks what they love, or the session is
 *   not read yet;
 * - "run" in a new page load, signed in, on the page it was pressed on;
 * - "drop" in every other case: they closed the sign-in page, came back
 *   signed out, or went somewhere else.
 */
export function pendingStep({
	asked,
	kept,
	pathname,
	signedIn,
}: {
	asked: AskedHere;
	kept: Pick<KeptAction, "path">;
	pathname: string;
	/** Null while the session is not known. */
	signedIn: boolean | null;
}): "drop" | "run" | "wait" {
	if (isBarePage(pathname) || pathname === ONBOARDING_PATH) {
		return "wait";
	}
	if (asked !== null) {
		return asked === "seen" ? "drop" : "wait";
	}
	if (signedIn === null) {
		return "wait";
	}
	return signedIn && pathnameOf(kept.path) === pathname ? "run" : "drop";
}
