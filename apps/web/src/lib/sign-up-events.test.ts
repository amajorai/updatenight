import { describe, expect, test } from "bun:test";
import {
	actionOf,
	countFirstAction,
	countSignUp,
	countsSignUps,
} from "./sign-up-events";

const NOW = Date.UTC(2027, 0, 2, 12);
const MINUTE = 60_000;

function browser() {
	const kept = new Map<string, string>();
	const counted: unknown[][] = [];
	const memory = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => {
			kept.set(key, value);
		},
	};
	const count = (...event: unknown[]) => {
		counted.push(event);
	};
	return {
		act: (action: string) => countFirstAction(action, memory, count),
		counted,
		kept,
		signedIn: (createdAt: number, now = NOW) =>
			countSignUp(createdAt, now, memory, count),
	};
}

describe("a finished sign-up", () => {
	test("is counted once, on however many pages the session is read", () => {
		const { counted, signedIn } = browser();
		const made = NOW - MINUTE;
		signedIn(made);
		signedIn(made);
		signedIn(made, NOW + 5 * MINUTE);
		expect(counted).toEqual([["Sign-up finished"]]);
	});

	test("is not counted for someone who signs in to an older account", () => {
		const { counted, signedIn } = browser();
		signedIn(NOW - 31 * MINUTE);
		signedIn(Number.NaN);
		expect(counted).toEqual([]);
	});

	test("is counted again for a second account", () => {
		const { counted, signedIn } = browser();
		signedIn(NOW - 9 * MINUTE);
		signedIn(NOW - MINUTE);
		expect(counted).toHaveLength(2);
	});

	test("keeps nothing but the time the account was made", () => {
		const { kept, signedIn } = browser();
		signedIn(NOW);
		expect([...kept.values()]).toEqual([String(NOW)]);
	});
});

test("a sign-up is counted on the page after the form, not on the form", () => {
	expect(countsSignUps("/signup")).toBe(false);
	expect(countsSignUps("/login")).toBe(false);
	expect(countsSignUps("/onboarding")).toBe(true);
	expect(countsSignUps(null)).toBe(true);
});

describe("the first action of a new account", () => {
	test("is counted once, and the sign-up is not counted again after it", () => {
		const { act, counted, signedIn } = browser();
		signedIn(NOW);
		act("follow");
		act("post");
		signedIn(NOW);
		expect(counted).toEqual([
			["Sign-up finished"],
			["First action", { action: "follow" }],
		]);
	});

	test("is not counted for an account that was not made here", () => {
		const { act, counted } = browser();
		act("save");
		expect(counted).toEqual([]);
	});
});

describe("which requests are an action", () => {
	test("names what the person did", () => {
		for (const [method, path, action] of [
			["PUT", "/api/follows/topic/ai-agents", "follow"],
			["POST", "/api/library/saves", "save"],
			["PUT", "/api/library/items/news/1", "save"],
			["POST", "/api/community/feed", "post"],
			["POST", "/api/community/projects", "project"],
			["POST", "/api/community/events", "event"],
			["POST", "/api/stacks", "stack"],
			["POST", "/api/tool-requests", "tool request"],
			["POST", "/api/community/feed/1/like", "reaction"],
			["POST", "/api/community/feed/1/reactions?x=1", "reaction"],
		] as const) {
			expect(actionOf(method, path)).toBe(action);
		}
	});

	test("leaves out reads, undone things and what a page sends by itself", () => {
		for (const [method, path] of [
			["GET", "/api/community/feed"],
			["DELETE", "/api/follows/topic/ai-agents"],
			["POST", "/api/for-you/signals"],
			["PUT", "/api/profile"],
			["POST", "/api/tool-requests/og-preview"],
		] as const) {
			expect(actionOf(method, path)).toBeNull();
		}
	});
});
