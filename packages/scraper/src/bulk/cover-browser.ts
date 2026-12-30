/**
 * Website screenshots for the covers stage, in a locked down Chromium on
 * the owner's PC. Every request a page makes goes through `createRouteGuard`:
 * only https to public hosts, each on a socket pinned to a checked address,
 * redirects never followed by the guard itself, so the browser sends each
 * hop through the guard again. Service workers, WebSockets, downloads,
 * popups, dialogs and permissions are off; each site gets a fresh context.
 */
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Browser, BrowserContext, BrowserType, Route } from "playwright";
import { errorLine, errorMessage } from "../error-text.ts";
import { gotoFollowingRedirects } from "./cover-redirect.ts";
import {
	isBlankShot,
	type PageRejectReason,
	rejectPage,
	shotStats,
} from "./covers-rules.ts";
import {
	type PinnedTarget,
	type ResolveTarget,
	resolvePinnedTarget,
	type SendPinned,
	sendPinned,
} from "./guarded-fetch.ts";
import { safeImageUrl } from "./page-text.ts";

const VIEWPORT = { width: 1280, height: 800 };
const ANY_URL_RE = /.*/;
const NAVIGATION_TIMEOUT_MS = 25_000;
const NETWORK_IDLE_MS = 5000;
// Two seconds after network idle: animations: "disabled" stops CSS
// animations only, and JavaScript hero reveals were caught half drawn at 1 s.
const SETTLE_MS = 2000;
const CAPTURE_TIMEOUT_MS = 75_000;
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_RESOURCE_BYTES = 15 * 1024 * 1024;
const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 100;
const CHROMIUM_DIR_RE = /^chromium-(\d+)$/;
const USER_AGENT =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

/** Request types the guard refuses outright: large or never ending. */
const BLOCKED_TYPES = new Set([
	"media",
	"websocket",
	"eventsource",
	"texttrack",
]);

/** Request headers the guard sets itself or that only make sense per hop. */
const DROPPED_REQUEST_HEADERS = new Set([
	"accept-encoding",
	"connection",
	"content-length",
	"host",
	"keep-alive",
	"proxy-connection",
	"transfer-encoding",
	"upgrade",
]);

/** Hides common cookie and consent banners and chat launchers while the shot is taken. */
export const CONSENT_CSS = `
#intercom-container, .intercom-lightweight-app, .intercom-launcher,
#hubspot-messages-iframe-container, #drift-widget-container, #drift-frame-chat,
#drift-frame-controller, .crisp-client, #crisp-chatbox, #tidio-chat,
#chat-widget-container, iframe#launcher, iframe#webWidget,
iframe[title*="chat" i], iframe[title*="messaging" i],
[id*="chat-widget" i], [class*="chat-widget" i],
#onetrust-banner-sdk, #onetrust-consent-sdk, .onetrust-pc-dark-filter,
#CybotCookiebotDialog, #CybotCookiebotDialogBodyUnderlay, #usercentrics-root,
#truste-consent-track, .truste_box_overlay, #qc-cmp2-container, .fc-consent-root,
#didomi-host, .osano-cm-window, .termly-styles-root, #hs-eu-cookie-confirmation,
.cky-consent-container, .cky-overlay, #klaro, .klaro, #cmpbox, #cmpwrapper,
.cc-window, .cc-banner, .cookieconsent, #cookieconsent, #cookie-banner,
#cookieBanner, .cookie-banner, #cookie-consent, .cookie-consent, #cookie-notice,
.cookie-notice, #gdpr-cookie-message, .gdpr-banner, #CookieConsent,
[id*="cookie-consent" i], [class*="cookie-consent" i], [id*="cookie-banner" i],
[class*="cookie-banner" i], [aria-label*="cookie" i][role="dialog"],
[aria-label*="consent" i][role="dialog"], iframe[src*="consent" i] {
	display: none !important;
	visibility: hidden !important;
}
`;

