/**
 * The imports of the admin newsletter API: an uploaded list (the Substack
 * export) and the site's old "Get the digest" waitlist. Mounted by
 * admin-newsletter.ts, behind the admin role.
 *
 * A list is read in memory and never stored: not the file, not a row, not
 * an address, in no file, log, audit line or error. Every run, dry or not,
 * has one audit line with who, when, from where and the counts. A run that
 * writes has its line before its first write: without the line it does not
 * start, and the counts are added to the same line when it ends.
 */
import { zValidator } from "@hono/zod-validator";
import {
	IMPORT_MAIL_CHOICES,
	type SubscriberImportResult,
} from "@updatenight/types/newsletter";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import {
	type AuditLine,
	audit,
	openAuditLine,
} from "./admin-newsletter-audit.ts";

const adminNewsletterImport = new Hono<AppEnv>();
// The admin router and admin-newsletter.ts check the role before these
// routes; they carry the same guard themselves too.
adminNewsletterImport.use(
	"/newsletter/import/*",
	requireRoleMiddleware("admin")
);
adminNewsletterImport.use("/newsletter/import", requireRoleMiddleware("admin"));

/** The 8 MB file limit of an import, in characters of the JSON text. */
const MAX_IMPORT_CHARS = 8 * 1024 * 1024;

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

/** A refused body is answered without the validator's details: they can quote a value. */
function refusedBody(result: { success: boolean }, c: Context) {
	if (!result.success) {
		return c.json({ error: "Invalid request" }, 400);
	}
}

interface ImportRun<Rows> {
	dryRun: boolean;
	/** What the audit line says of the run, apart from its counts. */
	meta: Record<string, unknown>;
	/**
	 * Reads the list without touching the reader list. A list that cannot
	 * be read (SubscriberImportError) is refused here, before any line.
	 */
	read: () => Promise<Rows> | Rows;
	/** Imports the rows; the scraper's import errors pass. */
	run: (rows: Rows) => Promise<SubscriberImportResult>;
}

/**
 * The answer for a failure that is not one of the scraper's import errors.
 * Fixed words and a count: the failure's own message is never passed on,
 * logged or kept, because a database error can quote an address of the
 * list. `written` is null when the failure came while the list was written.
 */
export function unexpectedStopWords(written: number | null): string {
	const count = written === null ? "an unknown number of" : String(written);
	return `The import stopped at an unexpected error with ${count} new readers written. Run it again: what is written stays, and nobody is added twice`;
}

/** The answer for a run whose audit line could not be written first. */
export const NOT_STARTED_WORDS =
	"The import did not start: its audit line could not be written. Nothing was changed. Try again in a minute";

/** Says in the log, in fixed words, that an audit line is missing or unfinished. */
function auditFault(what: string): void {
	// The failure's own words are not logged: they are not needed, and no
	// message of an import's failure is ever printed.
	console.error(`[newsletter] the audit line of ${what}`);
}

/**
 * The audit line of a run that stopped: the run's own line when it has one,
 * else a new one. When it cannot be written, the log says so and the answer
 * goes out anyway.
 */
async function auditStopped(
	c: Context<AppEnv>,
	line: AuditLine | null,
	meta: Record<string, unknown>
): Promise<void> {
	try {
		if (line) {
			await line.finish("import.stopped", meta);
		} else {
			await audit(c, "import.stopped", undefined, meta);
		}
	} catch {
		auditFault("a stopped import could not be written");
	}
}

/** The line of a run that ended well: the counts go on the run's own line. */
async function auditDone(
	c: Context<AppEnv>,
	line: AuditLine | null,
	dryRun: boolean,
	meta: Record<string, unknown>
): Promise<void> {
	if (!line) {
		await audit(c, dryRun ? "import.dry-run" : "import", undefined, meta);
		return;
	}
	try {
		await line.finish("import", meta);
	} catch {
		// The run is done and has its line from before the first write; only
		// its counts are missing there. The admin still gets the result.
		auditFault("an import could not be completed with its counts");
	}
}

/**
 * Runs an import and answers it: the counts, or words that hold counts and
 * never a row. Whatever fails, the answer and the audit line are made here;
 * nothing of an import reaches the server's error handler, which answers
 * and logs an error's own message.
 */
async function answerImport<Rows>(c: Context<AppEnv>, spec: ImportRun<Rows>) {
	const { SubscriberImportError, SubscriberImportStoppedError } = await import(
		"@updatenight/scraper"
	);
	// What is surely known of the new readers written, for an unexpected
	// failure: none before the run, unknown during a run that writes, the
	// run's own count after it.
	let written: number | null = 0;
	let line: AuditLine | null = null;
	try {
		await connectedDb();
		const rows = await spec.read();
		if (!spec.dryRun) {
			// Before the first write. A dry run writes nothing and gets its one
			// line at the end.
			try {
				line = await openAuditLine(c, "import", spec.meta);
			} catch {
				auditFault("an import could not be written, so it did not start");
				return c.json({ error: NOT_STARTED_WORDS }, 503);
			}
			written = null;
		}
		const result = await spec.run(rows);
		written = spec.dryRun ? 0 : result.added;
		await auditDone(c, line, spec.dryRun, { ...spec.meta, ...result });
		return c.json(result);
	} catch (error) {
		if (error instanceof SubscriberImportError) {
			// A list that cannot be read or is too long: its words name the
			// fault, never a row. Nothing was written.
			if (line) {
				await auditStopped(c, line, { ...spec.meta, written: 0 });
			}
			return c.json({ error: error.message }, 400);
		}
		const known = error instanceof SubscriberImportStoppedError;
		const count = known ? error.written : written;
		// The run's one line, with what surely went in.
		await auditStopped(c, line, { ...spec.meta, written: count });
		return c.json(
			{ error: known ? error.message : unexpectedStopWords(count) },
			503
		);
	}
}

adminNewsletterImport.post(
	"/newsletter/import",
	zValidator("json", importSchema, refusedBody),
	async (c) => {
		const { csv, dryRun, mail, source } = c.req.valid("json");
		const { importSubscribers, parseSubscriberCsv } = await import(
			"@updatenight/scraper"
		);
		return await answerImport(c, {
			dryRun,
			// The length of the list in characters; never anything of its text.
			meta: { source, characters: csv.length, dryRun, mail },
			read: () => parseSubscriberCsv(csv),
			run: (rows) => importSubscribers(rows, source, { dryRun, mail }),
		});
	}
);

// A waitlist address never joins by the import: each new one is stored
// pending and gets one confirmation email, and nothing else.
adminNewsletterImport.post(
	"/newsletter/import/waitlist",
	zValidator("json", waitlistImportSchema, refusedBody),
	async (c) => {
		const { dryRun } = c.req.valid("json");
		const { importWaitlist } = await import("@updatenight/scraper");
		return await answerImport(c, {
			dryRun,
			meta: { source: "waitlist", dryRun, mail: "confirm" },
			// The waitlist is read by the run itself, from the database.
			read: () => null,
			run: () => importWaitlist({ dryRun }),
		});
	}
);

export { adminNewsletterImport };
