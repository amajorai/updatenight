import { isShareEvent, type ShareEvent } from "./events";

/**
 * Counts one share. Fire and forget: a failed or limited count never shows
 * to the visitor. A plain address (app/count-share) and not a server action,
 * so a tab left open over a release still counts, as with views.
 */
export async function recordShare(event: ShareEvent): Promise<void> {
	if (!isShareEvent(event)) {
		return;
	}
	const { kind, network, slug } = event;
	await fetch("/count-share", {
		body: JSON.stringify({ kind, slug, network }),
		headers: { "Content-Type": "application/json" },
		method: "POST",
	});
}
