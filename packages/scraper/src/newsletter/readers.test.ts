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
import {
	signClickToken,
	signConfirmToken,
	signManageToken,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import {
	type NewsletterProvider,
	ProviderUnavailableError,
} from "./provider.ts";
import {
	account,
	address,
	clearTestDb,
	closeTestDb,
	DAY,
	delivery,
	ENV,
	integration,
	issueStats,
	KEYS,
	KeepingProvider,
	LaterWork,
	linkIn,
	NewsletterSubscriber,
	NOW,
	openTestDb,
	paidPlan,
	reader,
	readerRow,
	sentIssue,
	tokenOf,
} from "./readers.fixtures.ts";

// These tests cover the daily digest as it works once a paid plan sells it
// (DAILY_DIGEST_SOLD). Bun runs each test file on its own (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

// Loaded after the fixtures, which point the database at the test one.
const {
	confirmReader,
	readerPreferences,
	subscribeReader,
	unsubscribeReader,
	unsubscribeStatus,
	updateReaderPreferences,
} = await import("./readers.ts");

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

async function rowOf(email: string) {
	return await NewsletterSubscriber.findOne({ email }).lean<Record<
		string,
		unknown
	> | null>();
}

describe("subscribe", () => {
	integration(
		"makes a pending reader and sends one confirmation email",
		async () => {
			const email = address();
			const result = await subscribeReader(
				{ email: `  ${email.toUpperCase()} `, source: "home-hero" },
				deps()
			);
			expect(result).toEqual({ ok: true, value: { ok: true } });
			await later.settle();
			const row = await rowOf(email);
			expect(row).toMatchObject({
				status: "pending",
				weekly: true,
				daily: false,
				source: "site",
				sourceDetail: "home-hero",
			});
			expect(provider.messages).toHaveLength(1);
			const [message] = provider.messages;
			expect(message?.to).toBe(email);
			expect(message?.headers["List-Unsubscribe-Post"]).toBe(
				"List-Unsubscribe=One-Click"
			);
			expect(message?.headers["List-Unsubscribe"]).toContain(
				"/api/newsletter/u/"
			);
			const confirm = tokenOf(
				linkIn(
					message?.text ?? "",
					"https://app.updatenight.com/newsletter/confirm"
				)
			);
			const verdict = verifyNewsletterToken(KEYS, confirm, "confirm", NOW);
			expect(verdict.ok && verdict.claims.id).toBe(String(row?._id));
		}
	);

	integration(
		"leaves active, bounced and complained readers alone, with the same answer",
		async () => {
			for (const status of ["active", "bounced", "complained"]) {
				const email = address();
				await reader({ email, status });
				expect(await subscribeReader({ email }, deps())).toEqual({
					ok: true,
					value: { ok: true },
				});
				expect((await rowOf(email))?.status).toBe(status);
			}
			expect(provider.messages).toHaveLength(0);
		}
	);

	integration(
		"lets an unsubscribed address back in only with a link of an email it has",
		async () => {
			const email = address();
			const id = await reader({
				email,
				status: "unsubscribed",
				unsubscribedAt: NOW,
			});
			// The form is open to everybody: it changes nothing and mails nobody
			// (signup-never-mails.test.ts has every state and source).
			await subscribeReader({ email }, deps());
			await later.settle();
			expect((await readerRow(id))?.status).toBe("unsubscribed");
			expect(provider.messages).toHaveLength(0);
			// The settings link of an email the reader already has proves the
			// address: turning the weekly on there brings them back at once.
			const back = await updateReaderPreferences(
				signManageToken(KEYS, { subscriberId: id }),
				{ weekly: true, daily: false },
				deps()
			);
			expect(back.ok && back.value.status).toBe("active");
			const row = await readerRow(id);
			expect(row?.status).toBe("active");
			expect(row?.unsubscribedAt).toBeUndefined();
			expect(provider.messages).toHaveLength(0);
		}
	);

	integration(
		"refuses a bad address and writes nothing without keys or a provider",
		async () => {
			expect(
				await subscribeReader({ email: "not an address" }, deps())
			).toEqual({ ok: false, reason: "bad_address" });
			expect(await subscribeReader({ email: 42 }, deps())).toEqual({
				ok: false,
				reason: "bad_address",
			});
			const email = address();
			expect(
				await subscribeReader({ email }, { env: {}, now: NOW, provider })
			).toEqual({ ok: false, reason: "unavailable" });
			expect(
				await subscribeReader({ email }, { env: ENV, now: NOW, provider: null })
			).toEqual({ ok: false, reason: "unavailable" });
			expect(await rowOf(email)).toBeNull();
		}
	);

	integration(
		"answers without waiting for the email, the same for every address",
		async () => {
			// A provider that never answers: the form must not hang on it, or
			// the wait would tell a caller the address was not a reader yet.
			const never: NewsletterProvider = {
				name: "never",
				send: () => new Promise<string>(() => undefined),
			};
			const known = address();
			await reader({ email: known, status: "active" });
			const answers = await Promise.all(
				[known, address()].map((email) =>
					subscribeReader({ email }, { env: ENV, now: NOW, provider: never })
				)
			);
			expect(answers).toEqual([
				{ ok: true, value: { ok: true } },
				{ ok: true, value: { ok: true } },
			]);
		}
	);

	integration(
		"answers the same when the provider is down, and the reader can ask again",
		async () => {
			const email = address();
			provider.fail = new ProviderUnavailableError("down");
			expect(await subscribeReader({ email }, deps())).toEqual({
				ok: true,
				value: { ok: true },
			});
			await later.settle();
			expect((await rowOf(email))?.confirmSentAt).toBeUndefined();
			provider.fail = null;
			await subscribeReader({ email }, deps());
			await later.settle();
			expect(provider.messages).toHaveLength(1);
		}
	);
});

describe("confirm", () => {
	integration(
		"activates a pending reader once and says the masked address",
		async () => {
			const id = await reader({ email: "jane@example.com", status: "pending" });
			const token = signConfirmToken(KEYS, { now: NOW, subscriberId: id });
			expect(await confirmReader(token, deps())).toEqual({
				ok: true,
				value: { email: "j***@example.com" },
			});
			expect(await confirmReader(token, deps())).toEqual({
				ok: true,
				value: { email: "j***@example.com" },
			});
			expect((await readerRow(id))?.status).toBe("active");
		}
	);

	integration(
		"refuses expired, wrong-purpose, foreign and stale links",
		async () => {
			const id = await reader({ status: "pending" });
			const token = signConfirmToken(KEYS, { now: NOW, subscriberId: id });
			expect(
				await confirmReader(token, deps(new Date(NOW.getTime() + 31 * DAY)))
			).toEqual({ ok: false, reason: "expired" });
			expect(
				await confirmReader(signManageToken(KEYS, { subscriberId: id }), deps())
			).toEqual({ ok: false, reason: "invalid" });
			const forged = signConfirmToken(
				{ current: "another-secret-that-is-long-enough-000000" },
				{ now: NOW, subscriberId: id }
			);
			expect(await confirmReader(forged, deps())).toEqual({
				ok: false,
				reason: "invalid",
			});
			expect(await confirmReader(token, { env: {}, now: NOW })).toEqual({
				ok: false,
				reason: "unavailable",
			});
			const gone = signConfirmToken(KEYS, {
				now: NOW,
				subscriberId: "a0000000000000000000ffff",
			});
			expect(await confirmReader(gone, deps())).toEqual({
				ok: false,
				reason: "invalid",
			});
			// An old link does not bring back a reader who left since.
			await NewsletterSubscriber.updateOne(
				{ _id: id },
				{ $set: { status: "unsubscribed" } }
			);
			expect(await confirmReader(token, deps())).toEqual({
				ok: false,
				reason: "invalid",
			});
			expect((await readerRow(id))?.status).toBe("unsubscribed");
		}
	);
});

describe("preferences by link", () => {
	integration(
		"reads the reader and whether the daily digest is in their plan",
		async () => {
			const id = await reader({ email: "sam@example.com" });
			const token = signManageToken(KEYS, { subscriberId: id });
			expect(await readerPreferences(token, deps())).toEqual({
				ok: true,
				value: {
					email: "s***@example.com",
					status: "active",
					weekly: true,
					daily: false,
					dailyAvailable: false,
				},
			});
			// The link of one reader with the id of another one.
			const parts = token.split(".");
			parts[2] = await reader();
			expect(await readerPreferences(parts.join("."), deps())).toEqual({
				ok: false,
				reason: "invalid",
			});
		}
	);

	integration(
		"keeps the daily digest off without a paid plan, and on with one",
		async () => {
			const free = await reader();
			const result = await updateReaderPreferences(
				signManageToken(KEYS, { subscriberId: free }),
				{ weekly: true, daily: true },
				deps()
			);
			expect(result.ok && result.value).toMatchObject({
				daily: false,
				dailyAvailable: false,
			});

			const userId = await account();
			await paidPlan(userId);
			const paid = await reader({ userId });
			const on = await updateReaderPreferences(
				signManageToken(KEYS, { subscriberId: paid }),
				{ weekly: false, daily: true },
				deps()
			);
			expect(on.ok && on.value).toMatchObject({
				weekly: false,
				daily: true,
				dailyAvailable: true,
				status: "active",
			});

			const lapsedUser = await account();
			await paidPlan(lapsedUser, {
				currentPeriodEnd: new Date(NOW.getTime() - DAY),
			});
			const lapsed = await reader({ userId: lapsedUser });
			const off = await readerPreferences(
				signManageToken(KEYS, { subscriberId: lapsed }),
				deps()
			);
			expect(off.ok && off.value.dailyAvailable).toBe(false);
		}
	);

	integration(
		"both off unsubscribes and counts once on the email; a cadence on brings the reader back",
		async () => {
			const issueId = await sentIssue();
			const id = await reader();
			const deliveryId = await delivery(issueId, id);
			const token = signManageToken(KEYS, { subscriberId: id, deliveryId });
			const off = await updateReaderPreferences(
				token,
				{ weekly: false, daily: false },
				deps()
			);
			expect(off.ok && off.value.status).toBe("unsubscribed");
			await updateReaderPreferences(
				token,
				{ weekly: false, daily: false },
				deps()
			);
			expect((await issueStats(issueId)).stats.unsubscribed).toBe(1);
			expect(String((await readerRow(id))?.unsubscribedIssueId)).toBe(issueId);
			const on = await updateReaderPreferences(
				token,
				{ weekly: true, daily: false },
				deps()
			);
			expect(on.ok && on.value).toMatchObject({
				status: "active",
				weekly: true,
			});
		}
	);

	integration("never changes a bounced or complained reader", async () => {
		for (const status of ["bounced", "complained"]) {
			const id = await reader({ status, weekly: false });
			const result = await updateReaderPreferences(
				signManageToken(KEYS, { subscriberId: id }),
				{ weekly: true, daily: false },
				deps()
			);
			expect(result.ok && result.value).toMatchObject({
				status,
				weekly: false,
			});
		}
	});
});

describe("unsubscribe", () => {
	integration(
		"a GET reads, a POST unsubscribes and counts once on the email",
		async () => {
			const issueId = await sentIssue();
			const id = await reader({ email: "kim@example.com" });
			const deliveryId = await delivery(issueId, id);
			const token = signManageToken(KEYS, { subscriberId: id, deliveryId });
			expect(await unsubscribeStatus(token, deps())).toEqual({
				ok: true,
				value: { email: "k***@example.com", unsubscribed: false },
			});
			expect((await readerRow(id))?.status).toBe("active");
			expect(await unsubscribeReader(token, deps())).toEqual({
				ok: true,
				value: { unsubscribed: true },
			});
			expect(await unsubscribeReader(token, deps())).toEqual({
				ok: true,
				value: { unsubscribed: true },
			});
			expect((await readerRow(id))?.status).toBe("unsubscribed");
			expect((await issueStats(issueId)).stats.unsubscribed).toBe(1);
			expect(await unsubscribeStatus(token, deps())).toEqual({
				ok: true,
				value: { email: "k***@example.com", unsubscribed: true },
			});
		}
	);

	integration(
		"refuses a token of any other purpose and keeps a complained reader",
		async () => {
			const id = await reader();
			const click = signClickToken(KEYS, { deliveryId: id, linkIndex: 0 });
			expect(await unsubscribeReader(click, deps())).toEqual({
				ok: false,
				reason: "invalid",
			});
			expect((await readerRow(id))?.status).toBe("active");
			const complained = await reader({ status: "complained" });
			await unsubscribeReader(
				signManageToken(KEYS, { subscriberId: complained }),
				deps()
			);
			expect((await readerRow(complained))?.status).toBe("complained");
		}
	);
});
