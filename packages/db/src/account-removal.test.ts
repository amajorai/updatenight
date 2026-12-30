import { describe, expect, it } from "bun:test";
import mongoose from "mongoose";
import {
	accountId,
	heldAs,
	removeAccountRows,
	rowsOf,
} from "./account-removal.ts";
import {
	ACCOUNT_DATA,
	AUTH_DATA,
	type RowRule,
} from "./account-removal-table.ts";
import { memoryDatabase } from "./testing/memory-database.ts";
import type { Doc } from "./testing/memory-mongo.ts";

const ME = "a".repeat(24);
const OTHER = "b".repeat(24);
const objectId = (id: string) => new mongoose.Types.ObjectId(id);

const RULES = [...Object.values(ACCOUNT_DATA), ...AUTH_DATA];

type Stored = (id: string) => unknown;

const rowFor = (rule: RowRule, id: string, stored: Stored): Doc => ({
	...rule.where,
	[rule.field]: rule.prefix ? `${rule.prefix}${id}` : stored(id),
	mark: id,
});

/** One row of each person for every rule that deletes. */
function seeded(stored: Stored) {
	const seed: Record<string, Doc[]> = {};
	for (const { collection, remove } of RULES) {
		seed[collection] = (remove ?? []).flatMap((rule) => [
			rowFor(rule, ME, stored),
			rowFor(rule, OTHER, stored),
		]);
	}
	return seed;
}

const marks = (rows: Record<string, Doc[]>) =>
	Object.values(rows).flatMap((list) => list.map((row) => row.mark));

describe("the id of an account that is deleted", () => {
	it("has to be there", () => {
		for (const missing of [undefined, null, "", "  ", 7, {}, objectId(ME)]) {
			expect(() => accountId(missing)).toThrow();
		}
		expect(accountId("user-1")).toBe("user-1");
	});

	it("is looked for as text and as an ObjectId", () => {
		expect(heldAs("user-1")).toBe("user-1");
		expect(heldAs(ME)).toEqual({ $in: [ME, objectId(ME)] });
	});

	it("is in every filter, and nothing takes its place", () => {
		const filter = rowsOf(
			{ field: "userId", where: { userId: { $exists: true } } },
			"user-1"
		);
		expect(filter).toEqual({ userId: "user-1" });
		for (const missing of ["", " ", undefined]) {
			expect(() =>
				rowsOf({ field: "orgId", prefix: "user:" }, missing as string)
			).toThrow();
		}
	});
});

