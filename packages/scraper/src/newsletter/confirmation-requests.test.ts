import { afterAll, beforeAll, beforeEach, describe, expect } from "bun:test";
import {
	ProviderAnswerLostError,
	ProviderRejectError,
	ProviderUnavailableError,
} from "./provider.ts";
import { UseSendNewsletterProvider } from "./provider-usesend.ts";
import {
	address,
	clearTestDb,
	closeTestDb,
	DAY,
	ENV,
	integration,
	KeepingProvider,
	LaterWork,
	linkIn,
	MINUTE,
	NewsletterMailbox,
	NewsletterSubscriber,
	NOW,
	openTestDb,
	reader,
	readerRow,
	tokenOf,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const { subscribeReader, unsubscribeReader, updateReaderPreferences } =
	await import("./readers.ts");

// Written out, not imported: the test must fail when somebody loosens them.
const MAX_PER_WINDOW = 3;
const WINDOW_MS = 30 * DAY;
const REPEAT_MS = 10 * MINUTE;
const APART_MS = 11 * MINUTE;
const SECOND = 1000;
const UNSUBSCRIBE_PAGE = "https://app.updatenight.com/newsletter/unsubscribe";

let provider = new KeepingProvider();
let later = new LaterWork();
const deps = (now = NOW) => ({ env: ENV, now, provider, later: later.take });
const at = (ms: number) => new Date(NOW.getTime() + ms);

/** One subscribe of the form, with the email that follows the answer. */
async function subscribe(email: string, now = NOW): Promise<void> {
	expect(await subscribeReader({ email }, deps(now))).toEqual({
		ok: true,
		value: { ok: true },
	});
	await later.settle();
}

/** The manage link of the "never send to this address" line of an email. */
function refusalToken(index = 0): string {
	return tokenOf(
		linkIn(provider.messages[index]?.text ?? "", UNSUBSCRIBE_PAGE)
	);
}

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

describe("the cap on confirmation emails per address", () => {
	integration("sends at most one in ten minutes", async () => {
		const email = address();
		await subscribe(email);
		await subscribe(email, at(MINUTE));
		expect(provider.messages).toHaveLength(1);
		await subscribe(email, at(REPEAT_MS + MINUTE));
		expect(provider.messages).toHaveLength(2);
		// The limit is per address: other addresses are not held up by it.
		await Promise.all(
			Array.from({ length: 5 }, () =>
				subscribeReader({ email: address() }, deps())
			)
		);
		await later.settle();
		expect(provider.messages).toHaveLength(7);
	});

	integration(
		"sends three in thirty days, however often the form is used",
		async () => {
			const email = address();
			for (let ask = 0; ask < 6; ask++) {
				await subscribe(email, at(ask * APART_MS));
			}
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
			// Still closed on the last day of the thirty.
			await subscribe(email, at(WINDOW_MS - MINUTE));
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
			// The first email is thirty days old now: one more may go.
			await subscribe(email, at(WINDOW_MS + SECOND));
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW + 1);
			// The window moves with the emails: ten minutes on, the second
			// one (sent eleven minutes after the first) is still in it.
			await subscribe(email, at(WINDOW_MS + REPEAT_MS + 2 * SECOND));
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW + 1);
			expect((await rowOf(email))?.confirmSends).toHaveLength(MAX_PER_WINDOW);
			// One minute later that second email has left the window as well.
			await subscribe(email, at(WINDOW_MS + APART_MS + SECOND));
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW + 2);
		}
	);

	integration(
		"sends nothing to an address that left, however often it is typed in",
		async () => {
			const email = address();
			const id = await reader({ email, status: "unsubscribed" });
			for (let ask = 0; ask < 5; ask++) {
				await subscribe(email, at(ask * APART_MS));
			}
			expect(provider.messages).toHaveLength(0);
			expect((await readerRow(id))?.status).toBe("unsubscribed");
		}
	);

	integration("two requests at once send one email", async () => {
		const email = address();
		await subscribe(email);
		const next = at(APART_MS);
		await Promise.all([
			subscribeReader({ email }, deps(next)),
			subscribeReader({ email }, deps(next)),
			subscribeReader({ email }, deps(next)),
		]);
		await later.settle();
		expect(provider.messages).toHaveLength(2);
		expect((await rowOf(email))?.confirmSends).toHaveLength(2);
	});

	integration("an email that was not sent does not count", async () => {
		const email = address();
		provider.fail = new ProviderUnavailableError("down");
		await subscribe(email);
		expect((await rowOf(email))?.confirmSends).toEqual([]);
		expect((await rowOf(email))?.confirmSentAt).toBeUndefined();
		provider.fail = null;
		for (let ask = 0; ask < 4; ask++) {
			await subscribe(email, at(ask * APART_MS));
		}
		expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
	});

	integration(
		"an address the provider refuses keeps its place, so it is not tried at once",
		async () => {
			const email = address();
			provider.fail = new ProviderRejectError("refused");
			await subscribe(email);
			const row = await rowOf(email);
			expect(row?.confirmSentAt).toEqual(NOW);
			expect(row?.confirmSends).toEqual([NOW]);
		}
	);

	integration(
		"a dropped connection is tried once more, and the email counts once",
		async () => {
			const email = address();
			provider.failNext = new ProviderUnavailableError("dropped");
			await subscribe(email);
			expect(provider.messages).toHaveLength(1);
			const row = await rowOf(email);
			expect(row?.confirmSends).toEqual([NOW]);
			expect(row?.confirmProviderIds).toEqual(["kept-1"]);
		}
	);

	integration("an email whose answer was lost counts as sent", async () => {
		const email = address();
		provider.fail = new ProviderAnswerLostError("no answer");
		await subscribe(email);
		provider.fail = null;
		// The provider may have taken it: a minute later nothing is sent.
		await subscribe(email, at(MINUTE));
		expect(provider.messages).toHaveLength(0);
		// The window holds that one send, on the row and on the mailbox.
		const row = await rowOf(email);
		expect(row?.confirmSentAt).toEqual(NOW);
		expect(row?.confirmSends).toEqual([NOW]);
		const boxes = await NewsletterMailbox.find({}).lean<{ sends?: Date[] }[]>();
		expect(boxes.map((box) => box.sends)).toEqual([[NOW]]);
		// It is one of the three of the window: two more may go.
		for (let ask = 1; ask <= 4; ask++) {
			await subscribe(email, at(ask * APART_MS));
		}
		expect(provider.messages).toHaveLength(MAX_PER_WINDOW - 1);
	});

	integration(
		"counts an email a silent useSend took, not one a useSend that is gone never got",
		async () => {
			// The real provider, with a transport that takes the mail and
			// never answers, then with one whose network call fails.
			const keys: string[] = [];
			const silent = new UseSendNewsletterProvider({
				apiKey: "us_test_key",
				post: (_url, init) => {
					keys.push(init.headers["Idempotency-Key"] ?? "");
					return new Promise<never>(() => undefined);
				},
				timeoutMs: 300,
			});
			const taken = address();
			await subscribeReader({ email: taken }, { ...deps(), provider: silent });
			await later.settle();
			// Asked twice for one email: the key is the same.
			expect(keys).toHaveLength(2);
			expect(new Set(keys).size).toBe(1);
			expect((await rowOf(taken))?.confirmSends).toEqual([NOW]);
			// A minute later the provider works again: nothing more is sent.
			await subscribe(taken, at(MINUTE));
			expect(provider.messages).toHaveLength(0);

			// The call fails before it reaches useSend: the mail never left, and
			// the place is free at once.
			const gone = new UseSendNewsletterProvider({
				apiKey: "us_test_key",
				post: () => Promise.reject(new Error("fetch failed")),
			});
			const unsent = address();
			await subscribeReader({ email: unsent }, { ...deps(), provider: gone });
			await later.settle();
			expect((await rowOf(unsent))?.confirmSends).toEqual([]);
			await subscribe(unsent, at(MINUTE));
			expect(provider.messages.map((message) => message.to)).toEqual([unsent]);
		},
		20_000
	);
});

