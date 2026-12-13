// The limits of confirmation-requests.ts hold per mailbox, not per spelling:
// "name+1@gmail.com", "name+2@gmail.com" and "n.ame@gmail.com" are three
// addresses to the list and one inbox to their owner. The addresses stay at
// gmail.com: the test is about Gmail's own dot and plus rules.
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import {
	CONFIRM_TOKEN_DAYS,
	signConfirmToken,
} from "@updatenight/db/newsletter-tokens";
import {
	ProviderAnswerLostError,
	ProviderUnavailableError,
} from "./provider.ts";
import {
	account,
	clearTestDb,
	closeTestDb,
	DAY,
	ENV,
	integration,
	KEYS,
	KeepingProvider,
	LaterWork,
	linkIn,
	MINUTE,
	NewsletterMailbox,
	NewsletterSubscriber,
	NOW,
	openTestDb,
	tokenOf,
} from "./readers.fixtures.ts";

// Loaded after the fixtures, which point the database at the test one.
const {
	confirmReader,
	subscribeReader,
	unsubscribeReader,
	updateReaderPreferences,
} = await import("./readers.ts");
const { updateMemberNewsletter } = await import("./members.ts");
const { CONFIRM_WINDOW_MS } = await import("./mailbox-limits.ts");

// Written out, not imported: the test must fail when somebody loosens them.
const MAX_PER_WINDOW = 3;
const WINDOW_MS = 30 * DAY;
const APART_MS = 11 * MINUTE;
const UNSUBSCRIBE_PAGE = "https://app.updatenight.com/newsletter/unsubscribe";
const CONFIRM_PAGE = "https://app.updatenight.com/newsletter/confirm";
const WEEKLY = { weekly: true, daily: false };

let provider = new KeepingProvider();
let later = new LaterWork();
const deps = (now = NOW) => ({ env: ENV, now, provider, later: later.take });
const at = (ms: number) => new Date(NOW.getTime() + ms);

let mailboxCount = 0;
/** The name of a Gmail mailbox no other test uses. */
function mailbox(): string {
	mailboxCount++;
	return `owner${mailboxCount}box`;
}
const tagged = (name: string, tag: number) => `${name}+${tag}@gmail.com`;
/** The same name with a dot in it: the same inbox at Gmail only. */
const dotted = (name: string, domain = "gmail.com") =>
	`${name.slice(0, 2)}.${name.slice(2)}@${domain}`;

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

/** The token of the confirm button of an email. */
function confirmToken(index: number): string {
	return tokenOf(linkIn(provider.messages[index]?.text ?? "", CONFIRM_PAGE));
}

const sentTo = () => provider.messages.map((message) => message.to);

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

