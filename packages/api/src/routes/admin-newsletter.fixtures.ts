// The fakes and the app the admin newsletter route tests share: the database
// models and the scraper functions are replaced, the route itself is real.
import { mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

type Row = Record<string, unknown> & { _id: string };

export const ISSUE_ID = "a00000000000000000000001";
export const SENT_ID = "a00000000000000000000002";
export const READER_ID = "b00000000000000000000001";
export const GONE_ID = "b00000000000000000000002";
export const PENDING_ID = "b00000000000000000000003";
export const UNKNOWN_ID = "f00000000000000000000009";
export const ADMIN_EMAIL = "admin@example.com";
export const TEST_RECIPIENT = "auth-test@example.com";
export const BANNER = {
	alt: "Weekly digest, 12 December 2026.",
	height: 630,
	url: "https://pictures.example.com/newsletter/weekly-2026-12-12-1.jpg",
	width: 1200,
};
export const NOT_A_TEST_RECIPIENT = "The address is not on the test list";

export class NewsletterSendError extends Error {}
export class SubscriberImportError extends Error {}
export class SubscriberImportStoppedError extends Error {
	readonly written: number;

	constructor(written: number) {
		super(`The import stopped at the database with ${written} written`);
		this.written = written;
	}
}

export const issues: Row[] = [];
export const readers: Row[] = [];
export const audits: Record<string, unknown>[] = [];
/**
 * The audit log as it was each time a faked import started to write: a
 * copy per call, so a test sees that the line was there first.
 */
export const auditsAtImport: Record<string, unknown>[][] = [];
/** The lines of `audits` by the id the faked audit log gave them. */
const auditIds = new Map<string, Record<string, unknown>>();
const calls: { name: string; args: unknown[] }[] = [];

/** What the faked send and import functions answer; each test sets its own. */
export const answers: {
	/** Thrown by the faked audit log when a line is written. */
	auditError: Error | null;
	/** Thrown by the faked audit log when a line is completed. */
	auditUpdateError: Error | null;
	banner: Record<string, unknown>;
	/** Thrown by the faked database connection. */
	dbError: Error | null;
	halt: boolean;
	importError: Error | null;
	/** Thrown by the faked import run, after the file was read. */
	importStopped: Error | null;
	send: { started: boolean; reason?: string };
	testError: Error | null;
} = {
	auditError: null,
	auditUpdateError: null,
	banner: {},
	dbError: null,
	halt: true,
	importError: null,
	importStopped: null,
	send: { started: true },
	testError: null,
};

/** The counts the faked import answers: every row new. */
function importCounts(
	rows: number,
	options: { dryRun: boolean; mail: string }
) {
	return {
		dryRun: options.dryRun,
		mail: options.mail,
		total: rows,
		added: rows,
		existing: 0,
		unsubscribed: 0,
		invalid: 0,
		confirmationsQueued: options.mail === "confirm" ? rows : 0,
	};
}

/** True when no faked function ran (the guard tests). */
export function nothingCalled(): boolean {
	return calls.length === 0;
}

function record(name: string, ...args: unknown[]) {
	calls.push({ name, args });
}

export function called(name: string): unknown[] | undefined {
	return calls.find((call) => call.name === name)?.args;
}

/** A findOneAndUpdate on rows: the first row the filter picks gets the $set. */
function updateOne(rows: Row[]) {
	return (
		filter: { _id: string; status: string | { $in: string[] } },
		update: { $set: Record<string, unknown> }
	) => {
		const allowed =
			typeof filter.status === "string" ? [filter.status] : filter.status.$in;
		const row = rows.find(
			(item) =>
				item._id === filter._id && allowed.includes(item.status as string)
		);
		if (row) {
			Object.assign(row, update.$set);
		}
		return { lean: () => Promise.resolve(row ?? null) };
	};
}

function exists(rows: Row[]) {
	return (filter: { _id: string }) =>
		Promise.resolve(
			rows.some((row) => row._id === filter._id) ? { _id: filter._id } : null
		);
}

// The rest of the database package stays real (and unconnected), so route
// tests that run in the same process after this one still find its exports.
// A test database on the test port, never the dev database.
process.env.DATABASE_URL ??=
	"mongodb://127.0.0.1:27018/updatenight-admin-tests";
process.env.BETTER_AUTH_SECRET ??=
	"admin-route-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const realDb = await import("@updatenight/db");

mock.module("@updatenight/db", () => ({
	...realDb,
	connectMongo: () =>
		answers.dbError ? Promise.reject(answers.dbError) : Promise.resolve(),
	AuditLog: {
		create: (doc: Record<string, unknown>) => {
			if (answers.auditError) {
				return Promise.reject(answers.auditError);
			}
			audits.push(doc);
			const _id = `audit-${audits.length}`;
			auditIds.set(_id, doc);
			return Promise.resolve({ ...doc, _id });
		},
		// Completes a line that was written before its work.
		updateOne: (
			filter: { _id: string },
			update: { $set: Record<string, unknown> }
		) => {
			if (answers.auditUpdateError) {
				return Promise.reject(answers.auditUpdateError);
			}
			const line = auditIds.get(filter._id);
			if (line) {
				Object.assign(line, update.$set);
			}
			return Promise.resolve({ modifiedCount: line ? 1 : 0 });
		},
	},
	NewsletterIssue: {
		findOneAndUpdate: updateOne(issues),
		exists: exists(issues),
	},
}));

/**
 * Stands in for the scraper's removal of a reader (reader-writes.ts, tested
 * there against a database) and writes what it writes: a reader who never
 * confirmed leaves with the refusal set.
 */
function removeReader(id: string): Promise<"kept" | "missing" | "removed"> {
	record("removeReader", id);
	const row = readers.find((item) => item._id === id);
	if (!row) {
		return Promise.resolve("missing");
	}
	if (row.status !== "active" && row.status !== "pending") {
		return Promise.resolve("kept");
	}
	const now = new Date();
	Object.assign(row, {
		...(row.status === "pending" ? { confirmRefusedAt: now } : {}),
		status: "unsubscribed",
		unsubscribedAt: now,
	});
	return Promise.resolve("removed");
}

function issueOf(id: string) {
	const row = issues.find((item) => item._id === id);
	return row
		? {
				id,
				kind: "weekly",
				status: row.status,
				content: { subject: row["content.subject"] ?? "Seven tools" },
			}
		: null;
}

mock.module("@updatenight/scraper", () => ({
	NewsletterSendError,
	SubscriberImportError,
	SubscriberImportStoppedError,
	newsletterOverview: (now: Date) => {
		record("newsletterOverview", now);
		return Promise.resolve({ counts: { active: 3 }, growth: [], issues: [] });
	},
	newsletterAutomation: () => ({ enabled: false, sendBlockedBy: ["off"] }),
	nextSendTimes: () => ({
		weekly: "2026-12-12T02:00:00.000Z",
		daily: "2026-12-05T12:00:00.000Z",
	}),
	issueDetail: (id: string) => Promise.resolve(issueOf(id)),
	// Rendering the email is async (the template renders React email).
	previewIssueHtml: (issue: { id: string }) =>
		Promise.resolve(`<html>${issue.id}</html>`),
	ensureIssueDraft: (kind: string, options: unknown) => {
		record("ensureIssueDraft", kind, options);
		return Promise.resolve({ issueId: ISSUE_ID, status: "made" });
	},
	makeFirstBanner: (id: string, options: unknown) => {
		record("makeFirstBanner", id, options);
		return Promise.resolve({ reason: "no bucket", status: "failed" });
	},
	makeBannerAgain: (id: string) => {
		record("makeBannerAgain", id);
		return Promise.resolve(answers.banner);
	},
	// The list of NEWSLETTER_TEST_RECIPIENTS holds TEST_RECIPIENT only.
	listedTestAddress: (to: string) => {
		if (to.trim().toLowerCase() !== TEST_RECIPIENT) {
			throw new NewsletterSendError(NOT_A_TEST_RECIPIENT);
		}
		return TEST_RECIPIENT;
	},
	sendIssueTest: (id: string, to: string) => {
		record("sendIssueTest", id, to);
		return answers.testError
			? Promise.reject(answers.testError)
			: Promise.resolve({ providerId: "p1" });
	},
	startIssueSend: (id: string) => {
		record("startIssueSend", id);
		return Promise.resolve(answers.send);
	},
	haltIssue: (id: string, reason: string) => {
		record("haltIssue", id, reason);
		return Promise.resolve(answers.halt);
	},
	removeReader,
	listSubscribers: (query: unknown) => {
		record("listSubscribers", query);
		return Promise.resolve({ subscribers: [], total: 0, page: 1 });
	},
	async *subscribersCsv() {
		yield "address,status\r\n";
		// The next line comes from the next batch of the cursor.
		await Promise.resolve();
		yield "ann@example.com,active\r\n";
	},
	parseSubscriberCsv: (text: string) => {
		if (answers.importError) {
			throw answers.importError;
		}
		return text.split("\n").map((email) => ({ email, disabled: false }));
	},
	importSubscribers: (
		rows: unknown[],
		source: string,
		options: { dryRun: boolean; mail: string }
	) => {
		record("importSubscribers", rows, source, options);
		auditsAtImport.push(structuredClone(audits));
		return answers.importStopped
			? Promise.reject(answers.importStopped)
			: Promise.resolve(importCounts(rows.length, options));
	},
	// The real one stores each new address pending and queues one
	// confirmation email for it (import-waitlist.test.ts in the scraper).
	importWaitlist: (options: { dryRun: boolean }) => {
		record("importWaitlist", options);
		auditsAtImport.push(structuredClone(audits));
		return answers.importStopped
			? Promise.reject(answers.importStopped)
			: Promise.resolve({
					...importCounts(4, { ...options, mail: "confirm" }),
					added: 1,
					existing: 3,
					confirmationsQueued: 1,
				});
	},
}));

const route = await import("./admin-newsletter.ts");
export const { streamOf } = route;

// The real API sets the user from the session; here a header picks the role.
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	const role = c.req.header("x-test-role");
	c.set("user", role ? { id: "u1", email: ADMIN_EMAIL, role } : null);
	c.set("twoStepCheck", async () => null);
	await next();
});
app.route("/", route.adminNewsletter);

export function call(
	path: string,
	init: { method?: string; body?: unknown; role?: string } = {}
) {
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
	};
	const role = init.role === undefined ? "admin" : init.role;
	if (role) {
		headers["x-test-role"] = role;
	}
	return app.request(path, {
		method: init.method ?? "GET",
		headers,
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
	});
}

/** Puts the rows and answers back before each test. */
export function resetAdminNewsletter() {
	issues.length = 0;
	issues.push(
		{ _id: ISSUE_ID, status: "draft" },
		{ _id: SENT_ID, status: "sent" }
	);
	readers.length = 0;
	readers.push(
		{ _id: READER_ID, status: "active" },
		{ _id: GONE_ID, status: "bounced" },
		{ _id: PENDING_ID, status: "pending" }
	);
	audits.length = 0;
	calls.length = 0;
	answers.send = { started: true };
	answers.testError = null;
	answers.halt = true;
	answers.importError = null;
	answers.importStopped = null;
	answers.auditError = null;
	answers.auditUpdateError = null;
	answers.banner = { banner: BANNER, status: "made" };
	answers.dbError = null;
	auditsAtImport.length = 0;
	auditIds.clear();
}
