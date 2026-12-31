import { describe, expect, it } from "bun:test";
import {
	createPoliteFetcher,
	type DealsNetwork,
	type GuardedRequestOptions,
	RobotsBlockedError,
	robotsAfterError,
} from "./deals-fetch.ts";
import {
	ALLOW_ALL,
	createHostThrottle,
	DISALLOW_ALL,
	isPathAllowed,
	parseRobots,
} from "./deals-robots.ts";

const ROBOTS = `# robots for acme
User-agent: *
Disallow: /admin
Allow: /admin/public
Disallow: /*.pdf$
Crawl-delay: 2

User-agent: UpdateNightBot
User-agent: OtherBot
Disallow: /private
Allow: /private/pricing

Sitemap: https://acme.dev/sitemap.xml
`;

class HttpError extends Error {
	readonly code: string;
	readonly location?: string;
	readonly status?: number;
	constructor(code: string, status?: number, location?: string) {
		super(`${code} ${status ?? ""}`);
		this.code = code;
		this.status = status;
		this.location = location;
	}
}

describe("robots.txt rules", () => {
	it("uses the group that names our bot instead of the * group", () => {
		const rules = parseRobots(ROBOTS, "UpdateNightBot");
		expect(isPathAllowed(rules, "/private/x")).toBe(false);
		expect(isPathAllowed(rules, "/private/pricing")).toBe(true);
		expect(isPathAllowed(rules, "/admin")).toBe(true);
		expect(rules.crawlDelaySeconds).toBeUndefined();
	});

	it("falls back to the * group with wildcards, anchors and Crawl-delay", () => {
		const rules = parseRobots(ROBOTS, "SomeOtherBot");
		expect(isPathAllowed(rules, "/admin/users")).toBe(false);
		expect(isPathAllowed(rules, "/admin/public/a")).toBe(true);
		expect(isPathAllowed(rules, "/files/price.pdf")).toBe(false);
		expect(isPathAllowed(rules, "/files/price.pdf?x=1")).toBe(true);
		expect(isPathAllowed(rules, "/pricing")).toBe(true);
		expect(rules.crawlDelaySeconds).toBe(2);
	});

	it("never blocks robots.txt itself, and an empty Disallow allows all", () => {
		expect(isPathAllowed(DISALLOW_ALL, "/robots.txt")).toBe(true);
		expect(isPathAllowed(DISALLOW_ALL, "/")).toBe(false);
		const rules = parseRobots("User-agent: *\nDisallow:\n", "UpdateNightBot");
		expect(isPathAllowed(rules, "/anything")).toBe(true);
	});

	it("treats a 4xx robots.txt as no rules and an unreachable one as stay away", () => {
		expect(robotsAfterError(new HttpError("http", 404))).toBe(ALLOW_ALL);
		expect(robotsAfterError(new HttpError("http", 503))).toBe(DISALLOW_ALL);
		expect(robotsAfterError(new Error("timeout"))).toBe(DISALLOW_ALL);
	});
});

/** A clock that stands still; sleeps are only recorded. */
function fakeClock() {
	const waits: number[] = [];
	return {
		now: () => 0,
		sleep: (ms: number) => {
			waits.push(ms);
			return Promise.resolve();
		},
		waits,
	};
}

describe("host throttle", () => {
	it("spaces requests to one host at least a second apart", async () => {
		const clock = fakeClock();
		const throttle = createHostThrottle({ minIntervalMs: 1000, ...clock });
		await Promise.all([
			throttle.wait("acme.dev"),
			throttle.wait("acme.dev"),
			throttle.wait("other.dev"),
			throttle.wait("acme.dev", 2000),
		]);
		// acme: 0, then +1000, then +1000 more; other.dev does not wait.
		expect(clock.waits).toEqual([1000, 2000]);
	});
});

interface Call {
	options: GuardedRequestOptions;
	url: string;
}

