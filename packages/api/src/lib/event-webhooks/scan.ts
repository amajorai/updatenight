import type { EventWebhookEvent } from "@updatenight/types/event-webhooks";
import {
	type ItemKind,
	itemEvent,
	type StoredItem,
	type WebhookEvent,
} from "./events.ts";

/**
 * Finds what was published since the last run and writes one delivery per
 * webhook that asked for it. The items come from the database, so nothing
 * that publishes has to know about webhooks.
 *
 * An item is found in one of three ways: it was made since the last run and
 * is published, its publish time is since the last run, or it was a draft
 * at the last run and is published now. The same item may be found twice;
 * the unique index of the deliveries keeps the first one only.
 */

/** How far each run looks back, for writes that landed late. */
export const SCAN_OVERLAP_MS = 10 * 60 * 1000;
/** After a long stop the job does not go further back than this. */
export const SCAN_MAX_LOOK_BACK_MS = 7 * 24 * 60 * 60 * 1000;
/** Drafts watched per kind, newest first. */
export const MAX_WAITING_DRAFTS = 1000;
const PAGE_SIZE = 200;
const KINDS: readonly ItemKind[] = ["news", "entry"];

export interface ScanState {
	cursor: Date;
	waiting: Record<ItemKind, string[]>;
}

export interface ActiveWebhook {
	createdAt: Date;
	events: readonly EventWebhookEvent[];
	id: string;
}

export interface NewDelivery {
	body: string;
	event: string;
	eventId: string;
	subscriptionId: string;
}

export interface ScanStore {
	activeWebhooks: () => Promise<ActiveWebhook[]>;
	/** Writes the deliveries that are not there yet; answers how many. */
	addDeliveries: (rows: NewDelivery[], now: Date) => Promise<number>;
	/** Items made since then, whatever their status, oldest first. */
	createdSince: (
		kind: ItemKind,
		since: Date,
		page: { after: StoredItem | null; limit: number }
	) => Promise<StoredItem[]>;
	/** The newest drafts. */
	draftIds: (kind: ItemKind, limit: number) => Promise<string[]>;
	itemsById: (kind: ItemKind, ids: string[]) => Promise<StoredItem[]>;
	/** Published entries with a publish time since then, oldest first. */
	publishedEntriesSince: (
		since: Date,
		page: { after: StoredItem | null; limit: number }
	) => Promise<StoredItem[]>;
	readState: () => Promise<ScanState | null>;
	saveState: (state: ScanState) => Promise<void>;
}

export interface ScanDeps {
	now: () => Date;
	store: ScanStore;
}

/** The deliveries of these events: to who asked, and was there in time. */
export function deliveriesFor(
	events: readonly WebhookEvent[],
	webhooks: readonly ActiveWebhook[]
): NewDelivery[] {
	return events.flatMap(({ at, body, event, eventId }) =>
		webhooks
			.filter(
				(webhook) =>
					webhook.events.some((wanted) => wanted === event) &&
					webhook.createdAt <= at
			)
			.map(({ id }) => ({ body, event, eventId, subscriptionId: id }))
	);
}

type ReadPage = (page: {
	after: StoredItem | null;
	limit: number;
}) => Promise<StoredItem[]>;

async function eachPage(
	read: ReadPage,
	work: (rows: StoredItem[]) => Promise<void>
): Promise<void> {
	let after: StoredItem | null = null;
	for (;;) {
		const rows: StoredItem[] = await read({ after, limit: PAGE_SIZE });
		if (rows.length > 0) {
			await work(rows);
		}
		after = rows.at(-1) ?? null;
		if (!after || rows.length < PAGE_SIZE) {
			return;
		}
	}
}

async function scanKind(
	kind: ItemKind,
	since: Date,
	waiting: readonly string[],
	started: Date,
	webhooks: ActiveWebhook[],
	store: ScanStore
): Promise<{ added: number; waiting: string[] }> {
	const drafts = new Set<string>();
	let added = 0;
	const handOut = async (
		rows: StoredItem[],
		publishedAt: (row: StoredItem) => Date | undefined
	) => {
		const events = rows
			.filter((row) => row.status === "published")
			.map((row) => itemEvent(kind, row, publishedAt(row) ?? started));
		const deliveries = deliveriesFor(events, webhooks);
		if (deliveries.length > 0) {
			added += await store.addDeliveries(deliveries, started);
		}
		for (const row of rows) {
			if (row.status === "draft") {
				drafts.add(String(row._id));
			}
		}
	};

	// Drafts of the last run first: their last change is the closest thing to
	// a publish time, while the pages below only know when they were made.
	for (let start = 0; start < waiting.length; start += PAGE_SIZE) {
		await handOut(
			await store.itemsById(kind, waiting.slice(start, start + PAGE_SIZE)),
			(row) => row.publishedAt ?? row.updatedAt
		);
	}
	if (kind === "entry") {
		await eachPage(
			(page) => store.publishedEntriesSince(since, page),
			(rows) => handOut(rows, (row) => row.publishedAt)
		);
	}
	await eachPage(
		(page) => store.createdSince(kind, since, page),
		(rows) => handOut(rows, (row) => row.publishedAt ?? row.createdAt)
	);
	// The newest are last: ids start with the time they were made.
	return {
		added,
		waiting: [...drafts].toSorted().slice(-MAX_WAITING_DRAFTS),
	};
}

/** Answers how many deliveries were added. */
export async function scanForEvents({ now, store }: ScanDeps): Promise<number> {
	const started = now();
	const [state, webhooks] = await Promise.all([
		store.readState(),
		store.activeWebhooks(),
	]);
	// The first run, or nobody to tell: start from here.
	if (!state || webhooks.length === 0) {
		const [news, entry] = await Promise.all(
			KINDS.map((kind) => store.draftIds(kind, MAX_WAITING_DRAFTS))
		);
		await store.saveState({
			cursor: started,
			waiting: { entry: entry ?? [], news: news ?? [] },
		});
		return 0;
	}
	const since = new Date(
		Math.max(
			state.cursor.getTime() - SCAN_OVERLAP_MS,
			started.getTime() - SCAN_MAX_LOOK_BACK_MS
		)
	);
	const news = await scanKind(
		"news",
		since,
		state.waiting.news,
		started,
		webhooks,
		store
	);
	const entry = await scanKind(
		"entry",
		since,
		state.waiting.entry,
		started,
		webhooks,
		store
	);
	// Only now, after every delivery is written: a run that stops halfway is
	// done again from the same place.
	await store.saveState({
		cursor: started,
		waiting: { entry: entry.waiting, news: news.waiting },
	});
	return news.added + entry.added;
}
