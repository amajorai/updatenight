/**
 * A browser error as the web app sends it and the API logs it: what broke,
 * where, on which build, and which API request came last, so a reported
 * "Error id" leads to the log lines around it. Nothing in a report names a
 * person: the API adds the signed-in user's id (never an email) from the
 * session itself. Shared by apps/web (the sender) and apps/server (the
 * endpoint), so both agree on the shape and the limits.
 */
import { isRequestId } from "./request-id.ts";

/** Where the web app posts a report (same origin; the API serves it). */
export const CLIENT_ERROR_PATH = "/api/client-errors";

/** The largest report body the API reads, in bytes. */
export const CLIENT_ERROR_MAX_BYTES = 16_384;

/** How a report reached the sender. */
export const CLIENT_ERROR_SOURCES = [
	"boundary",
	"global-boundary",
	"window-error",
	"unhandled-rejection",
] as const;

export type ClientErrorSource = (typeof CLIENT_ERROR_SOURCES)[number];

/** How far a page had come, by document.readyState. */
const READY_STATES = ["loading", "interactive", "complete"] as const;

/** What the page was doing when React gave up on a part of it (#419). */
export interface ClientErrorPageState {
	/** The browser had the whole answer of the page itself. */
	loaded: boolean | null;
	/** A part had not come from the server yet, at the report. */
	partWaiting: boolean | null;
	/** The same, at the moment the page ended; null when it was not seen. */
	partWaitingAtEnd: boolean | null;
	readyState: (typeof READY_STATES)[number];
	/** Bytes of the page itself the browser got: shows an answer cut short. */
	receivedBytes: number | null;
}

/** A report after the API checked and cleaned it. */
export interface ClientErrorReport {
	/** The build of the web app (next.config.ts UN_BUILD_ID). */
	build: string | null;
	/** The commit of the web app, when the build knew it. */
	commit: string | null;
	/** React's digest of a server error, when the error came from one. */
	digest: string | null;
	/** The id shown on the error screen. */
	errorId: string;
	/** The id of the last API answer the page got before the error. */
	lastRequestId: string | null;
	message: string;
	/**
	 * Addresses of stylesheets the page had not loaded, without their query:
	 * they name the file behind React's "CSS failed to load".
	 */
	missingStyles: string[] | null;
	name: string;
	/** The page's path, without its query or hash. */
	page: string;
	/** Only with React error #419, a part the server did not finish. */
	pageState: ClientErrorPageState | null;
	/** The id of the API request that failed, when the error was one. */
	requestId: string | null;
	source: ClientErrorSource;
	stack: string | null;
	/** Window size such as "390x844". */
	viewport: string | null;
}

const LIMIT = {
	build: 64,
	digest: 64,
	message: 500,
	name: 120,
	page: 300,
	stack: 4000,
	style: 300,
	styles: 3,
} as const;

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** A signed token: two or three base64url parts joined by dots (JWT and alike). */
const SIGNED_TOKEN = /[\w-]{16,}\.[\w-]{16,}(?:\.[\w-]+)?/g;
/**
 * The query and hash of an address inside a text (a stack, a message). A
 * stack frame's ":line:column" after them stays.
 */
