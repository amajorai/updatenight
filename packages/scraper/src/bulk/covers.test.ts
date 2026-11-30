import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "./cli.ts";
import type { SourceContent } from "./content.ts";
import {
	type CaptureResult,
	type CoverBrowser,
	createRouteGuard,
	type GuardRoute,
} from "./cover-browser.ts";
import {
	type CoverServices,
	coversQuery,
	githubRepoUrl,
	resolveCover,
	saveCover,
} from "./covers.ts";
import { imageSize } from "./covers-rules.ts";
import type { PipelineDeps } from "./deps.ts";
import { buildEntryFields, ExtractAnswerSchema } from "./extract.ts";
import {
	type FetchedImage,
	fetchPublicImage,
	type GuardedRequest,
	type GuardedResponse,
	type PinnedTarget,
	resolvePinnedTarget,
} from "./guarded-fetch.ts";

function pngBytes(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(40);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
	bytes.set([0x49, 0x48, 0x44, 0x52], 12);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	return bytes;
}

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

function repoContent(homepage: string | undefined, readme = ""): SourceContent {
	return {
		state: "ok",
		text: "",
		meta: {},
		url: "https://github.com/acme/tool",
		readme,
		github: {
			fullName: "acme/tool",
			htmlUrl: "https://github.com/acme/tool",
			archived: false,
			topics: [],
			...(homepage ? { homepage } : {}),
		},
	};
}

function image(url: string, width: number, height: number): FetchedImage {
	const bytes = pngBytes(width, height);
	const size = imageSize(bytes);
	if (!size) {
		throw new Error("bad fixture");
	}
	return { bytes, contentType: "image/png", size, url };
}

interface FakeOptions {
	/** URLs whose first fetch fails before the fixture is served. */
	failOnce?: string[];
	html?: string;
	images?: Record<string, FetchedImage>;
	publicUrls?: (url: string) => boolean;
	repo?: SourceContent;
	shot?: CaptureResult | null;
	upload?: CoverServices["upload"];
}

function fakeServices(options: FakeOptions) {
	const uploads: string[] = [];
	const fetched: string[] = [];
	const captured: string[] = [];
	const browser: CoverBrowser | null =
		options.shot === null
			? null
			: {
					capture: (url) => {
						captured.push(url);
						return Promise.resolve(
							options.shot ?? {
								ok: true,
								jpeg: new Uint8Array([1, 2, 3]),
								finalUrl: url,
							}
						);
					},
					close: async () => undefined,
				};
	const services: CoverServices = {
		browser: async () => browser,
		checkUrl: async (url) => options.publicUrls?.(url) ?? true,
		close: async () => undefined,
		fetchContent: async () => options.repo ?? repoContent(undefined),
		fetchHtml: async (url) => ({ html: options.html ?? "", url }),
		fetchImage: (url) => {
			const firstTry = !fetched.includes(url);
			fetched.push(url);
			if (firstTry && options.failOnce?.includes(url)) {
				return Promise.reject(new Error(`timeout for ${url}`));
			}
			const found = options.images?.[url];
			if (!found) {
				return Promise.reject(new Error(`no fixture for ${url}`));
			}
			return Promise.resolve(found);
		},
		now: () => new Date("2026-11-29T00:00:00Z"),
		sleep: async () => undefined,
		upload:
			options.upload ??
			((_bytes, key) => {
				uploads.push(key);
				return Promise.resolve(`https://r2.test/${key}`);
			}),
	};
	return { services, uploads, fetched, captured };
}

const VERSION = new Date("2026-11-29T00:00:00Z").getTime().toString(36);

