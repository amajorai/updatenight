// Brings the text index of a collection in line with the weights the model
// defines. MongoDB allows one text index per collection and refuses to change
// the weights of an existing one, so a change of weights means dropping the
// index and building it again. Between the two steps `$text` queries on the
// collection fail, so this runs from `scripts/sync-text-indexes.ts` at deploy
// time and never from a request.

export interface TextIndexSpec {
	readonly fields: Readonly<Record<string, "text">>;
	readonly weights: Readonly<Record<string, number>>;
}

export interface StoredIndex {
	key?: Record<string, unknown>;
	name?: string;
	weights?: Record<string, number>;
}

// The three calls of a MongoDB collection that the sync needs.
export interface TextIndexCollection {
	createIndex(
		fields: Record<string, "text">,
		options: { weights: Record<string, number> }
	): Promise<string>;
	dropIndex(name: string): Promise<unknown>;
	indexes(): Promise<StoredIndex[]>;
}

export type TextIndexPlan =
	| { action: "none"; index: string }
	| { action: "create" }
	| { action: "replace"; drop: string };

export interface TextIndexSyncResult {
	applied: boolean;
	plan: TextIndexPlan;
}

const NAMESPACE_NOT_FOUND = 26;

function isTextIndex(index: StoredIndex): boolean {
	return index.key?._fts === "text";
}

function sameWeights(
	stored: Record<string, number> | undefined,
	wanted: Readonly<Record<string, number>>
): boolean {
	if (!stored) {
		return false;
	}
	const storedFields = Object.keys(stored);
	const wantedFields = Object.keys(wanted);
	return (
		storedFields.length === wantedFields.length &&
		wantedFields.every((field) => stored[field] === wanted[field])
	);
}

function checkSpec(spec: TextIndexSpec): void {
	const fields = Object.keys(spec.fields).sort();
	const weighted = Object.keys(spec.weights).sort();
	if (
		fields.length === 0 ||
		fields.length !== weighted.length ||
		fields.some((field, position) => field !== weighted[position])
	) {
		throw new Error("A text index needs one weight for each of its fields.");
	}
	for (const weight of Object.values(spec.weights)) {
		if (!(Number.isInteger(weight) && weight >= 1 && weight <= 99_999)) {
			throw new Error("A text index weight is a whole number from 1 to 99999.");
		}
	}
}

/**
 * What has to happen so that the collection has the text index of the spec.
 * The stored weights of a text index name every indexed field, so equal
 * weights also mean equal fields.
 */
export function planTextIndex(
	existing: readonly StoredIndex[],
	spec: TextIndexSpec
): TextIndexPlan {
	checkSpec(spec);
	const current = existing.find(isTextIndex);
	if (!current) {
		return { action: "create" };
	}
	if (!current.name) {
		throw new Error("The existing text index has no name.");
	}
	if (sameWeights(current.weights, spec.weights)) {
		return { action: "none", index: current.name };
	}
	return { action: "replace", drop: current.name };
}

async function storedIndexes(
	collection: TextIndexCollection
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

/**
 * Plans the change and, with `apply`, carries it out. The index is dropped
 * only when its weights differ from the spec, and nothing else is touched.
 * Without `apply` the collection is only read.
 */
export async function syncTextIndex(
	collection: TextIndexCollection,
	spec: TextIndexSpec,
	options: { apply: boolean }
): Promise<TextIndexSyncResult> {
	const plan = planTextIndex(await storedIndexes(collection), spec);
	if (plan.action === "none" || !options.apply) {
		return { applied: false, plan };
	}
	if (plan.action === "replace") {
		await collection.dropIndex(plan.drop);
	}
	try {
		await collection.createIndex(
			{ ...spec.fields },
			{ weights: { ...spec.weights } }
		);
	} catch (error) {
		if (plan.action === "replace") {
			throw new Error(
				"The old text index is dropped and the new one could not be built. Keyword search on this collection fails until the sync is run again.",
				{ cause: error }
			);
		}
		throw error;
	}
	return { applied: true, plan };
}
