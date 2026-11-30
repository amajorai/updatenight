import { mock } from "bun:test";

// In-memory rows and query helpers shared by the admin mutation route checks
// (admin-mutations-route-check*.ts).

export type TestDocument = Record<string, unknown>;
export type TestRole = "admin" | "editor" | undefined;

export interface AuditEntry extends TestDocument {
	action: string;
	actorId?: string;
	meta?: TestDocument;
	targetId: string;
}

interface RouteTestState {
	audit: AuditEntry[];
	brandClaims: TestDocument[];
	brands: TestDocument[];
	candidates: TestDocument[];
	discoveredGithub: Array<{ rawText: string; url: string }>;
	entries: TestDocument[];
	jobs: TestDocument[];
	news: TestDocument[];
	rawSources: TestDocument[];
	saves: TestDocument[];
	sessions: TestDocument[];
	sponsorships: TestDocument[];
	updateRequests: TestDocument[];
	users: TestDocument[];
}

interface MockQuery<T> {
	distinct(field: string): Promise<unknown[]>;
	lean(): Promise<T>;
	limit(count?: unknown): MockQuery<T>;
	populate(path?: unknown, fields?: unknown): MockQuery<T>;
	select(fields?: unknown): MockQuery<T>;
	sort(order?: unknown): MockQuery<T>;
}

const objectIdPattern = /^[a-f\d]{24}$/i;
export const ID_PRIMARY_ENTRY = "111111111111111111111111";
export const ID_COMPONENT_LIBRARY = "222222222222222222222222";
export const ID_COMPONENT = "333333333333333333333333";
export const ID_HARD_DELETE_ENTRY = "444444444444444444444444";
export const ID_BULK_DELETE_ENTRY = "555555555555555555555555";
export const ID_BULK_ENTRY_ONE = "666666666666666666666666";
export const ID_BULK_ENTRY_TWO = "777777777777777777777777";
export const ID_NEWS_ONE = "888888888888888888888888";
export const ID_NEWS_TWO = "999999999999999999999999";
export const ID_BRAND_ONE = "aaaaaaaaaaaaaaaaaaaaaaaa";
export const ID_BRAND_TWO = "bbbbbbbbbbbbbbbbbbbbbbbb";
export const ID_JOB_ONE = "cccccccccccccccccccccccc";

export const state: RouteTestState = {
	audit: [],
	brands: [],
	brandClaims: [],
	candidates: [],
	entries: [],
	jobs: [],
	news: [],
	rawSources: [],
	saves: [],
	sessions: [],
	sponsorships: [],
	updateRequests: [],
	users: [],
	discoveredGithub: [],
};

/** Rows of the auth library's `member` collection that claim approval reads. */
export const orgMembers: Array<{
	organizationId: string;
	role: string;
	userId: string;
}> = [];

let idSequence = 100;

export function nextId(): string {
	idSequence += 1;
	return idSequence.toString(16).padStart(24, "0");
}

export function resetIdSequence(): void {
	idSequence = 100;
}

