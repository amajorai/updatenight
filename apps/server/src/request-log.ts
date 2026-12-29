/**
 * The request log of the server: one event per request (evlog), with the
 * method, the path and the status of the request in it.
 *
 * Some newsletter addresses carry a reader's signed token in their path: the
 * open pixel, the tracked link and the one-click unsubscribe. The unsubscribe
 * token does not expire and lets its holder change that reader's settings,
 * so it must never reach a log file or a log service. The log therefore
 * gets the path with the token replaced by "[token]", and never a query
 * string (the confirm, settings and unsubscribe calls carry `?token=`).
 * This is the one place that decides what the log sees of an address.
 */
import {
	REQUEST_ID_HEADER,
	requestIdOrNew,
} from "@updatenight/config/request-id";
import type { EvlogVariables } from "evlog/hono";
import {
	type BaseEvlogOptions,
	createMiddlewareLogger,
	extractSafeHeaders,
} from "evlog/toolkit";
import type { MiddlewareHandler } from "hono";

/** What the log shows in the place of a token. */
export const TOKEN_MARK = "[token]";

/**
 * The routes with a token in their path (newsletter-tracking.ts,
 * alert-email.ts and outreach-opt-out.ts of the API): everything after the
 * prefix is the token, whatever its form.
 */
const TOKEN_PATH_RE =
	/^(\/api\/(?:newsletter\/(?:c|o|u)|alerts\/email\/u|outreach\/opt-out\/u))\/.+$/;
/** The open pixel keeps its file ending, so the log still tells it apart. */
const PIXEL_PREFIX = "/api/newsletter/o";
const PIXEL_ENDING = ".gif";

/**
 * The path of a request as the log may hold it: without a query string, and
 * with the token of a mail link masked.
 */
export function loggedPath(path: string): string {
	const query = path.indexOf("?");
	const bare = query < 0 ? path : path.slice(0, query);
	const match = TOKEN_PATH_RE.exec(bare);
	if (!match) {
		return bare;
	}
	const prefix = match[1] ?? "";
	const ending =
		prefix === PIXEL_PREFIX && bare.endsWith(PIXEL_ENDING) ? PIXEL_ENDING : "";
	return `${prefix}/${TOKEN_MARK}${ending}`;
}

/** Headers that hold an address, which can hold a token in its query. */
const ADDRESS_HEADERS = ["referer", "referrer", "x-original-url"];

/** The request headers a log enricher or drain may see: none with an address. */
function loggedHeaders(headers: Headers): Record<string, string> {
	const safe = extractSafeHeaders(headers);
	for (const name of Object.keys(safe)) {
		if (ADDRESS_HEADERS.includes(name.toLowerCase())) {
			delete safe[name];
		}
	}
	return safe;
}

/**
 * The request logger of the server, in the place of evlog's own Hono
 * middleware: the same event, but its path comes from loggedPath. The logger
 * of the request is `c.get("log")`.
 */
export function requestLog(
	options: BaseEvlogOptions = {}
): MiddlewareHandler<EvlogVariables> {
	return async (c, next) => {
		const { finish, logger, skipped } = createMiddlewareLogger({
			...options,
			method: c.req.method,
			path: loggedPath(c.req.path),
			// The id the requestId middleware gave the request (log-context.ts),
			// so the wide event, the console lines and the answer share it.
			requestId:
				(c.get("requestId" as never) as string | undefined) ||
				requestIdOrNew(c.req.header(REQUEST_ID_HEADER)),
			headers: loggedHeaders(c.req.raw.headers),
		});
		if (skipped) {
			await next();
			return;
		}
		c.set("log", logger);
		try {
			await next();
			await finish({ status: c.res.status });
		} catch (error) {
			await finish({ error: error as Error });
			throw error;
		}
	};
}
