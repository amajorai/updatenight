/**
 * Rule A4, strictly: the public signup form never mails an address whose
 * row is unsubscribed, bounced or complained, whatever source put it on the
 * list, and its answer is the same as the answer for a new address. Such a
 * reader comes back only with proof of the address: the manage link of an
 * email they already have (readers.test.ts) or the verified account of the
 * address (members.test.ts).
 */
import { afterAll, beforeAll, beforeEach, describe, expect } from "bun:test";
import { SUBSCRIBER_SOURCES } from "@updatenight/types/newsletter";
import {
	address,
	clearTestDb,
	closeTestDb,
	ENV,
	integration,
	KeepingProvider,
	LaterWork,
	NOW,
	openTestDb,
	reader,
	readerRow,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const { subscribeReader } = await import("./readers.ts");

let provider = new KeepingProvider();
let later = new LaterWork();
const deps = () => ({ env: ENV, now: NOW, provider, later: later.take });

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(async () => {
	provider = new KeepingProvider();
	later = new LaterWork();
	await clearTestDb();
});

/** The fields of a row in each state, as the list stores them. */
const STATES = {
	unsubscribed: { status: "unsubscribed", unsubscribedAt: NOW },
	bounced: { status: "bounced", bouncedAt: NOW },
	complained: { status: "complained", complainedAt: NOW },
} as const;

/**
 * Types the address of a row in `state` into the form once for every
 * source a row can have, and checks that nothing was sent or changed.
 */
async function typeInEverySource(state: keyof typeof STATES): Promise<void> {
	for (const source of SUBSCRIBER_SOURCES) {
		const email = address();
		const id = await reader({ email, source, ...STATES[state] });
		const before = await readerRow(id);
		const answer = await subscribeReader(
			{ email: email.toUpperCase(), source: "home-rail" },
			deps()
		);
		await later.settle();
		expect(answer).toEqual({ ok: true, value: { ok: true } });
		expect(await readerRow(id)).toEqual(before);
	}
	expect(provider.messages).toHaveLength(0);
}

describe("the signup form and an address that left", () => {
	integration("mails no unsubscribed address, from any source", async () => {
		await typeInEverySource("unsubscribed");
	});

	integration("mails no bounced address, from any source", async () => {
		await typeInEverySource("bounced");
	});

	integration("mails no complained address, from any source", async () => {
		await typeInEverySource("complained");
	});

	integration(
		"answers every one of them with the body a new address gets",
		async () => {
			const fresh = await subscribeReader({ email: address() }, deps());
			await later.settle();
			// The new address is the one that got an email.
			expect(provider.messages).toHaveLength(1);
			for (const fields of Object.values(STATES)) {
				const email = address();
				await reader({ email, source: "substack", ...fields });
				const answer = await subscribeReader({ email }, deps());
				expect(JSON.stringify(answer)).toBe(JSON.stringify(fresh));
			}
			await later.settle();
			expect(provider.messages).toHaveLength(1);
		}
	);
});
