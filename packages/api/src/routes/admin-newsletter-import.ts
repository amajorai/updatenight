/**
 * The imports of the admin newsletter API: an uploaded list (the Substack
 * export) and the site's old "Get the digest" waitlist. Mounted by
 * admin-newsletter.ts, behind the admin role.
 *
 * A list is read in memory and never stored: not the file, not a row, not
 * an address, in no file, log, audit line or error. Every run, dry or not,
 * writes one audit line with who, when, from where and the counts.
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
import { audit } from "./admin-newsletter-audit.ts";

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

interface ImportRun {
	dryRun: boolean;
	/** What the audit line says of the run, apart from its counts. */
	meta: Record<string, unknown>;
	/** Reads the list and imports it; the scraper's import errors pass. */
	run: () => Promise<SubscriberImportResult>;
}

/**
 * Runs an import and answers it: the counts, or an import error's own
 * words, which hold counts and never a row. One audit line per run.
 */
async function answerImport(c: Context<AppEnv>, spec: ImportRun) {
	const { SubscriberImportError, SubscriberImportStoppedError } = await import(
		"@updatenight/scraper"
	);
	try {
		const result = await spec.run();
		await audit(c, spec.dryRun ? "import.dry-run" : "import", undefined, {
			...spec.meta,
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
				...spec.meta,
				written: error.written,
			});
			return c.json({ error: error.message }, 503);
		}
		throw error;
	}
}

adminNewsletterImport.post(
	"/newsletter/import",
	zValidator("json", importSchema, refusedBody),
	async (c) => {
		await connectedDb();
		const { csv, dryRun, mail, source } = c.req.valid("json");
		return await answerImport(c, {
			dryRun,
			meta: { source, bytes: csv.length, dryRun, mail },
			run: async () => {
				const { importSubscribers, parseSubscriberCsv } = await import(
					"@updatenight/scraper"
				);
				return await importSubscribers(parseSubscriberCsv(csv), source, {
					dryRun,
					mail,
				});
			},
		});
	}
);

// A waitlist address never joins by the import: each new one is stored
// pending and gets one confirmation email, and nothing else.
adminNewsletterImport.post(
	"/newsletter/import/waitlist",
	zValidator("json", waitlistImportSchema, refusedBody),
	async (c) => {
		await connectedDb();
		const { dryRun } = c.req.valid("json");
		return await answerImport(c, {
			dryRun,
			meta: { source: "waitlist", dryRun, mail: "confirm" },
			run: async () => {
				const { importWaitlist } = await import("@updatenight/scraper");
				return await importWaitlist({ dryRun });
			},
		});
	}
);

export { adminNewsletterImport };
