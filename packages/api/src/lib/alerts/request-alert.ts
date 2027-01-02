import { serverStop } from "@updatenight/config/server-stop";
import { alertsOn, availableAlertTypes } from "./config.ts";
import { deliverAlert } from "./deliver.ts";
import { buildAlert } from "./messages.ts";

export interface RequestAnswer {
	/** The admin who decided. */
	deciderId: string;
	/** The entry an approval created; null when it was not added. */
	entry: { kind: string; slug: string } | null;
	name: string;
	reason?: string;
	requestId: string;
	/** Who sent the request; old requests may have nobody. */
	userId?: string | null;
}

/** An admin answered a member's tool request. */
export async function alertRequest(answer: RequestAnswer): Promise<void> {
	const { deciderId, entry, name, reason = "", requestId, userId } = answer;
	if (
		!userId ||
		userId === deciderId ||
		!(alertsOn() && availableAlertTypes().includes("request"))
	) {
		return;
	}
	await deliverAlert(
		userId,
		buildAlert({ entry, name, reason, requestId, type: "request" })
	);
}

/** Tells the requester without making the admin wait for it. */
export function tellRequester(answer: RequestAnswer): void {
	serverStop
		.hold("alert", () => alertRequest(answer))
		.catch((error: unknown) => {
			const name = error instanceof Error ? error.name : "error";
			console.error(`[alerts] request alert failed: ${name}`);
		});
}
