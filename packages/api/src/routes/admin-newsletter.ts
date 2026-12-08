/**
 * Admin routes of the newsletter: the numbers, the issues (read, edit a
 * draft, test, send, stop), the readers (list, remove, export) and the
 * imports. Mounted under the admin router, which checks the admin role.
 * Every change writes an AuditLog row.
 */
import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import {
	IMPORT_MAIL_CHOICES,
	NEWSLETTER_KINDS,
	SUBSCRIBER_STATUSES,
} from "@updatenight/types/newsletter";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const adminNewsletter = new Hono<AppEnv>();
// The admin router checks the role before these routes; they carry the same
// guard themselves too, so they never answer without it.
for (const path of ["/newsletter", "/newsletter/*"]) {
	adminNewsletter.use(path, requireRoleMiddleware("admin"));
}

/** Limits of the words an admin may write into a draft. */
export const ISSUE_TEXT_LIMITS = {
	subject: 150,
	preheader: 200,
	intro: 1500,
} as const;

/** The 8 MB file limit of an import, in characters of the JSON text. */
const MAX_IMPORT_CHARS = 8 * 1024 * 1024;

// A subject and preheader go into mail headers and the inbox line: one
// line, no control characters.
const ONE_LINE_RE = /^[^\p{Cc}]*$/u;
// An intro may have paragraphs, but no other control characters.
const PARAGRAPHS_RE = /^(?:[^\p{Cc}]|\n)*$/u;
const LINE_BREAK_RE = /\r\n?/g;

function oneLine(max: number) {
	return z
		.string()
		.trim()
		.max(max)
		.regex(ONE_LINE_RE, "Use one line without control characters");
}

export const issuePatchSchema = z
	.object({
		subject: oneLine(ISSUE_TEXT_LIMITS.subject).min(1).optional(),
		preheader: oneLine(ISSUE_TEXT_LIMITS.preheader).optional(),
		intro: z
			.string()
			.transform((text) => text.replace(LINE_BREAK_RE, "\n").trim())
			.pipe(
				z
					.string()
					.max(ISSUE_TEXT_LIMITS.intro)
					.regex(PARAGRAPHS_RE, "Remove control characters")
			)
			.optional(),
	})
	.strict()
	.refine(
		(value) => Object.values(value).some((field) => field !== undefined),
		"Nothing to change"
	);

const draftSchema = z
	.object({ kind: z.enum(NEWSLETTER_KINDS), replace: z.boolean().optional() })
	.strict();