describe("the cap on confirmation emails per mailbox", () => {
	integration(
		"four spellings of one mailbox get three emails, and the fourth makes no row",
		async () => {
			const name = mailbox();
			for (let tag = 1; tag <= 4; tag++) {
				await subscribe(tagged(name, tag), at((tag - 1) * APART_MS));
			}
			expect(sentTo()).toEqual([
				tagged(name, 1),
				tagged(name, 2),
				tagged(name, 3),
			]);
			expect(await rowOf(tagged(name, 4))).toBeNull();
			// The dotted spelling and the other name of Gmail are the same inbox.
			await subscribe(dotted(name), at(4 * APART_MS));
			await subscribe(`${name}@googlemail.com`, at(5 * APART_MS));
			await subscribe(`${name}@gmail.com`, at(WINDOW_MS - MINUTE));
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
			expect(await rowOf(dotted(name))).toBeNull();
			expect(await rowOf(`${name}@googlemail.com`)).toBeNull();
			// Thirty days after the first email one more may go, to the
			// address as it was typed.
			await subscribe(`${name}@googlemail.com`, at(WINDOW_MS + MINUTE));
			expect(sentTo().at(-1)).toBe(`${name}@googlemail.com`);
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW + 1);
		}
	);

	integration("another mailbox is not held up", async () => {
		const full = mailbox();
		for (let tag = 1; tag <= 4; tag++) {
			await subscribe(tagged(full, tag), at((tag - 1) * APART_MS));
		}
		expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
		const other = mailbox();
		// The same minute as the last email of the full mailbox.
		await subscribe(tagged(other, 1), at(3 * APART_MS));
		// A "+" is only cut inside one domain: the same name elsewhere is
		// another mailbox, and dots only fold at Gmail.
		await subscribe(`${full}@example.com`, at(3 * APART_MS));
		await subscribe(dotted(full, "example.com"), at(3 * APART_MS));
		expect(sentTo().slice(MAX_PER_WINDOW)).toEqual([
			tagged(other, 1),
			`${full}@example.com`,
			dotted(full, "example.com"),
		]);
	});

	integration(
		"sends one email in ten minutes to a mailbox, whatever the spelling",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			await subscribe(tagged(name, 2), at(MINUTE));
			await subscribe(dotted(name), at(2 * MINUTE));
			expect(sentTo()).toEqual([tagged(name, 1)]);
			// No email could go, so no row was made for the other spellings.
			expect(await rowOf(tagged(name, 2))).toBeNull();
			expect(await rowOf(dotted(name))).toBeNull();
			await subscribe(tagged(name, 2), at(APART_MS));
			expect(sentTo()).toEqual([tagged(name, 1), tagged(name, 2)]);
		}
	);

	integration("spellings asked for at once send one email", async () => {
		const name = mailbox();
		await Promise.all(
			[1, 2, 3, 4, 5].map((tag) =>
				subscribeReader({ email: tagged(name, tag) }, deps())
			)
		);
		await later.settle();
		expect(provider.messages).toHaveLength(1);
	});

	integration("an email that was not sent does not count", async () => {
		const name = mailbox();
		provider.fail = new ProviderUnavailableError("down");
		await subscribe(tagged(name, 1));
		provider.fail = null;
		// The place is free at once: no ten minutes to wait, and three to go.
		for (let tag = 2; tag <= 5; tag++) {
			await subscribe(tagged(name, tag), at((tag - 2) * APART_MS));
		}
		expect(sentTo()).toEqual([
			tagged(name, 2),
			tagged(name, 3),
			tagged(name, 4),
		]);
	});

	integration(
		"an email whose answer was lost counts for every spelling",
		async () => {
			const name = mailbox();
			provider.fail = new ProviderAnswerLostError("no answer");
			await subscribe(tagged(name, 1));
			provider.fail = null;
			// A minute later, another spelling: nothing is sent, no row is made.
			await subscribe(tagged(name, 2), at(MINUTE));
			expect(provider.messages).toHaveLength(0);
			expect(await rowOf(tagged(name, 2))).toBeNull();
			const boxes = await NewsletterMailbox.find({}).lean<
				{ sends?: Date[] }[]
			>();
			expect(boxes.map((box) => box.sends)).toEqual([[NOW]]);
			// The lost one is the first of the three of the window.
			for (let tag = 3; tag <= 6; tag++) {
				await subscribe(tagged(name, tag), at((tag - 2) * APART_MS));
			}
			expect(sentTo()).toEqual([tagged(name, 3), tagged(name, 4)]);
		}
	);

	integration(
		"holds for an account whose address is not verified too",
		async () => {
			const name = mailbox();
			for (let tag = 1; tag <= 3; tag++) {
				await subscribe(tagged(name, tag), at((tag - 1) * APART_MS));
			}
			const userId = await account({
				email: tagged(name, 9),
				emailVerified: false,
			});
			const asked = await updateMemberNewsletter(
				userId,
				WEEKLY,
				deps(at(3 * APART_MS))
			);
			await later.settle();
			expect(asked).toEqual({
				ok: true,
				value: { confirmationSent: true, preferences: null },
			});
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
			expect(await rowOf(tagged(name, 9))).toBeNull();
		}
	);
});

