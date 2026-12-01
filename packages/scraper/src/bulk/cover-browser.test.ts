import { describe, expect, test } from "bun:test";
import type { Browser, LaunchOptions } from "playwright";
import {
	type ChromiumLauncher,
	COVER_BROWSER_ARGS,
	launchCoverBrowser,
} from "./cover-browser.ts";

const EXCLUDE_RULE_RE = /EXCLUDE/i;
const REROUTE_FLAG_RE = /^--(host-rules|proxy-server|proxy-pac-url)=/;
const UNSAFE_FLAG_RE = /^--(ignore-certificate-errors|no-sandbox)$/;

/** A launcher that records each launch and hands back an inert browser. */
function fakeLauncher() {
	const launches: LaunchOptions[] = [];
	let closed = 0;
	const browser = {
		isConnected: () => true,
		close: () => {
			closed += 1;
			return Promise.resolve();
		},
	} as unknown as Browser;
	const launcher: ChromiumLauncher = {
		launch: (options?: LaunchOptions) => {
			launches.push(options ?? {});
			return Promise.resolve(browser);
		},
	};
	return { launcher, launches, closedCount: () => closed };
}

describe("screenshot browser launch arguments", () => {
	test("turn off DNS prefetch and make the browser's own name lookups fail", () => {
		expect(COVER_BROWSER_ARGS).toContain("--dns-prefetch-disable");
		expect(COVER_BROWSER_ARGS).toContain(
			"--host-resolver-rules=MAP * ~NOTFOUND"
		);
	});

	test("no resolver rule lets a host through, and no flag opens the network again", () => {
		const resolverRules = COVER_BROWSER_ARGS.filter((arg) =>
			arg.startsWith("--host-resolver-rules=")
		);
		expect(resolverRules).toEqual(["--host-resolver-rules=MAP * ~NOTFOUND"]);
		for (const arg of COVER_BROWSER_ARGS) {
			expect(arg).not.toMatch(EXCLUDE_RULE_RE);
			expect(arg).not.toMatch(REROUTE_FLAG_RE);
			expect(arg).not.toMatch(UNSAFE_FLAG_RE);
		}
	});

	test("keep the earlier network lockdown flags", () => {
		expect(COVER_BROWSER_ARGS).toEqual(
			expect.arrayContaining([
				"--disable-features=NetworkPrediction,InterestFeedContentSuggestions,MediaRouter",
				"--no-pings",
				"--disable-background-networking",
				"--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
				"--webrtc-ip-handling-policy=disable_non_proxied_udp",
			])
		);
	});

	test("launchCoverBrowser passes exactly these flags, headless", async () => {
		const { launcher, launches, closedCount } = fakeLauncher();
		const browser = await launchCoverBrowser({}, launcher);
		expect(launches).toHaveLength(1);
		expect(launches[0]?.headless).toBe(true);
		expect(launches[0]?.args).toEqual([...COVER_BROWSER_ARGS]);
		await browser.close();
		expect(closedCount()).toBe(1);
	});
});
