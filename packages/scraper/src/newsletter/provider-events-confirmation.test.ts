// The provider's events of a confirmation email. It has no delivery row, so
// the reader is found by the provider's id of the email, and a spam report
// is a no for the whole mailbox, whatever email it was pressed on.
// The addresses stay at gmail.com and googlemail.com: one mailbox under
// several spellings exists only by Gmail's own dot and plus rules.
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
	account,
	clearTestDb,
	closeTestDb,
	DAY,
	delivery,
	deliveryRow,
	ENV,
	integration,
	KeepingProvider,
	LaterWork,
	MINUTE,
	NewsletterSubscriber,
	NOW,
	openTestDb,
	reader,
	sentIssue,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const { applyProviderEvent } = await import("./provider-events.ts");
const { subscribeReader } = await import("./readers.ts");
const { updateMemberNewsletter } = await import("./members.ts");

const APART_MS = 11 * MINUTE;

let provider = new KeepingProvider();
let later = new LaterWork();
const at = (ms: number) => new Date(NOW.getTime() + ms);

/** Somebody types the address into the form of the site. */
async function subscribe(email: string, now: Date): Promise<void> {
	await subscribeReader(
		{ email },
		{ env: ENV, now, provider, later: later.take }
	);
	await later.settle();
}

/** The same webhook call each time: useSend keeps the call id on every try. */
const report = (
	kind: ProviderEvent["kind"],
	providerId: string,
	extra: Partial<ProviderEvent> = {}
): Promise<boolean> =>
	applyProviderEvent(
		{
			eventId: `call_${kind}_${providerId}`,
			kind,
			providerId,
			hard: true,
			readerStatus: null,
			recipients: [],
			...extra,
		},
		{ now: at(MINUTE) }
	);

async function rowOf(email: string) {
	return await NewsletterSubscriber.findOne({ email }).lean<Record<
		string,
		unknown
	> | null>();
}

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(async () => {
	provider = new KeepingProvider();
	later = new LaterWork();
	await clearTestDb();
});
afterEach(() => {
	mock.restore();
});

describe("a spam report on a confirmation email", () => {
	integration(
		"takes the reader off for good and closes the mailbox for every spelling",
		async () => {
			const email = "pressed.spam+1@gmail.com";
			await subscribe(email, NOW);
			// The KeepingProvider's id of the first email it took.
			expect(await report("complained", "kept-1")).toBe(true);
			expect(await rowOf(email)).toMatchObject({
				status: "complained",
				complainedAt: at(MINUTE),
			});
			// The event again changes nothing and is not an error.
			expect(await report("complained", "kept-1")).toBe(false);

			// Nobody brings the mailbox back from the form, under this spelling
			// or another, now or after the window.
			await subscribe(email, at(APART_MS));
			await subscribe("pressedspam+2@gmail.com", at(2 * APART_MS));
			await subscribe("p.ressedspam@googlemail.com", at(31 * DAY));
			expect(provider.messages).toHaveLength(1);
			expect(await NewsletterSubscriber.countDocuments({})).toBe(1);
		}
	);

	integration(
		"is found for each of the emails the reader was sent, not only the last",
		async () => {
			const email = "asked.twice@example.com";
			await subscribe(email, NOW);
			await subscribe(email, at(APART_MS));
			expect(provider.messages).toHaveLength(2);
			expect(await report("complained", "kept-1")).toBe(true);
			expect((await rowOf(email))?.status).toBe("complained");
		}
	);

	integration(
		"closes the mailbox first, so a try that stops half-way is finished by the next",
		async () => {
			const email = "half.way+spam@gmail.com";
			await subscribe(email, NOW);
			// The write to the reader row fails, as when the database drops.
			spyOn(NewsletterSubscriber, "updateOne").mockImplementationOnce(() => {
				throw new Error("The database went away");
			});
			await expect(report("complained", "kept-1")).rejects.toThrow(
				"The database went away"
			);
			expect((await rowOf(email))?.status).toBe("pending");
			await subscribe("halfway+other@gmail.com", at(APART_MS));
			expect(provider.messages).toHaveLength(1);
			// useSend sends the same call again.
			expect(await report("complained", "kept-1")).toBe(true);
			expect((await rowOf(email))?.status).toBe("complained");
		}
	);
});

