// The in-memory referral store, the fake payments package and the app the
// referral route tests share. Each test file registers resetReferralRoutes as
// its beforeEach hook.
import { mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

process.env.BETTER_AUTH_SECRET ??=
	"referral-route-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.CORS_ORIGIN ??= "http://localhost:3001";
export const WEB_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3001";

const referralRules = await import("@updatenight/db/referrals");
const { memoryReferralStore } = await import(
	"@updatenight/db/referral-memory-store"
);

export const REFERRER = "64f0c0ffee0ddba11c0ffee1";
export const FRIEND = "64f0c0ffee0ddba11c0ffee2";
export const ADMIN = "64f0c0ffee0ddba11c0ffee3";
export const OLD_USER = "64f0c0ffee0ddba11c0ffee4";
export const REFERRAL_ID = "64f0c0ffee0ddba11c0ffea1";
export const CODE = "abcd2345";
export const DAY = 86_400_000;

export let store = memoryReferralStore();

// Switches a test may set. resetReferralRoutes puts them back before each test.
export const stubs = {
	budgetOpen: true,
	discountSet: false,
	rewardsOn: false,
};

// Stands in for the Mongo budget counters behind the rate limits.
export const reserveBudget = mock(() =>
	Promise.resolve({ modifiedCount: stubs.budgetOpen ? 1 : 0, upsertedCount: 0 })
);
const createIndex = mock(() => Promise.resolve("index"));
const connectMongo = mock(() =>
	Promise.resolve({
		connection: {
			getClient: () => ({
				db: () => ({
					collection: () => ({ createIndex, updateOne: reserveBudget }),
				}),
			}),
		},
	})
);
export const auditEntries: Record<string, unknown>[] = [];

mock.module("@updatenight/db", () => ({
	...referralRules,
	mongoReferralStore: () => store,
	connectMongo,
	View: { collection: { createIndex } },
	AuditLog: {
		create: (entry: Record<string, unknown>) => {
			auditEntries.push(entry);
			return Promise.resolve(entry);
		},
	},
}));

type Grant = { ok: false; reason: string } | { ok: true };
export const grantReferralReward = mock(
	(_id: string, _options: { byHand?: boolean }): Promise<Grant> =>
		Promise.resolve(
			stubs.rewardsOn ? { ok: true } : { ok: false, reason: "disabled" }
		)
);
mock.module("@updatenight/payments", () => ({
	grantReferralReward,
	referralDiscountReady: () => stubs.discountSet,
	referralRewardsOn: () => stubs.rewardsOn,
}));

const { adminReferrals, referrals } = await import("./referrals.ts");

let currentUser: AppEnv["Variables"]["user"] = null;
export const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("session", null);
	c.set("user", currentUser);
	c.set("twoStepCheck", async () => null);
	await next();
});
app.route("/referrals", referrals);
app.route("/admin/referrals", adminReferrals);

export const signIn = (id: string, role = "user") => {
	currentUser = { id, email: `${id}@example.test`, role };
};

export const post = (
	path: string,
	body: unknown,
	headers: Record<string, string> = {}
) =>
	app.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});

export function resetReferralRoutes() {
	const now = Date.now();
	store = memoryReferralStore([
		{
			id: REFERRER,
			email: "ada@example.com",
			name: "Ada Lovelace",
			createdAt: new Date(now - 90 * DAY),
		},
		{
			id: FRIEND,
			email: "maya.lin@example.com",
			name: "Maya Lin",
			createdAt: new Date(now - 60_000),
		},
		{
			id: OLD_USER,
			email: "noor@example.com",
			name: "Noor",
			createdAt: new Date(now - 30 * DAY),
		},
	]);
	store.codes.push({ userId: REFERRER, code: CODE });
	currentUser = null;
	stubs.budgetOpen = true;
	stubs.rewardsOn = false;
	stubs.discountSet = false;
	auditEntries.length = 0;
	reserveBudget.mockClear();
	grantReferralReward.mockClear();
}
