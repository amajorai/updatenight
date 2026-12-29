/**
 * One newsletter reader per account, as a rule of the database (#282).
 *
 * The rule is a unique index on the account id of a reader. MongoDB refuses
 * to build it while two readers name the same account, so this looks for
 * those first. When there are any it says how many, and changes nothing: which
 * of two readers is the right one is for a person to decide. The next start
 * of the server looks again.
 *
 * It is not in the schema on purpose. Mongoose builds the indexes of a schema
 * by itself and would fail on every start while there are duplicates.
 */

/** The parts of the readers collection this needs. */
export interface ReaderIndexCollection {
	aggregate(pipeline: Record<string, unknown>[]): {
		toArray(): Promise<unknown[]>;
	};
	createIndex(
		keys: Record<string, 1>,
		options: Record<string, unknown>
	): Promise<string>;
}

export type ReaderIndexResult =
	| { state: "ready" }
	| { accounts: number; state: "duplicates" }
	| { state: "failed" };

export const READER_ACCOUNT_INDEX = "userId_one_reader_per_account";

/**
 * Only readers with an account. The older index of the schema has the same
 * key with `$exists`; a different filter lets both be there.
 */
export const HAS_ACCOUNT = { userId: { $type: "objectId" } } as const;

/** How many accounts have more than one reader. */
async function accountsWithMoreReaders(
	collection: ReaderIndexCollection
): Promise<number> {
	const [row] = await collection
		.aggregate([
			{ $match: HAS_ACCOUNT },
			{ $group: { _id: "$userId", readers: { $sum: 1 } } },
			{ $match: { readers: { $gt: 1 } } },
			{ $count: "accounts" },
		])
		.toArray();
	const count = (row as { accounts?: unknown } | undefined)?.accounts;
	return typeof count === "number" ? count : 0;
}

/**
 * Makes the unique index when no account has two readers. Never throws and
 * never removes a row, and running it again when the index is there does
 * nothing. The log lines hold counts only, never an address or an id.
 */
export async function ensureReaderAccountIndex(
	collection: ReaderIndexCollection,
	log: (line: string) => void
): Promise<ReaderIndexResult> {
	try {
		const accounts = await accountsWithMoreReaders(collection);
		if (accounts > 0) {
			log(
				`One reader per account is not a database rule yet: ${accounts} ${accounts === 1 ? "account has" : "accounts have"} more than one reader. Nothing was changed. Unlink the extra readers by hand and start the server again.`
			);
			return { state: "duplicates", accounts };
		}
		await collection.createIndex(
			{ userId: 1 },
			{
				name: READER_ACCOUNT_INDEX,
				partialFilterExpression: HAS_ACCOUNT,
				unique: true,
			}
		);
		return { state: "ready" };
	} catch (error) {
		// The message of a duplicate key error names the value, so only its
		// code is logged.
		const code = (error as { code?: unknown } | null)?.code;
		log(
			`The index for one reader per account could not be made (code ${typeof code === "number" ? code : "unknown"}). Nothing was changed, and the next start tries again.`
		);
		return { state: "failed" };
	}
}
