import {
	type Doc,
	sameValue,
	valueAtPath,
} from "@updatenight/db/testing/memory-mongo";

// The part of the MongoDB aggregation language that our update pipelines and
// $expr filters use, for the in-memory database of the Tear models.
// Anything else throws, so a model never passes on a wrong guess.

function order(left: unknown, right: unknown): number {
	const rank = (value: unknown) => {
		if (value == null) {
			return 0;
		}
		return typeof value === "number" ? 1 : 2;
	};
	if (rank(left) !== rank(right)) {
		return rank(left) - rank(right);
	}
	const a = left instanceof Date ? left.getTime() : (left as number);
	const b = right instanceof Date ? right.getTime() : (right as number);
	if (a === b || rank(left) === 0) {
		return 0;
	}
	return a < b ? -1 : 1;
}

function toDate(argument: unknown, row: Doc): unknown {
	const { input, onError, onNull } = argument as Doc;
	const value = evaluate(input, row);
	if (value == null) {
		return evaluate(onNull, row);
	}
	const time = Date.parse(String(value));
	return Number.isFinite(time) ? new Date(time) : evaluate(onError, row);
}

const OPERATORS: Record<string, (argument: unknown, row: Doc) => unknown> = {
	$add: (argument, row) =>
		all(argument, row).reduce<number>((sum, value) => sum + Number(value), 0),
	$and: (argument, row) => all(argument, row).every(Boolean),
	$cond: (argument, row) => {
		const [test, yes, no] = argument as unknown[];
		return evaluate(evaluate(test, row) ? yes : no, row);
	},
	$convert: toDate,
	$eq: (argument, row) => {
		const [left, right] = all(argument, row);
		return sameValue(left, right);
	},
	$gte: (argument, row) => {
		const [left, right] = all(argument, row);
		return order(left, right) >= 0;
	},
	$ifNull: (argument, row) =>
		all(argument, row).find((value) => value != null) ?? null,
	$lt: (argument, row) => {
		const [left, right] = all(argument, row);
		return order(left, right) < 0;
	},
	$lte: (argument, row) => {
		const [left, right] = all(argument, row);
		return order(left, right) <= 0;
	},
	$max: (argument, row) => Math.max(...all(argument, row).map(Number)),
	$ne: (argument, row) => {
		const [left, right] = all(argument, row);
		return !sameValue(left, right);
	},
};

function all(argument: unknown, row: Doc): unknown[] {
	return (argument as unknown[]).map((item) => evaluate(item, row));
}

/** The value of an aggregation expression for one row. */
export function evaluate(expression: unknown, row: Doc): unknown {
	if (typeof expression === "string" && expression.startsWith("$")) {
		return valueAtPath(row, expression.slice(1));
	}
	if (
		typeof expression !== "object" ||
		expression === null ||
		expression instanceof Date ||
		Array.isArray(expression)
	) {
		return expression;
	}
	const [name = "", argument] = Object.entries(expression)[0] ?? [];
	const operator = OPERATORS[name];
	if (!operator) {
		throw new Error(`tear memory db: unsupported expression ${name}`);
	}
	return operator(argument, row);
}

/** Runs an update pipeline of $set stages on a row, in place. */
export function runPipeline(row: Doc, stages: Doc[]): void {
	for (const stage of stages) {
		const [name, ...rest] = Object.keys(stage);
		if (name !== "$set" || rest.length > 0) {
			throw new Error(`tear memory db: unsupported stage ${name}`);
		}
		const values = Object.entries(stage.$set as Doc).map(
			([field, expression]) => [field, evaluate(expression, row)] as const
		);
		for (const [field, value] of values) {
			row[field] = value;
		}
	}
}
