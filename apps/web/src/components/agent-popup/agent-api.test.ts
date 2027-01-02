import { afterEach, describe, expect, test } from "bun:test";
import { undoActivity } from "./agent-api";

const realFetch = globalThis.fetch;
const HIDDEN =
	"That post is hidden or waiting for review, so it cannot be changed right now.";
const UNREACHED = "Couldn't reach Update Night. Try again.";

function answer(status: number, body: string) {
	globalThis.fetch = (() =>
		Promise.resolve(new Response(body, { status }))) as unknown as typeof fetch;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("a refused undo (#392)", () => {
	test.each([409, 429])("says the server's reason at %i", async (status) => {
		answer(status, JSON.stringify({ error: HIDDEN }));
		await expect(undoActivity("one")).rejects.toThrow(HIDDEN);
	});

	test("keeps the general words when there is no reason to read", async () => {
		answer(409, "<html>");
		await expect(undoActivity("one")).rejects.toThrow(UNREACHED);
		answer(500, JSON.stringify({ error: "a detail of the server" }));
		await expect(undoActivity("one")).rejects.toThrow(UNREACHED);
	});

	test("asks to sign in when the session is gone", async () => {
		answer(401, JSON.stringify({ error: "Unauthorized" }));
		await expect(undoActivity("one")).rejects.toThrow(
			"Sign in again to continue."
		);
	});
});