describe("an address that said no from the confirmation email", () => {
	integration(
		"gets no more confirmation emails, whoever subscribes it",
		async () => {
			const email = address();
			await subscribe(email);
			expect(provider.messages).toHaveLength(1);
			const token = refusalToken();
			expect(await unsubscribeReader(token, deps(at(MINUTE)))).toEqual({
				ok: true,
				value: { unsubscribed: true },
			});
			const refused = await rowOf(email);
			expect(refused?.status).toBe("unsubscribed");
			expect(refused?.confirmRefusedAt).toEqual(at(MINUTE));

			// Somebody else types the address in again, the same day and later.
			await subscribe(email, at(APART_MS));
			await subscribe(email, at(2 * APART_MS));
			await subscribe(email, at(WINDOW_MS + DAY));
			expect(provider.messages).toHaveLength(1);
			expect((await rowOf(email))?.status).toBe("unsubscribed");
		}
	);

	integration(
		"comes back only through the link that was mailed to it",
		async () => {
			const email = address();
			await subscribe(email);
			const token = refusalToken();
			await unsubscribeReader(token, deps(at(MINUTE)));
			const back = await updateReaderPreferences(
				token,
				{ weekly: true, daily: false },
				deps(at(2 * MINUTE))
			);
			expect(back.ok && back.value).toMatchObject({
				status: "active",
				weekly: true,
			});
			expect((await rowOf(email))?.confirmRefusedAt).toBeUndefined();
			// From here it is a reader like any other: leaving keeps them out
			// of the form too, which never mails an address that left.
			await unsubscribeReader(token, deps(at(3 * MINUTE)));
			expect((await rowOf(email))?.confirmRefusedAt).toBeUndefined();
			await subscribe(email, at(APART_MS));
			expect(provider.messages).toHaveLength(1);
			expect((await rowOf(email))?.status).toBe("unsubscribed");
		}
	);

	integration(
		"both cadences off on a pending reader counts as a no too",
		async () => {
			const email = address();
			await subscribe(email);
			const off = await updateReaderPreferences(
				refusalToken(),
				{ weekly: false, daily: false },
				deps(at(MINUTE))
			);
			expect(off.ok && off.value.status).toBe("unsubscribed");
			await subscribe(email, at(APART_MS));
			expect(provider.messages).toHaveLength(1);
			expect((await rowOf(email))?.status).toBe("unsubscribed");
		}
	);
});
