import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../src/types.ts";

type TestDocument = Record<string, unknown>;
type TestRole = "admin" | "editor" | undefined;

interface AuditEntry extends TestDocument {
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
const ID_PRIMARY_ENTRY = "111111111111111111111111";
const ID_COMPONENT_LIBRARY = "222222222222222222222222";
const ID_COMPONENT = "333333333333333333333333";
const ID_HARD_DELETE_ENTRY = "444444444444444444444444";
const ID_BULK_DELETE_ENTRY = "555555555555555555555555";
const ID_BULK_ENTRY_ONE = "666666666666666666666666";
const ID_BULK_ENTRY_TWO = "777777777777777777777777";
const ID_NEWS_ONE = "888888888888888888888888";
const ID_NEWS_TWO = "999999999999999999999999";
const ID_BRAND_ONE = "aaaaaaaaaaaaaaaaaaaaaaaa";
const ID_BRAND_TWO = "bbbbbbbbbbbbbbbbbbbbbbbb";
const ID_JOB_ONE = "cccccccccccccccccccccccc";

const state: RouteTestState = {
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
const orgMembers: Array<{
	organizationId: string;
	role: string;
	userId: string;
}> = [];

let idSequence = 100;

function nextId(): string {
	idSequence += 1;
	return idSequence.toString(16).padStart(24, "0");
}

function isRecord(value: unknown): value is TestDocument {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function responseDocument(response: Response): Promise<TestDocument> {
	const value: unknown = await response.json();
	if (!isRecord(value)) {
		throw new Error("Expected an object response from the admin route.");
	}
	return value;
}

async function responseDocuments(response: Response): Promise<TestDocument[]> {
	const value: unknown = await response.json();
	if (!Array.isArray(value)) {
		throw new Error("Expected a list response from the admin route.");
	}
	return asRecords(value);
}

function stringField(document: TestDocument, field: string): string {
	const value = document[field];
	if (typeof value !== "string") {
		throw new Error(`Expected the ${field} response field to be a string.`);
	}
	return value;
}

function asRecords(value: unknown): TestDocument[] {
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

function matchesFilter(document: TestDocument, filter: unknown): boolean {
	if (!isRecord(filter)) {
		return true;
	}
	return Object.entries(filter).every(([field, expected]) =>
		matchesCondition(valueAtPath(document, field), expected)
	);
}

function applyUpdate(document: TestDocument, update: unknown): void {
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

function makeQuery<T>(read: () => T): MockQuery<T> {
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

function asyncMock<Args extends unknown[], Result>(
	implementation: (...args: Args) => Result
) {
	return mock((...args: Args) => Promise.resolve(implementation(...args)));
}

function withToObject(document: TestDocument): TestDocument {
	return {
		...document,
		toObject: () => ({ ...document }),
	};
}

function isObjectId(value: string): boolean {
	return objectIdPattern.test(value);
}

function getUser(userId: unknown): TestDocument | undefined {
	return state.users.find((user) => user._id === String(userId));
}

function addSeedRows(): void {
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

const saveCandidate = asyncMock(() => undefined);

function findOne(rows: TestDocument[], id: string): TestDocument | undefined {
	return rows.find((document) => document._id === id);
}

function findRows(rows: TestDocument[], filter: unknown): TestDocument[] {
	return rows.filter((document) => matchesFilter(document, filter));
}

// Conditional writes such as `{ orgId: null }` treat a field that was never
// set as null, the way MongoDB does.
function findOneAndUpdateRow(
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

function updateRows(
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

function deleteRows(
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

function aggregateStatuses(rows: TestDocument[]): TestDocument[] {
	const counts = new Map<string, number>();
	for (const document of rows) {
		const status = String(document.status ?? "unknown");
		counts.set(status, (counts.get(status) ?? 0) + 1);
	}
	return [...counts].map(([_id, count]) => ({ _id, count }));
}

function aggregateRawSources(): TestDocument[] {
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

const createAuditLog = asyncMock((entry: AuditEntry) => {
	state.audit.push(entry);
	return entry;
});

const connectMongo = asyncMock(() => undefined);

const Entry = {
	base: { isValidObjectId: isObjectId },
	create: asyncMock((input: TestDocument) => {
		const document = { ...input, _id: nextId() };
		state.entries.push(document);
		return withToObject(document);
	}),
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.entries, filter))
	),
	findById: asyncMock((id: string) => findOne(state.entries, id) ?? null),
	findByIdAndUpdate: asyncMock((id: string, update: unknown) => {
		const document = findOne(state.entries, id);
		if (!document) {
			return null;
		}
		applyUpdate(document, update);
		return withToObject(document);
	}),
	updateMany: asyncMock((filter: unknown, update: unknown) =>
		updateRows(state.entries, filter, update)
	),
	deleteMany: asyncMock((filter: unknown) => deleteRows(state.entries, filter)),
	countDocuments: asyncMock(
		(filter: unknown) => findRows(state.entries, filter).length
	),
	aggregate: asyncMock((pipeline: unknown) => {
		const [firstStage] = asRecords(pipeline);
		const match = isRecord(firstStage) ? firstStage.$match : undefined;
		const brandFilter = isRecord(match) ? match.brandId : undefined;
		const brandIds = isRecord(brandFilter) ? brandFilter.$in : undefined;
		if (Array.isArray(brandIds)) {
			const counts = new Map<string, number>();
			for (const entry of state.entries) {
				if (brandIds.includes(entry.brandId)) {
					const brandId = String(entry.brandId);
					counts.set(brandId, (counts.get(brandId) ?? 0) + 1);
				}
			}
			return [...counts].map(([_id, count]) => ({ _id, count }));
		}
		return aggregateStatuses(state.entries);
	}),
};

const News = {
	create: asyncMock((input: TestDocument) => {
		const document = { ...input, _id: nextId() };
		state.news.push(document);
		return document;
	}),
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.news, filter))
	),
	findByIdAndUpdate: asyncMock((id: string, update: unknown) => {
		const document = findOne(state.news, id);
		if (!document) {
			return null;
		}
		applyUpdate(document, update);
		return document;
	}),
	updateMany: asyncMock((filter: unknown, update: unknown) =>
		updateRows(state.news, filter, update)
	),
	deleteMany: asyncMock((filter: unknown) => deleteRows(state.news, filter)),
	findByIdAndDelete: asyncMock((id: string) => {
		const document = findOne(state.news, id);
		if (!document) {
			return null;
		}
		deleteRows(state.news, { _id: id });
		return document;
	}),
	aggregate: asyncMock(() => aggregateStatuses(state.news)),
};

const Brand = {
	base: { isValidObjectId: isObjectId },
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.brands, filter))
	),
	findOneAndUpdate: asyncMock((filter: unknown, update: unknown) =>
		findOneAndUpdateRow(state.brands, filter, update)
	),
	findByIdAndUpdate: asyncMock((id: string, update: unknown) => {
		const document = findOne(state.brands, id);
		if (!document) {
			return null;
		}
		applyUpdate(document, update);
		return document;
	}),
	findByIdAndDelete: asyncMock((id: string) => {
		const document = findOne(state.brands, id);
		if (document) {
			deleteRows(state.brands, { _id: id });
		}
		return document ?? null;
	}),
	updateMany: asyncMock((filter: unknown, update: unknown) =>
		updateRows(state.brands, filter, update)
	),
	deleteMany: asyncMock((filter: unknown) => deleteRows(state.brands, filter)),
};

const BrandClaim = {
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.brandClaims, filter))
	),
	findById: asyncMock((id: string) => findOne(state.brandClaims, id) ?? null),
	findOneAndUpdate: asyncMock((filter: unknown, update: unknown) =>
		findOneAndUpdateRow(state.brandClaims, filter, update)
	),
	findByIdAndUpdate: asyncMock((id: string, update: unknown) => {
		const document = findOne(state.brandClaims, id);
		if (!document) {
			return null;
		}
		applyUpdate(document, update);
		return document;
	}),
};

