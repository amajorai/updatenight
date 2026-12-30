/**
 * In-memory stand-ins for the database and services of the bulk stage
 * drivers: the MongoDB query subset they use, ScrapeJob documents with
 * save(), and a PipelineDeps with a scripted Claude answer. Tests only.
 */
import type { ZodType } from "zod";
import type { SourceContent } from "./content.ts";
import type { PipelineDeps } from "./deps.ts";

export type Doc = Record<string, unknown>;

export function getPath(doc: unknown, path: string): unknown {
	let value: unknown = doc;
	for (const part of path.split(".")) {
		value = (value as Doc | undefined)?.[part];
	}
	return value;
}

function parentOf(doc: Doc, path: string): [Doc, string] {
	const parts = path.split(".");
	const last = parts.pop() ?? path;
	let target = doc;
	for (const part of parts) {
		const next = target[part];
		if (!next || typeof next !== "object") {
			target[part] = {};
		}
		target = target[part] as Doc;
	}
	return [target, last];
}

function setPath(doc: Doc, path: string, value: unknown): void {
	const [target, key] = parentOf(doc, path);
	target[key] = value;
}

function unsetPath(doc: Doc, path: string): void {
	const [target, key] = parentOf(doc, path);
	Reflect.deleteProperty(target, key);
}

function same(a: unknown, b: unknown): boolean {
	if (a instanceof Date && b instanceof Date) {
		return a.getTime() === b.getTime();
	}
	return a === b || (a != null && b != null && String(a) === String(b));
}

function comparable(value: unknown): number | string {
	if (value instanceof Date) {
		return value.getTime();
	}
	if (typeof value === "number" || typeof value === "string") {
		return value;
	}
	// As in MongoDB, a missing value sorts before everything else.
	return Number.NEGATIVE_INFINITY;
}

function operatorMatches(
	value: unknown,
	op: string,
	operand: unknown,
	ops: Doc
): boolean {
	switch (op) {
		case "$ne":
			return !same(value, operand);
		case "$exists":
			return (value !== undefined) === operand;
		case "$gte":
			return comparable(value) >= comparable(operand);
		case "$in":
			return (operand as unknown[]).some((item) => same(value, item));
		case "$regex":
			return (
				typeof value === "string" &&
				new RegExp(operand as string, (ops.$options as string) ?? "").test(
					value
				)
			);
		case "$options":
			return true;
		default:
			throw new Error(`fake store: unsupported operator ${op}`);
	}
}

function conditionMatches(value: unknown, condition: unknown): boolean {
	// As in MongoDB, { field: null } matches a missing field too.
	if (condition === null) {
		return value == null;
	}
	if (
		condition &&
		typeof condition === "object" &&
		!(condition instanceof Date)
	) {
		const ops = condition as Doc;
		const keys = Object.keys(ops);
		if (keys.length > 0 && keys.every((key) => key.startsWith("$"))) {
			return keys.every((op) => operatorMatches(value, op, ops[op], ops));
		}
	}
	return same(value, condition);
}

function fieldRef(doc: Doc, operand: unknown): unknown {
	return typeof operand === "string" && operand.startsWith("$")
		? getPath(doc, operand.slice(1))
		: operand;
}

function exprMatches(doc: Doc, expr: Doc): boolean {
	const [op, args] = Object.entries(expr)[0] ?? [];
	if (op !== "$lt" || !Array.isArray(args)) {
		throw new Error(`fake store: unsupported $expr ${String(op)}`);
	}
	return (
		comparable(fieldRef(doc, args[0])) < comparable(fieldRef(doc, args[1]))
	);
}

export function matches(doc: Doc, filter: Doc): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		if (key === "$or") {
			return (condition as Doc[]).some((sub) => matches(doc, sub));
		}
		if (key === "$and") {
			return (condition as Doc[]).every((sub) => matches(doc, sub));
		}
		if (key === "$expr") {
			return exprMatches(doc, condition as Doc);
		}
		return conditionMatches(getPath(doc, key), condition);
	});
}

const clone = <T>(value: T): T => structuredClone(value);

function duplicateKeyError(): Error {
	return Object.assign(new Error("E11000 duplicate key"), { code: 11_000 });
}

class FakeQuery {
	private limitValue?: number;
	private order?: [string, number][];
	private readonly rows: () => Doc[];

	constructor(rows: () => Doc[]) {
		this.rows = rows;
	}

	select(_fields: unknown) {
		return this;
	}

	sort(value: Record<string, number>) {
		this.order = Object.entries(value);
		return this;
	}

	limit(value: number) {
		this.limitValue = value;
		return this;
	}

