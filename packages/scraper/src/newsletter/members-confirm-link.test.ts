import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	mock,
} from "bun:test";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import { signConfirmToken } from "@updatenight/db/newsletter-tokens";
import { CONFIRM_SUBJECT } from "./confirm-email.ts";
import {
	account,
	address,
	clearTestDb,
	closeTestDb,
	ENV,
	integration,
	KEYS,
	KeepingProvider,
	LaterWork,
	linkIn,
	MINUTE,
	NOW,
	openTestDb,
	reader,
	readerRow,
	tokenOf,
	User,
} from "./readers.fixtures.ts";

// The confirmation link as proof of the mailbox: opened by a signed-in
// member whose account has the address of the link, it links the reader to
// that account, and to no other. Bun runs each test file on its own
// (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

// Loaded after the fixtures, which point the database at the test one.
const { linkConfirmedReader, memberNewsletter, updateMemberNewsletter } =
	await import("./members.ts");
const { confirmReader, subscribeReader } = await import("./readers.ts");

let provider = new KeepingProvider();
let later = new LaterWork();
const deps = (now = NOW) => ({ env: ENV, now, provider, later: later.take });

beforeAll(openTestDb, 30_000);
afterAll(closeTestDb);
beforeEach(async () => {
	provider = new KeepingProvider();
	later = new LaterWork();
	await clearTestDb();
});

const ON = { weekly: true, daily: false };
const CONFIRM_PAGE = "https://app.updatenight.com/newsletter/confirm";

const confirmToken = (subscriberId: string) =>
	signConfirmToken(KEYS, { now: NOW, subscriberId });

/** The account a row is linked to, or null. */
async function ownerOf(rowId: string): Promise<string | null> {
	const row = await readerRow(rowId);
	return row?.userId ? String(row.userId) : null;
}

/** The token of the confirmation link in the last email that went out. */
function lastConfirmToken(): string {
	const text = provider.messages.at(-1)?.text ?? "";
	return tokenOf(linkIn(text, CONFIRM_PAGE));
}

