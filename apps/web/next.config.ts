import path from "node:path";
import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { buildGitSha } from "../../packages/config/src/build-version";
import { legacyDocsRedirects } from "./src/docs/lib/legacy-redirects";
import { appUrl } from "./src/docs/lib/shared";
import { SERVER_ACTION_ID_KEY } from "./src/lib/fresh/action-id-key";
import { NAME_REDIRECTS } from "./src/lib/name-redirects";
import { STACK_REDIRECTS } from "./src/lib/stack-redirects";

const PAGE_EXTENSIONS = ["tsx", "ts", "jsx", "js"];

// Files named page.dev.tsx or layout.dev.tsx (the /dev UI kit) are routes
// only under `next dev`. In every other phase "page.dev" is not a route file
// name, so a production build has no /dev route and bundles none of it.
const DEV_ONLY_PAGE_EXTENSIONS = ["dev.tsx"];

const TRAILING_SLASHES = /\/+$/;

// A service worker file must never come from an HTTP cache, or a new version
// could not replace a stuck one.
const WORKER_SCRIPT_HEADERS = [
	{
		key: "Cache-Control",
		value: "no-cache, no-store, must-revalidate",
	},
	{
		key: "Content-Type",
		value: "application/javascript; charset=utf-8",
	},
];

/**
 * This build's id: Next's own build id (generateBuildId) and the id in the
 * page and in /version.json (src/lib/fresh/build-id.ts). A build can pass
 * one as UN_BUILD_ID; without it every build makes a random one, so every
 * deploy still reaches open tabs. Set in the environment the first time this
 * file is read, so the build workers Next starts later read the same id.
 */
process.env.UN_BUILD_ID ||= `${Date.now().toString(36)}${Math.random()
	.toString(36)
	.slice(2, 8)}`;
const BUILD_ID = process.env.UN_BUILD_ID;

/**
 * Next puts this key into the id of every server action. Without one, each
 * build makes a random key, so every id changed with every deploy and a form
 * in a page opened before it failed with "Failed to find Server Action"
 * (#260). A fixed key keeps the id of an action that did not change.
 *
 * It is public on purpose. Next also encrypts what an inline action closes
 * over with it, and this app has none: every action sits in a "use server"
 * file, which src/lib/fresh/action-ids.test.ts checks. A builder can still
 * pass its own key.
 */
process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ||= SERVER_ACTION_ID_KEY;

/**
 * The Git commit of this build (a builder's UN_GIT_SHA, else the checkout's
 * .git), for the footer, /version.json and error reports
 * (src/lib/trace/build-info.ts). Empty when neither is there.
 */
process.env.UN_GIT_SHA =
	buildGitSha(path.join(import.meta.dirname, "../../")) ?? "";
const GIT_SHA = process.env.UN_GIT_SHA;

// The docs (content/docs, app/docs) are MDX pages compiled by fumadocs-mdx
// (source.config.ts), which writes the collections into .source.
const withMDX = createMDX();

