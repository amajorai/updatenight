/**
 * The database send store and the lease on a real MongoDB: every
 * conditional write the send loop leans on. These run only with
 * NEWSLETTER_TEST_MONGO_URL set, in a throwaway database of their own
 * (readers.fixtures.ts), which is dropped at the end.
 */
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	mock,
} from "bun:test";
import { randomBytes } from "node:crypto";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import { UNANSWERED_LEFT_OUT_REASON } from "@updatenight/types/newsletter";
import {
	acquireLease,
	LEASE_COLLECTION,
	type LeaseCollection,
} from "./lease.ts";
import {
	clearTestDb,
	closeTestDb,
	integration,
	NewsletterDelivery,
	NewsletterIssue,
	NOW,
	openTestDb,
	reader,
	Subscription,
} from "./readers.fixtures.ts";
import { runIssueSend } from "./send-loop.ts";
import { LOCK_TTL_MS } from "./send-rules.ts";
import {
	KEYS,
	KeyedProvider,
	SAMPLE_CONTENT,
	SETTINGS,
} from "./send-store.fixtures.ts";
import { mongoSendStore as store } from "./send-store-mongo.ts";

// These tests cover the daily digest as it works once a paid plan sells it
// (DAILY_DIGEST_SOLD). Bun runs each test file on its own (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

const MINUTE = 60_000;
const DAY = 86_400_000;
const later = (ms: number) => new Date(NOW.getTime() + ms);

beforeAll(openTestDb);
afterAll(closeTestDb);
beforeEach(clearTestDb);

let periods = 0;
async function issue(status = "sending", kind = "weekly"): Promise<string> {
	periods++;
	const periodKey = `2026-11-${String(periods).padStart(2, "0")}`;
	const row = await NewsletterIssue.create({
		kind,
		periodKey,
		slug: `${kind}-${periodKey}`,
		windowStart: later(-7 * DAY),
		windowEnd: NOW,
		scheduledAt: NOW,
		status,
		content: SAMPLE_CONTENT,
		links: [
			{
				url: "https://app.updatenight.com/tools/inkline",
				label: "Inkline",
				section: "tool",
			},
		],
	});
	return String(row._id);
}

/** A user id with a plan; no user row is needed for the plan check. */
async function account(
	tier: string,
	status: string,
	end?: Date
): Promise<string> {
	const userId = randomBytes(12).toString("hex");
	await Subscription.create({ userId, tier, status, currentPeriodEnd: end });
	return userId;
}

