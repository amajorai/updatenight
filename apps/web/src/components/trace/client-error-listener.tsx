"use client";

import { useEffect } from "react";
import { isOfflineError } from "@/src/lib/api-error";
import { watchPageEnd } from "@/src/lib/trace/page-state";
import { reportClientError } from "@/src/lib/trace/report-client-error";

/** Browser noise that is not a fault of the site. */
const IGNORED_MESSAGES = [
	"ResizeObserver loop",
	"Script error.",
	"Load failed",
	"Failed to fetch",
	"NetworkError when attempting to fetch resource",
];

function ignored(error: unknown, message: string): boolean {
	if (isOfflineError(error)) {
		return true;
	}
	if (error instanceof DOMException && error.name === "AbortError") {
		return true;
	}
	return IGNORED_MESSAGES.some((text) => message.includes(text));
}

/** True for an error thrown by a script of another site (an extension). */
function foreign(filename: string | undefined): boolean {
	return Boolean(filename) && !filename?.startsWith(window.location.origin);
}

/**
 * Reports errors no error screen caught: uncaught errors and promises
 * rejected with nobody to catch them. Draws nothing.
 */
export function ClientErrorListener() {
	useEffect(() => {
		const stopWatching = watchPageEnd();
		function onError(event: ErrorEvent) {
			if (foreign(event.filename) || ignored(event.error, event.message)) {
				return;
			}
			reportClientError(event.error ?? event.message, "window-error");
		}
		function onRejection(event: PromiseRejectionEvent) {
			const reason: unknown = event.reason;
			const message =
				reason instanceof Error ? reason.message : String(reason ?? "");
			if (ignored(reason, message)) {
				return;
			}
			reportClientError(reason, "unhandled-rejection");
		}
		window.addEventListener("error", onError);
		window.addEventListener("unhandledrejection", onRejection);
		return () => {
			stopWatching();
			window.removeEventListener("error", onError);
			window.removeEventListener("unhandledrejection", onRejection);
		};
	}, []);
	return null;
}
