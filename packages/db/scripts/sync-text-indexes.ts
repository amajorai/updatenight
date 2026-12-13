/**
 * Brings the text indexes of the catalog entries, the news and the community
 * posts in line with the weights the models define. Keyword search works on the old index too,
 * with the old ranking, so this is a deploy step and not needed for a start.
 *
 * Dry run (reads only, prints the plan):
 *   DATABASE_URL=... bun packages/db/scripts/sync-text-indexes.ts
 * Apply:
 *   DATABASE_URL=... bun packages/db/scripts/sync-text-indexes.ts --apply
 *
 * An index is dropped and built again only when its weights differ. While it
 * is rebuilt (a few seconds on the catalog) keyword search answers from the
 * name match alone, so run it at a quiet time.
 */
import { MongoClient } from "mongodb";
import {
	COMMUNITY_POST_TEXT_INDEX,
	CommunityPost,
} from "../src/models/community-post.model.ts";
import { ENTRY_TEXT_INDEX, Entry } from "../src/models/entry.model.ts";
import { NEWS_TEXT_INDEX, News } from "../src/models/news.model.ts";
import {
	syncTextIndex,
	type TextIndexCollection,
	type TextIndexSpec,
} from "../src/text-index-sync.ts";

const TARGETS: { collection: string; spec: TextIndexSpec }[] = [
	{ collection: Entry.collection.collectionName, spec: ENTRY_TEXT_INDEX },
	{ collection: News.collection.collectionName, spec: NEWS_TEXT_INDEX },
	{
		collection: CommunityPost.collection.collectionName,
		spec: COMMUNITY_POST_TEXT_INDEX,
	},
];

const uri = process.env.DATABASE_URL;
if (!uri) {
	console.error("DATABASE_URL is not set.");
	process.exit(1);
}
const apply = process.argv.includes("--apply");

let client: MongoClient | undefined;
let failed = false;
try {
	client = new MongoClient(uri);
	await client.connect();
	const db = client.db();
	// The URL can hold a password, so only the database name is printed.
	console.log(
		`Database ${db.databaseName}, ${apply ? "applying" : "dry run (add --apply to change indexes)"}`
	);
	for (const target of TARGETS) {
		const collection = db.collection(
			target.collection
		) as unknown as TextIndexCollection;
		const { applied, plan } = await syncTextIndex(collection, target.spec, {
			apply,
		});
		const weights = JSON.stringify(target.spec.weights);
		if (plan.action === "none") {
			console.log(`${target.collection}: text index up to date (${weights})`);
		} else if (plan.action === "create") {
			console.log(
				`${target.collection}: ${applied ? "created" : "would create"} the text index (${weights})`
			);
		} else {
			console.log(
				`${target.collection}: ${applied ? "dropped" : "would drop"} ${plan.drop} and ${applied ? "built" : "build"} it again with ${weights}`
			);
		}
	}
} catch (error) {
	failed = true;
	console.error(
		"Text index sync failed:",
		error instanceof Error ? error.message : String(error)
	);
} finally {
	await client?.close();
}
process.exit(failed ? 1 : 0);