const nextConfig: NextConfig = {
	// Inlined into the code at build time (src/lib/fresh/build-id.ts).
	env: { UN_BUILD_ID: BUILD_ID, UN_GIT_SHA: GIT_SHA },
	generateBuildId: () => BUILD_ID,
	output: "standalone",
	pageExtensions: PAGE_EXTENSIONS,
	// The dev-only Next.js badge sits in the bottom left corner, on top of the
	// phone tab bar and of cards. Build and runtime errors still show without it.
	devIndicators: false,
	// The /ai chat streams through the API proxy below and can pause longer
	// than the default 30 seconds while a tool runs.
	//
	// The other two keep `next build` inside the deploy host's memory cap,
	// which falls to about 3.5 GB when the host is busy (#226). The image build
	// starts without a cache and throws the new one away, so writing it only
	// costs memory. Two workers are enough for the few static pages.
	experimental: {
		proxyTimeout: 300_000,
		turbopackFileSystemCacheForBuild: false,
		cpus: 2,
	},
	// The web types are checked by `bun run check-types` (scripts/verify.ts runs
	// it before `next build` in apps/web/Dockerfile, and the workspace check
	// runs it too), in a process of its own. Checking them again inside
	// `next build` kept the compiler and the type checker in one process (#226).
	typescript: { ignoreBuildErrors: true },
	outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
	// takumi's native rendering core must not be bundled, and its platform
	// .node binary has to be traced into the standalone output for the og routes.
	// fumadocs-ui/og/takumi (the docs' cards, app/og/docs) imports takumi-js.
	serverExternalPackages: [
		"@takumi-rs/image-response",
		"@takumi-rs/core",
		"takumi-js",
	],
	// The Markdown of an API reference page is made from its .mdx file, read from
	// disk while the site runs (src/docs/lib/source.ts), so the files go along (#463).
	outputFileTracingIncludes: {
		"/og/**": [
			"../../node_modules/.bun/@takumi-rs+core*/**",
			// Chinese, Japanese and Korean letters (app/og/og-cjk.ts).
			"../../packages/carousel/assets/noto-sans-cjk-subset.woff2",
		],
		"/api/docs/mcp": ["./content/docs/api/reference/**/*.mdx"],
		"/docs/llms-full.txt": ["./content/docs/api/reference/**/*.mdx"],
		"/llms.mdx/docs/**": ["./content/docs/api/reference/**/*.mdx"],
	},
	transpilePackages: [
		"@updatenight/ui",
		"@updatenight/env",
		"@updatenight/analytics",
		"@updatenight/carousel",
		"@updatenight/icons",
	],
	headers() {
		return Promise.resolve([
			// The offline worker.
			{ source: "/sw.js", headers: WORKER_SCRIPT_HEADERS },
			// Its parts, loaded by the worker (public/sw-*.js), and the worker that
			// removes it, served at the old address after the move
			// (public/sw-remove.js, SITE-ADDRESS.md at the repo root).
			{
				source: "/:part(sw-[a-z]+\\.js)",
				headers: WORKER_SCRIPT_HEADERS,
			},
			// Share cards are for social previews, not image search. Crawlers may
			// still fetch them (robots.txt leaves /og open for card previews).
			{
				source: "/og/:path*",
				headers: [{ key: "X-Robots-Tag", value: "noindex" }],
			},
			{
				source: "/site.webmanifest",
				headers: [
					{
						key: "Content-Type",
						value: "application/manifest+json; charset=utf-8",
					},
				],
			},
		]);
	},
	// Tools, skills, MCP servers and components share one directory page. The
	// old list pages move to it with the matching type; Next.js carries the
	// rest of the query (?category=) over. Entry pages such as /tools/<slug>,
	// category landings and the tools feed keep their own paths.
	redirects() {
		return Promise.resolve([
			// The old docs host (docs.updatenight.com) moves to the docs here,
			// first, so its /mcp is not the directory's.
			...legacyDocsRedirects(appUrl),
			// Every A Major product keeps its brand kit at /brand.
			{ source: "/brand-kit", destination: "/brand", permanent: true },
			{
				source: "/tools",
				destination: "/directory?type=tools",
				permanent: true,
			},
			{
				source: "/skills",
				destination: "/directory?type=skills",
				permanent: true,
			},
			{ source: "/mcp", destination: "/directory?type=mcp", permanent: true },
			{
				source: "/libraries",
				destination: "/directory?type=components",
				permanent: true,
			},
			{
				source: "/agents",
				destination: "/directory?type=agents",
				permanent: true,
			},
			// Names people guess for the same lists.
			{
				source: "/components",
				destination: "/directory?type=components",
				permanent: true,
			},
			{
				source: "/mcp-servers",
				destination: "/directory?type=mcp",
				permanent: true,
			},
			// The working stack lives with the shared ones under /stacks.
			...STACK_REDIRECTS,
			// A list a person page or a setting sits under, and the names of a
			// place, each lead to that place.
			...NAME_REDIRECTS,
		]);
	},
	// app/sitemap.ts serves the sitemap files (/sitemap/<id>.xml) and the
	// index that lists them lives at app/sitemap-index.xml, under the usual
	// address.
	//
	// The browser reaches the API through this host: /api goes on to the API
	// server when no route of the web app matches (fallback). The session
	// cookie is then set on the web host, where the web app's server reads it to
	// render signed-in pages (src/lib/api-base.ts). /ai is a page of the web
	// app, so the chat goes through /api/ai-chat. The API server sends an
	// OAuth callback that reached its own host here too (apps/server/src/
	// web-handoff.ts).
	rewrites() {
		const api = process.env.NEXT_PUBLIC_SERVER_URL?.replace(
			TRAILING_SLASHES,
			""
		);
		return Promise.resolve({
			beforeFiles: [],
			afterFiles: [
				{ source: "/sitemap.xml", destination: "/sitemap-index.xml" },
				...(api ? [{ source: "/api/ai-chat", destination: `${api}/ai` }] : []),
			],
			fallback: api
				? [
						// Not /api/v1: the old newsletter's paths (legacy-newsletter-paths.json).
						{
							source: "/api/:group((?!v1(?:/|$))[^/]+)/:path*",
							destination: `${api}/api/:group/:path*`,
						},
					]
				: [],
		});
	},
	images: {
		// Covers come from other hosts (GitHub share cards above all), and those
		// hosts answer 429 when the optimizer fetches many at once. Keep each
		// optimized picture for a week so a cover is fetched once, not on every
		// cache expiry.
		minimumCacheTTL: 60 * 60 * 24 * 7,
		remotePatterns: [
			{
				protocol: "https",
				hostname: "**",
			},
		],
	},
};

export default function config(phase: string): NextConfig {
	if (phase !== PHASE_DEVELOPMENT_SERVER) {
		return withMDX(nextConfig);
	}
	return withMDX({
		...nextConfig,
		pageExtensions: [...DEV_ONLY_PAGE_EXTENSIONS, ...PAGE_EXTENSIONS],
		// The signed-in pages test serves the app as app.updatenight-e2e.localhost.
		allowedDevOrigins: ["*.updatenight-e2e.localhost"],
	});
}