const Candidate = {
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.candidates, filter))
	),
	findById: asyncMock((id: string) => findOne(state.candidates, id) ?? null),
	findByIdAndUpdate: asyncMock((id: string, update: unknown) => {
		const document = findOne(state.candidates, id);
		if (!document) {
			return null;
		}
		applyUpdate(document, update);
		return document;
	}),
	findOne: mock((filter: unknown) =>
		makeQuery(
			() => state.candidates.find((item) => matchesFilter(item, filter)) ?? null
		)
	),
	aggregate: asyncMock(() => aggregateStatuses(state.candidates)),
};

const Save = {
	deleteMany: asyncMock((filter: unknown) => deleteRows(state.saves, filter)),
};

const Sponsorship = {
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.sponsorships, filter))
	),
	updateMany: asyncMock((filter: unknown, update: unknown) =>
		updateRows(state.sponsorships, filter, update)
	),
	deleteMany: asyncMock((filter: unknown) =>
		deleteRows(state.sponsorships, filter)
	),
};

const RawSource = {
	aggregate: asyncMock(() => aggregateRawSources()),
	findOneAndUpdate: asyncMock(
		(filter: unknown, update: unknown, options: TestDocument = {}) => {
			const existing = state.rawSources.find((source) =>
				matchesFilter(source, filter)
			);
			if (existing) {
				if (isRecord(update) && isRecord(update.$set)) {
					Object.assign(existing, update.$set);
				}
				return existing;
			}
			const inserted: TestDocument = {
				...(isRecord(update) && isRecord(update.$setOnInsert)
					? update.$setOnInsert
					: {}),
				_id: nextId(),
			};
			if (isRecord(update) && isRecord(update.$set)) {
				Object.assign(inserted, update.$set);
			}
			state.rawSources.push(inserted);
			return options.new === false ? null : inserted;
		}
	),
	deleteMany: asyncMock((filter: unknown) =>
		deleteRows(state.rawSources, filter)
	),
};

const ScrapeJob = {
	base: { isValidObjectId: isObjectId },
	create: asyncMock((input: TestDocument) => {
		const document = { ...input, _id: nextId() };
		state.jobs.push(document);
		return document;
	}),
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.jobs, filter))
	),
	findById: mock((id: string) =>
		makeQuery(() => findOne(state.jobs, id) ?? null)
	),
};

const UpdateRequest = {
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.updateRequests, filter))
	),
	findByIdAndUpdate: asyncMock((id: string, update: unknown) => {
		const document = findOne(state.updateRequests, id);
		if (!document) {
			return null;
		}
		applyUpdate(document, update);
		return document;
	}),
};

const User = {
	find: mock((filter: unknown) =>
		makeQuery(() => findRows(state.users, filter))
	),
};

const authOperations: Array<{
	method: string;
	body: TestDocument;
	requestMarker: string | null;
}> = [];

interface AuthApiInput {
	body: TestDocument;
	headers: Headers;
}

function recordAuthOperation(method: string, input: AuthApiInput): void {
	authOperations.push({
		method,
		body: input.body,
		requestMarker: input.headers.get("x-route-test"),
	});
}

const authApi = {
	createUser: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("createUser", input);
		const document = { ...input.body, _id: nextId() };
		state.users.push(document);
		return { user: document };
	}),
	setRole: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("setRole", input);
		const userId = String(input.body.userId);
		const user = getUser(userId);
		if (user) {
			user.role = input.body.role;
		}
		return { user: user ? { id: userId, role: user.role } : null };
	}),
	banUser: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("banUser", input);
		const userId = String(input.body.userId);
		const user = getUser(userId);
		if (user) {
			user.banned = true;
			user.banReason = input.body.banReason;
			user.banExpiresIn = input.body.banExpiresIn;
		}
		return { user };
	}),
	unbanUser: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("unbanUser", input);
		const userId = String(input.body.userId);
		const user = getUser(userId);
		if (user) {
			user.banned = false;
			user.banReason = undefined;
			user.banExpiresIn = undefined;
		}
		return { user };
	}),
	revokeUserSessions: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("revokeUserSessions", input);
		const userId = String(input.body.userId);
		for (const session of [...state.sessions]) {
			if (session.userId === userId) {
				state.sessions.splice(state.sessions.indexOf(session), 1);
			}
		}
		return { ok: true };
	}),
	listUserSessions: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("listUserSessions", input);
		const userId = String(input.body.userId);
		return {
			sessions: state.sessions.filter((session) => session.userId === userId),
		};
	}),
	revokeUserSession: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("revokeUserSession", input);
		const token = String(input.body.sessionToken);
		for (const session of [...state.sessions]) {
			if (session.token === token) {
				state.sessions.splice(state.sessions.indexOf(session), 1);
			}
		}
		return { ok: true };
	}),
	removeUser: asyncMock((input: AuthApiInput) => {
		recordAuthOperation("removeUser", input);
		const userId = String(input.body.userId);
		const user = getUser(userId);
		if (user) {
			state.users.splice(state.users.indexOf(user), 1);
		}
		return { ok: true };
	}),
};

