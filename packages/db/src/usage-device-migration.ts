/**
 * Lets one person store token usage from more than one computer. The unique
 * index of the usage days was owner, day, tool, model and project; it gets the
 * computer (`device`) as well. While the old index is there, the database
 * refuses a row of a second computer with the same day, tool, model and
 * project. Mongoose builds the new index on start but never drops an old one,
 * so this has to run before `un usage --sync` is turned on.
 *
 * The order keeps the rows unique at every moment: the rows without a computer
 * get "", the new index is built, and only then the old one goes. A second run
 * finds nothing to do. The work runs on a small collection interface that the
 * MongoDB driver's collections meet, so the unit tests run it on memory. The
 * script is scripts/migrate-usage-devices.ts.
 */

/** The unique key of a usage day, as the UsageDay model declares it. */
export const USAGE_DAY_KEY = {
	userId: 1,
	device: 1,
	day: 1,
	tool: 1,
	model: 1,
	project: 1,
} as const;

/** The unique key from before the computers. */
const OLD_KEY = ["userId", "day", "tool", "model", "project"];

const WITHOUT_DEVICE = { device: { $exists: false } };
const NAMESPACE_NOT_FOUND = 26;

export interface StoredIndex {
	key?: Record<string, unknown>;
	name?: string;
	unique?: boolean;
}

export interface UsageDeviceCollection {
	countDocuments(filter: Record<string, unknown>): Promise<number>;
	createIndex(
		keys: Record<string, 1>,
		options: { unique: true }
	): Promise<string>;
	dropIndex(name: string): Promise<unknown>;
	indexes(): Promise<StoredIndex[]>;
	updateMany(
		filter: Record<string, unknown>,
		update: Record<string, unknown>
	): Promise<unknown>;
}

export interface UsageDeviceReport {
	/** Whether the new index was missing. */
	buildsIndex: boolean;
	/** The name of the old index, or null when it is gone. */
	oldIndex: string | null;
	/** Rows that had no `device` field. */
	rowsWithoutDevice: number;
}

async function storedIndexes(
	collection: UsageDeviceCollection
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

function hasKey(index: StoredIndex, fields: readonly string[]): boolean {
	return Object.keys(index.key ?? {}).join() === fields.join();
}

/**
 * Reads what is there and, with `apply`, carries the change out. The report
 * says what the run found, so a dry run and the run after it say the same.
 */
export async function migrateUsageDevices(
	collection: UsageDeviceCollection,
	options: { apply: boolean }
): Promise<UsageDeviceReport> {
	const existing = await storedIndexes(collection);
	const current = existing.find((index) =>
		hasKey(index, Object.keys(USAGE_DAY_KEY))
	);
	if (current && !current.unique) {
		throw new Error(
			`The index ${current.name ?? "of the usage days"} is not unique. Nothing was changed.`
		);
	}
	const old = existing.find((index) => hasKey(index, OLD_KEY));
	const report: UsageDeviceReport = {
		buildsIndex: !current,
		oldIndex: old?.name ?? null,
		rowsWithoutDevice: await collection.countDocuments(WITHOUT_DEVICE),
	};
	if (!options.apply) {
		return report;
	}
	if (report.rowsWithoutDevice > 0) {
		await collection.updateMany(WITHOUT_DEVICE, { $set: { device: "" } });
	}
	if (report.buildsIndex) {
		await collection.createIndex({ ...USAGE_DAY_KEY }, { unique: true });
	}
	if (report.oldIndex) {
		await collection.dropIndex(report.oldIndex);
	}
	return report;
}
