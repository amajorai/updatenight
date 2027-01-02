import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	ANALYTICS_EXCLUDE,
	guardAnalytics,
	isTokenPage,
	TOKEN_PAGE_PATHS,
} from "./analytics-guard";

const TOKEN_PAGES = [
	"/newsletter/confirm",
	"/newsletter/unsubscribe",
	"/newsletter/preferences",
	"/alerts/unsubscribe",
	"/confirm-email",
	"/outreach/unsubscribe",
];
const OTHER_PAGES = [
	"/",
	"/newsletter",
	"/newsletter/weekly-2026-12-05",
	"/newsletter/confirmed",
	"/newsletter/preferences/more",
	"/pricing",
];

const ANY_DEPTH_RE = /\*\*/g;
const ONE_SEGMENT_RE = /([^.])\*/g;

/**
 * How the analytics script reads its `data-exclude` attribute, copied from
 * the script (script.exclusions.outbound-links.js, read on 6 Dec 2026).
 */
function scriptExcludes(rules: string, pathname: string): boolean {
	return rules.split(",").some((rule) => {
		const pattern = rule
			.trim()
			.replace(ANY_DEPTH_RE, ".*")
			.replace(ONE_SEGMENT_RE, "$1[^\\s/]*");
		return new RegExp(`^${pattern}/?$`).test(pathname);
	});
}

describe("pages whose address holds a reader's token", () => {
	test("are the pages behind an email link and nothing else", () => {
		expect([...TOKEN_PAGE_PATHS].sort()).toEqual([...TOKEN_PAGES].sort());
		for (const path of TOKEN_PAGES) {
			expect(isTokenPage(path)).toBe(true);
			expect(isTokenPage(`${path}/`)).toBe(true);
		}
		for (const path of OTHER_PAGES) {
			expect(isTokenPage(path)).toBe(false);
		}
		expect(isTokenPage(null)).toBe(false);
	});

	test("are the pages the script's own exclusion rule matches", () => {
		for (const path of TOKEN_PAGES) {
			expect(scriptExcludes(ANALYTICS_EXCLUDE, path)).toBe(true);
			expect(scriptExcludes(ANALYTICS_EXCLUDE, `${path}/`)).toBe(true);
		}
		for (const path of OTHER_PAGES) {
			expect(scriptExcludes(ANALYTICS_EXCLUDE, path)).toBe(false);
		}
	});
});

describe("events the script sends by itself", () => {
	function page(pathname: string) {
		const sent: unknown[][] = [];
		const target: { plausible?: unknown } = {
			plausible: (...args: unknown[]) => {
				sent.push(args);
			},
		};
		const where = { pathname };
		guardAnalytics(target, () => where.pathname);
		const send = target.plausible as (
			name: string,
			options?: { callback?: () => void; props?: Record<string, string> }
		) => void;
		return { send, sent, target, where };
	}

	test("are dropped on a token page, and the click still goes on", () => {
		const { send, sent } = page("/newsletter/unsubscribe");
		let wentOn = 0;
		// What the script sends for a click on a link to another site.
		send("Outbound Link: Click", {
			props: { url: "https://example.com" },
			callback: () => {
				wentOn += 1;
			},
		});
		send("pageview");
		expect(sent).toEqual([]);
		expect(wentOn).toBe(1);
	});

	test("go out unchanged on every other page", () => {
		const { send, sent } = page("/newsletter");
		const options = { props: { url: "https://example.com" } };
		send("Outbound Link: Click", options);
		expect(sent).toEqual([["Outbound Link: Click", options]]);
	});

	test("follow the page the reader is on now, not the one the script loaded on", () => {
		const { send, sent, where } = page("/pricing");
		send("one");
		where.pathname = "/newsletter/confirm";
		send("two");
		where.pathname = "/";
		send("three");
		expect(sent.map(([name]) => name)).toEqual(["one", "three"]);
	});

	test("are guarded once, however often the guard is put on", () => {
		const { send, sent, target } = page("/pricing");
		guardAnalytics(target, () => "/pricing");
		guardAnalytics(target, () => "/pricing");
		expect(target.plausible).toBe(send);
		send("once");
		expect(sent).toHaveLength(1);
		// Nothing to guard before the script is there.
		const empty: { plausible?: unknown } = {};
		guardAnalytics(empty, () => "/");
		expect(empty.plausible).toBeUndefined();
	});
});

describe("the root layout", () => {
	test("loads the analytics script only through the guarded component", () => {
		const layout = readFileSync(
			join(import.meta.dir, "../../app/layout.tsx"),
			"utf8"
		);
		expect(layout).toContain("<AnalyticsScript domain={SITE_HOST} />");
		expect(layout).not.toContain("next/script");
		expect(layout).not.toContain("data.amajor.ai");
	});
});
