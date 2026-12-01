import { describe, expect, test } from "bun:test";
import { createRouteGuard, type GuardRoute } from "./cover-browser.ts";
import { pngBytes } from "./covers.fixtures.ts";
import {
	fetchPublicImage,
	type GuardedRequest,
	type GuardedResponse,
	type PinnedTarget,
	resolvePinnedTarget,
} from "./guarded-fetch.ts";

/** Fixture DNS: names map to addresses, then the real guard checks them. */
const DNS: Record<string, string> = {
	"acme.dev": "93.184.215.14",
	"cdn.acme.dev": "93.184.215.15",
	"rebind.example": "127.0.0.1",
	"lan.example": "192.168.1.20",
	"meta.example": "169.254.169.254",
};

let resolveCalls = 0;

async function fixtureResolve(value: string): Promise<PinnedTarget> {
	resolveCalls++;
	const url = new URL(value);
	const ip = DNS[url.hostname];
	if (ip) {
		const checked = await resolvePinnedTarget(value.replace(url.hostname, ip));
		return { url, address: checked.address };
	}
	// IP literals and reserved names: the real guard, no DNS lookup needed.
	return await resolvePinnedTarget(value);
}

interface RouteCalls {
	aborted?: string;
	fulfilled?: { body: Buffer; headers: Record<string, string>; status: number };
}

function fakeRoute(url: string, type = "document") {
	const calls: RouteCalls = {};
	const route: GuardRoute = {
		abort: (code) => {
			calls.aborted = code ?? "aborted";
			return Promise.resolve();
		},
		fulfill: (response) => {
			calls.fulfilled = response;
			return Promise.resolve();
		},
		request: () => ({
			allHeaders: async () => ({
				":authority": "acme.dev",
				accept: "text/html",
				"accept-encoding": "zstd",
				cookie: "session=1",
				host: "acme.dev",
			}),
			method: () => "GET",
			postDataBuffer: () => null,
			resourceType: () => type,
			url: () => url,
		}),
	};
	return { route, calls };
}

function fakeSend(answers: Record<string, Partial<GuardedResponse>>) {
	const sent: Array<{ request: GuardedRequest; target: PinnedTarget }> = [];
	const send = (
		target: PinnedTarget,
		request: GuardedRequest
	): Promise<GuardedResponse> => {
		sent.push({ target, request });
		const answer = answers[target.url.href] ?? {};
		return Promise.resolve({
			status: 200,
			headers: {},
			body: new Uint8Array(),
			url: target.url.href,
			...answer,
		});
	};
	return { send, sent };
}

