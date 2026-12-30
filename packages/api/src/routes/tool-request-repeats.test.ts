import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	createRequest,
	jsonBody,
	resetToolRequestFixtures,
	restoreToolRequestFixtures,
	stubs,
	toolRequests,
} from "./tool-requests.fixtures.ts";

beforeEach(resetToolRequestFixtures);
afterEach(restoreToolRequestFixtures);

const STORE = "https://play.google.com/store/apps/details";
const STORE_KEY = "play.google.com/store/apps/details";
const WAITS = "This tool is already waiting for review.";

const notes = {
	_id: "e1",
	homepageUrl: "https://notes.example.test",
	kind: "tool",
	name: "Notes",
	slug: "notes",
};

async function ask(url: string, name?: string) {
	const response = await toolRequests.request("/", {
		body: jsonBody({ name, url }),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
	const answer = (await response.json()) as Record<string, unknown>;
	return { answer, status: response.status };
}

describe("links that differ after the question mark", () => {
	it("takes another app of the same store while the first one waits", async () => {
		// Stored before the query was part of the key.
		stubs.waitingRequests = [
			{ url: `${STORE}?id=com.one`, urlKey: STORE_KEY, userId: "someone" },
		];
		const other = await ask(`${STORE}?id=com.two`);
		expect(other.status).toBe(201);
		expect(createRequest.mock.calls[0]?.[0]).toMatchObject({
			urlKey: `${STORE_KEY}?id=com.two`,
		});

		const same = await ask(`${STORE}?utm_source=x&id=com.one`);
		expect(same.status).toBe(409);
		expect(same.answer.reason).toBe("requested");
		expect(createRequest).toHaveBeenCalledTimes(1);
	});

	it("finds a waiting request by its new key and by a link without a query", async () => {
		stubs.waitingRequests = [
			{
				url: `${STORE}?id=com.one`,
				urlKey: `${STORE_KEY}?id=com.one`,
				userId: "someone",
			},
			{
				url: "https://notes.example.test/?utm_source=x",
				urlKey: "notes.example.test",
				userId: "request-user",
			},
		];
		expect((await ask(`${STORE}?id=com.one`)).status).toBe(409);
		const own = await ask("https://notes.example.test/?ref=friend");
		expect(own.answer.error).toBe(
			"You already asked for this link. It is waiting for review."
		);
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("does not call another app of the store listed", async () => {
		stubs.listedEntries = [
			{ ...notes, homepageUrl: `${STORE}?id=com.one`, status: "published" },
		];
		expect((await ask(`${STORE}?id=com.one`)).answer.reason).toBe("listed");
		expect((await ask(`${STORE}?id=com.two`)).status).toBe(201);
	});
});

describe("a tool held back as a draft", () => {
	it("says that it waits for review, without a link", async () => {
		stubs.listedEntries = [{ ...notes, status: "draft" }];
		for (const [url, name] of [
			["https://notes.example.test/", undefined],
			["https://elsewhere.example.test", "Notes"],
		] as const) {
			const { answer, status } = await ask(url, name);
			expect(status).toBe(409);
			expect(answer).toEqual({ error: WAITS, reason: "requested" });
		}
		expect(createRequest).not.toHaveBeenCalled();
	});

	it("still links to the published entry when there is one too", async () => {
		stubs.listedEntries = [
			{ ...notes, status: "draft" },
			{ ...notes, _id: "e2", slug: "notes-2", status: "published" },
		];
		const { answer } = await ask("https://notes.example.test");
		expect(answer).toMatchObject({
			entry: { entryId: "e2", slug: "notes-2" },
			reason: "listed",
		});
	});
});
