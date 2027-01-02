import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { EventWebhookEvent } from "@updatenight/types/event-webhooks";
import mongoose from "mongoose";
import type { DeliverStore, WebhookTarget } from "./deliver.ts";
import { EVENT_FIELDS, type ItemKind, type StoredItem } from "./events.ts";
import type { NewDelivery, ScanState, ScanStore } from "./scan.ts";

/**
 * The database side of the event webhook job. The database package loads on
 * first use, as in the other jobs; the scheduler opens the connection.
 */

/** Published nowhere on their own, so they are not sent on their own. */
const KIND_FILTER = { kind: { $ne: "component" } } as const;

const readFields = (kind: ItemKind) =>
	[...EVENT_FIELDS[kind], "status", "createdAt", "updatedAt"].join(" ");

async function findItems(
	kind: ItemKind,
	filter: Record<string, unknown>,
	sort: Record<string, 1 | -1>,
	limit: number
): Promise<StoredItem[]> {
	const { Entry, News } = await import("@updatenight/db");
	const fields = readFields(kind);
	if (kind === "entry") {
		return await Entry.find({ ...KIND_FILTER, ...filter })
			.select(fields)
			.sort(sort)
			.limit(limit)
			.lean<StoredItem[]>();
	}
	return await News.find(filter)
		.select(fields)
		.sort(sort)
		.limit(limit)
		.lean<StoredItem[]>();
}

async function upsertDeliveries(rows: NewDelivery[], now: Date) {
	const { EventWebhookDelivery } = await import("@updatenight/db");
	const result = await EventWebhookDelivery.bulkWrite(
		rows.map(({ body, event, eventId, subscriptionId }) => ({
			updateOne: {
				filter: { eventId, subscriptionId },
				update: {
					$setOnInsert: {
						attempts: 0,
						body,
						event,
						nextTryAt: now,
						responseCode: null,
						status: "pending",
					},
				},
				upsert: true,
			},
		})),
		{ ordered: false }
	);
	return result.upsertedCount;
}

/** Where one scan has come to. `key` keeps the scans of two jobs apart. */
export function scanStateStore(
	key: string
): Pick<ScanStore, "readState" | "saveState"> {
	return {
		readState: async (): Promise<ScanState | null> => {
			const { EventWebhookState } = await import("@updatenight/db");
			const row = await EventWebhookState.findOne({ key }).lean<{
				cursor: Date;
				waitingEntries?: string[];
				waitingNews?: string[];
			} | null>();
			return row
				? {
						cursor: row.cursor,
						waiting: {
							entry: row.waitingEntries ?? [],
							news: row.waitingNews ?? [],
						},
					}
				: null;
		},
		saveState: async ({ cursor, waiting }) => {
			const { EventWebhookState } = await import("@updatenight/db");
			await EventWebhookState.updateOne(
				{ key },
				{
					$set: {
						cursor,
						waitingEntries: waiting.entry,
						waitingNews: waiting.news,
					},
				},
				{ upsert: true }
			);
		},
	};
}

export const scanStore: ScanStore = {
	...scanStateStore("scan"),
	activeWebhooks: async () => {
		const { EventWebhook } = await import("@updatenight/db");
		const rows = await EventWebhook.find({ active: true })
			.select("events createdAt")
			.lean<{ _id: unknown; createdAt: Date; events: EventWebhookEvent[] }[]>();
		return rows.map(({ _id, createdAt, events }) => ({
			createdAt,
			events,
			id: String(_id),
		}));
	},
	addDeliveries: async (rows, now) => {
		try {
			return await upsertDeliveries(rows, now);
		} catch (error) {
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
			// Another server wrote one of them at the same moment. Once more:
			// what is there now is left as it is.
			return await upsertDeliveries(rows, now);
		}
	},
	createdSince: async (kind, since, { after, limit }) => {
		const from = mongoose.Types.ObjectId.createFromTime(
			Math.floor(since.getTime() / 1000)
		);
		return await findItems(
			kind,
			{ _id: after ? { $gt: after._id } : { $gte: from } },
			{ _id: 1 },
			limit
		);
	},
	draftIds: async (kind, limit) => {
		const rows = await findItems(kind, { status: "draft" }, { _id: -1 }, limit);
		return rows.map((row) => String(row._id));
	},
	itemsById: async (kind, ids) =>
		await findItems(kind, { _id: { $in: ids } }, { _id: 1 }, ids.length),
	publishedEntriesSince: async (since, { after, limit }) =>
		await findItems(
			"entry",
			{
				status: "published",
				...(after
					? {
							$or: [
								{ publishedAt: { $gt: after.publishedAt } },
								{ _id: { $gt: after._id }, publishedAt: after.publishedAt },
							],
						}
					: { publishedAt: { $gte: since } }),
			},
			{ publishedAt: 1, _id: 1 },
			limit
		),
};

export const deliverStore: DeliverStore = {
	addFailure: async (subscriptionId, limit) => {
		const { EventWebhook, EventWebhookDelivery } = await import(
			"@updatenight/db"
		);
		await EventWebhook.updateOne(
			{ _id: subscriptionId },
			{ $inc: { failureCount: 1 } }
		);
		const off = await EventWebhook.updateOne(
			{ _id: subscriptionId, active: true, failureCount: { $gte: limit } },
			{ $set: { active: false } }
		);
		if (off.modifiedCount === 0) {
			return false;
		}
		await EventWebhookDelivery.updateMany(
			{ status: "pending", subscriptionId },
			{ $set: { nextTryAt: null, status: "failed" } }
		);
		return true;
	},
	claimDelivery: async ({ leaseUntil, now, skip }) => {
		const { EventWebhookDelivery } = await import("@updatenight/db");
		const row = await EventWebhookDelivery.findOneAndUpdate(
			{
				nextTryAt: { $lte: now },
				status: "pending",
				...(skip.length > 0 ? { subscriptionId: { $nin: skip } } : {}),
			},
			{ $inc: { attempts: 1 }, $set: { nextTryAt: leaseUntil } },
			{ returnDocument: "after", sort: { nextTryAt: 1 } }
		).lean<{
			_id: unknown;
			attempts: number;
			body: string;
			event: string;
			subscriptionId: unknown;
		} | null>();
		return row
			? {
					attempts: row.attempts,
					body: row.body,
					event: row.event,
					id: String(row._id),
					subscriptionId: String(row.subscriptionId),
				}
			: null;
	},
	clearFailures: async (subscriptionId) => {
		const { EventWebhook } = await import("@updatenight/db");
		await EventWebhook.updateOne(
			{ _id: subscriptionId, failureCount: { $gt: 0 } },
			{ $set: { failureCount: 0 } }
		);
	},
	saveResult: async (deliveryId, result) => {
		const { EventWebhookDelivery } = await import("@updatenight/db");
		await EventWebhookDelivery.updateOne({ _id: deliveryId }, { $set: result });
	},
	webhook: async (subscriptionId) => {
		const { EventWebhook } = await import("@updatenight/db");
		return await EventWebhook.findById(subscriptionId)
			.select("active secret url")
			.lean<WebhookTarget | null>();
	},
};
