/**
 * Fixtures of the newsletter route tests: the scraper functions are
 * stand-ins that note their calls (their own behaviour is tested in
 * packages/scraper), the rate limit budgets live in memory, and an app
 * mounts both newsletter routers the way the API does.
 */
import { mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

interface Call {
	args: unknown[];
	name: string;
}

const ENV_KEYS = [
	"NEWSLETTER_TOKEN_SECRET",
	"NEWSLETTER_EMAIL_WEBHOOK_SECRET",
	"CORS_ORIGIN",
	"NEWSLETTER_PUBLIC_ENABLED",
] as const;
const originalEnv = Object.fromEntries(
	ENV_KEYS.map((key) => [key, process.env[key]])
);

const TOKEN_SECRET = "newsletter-route-test-secret-0123456789abcd";
export const KEYS = { current: TOKEN_SECRET };
/**
 * The useSend signing secret of the tests: "whsec_" and 64 hex characters,
 * the shape useSend makes. The whole string is the HMAC key.
 */
export const WEBHOOK_SECRET = `whsec_${"5e7d".repeat(16)}`;
export const READER = "a00000000000000000000001";
export const DELIVERY = "d00000000000000000000001";
export const USER = "b00000000000000000000001";
export const SITE = "https://app.updatenight.com";

process.env.NEWSLETTER_TOKEN_SECRET = TOKEN_SECRET;
process.env.NEWSLETTER_EMAIL_WEBHOOK_SECRET = WEBHOOK_SECRET;
process.env.CORS_ORIGIN = SITE;
// The routes are tested as they are once the newsletter is public;
// newsletter-public.test.ts turns it off.
process.env.NEWSLETTER_PUBLIC_ENABLED = "true";

const calls: Call[] = [];
/** What each stand-in answers, by function name. */
export const answers: Record<string, unknown> = {};
const note =
	(name: string) =>
	(...args: unknown[]) => {
		calls.push({ name, args });
		return Promise.resolve(answers[name]);
	};
export const called = (name: string) =>
	calls.filter((call) => call.name === name);

mock.module("@updatenight/scraper", () => ({
	NEWSLETTER_WEBHOOK_SECRET_ENV: "NEWSLETTER_EMAIL_WEBHOOK_SECRET",
	loadNewsletterSettings: () => ({
		siteUrl: SITE,
		apiUrl: "https://api.updatenight.com",
	}),
	unsubscribePageUrl: (settings: { siteUrl: string }, token: string) =>
		`${settings.siteUrl}/newsletter/unsubscribe?token=${token}`,
	providerEventOf: (body: string) => {
		const parsed = JSON.parse(body) as {
			data: { id: string };
			id: string;
			type: string;
		};
		return parsed.type === "email.delivered"
			? {
					eventId: parsed.id,
					kind: "delivered",
					providerId: parsed.data.id,
					hard: true,
					readerStatus: null,
					recipients: [],
				}
			: null;
	},
	applyProviderEvent: note("applyProviderEvent"),
	recordOpen: note("recordOpen"),
	recordClick: note("recordClick"),
	subscribeReader: note("subscribeReader"),
	confirmReader: note("confirmReader"),
	linkConfirmedReader: note("linkConfirmedReader"),
	readerPreferences: note("readerPreferences"),
	updateReaderPreferences: note("updateReaderPreferences"),
	unsubscribeStatus: note("unsubscribeStatus"),
	unsubscribeReader: note("unsubscribeReader"),
	memberNewsletter: note("memberNewsletter"),
	updateMemberNewsletter: note("updateMemberNewsletter"),
	listPublicIssues: note("listPublicIssues"),
	publicIssue: note("publicIssue"),
}));

const budgets = new Map<string, number>();
const budgetCollection = {
	createIndex: async () => "index",
	updateOne: (
		filter: { _id: string; count: { $gt?: number; $lt?: number } },
		update: { $inc: { count: number } },
		options?: { upsert?: boolean }
	) => {
		const current = budgets.get(filter._id);
		const limit = filter.count.$lt;
		if (limit === undefined) {
			if (current && current > 0) {
				budgets.set(filter._id, current + update.$inc.count);
			}
			return Promise.resolve({ modifiedCount: 1, upsertedCount: 0 });
		}
		if (current === undefined) {
			if (!options?.upsert) {
				return Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
			}
			budgets.set(filter._id, 1);
			return Promise.resolve({ modifiedCount: 0, upsertedCount: 1 });
		}
		if (current < limit) {
			budgets.set(filter._id, current + 1);
			return Promise.resolve({ modifiedCount: 1, upsertedCount: 0 });
		}
		return Promise.resolve({ modifiedCount: 0, upsertedCount: 0 });
	},
};
mock.module("@updatenight/db", () => ({
	connectMongo: async () => ({
		connection: {
			getClient: () => ({ db: () => ({ collection: () => budgetCollection }) }),
		},
	}),
	View: { collection: { createIndex: async () => "index" } },
}));

const { newsletter } = await import("./newsletter.ts");
const { newsletterTracking } = await import("./newsletter-tracking.ts");

let signedIn: AppEnv["Variables"]["user"] = null;
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	c.set("user", signedIn);
	c.set("session", null);
	await next();
});
app.route("/newsletter", newsletterTracking);
app.route("/newsletter", newsletter);

export function request(path: string, init: RequestInit = {}) {
	return app.request(`http://localhost${path}`, init);
}
export function post(
	path: string,
	body: unknown,
	headers: Record<string, string> = {}
) {
	return request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
}

/** How much of the budgets whose key starts with `prefix` is used. */
export function budgetUse(prefix: string): number {
	let used = 0;
	for (const [key, count] of budgets) {
		if (key.startsWith(prefix)) {
			used += count;
		}
	}
	return used;
}

/** Signs a member in for the next requests, or out with null. */
export function signIn(user: AppEnv["Variables"]["user"]): void {
	signedIn = user;
}

/** Forgets calls, answers, budgets and the member before each test. */
export function resetRoutes(): void {
	calls.length = 0;
	for (const key of Object.keys(answers)) {
		delete answers[key];
	}
	budgets.clear();
	signedIn = null;
}

export function restoreEnv(): void {
	for (const key of ENV_KEYS) {
		if (originalEnv[key] === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = originalEnv[key];
		}
	}
}
