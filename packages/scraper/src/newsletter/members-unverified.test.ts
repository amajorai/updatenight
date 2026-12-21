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
import type { NewsletterProvider } from "./provider.ts";
import {
	account,
	address,
	clearTestDb,
	closeTestDb,
	ENV,
	integration,
	KeepingProvider,
	LaterWork,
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

const ON = { weekly: true, daily: false };
const OFF = { weekly: false, daily: false };

/** What the list may know about an address, one row (or none) per name. */
const KNOWN: Record<string, (email: string) => Promise<string | null>> = {
	"not on the list": () => Promise.resolve(null),
	active: (email) => reader({ email }),
	"waiting for a confirmation": (email) =>
		reader({ email, status: "pending", confirmSentAt: NOW }),
	unsubscribed: (email) => reader({ email, status: "unsubscribed" }),
	"refused a confirmation email": (email) =>
		reader({ email, status: "unsubscribed", confirmRefusedAt: NOW }),
	bounced: (email) => reader({ email, status: "bounced" }),
	"reported as spam": (email) => reader({ email, status: "complained" }),
	"linked to another account": async (email) =>
		reader({ email, userId: await account() }),
};

/** The answer of an account that was just made with `email`, unverified. */
async function strangerAsks(
	email: string,
	change: { daily: boolean; weekly: boolean }
): Promise<string> {
	const userId = await account({ email, emailVerified: false });
	const answer = await updateMemberNewsletter(userId, change, deps());
	await later.settle();
	return JSON.stringify(answer);
}

describe("an account whose address is not verified", () => {
	integration(
		"gets one answer for a cadence turned on, whatever the list knows",
		async () => {
			const answers = new Map<string, string>();
			const states = new Map<string, string | null>();
			for (const [name, make] of Object.entries(KNOWN)) {
				const email = address();
				states.set(name, await make(email));
				answers.set(name, await strangerAsks(email, ON));
			}
			for (const [name, answer] of answers) {
				expect(`${name}: ${answer}`).toBe(
					`${name}: {"ok":true,"value":{"confirmationSent":true,"preferences":null}}`
				);
			}
			// The new address got an email, and so did the active reader no
			// account holds: its link is how that reader links the account
			// (members-confirm-link.test.ts). One that left stays out, however
			// it left: it is not mailed again because an account was made
			// with it.
			expect(provider.messages).toHaveLength(2);
			// Nobody else's row moved, and none was linked to the new account.
			const kept: Record<string, string> = {
				active: "active",
				"waiting for a confirmation": "pending",
				unsubscribed: "unsubscribed",
				"refused a confirmation email": "unsubscribed",
				bounced: "bounced",
				"reported as spam": "complained",
				"linked to another account": "active",
			};
			for (const [name, status] of Object.entries(kept)) {
				const row = await readerRow(states.get(name) ?? "");
				expect(`${name}: ${String(row?.status)}`).toBe(`${name}: ${status}`);
			}
		}
	);

	integration(
		"gets one answer for everything turned off, and changes nothing",
		async () => {
			for (const [name, make] of Object.entries(KNOWN)) {
				const email = address();
				const id = await make(email);
				const before = id ? await readerRow(id) : null;
				expect(`${name}: ${await strangerAsks(email, OFF)}`).toBe(
					`${name}: {"ok":true,"value":{"confirmationSent":false,"preferences":null}}`
				);
				expect(id ? await readerRow(id) : null).toEqual(before);
			}
			expect(provider.messages).toHaveLength(0);
		}
	);

	integration(
		"is never shown the row of its address, before or after asking",
		async () => {
			const email = address();
			await reader({ email, daily: true });
			const userId = await account({ email, emailVerified: false });
			await paidPlan(userId);
			const hidden = { preferences: null, dailyAvailable: true };
			expect(await memberNewsletter(userId, deps())).toEqual(hidden);
			await updateMemberNewsletter(userId, ON, deps());
			await later.settle();
			expect(await memberNewsletter(userId, deps())).toEqual(hidden);
		}
	);

	integration("is not kept waiting for the email", async () => {
		// A provider that never answers: a wait would say the address was
		// not a reader yet.
		const never: NewsletterProvider = {
			name: "never",
			send: () => new Promise<string>(() => undefined),
		};
		const userId = await account({ emailVerified: false });
		const answer = await updateMemberNewsletter(userId, ON, {
			env: ENV,
			now: NOW,
			provider: never,
		});
		expect(answer).toEqual({
			ok: true,
			value: { confirmationSent: true, preferences: null },
		});
	});

	integration("is told the same when no email can be sent at all", async () => {
		for (const make of [KNOWN.active, KNOWN["not on the list"]]) {
			const email = address();
			await make?.(email);
			const userId = await account({ email, emailVerified: false });
			expect(
				await updateMemberNewsletter(userId, ON, {
					env: ENV,
					now: NOW,
					provider: null,
				})
			).toEqual({ ok: false, reason: "unavailable" });
		}
	});
});
