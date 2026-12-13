import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	mock,
	spyOn,
} from "bun:test";
import type { ProviderEvent } from "./provider-event-body.ts";
import {
	clearTestDb,
	closeTestDb,
	delivery,
	deliveryRow,
	ENV,
	integration,
	NewsletterIssue,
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
afterEach(() => {
	mock.restore();
});

/** The same webhook call each time: useSend keeps the call id on every try. */
const tryOf = (
	kind: ProviderEvent["kind"],
	providerId: string,
	readerStatus: ProviderEvent["readerStatus"] = null
): Promise<boolean> =>
	applyProviderEvent(
		{
			eventId: `call_${providerId}`,
			kind,
			providerId,
			hard: true,
			readerStatus,
			recipients: [],
		},
		deps
	);

/** The next write of the issue numbers fails, as when the database drops. */
function issueCountFailsOnce(): void {
	spyOn(NewsletterIssue, "updateOne").mockImplementationOnce(() => {
		throw new Error("The database went away");
	});
}

const HALF_WAY: {
	kind: ProviderEvent["kind"];
	readerStatus: ProviderEvent["readerStatus"];
	title: string;
	want: string;
}[] = [
	{
		title: "a hard bounce",
		kind: "bounced",
		readerStatus: null,
		want: "bounced",
	},
	{
		title: "a spam report",
		kind: "complained",
		readerStatus: null,
		want: "complained",
	},
	{
		title: "a suppression after a bounce",
		kind: "failed",
		readerStatus: "bounced",
		want: "bounced",
	},
	{
		title: "a suppression after a spam report",
		kind: "failed",
		readerStatus: "complained",
		want: "complained",
	},
];

describe("a webhook try that stops half-way", () => {
	for (const { title, kind, readerStatus, want } of HALF_WAY) {
		integration(
			`${title} still takes the reader off the list on the next try`,
			async () => {
				const issueId = await sentIssue();
				const id = await reader();
				const providerId = `p-half-${kind}-${readerStatus ?? "none"}`;
				await delivery(issueId, id, { providerId });
				issueCountFailsOnce();
				// The route answers 500 to this try, so useSend sends it again.
				await expect(tryOf(kind, providerId, readerStatus)).rejects.toThrow(
					"The database went away"
				);
				await tryOf(kind, providerId, readerStatus);
				expect((await readerRow(id))?.status).toBe(want);
			}
		);
	}

	integration(
		"an event for an email in another state marks nobody",
		async () => {
			const issueId = await sentIssue();
			// The email bounced before; a late suppression that names a spam
			// report must not turn that reader into one who complained.
			const bounced = await reader({ status: "bounced", bouncedAt: NOW });
			const bouncedDelivery = await delivery(issueId, bounced, {
				providerId: "p-was-bounced",
				status: "bounced",
			});
			expect(await tryOf("failed", "p-was-bounced", "complained")).toBe(false);
			expect((await readerRow(bounced))?.status).toBe("bounced");
			expect((await deliveryRow(bouncedDelivery))?.status).toBe("bounced");
			// A bounce for an email the reader already reported changes nothing.
			const reported = await reader({ status: "complained" });
			await delivery(issueId, reported, {
				providerId: "p-was-reported",
				status: "complained",
			});
			expect(await tryOf("bounced", "p-was-reported")).toBe(false);
			expect((await readerRow(reported))?.status).toBe("complained");
		}
	);
});
