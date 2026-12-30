import { describe, expect, it } from "bun:test";
import type { SharedStackSummary } from "@updatenight/types/stack";
import { type StackToShare, shareStack } from "./share-stack";

const SHARED: SharedStackSummary = {
	createdAt: "2026-06-01T10:00:00.000Z",
	description: "",
	id: "abcdefgh1234",
	itemCount: 1,
	listed: true,
	title: "Ada's stack",
	updatedAt: "2026-06-01T10:00:00.000Z",
};

const STACK: StackToShare = {
	description: "",
	items: [{ id: "64a0000000000000000000a1", kind: "tool" }],
	listed: true,
	title: "Ada's stack",
};

/** A server that loses its first answers, and the keys it was sent. */
function server(lostAnswers: number) {
	const keys: unknown[] = [];
	return {
		keys,
		send: async (_path: string, body: unknown) => {
			keys.push((body as { stackKey?: unknown }).stackKey);
			await Promise.resolve();
			if (keys.length <= lostAnswers) {
				throw new Error("The connection was lost");
			}
			return SHARED;
		},
	};
}

describe("shareStack", () => {
	it("sends the same stack again with the same key after a lost answer", async () => {
		const { keys, send } = server(1);

		await expect(shareStack(STACK, send)).rejects.toThrow();
		expect(await shareStack({ ...STACK }, send)).toEqual(SHARED);
		expect(keys[0]).toBeString();
		expect(keys[1]).toBe(keys[0]);
	});

	it("sends a changed stack with a new key", async () => {
		const { keys, send } = server(1);

		await expect(shareStack(STACK, send)).rejects.toThrow();
		await shareStack({ ...STACK, title: "Night stack" }, send);
		expect(keys[1]).not.toBe(keys[0]);
	});

	it("starts with a new key once the stack was shared", async () => {
		const { keys, send } = server(0);

		await shareStack(STACK, send);
		await shareStack(STACK, send);
		expect(keys).toHaveLength(2);
		expect(keys[1]).not.toBe(keys[0]);
	});
});