/** The parts of a Playwright route the guard uses, so tests can fake it. */
export interface GuardRoute {
	abort: (errorCode?: string) => Promise<void>;
	fulfill: (response: {
		body: Buffer;
		headers: Record<string, string>;
		status: number;
	}) => Promise<void>;
	request: () => {
		allHeaders: () => Promise<Record<string, string>>;
		method: () => string;
		postDataBuffer: () => Buffer | null;
		resourceType: () => string;
		url: () => string;
	};
}

export interface RouteGuardOptions {
	maxBytes?: number;
	onBlocked?: (url: string, reason: string) => void;
	resolve?: ResolveTarget;
	send?: SendPinned;
	timeoutMs?: number;
}

function outgoingHeaders(
	headers: Record<string, string>
): Record<string, string> {
	const kept: Record<string, string> = {};
	for (const [name, value] of Object.entries(headers)) {
		const lower = name.toLowerCase();
		if (!(lower.startsWith(":") || DROPPED_REQUEST_HEADERS.has(lower))) {
			kept[lower] = value;
		}
	}
	return kept;
}

/**
 * The `context.route("**\/*")` handler. Aborts anything that is not https
 * on port 443 to a public host (resolved and checked with the existing
 * guard, cached per host for the life of the context), and performs every
 * allowed request itself on a pinned socket without following redirects.
 * A redirect goes back to the browser as it came, so the next hop is a new
 * request that passes this guard again.
 */
export function createRouteGuard(options: RouteGuardOptions = {}) {
	const resolve = options.resolve ?? resolvePinnedTarget;
	const send = options.send ?? sendPinned;
	const hosts = new Map<string, Promise<PinnedTarget["address"]>>();
	const blocked = (url: string, reason: string) => {
		options.onBlocked?.(url, reason);
	};

	const addressFor = (url: URL): Promise<PinnedTarget["address"]> => {
		const key = url.host.toLowerCase();
		let pending = hosts.get(key);
		if (!pending) {
			pending = resolve(`https://${url.host}/`).then(
				(target) => target.address
			);
			hosts.set(key, pending);
		}
		return pending;
	};

	return async (route: GuardRoute): Promise<void> => {
		const request = route.request();
		const raw = request.url();
		let url: URL;
		try {
			url = new URL(raw);
		} catch {
			blocked(raw, "invalid url");
			await route.abort("blockedbyclient");
			return;
		}
		if (url.protocol !== "https:" || url.username || url.password) {
			blocked(raw, "not https");
			await route.abort("blockedbyclient");
			return;
		}
		if (BLOCKED_TYPES.has(request.resourceType())) {
			await route.abort("blockedbyclient");
			return;
		}
		let target: PinnedTarget;
		try {
			// The origin (scheme, port, host name, every address) passes the
			// guard once per host; the socket is pinned to the checked address.
			target = { url, address: await addressFor(url) };
		} catch (error) {
			blocked(raw, errorMessage(error));
			await route.abort("blockedbyclient");
			return;
		}
		try {
			const body = request.postDataBuffer();
			const response = await send(target, {
				method: request.method(),
				headers: outgoingHeaders(await request.allHeaders()),
				...(body ? { body } : {}),
				maxBytes: options.maxBytes ?? MAX_RESOURCE_BYTES,
				timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
			});
			await route.fulfill({
				status: response.status,
				headers: response.headers,
				body: Buffer.from(response.body),
			});
		} catch {
			await route.abort("failed").catch(() => undefined);
		}
	};
}

/** The newest Chromium that Playwright installed on this machine, if any. */
export function findChromium(): string | undefined {
	const configured = process.env.COVERS_CHROMIUM_PATH;
	if (configured) {
		return configured;
	}
	const base =
		process.env.PLAYWRIGHT_BROWSERS_PATH ??
		(process.platform === "win32"
			? join(process.env.LOCALAPPDATA ?? "", "ms-playwright")
			: join(homedir(), ".cache", "ms-playwright"));
	let dirs: string[];
	try {
		dirs = readdirSync(base);
	} catch {
		return;
	}
	const builds = dirs
		.map((name) => ({ name, build: Number(CHROMIUM_DIR_RE.exec(name)?.[1]) }))
		.filter((dir) => Number.isFinite(dir.build) && dir.build > 0)
		.sort((a, b) => b.build - a.build);
	const inner = [
		["chrome-win64", "chrome.exe"],
		["chrome-win", "chrome.exe"],
		["chrome-linux64", "chrome"],
		["chrome-linux", "chrome"],
		["chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"],
	];
	for (const dir of builds) {
		for (const parts of inner) {
			const path = join(base, dir.name, ...parts);
			if (existsSync(path)) {
				return path;
			}
		}
	}
	return;
}