	lean(): Promise<Doc[]> {
		const rows = this.rows().map(clone);
		const order = this.order;
		if (order) {
			rows.sort((a, b) => {
				for (const [key, direction] of order) {
					const left = comparable(getPath(a, key));
					const right = comparable(getPath(b, key));
					if (left < right) {
						return -direction;
					}
					if (left > right) {
						return direction;
					}
				}
				return 0;
			});
		}
		return Promise.resolve(
			this.limitValue ? rows.slice(0, this.limitValue) : rows
		);
	}
}

export interface UpdateSpec {
	$push?: Doc;
	$set?: Doc;
	$unset?: Doc;
}

/** One collection: find, findOne, create, updateOne, counts, distinct. */
export class FakeCollection {
	readonly docs: Doc[] = [];
	/** Every updateOne call, in order, for assertions on what was written. */
	readonly updates: Array<{ filter: Doc; update: UpdateSpec }> = [];
	private nextId = 1;
	private readonly prefix: string;
	private readonly uniqueKeys: readonly (readonly string[])[];

	constructor(prefix: string, uniqueKeys: readonly (readonly string[])[] = []) {
		this.prefix = prefix;
		this.uniqueKeys = uniqueKeys;
	}

	/** Adds a document directly; returns its id. */
	seed(doc: Doc): string {
		const row = { _id: `${this.prefix}${this.nextId++}`, ...clone(doc) };
		this.assertUnique(row);
		this.docs.push(row);
		return String(row._id);
	}

	/** The stored document with this id (live, not a copy). */
	byId(id: unknown): Doc | undefined {
		return this.docs.find((doc) => same(doc._id, id));
	}

	/** The first stored document matching `filter` (live, not a copy). */
	one(filter: Doc): Doc | undefined {
		return this.docs.find((doc) => matches(doc, filter));
	}

	find(filter: Doc = {}) {
		return new FakeQuery(() => this.docs.filter((doc) => matches(doc, filter)));
	}

	findOne(filter: Doc) {
		const lean = () => {
			const found = this.one(filter);
			return Promise.resolve(found ? clone(found) : null);
		};
		const sort = (order: Record<string, number>) => ({
			lean: async () =>
				(await this.find(filter).sort(order).limit(1).lean())[0] ?? null,
		});
		return { lean, select: () => ({ lean }), sort };
	}

	findById(id: unknown) {
		return this.findOne({ _id: id });
	}

	create(doc: Doc): Promise<Doc> {
		try {
			const id = this.seed(doc);
			return Promise.resolve(clone(this.byId(id) as Doc));
		} catch (error) {
			return Promise.reject(error);
		}
	}

	updateOne(filter: Doc, update: UpdateSpec, _options?: unknown) {
		this.updates.push({ filter: clone(filter), update: clone(update) });
		const doc = this.one(filter);
		if (!doc) {
			return Promise.resolve({ matchedCount: 0 });
		}
		const next = clone(doc);
		for (const [path, value] of Object.entries(update.$set ?? {})) {
			setPath(next, path, clone(value));
		}
		for (const path of Object.keys(update.$unset ?? {})) {
			unsetPath(next, path);
		}
		for (const [path, value] of Object.entries(update.$push ?? {})) {
			const list = getPath(next, path);
			setPath(next, path, [...(Array.isArray(list) ? list : []), value]);
		}
		try {
			this.assertUnique(next, doc._id);
		} catch (error) {
			return Promise.reject(error);
		}
		for (const key of Object.keys(doc)) {
			Reflect.deleteProperty(doc, key);
		}
		Object.assign(doc, next);
		return Promise.resolve({ matchedCount: 1 });
	}

	countDocuments(filter: Doc = {}): Promise<number> {
		return Promise.resolve(
			this.docs.filter((doc) => matches(doc, filter)).length
		);
	}

	distinct(field: string, filter: Doc = {}): Promise<unknown[]> {
		const values = this.docs
			.filter((doc) => matches(doc, filter))
			.map((doc) => getPath(doc, field))
			.filter((value) => value !== undefined);
		return Promise.resolve([...new Set(values)]);
	}

	private assertUnique(doc: Doc, ignoreId?: unknown): void {
		for (const keys of this.uniqueKeys) {
			if (keys.some((key) => getPath(doc, key) === undefined)) {
				continue;
			}
			const clash = this.docs.some(
				(other) =>
					!(ignoreId !== undefined && same(other._id, ignoreId)) &&
					keys.every((key) => same(getPath(other, key), getPath(doc, key)))
			);
			if (clash) {
				throw duplicateKeyError();
			}
		}
	}
}

function plain(doc: Doc): Doc {
	return clone(
		Object.fromEntries(
			Object.entries(doc).filter(([, value]) => typeof value !== "function")
		)
	);
}

/** ScrapeJob: mongoose-like documents with save(), every save recorded. */
export class FakeJobs {
	readonly docs = new Map<string, Doc>();
	readonly saves: Doc[] = [];
	private nextId = 1;

