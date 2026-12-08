/**
 * The picks store on a real MongoDB: the guarded link write two runs race
 * on, the queue order of the profile batch, and the profile read. These
 * run only with NEWSLETTER_TEST_MONGO_URL set, in the throwaway database of
 * readers.fixtures.ts, which is dropped at the end.
 */
import { afterAll, beforeAll, beforeEach, describe, expect } from "bun:test";
import { randomBytes } from "node:crypto";
import {
	clearTestDb,
	closeTestDb,
	DAY,
	integration,
	NewsletterDelivery,
	NewsletterIssue,
	NOW,
	openTestDb,
	reader,
} from "./readers.fixtures.ts";
import { mongoPicksStore as store } from "./send-picks-mongo.ts";
import { SAMPLE_CONTENT } from "./send-store.fixtures.ts";

const { UserInterests } = await import("@updatenight/db");

const INKLINE = "https://app.updatenight.com/tools/inkline";
const TOPICS = "https://app.updatenight.com/account/interests";
const DIRECTORY = "https://app.updatenight.com/directory";

beforeAll(openTestDb);
afterAll(closeTestDb);
beforeEach(async () => {
	await clearTestDb();
	await UserInterests.deleteMany({});
});

async function sendingIssue(): Promise<string> {
	const row = await NewsletterIssue.create({
		kind: "weekly",
		periodKey: "2026-11-28",
		slug: "weekly-2026-11-28",
		windowStart: new Date(NOW.getTime() - 7 * DAY),
		windowEnd: NOW,
		scheduledAt: NOW,
		status: "sending",
		content: SAMPLE_CONTENT,
		links: [{ url: INKLINE, label: "Inkline", section: "tool", clicks: 4 }],
	});
	return String(row._id);
}

const accountId = () => randomBytes(12).toString("hex");

describe("mongoPicksStore", () => {
	integration(
		"stores a url once when two runs add it at the same time",
		async () => {
			const issueId = await sendingIssue();
			const topics = {
				url: TOPICS,
				label: "Change topics",
				section: "site",
			} as const;
			const directory = {
				url: DIRECTORY,
				label: "The directory",
				section: "site",
			} as const;
			const [first, second] = await Promise.all([
				store.storeLinks(issueId, [topics, directory]),
				store.storeLinks(issueId, [directory, topics]),
			]);
			const row = await NewsletterIssue.findById(issueId).lean<{
				links: { clicks: number; uniqueClicks: number; url: string }[];
			}>();
			const urls = row?.links.map((link) => link.url) ?? [];
			expect(urls[0]).toBe(INKLINE);
			expect(urls).toHaveLength(3);
			expect(new Set(urls)).toEqual(new Set([INKLINE, TOPICS, DIRECTORY]));
			// The clicks of a stored link are untouched; new ones start at 0.
			expect(row?.links[0]?.clicks).toBe(4);
			expect(row?.links.slice(1).every((link) => link.clicks === 0)).toBe(true);
			expect(row?.links.slice(1).every((link) => link.uniqueClicks === 0)).toBe(
				true
			);
			// Each run reads back the list as stored, so both index the same way.
			const stored = urls.map((url) => ({ url }));
			expect(first).toEqual(stored);
			expect(second).toEqual(stored);
		}
	);

	integration("adds nothing when every url is stored", async () => {
		const issueId = await sendingIssue();
		const links = await store.storeLinks(issueId, [
			{ url: INKLINE, label: "Inkline", section: "tool" },
		]);
		expect(links).toEqual([{ url: INKLINE }]);
	});

	integration(
		"lists the accounts of the next queued readers in claim order",
		async () => {
			const issueId = await sendingIssue();
			const accounts = [accountId(), accountId(), accountId()];
			const readers = [
				await reader({ userId: accounts[0] }),
				await reader(),
				await reader({ userId: accounts[1] }),
				await reader({ userId: accounts[2] }),
			];
			const rows: { _id: unknown }[] = [];
			for (const subscriberId of readers) {
				rows.push(
					await NewsletterDelivery.create({
						issueId,
						subscriberId,
						to: "reader@example.com",
						status: "queued",
					})
				);
			}
			const firstId = String(rows[0]?._id);
			expect(await store.upcomingAccounts(issueId, firstId, 3)).toEqual([
				accounts[0],
				accounts[1],
			]);
			expect(
				await store.upcomingAccounts(issueId, String(rows[2]?._id), 10)
			).toEqual([accounts[1], accounts[2]]);
			// A row already sent is not in line any more.
			await NewsletterDelivery.updateOne(
				{ _id: rows[2]?._id },
				{ status: "sent" }
			);
			expect(await store.upcomingAccounts(issueId, firstId, 10)).toEqual([
				accounts[0],
				accounts[2],
			]);
			expect(await store.upcomingAccounts(issueId, "not-an-id", 10)).toEqual(
				[]
			);
		}
	);

	integration(
		"reads a profile only for an account with something to pick by",
		async () => {
			const withTopics = accountId();
			await UserInterests.create({
				userId: withTopics,
				topics: ["llms", "developer-tools"],
				kinds: [],
				mode: "picked",
			});
			const profile = await store.profile(withTopics, NOW);
			expect(profile?.topicSources.llms?.by).toBe("picked");
			expect(await store.profile(accountId(), NOW)).toBeNull();
		}
	);
});
