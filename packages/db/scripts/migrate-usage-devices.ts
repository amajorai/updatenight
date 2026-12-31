/**
 * Gives the unique index of the token usage days the computer they came from,
 * so one person can sync from more than one. Run it before USAGE_SYNC_ENABLED
 * is set to true. See src/usage-device-migration.ts.
 *
 * Dry run (reads only, prints the plan):
 *   DATABASE_URL=... bun packages/db/scripts/migrate-usage-devices.ts
 * Apply:
 *   DATABASE_URL=... bun packages/db/scripts/migrate-usage-devices.ts --apply
 *
 * It can run again safely. No row is deleted.
 */
import { MongoClient } from "mongodb";
import { UsageDay } from "../src/models/usage-day.model.ts";
import {
	migrateUsageDevices,
	type UsageDeviceCollection,
} from "../src/usage-device-migration.ts";

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--apply")) {
	console.error("Usage: migrate-usage-devices.ts [--apply]");
	process.exit(1);
}
const apply = args.includes("--apply");

const uri = process.env.DATABASE_URL;
if (!uri) {
	console.error("DATABASE_URL is not set.");
	process.exit(1);
}

let client: MongoClient | undefined;
let failed = false;
try {
	client = new MongoClient(uri);
	await client.connect();
	const db = client.db();
	const name = UsageDay.collection.collectionName;
	// The URL can hold a password, so only the database name is printed.
	console.log(
		`Database ${db.databaseName}, ${name}: ${apply ? "applying" : "dry run (add --apply to change it)"}`
	);
	const report = await migrateUsageDevices(
		db.collection(name) as unknown as UsageDeviceCollection,
		{ apply }
	);
	const verb = apply ? "" : "would be ";
	console.log(`  rows without a computer: ${report.rowsWithoutDevice}`);
	console.log(
		`  new unique index: ${report.buildsIndex ? `${verb}built` : "in place"}`
	);
	console.log(
		`  old unique index: ${report.oldIndex ? `${verb}dropped (${report.oldIndex})` : "gone"}`
	);
} catch (error) {
	failed = true;
	console.error(
		"Usage device migration failed:",
		error instanceof Error ? error.message : String(error)
	);
} finally {
	await client?.close();
}
process.exit(failed ? 1 : 0);
