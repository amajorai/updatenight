/**
 * The writes of a banner on a real MongoDB. These run only with
 * NEWSLETTER_TEST_MONGO_URL set (readers.fixtures.ts).
 */
import { afterAll, beforeAll, beforeEach, describe, expect } from "bun:test";
import { setTimeout as sleep } from "node:timers/promises";
import type { IssueStatus } from "@updatenight/types/newsletter";
import type { StoredBanner } from "./banner-store.ts";
import {
	clearTestDb,
	closeTestDb,
	DAY,
	integration,
	NewsletterIssue,
	NOW,
	openTestDb,
} from "./readers.fixtures.ts";
import { weeklyContentFixture } from "./select-fixtures.ts";

// After the fixtures, which set what the database client reads on import.
const { mongoBannerStore } = await import("./banner-store.ts");
const { mongoIssueStore } = await import("./issue.ts");

beforeAll(openTestDb);
afterAll(closeTestDb);
beforeEach(clearTestDb);

const { find, save, waiting } = mongoBannerStore;

function banner(take = 0): StoredBanner {
	return {
		alt: "Weekly digest, 5 December 2026.",
		height: 630,
		madeAt: NOW,
		take,
		url: `https://pictures.example.com/weekly-${take}.jpg`,
		width: 1200,
	};
}

async function issue(
	status: IssueStatus,
	periodKey = "2026-12-05",
	kind = "weekly"
): Promise<string> {
	const row = await NewsletterIssue.create({
		content: weeklyContentFixture(),
		kind,
		periodKey,
		scheduledAt: new Date(`${periodKey}T02:00:00.000Z`),
		slug: `${kind}-${periodKey}`,
		status,
		windowEnd: NOW,
		windowStart: new Date(NOW.getTime() - 7 * DAY),
	});
	return String(row._id);
}

async function read(id: string) {
	const row = await find(id);
	if (!row) {
		throw new Error(`no issue ${id}`);
	}
	return row;
}

describe("the banner of an issue in the database", () => {
	integration("is saved once and replaced only by who read it", async () => {
		const id = await issue("draft");
		const before = await read(id);
		expect(before.banner).toBeNull();
		expect(await save(before, banner())).toBe(true);
		// A second drawing of the same read comes too late.
		expect(await save(before, banner(1))).toBe(false);
		const after = await read(id);
		expect(after.banner?.url).toBe(banner().url);
		expect(after.updatedAt).toEqual(before.updatedAt as Date);
		expect(await save(after, banner(1))).toBe(true);
		expect((await read(id)).banner?.take).toBe(1);
	});

	integration("is not saved once the issue goes out", async () => {
		const id = await issue("draft");
		const row = await read(id);
		await NewsletterIssue.updateOne({ _id: id }, { status: "sending" });
		expect(await save(row, banner())).toBe(false);
		expect((await read(id)).banner).toBeNull();
	});

	integration("is not saved over words that changed meanwhile", async () => {
		const id = await issue("draft");
		const row = await read(id);
		await sleep(5);
		await NewsletterIssue.updateOne(
			{ _id: id },
			{ $set: { "content.subject": "Other words" } }
		);
		expect(await save(row, banner())).toBe(false);
	});

	integration("goes away with the words of a rebuilt draft", async () => {
		const id = await issue("draft");
		await save(await read(id), banner());
		const row = await NewsletterIssue.findById(id).lean();
		const {
			_id,
			banner: old,
			...doc
		} = row as unknown as Record<string, unknown>;
		expect(old).toBeTruthy();
		expect(_id).toBeTruthy();
		await mongoIssueStore.replace(
			id,
			"draft",
			doc as unknown as Parameters<typeof mongoIssueStore.replace>[2]
		);
		expect((await read(id)).banner).toBeNull();
	});

	integration("is missing on the issues that wait for one", async () => {
		const old = await issue("sent", "2026-10-03");
		const sent = await issue("sent", "2026-11-28");
		const draft = await issue("draft", "2026-12-05");
		await issue("skipped", "2026-11-21");
		await issue("draft", "2026-12-06", "for-you");
		expect(await waiting({ statuses: ["sent"] })).toEqual([sent, old]);
		expect(
			await waiting({
				dueFrom: new Date("2026-11-20T00:00:00.000Z"),
				limit: 5,
				statuses: ["draft", "sent"],
			})
		).toEqual([draft, sent]);
		await save(await read(sent), banner());
		expect(await waiting({ statuses: ["sent"] })).toEqual([old]);
	});
});