export type CaptureFailReason = "navigation" | "blank" | PageRejectReason;

export type CaptureResult =
	| {
			finalUrl: string;
			jpeg: Uint8Array;
			ok: true;
			ogImage?: string;
	  }
	| {
			detail?: string;
			finalUrl?: string;
			ok: false;
			ogImage?: string;
			reason: CaptureFailReason;
	  };

/** The failed capture of a page that did not load or did not answer in time. */
function navigationFailure(error: unknown): CaptureResult {
	return { ok: false, reason: "navigation", detail: errorLine(error, 200) };
}

export interface CoverBrowser {
	capture: (url: string) => Promise<CaptureResult>;
	close: () => Promise<void>;
}

interface PageInfo {
	hasPasswordField: boolean;
	html: string;
	og: string;
	text: string;
	title: string;
}

async function samplePixels(
	context: BrowserContext,
	jpeg: Uint8Array
): Promise<number[]> {
	const probe = await context.newPage();
	try {
		return await probe.evaluate(
			async ({ b64, width, height }) => {
				const binary = atob(b64);
				const bytes = new Uint8Array(binary.length);
				for (let i = 0; i < binary.length; i++) {
					bytes[i] = binary.charCodeAt(i);
				}
				const bitmap = await createImageBitmap(
					new Blob([bytes], { type: "image/jpeg" })
				);
				const canvas = new OffscreenCanvas(width, height);
				const context2d = canvas.getContext("2d");
				if (!context2d) {
					return [];
				}
				context2d.drawImage(bitmap, 0, 0, width, height);
				return Array.from(context2d.getImageData(0, 0, width, height).data);
			},
			{
				b64: Buffer.from(jpeg).toString("base64"),
				width: SAMPLE_WIDTH,
				height: SAMPLE_HEIGHT,
			}
		);
	} finally {
		await probe.close().catch(() => undefined);
	}
}

function readPageInfo(): PageInfo {
	const meta = document.querySelector(
		'meta[property="og:image"], meta[name="og:image"], meta[property="og:image:url"], meta[name="twitter:image"], meta[property="twitter:image"]'
	);
	return {
		title: document.title ?? "",
		text: (document.body?.innerText ?? "").slice(0, 6000),
		html: document.documentElement.outerHTML.slice(0, 20_000),
		hasPasswordField: Boolean(document.querySelector('input[type="password"]')),
		og: meta?.getAttribute("content") ?? "",
	};
}

async function captureIn(
	context: BrowserContext,
	url: string
): Promise<CaptureResult> {
	const page = await context.newPage();
	page.on("dialog", (dialog) => {
		dialog.dismiss().catch(() => undefined);
	});
	page.on("popup", (popup) => {
		popup.close().catch(() => undefined);
	});
	let status = 0;
	try {
		// Redirects are followed hop by hop, see cover-redirect.ts.
		const response = await gotoFollowingRedirects(
			page,
			url,
			NAVIGATION_TIMEOUT_MS
		);
		status = response?.status() ?? 0;
	} catch (error) {
		return navigationFailure(error);
	}
	await page
		.waitForLoadState("networkidle", { timeout: NETWORK_IDLE_MS })
		.catch(() => undefined);
	await page.waitForTimeout(SETTLE_MS);
	const finalUrl = page.url();
	const info = await page.evaluate(readPageInfo);
	const ogImage = safeImageUrl(info.og, finalUrl);
	const reason = rejectPage({
		url,
		finalUrl,
		status,
		title: info.title,
		text: info.text,
		html: info.html,
		hasPasswordField: info.hasPasswordField,
	});
	if (reason) {
		return { ok: false, reason, finalUrl, ...(ogImage ? { ogImage } : {}) };
	}
	const jpeg = await page.screenshot({
		type: "jpeg",
		quality: 80,
		style: CONSENT_CSS,
		animations: "disabled",
		caret: "hide",
		timeout: 15_000,
	});
	const pixels = await samplePixels(context, jpeg);
	if (pixels.length === 0 || isBlankShot(shotStats(pixels))) {
		return {
			ok: false,
			reason: "blank",
			finalUrl,
			...(ogImage ? { ogImage } : {}),
		};
	}
	return { ok: true, jpeg, finalUrl, ...(ogImage ? { ogImage } : {}) };
}