function fakeNetwork(pages: Record<string, string | Error>) {
	const calls: Call[] = [];
	const answer = (url: string, options: GuardedRequestOptions) => {
		calls.push({ url, options });
		const page = pages[url];
		if (page === undefined) {
			return Promise.reject(new HttpError("http", 404));
		}
		return page instanceof Error ? Promise.reject(page) : Promise.resolve(page);
	};
	const network: DealsNetwork = {
		fetchHtml: async (url, options) => ({
			html: await answer(url, options),
			url,
		}),
		fetchText: async (url, _types, options) => ({
			text: await answer(url, options),
			url,
		}),
	};
	return { calls, network };
}

describe("polite fetch", () => {
	it("reads robots.txt once per host and refuses disallowed paths", async () => {
		const { calls, network } = fakeNetwork({
			"https://acme.dev/robots.txt": "User-agent: *\nDisallow: /private\n",
			"https://acme.dev/pricing": "<h1>Pricing</h1>",
		});
		const clock = fakeClock();
		const fetcher = createPoliteFetcher({
			network,
			throttle: createHostThrottle({ minIntervalMs: 1000, ...clock }),
		});
		expect((await fetcher.fetchPage("https://acme.dev/pricing")).html).toBe(
			"<h1>Pricing</h1>"
		);
		await expect(
			fetcher.fetchPage("https://acme.dev/private/deal")
		).rejects.toBeInstanceOf(RobotsBlockedError);
		expect(calls.map((call) => call.url)).toEqual([
			"https://acme.dev/robots.txt",
			"https://acme.dev/pricing",
		]);
		expect(fetcher.stats).toEqual({
			requests: 2,
			robotsBlocked: 1,
			robotsFiles: 1,
		});
		expect(clock.waits).toEqual([1000]);
	});

	it("never lets the guarded fetch follow a redirect on its own", async () => {
		const { calls, network } = fakeNetwork({
			"https://acme.dev/robots.txt": "",
			"https://acme.dev/": new HttpError(
				"redirect",
				301,
				"https://www.acme.dev/"
			),
			"https://www.acme.dev/robots.txt": "User-agent: *\nDisallow: /\n",
		});
		const fetcher = createPoliteFetcher({
			network,
			throttle: createHostThrottle({ minIntervalMs: 1000, ...fakeClock() }),
		});
		await expect(fetcher.fetchPage("https://acme.dev/")).rejects.toBeInstanceOf(
			RobotsBlockedError
		);
		const pageCall = calls.find((call) => call.url === "https://acme.dev/");
		expect(
			pageCall?.options.allowRedirect?.(
				new URL("https://acme.dev/"),
				new URL("https://acme.dev/home")
			)
		).toBe(false);
		// The redirect target's own robots.txt was read and obeyed.
		expect(calls.map((call) => call.url)).toContain(
			"https://www.acme.dev/robots.txt"
		);
		expect(calls.map((call) => call.url)).not.toContain(
			"https://www.acme.dev/"
		);
	});

	it("skips a host whose robots.txt cannot be read, for now only", async () => {
		const { network } = fakeNetwork({
			"https://closed.dev/robots.txt": "User-agent: *\nDisallow: /\n",
			"https://down.dev/robots.txt": new HttpError("http", 503),
		});
		const fetcher = createPoliteFetcher({
			network,
			throttle: createHostThrottle({ minIntervalMs: 1000, ...fakeClock() }),
		});
		const blocked = (url: string) =>
			fetcher.fetchPage(url).catch((error: unknown) => error);
		const down = await blocked("https://down.dev/");
		expect(down).toBeInstanceOf(RobotsBlockedError);
		expect(down).toHaveProperty("temporary", true);
		expect(await blocked("https://closed.dev/")).toHaveProperty(
			"temporary",
			false
		);
	});

	it("skips a host that asks for a crawl delay above 30 seconds", async () => {
		const { network } = fakeNetwork({
			"https://slow.dev/robots.txt": "User-agent: *\nCrawl-delay: 120\n",
			"https://slow.dev/": "<p>hi</p>",
		});
		const fetcher = createPoliteFetcher({
			network,
			throttle: createHostThrottle({ minIntervalMs: 1000, ...fakeClock() }),
		});
		await expect(fetcher.fetchPage("https://slow.dev/")).rejects.toBeInstanceOf(
			RobotsBlockedError
		);
	});
});