describe("a spam report that comes again", () => {
	/** A call without an id: nothing remembers that it was applied before. */
	const reportWithoutId = (providerId: string, now: Date): Promise<boolean> =>
		applyProviderEvent(
			{
				eventId: null,
				kind: "complained",
				providerId,
				hard: true,
				readerStatus: null,
				recipients: [],
			},
			{ now }
		);

	integration(
		"does not close a mailbox its owner opened again in between",
		async () => {
			const pressed = "came.again+1@gmail.com";
			await subscribe(pressed, NOW);
			expect(await reportWithoutId("kept-1", at(MINUTE))).toBe(true);
			await subscribe("cameagain+2@gmail.com", at(APART_MS));
			expect(provider.messages).toHaveLength(1);

			// The owner says yes with the verified account of the address.
			const owner = await account({ email: "cameagain@gmail.com" });
			const joined = await updateMemberNewsletter(
				owner,
				{ weekly: true, daily: false },
				{ env: ENV, now: at(2 * APART_MS), provider, later: later.take }
			);
			expect(joined.ok && joined.value.preferences?.status).toBe("active");

			// The provider sends the old report once more.
			expect(await reportWithoutId("kept-1", at(3 * APART_MS))).toBe(false);
			expect(await rowOf(pressed)).toMatchObject({
				status: "complained",
				complainedAt: at(MINUTE),
			});
			// The mailbox is still open: another spelling is asked to confirm.
			await subscribe("cameagain+3@gmail.com", at(4 * APART_MS));
			expect(provider.messages.map((message) => message.to)).toEqual([
				pressed,
				"cameagain+3@gmail.com",
			]);
		}
	);

	integration(
		"still closes the mailbox the first time, on an issue as well",
		async () => {
			const id = await reader({ email: "first.time+news@gmail.com" });
			await delivery(await sentIssue(), id, { providerId: "p-first-time" });
			expect(await reportWithoutId("p-first-time", at(MINUTE))).toBe(true);
			expect(await reportWithoutId("p-first-time", at(2 * MINUTE))).toBe(false);
			await subscribe("firsttime@gmail.com", at(APART_MS));
			expect(provider.messages).toHaveLength(0);
		}
	);
});

describe("a bounce of a confirmation email", () => {
	integration(
		"a permanent one takes the address off, a temporary one changes nothing",
		async () => {
			const soft = "soft.bounce@example.com";
			await subscribe(soft, NOW);
			expect(await report("bounced", "kept-1", { hard: false })).toBe(false);
			expect((await rowOf(soft))?.status).toBe("pending");

			const hard = "no.such.inbox@example.com";
			await subscribe(hard, NOW);
			expect(await report("bounced", "kept-2")).toBe(true);
			expect(await rowOf(hard)).toMatchObject({
				status: "bounced",
				bouncedAt: at(MINUTE),
			});
			// The form leaves a bounced address alone.
			await subscribe(hard, at(APART_MS));
			expect(provider.messages).toHaveLength(2);
			expect((await rowOf(hard))?.status).toBe("bounced");
		}
	);

	integration(
		"a suppression by the provider says what the reader becomes",
		async () => {
			const bounced = "suppressed.bounce@example.com";
			const reported = "suppressed.report@example.com";
			const manual = "suppressed.by.hand@example.com";
			await subscribe(bounced, NOW);
			await subscribe(reported, NOW);
			await subscribe(manual, NOW);
			expect(
				await report("failed", "kept-1", { readerStatus: "bounced" })
			).toBe(true);
			expect(
				await report("failed", "kept-2", { readerStatus: "complained" })
			).toBe(true);
			expect(await report("failed", "kept-3")).toBe(false);
			expect((await rowOf(bounced))?.status).toBe("bounced");
			expect((await rowOf(reported))?.status).toBe("complained");
			expect((await rowOf(manual))?.status).toBe("pending");
		}
	);

	integration(
		"ignores a delivered event and an id no reader was sent",
		async () => {
			const email = "arrived@example.com";
			await subscribe(email, NOW);
			expect(await report("delivered", "kept-1")).toBe(false);
			expect(await report("complained", "kept-9")).toBe(false);
			expect((await rowOf(email))?.status).toBe("pending");
		}
	);
});

describe("a spam report on an issue", () => {
	integration(
		"closes the mailbox too: no spelling of it is asked to confirm again",
		async () => {
			const id = await reader({ email: "old.reader+news@gmail.com" });
			const deliveryId = await delivery(await sentIssue(), id, {
				providerId: "p-issue-spam",
			});
			expect(await report("complained", "p-issue-spam")).toBe(true);
			expect((await deliveryRow(deliveryId))?.status).toBe("complained");
			await subscribe("oldreader@gmail.com", at(APART_MS));
			await subscribe("old.reader+again@googlemail.com", at(2 * APART_MS));
			expect(provider.messages).toHaveLength(0);
			expect(await NewsletterSubscriber.countDocuments({})).toBe(1);
		}
	);
});
