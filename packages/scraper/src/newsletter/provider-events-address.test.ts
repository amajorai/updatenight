// A provider event whose email id matches no delivery and no confirmation
// email finds the reader by its recipient address (provider-events.ts).
import { afterAll, beforeAll, beforeEach, describe, expect } from "bun:test";
import type { ProviderEvent } from "./provider-event-body.ts";
import {
	clearTestDb,
	closeTestDb,
	delivery,
	deliveryRow,
	integration,
	NOW,
	openTestDb,
	reader,
	readerRow,
	sentIssue,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const { applyProviderEvent } = await import("./provider-events.ts");

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(clearTestDb);

let eventCount = 0;
/** An event of an email id no row has, sent to `to`. */
function fireTo(
	kind: ProviderEvent["kind"],
	to: string,
	extra: Partial<ProviderEvent> = {}
): Promise<boolean> {
	eventCount += 1;
	return applyProviderEvent(
		{
			eventId: `address_${eventCount}`,
			kind,
			providerId: `unknown-${eventCount}`,
			hard: true,
			readerStatus: null,
			recipients: [to],
			...extra,
		},
		{ now: NOW }
	);
}

async function emailOf(readerId: string): Promise<string> {
	return String((await readerRow(readerId))?.email);
}

describe("provider events by address", () => {
	integration(
		"a bounce of a delivery marked sent without the provider's id marks its reader",
		async () => {
			const issueId = await sentIssue();
			const readerId = await reader();
			// Handed over again after a lost answer: the provider said it had
			// the email already (invalid_idempotent_request), so no id was kept.
			const deliveryId = await delivery(issueId, readerId, {
				providerId: undefined,
			});
			expect(await fireTo("bounced", await emailOf(readerId))).toBe(true);
			expect(await readerRow(readerId)).toMatchObject({
				status: "bounced",
				bouncedAt: NOW,
			});
			expect((await deliveryRow(deliveryId))?.status).toBe("sent");
		}
	);

	integration(
		"a spam report of a test email marks the test reader row",
		async () => {
			// A test email has no delivery row; its reader row gets nothing.
			const readerId = await reader({
				status: "unsubscribed",
				weekly: false,
				source: "admin",
				sourceDetail: "test-email",
			});
			expect(await fireTo("complained", await emailOf(readerId))).toBe(true);
			expect((await readerRow(readerId))?.status).toBe("complained");
		}
	);

	integration("a suppression marks the reader bounced", async () => {
		const readerId = await reader();
		expect(
			await fireTo("failed", await emailOf(readerId), {
				readerStatus: "bounced",
			})
		).toBe(true);
		expect((await readerRow(readerId))?.status).toBe("bounced");
	});

	integration(
		"a soft bounce, a delivery and a plain failure change nobody",
		async () => {
			const readerId = await reader();
			const email = await emailOf(readerId);
			expect(await fireTo("bounced", email, { hard: false })).toBe(false);
			expect(await fireTo("delivered", email)).toBe(false);
			expect(await fireTo("failed", email)).toBe(false);
			expect((await readerRow(readerId))?.status).toBe("active");
		}
	);

	integration("an address nobody has changes nothing", async () => {
		expect(await fireTo("bounced", "nobody@example.com")).toBe(false);
		expect(
			await applyProviderEvent(
				{
					eventId: "no-recipients",
					kind: "bounced",
					providerId: "unknown-none",
					hard: true,
					readerStatus: null,
					recipients: [],
				},
				{ now: NOW }
			)
		).toBe(false);
	});

	integration(
		"an email id that matches a delivery decides, not the address",
		async () => {
			const issueId = await sentIssue();
			const owner = await reader();
			const other = await reader();
			await delivery(issueId, owner, { providerId: "p-known" });
			expect(
				await fireTo("bounced", await emailOf(other), {
					providerId: "p-known",
				})
			).toBe(true);
			expect((await readerRow(owner))?.status).toBe("bounced");
			expect((await readerRow(other))?.status).toBe("active");
		}
	);
});
