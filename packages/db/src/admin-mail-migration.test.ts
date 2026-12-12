import { describe, expect, it } from "bun:test";
import {
	ADMIN_MAIL_UNIQUE_FIELDS,
	type AdminMailIndexCollection,
	migrateAdminMailIndexes,
	type StoredIndex,
} from "./admin-mail-migration.ts";
import { AdminMailAddress } from "./models/admin-mail-address.model.ts";

type Row = Record<string, unknown>;

// A collection on memory: rows, indexes and a log of the writes. `$group`
// with `$count` is the only aggregation the migration runs.
function fakeCollection(
	rows: Row[],
	indexes: StoredIndex[] | "missing" = [{ key: { _id: 1 }, name: "_id_" }]
) {
	let stored = indexes === "missing" ? null : [...indexes];
	const writes: string[] = [];
	const collection: AdminMailIndexCollection = {
		indexes() {
			if (!stored) {
				return Promise.reject(
					Object.assign(new Error("ns does not exist"), { code: 26 })
				);
			}
			return Promise.resolve(stored.map((index) => ({ ...index })));
		},
		aggregate(pipeline) {
			const group = pipeline[0]?.$group as { _id: string };
			const field = group._id.slice(1);
			const counts = new Map<unknown, number>();
			for (const row of rows) {
				counts.set(row[field], (counts.get(row[field]) ?? 0) + 1);
			}
			const values = [...counts.values()].filter((count) => count > 1).length;
			return {
				toArray: () => Promise.resolve(values > 0 ? [{ values }] : []),
			};
		},
		createIndex(keys, options) {
			writes.push(`create ${options.name}`);
			stored = [
				...(stored ?? []),
				{ key: keys, name: options.name, unique: true },
			];
			return Promise.resolve(options.name);
		},
	};
	return { collection, writes };
}

const ADA = { userId: "u1", handle: "ada", destination: "ada@gmail.com" };
const BEN = { userId: "u2", handle: "ben", destination: "ben@gmail.com" };

describe("admin mail index migration", () => {
	it("covers the same unique fields as the model", () => {
		const unique = AdminMailAddress.schema
			.indexes()
			.filter(([, options]) => options?.unique)
			.map(([keys]) => Object.keys(keys).join(","));

		expect(unique.toSorted()).toEqual([...ADMIN_MAIL_UNIQUE_FIELDS].toSorted());
	});

	it("plans both indexes in a dry run and writes nothing", async () => {
		const { collection, writes } = fakeCollection([ADA, BEN]);
		const report = await migrateAdminMailIndexes(collection, { apply: false });

		expect(report.fields).toEqual([
			{ field: "userId", state: "create" },
			{ field: "handle", state: "create" },
		]);
		expect(report.created).toEqual([]);
		expect(writes).toEqual([]);
	});

	it("creates both indexes on a collection that does not exist yet", async () => {
		const { collection, writes } = fakeCollection([], "missing");
		const report = await migrateAdminMailIndexes(collection, { apply: true });

		expect(report.created).toEqual(["userId_1", "handle_1"]);
		expect(writes).toEqual(["create userId_1", "create handle_1"]);
	});

	it("does nothing on a second run", async () => {
		const { collection, writes } = fakeCollection([ADA]);
		await migrateAdminMailIndexes(collection, { apply: true });
		const again = await migrateAdminMailIndexes(collection, { apply: true });

		expect(again.fields.every((item) => item.state === "ok")).toBe(true);
		expect(again.created).toEqual([]);
		expect(writes).toHaveLength(2);
	});

	it("creates nothing while a handle is held twice", async () => {
		const { collection, writes } = fakeCollection([
			ADA,
			{ ...BEN, handle: "ada" },
		]);
		const report = await migrateAdminMailIndexes(collection, { apply: true });

		expect(report.fields).toContainEqual({
			field: "handle",
			state: "duplicates",
			values: 1,
		});
		expect(report.created).toEqual([]);
		expect(writes).toEqual([]);
	});

	it("leaves an index that is not unique for a person to sort out", async () => {
		const { collection, writes } = fakeCollection(
			[ADA],
			[
				{ key: { _id: 1 }, name: "_id_" },
				{ key: { handle: 1 }, name: "handle_1" },
			]
		);
		const report = await migrateAdminMailIndexes(collection, { apply: true });

		expect(report.fields).toContainEqual({
			field: "handle",
			state: "not-unique",
			index: "handle_1",
		});
		expect(writes).toEqual([]);
	});
});
