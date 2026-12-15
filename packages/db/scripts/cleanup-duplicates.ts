/**
 * Archives repeat entries and news stories into the one they repeat, archives
 * clear junk entries and stores the dedupe keys. Nothing is deleted.
 *
 * Dry run (reads only, prints the plan):
 *   DATABASE_URL=... bun packages/db/scripts/cleanup-duplicates.ts
 * Apply:
 *   DATABASE_URL=... bun packages/db/scripts/cleanup-duplicates.ts --apply
 *
 * Production has no command line on the server: there the same run is
 * `POST /api/cron/dedupe-cleanup` (add `?apply=1` to apply).
 */
import { withMongo } from "../src/db-script.ts";
import { runDedupeCleanup } from "../src/dedupe-cleanup.ts";

const apply = process.argv.includes("--apply");

await withMongo(async () => {
	const report = await runDedupeCleanup({ apply });
	console.log(JSON.stringify(report, null, 2));
	if (!apply) {
		console.log("Dry run: nothing changed. Run again with --apply.");
	}
});
