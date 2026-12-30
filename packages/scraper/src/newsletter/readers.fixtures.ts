/**
 * Fixtures of the reader, event and archive tests: a throwaway database on
 * the local MongoDB, a provider that keeps what it was given, and rows.
 *
 * The tests run only with NEWSLETTER_TEST_MONGO_URL set (for example
 * mongodb://localhost:27018/), and then in a database of their own named
 * newsletter_test_<random>, dropped at the end. The real local database is
 * never touched.
 */
import { test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { NewsletterMessage, NewsletterProvider } from "./provider.ts";

const TEST_DB_PREFIX = "newsletter_test_";
const WHITESPACE_RE = /\s/;
const uri = process.env.NEWSLETTER_TEST_MONGO_URL;
const dbName = `${TEST_DB_PREFIX}${randomUUID().replaceAll("-", "")}`;
process.env.DATABASE_URL = uri
	? `${uri}${dbName}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-newsletter";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";

const db = await import("@updatenight/db");

/** `test` with a database, `test.skip` without one. */
export const integration = uri ? test : test.skip;

export const TOKEN_SECRET = "newsletter-reader-test-secret-0123456789abc";
export const ENV: Record<string, string> = {
	NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET,
	NODE_ENV: "test",
};
export const KEYS = { current: TOKEN_SECRET };
export const NOW = new Date("2026-12-05T12:00:00.000Z");
export const MINUTE = 60_000;
export const DAY = 86_400_000;

export const {
	NewsletterDelivery,
	NewsletterIssue,
	NewsletterMailbox,
	NewsletterSubscriber,
	Subscription,
	User,
} = db;

/**
 * Keeps every message; `fail` makes the next sends throw it, `failNext` only
 * the next one.
 */
export class KeepingProvider implements NewsletterProvider {
	readonly name = "keeping";
	readonly messages: NewsletterMessage[] = [];
	fail: Error | null = null;
	failNext: Error | null = null;

	send(message: NewsletterMessage): Promise<string> {
		const failure = this.failNext ?? this.fail;
		this.failNext = null;
		if (failure) {
			return Promise.reject(failure);
		}
		this.messages.push(message);
		return Promise.resolve(`kept-${this.messages.length}`);
	}
}

/**
 * Keeps the work a reader function leaves for after its answer (the
 * confirmation email), so a test can wait for it before it looks.
 */
export class LaterWork {
	private readonly work: Promise<unknown>[] = [];

	readonly take = (work: Promise<unknown>): void => {
		this.work.push(work);
	};

	async settle(): Promise<void> {
		await Promise.all(this.work.splice(0));
	}
}

export async function openTestDb(): Promise<void> {
	if (!uri) {
		return;
	}
	// Only the indexes of the models these tests use: building those of
	// every model of the site in a new database takes half a minute.
	NewsletterSubscriber.base.set("autoIndex", false);
	NewsletterSubscriber.base.set("autoCreate", false);
	const mongo = await db.connectMongo();
	if (!mongo.connection.name.startsWith(TEST_DB_PREFIX)) {
		throw new Error("The newsletter tests only run in their own database");
	}
	await Promise.all(
		[
			NewsletterSubscriber,
			NewsletterIssue,
			NewsletterDelivery,
			Subscription,
		].map((model) => model.createIndexes())
	);
}

/**
 * Drops the test database. The connection stays open: every test file of
 * the run shares it, and the next file makes the collections again.
 */
export async function closeTestDb(): Promise<void> {
	if (!uri) {
		return;
	}
	const mongo = await db.connectMongo();
	if (mongo.connection.name.startsWith(TEST_DB_PREFIX)) {
		await mongo.connection.dropDatabase();
	}
}

export async function clearTestDb(): Promise<void> {
	if (!uri) {
		return;
	}
	await Promise.all([
		NewsletterSubscriber.deleteMany({}),
		// The confirmation emails and refusals per mailbox (mailbox-limits.ts).
		NewsletterMailbox.deleteMany({}),
		NewsletterIssue.deleteMany({}),
		NewsletterDelivery.deleteMany({}),
		Subscription.deleteMany({}),
		User.deleteMany({}),
		// The webhook event ids already applied (webhook-events.ts).
		NewsletterDelivery.db
			.collection("newsletter_webhook_events")
			.deleteMany({}),
	]);
}

let addressCount = 0;
/** A new address for each call, so tests do not meet. */
export function address(): string {
	addressCount++;
	return `reader${addressCount}@example.com`;
}

export async function reader(
	fields: Record<string, unknown> = {}
): Promise<string> {
	const row = await NewsletterSubscriber.create({
		email: address(),
		status: "active",
		weekly: true,
		daily: false,
		source: "site",
		confirmedAt: NOW,
		...fields,
	});
	return String(row._id);
}

export async function account(
	fields: { email?: string; emailVerified?: boolean } = {}
): Promise<string> {
	const row = await User.create({
		name: "Reader",
		email: fields.email ?? address(),
		emailVerified: fields.emailVerified ?? true,
		createdAt: NOW,
		updatedAt: NOW,
	});
	return String(row._id);
}

export async function paidPlan(
	userId: string,
	fields: Record<string, unknown> = {}
): Promise<void> {
	await Subscription.create({
		userId,
		tier: "pro",
		status: "active",
		currentPeriodEnd: new Date(NOW.getTime() + 30 * DAY),
		...fields,
	});
}

let issueCount = 0;
export async function sentIssue(
	fields: Record<string, unknown> = {}
): Promise<string> {
	issueCount++;
	const day = String(issueCount).padStart(2, "0");
	const kind = (fields.kind as string | undefined) ?? "weekly";
	const periodKey = `2026-11-${day}`;
	const row = await NewsletterIssue.create({
		kind,
		periodKey,
		slug: `${kind}-${periodKey}`,
		windowStart: NOW,
		windowEnd: NOW,
		scheduledAt: NOW,
		status: "sent",
		sentAt: new Date(NOW.getTime() - issueCount * MINUTE),
		content: {
			subject: `Issue ${issueCount}`,
			preheader: "Tools and news",
			intro: "The week in short.",
			tools: [],
			news: [],
			trending: [],
		},
		links: [
			{ url: "https://example.com/tool", label: "Tool", section: "tool" },
			{ url: "https://example.com/news", label: "News", section: "news" },
			{ url: "javascript:alert(1)", label: "Bad", section: "site" },
		],
		...fields,
	});
	return String(row._id);
}

export async function delivery(
	issueId: string,
	subscriberId: string,
	fields: Record<string, unknown> = {}
): Promise<string> {
	const row = await NewsletterDelivery.create({
		issueId,
		subscriberId,
		to: "someone@example.com",
		status: "sent",
		sentAt: NOW,
		providerId: `provider-${randomUUID()}`,
		...fields,
	});
	return String(row._id);
}

export async function issueStats(issueId: string) {
	const row = await NewsletterIssue.findById(issueId)
		.select("stats links")
		.lean<{
			links: { clicks: number; uniqueClicks: number }[];
			stats: Record<string, number>;
		} | null>();
	if (!row) {
		throw new Error("The issue is gone");
	}
	return row;
}

export async function deliveryRow(id: string) {
	return await NewsletterDelivery.findById(id).lean<Record<
		string,
		unknown
	> | null>();
}

export async function readerRow(id: string) {
	return await NewsletterSubscriber.findById(id).lean<Record<
		string,
		unknown
	> | null>();
}

/** The token in the query of an address. */
export function tokenOf(url: string): string {
	return new URL(url).searchParams.get("token") ?? "";
}

/** The first link in a text that starts with `prefix`. */
export function linkIn(text: string, prefix: string): string {
	const start = text.indexOf(prefix);
	if (start < 0) {
		throw new Error("The link is not in the text");
	}
	const end = text.slice(start).search(WHITESPACE_RE);
	return end < 0 ? text.slice(start) : text.slice(start, start + end);
}
