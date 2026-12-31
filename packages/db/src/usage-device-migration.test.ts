import { describe, expect, it } from "bun:test";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "./testing/memory-mongo.ts";
import {
	migrateUsageDevices,
	type StoredIndex,
	USAGE_DAY_KEY,
	type UsageDeviceCollection,
} from "./usage-device-migration.ts";

const ID_INDEX: StoredIndex = { key: { _id: 1 }, name: "_id_" };
const DAY_INDEX: StoredIndex = { key: { day: 1 }, name: "day_1" };
const OLD_INDEX: StoredIndex = {
	key: { userId: 1, day: 1, tool: 1, model: 1, project: 1 },
	name: "old",
	unique: true,
};

// A collection on memory: rows, indexes and a log of the writes in order.
function fakeCollection(rows: Doc[], indexes: StoredIndex[] | "missing") {
	let stored = indexes === "missing" ? null : [...indexes];
	const writes: string[] = [];
	const collection: UsageDeviceCollection = {
		countDocuments: (filter) =>
			Promise.resolve(rows.filter((row) => matchesFilter(row, filter)).length),
		createIndex(keys, options) {
			writes.push("create");
			stored = [...(stored ?? []), { key: keys, name: "new", ...options }];
			return Promise.resolve("new");
		},
		dropIndex(name) {
			writes.push(`drop ${name}`);
			stored = (stored ?? []).filter((index) => index.name !== name);
			return Promise.resolve();
		},
		indexes: () =>
			stored
				? Promise.resolve([...stored])
				: Promise.reject(
						Object.assign(new Error("ns does not exist"), { code: 26 })
					),
		updateMany(filter, update) {
			writes.push("fill");
			for (const row of rows.filter((item) => matchesFilter(item, filter))) {
				applyUpdate(row, update);
			}
			return Promise.resolve();
		},
	};
	return {
		collection,
		names: () => stored?.map((index) => index.name),
		writes,
	};
}

describe("usage device migration", () => {
	it("only reads in a dry run", async () => {
		const rows: Doc[] = [{ day: "2026-12-11" }];
		const fake = fakeCollection(rows, [ID_INDEX, OLD_INDEX, DAY_INDEX]);

		expect(
			await migrateUsageDevices(fake.collection, { apply: false })
		).toEqual({ buildsIndex: true, oldIndex: "old", rowsWithoutDevice: 1 });
		expect(fake.writes).toEqual([]);
		expect(rows).toEqual([{ day: "2026-12-11" }]);
	});

	it("fills the rows and builds the new index before the old one goes", async () => {
		const rows: Doc[] = [{ day: "2026-12-11" }, { device: "laptop" }];
		const fake = fakeCollection(rows, [ID_INDEX, OLD_INDEX, DAY_INDEX]);

		await migrateUsageDevices(fake.collection, { apply: true });

		expect(fake.writes).toEqual(["fill", "create", "drop old"]);
		expect(rows.map((row) => row.device)).toEqual(["", "laptop"]);
		expect(fake.names()).toEqual(["_id_", "day_1", "new"]);
	});

	it("drops the old index when a server start built the new one", async () => {
		const fake = fakeCollection(
			[],
			[OLD_INDEX, { key: { ...USAGE_DAY_KEY }, name: "new", unique: true }]
		);

		await migrateUsageDevices(fake.collection, { apply: true });

		expect(fake.writes).toEqual(["drop old"]);
	});

	it("does nothing on a second run, and starts on an empty database", async () => {
		const fake = fakeCollection([], "missing");
		await migrateUsageDevices(fake.collection, { apply: true });
		const again = await migrateUsageDevices(fake.collection, { apply: true });

		expect(again).toEqual({
			buildsIndex: false,
			oldIndex: null,
			rowsWithoutDevice: 0,
		});
		expect(fake.writes).toEqual(["create"]);
	});

	it("changes nothing while the new index is there but not unique", async () => {
		const fake = fakeCollection(
			[{ day: "2026-12-11" }],
			[OLD_INDEX, { key: { ...USAGE_DAY_KEY }, name: "loose" }]
		);

		await expect(
			migrateUsageDevices(fake.collection, { apply: true })
		).rejects.toThrow("loose is not unique");
		expect(fake.writes).toEqual([]);
	});
});
