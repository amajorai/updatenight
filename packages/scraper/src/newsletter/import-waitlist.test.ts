// The old "Get the digest" waitlist took any address from anyone, without a
// confirmation. Its import therefore never makes a reader: every new address
// is pending and gets one confirmation email. Every row here is made up.
import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import {
	importSubscribers,
	importWaitlist,
	SubscriberImportStoppedError,
} from "./import.ts";
import type { ImportRow } from "./import-rows.ts";
import { memoryImportStore } from "./import-store.fixtures.ts";

const NOW = new Date("2026-12-08T02:00:00.000Z");
const TYPED = new Date("2026-03-01T00:00:00.000Z");

const WAITLIST: ImportRow[] = [
	{ email: "new.one@example.com", disabled: false, createdAt: TYPED },
	{ email: " New.Two@Example.com ", disabled: false, sourceDetail: "home" },
	{ email: "left@example.org", disabled: false },
	{ email: "bounced@example.org", disabled: false },
	{ email: "complained@example.org", disabled: false },
	{ email: "reader@example.net", disabled: false },
	{ email: "new.one@example.com", disabled: false },
	{ email: "not an address", disabled: false },
];

function list() {
	return memoryImportStore([
		{ email: "left@example.org", source: "site", status: "unsubscribed" },
		{ email: "bounced@example.org", source: "site", status: "bounced" },
		{ email: "complained@example.org", source: "site", status: "complained" },
		{ email: "reader@example.net", source: "site", status: "active" },
	]);
}

const rows = () => Promise.resolve(WAITLIST);

/** The error a promise ends with. */
async function failureOf(work: () => Promise<unknown>): Promise<Error> {
	try {
		await work();
	} catch (error) {
		return error as Error;
	}
	throw new Error("it did not fail");
}

describe("the import of the old waitlist", () => {
	it("shows the counts in a dry run and writes nothing", async () => {
		const store = list();
		const dry = await importWaitlist({ dryRun: true, now: NOW, rows, store });
		expect(dry).toEqual({
			dryRun: true,
			mail: "confirm",
			total: 8,
			added: 2,
			existing: 5,
			unsubscribed: 0,
			invalid: 1,
			confirmationsQueued: 2,
		});
		expect(store.written).toEqual([]);
	});

	it("makes pending rows with one confirmation each, never an active row", async () => {
		const store = list();
		const run = await importWaitlist({ dryRun: false, now: NOW, rows, store });
		expect(run).toMatchObject({ added: 2, confirmationsQueued: 2 });
		expect(store.written).toEqual([
			{
				email: "new.one@example.com",
				status: "pending",
				weekly: true,
				daily: false,
				source: "waitlist",
				importConfirmQueuedAt: NOW,
				importedCreatedAt: TYPED,
			},
			{
				email: "new.two@example.com",
				status: "pending",
				weekly: true,
				daily: false,
				source: "waitlist",
				importConfirmQueuedAt: NOW,
				sourceDetail: "home",
			},
		]);
		expect(store.written.some((doc) => "confirmedAt" in doc)).toBe(false);
		// A second run finds them on the list and queues nobody again.
		const again = await importWaitlist({
			dryRun: false,
			now: NOW,
			rows,
			store,
		});
		expect(again).toMatchObject({ added: 0, confirmationsQueued: 0 });
		expect(store.written).toHaveLength(2);
	});

	it("stays pending when a caller asks for no email", async () => {
		const store = memoryImportStore();
		const run = await importSubscribers(WAITLIST.slice(0, 1), "waitlist", {
			dryRun: false,
			mail: "none",
			now: NOW,
			store,
		});
		expect(run).toMatchObject({ mail: "confirm", confirmationsQueued: 1 });
		expect(store.written[0]).toMatchObject({
			status: "pending",
			importConfirmQueuedAt: NOW,
		});
	});

	it("queues nobody who unsubscribed, bounced or complained on the list", async () => {
		const store = list();
		await importWaitlist({ dryRun: false, now: NOW, rows, store });
		for (const [email, status] of [
			["left@example.org", "unsubscribed"],
			["bounced@example.org", "bounced"],
			["complained@example.org", "complained"],
			["reader@example.net", "active"],
		]) {
			const kept = store.readers.filter((reader) => reader.email === email);
			expect(kept).toHaveLength(1);
			expect(kept[0]?.status).toBe(status as never);
			expect(kept[0]?.importConfirmQueuedAt).toBeUndefined();
		}
		expect(store.written.map((doc) => doc.email)).toEqual([
			"new.one@example.com",
			"new.two@example.com",
		]);
	});

	it("answers a failed read of the waitlist without the driver's words", async () => {
		const error = await failureOf(() =>
			importWaitlist({
				dryRun: false,
				rows: () =>
					Promise.reject(
						new Error('cursor failed at { email: "new.one@example.com" }')
					),
				store: list(),
			})
		);
		expect(error).toBeInstanceOf(SubscriberImportStoppedError);
		expect(error.message).toBe(
			"The import stopped at the database before the list was read. Nothing was written. Run it again"
		);
		expect(error.cause).toBeUndefined();
		expect(`${error.message} ${error.stack}`).not.toContain("new.one");
	});

	it("answers a store that throws in counts, with none surely written", async () => {
		const store = list();
		store.insertNew = () =>
			Promise.reject(
				new Error(
					'E11000 duplicate key error collection: newslettersubscribers index: email_1 dup key: { email: "new.one@example.com" }'
				)
			);
		const error = await failureOf(() =>
			importWaitlist({ dryRun: false, now: NOW, rows, store })
		);
		expect(error).toBeInstanceOf(SubscriberImportStoppedError);
		expect(error.message).toStartWith(
			"The import stopped at the database with 0 of 2 new readers surely written"
		);
		expect((error as SubscriberImportStoppedError).written).toBe(0);
		expect(error.cause).toBeUndefined();
		expect(`${error.message} ${error.stack}`).not.toContain("new.one");
	});
});
