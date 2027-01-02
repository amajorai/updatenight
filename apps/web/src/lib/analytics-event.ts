import { isTokenPage } from "./analytics-guard";

/**
 * The events of a sign-up, as they are named in the analytics. They say that
 * something happened and never who did it.
 */
export type AnalyticsEvent =
	| "First action"
	| "Sign-up finished"
	| "Sign-up started";

type Send = (name: string, options?: { props: Record<string, string> }) => void;

/** The window of the page, as the analytics script uses it. */
export interface AnalyticsTarget {
	plausible?: Send & { q?: unknown[] };
}

/**
 * Sends one event. The script may still be on its way: until it is there,
 * the event waits in the list the script reads when it starts
 * (`plausible.q`). When the script never loads, nothing is sent.
 */
export function sendAnalyticsEvent(
	target: AnalyticsTarget,
	pathname: string,
	name: AnalyticsEvent,
	props?: Record<string, string>
): void {
	if (isTokenPage(pathname)) {
		return;
	}
	if (!target.plausible) {
		const waiting: unknown[] = [];
		target.plausible = Object.assign(
			(...event: unknown[]) => {
				waiting.push(event);
			},
			{ q: waiting }
		);
	}
	target.plausible(name, props ? { props } : undefined);
}

/** Counts an event of this page, in production only, like the script. */
export function countEvent(
	name: AnalyticsEvent,
	props?: Record<string, string>
): void {
	if (process.env.NODE_ENV !== "production") {
		return;
	}
	sendAnalyticsEvent(
		window as AnalyticsTarget,
		window.location.pathname,
		name,
		props
	);
}
