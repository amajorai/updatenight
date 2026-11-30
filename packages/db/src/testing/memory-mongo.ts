// Test helper: MongoDB filter, update and sort semantics for in-memory rows.
// Route and job tests stub the models with plain arrays; these functions
// decide which rows a filter selects and how an update changes a row, the way
// MongoDB does, so every stub answers alike. Nothing here touches a database.
//
// Import it as "@updatenight/db/testing/memory-mongo" (a subpath, so tests
// that mock "@updatenight/db" still get the real helper).

export type Doc = Record<string, unknown>;

// A MongoDB sort document: 1 or -1 per field, or { $meta: "textScore" } to
// order by the relevance of a text search.
export type SortSpec = Record<string, number | { $meta: string }>;

// Splits a mongoose select string ("a b  c") into field names.
const FIELD_SEPARATOR = /\s+/;

export function isRecord(value: unknown): value is Doc {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		!(value instanceof Date) &&
		!(value instanceof RegExp)
	);
}

// An ObjectId or any value object whose string form is its identity.
function isIdLike(value: unknown): boolean {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		!(value instanceof Date) &&
		value.toString !== Object.prototype.toString
	);
}

// The value at a dotted path; a number segment indexes an array.
export function valueAtPath(document: unknown, path: string): unknown {
	let value: unknown = document;
	for (const part of path.split(".")) {
		if (Array.isArray(value)) {
			value = value[Number(part)];
		} else if (isRecord(value)) {
			value = value[part];
		} else {
			return;
		}
	}
	return value;
}

function setAtPath(document: Doc, path: string, value: unknown): void {
	const parts = path.split(".");
	const last = parts.pop() as string;
	let target = document;
	for (const part of parts) {
		const next = target[part];
		if (!isRecord(next)) {
			target[part] = {};
		}
		target = target[part] as Doc;
	}
	target[last] = value;
}

function unsetAtPath(document: Doc, path: string): void {
	const parts = path.split(".");
	const last = parts.pop() as string;
	const parent = parts.length
		? valueAtPath(document, parts.join("."))
		: document;
	if (isRecord(parent)) {
		delete parent[last];
	}
}

// Equality of two stored values: dates by time, ids by their string,
// arrays and embedded documents field by field, null equal to missing.
export function sameValue(left: unknown, right: unknown): boolean {
	if (left === right) {
		return true;
	}
	if (left == null || right == null) {
		return left == null && right == null;
	}
	if (left instanceof Date && right instanceof Date) {
		return left.getTime() === right.getTime();
	}
	if (isIdLike(left) || isIdLike(right)) {
		return String(left) === String(right);
	}
	if (Array.isArray(left) && Array.isArray(right)) {
		return (
			left.length === right.length &&
			left.every((item, index) => sameValue(item, right[index]))
		);
	}
	if (isRecord(left) && isRecord(right)) {
		const keys = Object.keys(left);
		return (
			keys.length === Object.keys(right).length &&
			keys.every((key) => sameValue(left[key], right[key]))
		);
	}
	return false;
}

function comparable(value: unknown): number | string | undefined {
	if (value instanceof Date) {
		return value.getTime();
	}
	if (typeof value === "number" || typeof value === "string") {
		return value;
	}
	return;
}

// -1, 0 or 1 for two values of the same kind, undefined when they do not
// compare (MongoDB range operators never match across types).
function order(left: unknown, right: unknown): number | undefined {
	const a = comparable(left);
	const b = comparable(right);
	if (a === undefined || b === undefined || typeof a !== typeof b) {
		return;
	}
	if (a < b) {
		return -1;
	}
	return a > b ? 1 : 0;
}

// A stored array matches a scalar condition when one of its items does.
function anyItem(actual: unknown, test: (value: unknown) => boolean): boolean {
	return test(actual) || (Array.isArray(actual) && actual.some(test));
}

function toRegExp(pattern: unknown, options: unknown): RegExp {
	if (pattern instanceof RegExp) {
		return options ? new RegExp(pattern.source, String(options)) : pattern;
	}
	return new RegExp(String(pattern), options ? String(options) : undefined);
}

function matchesRegExp(actual: unknown, pattern: RegExp): boolean {
	return anyItem(
		actual,
		(value) => typeof value === "string" && pattern.test(value)
	);
}

function isOperatorObject(value: unknown): value is Doc {
	if (!isRecord(value)) {
		return false;
	}
	const keys = Object.keys(value);
	return keys.length > 0 && keys.every((key) => key.startsWith("$"));
}

function inList(actual: unknown, candidates: unknown): boolean {
	if (!Array.isArray(candidates)) {
		throw new Error("memory-mongo: $in and $nin take an array");
	}
	return candidates.some((candidate) =>
		candidate instanceof RegExp
			? matchesRegExp(actual, candidate)
			: matchesValue(actual, candidate)
	);
}

function ranged(
	actual: unknown,
	bound: unknown,
	accept: (n: number) => boolean
) {
	return anyItem(actual, (value) => {
		const result = order(value, bound);
		return result !== undefined && accept(result);
	});
}

