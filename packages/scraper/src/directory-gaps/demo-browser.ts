/**
 * Photos of the live demo on a component's docs page, in the locked down
 * Chromium of the covers stage (bulk/cover-browser.ts): every request passes
 * its guard, and each page gets a fresh context.
 */
import type { Browser, BrowserContext, Page } from "playwright";
import {
	type ChromiumLauncher,
	CONSENT_CSS,
	COVER_BROWSER_ARGS,
	findChromium,
	newLockedContext,
	withTimeout,
} from "../bulk/cover-browser.ts";
import { gotoFollowingRedirects } from "../bulk/cover-redirect.ts";
import { type PageRejectReason, rejectPage } from "../bulk/covers-rules.ts";
import { errorLine } from "../error-text.ts";
import {
	DEMO_SELECTORS,
	type DemoBox,
	demoColours,
	MIN_DRAWN,
	pickDemo,
} from "./demo-shot.ts";

/** Tall enough to hold a whole demo below a header that stays in place. */
const VIEWPORT = { height: 1600, width: 1280 };
const NAVIGATION_TIMEOUT_MS = 25_000;
const NETWORK_IDLE_MS = 5000;
const SETTLE_MS = 1500;
const CAPTURE_TIMEOUT_MS = 75_000;
const SAMPLE_WIDTH = 320;
const WEBP_QUALITY = 0.9;

export type DemoShot =
	| { background: string; ok: true; webp: Uint8Array }
	| {
			detail?: string;
			ok: false;
			reason: "blank" | "navigation" | "no-demo" | PageRejectReason;
	  };

export interface DemoBrowser {
	capture: (url: string) => Promise<DemoShot>;
	close: () => Promise<void>;
}

/** Runs in the page: numbers every element that may be a demo. */
function markDemos(selectors: readonly string[]): DemoBox[] {
	const boxes: DemoBox[] = [];
	const shown = (element: Element) => element.getClientRects().length > 0;
	const tabOf = (element: Element) => {
		if (element.getAttribute("role") !== "tabpanel") {
			return {};
		}
		const label = element.getAttribute("aria-labelledby");
		const tab = label ? document.getElementById(label) : null;
		return { tab: tab?.textContent ?? "" };
	};
	for (const [rule, selector] of selectors.entries()) {
		for (const element of Array.from(document.querySelectorAll(selector))) {
			if (boxes.length >= 300) {
				return boxes;
			}
			if (element.hasAttribute("data-un-demo")) {
				continue;
			}
			const id = String(boxes.length);
			element.setAttribute("data-un-demo", id);
			const { height, top, width } = element.getBoundingClientRect();
			boxes.push({
				code: Array.from(element.querySelectorAll("pre")).some(shown),
				height,
				id,
				outside: Boolean(
					element.closest("nav, header, footer, aside, [role='dialog']")
				),
				rule,
				...tabOf(element),
				text: ((element as HTMLElement).innerText ?? "").trim().slice(0, 200),
				top: top + window.scrollY,
				visible: shown(element),
				width,
			});
		}
	}
	return boxes;
}

function readPage() {
	return {
		html: document.documentElement.outerHTML.slice(0, 20_000),
		text: (document.body?.innerText ?? "").slice(0, 6000),
		title: document.title ?? "",
	};
}

/** The photo as WebP, and a small copy of its pixels, made in a blank page. */
async function readShot(context: BrowserContext, png: Uint8Array) {
	const probe = await context.newPage();
	try {
		return await probe.evaluate(
			async ({ b64, quality, sampleWidth }) => {
				const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
				const bitmap = await createImageBitmap(
					new Blob([bytes], { type: "image/png" })
				);
				const draw = (width: number, height: number) => {
					const canvas = new OffscreenCanvas(width, height);
					const context2d = canvas.getContext("2d");
					context2d?.drawImage(bitmap, 0, 0, width, height);
					return { canvas, context2d };
				};
				const full = draw(bitmap.width, bitmap.height);
				const blob = await full.canvas.convertToBlob({
					quality,
					type: "image/webp",
				});
				const webp = new Uint8Array(await blob.arrayBuffer());
				let binary = "";
				for (const byte of webp) {
					binary += String.fromCharCode(byte);
				}
				const width = Math.min(sampleWidth, bitmap.width);
				const height = Math.max(
					1,
					Math.round((bitmap.height * width) / bitmap.width)
				);
				const small = draw(width, height).context2d;
				return {
					height,
					rgba: small
						? Array.from(small.getImageData(0, 0, width, height).data)
						: [],
					webp: btoa(binary),
					width,
				};
			},
			{
				b64: Buffer.from(png).toString("base64"),
				quality: WEBP_QUALITY,
				sampleWidth: SAMPLE_WIDTH,
			}
		);
	} finally {
		await probe.close().catch(() => undefined);
	}
}

