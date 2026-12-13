/**
 * The subscriber list of the admin page and the CSV export of every reader.
 */
import { NewsletterDelivery, NewsletterSubscriber } from "@updatenight/db";
import type {
	AdminSubscriber,
	SubscriberStatus,
} from "@updatenight/types/newsletter";
import { addressPattern, csvLine, pageWindow } from "./stats-math.ts";
import {
	CSV_HEADER,
	type SubscriberRow,
	subscriberCsvLine,
	toAdminSubscriber,
} from "./stats-rows.ts";

/** Deliveries that reached the provider count as an email the reader got. */
const RECEIVED_STATUSES = ["sent", "delivered"] as const;

const SUBSCRIBER_FIELDS =
	"email status source weekly daily confirmedAt createdAt importedCreatedAt";

export interface SubscriberListQuery {
	page?: number;
	pageSize?: number;
	q?: string;
	status?: SubscriberStatus;
}

export interface SubscriberList {
	page: number;
	pageSize: number;
	subscribers: AdminSubscriber[];
	total: number;
}

/** How many emails each of `ids` got, by subscriber id. */
async function receivedCounts(ids: unknown[]): Promise<Map<string, number>> {
	const counts = new Map<string, number>();
	if (ids.length === 0) {
		return counts;
	}
	const rows = await NewsletterDelivery.aggregate<{
		_id: unknown;
		count: number;
	}>([
		{
			$match: {
				subscriberId: { $in: ids },
				status: { $in: [...RECEIVED_STATUSES] },
			},
		},
		{ $group: { _id: "$subscriberId", count: { $sum: 1 } } },
	]);
	for (const row of rows) {
		counts.set(String(row._id), row.count);
	}
	return counts;
}

/** One page of readers, newest first, with the total that matches. */
export async function listSubscribers(
	query: SubscriberListQuery = {}
): Promise<SubscriberList> {
	const { page, pageSize, skip } = pageWindow(query.page, query.pageSize);
	const filter: Record<string, unknown> = {};
	if (query.status) {
		filter.status = query.status;
	}
	const pattern = addressPattern(query.q);
	if (pattern) {
		filter.email = pattern;
	}
	const [rows, total] = await Promise.all([
		NewsletterSubscriber.find(filter)
			.select(SUBSCRIBER_FIELDS)
			.sort({ createdAt: -1, _id: -1 })
			.skip(skip)
			.limit(pageSize)
			.lean<SubscriberRow[]>(),
		NewsletterSubscriber.countDocuments(filter),
	]);
	const received = await receivedCounts(rows.map((row) => row._id));
	return {
		page,
		pageSize,
		total,
		subscribers: rows.map((row) =>
			toAdminSubscriber(row, received.get(String(row._id)) ?? 0)
		),
	};
}

/**
 * Every reader as CSV lines (each with its CRLF ending), the header first.
 * Read with a cursor in id order, so a large list never sits in memory.
 */
export async function* subscribersCsv(): AsyncGenerator<string> {
	yield csvLine(CSV_HEADER);
	const cursor = NewsletterSubscriber.find({})
		.select(SUBSCRIBER_FIELDS)
		.sort({ _id: 1 })
		.lean<SubscriberRow[]>()
		.cursor();
	for await (const row of cursor) {
		yield subscriberCsvLine(row as SubscriberRow);
	}
}
