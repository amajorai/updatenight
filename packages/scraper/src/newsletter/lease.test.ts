import { describe, expect, it } from "bun:test";
import { DUPLICATE_KEY_CODE } from "@updatenight/db/duplicate-key";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";
import { acquireLease, type LeaseCollection, releaseLease } from "./lease.ts";

/**
 * The two calls of a collection with MongoDB's upsert rule: no match makes
 * a new document with the filter's _id, which the unique _id refuses when
 * one with that _id exists.
 */
class MemoryLeases implements LeaseCollection {
	readonly rows: Doc[] = [];

	findOneAndUpdate(
		filter: Record<string, unknown>,
		update: Record<string, unknown>
	) {
		const found = this.rows.find((row) => matchesFilter(row, filter));
		if (found) {
			applyUpdate(found, update);
			return Promise.resolve(found);
		}
		if (this.rows.some((row) => row._id === filter._id)) {
			return Promise.reject(
				Object.assign(new Error("E11000 duplicate key"), {
					code: DUPLICATE_KEY_CODE,
				})
			);
		}
		const created: Doc = { _id: filter._id };
		applyUpdate(created, update, true);
		this.rows.push(created);
		return Promise.resolve(created);
	}

	updateOne(filter: Record<string, unknown>, update: Record<string, unknown>) {
		const found = this.rows.find((row) => matchesFilter(row, filter));
		if (found) {
			applyUpdate(found, update);
		}
		return Promise.resolve();
	}
}

const T0 = new Date("2026-12-05T02:00:00.000Z");
const TTL = 7 * 60 * 1000;
const at = (ms: number) => new Date(T0.getTime() + ms);

describe("lease", () => {
	it("lets one holder in and keeps the other out while it lives", async () => {
		const leases = new MemoryLeases();
		const a = { name: "newsletter-tick", holder: "server-a", ttlMs: TTL };
		const b = { ...a, holder: "server-b" };
		expect(await acquireLease(leases, { ...a, now: T0 })).toBe(true);
		expect(await acquireLease(leases, { ...b, now: at(60_000) })).toBe(false);
		// The holder renews and keeps it.
		expect(await acquireLease(leases, { ...a, now: at(5 * 60_000) })).toBe(
			true
		);
		expect(await acquireLease(leases, { ...b, now: at(8 * 60_000) })).toBe(
			false
		);
		expect(leases.rows).toHaveLength(1);
	});

	it("passes to another holder once it was not renewed in time", async () => {
		const leases = new MemoryLeases();
		const a = { name: "newsletter-tick", holder: "server-a", ttlMs: TTL };
		await acquireLease(leases, { ...a, now: T0 });
		expect(
			await acquireLease(leases, { ...a, holder: "server-b", now: at(TTL) })
		).toBe(true);
		expect(leases.rows[0]?.holder).toBe("server-b");
		// The old holder is out now.
		expect(await acquireLease(leases, { ...a, now: at(TTL + 1) })).toBe(false);
	});

	it("is free at once after a release, and only its holder may release", async () => {
		const leases = new MemoryLeases();
		const a = { name: "newsletter-tick", holder: "server-a", ttlMs: TTL };
		await acquireLease(leases, { ...a, now: T0 });
		await releaseLease(leases, {
			name: a.name,
			holder: "server-b",
			now: at(1),
		});
		expect(
			await acquireLease(leases, { ...a, holder: "server-b", now: at(2) })
		).toBe(false);
		await releaseLease(leases, {
			name: a.name,
			holder: "server-a",
			now: at(3),
		});
		expect(
			await acquireLease(leases, { ...a, holder: "server-b", now: at(4) })
		).toBe(true);
	});

	it("passes on errors that are not the unique _id", async () => {
		const broken: LeaseCollection = {
			findOneAndUpdate: () => Promise.reject(new Error("network")),
			updateOne: () => Promise.resolve(),
		};
		await expect(
			acquireLease(broken, { name: "x", holder: "a", now: T0, ttlMs: TTL })
		).rejects.toThrow("network");
	});
});
