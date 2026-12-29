/**
 * One-off backfill (#286): links each active digest reader that has no
 * account to the account with the same address, when that account's address
 * is verified. The site does the same from now on the first time such a
 * member opens a page with a signup field (GET /api/newsletter/me).
 *
 * A reader is linked only when all of this holds, else it is left as it is:
 * - the reader is active and linked to no account,
 * - exactly one account has the reader's address, and it is verified,
 * - that account has no reader linked to it yet.
 * An unverified account is never linked: anybody can make an account with
 * somebody else's address.
 *
 * Dry run (reads only, prints the counts):
 *   DATABASE_URL=... bun packages/db/scripts/link-digest-readers.ts
 * Apply:
 *   DATABASE_URL=... bun packages/db/scripts/link-digest-readers.ts --apply
 *
 * It only fills an empty account field and can run again safely. An account
 * that gets a reader while this runs counts as accountHasReader. Only
 * counts are printed, never an address.
 */
import { MongoClient, type ObjectId } from "mongodb";
import { isDuplicateKeyError } from "../src/duplicate-key.ts";

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--apply")) {
	console.error("Usage: link-digest-readers.ts [--apply]");
	process.exit(1);
}
const apply = args.includes("--apply");

const uri = process.env.DATABASE_URL;
if (!uri) {
	console.error("DATABASE_URL is not set.");
	process.exit(1);
}

interface ReaderDoc {
	_id: ObjectId;
	email: string;
}
interface UserDoc {
	_id: ObjectId;
	emailVerified?: boolean;
}

const client = new MongoClient(uri);
let failed = false;
try {
	await client.connect();
	const db = client.db();
	const readers = db.collection("newslettersubscribers");
	const users = db.collection("user");
	console.log(
		`Database ${db.databaseName}, ${apply ? "applying" : "dry run (add --apply to link)"}`
	);
	const counts = {
		activeReaders: await readers.countDocuments({ status: "active" }),
		linkedBefore: await readers.countDocuments({
			status: "active",
			userId: { $exists: true },
		}),
		unlinked: 0,
		noAccount: 0,
		unverified: 0,
		accountHasReader: 0,
		linked: 0,
	};
	const unlinked = await readers
		.find<ReaderDoc>(
			{ status: "active", userId: { $exists: false } },
			{ projection: { email: 1 } }
		)
		.toArray();
	counts.unlinked = unlinked.length;
	for (const reader of unlinked) {
		const matches = await users
			.find<UserDoc>(
				{ email: reader.email },
				{ projection: { emailVerified: 1 } }
			)
			.limit(2)
			.toArray();
		const account = matches.length === 1 ? matches[0] : undefined;
		if (!account) {
			counts.noAccount++;
			continue;
		}
		if (account.emailVerified !== true) {
			counts.unverified++;
			continue;
		}
		if (await readers.countDocuments({ userId: account._id }, { limit: 1 })) {
			counts.accountHasReader++;
			continue;
		}
		if (apply) {
			const result = await readers
				.updateOne(
					{
						_id: reader._id,
						email: reader.email,
						status: "active",
						userId: { $exists: false },
					},
					{ $set: { userId: account._id } }
				)
				.catch((error: unknown) => {
					if (isDuplicateKeyError(error)) {
						return null;
					}
					throw error;
				});
			if (result) {
				counts.linked += result.modifiedCount;
			} else {
				counts.accountHasReader++;
			}
		} else {
			counts.linked++;
		}
	}
	console.log(
		JSON.stringify({
			...counts,
			linkedAfter: await readers.countDocuments({
				status: "active",
				userId: { $exists: true },
			}),
		})
	);
} catch (error) {
	failed = true;
	console.error(error instanceof Error ? error.message : error);
} finally {
	await client.close();
}
if (failed) {
	process.exit(1);
}