async function openPage(page: Page, url: string): Promise<DemoShot | null> {
	page.on("dialog", (dialog) => {
		dialog.dismiss().catch(() => undefined);
	});
	page.on("popup", (popup) => {
		popup.close().catch(() => undefined);
	});
	await page.setViewportSize(VIEWPORT);
	const response = await gotoFollowingRedirects(
		page,
		url,
		NAVIGATION_TIMEOUT_MS
	);
	await page
		.waitForLoadState("networkidle", { timeout: NETWORK_IDLE_MS })
		.catch(() => undefined);
	await page.waitForTimeout(SETTLE_MS);
	const reason = rejectPage({
		...(await page.evaluate(readPage)),
		finalUrl: page.url(),
		// The docs of a password field show one, and are no login wall.
		hasPasswordField: false,
		status: response?.status() ?? 0,
		url,
	});
	if (reason) {
		return { ok: false, reason };
	}
	// A page that is gone often leads home, where the demo is any component's.
	return new URL(page.url()).pathname === "/"
		? { ok: false, reason: "no-demo" }
		: null;
}

async function captureIn(
	context: BrowserContext,
	url: string
): Promise<DemoShot> {
	const page = await context.newPage();
	const refused = await openPage(page, url);
	if (refused) {
		return refused;
	}
	const demo = pickDemo(await page.evaluate(markDemos, DEMO_SELECTORS));
	if (!demo) {
		return { ok: false, reason: "no-demo" };
	}
	const element = page.locator(`[data-un-demo="${demo.id}"]`).first();
	// Many demos start, or load, when they come into view.
	await element.evaluate((node) => node.scrollIntoView({ block: "center" }));
	await page.waitForTimeout(SETTLE_MS);
	const png = await element.screenshot({
		animations: "disabled",
		caret: "hide",
		style: CONSENT_CSS,
		timeout: 15_000,
		type: "png",
	});
	const { height, rgba, webp, width } = await readShot(context, png);
	const { background, drawn } = demoColours(rgba, width, height);
	if (rgba.length === 0 || drawn < MIN_DRAWN) {
		return { ok: false, reason: "blank" };
	}
	return { background, ok: true, webp: Buffer.from(webp, "base64") };
}

/** Throws where Playwright or a browser is not installed. */
export async function launchDemoBrowser(
	launcher?: ChromiumLauncher
): Promise<DemoBrowser> {
	const chromium = launcher ?? (await import("playwright")).chromium;
	const executablePath = findChromium();
	const launch = () =>
		chromium.launch({
			args: [...COVER_BROWSER_ARGS],
			headless: true,
			...(executablePath ? { executablePath } : {}),
		});
	let browser: Promise<Browser> = launch();
	await browser;
	const live = async (): Promise<Browser> => {
		const current = browser;
		const open = await current;
		if (open.isConnected()) {
			return open;
		}
		// Of the pages open at once, the first starts the new browser.
		if (browser === current) {
			browser = launch();
		}
		return await browser;
	};
	return {
		capture: async (url) => {
			const context = await newLockedContext(await live(), {});
			try {
				return await withTimeout(captureIn(context, url), CAPTURE_TIMEOUT_MS);
			} catch (error) {
				return {
					detail: errorLine(error, 200),
					ok: false,
					reason: "navigation",
				};
			} finally {
				await context.close().catch(() => undefined);
			}
		},
		close: async () => {
			await browser.then((open) => open.close()).catch(() => undefined);
		},
	};
}