// Three subscribes by anybody fill the window of a mailbox. If the links
// ran out before the window does, its owner would have no working link and
// could get no new email for the rest of it.
describe("a full mailbox always holds a working link", () => {
	test("the window of the cap is as long as a link works", () => {
		expect(CONFIRM_WINDOW_MS).toBe(WINDOW_MS);
		expect(CONFIRM_WINDOW_MS).toBe(CONFIRM_TOKEN_DAYS * DAY);
	});

	integration(
		"an email of day 1 confirms on day 29, when no new email may go",
		async () => {
			const name = mailbox();
			for (let tag = 1; tag <= 3; tag++) {
				await subscribe(tagged(name, tag), at((tag - 1) * APART_MS));
			}
			// The email names the days its link works for.
			expect(provider.messages[0]?.text).toContain(
				"The link works for 30 days."
			);
			const day29 = at(28 * DAY);
			await subscribe(tagged(name, 1), day29);
			await subscribe(tagged(name, 4), day29);
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
			expect(await confirmReader(confirmToken(0), deps(day29))).toEqual({
				ok: true,
				value: { email: "o***@gmail.com" },
			});
			expect((await rowOf(tagged(name, 1)))?.status).toBe("active");
		}
	);

	integration(
		"each link works until the moment its email stops counting",
		async () => {
			const name = mailbox();
			for (let tag = 1; tag <= 3; tag++) {
				await subscribe(tagged(name, tag), at((tag - 1) * APART_MS));
			}
			// The last millisecond in which the first email still counts: the
			// mailbox is full and the link of that email still confirms.
			const lastMoment = at(WINDOW_MS - 1);
			await subscribe(tagged(name, 4), lastMoment);
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
			expect((await confirmReader(confirmToken(0), deps(lastMoment))).ok).toBe(
				true
			);
			// One second on the link is over, and a new email may go.
			const after = at(WINDOW_MS + 1000);
			expect(await confirmReader(confirmToken(0), deps(after))).toEqual({
				ok: false,
				reason: "expired",
			});
			await subscribe(tagged(name, 4), after);
			expect(sentTo().at(-1)).toBe(tagged(name, 4));
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW + 1);
		}
	);

	integration(
		"a no from the mailbox still ends the older links of the row",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			await unsubscribeReader(refusalToken(), deps(at(MINUTE)));
			expect(await confirmReader(confirmToken(0), deps(at(DAY)))).toEqual({
				ok: false,
				reason: "invalid",
			});
			expect((await rowOf(tagged(name, 1)))?.status).toBe("unsubscribed");
		}
	);
});

