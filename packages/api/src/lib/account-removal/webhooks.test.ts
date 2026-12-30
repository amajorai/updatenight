import { describe, expect, it, mock } from "bun:test";
import { matchesFilter } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// The deliveries of webhooks name only the webhook, so they go while the
// webhook still says whose it is.

const webhooks = memoryModel([
	{ _id: "hook-ada", active: true, userId: "ada" },
	{ _id: "hook-bob", active: true, userId: "bob" },
]);
const deliveries = [
	{ _id: "d1", subscriptionId: "hook-ada" },
	{ _id: "d2", subscriptionId: "hook-bob" },
];
const deleteMany = mock((filter: unknown) => {
	const kept = deliveries.filter((row) => !matchesFilter(row, filter));
	deliveries.splice(0, deliveries.length, ...kept);
	return Promise.resolve();
});

mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	EventWebhook: webhooks,
	EventWebhookDelivery: { deleteMany },
}));

const { removeWebhookDeliveries } = await import("./webhooks.ts");

describe("removing the deliveries of webhooks", () => {
	it("deletes nothing without a user id or without webhooks", async () => {
		await expect(removeWebhookDeliveries("")).rejects.toThrow();
		await removeWebhookDeliveries("cleo");
		expect(deleteMany).not.toHaveBeenCalled();
		expect(deliveries).toHaveLength(2);
	});

	it("deletes those of the person's webhooks and turns these off", async () => {
		await removeWebhookDeliveries("ada");
		await removeWebhookDeliveries("ada");
		expect(deliveries).toEqual([{ _id: "d2", subscriptionId: "hook-bob" }]);
		expect(webhooks.rows).toEqual([
			{ _id: "hook-ada", active: false, userId: "ada" },
			{ _id: "hook-bob", active: true, userId: "bob" },
		]);
	});
});