function matchesOperators(actual: unknown, operators: Doc): boolean {
	return Object.entries(operators).every(([operator, operand]) => {
		switch (operator) {
			case "$eq":
				return matchesValue(actual, operand);
			case "$ne":
				return !matchesValue(actual, operand);
			case "$in":
				return inList(actual, operand);
			case "$nin":
				return !inList(actual, operand);
			case "$exists":
				return (actual !== undefined) === Boolean(operand);
			case "$gt":
				return ranged(actual, operand, (n) => n > 0);
			case "$gte":
				return ranged(actual, operand, (n) => n >= 0);
			case "$lt":
				return ranged(actual, operand, (n) => n < 0);
			case "$lte":
				return ranged(actual, operand, (n) => n <= 0);
			case "$regex":
				return matchesRegExp(actual, toRegExp(operand, operators.$options));
			case "$options":
				return true;
			case "$not":
				return !matchesCondition(actual, operand);
			case "$size":
				return Array.isArray(actual) && actual.length === operand;
			case "$elemMatch":
				return (
					Array.isArray(actual) &&
					actual.some((item) =>
						isOperatorObject(operand)
							? matchesOperators(item, operand)
							: matchesFilter(item, operand)
					)
				);
			default:
				throw new Error(`memory-mongo: unsupported operator ${operator}`);
		}
	});
}

// A plain value condition: equal to the stored value or to one of its items.
function matchesValue(actual: unknown, expected: unknown): boolean {
	return anyItem(actual, (value) => sameValue(value, expected));
}

function matchesCondition(actual: unknown, condition: unknown): boolean {
	if (condition instanceof RegExp) {
		return matchesRegExp(actual, condition);
	}
	if (isOperatorObject(condition)) {
		return matchesOperators(actual, condition);
	}
	return matchesValue(actual, condition);
}

// Whether `document` is selected by the MongoDB query `filter`. A missing or
// non-object filter selects everything.
export function matchesFilter(document: unknown, filter: unknown): boolean {
	if (!isRecord(filter)) {
		return true;
	}
	return Object.entries(filter).every(([key, condition]) => {
		const branches = Array.isArray(condition) ? condition : [];
		switch (key) {
			case "$or":
				return branches.some((branch) => matchesFilter(document, branch));
			case "$and":
				return branches.every((branch) => matchesFilter(document, branch));
			case "$nor":
				return !branches.some((branch) => matchesFilter(document, branch));
			default:
				if (key.startsWith("$")) {
					throw new Error(`memory-mongo: unsupported query operator ${key}`);
				}
				return matchesCondition(valueAtPath(document, key), condition);
		}
	});
}

function pulled(values: unknown[], condition: unknown): unknown[] {
	return values.filter((value) =>
		isOperatorObject(condition) || condition instanceof RegExp
			? !matchesCondition(value, condition)
			: !(isRecord(condition) && isRecord(value)
					? matchesFilter(value, condition)
					: sameValue(value, condition))
	);
}

function eachOf(value: unknown): unknown[] {
	return isRecord(value) && Array.isArray(value.$each) ? value.$each : [value];
}

function arrayAt(document: Doc, path: string): unknown[] {
	const current = valueAtPath(document, path);
	return Array.isArray(current) ? [...current] : [];
}

// Applies a MongoDB update to `document` in place. An update without
// operators sets its fields (undefined fields are skipped, as mongoose does).
// `$setOnInsert` only applies when `isInsert` is true.
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one case per operator
export function applyUpdate(
	document: Doc,
	update: unknown,
	isInsert = false
): void {
	if (!isRecord(update)) {
		return;
	}
	for (const [operator, fields] of Object.entries(update)) {
		if (!operator.startsWith("$")) {
			if (fields !== undefined) {
				setAtPath(document, operator, fields);
			}
			continue;
		}
		if (!isRecord(fields)) {
			continue;
		}
		for (const [path, value] of Object.entries(fields)) {
			switch (operator) {
				case "$set":
					setAtPath(document, path, value);
					break;
				case "$setOnInsert":
					if (isInsert) {
						setAtPath(document, path, value);
					}
					break;
				case "$unset":
					unsetAtPath(document, path);
					break;
				case "$inc":
					setAtPath(
						document,
						path,
						Number(valueAtPath(document, path) ?? 0) + Number(value)
					);
					break;
				case "$push":
					setAtPath(document, path, [
						...arrayAt(document, path),
						...eachOf(value),
					]);
					break;
				case "$addToSet": {
					const items = arrayAt(document, path);
					for (const item of eachOf(value)) {
						if (!items.some((existing) => sameValue(existing, item))) {
							items.push(item);
						}
					}
					setAtPath(document, path, items);
					break;
				}
				case "$pull": {
					const current = valueAtPath(document, path);
					if (Array.isArray(current)) {
						setAtPath(document, path, pulled(current, value));
					}
					break;
				}
				default:
					throw new Error(`memory-mongo: unsupported update ${operator}`);
			}
		}
	}
}

// Rows ordered by a MongoDB sort document; missing values sort first. A
// { $meta } key needs the scores of a real text index, so it throws.
export function sortRows<T extends Doc>(rows: T[], sort: SortSpec): T[] {
	const keys: [string, number][] = Object.entries(sort).map(
		([path, direction]) => {
			if (typeof direction !== "number") {
				throw new Error(`memory-mongo: cannot sort ${path} by $meta`);
			}
			return [path, direction];
		}
	);
	return [...rows].sort((a, b) => {
		for (const [path, direction] of keys) {
			const left = valueAtPath(a, path);
			const right = valueAtPath(b, path);
			const result =
				left == null || right == null
					? Number(left != null) - Number(right != null)
					: (order(left, right) ?? 0);
			if (result !== 0) {
				return direction < 0 ? -result : result;
			}
		}
		return 0;
	});
}

// The `_id` and the listed fields that the row has, like a projection or a
// mongoose select("a b c").
export function pickFields<T extends Doc>(
	row: T,
	fields: string | readonly string[]
): Doc {
	const names =
		typeof fields === "string" ? fields.split(FIELD_SEPARATOR) : fields;
	const picked: Doc = { _id: row._id };
	for (const field of names) {
		if (field && field in row) {
			picked[field] = row[field];
		}
	}
	return picked;
}
