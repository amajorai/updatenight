/**
 * The polite fetch of the deals stages. Every request goes through the
 * guarded fetch of component-libraries.ts (HTTPS only, private and internal
 * addresses refused, socket pinned against DNS rebinding, size and time
 * caps). On top of it: robots.txt is read once per host and obeyed for
 * every path, each redirect hop is a new request that is checked the same
 * way, and requests to one host are at least a second apart (or the host's
 * Crawl-delay). The user agent is the one every scraper stage sends.
 */
import {
	ALLOW_ALL,
	createHostThrottle,
	DISALLOW_ALL,
	type HostThrottle,
	isPathAllowed,
	parseRobots,
	type RobotsRules,
} from "./deals-robots.ts";

/** The product token in the user agent of the guarded fetch. */
export const DEALS_ROBOTS_TOKEN = "UpdateNightBot";
export const DEALS_MIN_INTERVAL_MS = 1000;
const MS_PER_SECOND = 1000;
/** A host that asks for more than this between requests is skipped. */
const MAX_CRAWL_DELAY_SECONDS = 30;
const MAX_REDIRECT_HOPS = 4;
const HTTP_CLIENT_ERROR = 400;
const HTTP_SERVER_ERROR = 500;
const ROBOTS_CONTENT_TYPES = [
	"text/plain",
	"text/html",
	"application/octet-stream",
] as const;
const JSON_CONTENT_TYPES = ["application/json"] as const;

export interface GuardedRequestOptions {
	allowRedirect?: (from: URL, to: URL) => boolean;
	hostHeaders?: { headers: Record<string, string>; host: string };
}

/** The guarded fetch functions (fetchPublicHtml and fetchPublicText). */
export interface DealsNetwork {
	fetchHtml: (
		url: string,
		options: GuardedRequestOptions
	) => Promise<{ html: string; url: string }>;
	fetchText: (
		url: string,
		contentTypes: readonly string[],
		options: GuardedRequestOptions
	) => Promise<{ text: string; url: string }>;
}

/** A path robots.txt asks us not to fetch, or a host that asks too much. */
export class RobotsBlockedError extends Error {
	/** robots.txt could not be read: the host itself has not said no. */
	readonly temporary: boolean;
	constructor(url: string, reason: string, temporary = false) {
		super(`robots.txt: ${reason} ${url}`);
		this.name = "RobotsBlockedError";
		this.temporary = temporary;
	}
}

export interface PoliteFetchStats {
	/** Pages and documents fetched, robots.txt files included. */
	requests: number;
	robotsBlocked: number;
	robotsFiles: number;
}

export interface PoliteFetcher {
	fetchJson: (
		url: string,
		headers?: Record<string, string>
	) => Promise<unknown>;
	fetchPage: (url: string) => Promise<{ html: string; url: string }>;
	stats: PoliteFetchStats;
}

interface FetchFailure {
	code?: unknown;
	location?: unknown;
	status?: unknown;
}

function failure(error: unknown): FetchFailure {
	return typeof error === "object" && error !== null
		? (error as FetchFailure)
		: {};
}

/** The target of a redirect the guarded fetch did not follow. */
function redirectTarget(error: unknown): string | undefined {
	const { code, location } = failure(error);
	return code === "redirect" && typeof location === "string"
		? location
		: undefined;
}

/**
 * The rules when robots.txt could not be read (RFC 9309): a 4xx answer
 * means there are none; a server error or no answer means stay away.
 */
export function robotsAfterError(error: unknown): RobotsRules {
	const { code, status } = failure(error);
	if (
		code === "http" &&
		typeof status === "number" &&
		status >= HTTP_CLIENT_ERROR &&
		status < HTTP_SERVER_ERROR
	) {
		return ALLOW_ALL;
	}
	return DISALLOW_ALL;
}

const refuseRedirects = () => false;

export function createPoliteFetcher(options: {
	network: DealsNetwork;
	throttle?: HostThrottle;
}): PoliteFetcher {
	const { network } = options;
	const throttle =
		options.throttle ??
		createHostThrottle({ minIntervalMs: DEALS_MIN_INTERVAL_MS });
	const stats: PoliteFetchStats = {
		requests: 0,
		robotsBlocked: 0,
		robotsFiles: 0,
	};
	const robots = new Map<string, Promise<RobotsRules>>();

	async function loadRobots(origin: URL): Promise<RobotsRules> {
		await throttle.wait(origin.host);
		stats.requests++;
		stats.robotsFiles++;
		try {
			// RFC 9309: redirects of robots.txt are followed (the guard checks
			// each hop), so example.com to www.example.com keeps its rules.
			const file = await network.fetchText(
				new URL("/robots.txt", origin).href,
				ROBOTS_CONTENT_TYPES,
				{}
			);
			return parseRobots(file.text, DEALS_ROBOTS_TOKEN);
		} catch (error) {
			return robotsAfterError(error);
		}
	}

	/** Checks robots.txt for `url`; answers the spacing for its host. */
	async function admit(url: URL): Promise<number> {
		let pending = robots.get(url.origin);
		if (!pending) {
			pending = loadRobots(url);
			robots.set(url.origin, pending);
		}
		const rules = await pending;
		if (!isPathAllowed(rules, `${url.pathname}${url.search}`)) {
			stats.robotsBlocked++;
			const unread = rules === DISALLOW_ALL;
			throw new RobotsBlockedError(
				url.href,
				unread ? "not readable, staying away from" : "disallowed",
				unread
			);
		}
		const delay = rules.crawlDelaySeconds ?? 0;
		if (delay > MAX_CRAWL_DELAY_SECONDS) {
			stats.robotsBlocked++;
			throw new RobotsBlockedError(url.href, `crawl delay ${delay} s for`);
		}
		return Math.max(DEALS_MIN_INTERVAL_MS, delay * MS_PER_SECOND);
	}

	/** One request per hop; every hop is admitted and spaced again. */
	async function follow<T>(
		value: string,
		request: (url: URL) => Promise<T>
	): Promise<T> {
		let url = new URL(value);
		for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
			const interval = await admit(url);
			await throttle.wait(url.host, interval);
			stats.requests++;
			try {
				return await request(url);
			} catch (error) {
				const target = redirectTarget(error);
				if (!target) {
					throw error;
				}
				url = new URL(target, url);
			}
		}
		throw new Error(`Too many redirects from ${value}`);
	}

	return {
		stats,
		fetchPage: (value) =>
			follow(value, (url) =>
				network.fetchHtml(url.href, { allowRedirect: refuseRedirects })
			),
		fetchJson: (value, headers) =>
			follow(value, async (url) => {
				const document = await network.fetchText(url.href, JSON_CONTENT_TYPES, {
					allowRedirect: refuseRedirects,
					hostHeaders: headers ? { headers, host: url.hostname } : undefined,
				});
				return JSON.parse(document.text) as unknown;
			}),
	};
}