const processEntryById = asyncMock(() => ({ ok: true }));
const embedEntry = mock(() => Promise.resolve());
const processNewsById = asyncMock(() => ({ ok: true }));

const scraperCalls: string[] = [];
const assertPublicHttpsUrl = asyncMock((value: string) => {
	const url = new URL(value);
	if (url.hostname === "private.example.test") {
		throw new Error("URL resolves to a private address");
	}
	return url;
});
const runComponentLibraryImport = asyncMock(() => {
	scraperCalls.push("runComponentLibraryImport");
});
const runGithubImport = asyncMock((jobId: string, count: number) => {
	scraperCalls.push(`runGithubImport:${jobId}:${count}`);
});
const runDiscordImport = asyncMock((jobId: string, count: number) => {
	scraperCalls.push(`runDiscordImport:${jobId}:${count}`);
});
const runTelegramImport = asyncMock((jobId: string, count: number) => {
	scraperCalls.push(`runTelegramImport:${jobId}:${count}`);
});
const discoverGitHubStars = asyncMock((count?: number) =>
	count === undefined
		? state.discoveredGithub
		: state.discoveredGithub.slice(0, count)
);
const runJob = asyncMock((jobId: string) => {
	scraperCalls.push(`runJob:${jobId}`);
	const job = findOne(state.jobs, jobId);
	if (job) {
		job.status = "completed";
		job.extractedCount = 1;
	}
});
const ingestAllDiscordChannels = asyncMock(() => {
	scraperCalls.push("ingestAllDiscordChannels");
});
const ingestTelegramPosts = asyncMock((days: number) => {
	scraperCalls.push(`ingestTelegramPosts:${days}`);
});
const claimAndRun = asyncMock((sourceKind: string) => `claimed-${sourceKind}`);
const pipelineCounts = asyncMock(() => ({
	ingested: 4,
	triaged: 3,
	catalog: 1,
	news: 1,
	skipped: 1,
	extracted: 1,
	newsWritten: 0,
	failed: 0,
	waitingTriage: 1,
	waitingExtract: 0,
	waitingNews: 1,
}));
const backfillImages = asyncMock((limit: number) => ({ processed: limit }));

const findOrgMember = asyncMock(
	(filter: { organizationId: string; userId: string }) =>
		orgMembers.find(
			(member) =>
				member.organizationId === filter.organizationId &&
				member.userId === filter.userId
		) ?? null
);

mock.module("@updatenight/auth", () => ({ auth: { api: authApi } }));
mock.module("@updatenight/db", () => ({
	AuditLog: { create: createAuditLog },
	Brand,
	BrandClaim,
	Candidate,
	client: { db: () => ({ collection: () => ({ findOne: findOrgMember }) }) },
	connectMongo,
	Entry,
	News,
	RawSource,
	Save,
	ScrapeJob,
	Sponsorship,
	UpdateRequest,
	User,
}));
mock.module("@updatenight/ai", () => ({
	embedEntry,
	processEntryById,
	processNewsById,
}));
mock.module("@updatenight/scraper", () => ({
	assertPublicHttpsUrl,
	backfillImages,
	claimAndRun,
	discoverGitHubStars,
	ingestAllDiscordChannels,
	ingestTelegramPosts,
	pipelineCounts,
	runComponentLibraryImport,
	runDiscordImport,
	runGithubImport,
	runJob,
	runTelegramImport,
}));

const { admin } = await import("../src/routes/admin.ts");

function adminAppForRole(role: TestRole) {
	const app = new Hono<AppEnv>();
	app.use("*", async (context, next) => {
		context.set(
			"user",
			role
				? { id: "route-test-admin", email: "admin@example.test", role }
				: null
		);
		await next();
	});
	app.route("/admin", admin);
	return app;
}

function callAdmin(
	role: TestRole,
	path: string,
	method = "POST",
	body?: unknown
): Promise<Response> {
	const headers = new Headers({ "x-route-test": "forwarded" });
	const init: RequestInit = { method, headers };
	if (body !== undefined) {
		headers.set("Content-Type", "application/json");
		init.body = JSON.stringify(body);
	}
	return Promise.resolve(adminAppForRole(role).request(`/admin${path}`, init));
}

function resetMocks(): void {
	state.audit.splice(0);
	state.brands.splice(0);
	state.brandClaims.splice(0);
	state.candidates.splice(0);
	state.entries.splice(0);
	state.jobs.splice(0);
	state.news.splice(0);
	state.rawSources.splice(0);
	state.saves.splice(0);
	state.sessions.splice(0);
	state.sponsorships.splice(0);
	state.updateRequests.splice(0);
	state.users.splice(0);
	state.discoveredGithub.splice(0);
	authOperations.splice(0);
	scraperCalls.splice(0);
	idSequence = 100;
	addSeedRows();
	mock.clearAllMocks();
}

beforeEach(resetMocks);