describe("removing the rows of an account", () => {
	for (const [name, stored] of [
		["text", (id: string) => id],
		["an ObjectId", objectId],
	] as const) {
		it(`deletes the person's rows with the id as ${name}, and nobody else's`, async () => {
			const { db, rows } = memoryDatabase(seeded(stored));
			const others = marks(rows).filter((mark) => mark === OTHER).length;
			expect(others).toBeGreaterThan(40);

			await removeAccountRows(db, ME);

			expect(marks(rows)).toEqual(new Array(others).fill(OTHER));
		});
	}

	it("deletes and changes nothing without an id", async () => {
		const seed = seeded((id) => id);
		// Rows a filter without a value would match.
		seed.follows?.push({ mark: "nobody" });
		seed.views = [{ mark: "nobody", userId: null }];
		const { db, rows } = memoryDatabase(seed);
		const before = structuredClone(rows);

		for (const missing of ["", "   ", undefined, null]) {
			await expect(removeAccountRows(db, missing as string)).rejects.toThrow();
		}

		expect(rows).toEqual(before);
	});

	it("takes the person out of what belongs to others", async () => {
		const { db, rows } = memoryDatabase({
			communityposts: [
				{ authorId: OTHER, body: "Hello", likedBy: [ME, OTHER] },
				{ authorId: OTHER, body: "Again", likedBy: [OTHER] },
			],
			itemreactions: [{ itemId: "e1", likedBy: [ME] }],
			toolrequests: [
				{ note: "It is mine", url: "https://a.example", userId: ME },
				{ note: "Try it", url: "https://b.example", userId: OTHER },
			],
			two_step_policy: [{ noticeUserIds: [OTHER, ME] }],
			views: [
				{ entryId: "e1", userId: objectId(ME) },
				{ entryId: "e1", userId: objectId(OTHER) },
			],
		});

		await removeAccountRows(db, ME);

		expect(rows.communityposts).toEqual([
			{ authorId: OTHER, body: "Hello", likedBy: [OTHER] },
			{ authorId: OTHER, body: "Again", likedBy: [OTHER] },
		]);
		expect(rows.itemreactions).toEqual([{ itemId: "e1", likedBy: [] }]);
		expect(rows.toolrequests).toEqual([
			{ url: "https://a.example" },
			{ note: "Try it", url: "https://b.example", userId: OTHER },
		]);
		expect(rows.two_step_policy).toEqual([{ noticeUserIds: [OTHER] }]);
		expect(rows.views).toEqual([
			{ entryId: "e1", userId: null },
			{ entryId: "e1", userId: objectId(OTHER) },
		]);
	});

	it("frees the newsletter reader and keeps the subscription", async () => {
		const reader = {
			email: "reader@example.com",
			status: "active",
			weekly: true,
		};
		const { db, rows } = memoryDatabase({
			newslettersubscribers: [
				{ ...reader, daily: true, forYou: true, userId: objectId(ME) },
				{ ...reader, daily: true, forYou: true, userId: objectId(OTHER) },
			],
		});

		await removeAccountRows(db, ME);

		expect(rows.newslettersubscribers).toEqual([
			{ ...reader, daily: true, forYou: false },
			{ ...reader, daily: true, forYou: true, userId: objectId(OTHER) },
		]);
	});

	it("keeps payment, moderation and team records", async () => {
		// Made twice: a clone of an ObjectId is no ObjectId any more.
		const stored = () => ({
			auditlogs: [{ actorId: objectId(ME) }],
			domainverifications: [{ createdBy: ME, orgId: OTHER }],
			reports: [{ reporterId: ME, targetType: "post" }],
			saves: [{ organizationId: "team-1", userId: objectId(ME) }],
			sponsorships: [{ email: "buyer@example.com" }],
			subscriptions: [{ tier: "lifetime", userId: objectId(ME) }],
		});
		const { db, rows } = memoryDatabase(stored());
		await removeAccountRows(db, ME);
		for (const [name, kept] of Object.entries(stored())) {
			expect(JSON.stringify(rows[name])).toBe(JSON.stringify(kept));
		}
	});

	it("keeps a paid launch day off the list and deletes a free one", async () => {
		const { db, rows } = memoryDatabase({
			launches: [
				{
					likedBy: [OTHER],
					openFor: "p1",
					ownerId: ME,
					place: 2,
					polarOrderId: "order-1",
					status: "scheduled",
				},
				{ likedBy: [], ownerId: ME, place: 3, status: "scheduled" },
				{ likedBy: [ME], ownerId: OTHER, place: 4, status: "scheduled" },
			],
		});

		await removeAccountRows(db, ME);

		expect(rows.launches).toEqual([
			{
				likedBy: [],
				ownerId: ME,
				polarOrderId: "order-1",
				status: "canceled",
			},
			{ likedBy: [], ownerId: OTHER, place: 4, status: "scheduled" },
		]);
	});

	it("stops where it fails, and a second try finishes the rest", async () => {
		const { db, failOn, rows } = memoryDatabase(seeded((id) => id));
		failOn("todoitems");
		await expect(removeAccountRows(db, ME)).rejects.toThrow(
			"todoitems is away"
		);
		expect(marks(rows)).toContain(ME);

		failOn(null);
		await removeAccountRows(db, ME);
		expect(marks(rows)).not.toContain(ME);
		const done = structuredClone(rows);

		await removeAccountRows(db, ME);
		expect(rows).toEqual(done);
	});
});