describe("a confirmation link opened by a signed-in member", () => {
	integration(
		"links the reader to the unverified account of its address",
		async () => {
			const email = address();
			const userId = await account({ email, emailVerified: false });
			expect(await updateMemberNewsletter(userId, ON, deps())).toEqual({
				ok: true,
				value: { confirmationSent: true, preferences: null },
			});
			await later.settle();
			expect(provider.messages).toHaveLength(1);
			expect(provider.messages[0]?.subject).toBe(CONFIRM_SUBJECT);
			const token = lastConfirmToken();

			const confirmed = await confirmReader(token, deps());
			expect(confirmed.ok).toBe(true);
			// Confirmed, and still not the member's: nothing was linked yet.
			expect((await memberNewsletter(userId, deps()))?.preferences).toBeNull();

			await linkConfirmedReader(token, userId, deps());
			const shown = await memberNewsletter(userId, deps());
			expect(shown?.preferences).toMatchObject({
				status: "active",
				weekly: true,
			});
			// The account itself is not verified by this.
			const user = await User.findById(userId).lean<{
				emailVerified: boolean;
			} | null>();
			expect(user?.emailVerified).toBe(false);
			// Opening the link once more changes nothing.
			await linkConfirmedReader(token, userId, deps());
			expect(await memberNewsletter(userId, deps())).toEqual(shown);
		}
	);

	integration(
		"sends an active reader no account holds a new link, which links it",
		async () => {
			const email = address();
			const rowId = await reader({ email });
			const userId = await account({ email, emailVerified: false });
			expect(await updateMemberNewsletter(userId, ON, deps())).toEqual({
				ok: true,
				value: { confirmationSent: true, preferences: null },
			});
			await later.settle();
			expect(provider.messages).toHaveLength(1);
			expect(provider.messages[0]?.to).toBe(email);
			expect(provider.messages[0]?.text).toContain(
				"Your subscription stays as it is."
			);
			// The reader stays a reader while the link is unopened.
			expect((await readerRow(rowId))?.status).toBe("active");
			expect(await ownerOf(rowId)).toBeNull();

			const token = lastConfirmToken();
			expect((await confirmReader(token, deps())).ok).toBe(true);
			await linkConfirmedReader(token, userId, deps());
			expect(await ownerOf(rowId)).toBe(userId);
			expect((await readerRow(rowId))?.status).toBe("active");

			// Linked now: asking again a while later mails nothing.
			const soon = deps(new Date(NOW.getTime() + 60 * MINUTE));
			await updateMemberNewsletter(userId, ON, soon);
			await later.settle();
			expect(provider.messages).toHaveLength(1);
		}
	);

	integration(
		"mails an active reader only for an account, never for the form",
		async () => {
			const email = address();
			const rowId = await reader({ email });
			await subscribeReader({ email }, deps());
			await later.settle();
			expect(provider.messages).toHaveLength(0);
			// An account asks no more often than the form may for a new
			// address: the second request inside the pause sends nothing.
			const userId = await account({ email, emailVerified: false });
			await updateMemberNewsletter(userId, ON, deps());
			await later.settle();
			await updateMemberNewsletter(userId, ON, deps());
			await later.settle();
			expect(provider.messages).toHaveLength(1);
			expect(await ownerOf(rowId)).toBeNull();
		}
	);

	integration("links nothing to an account with another address", async () => {
		const rowId = await reader();
		const before = await readerRow(rowId);
		for (const emailVerified of [false, true]) {
			const other = await account({ emailVerified });
			await linkConfirmedReader(confirmToken(rowId), other, deps());
			expect(await readerRow(rowId)).toEqual(before);
			expect((await memberNewsletter(other, deps()))?.preferences).toBeNull();
		}
	});

	integration("never replaces the account a reader is linked to", async () => {
		const email = address();
		const owner = await account();
		const rowId = await reader({ email, userId: owner });
		const before = await readerRow(rowId);
		// The account was made with the address after its owner changed
		// theirs: the link still proves the mailbox, and the row stays put.
		const userId = await account({ email, emailVerified: false });
		await linkConfirmedReader(confirmToken(rowId), userId, deps());
		expect(await readerRow(rowId)).toEqual(before);
		expect(await ownerOf(rowId)).toBe(owner);
		expect((await memberNewsletter(userId, deps()))?.preferences).toBeNull();
	});

	integration("links no second reader to an account that has one", async () => {
		const email = address();
		const userId = await account({ email, emailVerified: false });
		const own = await reader({ userId });
		const rowId = await reader({ email });
		await linkConfirmedReader(confirmToken(rowId), userId, deps());
		expect(await ownerOf(rowId)).toBeNull();
		expect(await ownerOf(own)).toBe(userId);
	});

	integration(
		"links nothing for a link that did not confirm, or for no account",
		async () => {
			const email = address();
			const userId = await account({ email, emailVerified: false });
			const rowId = await reader({
				email,
				status: "pending",
				confirmSentAt: NOW,
			});
			// A valid link that was never confirmed: the reader is pending.
			await linkConfirmedReader(confirmToken(rowId), userId, deps());
			expect(await ownerOf(rowId)).toBeNull();
			expect((await readerRow(rowId))?.status).toBe("pending");

			expect((await confirmReader(confirmToken(rowId), deps())).ok).toBe(true);
			for (const token of ["", "not-a-token", 42, null]) {
				await linkConfirmedReader(token, userId, deps());
			}
			// An account that does not exist, and one that is no id at all.
			await linkConfirmedReader(
				confirmToken(rowId),
				"c0ffee000000000000000001",
				deps()
			);
			await linkConfirmedReader(confirmToken(rowId), "nobody", deps());
			expect(await ownerOf(rowId)).toBeNull();

			// A reader who left is not linked by an old link either.
			const left = await reader({ status: "unsubscribed" });
			const leftRow = await readerRow(left);
			const leaver = await account({
				email: String(leftRow?.email),
				emailVerified: false,
			});
			await linkConfirmedReader(confirmToken(left), leaver, deps());
			expect(await ownerOf(left)).toBeNull();
		}
	);
});