export async function newLockedContext(
	browser: Browser,
	guard: RouteGuardOptions
): Promise<BrowserContext> {
	const context = await browser.newContext({
		viewport: VIEWPORT,
		deviceScaleFactor: 1,
		userAgent: USER_AGENT,
		locale: "en-US",
		acceptDownloads: false,
		serviceWorkers: "block",
		permissions: [],
		bypassCSP: false,
		ignoreHTTPSErrors: false,
		javaScriptEnabled: true,
	});
	const handler = createRouteGuard(guard);
	await context.route("**/*", (route: Route) => handler(route));
	// Never connect a WebSocket: the handler neither forwards nor answers.
	await context.routeWebSocket(ANY_URL_RE, (socket) => {
		socket.close().catch(() => undefined);
	});
	return context;
}

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(
			() => reject(new Error(`capture took longer than ${ms / 1000} s`)),
			ms
		);
	});
	return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Chromium switches of the screenshot browser. The route guard answers every
 * request itself (fulfill or abort), so the browser never needs a socket or a
 * DNS answer of its own. Link rel=preconnect and dns-prefetch hints, though,
 * open bare DNS lookups and TCP/TLS connects that `context.route` never sees.
 * `--dns-prefetch-disable` is Chromium's long documented switch against DNS
 * prefetching (newer builds may ignore it). The part that holds is the host
 * resolver rule from Chromium's network switches: every name or address the
 * browser itself tries to resolve fails with NOT_FOUND, so a preconnect or
 * prefetch never gets a socket. Requests the route guard fulfills do not
 * resolve in the browser, so pages still load.
 */
export const COVER_BROWSER_ARGS: readonly string[] = [
	"--disable-blink-features=AutomationControlled",
	"--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
	"--webrtc-ip-handling-policy=disable_non_proxied_udp",
	"--disable-features=NetworkPrediction,InterestFeedContentSuggestions,MediaRouter",
	"--no-pings",
	"--disable-background-networking",
	"--disable-sync",
	"--no-first-run",
	"--dns-prefetch-disable",
	"--host-resolver-rules=MAP * ~NOTFOUND",
];

/** The part of Playwright's `chromium` that the launch uses; tests pass a fake. */
export type ChromiumLauncher = Pick<BrowserType, "launch">;

/**
 * Launches the locked down Chromium. Throws when Playwright or a browser
 * is not available, so the caller can fall back to the pending cover.
 */
export async function launchCoverBrowser(
	guard: RouteGuardOptions = {},
	launcher?: ChromiumLauncher
): Promise<CoverBrowser> {
	const chromium = launcher ?? (await import("playwright")).chromium;
	const executablePath = findChromium();
	const launch = () =>
		chromium.launch({
			headless: true,
			...(executablePath ? { executablePath } : {}),
			args: [...COVER_BROWSER_ARGS],
		});
	let browser = await launch();
	let relaunching: Promise<Browser> | null = null;
	const live = async (): Promise<Browser> => {
		if (browser.isConnected()) {
			return browser;
		}
		relaunching ??= launch().then((next) => {
			browser = next;
			relaunching = null;
			return next;
		});
		return await relaunching;
	};
	return {
		capture: async (url) => {
			const context = await newLockedContext(await live(), guard);
			try {
				return await withTimeout(captureIn(context, url), CAPTURE_TIMEOUT_MS);
			} catch (error) {
				return navigationFailure(error);
			} finally {
				await context.close().catch(() => undefined);
			}
		},
		close: async () => {
			await browser.close().catch(() => undefined);
		},
	};
}
