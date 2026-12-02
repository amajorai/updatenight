/**
 * Redirects of the screenshot page. The route guard answers a redirect
 * with the 3xx response as it came, but Chromium sends the next hop of a
 * fulfilled redirect without the route handler, and the browser resolves no
 * host names itself (`--host-resolver-rules`), so the hop fails with
 * ERR_NAME_NOT_RESOLVED. The capture therefore follows a main frame
 * redirect itself: a new `page.goto` to the Location, which passes the
 * guard again like any other request.
 */
import type { Page, Response } from "playwright";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
export const MAX_REDIRECT_HOPS = 5;
const ERROR_PAGE_RE = /^chrome-error:/;
const ERROR_PAGE_WAIT_MS = 3000;

/** The https URL a redirect response points to, or undefined. */
export function redirectTarget(
	status: number,
	location: string | undefined,
	from: string
): string | undefined {
	if (!(REDIRECT_STATUSES.has(status) && location)) {
		return;
	}
	try {
		const next = new URL(location, from);
		return next.protocol === "https:" ? next.href : undefined;
	} catch {
		return;
	}
}

/** The parts of a Playwright page the redirect walk uses, so tests can fake it. */
export type RedirectPage = Pick<
	Page,
	"goto" | "mainFrame" | "on" | "waitForURL"
>;

/**
 * `page.goto` that follows up to MAX_REDIRECT_HOPS main frame redirects
 * by navigating to each Location again. Throws the last navigation error
 * when a hop fails without a redirect to follow.
 */
export async function gotoFollowingRedirects(
	page: RedirectPage,
	url: string,
	timeout: number
): Promise<Response | null> {
	let redirect: string | undefined;
	page.on("response", (response) => {
		const request = response.request();
		if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
			redirect = redirectTarget(
				response.status(),
				response.headers().location,
				response.url()
			);
		}
	});
	let target = url;
	for (let hop = 0; ; hop++) {
		redirect = undefined;
		try {
			return await page.goto(target, {
				waitUntil: "domcontentloaded",
				timeout,
			});
		} catch (error) {
			if (!redirect || hop >= MAX_REDIRECT_HOPS) {
				throw error;
			}
			target = redirect;
			// The failed hop still commits Chromium's error page; a goto
			// before that is interrupted by it.
			await page
				.waitForURL(ERROR_PAGE_RE, { timeout: ERROR_PAGE_WAIT_MS })
				.catch(() => undefined);
		}
	}
}