export function isRecord(value: unknown): value is TestDocument {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function responseDocument(
	response: Response
): Promise<TestDocument> {
	const value: unknown = await response.json();
	if (!isRecord(value)) {
		throw new Error("Expected an object response from the admin route.");
	}
	return value;
}

export async function responseDocuments(
	response: Response
): Promise<TestDocument[]> {
	const value: unknown = await response.json();
	if (!Array.isArray(value)) {
		throw new Error("Expected a list response from the admin route.");
	}
	return asRecords(value);
}

export function stringField(document: TestDocument, field: string): string {
	const value = document[field];
	if (typeof value !== "string") {
		throw new Error(`Expected the ${field} response field to be a string.`);
	}
	return value;
}

export function asRecords(value: unknown): TestDocument[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const records: TestDocument[] = [];
	for (const item of value) {
		if (isRecord(item)) {
			records.push(item);
		}
	}
	return records;
}

function valueAtPath(document: TestDocument, path: string): unknown {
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

function matchesCondition(actual: unknown, expected: unknown): boolean {
	if (!isRecord(expected)) {
		return actual === expected;
	}
	const candidates = expected.$in;
	if (Array.isArray(candidates)) {
		const actualValues = Array.isArray(actual) ? actual : [actual];
		return actualValues.some(
			(value) =>
				candidates.includes(value) ||
				(value === undefined && candidates.includes(null))
		);
	}
	if ("$exists" in expected) {
		return expected.$exists === (actual !== undefined);
	}
	return actual === expected;
}

export function matchesFilter(
	document: TestDocument,
	filter: unknown
): boolean {
	if (!isRecord(filter)) {
		return true;
	}
	return Object.entries(filter).every(([field, expected]) =>
		matchesCondition(valueAtPath(document, field), expected)
	);
}

export function applyUpdate(document: TestDocument, update: unknown): void {
	if (!isRecord(update)) {
		return;
	}
	const usesOperators = Object.keys(update).some((key) => key.startsWith("$"));
	if (isRecord(update.$set)) {
		Object.assign(document, update.$set);
	} else if (!usesOperators) {
		Object.assign(document, update);
	}
	if (isRecord(update.$unset)) {
		for (const field of Object.keys(update.$unset)) {
			delete document[field];
		}
	}
	if (isRecord(update.$pull)) {
		for (const [field, condition] of Object.entries(update.$pull)) {
			const values = document[field];
			if (Array.isArray(values) && isRecord(condition)) {
				const toRemove = Array.isArray(condition.$in) ? condition.$in : [];
				document[field] = values.filter((value) => !toRemove.includes(value));
			}
		}
	}
}

export function makeQuery<T>(read: () => T): MockQuery<T> {
	const query: MockQuery<T> = {
		select: () => query,
		sort: () => query,
		limit: () => query,
		populate: () => query,
		lean: () => Promise.resolve(read()),
		distinct: (field) =>
			Promise.resolve(asRecords(read()).map((document) => document[field])),
	};
	return query;
}

export function asyncMock<Args extends unknown[], Result>(
	implementation: (...args: Args) => Result
) {
	return mock((...args: Args) => Promise.resolve(implementation(...args)));
}

export function withToObject(document: TestDocument): TestDocument {
	return {
		...document,
		toObject: () => ({ ...document }),
	};
}

export function isObjectId(value: string): boolean {
	return objectIdPattern.test(value);
}

export function getUser(userId: unknown): TestDocument | undefined {
	return state.users.find((user) => user._id === String(userId));
}

export function addSeedRows(): void {
	state.entries.push(
		{
			_id: ID_PRIMARY_ENTRY,
			kind: "tool",
			name: "Primary Tool",
			slug: "primary-tool",
			status: "draft",
			tagline: "A tool for route tests.",
			homepageUrl: "https://primary.example.test",
			brandId: ID_BRAND_ONE,
		},
		{
			_id: ID_COMPONENT_LIBRARY,
			kind: "component-library",
			name: "Test Library",
			slug: "test-library",
			status: "published",
		},
		{
			_id: ID_COMPONENT,
			kind: "component",
			name: "Test Component",
			parentLibraryId: ID_COMPONENT_LIBRARY,
			status: "published",
		},
		{
			_id: ID_HARD_DELETE_ENTRY,
			kind: "tool",
			name: "Hard Delete Tool",
			status: "draft",
		},
		{
			_id: ID_BULK_DELETE_ENTRY,
			kind: "tool",
			name: "Bulk Delete Tool",
			status: "draft",
		},
		{
			_id: ID_BULK_ENTRY_ONE,
			kind: "tool",
			name: "First Bulk Tool",
			status: "draft",
		},
		{
			_id: ID_BULK_ENTRY_TWO,
			kind: "tool",
			name: "Second Bulk Tool",
			status: "draft",
		}
	);
	state.news.push(
		{
			_id: ID_NEWS_ONE,
			title: "First News Item",
			status: "draft",
			entries: [ID_HARD_DELETE_ENTRY, ID_BULK_DELETE_ENTRY],
		},
		{
			_id: ID_NEWS_TWO,
			title: "Second News Item",
			status: "draft",
			entries: [],
		}
	);
	state.brands.push(
		{ _id: ID_BRAND_ONE, name: "Primary Publisher", verified: false },
		{ _id: ID_BRAND_TWO, name: "Delete Publisher", verified: false }
	);
	state.brandClaims.push(
		{
			_id: "claim-primary",
			brandId: ID_BRAND_ONE,
			orgId: "org-primary",
			status: "pending",
			userId: "claimant-primary",
		},
		{
			_id: "claim-reject",
			brandId: ID_BRAND_TWO,
			orgId: "org-secondary",
			status: "pending",
			userId: "claimant-secondary",
		}
	);
	orgMembers.length = 0;
	orgMembers.push({
		organizationId: "org-primary",
		role: "owner",
		userId: "claimant-primary",
	});
	state.candidates.push(
		{
			_id: "candidate-approve",
			kind: "tool",
			name: "Candidate Tool",
			tagline: "A discovered tool.",
			homepageUrl: "https://candidate.example.test",
			rawData: { source: { kind: "github" } },
			status: "pending",
			save: saveCandidate,
		},
		{
			_id: "candidate-reject",
			kind: "tool",
			name: "Rejected Tool",
			tagline: "A rejected tool.",
			homepageUrl: "https://rejected.example.test",
			rawData: {},
			status: "pending",
			save: saveCandidate,
		}
	);
	state.updateRequests.push({
		_id: "update-request-1",
		entryId: ID_PRIMARY_ENTRY,
		status: "pending",
	});
	state.updateRequests.push({
		_id: "update-request-2",
		entryId: ID_PRIMARY_ENTRY,
		status: "pending",
	});
	state.users.push(
		{ _id: "user-1", email: "first@example.test", role: "editor" },
		{ _id: "user-2", email: "second@example.test", role: "user" }
	);
	state.sessions.push(
		{ userId: "user-1", token: "session-one", label: "Desktop" },
		{ userId: "user-1", token: "session-two", label: "Mobile" },
		{ userId: "user-2", token: "session-three", label: "Other user" }
	);
	state.sponsorships.push(
		{ _id: "sponsor-one", companyName: "First Sponsor", status: "pending" },
		{ _id: "sponsor-two", companyName: "Second Sponsor", status: "pending" },
		{
			_id: "sponsor-entry-one",
			companyName: "Entry Sponsor",
			entryId: ID_HARD_DELETE_ENTRY,
			status: "active",
		}
	);
	state.saves.push(
		{ _id: "save-hard", entryId: ID_HARD_DELETE_ENTRY },
		{ _id: "save-bulk", entryId: ID_BULK_DELETE_ENTRY }
	);
	state.jobs.push({
		_id: ID_JOB_ONE,
		status: "completed",
		sourceKind: "github",
	});
}

export const saveCandidate = asyncMock(() => undefined);

export function findOne(
	rows: TestDocument[],
	id: string
): TestDocument | undefined {
	return rows.find((document) => document._id === id);
}

export function findRows(
	rows: TestDocument[],
	filter: unknown
): TestDocument[] {
	return rows.filter((document) => matchesFilter(document, filter));
}

// Conditional writes such as `{ orgId: null }` treat a field that was never
// set as null, the way MongoDB does.
export function findOneAndUpdateRow(
	rows: TestDocument[],
	filter: unknown,
	update: unknown
): TestDocument | null {
	const conditions = isRecord(filter) ? Object.entries(filter) : [];
	const document = rows.find((row) =>
		conditions.every(([field, expected]) =>
			expected === null
				? valueAtPath(row, field) == null
				: matchesCondition(valueAtPath(row, field), expected)
		)
	);
	if (!document) {
		return null;
	}
	applyUpdate(document, update);
	return document;
}

export function updateRows(
	rows: TestDocument[],
	filter: unknown,
	update: unknown
): { modifiedCount: number } {
	let modifiedCount = 0;
	for (const document of rows) {
		if (matchesFilter(document, filter)) {
			applyUpdate(document, update);
			modifiedCount += 1;
		}
	}
	return { modifiedCount };
}

export function deleteRows(
	rows: TestDocument[],
	filter: unknown
): { deletedCount: number } {
	const removed = findRows(rows, filter);
	for (const document of removed) {
		const index = rows.indexOf(document);
		if (index >= 0) {
			rows.splice(index, 1);
		}
	}
	return { deletedCount: removed.length };
}

export function aggregateStatuses(rows: TestDocument[]): TestDocument[] {
	const counts = new Map<string, number>();
	for (const document of rows) {
		const status = String(document.status ?? "unknown");
		counts.set(status, (counts.get(status) ?? 0) + 1);
	}
	return [...counts].map(([_id, count]) => ({ _id, count }));
}

export function aggregateRawSources(): TestDocument[] {
	const counts = new Map<string, number>();
	for (const source of state.rawSources) {
		const kind = String(source.kind ?? "unknown");
		const processed = source.processed === true;
		const key = `${kind}:${processed}`;
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return [...counts].map(([key, count]) => {
		const [kind, processed] = key.split(":");
		return { _id: { kind, processed: processed === "true" }, count };
	});
}
