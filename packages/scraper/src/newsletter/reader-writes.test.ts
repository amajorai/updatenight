// Leaving the list, by the reader's own link and by an admin: a reader who
// never confirmed leaves a no behind that the form cannot undo.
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
import {
	clearTestDb,
	closeTestDb,
	DAY,
	ENV,
	integration,
	KeepingProvider,
	LaterWork,
	MINUTE,
	NewsletterSubscriber,
	NOW,
	openTestDb,
	reader,
	readerRow,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const { leaveList, removeReader } = await import("./reader-writes.ts");
const { subscribeReader } = await import("./readers.ts");

const APART_MS = 11 * MINUTE;
const UNKNOWN_ID = "f00000000000000000000009";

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

describe("an admin removes a reader", () => {
	integration(
		"keeps the no of a reader who never confirmed, for the address and its mailbox",
		async () => {
			const email = "wrote.in+shop@gmail.com";
			await subscribe(email, NOW);
			expect(provider.messages).toHaveLength(1);
			const row = await NewsletterSubscriber.findOne({ email }).lean<{
				_id: unknown;
			} | null>();
			const id = String(row?._id);

			expect(await removeReader(id, at(MINUTE))).toBe("removed");
			expect(await readerRow(id)).toMatchObject({
				status: "unsubscribed",
				unsubscribedAt: at(MINUTE),
				confirmRefusedAt: at(MINUTE),
			});
			// The next stranger who types the address in changes nothing, now
			// or after the window, under this spelling or another.
			await subscribe(email, at(APART_MS));
			await subscribe(email, at(31 * DAY));
			await subscribe("wrotein@gmail.com", at(2 * APART_MS));
			await subscribe("wrote.in+other@googlemail.com", at(3 * APART_MS));
			expect(provider.messages).toHaveLength(1);
			expect((await readerRow(id))?.status).toBe("unsubscribed");
			expect(await NewsletterSubscriber.countDocuments({})).toBe(1);
		}
	);

	integration(
		"removes a confirmed reader without a no, and the form mails them nothing",
		async () => {
			const email = "confirmed.reader@example.com";
			const id = await reader({ email });
			expect(await removeReader(id, at(MINUTE))).toBe("removed");
			const removed = await readerRow(id);
			expect(removed).toMatchObject({
				status: "unsubscribed",
				unsubscribedAt: at(MINUTE),
			});
			expect(removed?.confirmRefusedAt).toBeUndefined();
			// An address that left is never mailed by the form (rule A4); the
			// reader comes back by a link of an email they have, or an account.
			await subscribe(email, at(APART_MS));
			expect(provider.messages).toHaveLength(0);
			expect((await readerRow(id))?.status).toBe("unsubscribed");
		}
	);

	integration(
		"leaves a reader who gets nothing already, and says so",
		async () => {
			for (const status of ["unsubscribed", "bounced", "complained"]) {
				const id = await reader({ status });
				expect(await removeReader(id, at(MINUTE))).toBe("kept");
				const row = await readerRow(id);
				expect(row?.status).toBe(status);
				expect(row?.unsubscribedAt).toBeUndefined();
				expect(row?.confirmRefusedAt).toBeUndefined();
			}
			expect(await removeReader(UNKNOWN_ID, at(MINUTE))).toBe("missing");
		}
	);
});

describe("a leave that stops half-way", () => {
	integration(
		"has closed the mailbox already, and the next try finishes the row",
		async () => {
			const email = "half.way+1@gmail.com";
			await subscribe(email, NOW);
			const row = await NewsletterSubscriber.findOne({ email }).lean<{
				_id: unknown;
			} | null>();
			const id = String(row?._id);
			// The write to the reader row fails, as when the database drops.
			spyOn(NewsletterSubscriber, "updateOne").mockImplementationOnce(() => {
				throw new Error("The database went away");
			});
			await expect(leaveList(id, at(MINUTE))).rejects.toThrow(
				"The database went away"
			);
			expect((await readerRow(id))?.status).toBe("pending");
			// The no holds from here on, under every spelling.
			await subscribe(email, at(APART_MS));
			await subscribe("halfway+2@gmail.com", at(2 * APART_MS));
			expect(provider.messages).toHaveLength(1);

			expect(await leaveList(id, at(3 * APART_MS))).toBe("pending");
			expect(await readerRow(id)).toMatchObject({
				status: "unsubscribed",
				confirmRefusedAt: at(3 * APART_MS),
			});
		}
	);
});
