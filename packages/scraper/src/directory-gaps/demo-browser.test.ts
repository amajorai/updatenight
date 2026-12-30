import { describe, expect, test } from "bun:test";
import type { ChromiumLauncher } from "../bulk/cover-browser.ts";
import { launchDemoBrowser } from "./demo-browser.ts";
import type { DemoBox } from "./demo-shot.ts";

const URL_IN = "https://ui.example.com/docs/button";
const DEMO: DemoBox = {
	code: false,
	height: 350,
	id: "4",
	outside: false,
	rule: 0,
	text: "Button",
	top: 300,
	visible: true,
	width: 700,
};
const SIZE = 40;

interface FakePage {
	boxes?: DemoBox[];
	/** Something is drawn in the middle of the demo. */
	drawn?: boolean;
	finalUrl?: string;
	/** The page does not open. */
	gone?: boolean;
	status?: number;
}

function rgba(drawn: boolean): number[] {
	return Array.from({ length: SIZE * SIZE }, (_, index) => {
		const x = index % SIZE;
		const y = Math.floor(index / SIZE);
		const inside = Math.abs(x - 20) < 6 && Math.abs(y - 20) < 6;
		return drawn && inside ? [0, 0, 0, 255] : [255, 255, 255, 255];
	}).flat();
}

/** A Playwright launcher with one scripted page. Tests only. */
function fakeLauncher(site: FakePage) {
	const state = { closed: 0, launches: 0, shot: "" };
	const connected: { now: boolean }[] = [];
	const page = {
		close: () => Promise.resolve(),
		evaluate: (run: { name: string }) => {
			if (run.name === "readPage") {
				return Promise.resolve({
					html: "<main></main>",
					text: "Button. Shows a button. ".repeat(60),
					title: "Button",
				});
			}
			if (run.name === "markDemos") {
				return Promise.resolve(site.boxes ?? [DEMO]);
			}
			// The blank page that turns the photo into WebP.
			return Promise.resolve({
				height: SIZE,
				rgba: rgba(site.drawn ?? true),
				webp: Buffer.from("webp").toString("base64"),
				width: SIZE,
			});
		},
		goto: () =>
			site.gone
				? Promise.reject(new Error("net::ERR_FAILED"))
				: Promise.resolve({ status: () => site.status ?? 200 }),
		locator: (selector: string) => ({
			first: () => ({
				evaluate: () => Promise.resolve(),
				screenshot: () => {
					state.shot = selector;
					return Promise.resolve(Buffer.from("png"));
				},
			}),
		}),
		mainFrame: () => null,
		on: () => undefined,
		setViewportSize: () => Promise.resolve(),
		url: () => site.finalUrl ?? URL_IN,
		waitForLoadState: () => Promise.resolve(),
		waitForTimeout: () => Promise.resolve(),
	};
	const launcher = {
		launch: () => {
			state.launches++;
			const open = { now: true };
			connected.push(open);
			return Promise.resolve({
				close: () => Promise.resolve(),
				isConnected: () => open.now,
				newContext: () =>
					Promise.resolve({
						close: () => {
							state.closed++;
							return Promise.resolve();
						},
						newPage: () => Promise.resolve(page),
						route: () => Promise.resolve(),
						routeWebSocket: () => Promise.resolve(),
					}),
			});
		},
	} as unknown as ChromiumLauncher;
	const crash = () => {
		for (const open of connected) {
			open.now = false;
		}
	};
	return { crash, launcher, state };
}

describe("launchDemoBrowser", () => {
	test("photographs the demo and reads the colour around it", async () => {
		const { launcher, state } = fakeLauncher({});
		const browser = await launchDemoBrowser(launcher);

		const shot = await browser.capture(URL_IN);

		expect(shot).toMatchObject({ background: "#ffffff", ok: true });
		expect(shot.ok && Buffer.from(shot.webp).toString()).toBe("webp");
		expect(state).toMatchObject({ closed: 1, shot: '[data-un-demo="4"]' });
	});

	test.each<[string, FakePage, string]>([
		["has no demo", { boxes: [] }, "no-demo"],
		["leads home", { finalUrl: "https://ui.example.com/" }, "no-demo"],
		["shows an empty demo", { drawn: false }, "blank"],
		["is gone", { status: 404 }, "error-page"],
		["does not open", { gone: true }, "navigation"],
	])("takes no photo when the page %s", async (_name, site, reason) => {
		const { launcher, state } = fakeLauncher(site);
		const browser = await launchDemoBrowser(launcher);

		expect(await browser.capture(URL_IN)).toMatchObject({ ok: false, reason });
		expect(state.closed).toBe(1);
	});

	test("starts one new browser after a crash", async () => {
		const { crash, launcher, state } = fakeLauncher({});
		const browser = await launchDemoBrowser(launcher);
		crash();

		const shots = await Promise.all([
			browser.capture(URL_IN),
			browser.capture(URL_IN),
		]);

		expect(shots.every((shot) => shot.ok)).toBe(true);
		expect(state.launches).toBe(2);
	});
});