	private wrap(id: string, fields: Doc): Doc {
		const doc: Doc = { _id: id, ...fields };
		doc.save = () => {
			this.saves.push(plain(doc));
			return Promise.resolve(doc);
		};
		doc.markModified = () => undefined;
		this.docs.set(id, doc);
		return doc;
	}

	seed(id: string, fields: Doc): void {
		this.wrap(id, fields);
	}

	create(fields: Doc): Promise<Doc> {
		return Promise.resolve(this.wrap(`job${this.nextId++}`, fields));
	}

	findById(id: string): Promise<Doc | null> {
		return Promise.resolve(this.docs.get(id) ?? null);
	}

	updateOne(filter: { _id: string }, update: UpdateSpec) {
		const doc = this.docs.get(filter._id);
		if (doc) {
			Object.assign(doc, update.$set ?? {});
		}
		return Promise.resolve({ matchedCount: doc ? 1 : 0 });
	}

	/** A plain copy of the job as it is now. */
	get(id: string): Doc {
		const doc = this.docs.get(id);
		if (!doc) {
			throw new Error(`no job ${id}`);
		}
		return plain(doc);
	}

	all(): Doc[] {
		return [...this.docs.values()].map(plain);
	}
}

/** A subscription limit, as the Claude pool reports it. */
export class FakeLimitError extends Error {
	readonly retryAt: Date;

	constructor(retryAt = new Date("2030-01-01T00:00:00.000Z")) {
		super("every account is at its limit");
		this.retryAt = retryAt;
	}
}

export const FIXED_NOW = new Date("2026-11-30T12:00:00.000Z");

/** The raw payload a stored source row keeps, or an empty one. */
export function payloadOf(row: Doc | undefined): Doc {
	return (row?.rawPayload ?? {}) as Doc;
}

export interface AskedPrompt {
	model?: string;
	prompt: string;
	system: string;
}

export interface FakeDepsOptions {
	/** The model's raw answer; it goes through the stage's schema like a real one. */
	answer?: (prompt: string, system: string) => unknown;
	content?: (url: string) => SourceContent | Promise<SourceContent>;
}

/** A readable page with enough text for every stage. */
export function okPage(
	url: string,
	text = "A page about a product. "
): SourceContent {
	return {
		state: "ok",
		url,
		text: text.repeat(20),
		meta: { title: `Title of ${url}`, description: `About ${url}` },
	};
}

const ITEMS_RE = /<items>\n([\s\S]*)\n<\/items>/;

/** The items of a triage or news prompt. */
export function promptItems(
	prompt: string
): Array<{ id: string; url: string; [key: string]: unknown }> {
	const match = ITEMS_RE.exec(prompt);
	return match ? JSON.parse(match[1] ?? "[]") : [];
}

export function fakeDeps(options: FakeDepsOptions = {}) {
	const RawSource = new FakeCollection("raw", [["kind", "url"]]);
	const Entry = new FakeCollection("entry", [["kind", "slug"]]);
	const News = new FakeCollection("news", [["sourceKey"]]);
	const ScrapeJob = new FakeJobs();
	const lines: string[] = [];
	const prompts: AskedPrompt[] = [];
	const fetched: string[] = [];
	const counters = { connects: 0, logins: 0 };
	const answer = options.answer ?? (() => ({ items: [] }));
	const content = options.content ?? okPage;
	const queryObject = async (
		prompt: string,
		system: string,
		schema: ZodType,
		_timeoutMs: number,
		queryOptions: { model?: string } = {}
	) => {
		prompts.push({ prompt, system, model: queryOptions.model });
		const raw = await answer(prompt, system);
		return { object: schema.parse(raw), usage: {} };
	};
	const deps: PipelineDeps = {
		ai: {
			extractModel: "fake-extract",
			triageModel: "fake-triage",
			limitRetryAt: (error) =>
				error instanceof FakeLimitError ? error.retryAt : null,
			queryObject: queryObject as unknown as PipelineDeps["ai"]["queryObject"],
			requireLogin: () => {
				counters.logins++;
			},
		},
		assertPublicUrl: () => Promise.resolve(),
		connect: () => {
			counters.connects++;
			return Promise.resolve();
		},
		fetchContent: async (url) => {
			fetched.push(url);
			return await content(url);
		},
		log: (line) => {
			lines.push(line);
		},
		models: { Entry, News, RawSource, ScrapeJob },
		now: () => FIXED_NOW,
		resolveBrandId: () => Promise.resolve(undefined),
	};
	return {
		deps,
		RawSource,
		Entry,
		News,
		ScrapeJob,
		lines,
		prompts,
		fetched,
		counters,
	};
}