const URL_QUERY =
	/(\b[a-z][\w+.-]*:\/\/[^\s?#"'()<>]*)[?#][^\s"'()<>]*?(:\d+:\d+)?(?=[\s"'()<>]|$)/gi;
const COMMIT = /^[0-9a-f]{7,40}$/i;
const BUILD = /^[\w.-]{1,64}$/;
const VIEWPORT = /^\d{1,5}x\d{1,5}$/;
/** A path part that looks like a token or an id worth hiding. */
const SECRET_SEGMENT = /^[\w.~-]{32,}$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it removes
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/**
 * A text with what could name a person or open their account taken out:
 * email addresses, signed tokens and the query of any address. Clipped to
 * `max` characters.
 */
export function scrubText(text: string, max: number): string {
	return text
		.replace(CONTROL, "")
		.replace(URL_QUERY, (_match, address: string, position?: string) =>
			position ? `${address}${position}` : address
		)
		.replace(EMAIL, "[email]")
		.replace(SIGNED_TOKEN, "[token]")
		.slice(0, max);
}

/** A page path as a log may hold it: no query, no hash, no token. */
export function scrubPage(value: string): string {
	const cut = value.search(QUERY_OR_HASH);
	const bare = (cut < 0 ? value : value.slice(0, cut)).replace(CONTROL, "");
	const path = bare.startsWith("/") ? bare : `/${bare}`;
	return path
		.split("/")
		.map((part) => (SECRET_SEGMENT.test(part) ? "[token]" : part))
		.join("/")
		.replace(EMAIL, "[email]")
		.slice(0, LIMIT.page);
}

function text(value: unknown, max: number): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const clean = scrubText(value.trim(), max);
	return clean ? clean : null;
}

function matching(value: unknown, pattern: RegExp): string | null {
	return typeof value === "string" && pattern.test(value) ? value : null;
}

function requestIdOrNull(value: unknown): string | null {
	return isRequestId(value) ? value : null;
}

function styles(value: unknown): string[] | null {
	if (!Array.isArray(value)) {
		return null;
	}
	const kept = value
		.slice(0, LIMIT.styles)
		.map((address) => text(address, LIMIT.style))
		.filter((address) => address !== null);
	return kept.length > 0 ? kept : null;
}

function flag(value: unknown): boolean | null {
	return typeof value === "boolean" ? value : null;
}

function byteCount(value: unknown): number | null {
	return Number.isSafeInteger(value) && (value as number) >= 0
		? (value as number)
		: null;
}

function pageState(value: unknown): ClientErrorPageState | null {
	if (!value || typeof value !== "object") {
		return null;
	}
	const raw = value as Record<string, unknown>;
	const readyState = READY_STATES.find((state) => state === raw.readyState);
	if (!readyState) {
		return null;
	}
	return {
		loaded: flag(raw.loaded),
		partWaiting: flag(raw.partWaiting),
		partWaitingAtEnd: flag(raw.partWaitingAtEnd),
		readyState,
		receivedBytes: byteCount(raw.receivedBytes),
	};
}

/**
 * The report in `input` when it is one, cleaned and clipped; null when it is
 * not (no error id, an unknown source, no message and no name).
 */
export function normalizeClientError(input: unknown): ClientErrorReport | null {
	if (!input || typeof input !== "object") {
		return null;
	}
	const raw = input as Record<string, unknown>;
	if (!isRequestId(raw.errorId)) {
		return null;
	}
	const source = CLIENT_ERROR_SOURCES.find((name) => name === raw.source);
	if (!source) {
		return null;
	}
	const name = text(raw.name, LIMIT.name);
	const message = text(raw.message, LIMIT.message);
	if (!(name || message)) {
		return null;
	}
	return {
		build: matching(raw.build, BUILD),
		commit: matching(raw.commit, COMMIT)?.toLowerCase() ?? null,
		digest: text(raw.digest, LIMIT.digest),
		errorId: raw.errorId,
		lastRequestId: requestIdOrNull(raw.lastRequestId),
		message: message ?? "",
		missingStyles: styles(raw.missingStyles),
		name: name ?? "Error",
		page: typeof raw.page === "string" ? scrubPage(raw.page) : "/",
		pageState: pageState(raw.pageState),
		requestId: requestIdOrNull(raw.requestId),
		source,
		stack: text(raw.stack, LIMIT.stack),
		viewport: matching(raw.viewport, VIEWPORT),
	};
}

/** Browser, system and kind of device, read from a User-Agent header. */
export interface DeviceSummary {
	browser: string;
	device: "bot" | "desktop" | "mobile" | "tablet";
	os: string;
}

const QUERY_OR_HASH = /[?#]/;
const BOT = /bot|crawler|spider|headless/i;
const MOBILE = /\bMobile\b/;

const BROWSERS: readonly [string, RegExp][] = [
	["Edge", /\bEdg(?:e|A|iOS)?\/(\d+)/],
	["Opera", /\b(?:OPR|Opera)\/(\d+)/],
	["Samsung Internet", /\bSamsungBrowser\/(\d+)/],
	["Firefox", /\b(?:Firefox|FxiOS)\/(\d+)/],
	["Chrome", /\b(?:Chrome|CriOS)\/(\d+)/],
	["Safari", /\bVersion\/(\d+)(?:[.\d]*) (?:Mobile\/\S+ )?Safari\//],
];

const SYSTEMS: readonly [string, RegExp][] = [
	["iPadOS", /\biPad\b/],
	["iOS", /\b(?:iPhone|iPod)\b/],
	["Android", /\bAndroid\b/],
	["ChromeOS", /\bCrOS\b/],
	["Windows", /\bWindows\b/],
	["macOS", /\bMac OS X\b/],
	["Linux", /\bLinux\b/],
];

/** A short, person-free summary of a User-Agent header. */
export function summarizeUserAgent(
	userAgent: string | null | undefined
): DeviceSummary {
	const ua = (userAgent ?? "").slice(0, 512);
	let browser = "other";
	for (const [label, pattern] of BROWSERS) {
		const version = pattern.exec(ua)?.[1];
		if (version) {
			browser = `${label} ${version}`;
			break;
		}
	}
	const os = SYSTEMS.find(([, pattern]) => pattern.test(ua))?.[0] ?? "other";
	let device: DeviceSummary["device"] = "desktop";
	if (BOT.test(ua)) {
		device = "bot";
	} else if (os === "iPadOS" || (os === "Android" && !MOBILE.test(ua))) {
		device = "tablet";
	} else if (os === "iOS" || os === "Android" || MOBILE.test(ua)) {
		device = "mobile";
	}
	return { browser, device, os };
}
