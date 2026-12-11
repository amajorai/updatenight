import { describe, expect, it } from "bun:test";
import { HandleTakenError } from "./admin-mail.ts";
import { memoryAdminMailStore } from "./admin-mail-memory-store.ts";
import { AdminMailAddress } from "./models/admin-mail-address.model.ts";

const ADA = "64f0c0ffee0ddba11c0ffee1";
const BEN = "64f0c0ffee0ddba11c0ffee2";

describe("AdminMailAddress model", () => {
	it("keeps one address per admin and one admin per handle", () => {
		const indexes = AdminMailAddress.schema.indexes();
		const unique = (keys: Record<string, number>) =>
			indexes.find(([k]) => JSON.stringify(k) === JSON.stringify(keys))?.[1];

		expect(unique({ userId: 1 })).toMatchObject({ unique: true });
		expect(unique({ handle: 1 })).toMatchObject({ unique: true });
	});

	it("requires the owner, the handle and the destination", () => {
		const error = new AdminMailAddress({}).validateSync();

		expect(Object.keys(error?.errors ?? {}).toSorted()).toEqual([
			"destination",
			"handle",
			"userId",
		]);
	});

	it("stores in its own collection", () => {
		expect(AdminMailAddress.collection.collectionName).toBe(
			"admin_mail_addresses"
		);
	});
});

describe("memoryAdminMailStore", () => {
	it("replaces the address of an admin instead of adding a second one", async () => {
		const store = memoryAdminMailStore();
		await store.save({
			userId: ADA,
			handle: "ada",
			destination: "a@gmail.com",
		});
		await store.save({
			userId: ADA,
			handle: "ada.l",
			destination: "a@gmail.com",
			ruleId: "rule-1",
		});

		expect(await store.list()).toEqual([
			{
				userId: ADA,
				handle: "ada.l",
				destination: "a@gmail.com",
				ruleId: "rule-1",
			},
		]);
	});

	it("refuses a handle another admin holds", async () => {
		const store = memoryAdminMailStore();
		await store.save({
			userId: ADA,
			handle: "ada",
			destination: "a@gmail.com",
		});

		await expect(
			store.save({ userId: BEN, handle: "ada", destination: "b@gmail.com" })
		).rejects.toBeInstanceOf(HandleTakenError);
		expect(await store.findByUser(BEN)).toBeNull();
	});
});
