import { describe, expect, it } from "bun:test";
import type { ItemKind, StoredItem } from "./events.ts";
import {
	type ActiveWebhook,
	type NewDelivery,
	SCAN_MAX_LOOK_BACK_MS,
	type ScanState,
	type ScanStore,
	scanForEvents,
} from "./scan.ts";

const NOW = new Date("2026-12-30T12:00:00Z");
const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000);

const BOTH: ActiveWebhook = {
	createdAt: minutes(-60),
	events: ["news.published", "entry.published"],
	id: "both",
};

function story(id: string, fields: Partial<StoredItem> = {}): StoredItem {
	return {
		_id: id,
		createdAt: minutes(-1),
		sourceName: "Example",
		status: "published",
		title: `Story ${id}`,
		updatedAt: minutes(-1),
		...fields,
	};
}

/** A database in memory, with the unique index on webhook and event. */
function memoryStore(
	webhooks: ActiveWebhook[],
	state: ScanState | null = {
		cursor: minutes(-2),
		waiting: { entry: [], news: [] },
	}
) {
	const items: Record<ItemKind, StoredItem[]> = { entry: [], news: [] };
	const deliveries = new Map<string, NewDelivery>();
	const memory = { deliveries, failing: false, items, state };
	const byAge = (kind: ItemKind) =>
		items[kind].toSorted((a, b) => String(a._id).localeCompare(String(b._id)));
	const store: ScanStore = {
		activeWebhooks: () => Promise.resolve(webhooks),
		addDeliveries: (rows) => {
			if (memory.failing) {
				return Promise.reject(new Error("database away"));
			}
			const before = deliveries.size;
			for (const row of rows) {
				const key = `${row.subscriptionId} ${row.eventId}`;
				if (!deliveries.has(key)) {
					deliveries.set(key, row);
				}
			}
			return Promise.resolve(deliveries.size - before);
		},
		createdSince: (kind, since, { after, limit }) =>
			Promise.resolve(
				byAge(kind)
					.filter((row) => (row.createdAt ?? NOW) >= since)
					.filter((row) => !after || String(row._id) > String(after._id))
					.slice(0, limit)
			),
		draftIds: (kind) =>
			Promise.resolve(
				items[kind]
					.filter((row) => row.status === "draft")
					.map((row) => String(row._id))
			),
		itemsById: (kind, ids) =>
			Promise.resolve(
				items[kind].filter((row) => ids.includes(String(row._id)))
			),
		publishedEntriesSince: (since, { after, limit }) =>
			Promise.resolve(
				byAge("entry")
					.filter(
						(row) =>
							row.status === "published" &&
							row.publishedAt !== undefined &&
							row.publishedAt >= since
					)
					.filter((row) => !after || String(row._id) > String(after._id))
					.slice(0, limit)
			),
		readState: () => Promise.resolve(memory.state),
		saveState: (next) => {
			memory.state = next;
			return Promise.resolve();
		},
	};
	const run = (at = NOW) => scanForEvents({ now: () => at, store });
	const keys = () => [...deliveries.keys()].toSorted();
	return { keys, memory, run };
}

describe("finding what was published", () => {
	it("sends nothing on the first run and starts from there", async () => {
		const { keys, memory, run } = memoryStore([BOTH], null);
		memory.items.news.push(story("n1"), story("n2", { status: "draft" }));
		expect(await run()).toBe(0);
		expect(keys()).toEqual([]);
		expect(memory.state).toEqual({
			cursor: NOW,
			waiting: { entry: [], news: ["n2"] },
		});
	});

	it("adds one delivery per webhook that asked, and never twice", async () => {
		const newsOnly: ActiveWebhook = {
			...BOTH,
			events: ["news.published"],
			id: "news",
		};
		const { keys, memory, run } = memoryStore([BOTH, newsOnly]);
		memory.items.news.push(story("n1"));
		memory.items.entry.push(
			story("e1", { kind: "skill", name: "Tidy", publishedAt: minutes(-1) })
		);
		expect(await run()).toBe(3);
		expect(keys()).toEqual([
			"both entry.published:e1",
			"both news.published:n1",
			"news news.published:n1",
		]);
		expect(await run(minutes(1))).toBe(0);
	});

	it("sends a few public fields only", async () => {
		const { memory, run } = memoryStore([BOTH]);
		memory.items.news.push(
			story("n1", { source: { ref: "private-ref" }, viewCount: 9 })
		);
		await run();
		const [delivery] = memory.deliveries.values();
		expect(JSON.parse(delivery?.body ?? "")).toEqual({
			createdAt: minutes(-1).toISOString(),
			data: { _id: "n1", sourceName: "Example", title: "Story n1" },
			id: "news.published:n1",
			type: "news.published",
		});
	});

	it("leaves out items from before the webhook was made", async () => {
		const late: ActiveWebhook = { ...BOTH, createdAt: minutes(-1), id: "late" };
		const { keys, memory, run } = memoryStore([late]);
		memory.items.news.push(
			story("n1", { createdAt: minutes(-2) }),
			story("n2", { createdAt: minutes(0) })
		);
		await run();
		expect(keys()).toEqual(["late news.published:n2"]);
	});

	it("sends a draft once it is published, however old it is", async () => {
		const { keys, memory, run } = memoryStore([BOTH], {
			cursor: minutes(-2),
			waiting: { entry: ["e1"], news: ["n1", "n2", "gone"] },
		});
		const old = { createdAt: minutes(-60 * 24 * 30) };
		memory.items.news.push(
			story("n1", { ...old, updatedAt: minutes(-1) }),
			story("n2", { ...old, status: "draft" }),
			story("n3", { status: "draft" })
		);
		// Published by an admin, which sets no publish time.
		memory.items.entry.push(story("e1", { ...old, name: "Tool" }));
		await run();
		expect(keys()).toEqual([
			"both entry.published:e1",
			"both news.published:n1",
		]);
		expect(memory.state?.waiting).toEqual({ entry: [], news: ["n2", "n3"] });
	});

	it("starts again from the same place after a run that failed", async () => {
		const { keys, memory, run } = memoryStore([BOTH]);
		memory.items.news.push(story("n1"));
		memory.failing = true;
		await expect(run()).rejects.toThrow("database away");
		expect(memory.state?.cursor).toEqual(minutes(-2));
		memory.failing = false;
		await run(minutes(60));
		expect(keys()).toEqual(["both news.published:n1"]);
		expect(memory.state?.cursor).toEqual(minutes(60));
	});

	it("reads every page of a big import", async () => {
		const { memory, run } = memoryStore([BOTH]);
		for (let index = 0; index < 450; index += 1) {
			memory.items.news.push(story(`n${1000 + index}`));
		}
		expect(await run()).toBe(450);
	});

	it("goes back seven days at most after a long stop", async () => {
		const early: ActiveWebhook = { ...BOTH, createdAt: new Date(0) };
		const { keys, memory, run } = memoryStore([early], {
			cursor: new Date(0),
			waiting: { entry: [], news: [] },
		});
		memory.items.news.push(
			story("n1", {
				createdAt: new Date(NOW.getTime() - SCAN_MAX_LOOK_BACK_MS - 1000),
			}),
			story("n2")
		);
		await run();
		expect(keys()).toEqual(["both news.published:n2"]);
	});
});
