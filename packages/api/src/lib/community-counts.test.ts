import { describe, expect, it } from "bun:test";
import {
	communityCountFilters,
	isTestEmail,
	TEST_EMAIL_PATTERN,
} from "./community-counts.ts";

describe("isTestEmail", () => {
	it("flags the reserved test and example domains", () => {
		for (const email of [
			"builder@example.test",
			"a@mail.example.test",
			"x@example.com",
			"x@sub.example.org",
			"x@host.invalid",
			"x@box.localhost",
			"x@demo.example",
			"no-domain",
		]) {
			expect(isTestEmail(email)).toBe(true);
		}
	});

	it("keeps real addresses", () => {
		for (const email of [
			"jia@updatenight.com",
			"a@gmail.com",
			"x@examples.com",
			"x@testing.io",
		]) {
			expect(isTestEmail(email)).toBe(false);
		}
	});

	it("the database pattern agrees with the check", () => {
		for (const email of [
			"builder@example.test",
			"a@mail.example.test",
			"x@example.com",
			"x@sub.example.org",
			"x@host.invalid",
			"jia@updatenight.com",
			"x@examples.com",
			"x@testing.io",
		]) {
			expect(TEST_EMAIL_PATTERN.test(email)).toBe(isTestEmail(email));
		}
	});
});

describe("communityCountFilters", () => {
	const now = new Date("2026-12-13T00:00:00Z");
	const filters = communityCountFilters(["t1"], now);

	it("counts only listed records of real people", () => {
		expect(filters.projects).toEqual({
			ownerId: { $nin: ["t1"] },
			ownerPublic: true,
			status: "published",
		});
		expect(filters.stacks).toEqual({
			"items.0": { $exists: true },
			listed: true,
			ownerId: { $nin: ["t1"] },
		});
	});

	it("counts events that have not ended, as the events page lists them", () => {
		expect(filters.events).toMatchObject({
			endsAt: { $gte: now },
			organizerId: { $nin: ["t1"] },
			status: "published",
		});
	});

	it("counts public builder profiles with something written", () => {
		expect(filters.talent).toMatchObject({
			accountType: "builder",
			isPublic: true,
			userId: { $nin: ["t1"] },
		});
		expect(filters.talent.$or).toHaveLength(2);
	});
});