describe("a mailbox that said no from a confirmation email", () => {
	integration(
		"gets nothing more under any spelling, whoever subscribes it",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			expect(await unsubscribeReader(refusalToken(), deps(at(MINUTE)))).toEqual(
				{ ok: true, value: { unsubscribed: true } }
			);

			await subscribe(tagged(name, 2), at(APART_MS));
			await subscribe(dotted(name), at(2 * APART_MS));
			await subscribe(`${name}@googlemail.com`, at(3 * APART_MS));
			await subscribe(`${name}@gmail.com`, at(WINDOW_MS + DAY));
			expect(sentTo()).toEqual([tagged(name, 1)]);
			// A refused mailbox gets no new rows either.
			expect(await rowOf(tagged(name, 2))).toBeNull();
			expect(await rowOf(dotted(name))).toBeNull();
			expect(await NewsletterSubscriber.countDocuments({})).toBe(1);
		}
	);

	integration(
		"stops a spelling that was already waiting for its confirmation",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			await subscribe(tagged(name, 2), at(APART_MS));
			expect(provider.messages).toHaveLength(2);
			// The no comes from the second email; the first spelling is
			// still pending and must not get a third email.
			await unsubscribeReader(refusalToken(1), deps(at(APART_MS + MINUTE)));
			await subscribe(tagged(name, 1), at(2 * APART_MS));
			await subscribe(tagged(name, 1), at(3 * APART_MS));
			expect(provider.messages).toHaveLength(2);
		}
	);

	integration(
		"both cadences off on a pending reader closes the mailbox as well",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			const off = await updateReaderPreferences(
				refusalToken(),
				{ weekly: false, daily: false },
				deps(at(MINUTE))
			);
			expect(off.ok && off.value.status).toBe("unsubscribed");
			await subscribe(tagged(name, 2), at(APART_MS));
			expect(provider.messages).toHaveLength(1);
			expect(await rowOf(tagged(name, 2))).toBeNull();
		}
	);

	integration("comes back through the link that was mailed to it", async () => {
		const name = mailbox();
		await subscribe(tagged(name, 1));
		const token = refusalToken();
		await unsubscribeReader(token, deps(at(MINUTE)));
		await subscribe(tagged(name, 2), at(APART_MS));
		expect(provider.messages).toHaveLength(1);

		const back = await updateReaderPreferences(
			token,
			WEEKLY,
			deps(at(APART_MS + MINUTE))
		);
		expect(back.ok && back.value.status).toBe("active");
		// The owner said yes: the mailbox is one like any other again.
		await subscribe(tagged(name, 2), at(2 * APART_MS));
		expect(sentTo()).toEqual([tagged(name, 1), tagged(name, 2)]);
	});

	integration(
		"comes back when the owner confirms a spelling that was waiting",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			await subscribe(tagged(name, 2), at(APART_MS));
			await unsubscribeReader(refusalToken(1), deps(at(APART_MS + MINUTE)));
			const first = await rowOf(tagged(name, 1));
			const confirmed = await confirmReader(
				signConfirmToken(KEYS, { now: NOW, subscriberId: String(first?._id) }),
				deps(at(APART_MS + 2 * MINUTE))
			);
			expect(confirmed.ok).toBe(true);
			await subscribe(tagged(name, 3), at(2 * APART_MS));
			expect(sentTo().at(-1)).toBe(tagged(name, 3));
			expect(provider.messages).toHaveLength(MAX_PER_WINDOW);
		}
	);

	integration(
		"comes back for the verified account of one of its spellings",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			await unsubscribeReader(refusalToken(), deps(at(MINUTE)));
			// An account that did not prove the address changes nothing.
			const stranger = await account({
				email: tagged(name, 2),
				emailVerified: false,
			});
			await updateMemberNewsletter(stranger, WEEKLY, deps(at(APART_MS)));
			await later.settle();
			await subscribe(tagged(name, 3), at(APART_MS));
			expect(provider.messages).toHaveLength(1);

			const owner = await account({ email: tagged(name, 4) });
			const joined = await updateMemberNewsletter(
				owner,
				WEEKLY,
				deps(at(APART_MS))
			);
			expect(joined.ok && joined.value.preferences?.status).toBe("active");
			await subscribe(tagged(name, 3), at(2 * APART_MS));
			expect(sentTo()).toEqual([tagged(name, 1), tagged(name, 3)]);
		}
	);

	integration(
		"an active reader who leaves does not close the mailbox",
		async () => {
			const name = mailbox();
			await subscribe(tagged(name, 1));
			const token = refusalToken();
			const first = await rowOf(tagged(name, 1));
			await confirmReader(
				signConfirmToken(KEYS, { now: NOW, subscriberId: String(first?._id) }),
				deps(at(MINUTE))
			);
			await unsubscribeReader(token, deps(at(2 * MINUTE)));
			await subscribe(tagged(name, 2), at(APART_MS));
			expect(sentTo()).toEqual([tagged(name, 1), tagged(name, 2)]);
		}
	);
});
