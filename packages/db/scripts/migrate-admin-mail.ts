/**
 * Builds the unique indexes of the admin mail addresses (one address per
 * admin, one admin per handle). Run it before the Cloudflare values that turn
 * the admin Mail addresses page on are set. See src/admin-mail-migration.ts.
 *
 * Dry run (reads only, prints the plan):
 *   DATABASE_URL=... bun packages/db/scripts/migrate-admin-mail.ts
 * Apply:
 *   DATABASE_URL=... bun packages/db/scripts/migrate-admin-mail.ts --apply
 *
 * It only creates indexes and can run again safely. Nothing is dropped.
 */
import { MongoClient } from "mongodb";
import {
	type AdminMailIndexCollection,
	migrateAdminMailIndexes,
} from "../src/admin-mail-migration.ts";
import { AdminMailAddress } from "../src/models/admin-mail-address.model.ts";

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--apply")) {
	console.error("Usage: migrate-admin-mail.ts [--apply]");
	process.exit(1);
}
const apply = args.includes("--apply");

const uri = process.env.DATABASE_URL;
if (!uri) {
	console.error("DATABASE_URL is not set.");
	process.exit(1);
}

const LABELS = {
	ok: "unique index in place",
	create: apply ? "unique index created" : "would create a unique index",
	duplicates: "blocked: values held by more than one row",
	"not-unique": "blocked: an index exists but is not unique",
} as const;

let client: MongoClient | undefined;
let failed = false;
try {
	client = new MongoClient(uri);
	await client.connect();
	const db = client.db();
	const name = AdminMailAddress.collection.collectionName;
	// The URL can hold a password, so only the database name is printed.
	console.log(
		`Database ${db.databaseName}, ${name}: ${apply ? "applying" : "dry run (add --apply to create indexes)"}`
	);
	const report = await migrateAdminMailIndexes(
		db.collection(name) as unknown as AdminMailIndexCollection,
		{ apply }
	);
	for (const item of report.fields) {
		let detail = "";
		if (item.state === "duplicates") {
			detail = ` (${item.values})`;
		} else if (item.state === "not-unique") {
			detail = ` (${item.index})`;
		}
		console.log(`  ${item.field}: ${LABELS[item.state]}${detail}`);
	}
	const blocked = report.fields.some(
		(item) => item.state === "duplicates" || item.state === "not-unique"
	);
	if (blocked) {
		failed = true;
		console.error("Nothing was created. Fix the blocked fields and run again.");
	}
} catch (error) {
	failed = true;
	console.error(
		"Admin mail migration failed:",
		error instanceof Error ? error.message : String(error)
	);
} finally {
	await client?.close();
}
process.exit(failed ? 1 : 0);
