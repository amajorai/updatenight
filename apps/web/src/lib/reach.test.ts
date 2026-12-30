import { afterEach, describe, expect, mock, test } from "bun:test";
import { answered, reach } from "./reach";

const NOT_REACHED = "Could not reach Update Night. Try again.";
const lost = () => Promise.reject(new TypeError("Failed to fetch"));
const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("a call without a connection", () => {
	test("reach says so in plain words", async () => {
		globalThis.fetch = mock(lost) as unknown as typeof fetch;
		await expect(reach("/api/jobs")).rejects.toThrow(NOT_REACHED);
	});

	test("reach hands on every answer, a refusal too", async () => {
		globalThis.fetch = mock(
			async () => new Response(null, { status: 500 })
		) as unknown as typeof fetch;
		expect((await reach("/api/jobs")).status).toBe(500);
	});

	test("answered turns it into an error to show", async () => {
		expect(await answered(lost())).toEqual({
			data: null,
			error: { message: NOT_REACHED },
		});
	});

	test("answered hands on what the auth client says", async () => {
		const refused = { data: null, error: { message: "This team is full" } };
		expect(await answered(Promise.resolve(refused))).toBe(refused);
	});
});
