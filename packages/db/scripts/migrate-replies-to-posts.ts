/**
 * Moves the replies kept inside posts and item reactions (`comments`) into
 * the community posts collection, where a reply is a post, or back.
 * See src/replies-migration.ts for what each direction does.
 *
 * Plan (reads only, prints the counts):
 *   DATABASE_URL=... bun packages/db/scripts/migrate-replies-to-posts.ts --dry-run
 *   DATABASE_URL=... bun packages/db/scripts/migrate-replies-to-posts.ts --down --dry-run
 * Apply:
 *   DATABASE_URL=... bun packages/db/scripts/migrate-replies-to-posts.ts --up
 *   DATABASE_URL=... bun packages/db/scripts/migrate-replies-to-posts.ts --down
 *
 * Up can run again safely: replies already moved are skipped. Back up the
 * database first; down cannot bring back replies whose post was deleted
 * after the migration.
 */
import { MongoClient, ObjectId } from "mongodb";
import { BuilderProfile } from "../src/models/builder-profile.model.ts";
import { CommunityPost } from "../src/models/community-post.model.ts";
import { ItemReaction } from "../src/models/item-reaction.model.ts";
import {
	type MigrationCollection,
	type MigrationCollections,
	migrateDown,
	migrateUp,
} from "../src/replies-migration.ts";

const args = new Set(process.argv.slice(2));
const down = args.has("--down");
const apply = !args.has("--dry-run");
const known = ["--dry-run", "--up", "--down"];
if (
	[...args].some((arg) => !known.includes(arg)) ||
	(args.has("--up") && down) ||
	!(args.has("--up") || down || args.has("--dry-run"))
) {
	console.error(
		"Usage: migrate-replies-to-posts.ts --dry-run | --up | --down [--dry-run]"
	);
	process.exit(1);
}

const uri = process.env.DATABASE_URL;
if (!uri) {
	console.error("DATABASE_URL is not set.");
	process.exit(1);
}

const toId = (id: string): unknown =>
	ObjectId.isValid(id) && id.length === 24 ? new ObjectId(id) : id;

let client: MongoClient | undefined;
let failed = false;
try {
	client = new MongoClient(uri);
	await client.connect();
	const db = client.db();
	const collection = (name: string) =>
		db.collection(name) as unknown as MigrationCollection;
	const collections: MigrationCollections = {
		posts: collection(CommunityPost.collection.collectionName),
		profiles: collection(BuilderProfile.collection.collectionName),
		reactions: collection(ItemReaction.collection.collectionName),
		toId,
	};
	// The URL can hold a password, so only the database name is printed.
	console.log(
		`Database ${db.databaseName}: replies ${down ? "down" : "up"}, ${apply ? "applying" : "dry run"}`
	);
	const report = down
		? await migrateDown(collections, { apply })
		: await migrateUp(collections, { apply });
	for (const [key, value] of Object.entries(report)) {
		console.log(`  ${key}: ${value}`);
	}
	if (down && "repliesAfterMigration" in report) {
		console.log(
			`  ${report.repliesAfterMigration} replies written after the migration stay as posts (${report.orphanedAfterMigration} of them answer a migrated reply).`
		);
	}
} catch (error) {
	failed = true;
	console.error(
		"Replies migration failed:",
		error instanceof Error ? error.message : String(error)
	);
} finally {
	await client?.close();
}
process.exit(failed ? 1 : 0);
