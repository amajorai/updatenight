import { describe, expect, it, spyOn } from "bun:test";
import {
	INDEXNOW_ENDPOINT,
	INDEXNOW_MAX_URLS,
	type IndexNowFetcher,
	indexNowKey,
	indexNowUrls,
	pingIndexNow,
} from "./indexnow.ts";

const SITE = "https://app.example.test";
const ON = { INDEXNOW_ENABLED: "true", INDEXNOW_KEY: "abcd1234-key" };

interface Call {
	body: string;
	signal: AbortSignal;
	url: string;
}

function recordingFetcher(status = 200) {
	const calls: Call[] = [];
	const fetcher: IndexNowFetcher = (url, init) => {
		calls.push({ url, body: init.body, signal: init.signal });
		return Promise.resolve({ ok: status < 400, status });
	};
	return { calls, fetcher };
}

describe("IndexNow switch", () => {
	it("is off without the flag, without a key or with a malformed key", () => {
		expect(indexNowKey({})).toBeNull();
		expect(indexNowKey({ INDEXNOW_KEY: "abcd1234-key" })).toBeNull();
		expect(indexNowKey({ INDEXNOW_ENABLED: "true" })).toBeNull();
		expect(
			indexNowKey({ INDEXNOW_ENABLED: "true", INDEXNOW_KEY: "short" })
		).toBeNull();
		expect(
			indexNowKey({ INDEXNOW_ENABLED: "true", INDEXNOW_KEY: "bad key/../x" })
		).toBeNull();
		expect(indexNowKey(ON)).toBe("abcd1234-key");
	});

	it("sends nothing at all while off", async () => {
		const { calls, fetcher } = recordingFetcher();
		const result = await pingIndexNow([`${SITE}/tools/a`], {
			env: { INDEXNOW_KEY: "abcd1234-key" },
			fetcher,
			siteUrl: SITE,
		});
		expect(result).toEqual({ skipped: "disabled" });
		expect(calls).toHaveLength(0);
	});
});

describe("pingIndexNow", () => {
	it("posts unique https URLs of the site's own host with the key location", async () => {
		const { calls, fetcher } = recordingFetcher();
		const result = await pingIndexNow(
			[
				`${SITE}/tools/a`,
				`${SITE}/tools/a`,
				"https://elsewhere.test/tools/b",
				"http://app.example.test/tools/c",
				"not a url",
				`${SITE}/libraries/ui/button`,
			],
			{ env: ON, fetcher, siteUrl: SITE }
		);
		expect(result).toEqual({ sent: 2, status: 200 });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(INDEXNOW_ENDPOINT);
		expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({
			host: "app.example.test",
			key: "abcd1234-key",
			keyLocation: `${SITE}/indexnow-key.txt`,
			urlList: [`${SITE}/tools/a`, `${SITE}/libraries/ui/button`],
		});
	});

	it("skips the request when no URL is left", async () => {
		const { calls, fetcher } = recordingFetcher();
		const result = await pingIndexNow(["https://elsewhere.test/x"], {
			env: ON,
			fetcher,
			siteUrl: SITE,
		});
		expect(result).toEqual({ skipped: "no-urls" });
		expect(calls).toHaveLength(0);
	});

	it("never throws when the request fails", async () => {
		const failing: IndexNowFetcher = () =>
			Promise.reject(new Error("network down"));
		const result = await pingIndexNow([`${SITE}/tools/a`], {
			env: ON,
			fetcher: failing,
			siteUrl: SITE,
		});
		expect(result).toEqual({ skipped: "error" });
	});

	it("reports a refused ping with its status", async () => {
		const { fetcher } = recordingFetcher(403);
		const result = await pingIndexNow([`${SITE}/tools/a`], {
			env: ON,
			fetcher,
			siteUrl: SITE,
		});
		expect(result).toEqual({ sent: 1, status: 403 });
	});

	it("gives up in time and logs the answer without the key", async () => {
		const { calls, fetcher } = recordingFetcher(202);
		const log = spyOn(console, "log").mockImplementation(() => undefined);
		try {
			await pingIndexNow([`${SITE}/tools/a`], {
				env: ON,
				fetcher,
				siteUrl: SITE,
			});
			expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
			expect(log.mock.calls).toEqual([
				["[indexnow] 1 URLs sent, answered 202"],
			]);
		} finally {
			log.mockRestore();
		}
	});

	it("caps a request at the IndexNow limit", () => {
		const urls = Array.from(
			{ length: INDEXNOW_MAX_URLS + 5 },
			(_, i) => `${SITE}/tools/t-${i}`
		);
		expect(indexNowUrls(urls, SITE)).toHaveLength(INDEXNOW_MAX_URLS);
	});
});
