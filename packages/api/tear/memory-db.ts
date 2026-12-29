import { TaskHostScheduler } from "@anomaly/tear/host";
import { host } from "@anomaly/tear/mbt";
import {
	type FakeQuery,
	fakeQuery,
	type QueryLog,
} from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	type Doc,
	isRecord,
	matchesFilter,
	sortRows,
} from "@updatenight/db/testing/memory-mongo";
import { evaluate, runPipeline } from "./expressions.ts";

/**
 * The database of the Tear models: tables in memory behind the calls that our
 * services make on the mongoose models and on the raw driver. As in MongoDB,
 * one call changes one document in one step and unique indexes hold. Each call
 * is a task of Tear's scheduler, so Tear decides in which order the calls of
 * two requests reach the database.
 */

export interface UniqueIndex {
	fields: string[];
	/** The rows the index holds (a partial index); every row when left out. */
	when?: (row: Doc) => boolean;
}

interface Table {
	rows: Doc[];
	unique: UniqueIndex[];
}

export class MemoryDb {
	/** null: calls run at once, for work that is done before a trial. */
	readonly scheduler: TaskHostScheduler | null;
	/** Set by a planted bug: writes no longer meet the unique indexes. */
	ignoreUnique = false;
	/** Set by a planted bug: how many rows every count misses. */
	undercount = 0;
	readonly #tables = new Map<string, Table>();
	#lastId = 0;

	constructor(scheduled = true) {
		this.scheduler = scheduled ? new TaskHostScheduler() : null;
	}

	newId(): string {
		this.#lastId += 1;
		return this.#lastId.toString(16).padStart(24, "0");
	}

	table(name: string): Table {
		let table = this.#tables.get(name);
		if (!table) {
			table = { rows: [], unique: [] };
			this.#tables.set(name, table);
		}
		return table;
	}

	/** The rows of a table, to read them between two steps. */
	rows(name: string): Doc[] {
		return this.table(name).rows;
	}

	call<T>(label: string, run: () => T): Promise<T> {
		return this.scheduler
			? this.scheduler.defer(label, run)
			: Promise.resolve().then(run);
	}
}

let current = new MemoryDb(false);

/** The database that the stand-in models use from now on. */
export function putDb(db: MemoryDb): MemoryDb {
	current = db;
	return db;
}

function matches(row: Doc, filter: Doc): boolean {
	const { $expr, ...rest } = filter;
	return (
		matchesFilter(row, rest) &&
		($expr === undefined || Boolean(evaluate($expr, row)))
	);
}

function duplicateKey(fields: string[]): Error {
	return Object.assign(new Error("E11000 duplicate key error"), {
		code: 11_000,
		keyPattern: Object.fromEntries(fields.map((field) => [field, 1])),
	});
}

// An index holds each item of a list as a key of its own.
function shareKey(left: unknown, right: unknown): boolean {
	const keys = new Set([left ?? ""].flat().map(String));
	return [right ?? ""].flat().some((key) => keys.has(String(key)));
}

function assertUnique(
	{ ignoreUnique }: MemoryDb,
	table: Table,
	row: Doc,
	self?: Doc
): void {
	const indexes: UniqueIndex[] = [
		{ fields: ["_id"] },
		...(ignoreUnique ? [] : table.unique),
	];
	for (const { fields, when } of indexes) {
		if (when && !when(row)) {
			continue;
		}
		const taken = table.rows.some(
			(other) =>
				other !== self &&
				(!when || when(other)) &&
				fields.every((field) => shareKey(other[field], row[field]))
		);
		if (taken) {
			throw duplicateKey(fields);
		}
	}
}

// memory-mongo adds to an array but does not cut it ($push with $slice).
function cutPushed(row: Doc, update: Doc): void {
	for (const [field, value] of Object.entries((update.$push ?? {}) as Doc)) {
		if (isRecord(value) && typeof value.$slice === "number") {
			row[field] = (row[field] as unknown[]).slice(value.$slice);
		}
	}
}

function changed(row: Doc, update: unknown, isInsert: boolean): Doc {
	const next = structuredClone(row);
	if (Array.isArray(update)) {
		runPipeline(next, update as Doc[]);
	} else {
		applyUpdate(next, update, isInsert);
		cutPushed(next, update as Doc);
	}
	return next;
}

interface WriteOptions {
	new?: boolean;
	upsert?: boolean;
}

interface Written {
	after: Doc | null;
	before: Doc | null;
	inserted: boolean;
	modified: boolean;
}

function writeOne(
	db: MemoryDb,
	name: string,
	filter: Doc,
	update: unknown,
	upsert: boolean
): Written {
	const table = db.table(name);
	const row = table.rows.find((candidate) => matches(candidate, filter));
	if (row) {
		const before = structuredClone(row);
		const after = changed(row, update, false);
		assertUnique(db, table, after, row);
		table.rows[table.rows.indexOf(row)] = after;
		const modified = JSON.stringify(before) !== JSON.stringify(after);
		return { after, before, inserted: false, modified };
	}
	if (!upsert) {
		return { after: null, before: null, inserted: false, modified: false };
	}
	const named = Object.fromEntries(
		Object.entries(filter).filter(
			([field, value]) => !(field.startsWith("$") || isRecord(value))
		)
	);
	const after = changed(named, update, true);
	after._id ??= db.newId();
	assertUnique(db, table, after);
	table.rows.push(after);
	return { after, before: null, inserted: true, modified: false };
}

function removeRows(db: MemoryDb, name: string, filter: Doc, most: number) {
	const table = db.table(name);
	const gone = table.rows.filter((row) => matches(row, filter)).slice(0, most);
	table.rows = table.rows.filter((row) => !gone.includes(row));
	return gone;
}

