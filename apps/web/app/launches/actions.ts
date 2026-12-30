"use server";

import { apiErrorText } from "@/src/lib/api-error";
import {
	type ActionResult,
	errorMessage,
	forgetKeptPages,
	runAction,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

const LAUNCHES = "/api/launches";

/**
 * The API's own words for a refused write, else the usual message. A refusal
 * often means that the places of a day changed, so the page counts them again.
 */
function launchError(error: unknown, fallback: string): string {
	forgetKeptPages();
	return apiErrorText(error) ?? errorMessage(error, fallback);
}

export async function scheduleLaunchAction(
	projectId: string,
	day: string
): Promise<ActionResult> {
	return await runAction(
		"Could not schedule the launch.",
		() => sendJson(LAUNCHES, "POST", { projectId, day }),
		launchError
	);
}

/** Keeps a paid place and answers where to pay for it. */
export async function payForLaunchAction(
	projectId: string,
	day: string
): Promise<ActionResult & { url?: string }> {
	return await runActionWith(
		"The checkout could not start.",
		() =>
			sendJson<{ url: string }>(`${LAUNCHES}/checkout`, "POST", {
				projectId,
				day,
			}),
		launchError
	);
}

export async function moveLaunchAction(
	id: string,
	day: string
): Promise<ActionResult> {
	return await runAction(
		"Could not move the launch.",
		() => sendJson(`${LAUNCHES}/${encodeURIComponent(id)}`, "PATCH", { day }),
		launchError
	);
}

/** `paid`: the person was told that a paid place is given up. */
export async function cancelLaunchAction(
	id: string,
	paid: boolean
): Promise<ActionResult> {
	return await runAction(
		"Could not cancel the launch.",
		() =>
			serverFetch(
				`${LAUNCHES}/${encodeURIComponent(id)}${paid ? "?paid=1" : ""}`,
				{ method: "DELETE" }
			),
		launchError
	);
}