describe("mongoSendStore", () => {
	integration("lists the readers of a kind page by page", async () => {
		const pro = await account("pro", "active");
		const free = await account("free", "active");
		const ended = await account("pro", "active", later(-DAY));
		const weekly = [await reader(), await reader(), await reader()];
		await reader({ status: "pending" });
		await reader({ weekly: false });
		const daily = await reader({ daily: true, userId: pro });
		await reader({ daily: true, userId: free });
		await reader({ daily: true, userId: ended });
		await reader({ daily: true });
		const first = await store.recipientPage("weekly", null, 2);
		const rest = await store.recipientPage(
			"weekly",
			first.at(-1)?.id ?? null,
			50
		);
		expect([...first, ...rest].map((row) => row.id)).toEqual(
			expect.arrayContaining(weekly)
		);
		const dailyRows = await store.recipientPage("daily", null, 50);
		expect(dailyRows).toHaveLength(3);
		const paid = await store.paidUserIds(
			dailyRows.flatMap((row) => (row.userId ? [row.userId] : [])),
			NOW
		);
		expect([...paid]).toEqual([pro]);
		expect(dailyRows.find((row) => row.userId === pro)?.id).toBe(daily);
	});

	integration("queues one row per reader, whatever the retries", async () => {
		const issueId = await issue();
		await reader();
		await reader();
		const two = await store.recipientPage("weekly", null, 2);
		expect(await store.queueDeliveries(issueId, two)).toBe(2);
		expect(await store.queueDeliveries(issueId, two)).toBe(0);
		expect(await store.countDeliveries(issueId)).toBe(2);
		expect(await store.pendingDeliveries(issueId)).toBe(2);
	});

	integration("holds an issue for one run at a time", async () => {
		const issueId = await issue();
		const held = await store.lockIssue(issueId, NOW, later(LOCK_TTL_MS));
		expect(held).not.toBeNull();
		expect(
			await store.lockIssue(issueId, later(MINUTE), later(LOCK_TTL_MS))
		).toBeNull();
		expect(
			await store.renewIssue(issueId, later(1), later(2 * MINUTE))
		).toBeNull();
		const progress = await store.renewIssue(
			issueId,
			held ?? NOW,
			later(2 * MINUTE)
		);
		expect(progress?.status).toBe("sending");
		// Once it passed, another run takes it, and the first one is out.
		const taken = await store.lockIssue(
			issueId,
			later(3 * MINUTE),
			later(9 * MINUTE)
		);
		expect(taken).not.toBeNull();
		expect(
			await store.renewIssue(issueId, later(2 * MINUTE), later(10 * MINUTE))
		).toBeNull();
		expect(await store.haltIssue(issueId, "stopped by an admin")).toBe(true);
		expect(
			await store.renewIssue(issueId, taken ?? NOW, later(10 * MINUTE))
		).toBeNull();
		expect(await store.haltIssue(issueId, "again")).toBe(false);
	});

	integration("claims rows in order, and settles each once", async () => {
		const issueId = await issue();
		await reader();
		await reader();
		await store.queueDeliveries(
			issueId,
			await store.recipientPage("weekly", null, 50)
		);
		const first = await store.claimDelivery(issueId, NOW, later(-LOCK_TTL_MS));
		const second = await store.claimDelivery(issueId, NOW, later(-LOCK_TTL_MS));
		expect(first && second && first.id < second.id).toBe(true);
		// Both are claimed now: nothing free until the claims are old.
		expect(
			await store.claimDelivery(issueId, NOW, later(-LOCK_TTL_MS))
		).toBeNull();
		const retaken = await store.claimDelivery(
			issueId,
			later(LOCK_TTL_MS + 1),
			later(1)
		);
		expect(retaken?.id).toBe(first?.id);
		if (!(first && second)) {
			return;
		}
		const sent = { now: NOW, provider: "keyed", providerId: "em_1" };
		await store.markSent(first, issueId, sent);
		await store.markSent(first, issueId, sent);
		await store.markFailed(second, issueId, {
			provider: "keyed",
			error: "refused",
		});
		const row = await NewsletterIssue.findById(issueId).lean<{
			stats: { failed: number; sent: number };
		}>();
		expect(row?.stats.sent).toBe(1);
		expect(row?.stats.failed).toBe(1);
		expect(await store.pendingDeliveries(issueId)).toBe(0);
		const stored = await NewsletterDelivery.findById(first.id).lean<{
			claimedAt?: Date;
			providerId: string;
			status: string;
		}>();
		expect(stored?.status).toBe("sent");
		expect(stored?.providerId).toBe("em_1");
		expect(stored?.claimedAt).toBeUndefined();
	});

	integration(
		"keeps the earliest unanswered try and leaves a row out once",
		async () => {
			const issueId = await issue();
			await reader();
			await store.queueDeliveries(
				issueId,
				await store.recipientPage("weekly", null, 50)
			);
			const stale = later(-LOCK_TTL_MS);
			const first = await store.claimDelivery(issueId, NOW, stale);
			expect(first?.triedAt).toBeNull();
			if (!first) {
				return;
			}
			// A refused try is not a try with no answer.
			await store.releaseDelivery(first.id, "not-sent");
			const again = await store.claimDelivery(issueId, later(MINUTE), stale);
			expect(again?.triedAt).toBeNull();
			await store.releaseDelivery(first.id, "unanswered");
			// A run that claims it later and dies leaves a later claim behind.
			await store.claimDelivery(issueId, later(2 * MINUTE), stale);
			const retaken = await store.claimDelivery(
				issueId,
				later(2 * MINUTE + LOCK_TTL_MS + 1),
				later(2 * MINUTE + 1)
			);
			expect(retaken?.triedAt).toEqual(later(MINUTE));
			if (!retaken) {
				return;
			}
			await store.leaveOutUnanswered(retaken, issueId);
			await store.leaveOutUnanswered(retaken, issueId);
			const row = await NewsletterIssue.findById(issueId).lean<{
				stats: { leftOut: number };
			}>();
			expect(row?.stats.leftOut).toBe(1);
			const stored = await NewsletterDelivery.findById(first.id).lean<{
				claimedAt?: Date;
				error: string;
				status: string;
			}>();
			expect(stored).toMatchObject({
				status: "left-out",
				error: UNANSWERED_LEFT_OUT_REASON,
			});
			expect(stored?.claimedAt).toBeUndefined();
			expect(await store.pendingDeliveries(issueId)).toBe(0);
		}
	);

	integration("moves an issue only from the state it is in", async () => {
		const draft = await issue("draft");
		expect(await store.beginSend(draft, "halted", NOW)).toBe(false);
		expect(await store.beginSend(draft, "draft", NOW)).toBe(true);
		expect(await store.beginSend(draft, "draft", NOW)).toBe(false);
		expect(await store.resumableIssueIds(NOW)).toEqual([draft]);
		const held = await store.lockIssue(draft, NOW, later(LOCK_TTL_MS));
		expect(await store.resumableIssueIds(NOW)).toEqual([]);
		expect(await store.finishIssue(draft, later(1), NOW)).toBe(false);
		expect(await store.finishIssue(draft, held ?? NOW, NOW)).toBe(true);
		expect((await store.loadIssue(draft))?.status).toBe("sent");
	});

	integration("sends an issue end to end on the database", async () => {
		const issueId = await issue();
		await reader();
		await reader();
		await reader({ status: "unsubscribed" });
		const provider = new KeyedProvider();
		let at = NOW.getTime();
		const result = await runIssueSend(issueId, {
			store,
			provider,
			keys: KEYS,
			settings: SETTINGS,
			clock: () => new Date(at),
			sleep: (ms) => {
				at += ms;
				return Promise.resolve();
			},
			log: () => undefined,
		});
		expect(result).toEqual({ outcome: "sent", sent: 2, failed: 0, dropped: 0 });
		const row = await store.loadIssue(issueId);
		expect(row?.status).toBe("sent");
		expect(row?.stats.recipients).toBe(2);
		expect(row?.stats.sent).toBe(2);
		expect(provider.delivered.size).toBe(2);
	});
});

describe("lease on the database", () => {
	integration("lets one holder in at a time", async () => {
		const collection = NewsletterIssue.db.collection(LEASE_COLLECTION);
		const leases: LeaseCollection = {
			findOneAndUpdate: (filter, update, options) =>
				collection.findOneAndUpdate(filter, update, options),
			updateOne: (filter, update) => collection.updateOne(filter, update),
		};
		const input = { name: "test-lease", now: NOW, ttlMs: 5 * MINUTE };
		expect(await acquireLease(leases, { ...input, holder: "a" })).toBe(true);
		expect(await acquireLease(leases, { ...input, holder: "b" })).toBe(false);
		expect(
			await acquireLease(leases, {
				...input,
				holder: "b",
				now: later(5 * MINUTE),
			})
		).toBe(true);
		await collection.deleteMany({});
	});
});