describe("cover rules end to end with fakes", () => {
	test("a repo with a website: screenshot cover, website stored, repo kept", async () => {
		const readme = "![demo](./docs/demo.png)";
		const fake = fakeServices({
			repo: repoContent("https://acme.dev", readme),
			images: {
				"https://raw.githubusercontent.com/acme/tool/HEAD/docs/demo.png": image(
					"x",
					1000,
					600
				),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "tool",
				slug: "acme",
				homepageUrl: "https://github.com/acme/tool",
				ogImage: "https://opengraph.githubassets.com/1/acme/tool",
				screenshots: ["https://opengraph.githubassets.com/1/acme/tool"],
			},
			fake.services
		);
		expect(fake.captured).toEqual(["https://acme.dev/"]);
		expect(outcome.cover).toEqual({
			coverSource: "screenshot",
			ogImage: `https://r2.test/covers/tool/acme.jpg?v=${VERSION}`,
			screenshots: [
				`https://r2.test/covers/tool/acme.jpg?v=${VERSION}`,
				`https://r2.test/covers/tool/acme-readme.png?v=${VERSION}`,
			],
		});
		expect(outcome.entryFields).toEqual({
			homepageUrl: "https://acme.dev/",
			repoUrl: "https://github.com/acme/tool",
		});
	});

	test("a challenge page falls through to a wide og:image", async () => {
		const fake = fakeServices({
			shot: {
				ok: false,
				reason: "challenge",
				ogImage: "https://acme.dev/og.png",
			},
			images: { "https://acme.dev/og.png": image("x", 1200, 630) },
		});
		const outcome = await resolveCover(
			{ kind: "mcp", slug: "acme", homepageUrl: "https://acme.dev" },
			fake.services
		);
		expect(outcome.cover?.coverSource).toBe("og");
		expect(fake.uploads).toEqual(["covers/mcp/acme-og.png"]);
		expect(outcome.failures).toEqual([
			{ rule: "screenshot", reason: "challenge" },
		]);
	});

	test("a repo with no website takes the first large README image", async () => {
		const readme = [
			"![build](https://img.shields.io/badge/build-passing-green)",
			"![tiny](https://cdn.acme.dev/tiny.png)",
			"![hero](https://cdn.acme.dev/hero.png)",
		].join("\n");
		const fake = fakeServices({
			repo: repoContent(undefined, readme),
			images: {
				"https://cdn.acme.dev/tiny.png": image("x", 120, 120),
				"https://cdn.acme.dev/hero.png": image("x", 1280, 720),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "skill",
				slug: "acme",
				homepageUrl: "https://github.com/acme/tool",
			},
			fake.services
		);
		expect(fake.captured).toEqual([]);
		expect(fake.fetched).toEqual([
			"https://cdn.acme.dev/tiny.png",
			"https://cdn.acme.dev/hero.png",
		]);
		expect(outcome.cover?.coverSource).toBe("readme");
		expect(fake.uploads).toEqual(["covers/skill/acme-readme.png"]);
		expect(outcome.entryFields).toEqual({
			repoUrl: "https://github.com/acme/tool",
		});
	});

	test("the GitHub card only when nothing else is found", async () => {
		const fake = fakeServices({
			repo: repoContent("https://www.npmjs.com/package/acme"),
			images: {
				"https://opengraph.githubassets.com/1/acme/tool": image("x", 1200, 600),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "tool",
				slug: "acme",
				homepageUrl: "https://github.com/acme/tool",
				repoUrl: "https://github.com/acme/tool",
			},
			fake.services
		);
		expect(outcome.cover?.coverSource).toBe("github-card");
		expect(fake.uploads).toEqual(["covers/tool/acme-card.png"]);
		expect(outcome.entryFields).toEqual({});
	});

	test("a GitHub card that fails once is fetched again", async () => {
		const card = "https://opengraph.githubassets.com/1/acme/tool";
		const fake = fakeServices({
			repo: repoContent(undefined),
			failOnce: [card],
			images: { [card]: image("x", 1200, 600) },
		});
		const outcome = await resolveCover(
			{ kind: "tool", slug: "acme", repoUrl: "https://github.com/acme/tool" },
			fake.services
		);
		expect(fake.fetched).toEqual([card, card]);
		expect(outcome.cover?.coverSource).toBe("github-card");
		expect(outcome.failures).toEqual([]);
	});

	test("an entry with no cover stays unchecked for the next run", async () => {
		const sets: Record<string, unknown>[] = [];
		const deps = {
			models: {
				Entry: {
					updateOne: (
						_filter: unknown,
						update: { $set: Record<string, unknown> }
					) => {
						sets.push(update.$set);
						return Promise.resolve();
					},
				},
			},
		} as unknown as PipelineDeps;
		const checkedAt = new Date("2026-11-29T00:00:00Z");
		const entry = { kind: "tool", slug: "acme" };
		await saveCover(
			deps,
			entry,
			{ cover: null, entryFields: {}, failures: [], website: null },
			checkedAt
		);
		await saveCover(
			deps,
			entry,
			{
				cover: {
					coverSource: "readme",
					ogImage: "https://r2.test/a.png",
					screenshots: ["https://r2.test/a.png"],
				},
				entryFields: {},
				failures: [],
				website: null,
			},
			checkedAt
		);
		await saveCover(
			deps,
			entry,
			{
				cover: null,
				entryFields: { repoUrl: "https://github.com/acme/tool" },
				failures: [],
				website: null,
			},
			checkedAt
		);
		expect(sets).toHaveLength(2);
		expect(sets[0]?.coverCheckedAt).toEqual(checkedAt);
		expect(sets[1]).toEqual({ repoUrl: "https://github.com/acme/tool" });
	});

	test("without a browser the cover is pending and keeps the best other image", async () => {
		const fake = fakeServices({
			shot: null,
			html: '<meta property="og:image" content="/og.png">',
			images: { "https://acme.dev/og.png": image("x", 1200, 630) },
		});
		const outcome = await resolveCover(
			{ kind: "tool", slug: "acme", homepageUrl: "https://acme.dev" },
			fake.services
		);
		expect(outcome.cover?.coverSource).toBe("pending");
		expect(outcome.cover?.ogImage).toBe(
			`https://r2.test/covers/tool/acme-og.png?v=${VERSION}`
		);
	});

	test("a homepage that fails the public URL guard is never opened", async () => {
		const fake = fakeServices({
			publicUrls: (url) => !url.includes("intranet"),
			repo: repoContent(undefined),
			images: {
				"https://opengraph.githubassets.com/1/acme/tool": image("x", 1200, 600),
			},
		});
		const outcome = await resolveCover(
			{
				kind: "tool",
				slug: "acme",
				homepageUrl: "https://intranet.acme.dev",
				repoUrl: "https://github.com/acme/tool",
			},
			fake.services
		);
		expect(fake.captured).toEqual([]);
		expect(outcome.website).toBeNull();
		expect(outcome.cover?.coverSource).toBe("github-card");
	});

	test("an R2 failure or an unreadable repo is thrown for a retry", async () => {
		const failing = fakeServices({
			upload: () => Promise.reject(new Error("R2 down")),
		});
		await expect(
			resolveCover(
				{ kind: "tool", slug: "acme", homepageUrl: "https://acme.dev" },
				failing.services
			)
		).rejects.toThrow("R2 down");
		const unreadable = fakeServices({
			repo: { state: "unreadable", text: "", meta: {}, url: "x", error: "403" },
		});
		await expect(
			resolveCover(
				{
					kind: "tool",
					slug: "acme",
					homepageUrl: "https://github.com/acme/tool",
				},
				unreadable.services
			)
		).rejects.toThrow("GitHub repo unreadable");
	});
});

describe("covers stage selection", () => {
	test("repo URLs from GitHub links", () => {
		expect(githubRepoUrl("https://github.com/acme/tool/tree/main/docs")).toBe(
			"https://github.com/acme/tool"
		);
		expect(githubRepoUrl("https://github.com/acme/tool.git")).toBe(
			"https://github.com/acme/tool"
		);
		expect(githubRepoUrl("https://github.com/orgs/acme")).toBeUndefined();
		expect(githubRepoUrl("https://acme.dev")).toBeUndefined();
	});

	test("skips checked entries unless forced; narrows to GitHub cards on request", () => {
		const normal = JSON.stringify(coversQuery({}));
		expect(normal).toContain("coverCheckedAt");
		expect(normal).not.toContain("opengraph");
		const forced = JSON.stringify(
			coversQuery({ force: true, onlyGithubCards: true })
		);
		expect(forced).not.toContain("coverCheckedAt");
		expect(forced).toContain("opengraph");
		expect(forced).toContain("pending");
	});

	test("narrows to the kinds given with --kind", () => {
		const args = parseCliArgs(["covers", "--kind", "tool,mcp"]);
		expect(args.kinds).toEqual(["tool", "mcp"]);
		const query = coversQuery({ kinds: args.kinds }) as {
			$and: Record<string, unknown>[];
		};
		expect(query.$and).toContainEqual({ kind: { $in: ["tool", "mcp"] } });
		expect(JSON.stringify(coversQuery({}))).not.toContain('"kind"');
		expect(() => parseCliArgs(["covers", "--kind", ""])).toThrow("--kind");
		expect(() => parseCliArgs(["covers", "--kind", "$where"])).toThrow(
			"--kind"
		);
	});
});

describe("extract keeps the website and the repo apart", () => {
	const deps = {
		ai: { extractModel: "fake" },
		assertPublicUrl: async () => undefined,
		now: () => new Date("2026-11-29T00:00:00Z"),
		resolveBrandId: async () => undefined,
	} as unknown as PipelineDeps;

	test("a GitHub homepage answer gives way to the repo's website", async () => {
		const answer = ExtractAnswerSchema.parse({
			verdict: "entry",
			kind: "tool",
			name: "Acme",
			homepageUrl: "https://github.com/acme/tool",
			categories: [],
			tags: [],
		});
		const built = await buildEntryFields(
			deps,
			{ url: "https://github.com/acme/tool", kind: "discord" },
			answer,
			{
				...repoContent("https://acme.dev"),
				image: "https://opengraph.githubassets.com/1/acme/tool",
			},
			"tool"
		);
		expect(built?.homepageUrl).toBe("https://acme.dev");
		expect(built?.repoUrl).toBe("https://github.com/acme/tool");
		expect(built?.fields.coverSource).toBe("pending");
	});
});
