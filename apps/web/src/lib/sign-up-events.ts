import type { SocialProviderId } from "@updatenight/auth/social-providers";
import { type AnalyticsEvent, countEvent } from "./analytics-event";

/**
 * The steps of a sign-up for the analytics: started, finished and the first
 * action of the new account. To count each once, this browser keeps when the
 * account was made, and nothing else about it.
 */

const KEY = "updatenight:sign-up";
const DONE = " done";
/** An account older than this was not made in this visit. */
const NEW_FOR_MS = 30 * 60_000;
/** The pages with the forms. The browser leaves them right after a sign-up. */
const FORM_PAGES = ["/login", "/signup"];

type Count = (name: AnalyticsEvent, props?: Record<string, string>) => void;
type Memory = Pick<Storage, "getItem" | "setItem">;

/** What a request did, by the address it went to. */
const ACTIONS: [RegExp, string][] = [
	[/^\/api\/follows\//, "follow"],
	[/^\/api\/library\/(?:saves$|items\/)/, "save"],
	[/^\/api\/community\/feed$/, "post"],
	[/^\/api\/community\/projects$/, "project"],
	[/^\/api\/community\/events$/, "event"],
	[/^\/api\/stacks$/, "stack"],
	[/^\/api\/tool-requests$/, "tool request"],
	[/^\/api\/.+\/(?:like|reactions)$/, "reaction"],
];

/** The name of the action behind a request that worked, or null. */
export function actionOf(method: string, path: string): string | null {
	if (method !== "POST" && method !== "PUT") {
		return null;
	}
	const [pathname = ""] = path.split("?");
	return ACTIONS.find(([pattern]) => pattern.test(pathname))?.[1] ?? null;
}

/**
 * Whether a new account is counted on this page. Not on the form itself: the
 * next page loads at once, and an event sent just before that gets lost.
 */
export const countsSignUps = (pathname: string | null): boolean =>
	!FORM_PAGES.includes(pathname ?? "");

/** Counts a new account once. `createdAt` and `now` are in milliseconds. */
export function countSignUp(
	createdAt: number,
	now: number,
	memory: Memory,
	count: Count
): void {
	if (!(now - createdAt < NEW_FOR_MS)) {
		return;
	}
	const made = String(createdAt);
	const kept = memory.getItem(KEY);
	if (kept === made || kept === made + DONE) {
		return;
	}
	memory.setItem(KEY, made);
	count("Sign-up finished");
}

/** Counts the first action of an account that was made in this browser. */
export function countFirstAction(
	action: string,
	memory: Memory,
	count: Count
): void {
	const made = memory.getItem(KEY);
	if (!made || made.endsWith(DONE)) {
		return;
	}
	memory.setItem(KEY, made + DONE);
	count("First action", { action });
}

/** Runs with the browser's storage. Without one, nothing is counted. */
function withMemory(run: (memory: Memory) => void): void {
	try {
		run(window.localStorage);
	} catch {
		// Storage is closed or full: a step may be counted twice, so skip it.
	}
}

let started = false;

/** The person began to sign up: the first change in the form, or one tap. */
export function noteSignUpStarted(method: "email" | SocialProviderId): void {
	if (started) {
		return;
	}
	started = true;
	countEvent("Sign-up started", { method });
}

/** The person is signed in with an account made at this time. */
export function noteAccount(createdAt: number): void {
	withMemory((memory) =>
		countSignUp(createdAt, Date.now(), memory, countEvent)
	);
}

/** A request of the person worked. Does nothing on the server. */
export function noteAction(method: string, path: string): void {
	const action = typeof window === "undefined" ? null : actionOf(method, path);
	if (action) {
		withMemory((memory) => countFirstAction(action, memory, countEvent));
	}
}
