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
	account,
	address,
	clearTestDb,
	closeTestDb,
	ENV,
	integration,
	KeepingProvider,
	LaterWork,
	NewsletterSubscriber,
	NOW,
	openTestDb,
	paidPlan,
	reader,
	readerRow,
} from "./readers.fixtures.ts";

// These tests cover the daily digest as it works once a paid plan sells it
// (DAILY_DIGEST_SOLD). Bun runs each test file on its own (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

// Loaded after the fixtures, which point the database at the test one.
const { memberNewsletter, updateMemberNewsletter } = await import(
	"./members.ts"
);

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

describe("member settings", () => {
	integration(
		"a verified member is active at once, with no email",
		async () => {
			const userId = await account({ email: "Member@Example.com" });
			expect(await memberNewsletter(userId, deps())).toEqual({
				preferences: null,
				dailyAvailable: false,
			});
			const result = await updateMemberNewsletter(
				userId,
				{ weekly: true, daily: false },
				deps()
			);
			expect(result).toEqual({
				ok: true,
				value: {
					confirmationSent: false,
					preferences: {
						email: "m***@example.com",
						status: "active",
						weekly: true,
						daily: false,
						dailyAvailable: false,
					},
				},
			});
			const row = await NewsletterSubscriber.findOne({ userId }).lean<Record<
				string,
				unknown
			> | null>();
			expect(row).toMatchObject({
				email: "member@example.com",
				source: "account",
			});
			expect(provider.messages).toHaveLength(0);
		}
	);

	integration(
		"a member with an unverified address gets the confirmation email first",
		async () => {
			const userId = await account({ emailVerified: false });
			const result = await updateMemberNewsletter(
				userId,
				{ weekly: true, daily: false },
				deps()
			);
			// Not linked and not shown until the account's address is
			// verified: the confirmation only proves who reads the inbox.
			expect(result).toEqual({
				ok: true,
				value: { confirmationSent: true, preferences: null },
			});
			await later.settle();
			expect(provider.messages).toHaveLength(1);
			const row = await NewsletterSubscriber.findOne({
				email: provider.messages[0]?.to,
			}).lean<Record<string, unknown> | null>();
			expect(row).toMatchObject({ status: "pending", source: "account" });
			expect(row?.userId).toBeUndefined();
		}
	);

	integration("the daily digest needs a paid plan", async () => {
		const free = await account();
		expect(
			await updateMemberNewsletter(free, { weekly: true, daily: true }, deps())
		).toEqual({ ok: false, reason: "plan" });
		const paid = await account();
		await paidPlan(paid);
		const result = await updateMemberNewsletter(
			paid,
			{ weekly: false, daily: true },
			deps()
		);
		expect(result.ok && result.value.preferences).toMatchObject({
			daily: true,
			weekly: false,
			dailyAvailable: true,
			status: "active",
		});
		expect(await memberNewsletter(paid, deps())).toMatchObject({
			dailyAvailable: true,
		});
	});

	integration(
		"an unverified account cannot read or change the row of its address",
		async () => {
			const email = address();
			const id = await reader({ email, weekly: true });
			const userId = await account({ email, emailVerified: false });
			expect(await memberNewsletter(userId, deps())).toEqual({
				preferences: null,
				dailyAvailable: false,
			});
			const result = await updateMemberNewsletter(
				userId,
				{ weekly: false, daily: false },
				deps()
			);
			expect(result).toEqual({
				ok: true,
				value: { confirmationSent: false, preferences: null },
			});
			const row = await readerRow(id);
			expect(row).toMatchObject({ status: "active", weekly: true });
			expect(row?.userId).toBeUndefined();
		}
	);

	integration(
		"an unverified account never brings back or mails a row that is unsubscribed",
		async () => {
			const email = address();
			const id = await reader({ email, status: "unsubscribed" });
			const userId = await account({ email, emailVerified: false });
			const result = await updateMemberNewsletter(
				userId,
				{ weekly: true, daily: false },
				deps()
			);
			// The one fixed answer of an account without a verified address.
			expect(result).toEqual({
				ok: true,
				value: { confirmationSent: true, preferences: null },
			});
			await later.settle();
			expect((await readerRow(id))?.status).toBe("unsubscribed");
			expect(provider.messages).toHaveLength(0);
		}
	);

	integration(
		"a verified member takes over the row of their address and can leave",
		async () => {
			const email = address();
			const id = await reader({ email, status: "unsubscribed" });
			const userId = await account({ email });
			expect(
				(await memberNewsletter(userId, deps()))?.preferences?.status
			).toBe("unsubscribed");
			const on = await updateMemberNewsletter(
				userId,
				{ weekly: true, daily: false },
				deps()
			);
			expect(on.ok && on.value.preferences?.status).toBe("active");
			expect(String((await readerRow(id))?.userId)).toBe(userId);
			const off = await updateMemberNewsletter(
				userId,
				{ weekly: false, daily: false },
				deps()
			);
			expect(off.ok && off.value.preferences?.status).toBe("unsubscribed");
		}
	);

	integration(
		"a verified member who joined signed out is shown as a reader and linked on first sight",
		async () => {
			const email = address();
			const id = await reader({ email, weekly: true });
			const userId = await account({ email });
			expect((await readerRow(id))?.userId).toBeUndefined();
			expect(await memberNewsletter(userId, deps())).toMatchObject({
				preferences: { status: "active", weekly: true },
			});
			expect(String((await readerRow(id))?.userId)).toBe(userId);
			// Linked, the reader stays the member's with no second link.
			expect(await memberNewsletter(userId, deps())).toMatchObject({
				preferences: { status: "active", weekly: true },
			});
			expect(provider.messages).toHaveLength(0);
		}
	);

	integration(
		"a verified member takes back the no their address gave a confirmation email",
		async () => {
			const email = address();
			const id = await reader({
				email,
				status: "unsubscribed",
				confirmRefusedAt: NOW,
			});
			const userId = await account({ email });
			const on = await updateMemberNewsletter(
				userId,
				{ weekly: true, daily: false },
				deps()
			);
			expect(on.ok && on.value).toMatchObject({
				confirmationSent: false,
				preferences: { status: "active", weekly: true },
			});
			expect((await readerRow(id))?.confirmRefusedAt).toBeUndefined();
			expect(provider.messages).toHaveLength(0);
		}
	);

	integration("never touches a row linked to another account", async () => {
		const email = address();
		const owner = await account();
		const id = await reader({ email, userId: owner });
		const other = await account({ email });
		expect((await memberNewsletter(other, deps()))?.preferences).toBeNull();
		const result = await updateMemberNewsletter(
			other,
			{ weekly: false, daily: false },
			deps()
		);
		expect(result.ok && result.value.preferences).toBeNull();
		expect(String((await readerRow(id))?.userId)).toBe(owner);
		expect((await readerRow(id))?.status).toBe("active");
	});

	integration("an account id that is not an id is no member", async () => {
		expect(await memberNewsletter("nope", deps())).toBeNull();
		expect(
			await updateMemberNewsletter(
				"nope",
				{ weekly: true, daily: false },
				deps()
			)
		).toEqual({ ok: false, reason: "invalid" });
	});
});
