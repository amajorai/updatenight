import { describe, expect, it } from "bun:test";
import {
	fetchRating,
	OPEN_PAGE_RANK_ENDPOINT,
	parseRating,
	parseRefusal,
	type RatingFetch,
} from "./open-page-rank.ts";

const KEY = "test-key";
const DOMAIN = "example.com";

/** An answer in the shape of the source's documentation. */
function answer(row: Record<string, unknown> = {}) {
	return {
		as_of: "2026-06-01",
		count: 1,
		invalid: [],
		results: [
			{
				domain: DOMAIN,
				found: true,
				open_page_rank: 4.92,
				rank: 12_345,
				referring_domains: 678,
				...row,
			},
		],
	};
}

const refusal = (type: string) => ({ error: { message: "No.", type } });

function ask(respond: RatingFetch, timeoutMs?: number) {
	return fetchRating({ apiKey: KEY, domain: DOMAIN }, respond, timeoutMs);
}

describe("reading a score", () => {
	it("takes the score, its day and the numbers beside it", () => {
		expect(parseRating(answer(), DOMAIN)).toEqual({
			outcome: "stored",
			rating: {
				asOf: "2026-06-01",
				rank: 12_345,
				referringDomains: 678,
				score: 4.92,
			},
		});
	});

	it("says there is no score yet, and never makes it a zero", () => {
		for (const row of [
			{ found: false, open_page_rank: null, rank: null },
			{ open_page_rank: null },
		]) {
			expect(parseRating(answer(row), DOMAIN).outcome).toBe("no_score");
		}
	});

	it("takes nothing that is not a score of our domain", () => {
		for (const body of [
			null,
			"text",
			{},
			{ results: [] },
			answer({ open_page_rank: "4.92" }),
			answer({ open_page_rank: 10.5 }),
			answer({ open_page_rank: -1 }),
			answer({ open_page_rank: undefined }),
			answer({ domain: "other.example" }),
		]) {
			expect(parseRating(body, DOMAIN).outcome).toBe("failed");
		}
	});
});

describe("reading a refusal", () => {
	it("tells the key, the address and the limit apart", () => {
		expect(parseRefusal(401, refusal("authentication_error")).outcome).toBe(
			"key_refused"
		);
		expect(parseRefusal(403, null).outcome).toBe("key_refused");
		expect(parseRefusal(403, refusal("address_error")).outcome).toBe(
			"address_refused"
		);
		for (const type of ["quota_error", "rate_limit_error"]) {
			expect(parseRefusal(429, refusal(type)).outcome).toBe("rate_limited");
		}
		expect(parseRefusal(500, null).outcome).toBe("failed");
	});
});

describe("asking the source", () => {
	it("sends one request for the one domain, with the key in its header", async () => {
		const calls: { init: RequestInit; url: string }[] = [];
		const result = await ask((url, init) => {
			calls.push({ init, url });
			return Promise.resolve(Response.json(answer()));
		});
		expect(result.outcome).toBe("stored");
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(OPEN_PAGE_RANK_ENDPOINT);
		expect(calls[0]?.init.method).toBe("POST");
		expect(new Headers(calls[0]?.init.headers).get("authorization")).toBe(
			`Bearer ${KEY}`
		);
		expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
			domains: [DOMAIN],
			include_history: false,
		});
	});

	it("answers for a refused key and for a page that is not JSON", async () => {
		const refused = await ask(async () =>
			Response.json(refusal("authentication_error"), { status: 401 })
		);
		expect(refused.outcome).toBe("key_refused");
		expect(JSON.stringify(refused)).not.toContain(KEY);
		const page = await ask(async () => new Response("<html></html>"));
		expect(page.outcome).toBe("failed");
	});

	it("gives up after its time, and when the source cannot be reached", async () => {
		const slow = await ask(
			(_url, init) =>
				new Promise((_resolve, reject) => {
					init.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason)
					);
				}),
			5
		);
		expect(slow).toEqual({
			detail: "the source did not answer in time",
			outcome: "failed",
		});
		const away = await ask(() => Promise.reject(new TypeError("no route")));
		expect(away.outcome).toBe("failed");
	});
});
