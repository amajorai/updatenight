import { accountId } from "@updatenight/db/account-removal";
import { connectedDb } from "../connected-db.ts";

/**
 * Turns the webhooks of a person off and deletes their deliveries, which name
 * only the webhook. The webhooks go later, with the other rows.
 */
export async function removeWebhookDeliveries(userId: string): Promise<void> {
	const id = accountId(userId);
	const { EventWebhook, EventWebhookDelivery } = await connectedDb();
	const webhooks = await EventWebhook.find({ userId: id })
		.select("_id")
		.lean<{ _id: unknown }[]>();
	if (webhooks.length === 0) {
		return;
	}
	await EventWebhook.updateMany({ userId: id }, { $set: { active: false } });
	await EventWebhookDelivery.deleteMany({
		subscriptionId: { $in: webhooks.map(({ _id }) => _id) },
	});
}
