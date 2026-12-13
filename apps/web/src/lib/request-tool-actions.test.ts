import { afterEach, describe, expect, mock, test } from "bun:test";
import { refusalOf, submitToolRequest } from "./request-tool-actions";

const realFetch = globalThis.fetch;

function answerWith(status: number, body: unknown) {
	const fetchMock = mock((_url: string, _init?: RequestInit) =>
		Promise.resolve(
			new Response(JSON.stringify(body), {
				status,
				headers: { "Content-Type": "application/json" },
			})
		)
	);
	globalThis.fetch = fetchMock as unknown as typeof fetch;
	return fetchMock;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("directory request refusals", () => {
	test("a listed link links to its entry page", () => {
		expect(
			refusalOf(409, {
				error: "This is already in the directory.",
				reason: "listed",
				entry: { entryId: "e1", kind: "mcp", name: "Linear", slug: "linear" },
			})
		).toEqual({
			refused: "This is already in the directory.",
			entry: { href: "/mcp/linear", name: "Linear" },
		});
	});

	test("a waiting request and the rate limit keep the API's words", () => {
		expect(
			refusalOf(409, {
				error: "You already asked for this link. It is waiting for review.",
				reason: "requested",
			})
		).toEqual({
			refused: "You already asked for this link. It is waiting for review.",
		});
		expect(refusalOf(429, { error: "Too many requests." })).toEqual({
			refused: "Too many requests.",
		});
	});

	test("signed out and bad input get plain answers; other failures are errors", () => {
		expect(refusalOf(401, null)).toEqual({
			refused: "Sign in to send a request.",
		});
		expect(refusalOf(400, { success: false })).toEqual({
			refused: "Check the link and the note, then send it again.",
		});
		expect(refusalOf(500, { error: "boom" })).toBeNull();
		expect(refusalOf(409, null)).toBeNull();
	});

	test("submitting sends name and type, and answers a refusal instead of throwing", async () => {
		const fetchMock = answerWith(201, { ok: true, id: "r1" });
		expect(
			await submitToolRequest({
				url: "https://example.test",
				name: "Example",
				kind: "skill",
			})
		).toBeNull();
		const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
		expect(JSON.parse(String(init?.body))).toEqual({
			url: "https://example.test",
			name: "Example",
			kind: "skill",
		});

		answerWith(409, { error: "This is already in the directory." });
		expect(await submitToolRequest({ url: "https://example.test" })).toEqual({
			refused: "This is already in the directory.",
		});

		answerWith(500, { error: "boom" });
		await expect(
			submitToolRequest({ url: "https://example.test" })
		).rejects.toThrow("Tool request could not be saved");
	});
});