describe("browser route guard", () => {
	test("aborts private hosts, non https schemes and odd ports without sending", async () => {
		const { send, sent } = fakeSend({});
		const blocked: string[] = [];
		const guard = createRouteGuard({
			resolve: fixtureResolve,
			send,
			onBlocked: (url) => blocked.push(url),
		});
		const urls = [
			"https://127.0.0.1/",
			"https://localhost/admin",
			"https://169.254.169.254/latest/meta-data/",
			"https://10.1.2.3/",
			"https://192.168.0.1/",
			"https://[::1]/",
			"https://rebind.example/",
			"https://lan.example/printer",
			"https://meta.example/",
			"http://acme.dev/",
			"file:///C:/Windows/win.ini",
			"https://acme.dev:8443/",
		];
		for (const url of urls) {
			const { route, calls } = fakeRoute(url);
			await guard(route);
			expect(calls.aborted).toBe("blockedbyclient");
			expect(calls.fulfilled).toBeUndefined();
		}
		expect(sent).toHaveLength(0);
		expect(blocked).toHaveLength(urls.length);
	});

	test("sends a public request itself on the pinned address and answers the browser", async () => {
		const { send, sent } = fakeSend({
			"https://acme.dev/": {
				status: 200,
				headers: { "content-type": "text/html" },
				body: new TextEncoder().encode("<h1>Acme</h1>"),
			},
		});
		const guard = createRouteGuard({ resolve: fixtureResolve, send });
		const { route, calls } = fakeRoute("https://acme.dev/");
		await guard(route);
		expect(calls.aborted).toBeUndefined();
		expect(calls.fulfilled?.status).toBe(200);
		expect(calls.fulfilled?.body.toString()).toBe("<h1>Acme</h1>");
		expect(sent[0]?.target.address.address).toBe("93.184.215.14");
		expect(sent[0]?.request.headers).toEqual({
			accept: "text/html",
			cookie: "session=1",
		});
	});

	test("never follows a redirect: the next hop to a private host is aborted", async () => {
		const { send, sent } = fakeSend({
			"https://acme.dev/go": {
				status: 302,
				headers: { location: "https://rebind.example/admin" },
			},
		});
		const guard = createRouteGuard({ resolve: fixtureResolve, send });
		const first = fakeRoute("https://acme.dev/go");
		await guard(first.route);
		expect(first.calls.fulfilled?.status).toBe(302);
		expect(first.calls.fulfilled?.headers.location).toBe(
			"https://rebind.example/admin"
		);
		expect(sent).toHaveLength(1);
		const hop = fakeRoute("https://rebind.example/admin");
		await guard(hop.route);
		expect(hop.calls.aborted).toBe("blockedbyclient");
		const metadata = fakeRoute("https://169.254.169.254/latest/");
		await guard(metadata.route);
		expect(metadata.calls.aborted).toBe("blockedbyclient");
		expect(sent).toHaveLength(1);
	});

	test("refuses media and streams, checks each host once", async () => {
		const { send, sent } = fakeSend({});
		const guard = createRouteGuard({ resolve: fixtureResolve, send });
		const media = fakeRoute("https://acme.dev/intro.mp4", "media");
		await guard(media.route);
		expect(media.calls.aborted).toBe("blockedbyclient");
		resolveCalls = 0;
		await guard(fakeRoute("https://cdn.acme.dev/a.css", "stylesheet").route);
		await guard(fakeRoute("https://cdn.acme.dev/b.js", "script").route);
		expect(resolveCalls).toBe(1);
		expect(sent).toHaveLength(2);
	});

	test("a failed request is aborted, not retried elsewhere", async () => {
		const guard = createRouteGuard({
			resolve: fixtureResolve,
			send: () => Promise.reject(new Error("socket hang up")),
		});
		const { route, calls } = fakeRoute("https://acme.dev/");
		await guard(route);
		expect(calls.aborted).toBe("failed");
	});
});

describe("guarded image fetch", () => {
	test("a redirect to a private host is refused", async () => {
		const { send, sent } = fakeSend({
			"https://acme.dev/og.png": {
				status: 301,
				headers: { location: "https://192.168.1.10/og.png" },
			},
		});
		await expect(
			fetchPublicImage("https://acme.dev/og.png", {
				resolve: fixtureResolve,
				send,
			})
		).rejects.toThrow();
		expect(sent).toHaveLength(1);
	});

	test("follows public redirects and checks type and header", async () => {
		const { send } = fakeSend({
			"https://acme.dev/og.png": {
				status: 302,
				headers: { location: "https://cdn.acme.dev/og.png" },
			},
			"https://cdn.acme.dev/og.png": {
				headers: { "content-type": "image/png" },
				body: pngBytes(1200, 630),
			},
			"https://cdn.acme.dev/logo.svg": {
				headers: { "content-type": "image/svg+xml" },
				body: new TextEncoder().encode("<svg></svg>".repeat(4)),
			},
			"https://cdn.acme.dev/fake.png": {
				headers: { "content-type": "image/png" },
				body: new TextEncoder().encode("<html>not an image at all</html>"),
			},
		});
		const deps = { resolve: fixtureResolve, send };
		const image = await fetchPublicImage("https://acme.dev/og.png", deps);
		expect(image.url).toBe("https://cdn.acme.dev/og.png");
		expect(image.size).toEqual({ type: "png", width: 1200, height: 630 });
		await expect(
			fetchPublicImage("https://cdn.acme.dev/logo.svg", deps)
		).rejects.toThrow("Not a supported image type");
		await expect(
			fetchPublicImage("https://cdn.acme.dev/fake.png", deps)
		).rejects.toThrow("header");
	});
});
