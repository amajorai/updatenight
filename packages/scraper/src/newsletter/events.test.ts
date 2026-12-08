// The list's own count of opens and clicks (events.ts).
import { afterAll, beforeAll, beforeEach, describe, expect } from "bun:test";
import {
	signClickToken,
	signManageToken,
	signOpenToken,
} from "@updatenight/db/newsletter-tokens";
import {
	clearTestDb,
	closeTestDb,
	delivery,
	deliveryRow,
	ENV,
	integration,
	issueStats,
	KEYS,
	NewsletterDelivery,
	NOW,
	openTestDb,
	reader,
	sentIssue,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const { MAX_COUNTED_PER_DELIVERY, recordClick, recordOpen } = await import(
	"./events.ts"
);

const deps = { env: ENV, now: NOW };

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(clearTestDb);

describe("opens", () => {
	integration(
		"counts the reader once and every open, up to a cap",
		async () => {
			const issueId = await sentIssue();
			const deliveryId = await delivery(issueId, await reader());
			const token = signOpenToken(KEYS, { deliveryId });
			expect(await recordOpen(token, deps)).toBe(true);
			expect(await recordOpen(token, deps)).toBe(true);
			expect((await issueStats(issueId)).stats).toMatchObject({
				opened: 1,
				opens: 2,
			});
			expect((await deliveryRow(deliveryId))?.firstOpenedAt).toEqual(NOW);
			await NewsletterDelivery.updateOne(
				{ _id: deliveryId },
				{ $set: { opens: MAX_COUNTED_PER_DELIVERY } }
			);
			expect(await recordOpen(token, deps)).toBe(false);
			expect((await issueStats(issueId)).stats.opens).toBe(2);
		}
	);

	integration(
		"ignores bad tokens, other purposes and emails that never went out",
		async () => {
			const issueId = await sentIssue();
			const subscriberId = await reader();
			const queued = await delivery(issueId, subscriberId, {
				status: "queued",
			});
			expect(
				await recordOpen(signOpenToken(KEYS, { deliveryId: queued }), deps)
			).toBe(false);
			const sent = await delivery(issueId, await reader());
			expect(
				await recordOpen(
					signClickToken(KEYS, { deliveryId: sent, linkIndex: 0 }),
					deps
				)
			).toBe(false);
			expect(
				await recordOpen(signManageToken(KEYS, { subscriberId }), deps)
			).toBe(false);
			expect(await recordOpen("n1.o.garbage", deps)).toBe(false);
			expect(
				await recordOpen(signOpenToken(KEYS, { deliveryId: sent }), {
					env: {},
					now: NOW,
				})
			).toBe(false);
			expect((await issueStats(issueId)).stats.opens).toBe(0);
		}
	);
});

describe("clicks", () => {
	integration(
		"goes to the stored link and counts reader, link and open",
		async () => {
			const issueId = await sentIssue();
			const deliveryId = await delivery(issueId, await reader());
			const first = signClickToken(KEYS, { deliveryId, linkIndex: 1 });
			expect(await recordClick(first, deps)).toBe("https://example.com/news");
			expect(await recordClick(first, deps)).toBe("https://example.com/news");
			expect(
				await recordClick(
					signClickToken(KEYS, { deliveryId, linkIndex: 0 }),
					deps
				)
			).toBe("https://example.com/tool");
			const { stats, links } = await issueStats(issueId);
			expect(stats).toMatchObject({
				clicks: 3,
				clicked: 1,
				opened: 1,
				opens: 1,
			});
			expect(links[1]).toMatchObject({ clicks: 2, uniqueClicks: 1 });
			expect(links[0]).toMatchObject({ clicks: 1, uniqueClicks: 1 });
			expect((await deliveryRow(deliveryId))?.clickedLinks).toEqual([1, 0]);
		}
	);

	integration(
		"never redirects to anything but a stored web address",
		async () => {
			const issueId = await sentIssue();
			const deliveryId = await delivery(issueId, await reader());
			// Index 2 holds a javascript: address; index 9 holds nothing.
			expect(
				await recordClick(
					signClickToken(KEYS, { deliveryId, linkIndex: 2 }),
					deps
				)
			).toBeNull();
			expect(
				await recordClick(
					signClickToken(KEYS, { deliveryId, linkIndex: 9 }),
					deps
				)
			).toBeNull();
			// A token with another index than it was signed for.
			const parts = signClickToken(KEYS, { deliveryId, linkIndex: 0 }).split(
				"."
			);
			parts[3] = "1";
			expect(await recordClick(parts.join("."), deps)).toBeNull();
			expect(
				await recordClick(signOpenToken(KEYS, { deliveryId }), deps)
			).toBeNull();
			expect((await issueStats(issueId)).stats.clicks).toBe(0);
		}
	);
});
