import { serverStop } from "@updatenight/config/server-stop";
import { type SocialLinksDeps, socialLinksDeps } from "./deps.ts";
import { runCrossPosts } from "./worker.ts";

const CHECK_MS = 30 * 1000;

let running = false;

/** Sends what is due now, unless this server is at it already. */
export function kickCrossPosts(deps: SocialLinksDeps = socialLinksDeps): void {
	if (running || serverStop.stopping()) {
		return;
	}
	running = true;
	serverStop
		.hold("social posts", () => runCrossPosts(deps))
		.catch((error: unknown) => {
			const name = error instanceof Error ? error.name : "error";
			console.error(`[social-links] check failed: ${name}`);
		})
		.finally(() => {
			running = false;
		});
}

/**
 * Starts the sending inside the API server: what a restart left behind, the
 * retries at their times, and copies another server could not finish. Does
 * nothing while linked accounts are off.
 */
export function startCrossPostsInServer(
	deps: SocialLinksDeps = socialLinksDeps
): void {
	if (!deps.config()) {
		return;
	}
	const timer = setInterval(() => kickCrossPosts(deps), CHECK_MS);
	timer.unref?.();
	kickCrossPosts(deps);
}
