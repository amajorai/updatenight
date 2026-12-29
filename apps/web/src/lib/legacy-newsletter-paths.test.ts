import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { NextRequest } from "next/server";
import nextConfig from "../../next.config";
import { proxy } from "../../proxy";

// The old Substack paths on updatenight.com answer 301 to the newsletter's own
// host after the app moves there (legacy-newsletter-paths.json). That only
// works while the app owns nothing under them: no page or route handler, no
// redirect or rewrite in next.config.ts, no file in public/, and no redirect,
// rewrite or own response from proxy.ts.

const WEB_ROOT = join(import.meta.dirname, "../..");
const APP_DIR = join(WEB_ROOT, "app");
const PUBLIC_DIR = join(WEB_ROOT, "public");

interface LegacyPaths {
	keptByApp: Record<string, string>;
	ourPages: { map: Record<string, string> };
	postsWithoutPage: { paths: string[] };
	redirect: string[];
	target: string;
}

const LEGACY: LegacyPaths = JSON.parse(
	readFileSync(join(WEB_ROOT, "legacy-newsletter-paths.json"), "utf8")
);

/** "/x/*": every path under /x/. */
const PREFIX_MARK = /\/\*$/;
/** A parameter of a next.config source: ":slug", ":path*", ":rest+". */
const CONFIG_PARAM = /^:(\w+)([*+?]?)$/;
const LEGACY_PATH_SHAPE = /^\/[a-z0-9/-]+(\/\*)?$/;
const ROUTE_FILE = /^(page|route)\.(tsx?|jsx?)$|^page\.dev\.tsx$/;
/** Metadata route files at the top of app/ and the addresses they serve. */
const METADATA_ROUTES: Record<string, string[][]> = {
	"robots.ts": [["robots.txt"]],
	"sitemap.ts": [["sitemap.xml"], ["sitemap", "[id]"]],
};

function segmentsOf(path: string): string[] {
	return path.split("/").filter(Boolean);
}

/** The address of URL segments, for example "/p/a-post". */
function pathOf(segments: string[]): string {
	return `/${segments.join("/")}`;
}

/** The URL segments of an app/ directory, or null when it is no address. */
function urlSegments(dirSegments: string[]): string[] | null {
	const out: string[] = [];
	for (const segment of dirSegments) {
		if (segment.startsWith("@") || segment.startsWith("_")) {
			return null;
		}
		if (segment.startsWith("(")) {
			// A route group adds nothing; an intercepting route "(.)x" is a
			// view of a route that exists elsewhere.
			if (segment.startsWith("(.") || segment.startsWith("(..")) {
				return null;
			}
			continue;
		}
		out.push(segment);
	}
	return out;
}

function appRoutes(): string[][] {
	const routes: string[][] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, entry.name);
			if (entry.isDirectory()) {
				walk(full);
				continue;
			}
			const dirSegments = relative(APP_DIR, dir).split(sep).filter(Boolean);
			if (dir === APP_DIR && METADATA_ROUTES[entry.name]) {
				routes.push(...(METADATA_ROUTES[entry.name] ?? []));
			} else if (ROUTE_FILE.test(entry.name)) {
				const segments = urlSegments(dirSegments);
				if (segments) {
					routes.push(segments);
				}
			}
		}
	};
	walk(APP_DIR);
	return routes;
}

function publicFiles(): string[][] {
	const files: string[][] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, entry.name);
			if (entry.isDirectory()) {
				walk(full);
			} else {
				files.push(relative(PUBLIC_DIR, full).split(sep));
			}
		}
	};
	walk(PUBLIC_DIR);
	return files;
}

/** A next.config source such as "/x/:slug*" in the app/ folder notation. */
function configSourceSegments(source: string): string[] {
	return segmentsOf(source).map((segment) => {
		const param = CONFIG_PARAM.exec(segment);
		if (!param) {
			return segment;
		}
		const [, name, modifier] = param;
		if (modifier === "*") {
			return `[[...${name}]]`;
		}
		if (modifier === "+") {
			return `[...${name}]`;
		}
		return `[${name}]`;
	});
}

/** Whether a route pattern (app/ notation) matches a concrete address. */
function routeMatches(pattern: string[], url: string[]): boolean {
	const [head, ...rest] = pattern;
	if (head === undefined) {
		return url.length === 0;
	}
	if (head.startsWith("[[...")) {
		return true;
	}
	if (head.startsWith("[...")) {
		return url.length > 0;
	}
	if (url.length === 0) {
		return false;
	}
	const isParam = head.startsWith("[") && head.endsWith("]");
	return (isParam || head === url[0]) && routeMatches(rest, url.slice(1));
}

/** Concrete addresses under a legacy path, to test each pattern against. */
function samplesOf(legacy: string): string[][] {
	const base = segmentsOf(legacy.replace(PREFIX_MARK, ""));
	if (!PREFIX_MARK.test(legacy)) {
		return [base];
	}
	return [
		[...base, "a-post"],
		[...base, "a-post", "comments"],
	];
}

/** Whether a static address lies on or under a legacy path. */
function coveredBy(legacy: string, url: string[]): boolean {
	const base = segmentsOf(legacy.replace(PREFIX_MARK, ""));
	const startsWithBase = base.every((segment, index) => url[index] === segment);
	if (!startsWithBase) {
		return false;
	}
	return PREFIX_MARK.test(legacy)
		? url.length > base.length
		: url.length === base.length;
}

