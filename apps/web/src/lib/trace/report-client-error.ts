// Sends an error that happened in this browser to the API
// (POST /api/client-errors), with the id shown on the error screen, the
// page, the build and the last API request id. The API adds the device and
// the signed-in user's id from the session; nothing here names a person.
// A page sends at most a few reports, and the same error once.

import {
	CLIENT_ERROR_PATH,
	type ClientErrorSource,
} from "@updatenight/config/client-error";
import { isRequestId, newRequestId } from "@updatenight/config/request-id";
import { BUILD_ID } from "@/src/lib/fresh/build-id";
import { GIT_SHA } from "./build-info";
import { missingStyles } from "./missing-styles";
import { isUnfinishedPart, pageState } from "./page-state";
import { lastRequestId } from "./request-ids";

/** Most reports one page load sends. */
export const MAX_REPORTS_PER_PAGE = 5;

const STACK_LIMIT = 4000;
const MESSAGE_LIMIT = 500;

let sent = 0;
/** The id each error of this page was sent with, by name, message and digest. */
const seen = new Map<string, string>();

/** What a thrown value says about itself. */
export function describeError(error: unknown): {
	digest: string | null;
	message: string;
	name: string;
	requestId: string | null;
	stack: string | null;
} {
	if (error instanceof Error) {
		const extra = error as Error & { digest?: unknown; requestId?: unknown };
		return {
			digest: typeof extra.digest === "string" ? extra.digest : null,
			message: String(error.message ?? "").slice(0, MESSAGE_LIMIT),
			name: error.name || "Error",
			requestId: isRequestId(extra.requestId) ? extra.requestId : null,
			stack: error.stack ? error.stack.slice(0, STACK_LIMIT) : null,
		};
	}
	let message: string;
	try {
		message = typeof error === "string" ? error : JSON.stringify(error);
	} catch {
		message = String(error);
	}
	return {
		digest: null,
		message: (message || "Unknown error").slice(0, MESSAGE_LIMIT),
		name: "NonError",
		requestId: null,
		stack: null,
	};
}

/** The report body of `error`, as the API reads it. */
export function clientErrorBody(
	error: unknown,
	source: ClientErrorSource,
	errorId: string
) {
	const described = describeError(error);
	return {
		errorId,
		source,
		...described,
		page: typeof location === "undefined" ? "/" : location.pathname,
		build: BUILD_ID,
		commit: GIT_SHA,
		lastRequestId: lastRequestId(),
		missingStyles: missingStyles(),
		pageState: isUnfinishedPart(described.message) ? pageState() : null,
		viewport:
			typeof window === "undefined"
				? null
				: `${window.innerWidth}x${window.innerHeight}`,
	};
}

/**
 * Reports `error` and gives back its error id (`errorId` when one is given,
 * so a screen and its report share it). Sends nothing on the server, over
 * the page's limit, or for an error this page already reported.
 */
export function reportClientError(
	error: unknown,
	source: ClientErrorSource,
	errorId: string = newRequestId()
): string {
	if (typeof window === "undefined" || typeof fetch !== "function") {
		return errorId;
	}
	const body = clientErrorBody(error, source, errorId);
	const key = `${body.name}:${body.message}:${body.digest ?? ""}`;
	// The same error again (a retry that fails, a screen drawn twice) shows
	// the id that was sent the first time.
	const earlier = seen.get(key);
	if (earlier) {
		return earlier;
	}
	if (sent >= MAX_REPORTS_PER_PAGE) {
		return errorId;
	}
	seen.set(key, errorId);
	sent += 1;
	try {
		fetch(CLIENT_ERROR_PATH, {
			body: JSON.stringify(body),
			credentials: "same-origin",
			headers: { "Content-Type": "application/json" },
			// Still sent when the page is closing or reloading.
			keepalive: true,
			method: "POST",
		}).catch(() => {
			// Offline or blocked: the id on screen still finds the request log.
		});
	} catch {
		// fetch itself threw (an old browser): nothing more to do.
	}
	return errorId;
}

/** Forgets what this page sent (tests). */
export function resetClientErrorReports(): void {
	sent = 0;
	seen.clear();
}
