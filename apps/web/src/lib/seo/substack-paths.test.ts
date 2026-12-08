import { describe, expect, it } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import config from "../../../next.config";
import {
	pathSegments,
	SUBSTACK_PATHS_KEPT_BY_APP,
	SUBSTACK_REDIRECT_PATHS,
	substackPathFor,
} from "./substack-paths";

const WEB_ROOT = join(import.meta.dir, "../../..");
const APP_DIR = join(WEB_ROOT, "app");
const PUBLIC_DIR = join(WEB_ROOT, "public");
const ROUTE_FILE_RE = /^(page|route)(\.dev)?\.(tsx|ts|jsx|js)$/;
/** Metadata files of the app folder and the address each one answers. */
const METADATA_FILES: Record<string, string> = {
	robots: "robots.txt",
	sitemap: "sitemap.xml",
	manifest: "manifest.webmanifest",
};
const SOURCE_EXTENSION_RE = /\.(tsx|ts|jsx|js)$/;
const CATCH_ALL = "*";
const ANY_ONE = ":";

/** One route segment: a fixed name, ANY_ONE for a slug, CATCH_ALL for the rest. */
function routeSegment(name: string): string {
	if (name.startsWith("[...") || name.startsWith("[[...")) {
		return CATCH_ALL;
	}
	if (name.startsWith("[")) {
		return ANY_ONE;
	}
	return name;
}

/** Every address the app folder serves, as route segments. */
function appRoutes(dir = APP_DIR, base: string[] = []): string[][] {
	const routes: string[][] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const name = entry.name;
		if (entry.isDirectory()) {
			// Parallel slots (@modal) and private folders (_x) add no address;
			// route groups ((home)) add no segment.
			if (name.startsWith("@") || name.startsWith("_")) {
				continue;
			}
			const group = name.startsWith("(") && name.endsWith(")");
			const next = group ? base : [...base, routeSegment(name)];
			routes.push(...appRoutes(join(dir, name), next));
		} else if (ROUTE_FILE_RE.test(name)) {
			routes.push(base);
		} else {
			const metadata = METADATA_FILES[name.replace(SOURCE_EXTENSION_RE, "")];
			if (metadata && SOURCE_EXTENSION_RE.test(name)) {
				routes.push([...base, metadata]);
			}
		}
	}
	return routes;
}

/** The top-level files and folders of public/, as route segments. */
function publicRoutes(): string[][] {
	return readdirSync(PUBLIC_DIR).map((name) => [name, CATCH_ALL]);
}

/** A next.config source ("/og/:path*") as route segments. */
function configSegments(source: string): string[] {
	return pathSegments(source).map((part) => {
		if (part.startsWith(":")) {
			return part.endsWith("*") || part.endsWith("+") ? CATCH_ALL : ANY_ONE;
		}
		return part;
	});
}

/** The sources of every redirect, rewrite and header rule of next.config. */
async function configRoutes(): Promise<string[][]> {
	const nextConfig = config("phase-production-build");
	const rewrites = (await nextConfig.rewrites?.()) ?? [];
	const rewriteList = Array.isArray(rewrites)
		? rewrites
		: [...rewrites.beforeFiles, ...rewrites.afterFiles, ...rewrites.fallback];
	const rules = [
		...((await nextConfig.redirects?.()) ?? []),
		...rewriteList,
		...((await nextConfig.headers?.()) ?? []),
	];
	return rules.map((rule) => configSegments(rule.source));
}

/**
 * Whether a route answers an address at or under the prefix: its segments
 * agree with the prefix's as far as the prefix goes.
 */
function claims(route: readonly string[], prefix: readonly string[]): boolean {
	for (const [index, part] of prefix.entries()) {
		const segment = route[index];
		if (segment === undefined) {
			return false;
		}
		if (segment === CATCH_ALL) {
			return true;
		}
		if (segment !== ANY_ONE && segment !== part) {
			return false;
		}
	}
	return true;
}

async function everyRoute(): Promise<string[][]> {
	return [...appRoutes(), ...publicRoutes(), ...(await configRoutes())];
}

describe("old Substack paths", () => {
	it("finds the app's own routes, so the check below means something", async () => {
		const routes = (await everyRoute()).map((route) => `/${route.join("/")}`);
		expect(routes).toContain("/newsletter");
		expect(routes).toContain("/newsletter/:");
		expect(routes).toContain("/account");
		expect(routes).toContain("/robots.txt");
		expect(routes).toContain("/sitemap.xml");
	});

	it("are not served by any app route, public file, redirect or rewrite", async () => {
		const routes = await everyRoute();
		const clashes = SUBSTACK_REDIRECT_PATHS.flatMap((entry) =>
			routes
				.filter((route) => claims(route, pathSegments(entry.path)))
				.map((route) => `${entry.path} <- /${route.join("/")}`)
		);
		expect(clashes).toEqual([]);
	});

	it("keeps the shared paths that the app still serves", async () => {
		const routes = await everyRoute();
		for (const entry of SUBSTACK_PATHS_KEPT_BY_APP) {
			const owned = routes.some((route) =>
				claims(route, pathSegments(entry.path))
			);
			expect({ path: entry.path, owned }).toEqual({
				path: entry.path,
				owned: true,
			});
		}
	});

	it("lists each path once, apart from the kept ones", () => {
		const paths = SUBSTACK_REDIRECT_PATHS.map((entry) => entry.path);
		expect(new Set(paths).size).toBe(paths.length);
		for (const kept of SUBSTACK_PATHS_KEPT_BY_APP) {
			expect(paths).not.toContain(kept.path);
		}
	});

	it("matches a request path by whole segments", () => {
		expect(substackPathFor("/p/some-post/comments")?.path).toBe("/p");
		expect(substackPathFor("/archive?sort=new")?.path).toBe("/archive");
		expect(substackPathFor("/api/v1/free")?.path).toBe("/api/v1");
		expect(substackPathFor("/pricing")).toBeUndefined();
		expect(substackPathFor("/api/oembed")).toBeUndefined();
		expect(substackPathFor("/newsletter/weekly-2026-12-05")).toBeUndefined();
	});
});
