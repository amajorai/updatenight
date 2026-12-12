/**
 * Builds the unique indexes of the admin mail addresses: one address per
 * admin (`userId`) and one admin per handle (`handle`). The second one is what
 * keeps two admins from taking the same address when they save at the same
 * time, so it has to exist before the feature is turned on. Mongoose also
 * builds schema indexes on start, but it does so in the background and only
 * logs a failure; this migration checks and reports.
 *
 * An index is only created, never dropped or changed. When a field already
 * holds the same value twice, or has an index that is not unique, nothing is
 * created and the report says so. The work runs on a small collection
 * interface that the MongoDB driver's collections meet, so the unit tests run
 * it on memory. The script is scripts/migrate-admin-mail.ts.
 */

export interface StoredIndex {
	key?: Record<string, unknown>;
	name?: string;
	unique?: boolean;
}

export interface AdminMailIndexCollection {
	aggregate(pipeline: Record<string, unknown>[]): {
		toArray(): Promise<Record<string, unknown>[]>;
	};
	createIndex(
		keys: Record<string, 1>,
		options: { name: string; unique: true }
	): Promise<string>;
	indexes(): Promise<StoredIndex[]>;
}

/** The unique fields, as the AdminMailAddress model declares them. */
export const ADMIN_MAIL_UNIQUE_FIELDS = ["userId", "handle"] as const;

export type FieldState =
	| { field: string; state: "ok" }
	| { field: string; state: "create" }
	| { field: string; state: "duplicates"; values: number }
	| { field: string; state: "not-unique"; index: string };

export interface AdminMailMigrationReport {
	/** Indexes created by this run; none in a dry run or when blocked. */
	created: string[];
	fields: FieldState[];
}

const NAMESPACE_NOT_FOUND = 26;

async function storedIndexes(
	collection: AdminMailIndexCollection
): Promise<StoredIndex[]> {
	try {
		return await collection.indexes();
	} catch (error) {
		// A collection that does not exist yet has no index.
		if ((error as { code?: number }).code === NAMESPACE_NOT_FOUND) {
			return [];
		}
		throw error;
	}
}

function onField(index: StoredIndex, field: string): boolean {
	const keys = Object.keys(index.key ?? {});
	return keys.length === 1 && keys[0] === field;
}

/** How many values of the field are held by more than one row. */
async function duplicateValues(
	collection: AdminMailIndexCollection,
	field: string
): Promise<number> {
	const rows = await collection
		.aggregate([
			{ $group: { _id: `$${field}`, count: { $sum: 1 } } },
			{ $match: { count: { $gt: 1 } } },
			{ $count: "values" },
		])
		.toArray();
	const values = rows[0]?.values;
	return typeof values === "number" ? values : 0;
}

async function fieldState(
	collection: AdminMailIndexCollection,
	existing: StoredIndex[],
	field: string
): Promise<FieldState> {
	const index = existing.find((item) => onField(item, field));
	if (index?.unique) {
		return { field, state: "ok" };
	}
	if (index) {
		return { field, state: "not-unique", index: index.name ?? field };
	}
	const values = await duplicateValues(collection, field);
	return values > 0
		? { field, state: "duplicates", values }
		: { field, state: "create" };
}

/**
 * Reads what is there and, with `apply`, creates the missing indexes. It
 * creates nothing while any field is blocked, so a run never leaves the
 * collection half done. Without `apply` the collection is only read.
 */
export async function migrateAdminMailIndexes(
	collection: AdminMailIndexCollection,
	options: { apply: boolean }
): Promise<AdminMailMigrationReport> {
	const existing = await storedIndexes(collection);
	const fields: FieldState[] = [];
	for (const field of ADMIN_MAIL_UNIQUE_FIELDS) {
		fields.push(await fieldState(collection, existing, field));
	}
	const blocked = fields.some(
		(item) => item.state === "duplicates" || item.state === "not-unique"
	);
	const created: string[] = [];
	if (options.apply && !blocked) {
		for (const item of fields) {
			if (item.state === "create") {
				created.push(
					await collection.createIndex(
						{ [item.field]: 1 },
						{ name: `${item.field}_1`, unique: true }
					)
				);
			}
		}
	}
	return { created, fields };
}
