import { hasSessionCookieIn } from "@/src/lib/session-cookie";
import { WELCOME_ACCOUNT_PATH } from "@/src/lib/welcome";

/** How long the close waits for the API before it gives up. */
const ACCOUNT_CLOSE_TIMEOUT_MS = 5000;

/** What the close of the banner passes on from the browser's request. */
export interface WelcomeCloseRequest {
	/** The Cookie header of the request, as the browser sent it. */
	cookie: string | null;
	/** The Origin header of the request, as the browser sent it. */
	origin: string | null;
}

/**
 * Tells the API that the signed-in account closed the welcome banner, so the
 * home page leaves it out on the other devices of that account too. Without
 * a session cookie there is nobody to tell and nothing is sent. The cookie
 * and the origin go on as the browser sent them, so the API checks the
 * session and the origin of a cookie write as it does for any other. It
 * never fails: the browser cookie set next to it hides the banner here
 * whatever the API answers.
 */
export async function closeWelcomeForAccount(
	request: WelcomeCloseRequest,
	serverUrl: string | undefined = process.env.NEXT_PUBLIC_SERVER_URL,
	fetcher: typeof fetch = fetch
): Promise<boolean> {
	if (!(serverUrl && hasSessionCookieIn(request.cookie))) {
		return false;
	}
	const headers = new Headers();
	headers.set("cookie", request.cookie ?? "");
	if (request.origin) {
		headers.set("origin", request.origin);
	}
	try {
		const response = await fetcher(`${serverUrl}${WELCOME_ACCOUNT_PATH}`, {
			cache: "no-store",
			headers,
			method: "POST",
			signal: AbortSignal.timeout(ACCOUNT_CLOSE_TIMEOUT_MS),
		});
		return response.ok;
	} catch {
		return false;
	}
}