describe("admin API mutation workflows", () => {
	it("creates, updates, processes, and archives entries with boundary checks", async () => {
		const denied = await callAdmin("editor", "/entries", "POST", {
			kind: "tool",
			slug: "editor-entry",
			name: "Editor Entry",
			tagline: "Should be denied.",
			homepageUrl: "https://editor.example.test",
		});
		expect(denied.status).toBe(403);
		expect(Entry.create).not.toHaveBeenCalled();

		const invalid = await callAdmin("admin", "/entries", "POST", {
			kind: "tool",
			slug: "invalid-entry",
			name: "Invalid Entry",
			tagline: "Bad protocol.",
			homepageUrl: "javascript:alert(1)",
		});
		expect(invalid.status).toBe(400);
		expect(Entry.create).not.toHaveBeenCalled();

		const created = await callAdmin("admin", "/entries", "POST", {
			kind: "tool",
			slug: "created-tool",
			name: "Created Tool",
			tagline: "Created through the API route.",
			homepageUrl: "https://created.example.test",
			categories: ["testing"],
			tags: ["admin"],
			status: "draft",
		});
		expect(created.status).toBe(201);
		const entry = await responseDocument(created);
		const entryId = stringField(entry, "_id");
		expect(state.entries).toContainEqual(
			expect.objectContaining({
				_id: entryId,
				name: "Created Tool",
				source: { kind: "manual" },
				status: "draft",
			})
		);
		expect(state.audit).toContainEqual({
			action: "entry.create",
			actorId: "route-test-admin",
			targetId: entryId,
		});

		const updated = await callAdmin("admin", `/entries/${entryId}`, "PATCH", {
			name: "Published Tool",
			status: "published",
		});
		expect(updated.status).toBe(200);
		expect(state.entries).toContainEqual(
			expect.objectContaining({
				_id: entryId,
				name: "Published Tool",
				status: "published",
			})
		);
		expect(embedEntry).toHaveBeenCalledWith(
			expect.objectContaining({ _id: entryId, name: "Published Tool" })
		);
		expect(state.audit.at(-1)).toMatchObject({
			action: "entry.update",
			actorId: "route-test-admin",
			targetId: entryId,
		});

		const processed = await callAdmin("admin", `/entries/${entryId}/process`);
		expect(processed.status).toBe(200);
		expect(await processed.json()).toEqual({ ok: true });
		expect(processEntryById).toHaveBeenCalledWith(entryId);

		const archived = await callAdmin("admin", `/entries/${entryId}`, "DELETE");
		expect(archived.status).toBe(200);
		expect(state.entries.find((item) => item._id === entryId)?.status).toBe(
			"archived"
		);
		expect(state.audit.at(-1)).toMatchObject({
			action: "entry.archive",
			targetId: entryId,
		});

		const hardDeleted = await callAdmin(
			"admin",
			`/entries/${ID_HARD_DELETE_ENTRY}/hard`,
			"DELETE"
		);
		expect(hardDeleted.status).toBe(200);
		expect(
			state.entries.some((item) => item._id === ID_HARD_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.saves.some((save) => save.entryId === ID_HARD_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.sponsorships.some(
				(sponsorship) => sponsorship.entryId === ID_HARD_DELETE_ENTRY
			)
		).toBe(false);
		expect(
			state.news.find((item) => item._id === ID_NEWS_ONE)?.entries
		).toEqual([ID_BULK_DELETE_ENTRY]);
		expect(state.audit.at(-1)).toMatchObject({
			action: "entry.delete",
			targetId: ID_HARD_DELETE_ENTRY,
		});
	});

	it("applies entry bulk publish, process, archive cascades, and hard deletion", async () => {
		const invalid = await callAdmin("admin", "/entries/bulk-publish", "POST", {
			ids: [123],
		});
		expect(invalid.status).toBe(400);
		expect(Entry.updateMany).not.toHaveBeenCalled();

		const published = await callAdmin(
			"admin",
			"/entries/bulk-publish",
			"POST",
			{
				ids: [ID_BULK_ENTRY_ONE, ID_BULK_ENTRY_TWO],
			}
		);
		expect(published.status).toBe(200);
		expect(
			state.entries.filter((item) =>
				[ID_BULK_ENTRY_ONE, ID_BULK_ENTRY_TWO].includes(String(item._id))
			)
		).toEqual([
			expect.objectContaining({ status: "published" }),
			expect.objectContaining({ status: "published" }),
		]);
		expect(processEntryById).toHaveBeenCalledWith(ID_BULK_ENTRY_ONE);
		expect(processEntryById).toHaveBeenCalledWith(ID_BULK_ENTRY_TWO);

		const processed = await callAdmin(
			"admin",
			"/entries/bulk-process",
			"POST",
			{
				ids: [ID_PRIMARY_ENTRY, ID_BULK_ENTRY_ONE],
			}
		);
		expect(processed.status).toBe(200);
		expect(processEntryById).toHaveBeenCalledWith(ID_PRIMARY_ENTRY);

		const archived = await callAdmin("admin", "/entries/bulk-archive", "POST", {
			ids: [ID_COMPONENT_LIBRARY],
		});
		expect(archived.status).toBe(200);
		expect(
			state.entries.find((item) => item._id === ID_COMPONENT_LIBRARY)?.status
		).toBe("archived");
		expect(
			state.entries.find((item) => item._id === ID_COMPONENT)?.status
		).toBe("archived");

		const hardDeleted = await callAdmin(
			"admin",
			"/entries/bulk-hard-delete",
			"POST",
			{ ids: [ID_BULK_DELETE_ENTRY] }
		);
		expect(hardDeleted.status).toBe(200);
		expect(
			state.entries.some((item) => item._id === ID_BULK_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.saves.some((save) => save.entryId === ID_BULK_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.news.find((item) => item._id === ID_NEWS_ONE)?.entries
		).toEqual([ID_HARD_DELETE_ENTRY]);
	});

	it("serves the admin table records with their related publisher data", async () => {
		const entries = await callAdmin("admin", "/entries?status=draft", "GET");
		expect(entries.status).toBe(200);
		const entryRows = await responseDocuments(entries);
		expect(entryRows.length).toBeGreaterThan(0);
		expect(entryRows.every((entry) => entry.status === "draft")).toBe(true);

		const news = await callAdmin("admin", "/news", "GET");
		expect(news.status).toBe(200);
		expect(await responseDocuments(news)).toHaveLength(2);

		const claims = await callAdmin("admin", "/brand-claims", "GET");
		expect(claims.status).toBe(200);
		const claimRows = await responseDocuments(claims);
		expect(claimRows).toContainEqual(
			expect.objectContaining({
				_id: "claim-primary",
				brand: expect.objectContaining({
					_id: ID_BRAND_ONE,
					name: "Primary Publisher",
				}),
			})
		);

		const brands = await callAdmin("admin", "/brands", "GET");
		expect(brands.status).toBe(200);
		expect(await responseDocuments(brands)).toContainEqual(
			expect.objectContaining({ _id: ID_BRAND_ONE, entryCount: 1 })
		);

		const sponsorships = await callAdmin("admin", "/sponsorships", "GET");
		expect(sponsorships.status).toBe(200);
		expect(await responseDocuments(sponsorships)).toHaveLength(3);
	});

	it("resolves and dismisses update requests only for existing requests", async () => {
		const listed = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests`,
			"GET"
		);
		expect(listed.status).toBe(200);
		expect(await responseDocuments(listed)).toHaveLength(2);

		const resolved = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests/update-request-1`,
			"PATCH",
			{ status: "resolved" }
		);
		expect(resolved.status).toBe(200);
		expect(
			state.updateRequests.find((request) => request._id === "update-request-1")
				?.status
		).toBe("resolved");

		const dismissed = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests/update-request-2`,
			"PATCH",
			{ status: "dismissed" }
		);
		expect(dismissed.status).toBe(200);
		expect(
			state.updateRequests.find((request) => request._id === "update-request-2")
				?.status
		).toBe("dismissed");

		const invalid = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests/update-request-1`,
			"PATCH",
			{ status: "pending" }
		);
		expect(invalid.status).toBe(400);
		expect(
			state.updateRequests.find((request) => request._id === "update-request-1")
				?.status
		).toBe("resolved");
	});

	it("persists news drafts and publishing, runs processing, and removes selected rows", async () => {
		const created = await callAdmin("admin", "/news", "POST", {
			sourceName: "Route test source",
			sourceUrl: "https://news.example.test/item",
			title: "Route Test News",
			summary: "A draft created through the actual API route.",
			status: "draft",
		});
		expect(created.status).toBe(201);
		const item = await responseDocument(created);
		const itemId = stringField(item, "_id");
		expect(state.news.find((news) => news._id === itemId)).toMatchObject({
			title: "Route Test News",
			status: "draft",
		});
		expect(item.ingestedAt).toBeDefined();
		expect(state.audit.at(-1)).toMatchObject({
			action: "news.create",
			actorId: "route-test-admin",
			targetId: itemId,
		});

		const updated = await callAdmin("admin", `/news/${itemId}`, "PATCH", {
			status: "published",
			summary: "Ready for readers.",
		});
		expect(updated.status).toBe(200);
		expect(state.news.find((news) => news._id === itemId)).toMatchObject({
			status: "published",
			summary: "Ready for readers.",
		});
		expect(state.audit.at(-1)).toMatchObject({ action: "news.update" });

		const bulkPublished = await callAdmin(
			"admin",
			"/news/bulk-publish",
			"POST",
			{ ids: [ID_NEWS_ONE] }
		);
		expect(bulkPublished.status).toBe(200);
		expect(state.news.find((news) => news._id === ID_NEWS_ONE)?.status).toBe(
			"published"
		);
		expect(state.news.find((news) => news._id === ID_NEWS_TWO)?.status).toBe(
			"draft"
		);

		const processed = await callAdmin("admin", `/news/${itemId}/process`);
		expect(processed.status).toBe(200);
		expect(processNewsById).toHaveBeenCalledWith(itemId);
		await callAdmin("admin", "/news/bulk-process", "POST", {
			ids: [ID_NEWS_ONE, ID_NEWS_TWO],
		});
		expect(processNewsById).toHaveBeenCalledWith(ID_NEWS_ONE);
		expect(processNewsById).toHaveBeenCalledWith(ID_NEWS_TWO);

		const deleted = await callAdmin("admin", "/news/bulk-delete", "POST", {
			ids: [itemId],
		});
		expect(deleted.status).toBe(200);
		expect(state.news.some((news) => news._id === itemId)).toBe(false);
		const singleDelete = await callAdmin(
			"admin",
			`/news/${ID_NEWS_TWO}`,
			"DELETE"
		);
		expect(singleDelete.status).toBe(200);
		expect(state.news.some((news) => news._id === ID_NEWS_TWO)).toBe(false);
		expect(state.audit.at(-1)).toMatchObject({ action: "news.delete" });
	});

	it("approves and rejects claims, promotes candidates, and changes selected brands", async () => {
		const pendingCandidates = await callAdmin(
			"admin",
			"/candidates?status=pending",
			"GET"
		);
		expect(pendingCandidates.status).toBe(200);
		expect(await responseDocuments(pendingCandidates)).toHaveLength(2);

		// A claimant who no longer manages the organization cannot be approved.
		orgMembers[0].role = "member";
		const stale = await callAdmin(
			"admin",
			"/brand-claims/claim-primary/approve"
		);
		expect(stale.status).toBe(403);
		expect(
			state.brandClaims.find((claim) => claim._id === "claim-primary")?.status
		).toBe("pending");
		orgMembers[0].role = "owner";

		const approved = await callAdmin(
			"admin",
			"/brand-claims/claim-primary/approve"
		);
		expect(approved.status).toBe(200);
		expect(await approved.json()).toEqual({ ok: true });
		expect(
			state.brands.find((brand) => brand._id === ID_BRAND_ONE)
		).toMatchObject({
			orgId: "org-primary",
			verified: true,
		});
		expect(
			state.brandClaims.find((claim) => claim._id === "claim-primary")?.status
		).toBe("approved");

		const rejected = await callAdmin(
			"admin",
			"/brand-claims/claim-reject/reject"
		);
		expect(rejected.status).toBe(200);
		expect(
			state.brandClaims.find((claim) => claim._id === "claim-reject")?.status
		).toBe("rejected");

		const candidateApproval = await callAdmin(
			"admin",
			"/candidates/candidate-approve/approve"
		);
		expect(candidateApproval.status).toBe(201);
		const approvedEntry = await responseDocument(candidateApproval);
		const approvedEntryId = stringField(approvedEntry, "_id");
		expect(
			state.candidates.find(
				(candidate) => candidate._id === "candidate-approve"
			)?.status
		).toBe("approved");
		expect(saveCandidate).toHaveBeenCalledTimes(1);
		expect(
			state.entries.find((entry) => entry._id === approvedEntryId)
		).toMatchObject({
			kind: "tool",
			name: "Candidate Tool",
			slug: "candidate-tool",
			status: "draft",
			source: { kind: "github" },
		});
		expect(state.audit.at(-1)).toMatchObject({ action: "candidate.approve" });

		const candidateRejection = await callAdmin(
			"admin",
			"/candidates/candidate-reject/reject",
			"POST",
			{ reason: "Not a fit" }
		);
		expect(candidateRejection.status).toBe(200);
		expect(
			state.candidates.find((candidate) => candidate._id === "candidate-reject")
		).toMatchObject({
			status: "rejected",
			rejectionReason: "Not a fit",
		});
		const approvedCandidates = await callAdmin(
			"admin",
			"/candidates?status=approved",
			"GET"
		);
		expect(await responseDocuments(approvedCandidates)).toEqual([
			expect.objectContaining({ _id: "candidate-approve", status: "approved" }),
		]);

		const updatedBrand = await callAdmin(
			"admin",
			`/brands/${ID_BRAND_ONE}`,
			"PATCH",
			{ name: "Renamed Publisher", website: "https://publisher.example.test" }
		);
		expect(updatedBrand.status).toBe(200);
		expect(
			state.brands.find((brand) => brand._id === ID_BRAND_ONE)
		).toMatchObject({
			name: "Renamed Publisher",
			website: "https://publisher.example.test",
		});

		const bulkVerified = await callAdmin(
			"admin",
			"/brands/bulk-verify",
			"POST",
			{
				ids: [ID_BRAND_TWO],
			}
		);
		expect(bulkVerified.status).toBe(200);
		expect(
			state.brands.find((brand) => brand._id === ID_BRAND_TWO)?.verified
		).toBe(true);
		const deleted = await callAdmin("admin", "/brands/bulk-delete", "POST", {
			ids: [ID_BRAND_TWO],
		});
		expect(deleted.status).toBe(200);
		expect(state.brands.some((brand) => brand._id === ID_BRAND_TWO)).toBe(
			false
		);

		const invalidBrandId = await callAdmin(
			"admin",
			"/brands/not-an-object-id",
			"PATCH",
			{ name: "Should not write" }
		);
		expect(invalidBrandId.status).toBe(404);
		expect(state.brands.find((brand) => brand._id === ID_BRAND_ONE)?.name).toBe(
			"Renamed Publisher"
		);
		const singleBrandDelete = await callAdmin(
			"admin",
			`/brands/${ID_BRAND_ONE}`,
			"DELETE"
		);
		expect(singleBrandDelete.status).toBe(200);
		expect(state.brands.some((brand) => brand._id === ID_BRAND_ONE)).toBe(
			false
		);
	});

	it("delegates role, ban, and session changes with actor audits and input guards", async () => {
		const forbidden = await callAdmin("editor", "/users/user-1/role", "PATCH", {
			role: "admin",
		});
		expect(forbidden.status).toBe(403);
		expect(authOperations).toHaveLength(0);

		const invalidBan = await callAdmin("admin", "/users/user-1/ban", "POST", {
			expiresInDays: "seven",
		});
		expect(invalidBan.status).toBe(400);
		expect(authOperations).toHaveLength(0);

		const roleChanged = await callAdmin(
			"admin",
			"/users/user-1/role",
			"PATCH",
			{ role: "admin" }
		);
		expect(roleChanged.status).toBe(200);
		expect(state.users.find((user) => user._id === "user-1")?.role).toBe(
			"admin"
		);
		expect(authOperations[0]).toMatchObject({
			method: "setRole",
			body: { role: "admin", userId: "user-1" },
			requestMarker: "forwarded",
		});
		expect(state.audit.at(-1)).toMatchObject({
			action: "user.setRole",
			actorId: "route-test-admin",
			targetId: "user-1",
			meta: { role: "admin" },
		});

		const banned = await callAdmin("admin", "/users/user-1/ban", "POST", {
			reason: "Repeated abuse",
			expiresInDays: 7,
		});
		expect(banned.status).toBe(200);
		expect(state.users.find((user) => user._id === "user-1")).toMatchObject({
			banned: true,
			banReason: "Repeated abuse",
			banExpiresIn: 604_800,
		});
		expect(state.audit.at(-1)).toMatchObject({
			action: "user.ban",
			targetId: "user-1",
		});

		const sessionsResponse = await callAdmin(
			"admin",
			"/users/user-1/sessions",
			"GET"
		);
		expect(sessionsResponse.status).toBe(200);
		expect(await sessionsResponse.json()).toEqual([
			{ userId: "user-1", token: "session-one", label: "Desktop" },
			{ userId: "user-1", token: "session-two", label: "Mobile" },
		]);

		const singleRevoke = await callAdmin(
			"admin",
			"/users/user-1/sessions/session-one",
			"DELETE"
		);
		expect(singleRevoke.status).toBe(200);
		expect(
			state.sessions.some((session) => session.token === "session-one")
		).toBe(false);
		expect(authOperations.at(-1)).toMatchObject({
			method: "revokeUserSession",
			body: { sessionToken: "session-one" },
		});

		const unbanned = await callAdmin("admin", "/users/user-1/unban");
		expect(unbanned.status).toBe(200);
		expect(state.users.find((user) => user._id === "user-1")?.banned).toBe(
			false
		);

		const revokeAll = await callAdmin("admin", "/users/user-1/revoke-sessions");
		expect(revokeAll.status).toBe(200);
		expect(
			state.sessions.filter((session) => session.userId === "user-1")
		).toHaveLength(0);
		expect(
			state.sessions.find((session) => session.userId === "user-2")?.token
		).toBe("session-three");
		expect(state.audit.at(-1)).toMatchObject({
			action: "user.revokeSessions",
			targetId: "user-1",
		});
	});

	it("creates, unbans, and deletes users through the Better Auth boundary", async () => {
		const invalidCreate = await callAdmin("admin", "/users", "POST", {
			email: "invalid-user@example.test",
			name: "Invalid User",
			password: "short",
		});
		expect(invalidCreate.status).toBe(400);
		expect(authApi.createUser).not.toHaveBeenCalled();

		const created = await callAdmin("admin", "/users", "POST", {
			email: "created-user@example.test",
			name: "Created User",
			password: "long-enough-password",
			role: "editor",
		});
		expect(created.status).toBe(201);
		const createBody = await responseDocument(created);
		if (!isRecord(createBody.user)) {
			throw new Error("Expected the create-user response to contain a user.");
		}
		const createdUserId = stringField(createBody.user, "_id");
		expect(
			state.users.find((user) => user._id === createdUserId)
		).toMatchObject({
			email: "created-user@example.test",
			name: "Created User",
			role: "editor",
		});
		expect(authOperations[0]).toMatchObject({
			method: "createUser",
			requestMarker: "forwarded",
		});

		const listedUsers = await callAdmin("admin", "/users", "GET");
		expect(listedUsers.status).toBe(200);
		expect(await responseDocuments(listedUsers)).toHaveLength(3);

		const firstUser = state.users.find((user) => user._id === "user-1");
		const secondUser = state.users.find((user) => user._id === "user-2");
		if (!(firstUser && secondUser)) {
			throw new Error(
				"Expected seeded users before running bulk user actions."
			);
		}
		firstUser.banned = true;
		secondUser.banned = true;
		const bulkUnban = await callAdmin("admin", "/users/bulk-unban", "POST", {
			ids: ["user-2"],
		});
		expect(bulkUnban.status).toBe(200);
		expect(firstUser.banned).toBe(true);
		expect(secondUser.banned).toBe(false);
		expect(state.audit).toContainEqual(
			expect.objectContaining({ action: "user.unban", targetId: "user-2" })
		);

		const singleDelete = await callAdmin(
			"admin",
			`/users/${createdUserId}`,
			"DELETE"
		);
		expect(singleDelete.status).toBe(200);
		expect(state.users.some((user) => user._id === createdUserId)).toBe(false);
		expect(state.audit).toContainEqual(
			expect.objectContaining({
				action: "user.delete",
				targetId: createdUserId,
			})
		);

		const invalidBulkDelete = await callAdmin(
			"admin",
			"/users/bulk-delete",
			"POST",
			{ ids: ["user-2", 7] }
		);
		expect(invalidBulkDelete.status).toBe(400);
		expect(state.users.some((user) => user._id === "user-2")).toBe(true);

		const bulkDelete = await callAdmin("admin", "/users/bulk-delete", "POST", {
			ids: ["user-2"],
		});
		expect(bulkDelete.status).toBe(200);
		expect(state.users.some((user) => user._id === "user-2")).toBe(false);
		expect(state.users.some((user) => user._id === "user-1")).toBe(true);
		expect(state.audit).toContainEqual(
			expect.objectContaining({ action: "user.delete", targetId: "user-2" })
		);
	});

	it("approves and cancels only selected sponsorships", async () => {
		const denied = await callAdmin(
			"editor",
			"/sponsorships/bulk-approve",
			"POST",
			{ ids: ["sponsor-one"] }
		);
		expect(denied.status).toBe(403);
		expect(Sponsorship.updateMany).not.toHaveBeenCalled();

		const approved = await callAdmin(
			"admin",
			"/sponsorships/bulk-approve",
			"POST",
			{ ids: ["sponsor-one"] }
		);
		expect(approved.status).toBe(200);
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-one")?.status
		).toBe("active");
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-two")?.status
		).toBe("pending");

		const invalid = await callAdmin(
			"admin",
			"/sponsorships/bulk-cancel",
			"POST",
			{ ids: [null] }
		);
		expect(invalid.status).toBe(400);
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-two")?.status
		).toBe("pending");

		const canceled = await callAdmin(
			"admin",
			"/sponsorships/bulk-cancel",
			"POST",
			{ ids: ["sponsor-two"] }
		);
		expect(canceled.status).toBe(200);
		expect(
			state.sponsorships.find((item) => item._id === "sponsor-two")?.status
		).toBe("canceled");
	});

	it("reports scrape state, polls jobs, and runs the GitHub test import", async () => {
		state.rawSources.push(
			{
				kind: "github",
				processed: true,
				url: "https://github.example.test/done",
			},
			{
				kind: "github",
				processed: false,
				url: "https://github.example.test/next",
			}
		);

		const scrapeStatus = await callAdmin("admin", "/scrape/status", "GET");
		expect(scrapeStatus.status).toBe(200);
		expect(await responseDocument(scrapeStatus)).toMatchObject({
			pipeline: { ingested: 4, waitingTriage: 1, waitingNews: 1 },
			rawSources: { github: { processed: 1, unprocessed: 1 } },
			candidates: { pending: 2 },
			entries: { draft: 5, published: 2 },
			news: { draft: 2 },
			recentJobs: [
				expect.objectContaining({ _id: ID_JOB_ONE, sourceKind: "github" }),
			],
		});
		const imageStats = await callAdmin(
			"admin",
			"/scrape/image-backfill/stats",
			"GET"
		);
		expect(imageStats.status).toBe(200);
		expect(await responseDocument(imageStats)).toEqual({
			total: 7,
			missingOg: 7,
			missingShot: 7,
		});

		const existingJob = await callAdmin("admin", `/jobs/${ID_JOB_ONE}`, "GET");
		expect(existingJob.status).toBe(200);
		expect(await responseDocument(existingJob)).toMatchObject({
			_id: ID_JOB_ONE,
			status: "completed",
		});
		const jobLookupCount = ScrapeJob.findById.mock.calls.length;
		const missingJob = await callAdmin(
			"admin",
			"/jobs/not-an-object-id",
			"GET"
		);
		expect(missingJob.status).toBe(404);
		expect(ScrapeJob.findById).toHaveBeenCalledTimes(jobLookupCount);

		const noStars = await callAdmin("admin", "/scrape/github-test");
		expect(noStars.status).toBe(404);
		expect(ScrapeJob.create).not.toHaveBeenCalled();

		state.discoveredGithub.push({
			url: "https://github.example.test/route-test",
			rawText: "A GitHub discovery result.",
		});
		const testImport = await callAdmin("admin", "/scrape/github-test");
		expect(testImport.status).toBe(200);
		const result = await responseDocument(testImport);
		const testJobId = stringField(result, "jobId");
		expect(result.candidate).toBeNull();
		expect(result.job).toMatchObject({
			_id: testJobId,
			status: "completed",
			sourceKind: "github",
		});
		expect(state.rawSources).toContainEqual(
			expect.objectContaining({
				kind: "github",
				ref: testJobId,
				url: "https://github.example.test/route-test",
				processed: false,
			})
		);
		expect(runJob).toHaveBeenCalledWith(testJobId);
	});

	it("queues scrape imports, validates public URLs, runs triggers, and purges precisely", async () => {
		const denied = await callAdmin("editor", "/scrape/github-import", "POST", {
			count: 2,
		});
		expect(denied.status).toBe(403);
		expect(ScrapeJob.create).not.toHaveBeenCalled();

		const invalidImport = await callAdmin(
			"admin",
			"/scrape/github-import",
			"POST",
			{ count: 0 }
		);
		expect(invalidImport.status).toBe(400);
		expect(ScrapeJob.create).not.toHaveBeenCalled();

		for (const route of [
			{ kind: "github", path: "/scrape/github-import", run: runGithubImport },
			{
				kind: "discord",
				path: "/scrape/discord-import",
				run: runDiscordImport,
			},
			{
				kind: "telegram",
				path: "/scrape/telegram-import",
				run: runTelegramImport,
			},
		]) {
			const response = await callAdmin("admin", route.path, "POST", {
				count: 3,
			});
			expect(response.status).toBe(200);
			const result = await responseDocument(response);
			const jobId = stringField(result, "jobId");
			expect(state.jobs.find((job) => job._id === jobId)).toMatchObject({
				status: "queued",
				sourceKind: route.kind,
				inputSize: 3,
			});
			expect(route.run).toHaveBeenCalledWith(jobId, 3);
		}

		const componentSourceCount = state.rawSources.length;
		const blockedLibrary = await callAdmin(
			"admin",
			"/scrape/component-library",
			"POST",
			{
				name: "Unsafe Library",
				componentsUrl: "https://private.example.test/components",
			}
		);
		expect(blockedLibrary.status).toBe(400);
		expect(state.rawSources).toHaveLength(componentSourceCount);

		const queuedLibrary = await callAdmin(
			"admin",
			"/scrape/component-library",
			"POST",
			{
				name: "Safe Library",
				componentsUrl: "https://ui.example.test/components",
				homepageUrl: "https://ui.example.test",
			}
		);
		expect(queuedLibrary.status).toBe(200);
		const libraryJob = await responseDocument(queuedLibrary);
		const libraryJobId = stringField(libraryJob, "jobId");
		expect(state.jobs.find((job) => job._id === libraryJobId)).toMatchObject({
			status: "queued",
			sourceKind: "component-library",
		});
		expect(state.rawSources.at(-1)).toMatchObject({
			kind: "component-library",
			url: "https://ui.example.test/components",
			processed: false,
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(scraperCalls).toContain("runComponentLibraryImport");

		state.rawSources.splice(0);
		state.rawSources.push({
			_id: nextId(),
			kind: "github",
			url: "https://github.example.test/existing",
			rawText: "Existing source",
			processed: false,
		});
		state.discoveredGithub.push(
			{
				url: "https://github.example.test/existing",
				rawText: "Duplicate source",
			},
			{
				url: "https://github.example.test/new",
				rawText: "New source",
			}
		);
		const githubTrigger = await callAdmin("admin", "/scrape/github-trigger");
		expect(githubTrigger.status).toBe(200);
		expect(await githubTrigger.json()).toMatchObject({ total: 2, newUrls: 1 });
		expect(state.rawSources).toHaveLength(2);
		expect(runJob).toHaveBeenCalled();

		const discordTrigger = await callAdmin("admin", "/scrape/discord-trigger");
		expect(discordTrigger.status).toBe(200);
		expect(await discordTrigger.json()).toEqual({ jobId: "claimed-discord" });
		expect(ingestAllDiscordChannels).toHaveBeenCalledTimes(1);
		const telegramTrigger = await callAdmin(
			"admin",
			"/scrape/telegram-trigger"
		);
		expect(telegramTrigger.status).toBe(200);
		expect(await telegramTrigger.json()).toEqual({ jobId: "claimed-telegram" });
		expect(ingestTelegramPosts).toHaveBeenCalledWith();

		const pasted = await callAdmin("admin", "/scrape/text-paste", "POST", {
			text: "Visit https://manual.example.test/a and https://manual.example.test/a then https://manual.example.test/b",
		});
		expect(pasted.status).toBe(200);
		expect(await pasted.json()).toMatchObject({ urlCount: 2, newCount: 2 });
		expect(
			state.rawSources.filter((source) => source.kind === "manual")
		).toHaveLength(2);

		const backfill = await callAdmin(
			"admin",
			"/scrape/image-backfill",
			"POST",
			{
				limit: 4,
			}
		);
		expect(backfill.status).toBe(200);
		expect(await backfill.json()).toEqual({ processed: 4 });
		expect(backfillImages).toHaveBeenCalledWith(4);
		const invalidBackfill = await callAdmin(
			"admin",
			"/scrape/image-backfill",
			"POST",
			{ limit: 0 }
		);
		expect(invalidBackfill.status).toBe(400);
		expect(backfillImages).toHaveBeenCalledTimes(1);

		state.rawSources.splice(0);
		state.rawSources.push(
			{ kind: "github", processed: true, url: "https://github.example.test/a" },
			{
				kind: "github",
				processed: false,
				url: "https://github.example.test/b",
			},
			{
				kind: "telegram",
				processed: true,
				url: "https://telegram.example.test/a",
			}
		);
		const purged = await callAdmin(
			"admin",
			"/scrape/raw-sources/purge",
			"POST",
			{
				kind: "github",
				processed: "true",
			}
		);
		expect(purged.status).toBe(200);
		expect(await purged.json()).toEqual({ ok: true, deleted: 1 });
		expect(state.rawSources).toEqual([
			{
				kind: "github",
				processed: false,
				url: "https://github.example.test/b",
			},
			{
				kind: "telegram",
				processed: true,
				url: "https://telegram.example.test/a",
			},
		]);
	});
});
