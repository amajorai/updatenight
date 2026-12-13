// What the provider's delivery events write (provider-events.ts).
import { afterAll, beforeAll, beforeEach, describe, expect } from "bun:test";
import type { ProviderEvent } from "./provider-event-body.ts";
import {
	clearTestDb,
	closeTestDb,
	delivery,
	deliveryRow,
	ENV,
	integration,
	issueStats,
	NewsletterDelivery,
	NOW,
	openTestDb,
	reader,
	readerRow,
	sentIssue,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const { applyProviderEvent } = await import("./provider-events.ts");

const deps = { env: ENV, now: NOW };

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(clearTestDb);

/** A provider event of one email; each call has a new event id. */
let eventCount = 0;
function fire(
	kind: ProviderEvent["kind"],
	providerId: string,
	extra: Partial<ProviderEvent> = {}
): Promise<boolean> {
	eventCount += 1;
	return applyProviderEvent(
		{
			eventId: `call_${eventCount}`,
			kind,
			providerId,
			hard: true,
			readerStatus: null,
			recipients: [],
			...extra,
		},
		deps
	);
}

describe("provider events", () => {
	integration(
		"delivered counts once, also when the event is sent again",
		async () => {
			const issueId = await sentIssue();
			const deliveryId = await delivery(issueId, await reader(), {
				providerId: "p-delivered",
			});
			expect(await fire("delivered", "p-delivered")).toBe(true);
			expect(await fire("delivered", "p-delivered")).toBe(false);
			expect((await deliveryRow(deliveryId))?.status).toBe("delivered");
			expect((await issueStats(issueId)).stats.delivered).toBe(1);
		}
	);

	integration(
		"an event id is applied once, even when the row could move again",
		async () => {
			const issueId = await sentIssue();
			const deliveryId = await delivery(issueId, await reader(), {
				providerId: "p-retry",
			});
			const once = (eventId: string | null) =>
				applyProviderEvent(
					{
						eventId,
						kind: "delivered",
						providerId: "p-retry",
						hard: true,
						readerStatus: null,
						recipients: [],
					},
					deps
				);
			expect(await once("evt_retry")).toBe(true);
			// Put the row back: only the id stops the retry now.
			await NewsletterDelivery.updateOne(
				{ _id: deliveryId },
				{ $set: { status: "sent" } }
			);
			expect(await once("evt_retry")).toBe(false);
			expect((await deliveryRow(deliveryId))?.status).toBe("sent");
			expect(await once("evt_other")).toBe(true);
			expect((await issueStats(issueId)).stats.delivered).toBe(2);
			// Two tries of one new id at once: one applies.
			await NewsletterDelivery.updateOne(
				{ _id: deliveryId },
				{ $set: { status: "sent" } }
			);
			const both = await Promise.all([once("evt_race"), once("evt_race")]);
			expect(both.filter(Boolean)).toHaveLength(1);
		}
	);

	integration(
		"an event id that changed nothing stays open for a later try",
		async () => {
			const early = (): Promise<boolean> =>
				applyProviderEvent(
					{
						eventId: "evt_early",
						kind: "delivered",
						providerId: "p-early",
						hard: true,
						readerStatus: null,
						recipients: [],
					},
					deps
				);
			// The event comes before the row has its provider id.
			expect(await early()).toBe(false);
			const issueId = await sentIssue();
			await delivery(issueId, await reader(), { providerId: "p-early" });
			expect(await early()).toBe(true);
			expect(await early()).toBe(false);
			expect((await issueStats(issueId)).stats.delivered).toBe(1);
		}
	);

	integration(
		"a hard bounce marks the email and the reader, a soft one only notes it",
		async () => {
			const issueId = await sentIssue();
			const hardReader = await reader();
			const hardDelivery = await delivery(issueId, hardReader, {
				providerId: "p-hard",
			});
			await fire("delivered", "p-hard");
			await fire("bounced", "p-hard");
			await fire("bounced", "p-hard");
			expect((await deliveryRow(hardDelivery))?.status).toBe("bounced");
			expect((await readerRow(hardReader))?.status).toBe("bounced");

			const softReader = await reader();
			const softDelivery = await delivery(issueId, softReader, {
				providerId: "p-soft",
			});
			expect(await fire("bounced", "p-soft", { hard: false })).toBe(false);
			expect(await deliveryRow(softDelivery)).toMatchObject({
				status: "sent",
				error: "Temporary bounce",
			});
			expect((await readerRow(softReader))?.status).toBe("active");
			expect((await issueStats(issueId)).stats).toMatchObject({
				bounced: 1,
				delivered: 0,
			});
		}
	);

	integration(
		"a complaint is final for the reader and counts the email as delivered",
		async () => {
			const issueId = await sentIssue();
			const id = await reader();
			await delivery(issueId, id, { providerId: "p-spam" });
			expect(await fire("complained", "p-spam")).toBe(true);
			expect(await fire("complained", "p-spam")).toBe(false);
			// The delivered event that comes after it changes nothing.
			expect(await fire("delivered", "p-spam")).toBe(false);
			expect((await issueStats(issueId)).stats).toMatchObject({
				complained: 1,
				delivered: 1,
			});
			expect((await readerRow(id))?.status).toBe("complained");
		}
	);

	integration(
		"a failed email counts as failed; a suppression after a bounce takes the reader off",
		async () => {
			const issueId = await sentIssue();
			const kept = await reader();
			const keptDelivery = await delivery(issueId, kept, {
				providerId: "p-failed-1",
			});
			expect(await fire("failed", "p-failed-1")).toBe(true);
			expect(await fire("failed", "p-failed-1")).toBe(false);
			expect((await deliveryRow(keptDelivery))?.status).toBe("failed");
			expect((await readerRow(kept))?.status).toBe("active");
			const gone = await reader();
			await delivery(issueId, gone, { providerId: "p-suppressed" });
			await fire("failed", "p-suppressed", { readerStatus: "bounced" });
			expect((await readerRow(gone))?.status).toBe("bounced");
			const spam = await reader();
			await delivery(issueId, spam, { providerId: "p-suppressed-2" });
			await fire("failed", "p-suppressed-2", { readerStatus: "complained" });
			expect((await readerRow(spam))?.status).toBe("complained");
			expect((await issueStats(issueId)).stats.failed).toBe(3);
		}
	);

	integration("ignores an email this list did not send", async () => {
		expect(await fire("bounced", "p-unknown")).toBe(false);
		const issueId = await sentIssue();
		await delivery(issueId, await reader(), {
			providerId: "p-failed",
			status: "failed",
		});
		expect(await fire("complained", "p-failed")).toBe(false);
	});
});
