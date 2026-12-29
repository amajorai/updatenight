import { describe, expect, it } from "bun:test";
import { PublicWriteLimitError } from "../write-budgets.ts";
import { MESSAGE_LIMITS, overMessageLimit } from "./limits.ts";
import { cleanMessage, listText, otherMember, pairOf } from "./rules.ts";

describe("the text of a message", () => {
	it("keeps line breaks and drops controls and direction marks", () => {
		expect(cleanMessage("  one\r\ntwo\u0000\u202egnp.exe \n")).toBe(
			"one\ntwognp.exe"
		);
	});

	it("is one short line in a list", () => {
		expect(listText("a\n\n b")).toBe("a b");
		expect(listText("x".repeat(500))).toHaveLength(140);
	});
});

describe("a pair of people", () => {
	it("has one key whoever starts", () => {
		expect(pairOf("b", "a")).toEqual(pairOf("a", "b"));
		expect(otherMember(pairOf("b", "a"), "a")).toBe("b");
		expect(otherMember(pairOf("b", "a"), "b")).toBe("a");
	});
});

describe("the limits", () => {
	it("count per person and never hold a user id", async () => {
		const taken: { key: string; limit: number }[] = [];
		const take = (key: string, limit: number) => {
			taken.push({ key, limit });
			return Promise.resolve();
		};

		expect(await overMessageLimit("message", "user-1", take, 0)).toBe(false);
		expect(taken.map(({ limit }) => limit)).toEqual(
			MESSAGE_LIMITS.message.map(({ limit }) => limit)
		);
		expect(JSON.stringify(taken)).not.toContain("user-1");
	});

	it("say so when one is used up, and let other failures through", async () => {
		const full = () => Promise.reject(new PublicWriteLimitError("full"));
		const down = () => Promise.reject(new Error("no database"));

		expect(await overMessageLimit("conversation", "user-1", full)).toBe(true);
		await expect(overMessageLimit("message", "user-1", down)).rejects.toThrow(
			"no database"
		);
	});
});
