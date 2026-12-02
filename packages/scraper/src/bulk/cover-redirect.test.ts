import { describe, expect, test } from "bun:test";
import {
	gotoFollowingRedirects,
	MAX_REDIRECT_HOPS,
	type RedirectPage,
	redirectTarget,
} from "./cover-redirect.ts";

describe("redirectTarget", () => {
	test("an https Location, relative or absolute", () => {
		expect(redirectTarget(308, "https://www.a.dev/", "https://a.dev/")).toBe(
			"https://www.a.dev/"
		);
		expect(redirectTarget(301, "/docs", "https://a.dev/x")).toBe(
			"https://a.dev/docs"
		);
	});

	test("no target for plain http, a missing Location or a 200", () => {
		expect(redirectTarget(302, "http://a.dev/", "https://a.dev/")).toBe(
			undefined
		);
		expect(redirectTarget(302, undefined, "https://a.dev/")).toBe(undefined);
		expect(redirectTarget(200, "https://b.dev/", "https://a.dev/")).toBe(
			undefined
		);
	});
});

interface Hop {
	location?: string;
	status: number;
}

/** A page whose goto answers each URL from `hops`: a 3xx fails like Chromium does. */
function fakePage(hops: Record<string, Hop>) {
	const frame = {};
	const visited: string[] = [];
	let listener: ((response: unknown) => void) | undefined;
	const page = {
		mainFrame: () => frame,
		waitForURL: () => Promise.resolve(),
		on: (_event: string, handler: (response: unknown) => void) => {
			listener = handler;
		},
		goto: (url: string) => {
			visited.push(url);
			const hop = hops[url] ?? { status: 200 };
			listener?.({
				request: () => ({
					isNavigationRequest: () => true,
					frame: () => frame,
				}),
				status: () => hop.status,
				headers: () => (hop.location ? { location: hop.location } : {}),
				url: () => url,
			});
			if (hop.status >= 300 && hop.status < 400) {
				return Promise.reject(new Error(`ERR_NAME_NOT_RESOLVED at ${url}`));
			}
			return Promise.resolve({ status: () => hop.status });
		},
	};
	return { page: page as unknown as RedirectPage, visited };
}

describe("gotoFollowingRedirects", () => {
	test("follows apex to www and lands on the page", async () => {
		const { page, visited } = fakePage({
			"https://a.dev/": { status: 308, location: "https://www.a.dev/" },
		});
		const response = await gotoFollowingRedirects(page, "https://a.dev/", 1000);
		expect(response?.status()).toBe(200);
		expect(visited).toEqual(["https://a.dev/", "https://www.a.dev/"]);
	});

	test("stops after the hop limit and throws the navigation error", async () => {
		const hops: Record<string, Hop> = {};
		for (let i = 0; i < 20; i++) {
			hops[`https://a.dev/${i}`] = {
				status: 302,
				location: `https://a.dev/${i + 1}`,
			};
		}
		const { page, visited } = fakePage(hops);
		await expect(
			gotoFollowingRedirects(page, "https://a.dev/0", 1000)
		).rejects.toThrow("ERR_NAME_NOT_RESOLVED");
		expect(visited).toHaveLength(MAX_REDIRECT_HOPS + 1);
	});

	test("a failure without a redirect is thrown at once", async () => {
		const { page, visited } = fakePage({
			"https://a.dev/": { status: 302 },
		});
		await expect(
			gotoFollowingRedirects(page, "https://a.dev/", 1000)
		).rejects.toThrow();
		expect(visited).toHaveLength(1);
	});
});
