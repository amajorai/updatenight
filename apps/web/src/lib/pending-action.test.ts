import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	actionAskedHere,
	forgetAction,
	keptActionOf,
	PENDING_ACTION_KEY,
	PENDING_ACTION_MS,
	type PendingAction,
	peekAction,
	pendingActionFor,
	pendingReturnPath,
	pendingStep,
	rememberAction,
	signInShown,
	takeAction,
} from "./pending-action";

const ID = "65f0c0ffee00000000000001";
const NOW = 1_800_000_000_000;
const SAVE: PendingAction = { do: "save-entry", id: ID, name: "Decepticon" };

const stored = (
	action: unknown,
	{
		at = NOW,
		path = "/tools/decepticon",
	}: { at?: unknown; path?: unknown } = {}
) => JSON.stringify({ action, at, path });

const actionOf = (action: unknown) =>
	keptActionOf(stored(action), NOW)?.action ?? null;

describe("reading a kept action", () => {
	test("gives back every action as it was pressed", () => {
		const actions: PendingAction[] = [
			SAVE,
			{ do: "save-entry", id: ID },
			{ do: "save-item", id: ID, type: "news" },
			{ do: "like-item", id: ID, type: "entry" },
			{ do: "like-post", id: ID },
			{ do: "react", emoji: "🚀", id: ID },
			{ do: "vote", id: ID },
			{ do: "follow", key: "acme", kind: "publisher", name: "Acme" },
			{ do: "message", handle: "ada", name: "Ada" },
			{ do: "reply", to: { handle: "ada", id: ID } },
			{ do: "reply", to: null },
			{ do: "post" },
			{ do: "write" },
		];
		for (const action of actions) {
			expect(actionOf(action)).toEqual(action);
		}
	});

	test("drops what does not fit, so nothing odd reaches the server", () => {
		for (const action of [
			null,
			"save-entry",
			[],
			{},
			{ do: "delete-account" },
			{ do: "toString" },
			{ do: "save-entry", id: "../admin" },
			{ do: "save-item", id: ID, type: "entry" },
			{ do: "like-item", id: ID, type: "post" },
			{ do: "follow", key: "..", kind: "person" },
			{ do: "follow", key: "acme", kind: "admin" },
			{ do: "message", handle: "a/b" },
			{ do: "react", emoji: "", id: ID },
			{ do: "reply", to: { handle: "ada", id: "1" } },
			{ do: "reply" },
		]) {
			expect(actionOf(action)).toBeNull();
		}
	});

	test("keeps only the fields it knows, and a name that is one", () => {
		expect(actionOf({ ...SAVE, collectionIds: ["x"], name: 4 })).toEqual({
			do: "save-entry",
			id: ID,
		});
		expect(actionOf({ ...SAVE, name: "a".repeat(121) })).toEqual({
			do: "save-entry",
			id: ID,
		});
	});

	test("is too old after half an hour, and never from the future", () => {
		const text = stored(SAVE);
		expect(keptActionOf(text, NOW + PENDING_ACTION_MS)).not.toBeNull();
		expect(keptActionOf(text, NOW + PENDING_ACTION_MS + 1)).toBeNull();
		expect(keptActionOf(text, NOW - 1)).toBeNull();
		expect(keptActionOf(stored(SAVE, { at: "now" }), NOW)).toBeNull();
	});

	test("belongs to a page of this site that is not a sign-in page", () => {
		const on = (path: unknown) => keptActionOf(stored(SAVE, { path }), NOW);
		expect(on("/news?page=2#replies")?.path).toBe("/news?page=2#replies");
		for (const path of [
			"https://evil.example/",
			"//evil.example",
			"/\\evil.example",
			"/login?redirect=%2F",
			"/signup",
			"/onboarding",
			"",
			7,
		]) {
			expect(on(path)).toBeNull();
		}
	});

	test("broken text is nothing", () => {
		expect(keptActionOf(null, NOW)).toBeNull();
		expect(keptActionOf("{", NOW)).toBeNull();
		expect(keptActionOf("null", NOW)).toBeNull();
	});
});

describe("what to do with it on the page that shows", () => {
	const step = (
		over: Partial<Parameters<typeof pendingStep>[0]> = {}
	): string =>
		pendingStep({
			asked: null,
			kept: { path: "/news?page=2#replies" },
			pathname: "/news",
			signedIn: true,
			...over,
		});

	test("is done signed in, after a new load, on the page it was pressed on", () => {
		expect(step()).toBe("run");
	});

	test("waits for the session, the sign-in pages and the onboarding", () => {
		expect(step({ signedIn: null })).toBe("wait");
		for (const pathname of [
			"/login",
			"/signup",
			"/forgot-password",
			"/onboarding",
		]) {
			expect(step({ pathname })).toBe("wait");
			expect(step({ asked: "seen", pathname, signedIn: false })).toBe("wait");
		}
	});

	test("is dropped for somebody signed out, or on another page", () => {
		expect(step({ signedIn: false })).toBe("drop");
		expect(step({ pathname: "/" })).toBe("drop");
	});

	test("is never done in the page load it was pressed in", () => {
		// The dialog is on its way.
		expect(step({ asked: "asked" })).toBe("wait");
		// The dialog was closed.
		expect(step({ asked: "seen" })).toBe("drop");
		expect(step({ asked: "seen", signedIn: false })).toBe("drop");
	});
});

describe("keeping it in this tab", () => {
	const before = Object.getOwnPropertyDescriptor(globalThis, "window");
	let kept: Map<string, string>;

	beforeEach(() => {
		kept = new Map();
		const sessionStorage = {
			getItem: (key: string) => kept.get(key) ?? null,
			removeItem: (key: string) => kept.delete(key),
			setItem: (key: string, value: string) => kept.set(key, value),
		};
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: { sessionStorage },
		});
	});

	afterEach(() => {
		forgetAction();
		if (before) {
			Object.defineProperty(globalThis, "window", before);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	test("it can be taken once", () => {
		rememberAction(SAVE, "/tools/decepticon");
		expect(peekAction()?.action).toEqual(SAVE);
		expect(takeAction()).toMatchObject({
			action: SAVE,
			path: "/tools/decepticon",
		});
		expect(takeAction()).toBeNull();
		expect(kept.size).toBe(0);
	});

	test("the last press wins", () => {
		rememberAction(SAVE, "/tools/decepticon");
		rememberAction({ do: "vote", id: ID }, "/launches");
		expect(takeAction()?.action).toEqual({ do: "vote", id: ID });
	});

	test("the sign-in page is about it only when it leads back to its page", () => {
		rememberAction(SAVE, "/tools/decepticon");
		expect(pendingActionFor("/tools/decepticon")).toEqual(SAVE);
		expect(pendingActionFor("/library")).toBeNull();
		expect(pendingActionFor(undefined)).toBeNull();
		expect(pendingReturnPath()).toBe("/tools/decepticon");
	});

	test("says whether the sign-in page was shown for it here", () => {
		expect(actionAskedHere()).toBeNull();
		signInShown();
		expect(actionAskedHere()).toBeNull();
		rememberAction(SAVE, "/tools/decepticon");
		expect(actionAskedHere()).toBe("asked");
		signInShown();
		expect(actionAskedHere()).toBe("seen");
		forgetAction();
		expect(actionAskedHere()).toBeNull();
		expect(kept.has(PENDING_ACTION_KEY)).toBe(false);
	});
});

test("without a browser there is nothing kept", () => {
	expect(peekAction()).toBeNull();
	expect(pendingReturnPath()).toBeNull();
});
