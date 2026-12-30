import { createHash } from "node:crypto";
import { callerAddress } from "@updatenight/api/caller-address";
import type { Context, MiddlewareHandler } from "hono";

/**
 * A fixed window rate limit kept in the memory of this server process, for
 * public routes that read only (the hosted MCP endpoint and the like). The
 * server runs as one process, so one count per caller is exact; a restart
 * starts every window afresh, which only ever lets a caller in, never locks
 * one out.
 *
 * Callers are told apart by address: the visitor's, when the web server
 * signed it (@updatenight/api/caller-address). Cloudflare sets
 * CF-Connecting-IP on every request it passes on, so that header comes next;
 * the forwarded headers follow for a server reached without Cloudflare. A
 * caller can hold many addresses, so the map of windows is bounded
 * (`maxKeys`): when it is full, every unknown caller shares one window, which
 * keeps memory flat under any flood.
 */
export interface WindowLimiterOptions {
	limit: number;
	maxKeys?: number;
	now?: () => number;
	windowMs: number;
}

export type Admission =
	| { ok: true; remaining: number }
	| { ok: false; retryAfterSeconds: number };

export interface WindowLimiter {
	admit(key: string): Admission;
	size(): number;
}

const DEFAULT_MAX_KEYS = 50_000;
const OVERFLOW_KEY = "overflow";

export function createWindowLimiter({
	limit,
	maxKeys = DEFAULT_MAX_KEYS,
	now = Date.now,
	windowMs,
}: WindowLimiterOptions): WindowLimiter {
	const windows = new Map<string, { count: number; window: number }>();

	function sweep(window: number) {
		for (const [key, entry] of windows) {
			if (entry.window !== window) {
				windows.delete(key);
			}
		}
	}

	return {
		admit(key) {
			const time = now();
			const window = Math.floor(time / windowMs);
			let slot = key;
			if (!windows.has(slot) && windows.size >= maxKeys) {
				sweep(window);
				if (windows.size >= maxKeys) {
					slot = OVERFLOW_KEY;
				}
			}
			const entry = windows.get(slot);
			const current =
				entry && entry.window === window ? entry : { count: 0, window };
			if (current.count >= limit) {
				return {
					ok: false,
					retryAfterSeconds: Math.max(
						1,
						Math.ceil(((window + 1) * windowMs - time) / 1000)
					),
				};
			}
			current.count += 1;
			windows.set(slot, current);
			return { ok: true, remaining: limit - current.count };
		},
		size: () => windows.size,
	};
}

const MAX_ADDRESS_LENGTH = 200;

/** The address of a request while the web server does not sign. */
function unsignedAddress(headers: Headers): string {
	const address =
		headers.get("cf-connecting-ip") ??
		headers.get("x-forwarded-for")?.split(",")[0] ??
		headers.get("x-real-ip") ??
		"unknown";
	return address.trim().slice(0, MAX_ADDRESS_LENGTH);
}

/** A hash of the caller's address, never the address itself. */
export function callerKey(headers: Headers): string {
	return createHash("sha256")
		.update(callerAddress(headers, () => unsignedAddress(headers)))
		.digest("hex");
}

/** The answer to a caller over the limit: 429 with Retry-After. */
export function tooManyRequests(
	context: Context,
	retryAfterSeconds: number
): Response {
	context.header("Retry-After", String(retryAfterSeconds));
	return context.json(
		{
			error: "rate_limited",
			message: "Too many requests in a short time. Try again shortly.",
			retryAfterSeconds,
		},
		429
	);
}

/** Hono middleware that admits each request through `limiter`, by address. */
export function rateLimit(limiter: WindowLimiter): MiddlewareHandler {
	return async (context, next) => {
		const admission = limiter.admit(callerKey(context.req.raw.headers));
		if (!admission.ok) {
			return tooManyRequests(context, admission.retryAfterSeconds);
		}
		await next();
	};
}