function selected(db: MemoryDb, name: string, filter: Doc, log: QueryLog) {
	const found = db.rows(name).filter((row) => matches(row, filter));
	const sorted = log.sort ? sortRows(found, log.sort) : found;
	return structuredClone(sorted.slice(0, log.limit));
}

const answerOf = (row: Doc | null | undefined) =>
	row ? structuredClone(row) : null;

/** The calls of one table, as a mongoose model or a driver collection. */
export function tableCalls(
	name: string,
	{ defaults, unique = [] }: { defaults?: Doc; unique?: UniqueIndex[] } = {}
) {
	const query = <T>(
		call: string,
		run: (db: MemoryDb, log: QueryLog) => T
	): FakeQuery<T> => {
		const db = current;
		db.table(name).unique = unique;
		return fakeQuery<T>((log) =>
			db.call(`${name}.${call}`, () => run(db, log))
		);
	};
	// The driver answers with a real promise here, and callers use its catch.
	const createIndex = () =>
		Promise.resolve(query("createIndex", () => "index"));
	return {
		collection: { createIndex, name },
		countDocuments: (filter: Doc = {}) =>
			query(
				"countDocuments",
				(db, log) => selected(db, name, filter, log).length - db.undercount
			),
		// Also a real promise in mongoose, not a query.
		create: (input: Doc | Doc[]) =>
			Promise.resolve(
				query("create", (db) => {
					const saved = [input].flat().map((document) => {
						const row = structuredClone({
							_id: db.newId(),
							...defaults,
							...document,
						}) as Doc;
						assertUnique(db, db.table(name), row);
						db.rows(name).push(row);
						const answer = structuredClone(row);
						Object.defineProperty(answer, "toObject", {
							value: () => structuredClone(row),
						});
						return answer;
					});
					return Array.isArray(input) ? saved : saved[0];
				})
			),
		createIndex,
		deleteMany: (filter: Doc) =>
			query("deleteMany", (db) => ({
				deletedCount: removeRows(db, name, filter, Number.POSITIVE_INFINITY)
					.length,
			})),
		deleteOne: (filter: Doc) =>
			query("deleteOne", (db) => ({
				deletedCount: removeRows(db, name, filter, 1).length,
			})),
		exists: (filter: Doc) =>
			query("exists", (db, log) => {
				const [row] = selected(db, name, filter, log);
				return row ? { _id: row._id } : null;
			}),
		find: (filter: Doc = {}) =>
			query("find", (db, log) => selected(db, name, filter, log)),
		findById: (id: unknown) =>
			query(
				"findById",
				(db, log) => selected(db, name, { _id: id }, log)[0] ?? null
			),
		findOne: (filter: Doc = {}) =>
			query("findOne", (db, log) => selected(db, name, filter, log)[0] ?? null),
		findOneAndDelete: (filter: Doc) =>
			query("findOneAndDelete", (db) =>
				answerOf(removeRows(db, name, filter, 1)[0])
			),
		findOneAndUpdate: (filter: Doc, update: Doc, options: WriteOptions = {}) =>
			query("findOneAndUpdate", (db) => {
				const upsert = Boolean(options.upsert);
				const done = writeOne(db, name, filter, update, upsert);
				return answerOf(options.new ? done.after : done.before);
			}),
		schema: {
			indexes: () =>
				unique.map(({ fields }) => [
					Object.fromEntries(fields.map((field) => [field, 1])),
					{ unique: true },
				]),
		},
		updateMany: (filter: Doc, update: Doc) =>
			query("updateMany", (db) => {
				const table = db.table(name);
				table.rows = table.rows.map((row) =>
					matches(row, filter) ? changed(row, update, false) : row
				);
				return { acknowledged: true };
			}),
		updateOne: (filter: Doc, update: unknown, options: WriteOptions = {}) =>
			query("updateOne", (db) => {
				const upsert = Boolean(options.upsert);
				const done = writeOne(db, name, filter, update, upsert);
				return {
					acknowledged: true,
					matchedCount: done.before ? 1 : 0,
					modifiedCount: done.modified ? 1 : 0,
					upsertedCount: done.inserted ? 1 : 0,
				};
			}),
	};
}

/** The raw MongoDB client. Its collections are tables too. */
export const memoryClient = {
	db: () => ({ collection: (name: string) => tableCalls(name) }),
};

/** connectMongo of a server without transactions (a standalone mongod). */
export function connectMemoryMongo() {
	const refused = () =>
		Promise.reject(
			Object.assign(
				new Error(
					"Transaction numbers are only allowed on a replica set member or mongos"
				),
				{ code: 20 }
			)
		);
	return Promise.resolve({
		connection: { getClient: () => memoryClient },
		startSession: () =>
			Promise.resolve({
				endSession: () => Promise.resolve(),
				withTransaction: refused,
			}),
	});
}

/** A Tear host for a service that works on this database. */
export function memoryHost<Act, Snap>({
	act,
	observe,
	seed,
}: {
	act: (action: Act, bug: string | undefined, db: MemoryDb) => Promise<unknown>;
	observe: (db: MemoryDb) => Snap;
	seed?: (db: MemoryDb, bug: string | undefined) => void;
}) {
	return host<MemoryDb, Act, unknown, Snap>({
		act: (db, action, { bug }) =>
			db.scheduler
				? db.scheduler.run(() => act(action, bug, db))
				: act(action, bug, db),
		observe,
		open: ({ bug }) => {
			const db = putDb(new MemoryDb());
			seed?.(db, bug);
			return db;
		},
		scheduler: (db) => db.scheduler ?? undefined,
	});
}
