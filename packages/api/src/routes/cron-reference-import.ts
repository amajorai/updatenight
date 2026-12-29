import { type Context, Hono } from "hono";

/**
 * POST /cron/reference-import: adds tools linked in public posts and
 * projects to the directory. Behind the cron credential of cron.ts.
 *
 * - dryRun=1    only counts: no write, no page opened, no AI. Works while
 *               REFERENCE_IMPORT_ENABLED is off.
 * - backfill=1  every public link there is, instead of the last days only.
 * - limit=N     most links of this run, 1 to 200.
 *
 * A real run answers its job id at once; the admin Scrape page shows the job.
 */
export const referenceImportCron = new Hono();

const WHOLE_NUMBER_RE = /^\d{1,4}$/;

/** A 0 or 1 of the query: false when missing, null when it is neither. */
function flagOf(c: Context, name: string): boolean | null {
	const value = c.req.query(name) ?? "0";
	return value === "0" || value === "1" ? value === "1" : null;
}

referenceImportCron.post("/reference-import", async (c) => {
	const dryRun = flagOf(c, "dryRun");
	const backfill = flagOf(c, "backfill");
	if (dryRun === null || backfill === null) {
		return c.json({ error: "dryRun and backfill must be 0 or 1" }, 400);
	}
	const {
		countReferences,
		MAX_REFERENCE_LIMIT,
		ReferenceImportBusyError,
		ReferenceImportOffError,
		startReferenceImport,
	} = await import("@updatenight/scraper");
	const asked = c.req.query("limit");
	const limit = asked === undefined ? undefined : Number(asked);
	if (
		asked !== undefined &&
		!(
			WHOLE_NUMBER_RE.test(asked) &&
			Number(asked) >= 1 &&
			Number(asked) <= MAX_REFERENCE_LIMIT
		)
	) {
		return c.json(
			{
				error: `limit must be a whole number from 1 to ${MAX_REFERENCE_LIMIT}`,
			},
			400
		);
	}
	const options = { backfill, limit };
	try {
		if (dryRun) {
			const counts = await countReferences(options);
			return c.json({ ok: true, dryRun: true, ...counts });
		}
		const { jobId } = await startReferenceImport(
			backfill ? "backfill" : "hand",
			options
		);
		return c.json({ ok: true, jobId });
	} catch (error) {
		if (error instanceof ReferenceImportOffError) {
			return c.json({ ok: false, skipped: error.message });
		}
		if (error instanceof ReferenceImportBusyError) {
			return c.json(
				{ ok: false, error: error.message, jobId: error.jobId },
				409
			);
		}
		const message = error instanceof Error ? error.message : String(error);
		return c.json({ ok: false, error: message }, 500);
	}
});