// The newsletter paths matter on updatenight.com only: a rule kept to another
// another host (the old docs host, for one) never answers them there.
const APP_HOSTS = new Set([
	"updatenight.com",
	"www.updatenight.com",
	"app.updatenight.com",
]);

function forOtherHost(rule: { has?: { type: string; value?: string }[] }) {
	return (
		rule.has?.some(
			(condition) =>
				condition.type === "host" && !APP_HOSTS.has(condition.value ?? "")
		) ?? false
	);
}

async function configPatterns(): Promise<
	{ kind: string; pattern: string[] }[]
> {
	const config = nextConfig("phase-production-build");
	const redirects = (await config.redirects?.()) ?? [];
	const rewrites = (await config.rewrites?.()) ?? [];
	const rewriteList = Array.isArray(rewrites)
		? rewrites
		: [...rewrites.beforeFiles, ...rewrites.afterFiles, ...rewrites.fallback];
	return [
		...redirects
			.filter((rule) => !forOtherHost(rule))
			.map((rule) => ({
				kind: `redirect ${rule.source}`,
				pattern: configSourceSegments(rule.source),
			})),
		...rewriteList
			.filter((rule) => !forOtherHost(rule))
			.map((rule) => ({
				kind: `rewrite ${rule.source}`,
				pattern: configSourceSegments(rule.source),
			})),
	];
}

describe("old newsletter paths", () => {
	test("the list holds the paths Infra redirects, to one fixed host", () => {
		expect(LEGACY.target).toBe("https://updatenight.substack.com");
		expect(LEGACY.redirect).toEqual(
			expect.arrayContaining([
				"/p/*",
				"/archive",
				"/feed",
				"/subscribe",
				"/about",
				"/podcast",
				"/s/*",
				"/api/v1/*",
			])
		);
		for (const path of LEGACY.redirect) {
			expect(path).toMatch(LEGACY_PATH_SHAPE);
		}
	});

	test("the app has no page or route handler under any of them", () => {
		const routes = appRoutes();
		expect(routes.length).toBeGreaterThan(50);
		for (const legacy of LEGACY.redirect) {
			for (const sample of samplesOf(legacy)) {
				const owners = routes.filter((route) => routeMatches(route, sample));
				expect(owners, `${legacy} (${pathOf(sample)})`).toEqual([]);
			}
		}
	});

	test("next.config has no redirect or rewrite under any of them", async () => {
		const patterns = await configPatterns();
		expect(patterns.length).toBeGreaterThan(0);
		for (const legacy of LEGACY.redirect) {
			for (const sample of samplesOf(legacy)) {
				const owners = patterns
					.filter(({ pattern }) => routeMatches(pattern, sample))
					.map(({ kind }) => kind);
				expect(owners, `${legacy} (${pathOf(sample)})`).toEqual([]);
			}
		}
	});

	test("public/ has no file under any of them", () => {
		const files = publicFiles();
		expect(files.length).toBeGreaterThan(0);
		for (const legacy of LEGACY.redirect) {
			const owned = files.filter((file) => coveredBy(legacy, file));
			expect(owned, legacy).toEqual([]);
		}
	});

	test("proxy.ts lets every one of them through untouched", async () => {
		// The proxy's matcher takes every path but _next/static, _next/image and
		// favicon.ico, so it runs on all of them; it must only pass them on.
		for (const legacy of LEGACY.redirect) {
			for (const sample of samplesOf(legacy)) {
				const address = pathOf(sample);
				const response = await proxy(
					new NextRequest(new URL(address, "https://updatenight.com"))
				);
				const handled = {
					status: response.status,
					next: response.headers.get("x-middleware-next"),
					location: response.headers.get("location"),
					rewrite: response.headers.get("x-middleware-rewrite"),
				};
				expect(handled, `${legacy} (${address})`).toEqual({
					status: 200,
					next: "1",
					location: null,
					rewrite: null,
				});
			}
		}
	});

	test("an old path with a page of our own is on the list and leads to a real page", () => {
		const routes = appRoutes();
		for (const [old, page] of Object.entries(LEGACY.ourPages.map)) {
			expect(old).toMatch(LEGACY_PATH_SHAPE);
			expect(
				LEGACY.redirect.some((legacy) => coveredBy(legacy, segmentsOf(old))),
				old
			).toBe(true);
			expect(
				routes.some((route) => routeMatches(route, segmentsOf(page))),
				page
			).toBe(true);
			// The page is no old path itself, or the two rules would loop.
			expect(
				LEGACY.redirect.some((legacy) => coveredBy(legacy, segmentsOf(page))),
				page
			).toBe(false);
		}
	});

	test("every known post without a page here still reaches the old host", () => {
		const { paths } = LEGACY.postsWithoutPage;
		expect(paths.length).toBeGreaterThan(0);
		expect(new Set(paths).size).toBe(paths.length);
		for (const post of paths) {
			expect(coveredBy("/p/*", segmentsOf(post)), post).toBe(true);
			expect(LEGACY.ourPages.map[post], post).toBeUndefined();
		}
	});

	test("the paths kept out of the list are the app's own", () => {
		const routes = appRoutes();
		for (const kept of Object.keys(LEGACY.keptByApp)) {
			expect(LEGACY.redirect).not.toContain(kept);
			expect(
				routes.some((route) => routeMatches(route, segmentsOf(kept))),
				kept
			).toBe(true);
		}
	});
});