const subscriberQuerySchema = z.object({
	q: z.string().max(254).optional(),
	status: z.enum(SUBSCRIBER_STATUSES).optional(),
	page: z.coerce.number().int().min(1).max(10_000).optional(),
	pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

const subscriberPatchSchema = z
	.object({ status: z.literal("unsubscribed") })
	.strict();

const importSchema = z
	.object({
		csv: z.string().min(1).max(MAX_IMPORT_CHARS),
		source: z.enum(["substack", "admin"]),
		// A dry run counts and writes nothing; a run without it writes.
		dryRun: z.boolean(),
		// No email unless the admin asks for confirmation emails on this run.
		mail: z.enum(IMPORT_MAIL_CHOICES).default("none"),
	})
	.strict();

const waitlistImportSchema = z.object({ dryRun: z.boolean() }).strict();

const idParamSchema = z.object({
	id: z.string().refine(isObjectId, "Not an id"),
});

function notFound(c: Context) {
	return c.json({ error: "Not found" }, 404);
}

/** The signed-in admin (the admin router guarantees one). */
function adminOf(c: Context<AppEnv>): { email: string; id: string } {
	const user = c.get("user");
	if (!user) {
		throw new Error("The admin guard did not run");
	}
	return { id: user.id, email: user.email };
}

async function audit(
	c: Context<AppEnv>,
	action: string,
	targetId: string | undefined,
	meta: Record<string, unknown> = {}
): Promise<void> {
	const { AuditLog } = await connectedDb();
	await AuditLog.create({
		actorId: adminOf(c).id,
		action: `newsletter.${action}`,
		targetId,
		meta,
	});
}

/** A NewsletterSendError becomes a 409 with its plain message. */
async function sendErrorAnswer(c: Context<AppEnv>, error: unknown) {
	const { NewsletterSendError } = await import("@updatenight/scraper");
	if (error instanceof NewsletterSendError) {
		return c.json({ error: error.message }, 409);
	}
	throw error;
}

/** Ids of the route are checked here, so a bad one is a 404, not a 400. */
const idParam = zValidator("param", idParamSchema, (result, c) => {
	if (!result.success) {
		return notFound(c);
	}
});

adminNewsletter.get("/newsletter", async (c) => {
	await connectedDb();
	const { newsletterAutomation, newsletterOverview, nextSendTimes } =
		await import("@updatenight/scraper");
	const now = new Date();
	const core = await newsletterOverview(now);
	return c.json({
		...core,
		automation: newsletterAutomation(),
		next: nextSendTimes(now),
	});
});

adminNewsletter.get("/newsletter/issues/:id", idParam, async (c) => {
	await connectedDb();
	const { issueDetail, previewIssueHtml } = await import(
		"@updatenight/scraper"
	);
	const issue = await issueDetail(c.req.valid("param").id);
	if (!issue) {
		return notFound(c);
	}
	return c.json({ ...issue, html: await previewIssueHtml(issue) });
});

adminNewsletter.patch(
	"/newsletter/issues/:id",
	idParam,
	zValidator("json", issuePatchSchema),
	async (c) => {
		const { NewsletterIssue } = await connectedDb();
		const { id } = c.req.valid("param");
		const body = c.req.valid("json");
		const set: Record<string, string> = { editedBy: adminOf(c).id };
		for (const field of ["subject", "preheader", "intro"] as const) {
			const value = body[field];
			if (value !== undefined) {
				set[`content.${field}`] = value;
			}
		}
		// Only a draft changes: the filter holds the status, so a send that
		// starts at the same moment is never edited under it.
		const updated = await NewsletterIssue.findOneAndUpdate(
			{ _id: id, status: "draft" },
			{ $set: set },
			{ new: true }
		).lean();
		if (!updated) {
			const exists = await NewsletterIssue.exists({ _id: id });
			return exists
				? c.json({ error: "Only a draft can be edited" }, 409)
				: notFound(c);
		}
		await audit(c, "issue.edit", id, { fields: Object.keys(body) });
		const { issueDetail } = await import("@updatenight/scraper");
		return c.json(await issueDetail(id));
	}
);

adminNewsletter.post(
	"/newsletter/issues/draft",
	zValidator("json", draftSchema),
	async (c) => {
		await connectedDb();
		const { ensureIssueDraft } = await import("@updatenight/scraper");
		const { kind, replace } = c.req.valid("json");
		try {
			const result = await ensureIssueDraft(kind, {
				replaceDraft: replace === true,
			});
			await audit(
				c,
				replace ? "issue.rebuild" : "issue.draft",
				result.issueId,
				{
					kind,
					status: result.status,
				}
			);
			return c.json(result);
		} catch (error) {
			return await sendErrorAnswer(c, error);
		}
	}
);

/** Whether an issue with this id is stored. */
async function knownIssue(id: string): Promise<boolean> {
	const { NewsletterIssue } = await connectedDb();
	return (await NewsletterIssue.exists({ _id: id })) !== null;
}

/**
 * The lines of a generator as a byte stream. A failure part way errors the
 * stream, so the download fails instead of ending early as if complete.
 */
export function streamOf(lines: AsyncGenerator<string>): ReadableStream {
	const encoder = new TextEncoder();
	return new ReadableStream({
		async pull(controller) {
			const next = await lines.next();
			if (next.done) {
				controller.close();
			} else {
				controller.enqueue(encoder.encode(next.value));
			}
		},
		async cancel() {
			await lines.return(undefined);
		},
	});
}

adminNewsletter.post("/newsletter/issues/:id/test", idParam, async (c) => {
	const { id } = c.req.valid("param");
	if (!(await knownIssue(id))) {
		return notFound(c);
	}
	const { sendIssueTest } = await import("@updatenight/scraper");
	try {
		// Always the signed-in admin's own address: a test never goes to an
		// address taken from the request.
		const { providerId } = await sendIssueTest(id, adminOf(c).email);
		await audit(c, "issue.test", id);
		return c.json({ ok: true, providerId });
	} catch (error) {
		return await sendErrorAnswer(c, error);
	}
});

adminNewsletter.post("/newsletter/issues/:id/send", idParam, async (c) => {
	const { id } = c.req.valid("param");
	if (!(await knownIssue(id))) {
		return notFound(c);
	}
	const { startIssueSend } = await import("@updatenight/scraper");
	try {
		const result = await startIssueSend(id);
		if (!result.started) {
			return c.json({ error: result.reason ?? "The send did not start" }, 409);
		}
		await audit(c, "issue.send", id);
		return c.json({ ok: true, started: true });
	} catch (error) {
		return await sendErrorAnswer(c, error);
	}
});

adminNewsletter.post("/newsletter/issues/:id/halt", idParam, async (c) => {
	const { id } = c.req.valid("param");
	if (!(await knownIssue(id))) {
		return notFound(c);
	}
	const { haltIssue } = await import("@updatenight/scraper");
	try {
		const halted = await haltIssue(id, "stopped by an admin");
		if (!halted) {
			return c.json({ error: "This issue is not going out" }, 409);
		}
		await audit(c, "issue.halt", id);
		return c.json({ ok: true });
	} catch (error) {
		return await sendErrorAnswer(c, error);
	}
});

adminNewsletter.get(
	"/newsletter/subscribers",
	zValidator("query", subscriberQuerySchema),
	async (c) => {
		await connectedDb();
		const { listSubscribers } = await import("@updatenight/scraper");
		return c.json(await listSubscribers(c.req.valid("query")));
	}
);

adminNewsletter.get("/newsletter/subscribers.csv", async (c) => {
	await connectedDb();
	const { subscribersCsv } = await import("@updatenight/scraper");
	await audit(c, "subscribers.export", undefined);
	const day = new Date().toISOString().slice(0, 10);
	return c.body(streamOf(subscribersCsv()), 200, {
		"Content-Type": "text/csv; charset=utf-8",
		"Content-Disposition": `attachment; filename="update-night-subscribers-${day}.csv"`,
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff",
	});
});

adminNewsletter.patch(
	"/newsletter/subscribers/:id",
	idParam,
	zValidator("json", subscriberPatchSchema),
	async (c) => {
		await connectedDb();
		const { removeReader } = await import("@updatenight/scraper");
		const { id } = c.req.valid("param");
		// The removal is the reader's own unsubscribe, done for them: for a
		// reader who never confirmed it keeps the refusal, so the next
		// stranger who types the address into the form cannot undo it.
		const removal = await removeReader(id);
		if (removal === "missing") {
			return notFound(c);
		}
		if (removal === "kept") {
			return c.json({ error: "This reader already gets no email" }, 409);
		}
		await audit(c, "subscriber.remove", id);
		return c.json({ ok: true, status: "unsubscribed" });
	}
);

// The uploaded list is read in memory and never stored: not the file, not a
// row, not an address, in no file, log, audit line or error. A refused body
// is answered without the validator's details, which can quote a value.
adminNewsletter.post(
	"/newsletter/import",
	zValidator("json", importSchema, (result, c) => {
		if (!result.success) {
			return c.json({ error: "Invalid request" }, 400);
		}
	}),
	async (c) => {
		await connectedDb();
		const {
			importSubscribers,
			parseSubscriberCsv,
			SubscriberImportError,
			SubscriberImportStoppedError,
		} = await import("@updatenight/scraper");
		const { csv, dryRun, mail, source } = c.req.valid("json");
		const run = { source, bytes: csv.length, dryRun, mail };
		try {
			const result = await importSubscribers(parseSubscriberCsv(csv), source, {
				dryRun,
				mail,
			});
			// One line per run, dry or not: who, when, from where and the
			// counts. Never an address.
			await audit(c, dryRun ? "import.dry-run" : "import", undefined, {
				...run,
				...result,
			});
			return c.json(result);
		} catch (error) {
			if (error instanceof SubscriberImportError) {
				return c.json({ error: error.message }, 400);
			}
			if (error instanceof SubscriberImportStoppedError) {
				// The run's one line, with what surely went in.
				await audit(c, "import.stopped", undefined, {
					...run,
					written: error.written,
				});
				return c.json({ error: error.message }, 503);
			}
			throw error;
		}
	}
);

adminNewsletter.post(
	"/newsletter/import/waitlist",
	zValidator("json", waitlistImportSchema),
	async (c) => {
		await connectedDb();
		const { importWaitlist } = await import("@updatenight/scraper");
		const { dryRun } = c.req.valid("json");
		const result = await importWaitlist({ dryRun });
		await audit(c, dryRun ? "import.dry-run" : "import", undefined, {
			source: "waitlist",
			...result,
		});
		return c.json(result);
	}
);

export { adminNewsletter };
