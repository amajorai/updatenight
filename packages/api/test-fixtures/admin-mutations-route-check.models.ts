import { mock } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import {
	applyUpdate,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";
import {
	type AuditEntry,
	aggregateRawSources,
	aggregateStatuses,
	asRecords,
	asyncMock,
	deleteRows,
	findOne,
	findOneAndUpdateRow,
	findRows,
	getUser,
	isObjectId,
	isRecord,
	nextId,
	state,
	type TestDocument,
	updateRows,
	withToObject,
} from "./admin-mutations-route-check.store.ts";

// Stand-ins for the @updatenight/db models and the Better Auth admin API
// used by the admin mutation route checks.

export const createAuditLog = asyncMock((entry: AuditEntry) => {
	state.audit.push(entry);
	return entry;
});

export const connectMongo = asyncMock(() => undefined);

// The route checks add products that are not in the directory yet.
export const findDuplicateEntry = asyncMock(() => null);

export const Entry = {
	base: { isValidObjectId: isObjectId },
	create: asyncMock((input: TestDocument) => {
		const document = { ...input, _id: nextId() };
		state.entries.push(document);
		return withToObject(document);
	}),
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.entries, filter))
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

export const News = {
	create: asyncMock((input: TestDocument) => {
		const document = { ...input, _id: nextId() };
		state.news.push(document);
		return document;
	}),
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.news, filter))
	),
	findOne: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.news, filter)[0] ?? null)
	),
	// A copy, as a read from the database is: a later write to the story
	// does not change what was read before it.
	findById: mock((id: string) =>
		fakeQuery(() => {
			const document = findOne(state.news, id);
			return document ? { ...document } : null;
		})
	),
	updateOne: asyncMock((filter: unknown, update: unknown) =>
		updateRows(state.news, filter, update)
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
	countDocuments: asyncMock(
		(filter: unknown) => findRows(state.news, filter).length
	),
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

export const Brand = {
	base: { isValidObjectId: isObjectId },
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.brands, filter))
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

export const BrandClaim = {
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.brandClaims, filter))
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

export const Candidate = {
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.candidates, filter))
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
		fakeQuery(
			() => state.candidates.find((item) => matchesFilter(item, filter)) ?? null
		)
	),
	aggregate: asyncMock(() => aggregateStatuses(state.candidates)),
};

export const Save = {
	deleteMany: asyncMock((filter: unknown) => deleteRows(state.saves, filter)),
};

export const Sponsorship = {
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.sponsorships, filter))
	),
	updateMany: asyncMock((filter: unknown, update: unknown) =>
		updateRows(state.sponsorships, filter, update)
	),
	deleteMany: asyncMock((filter: unknown) =>
		deleteRows(state.sponsorships, filter)
	),
};

export const RawSource = {
	aggregate: asyncMock(() => aggregateRawSources()),
	// Copies, like a database gives: a later write must not change what a
	// request already read.
	find: mock((filter: unknown) =>
		fakeQuery(() =>
			findRows(state.rawSources, filter).map((row) => ({ ...row }))
		)
	),
	updateOne: asyncMock((filter: unknown, update: unknown) => ({
		modifiedCount: findOneAndUpdateRow(state.rawSources, filter, update)
			? 1
			: 0,
	})),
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

export const ScrapeJob = {
	base: { isValidObjectId: isObjectId },
	// Refuses a second job with the same claim, as the unique index does.
	create: asyncMock((input: TestDocument) => {
		if (input.claim && state.jobs.some((job) => job.claim === input.claim)) {
			throw Object.assign(new Error("E11000 duplicate key"), { code: 11_000 });
		}
		const document = { ...input, _id: nextId() };
		state.jobs.push(document);
		return document;
	}),
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.jobs, filter))
	),
	findOne: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.jobs, filter)[0] ?? null)
	),
	updateMany: asyncMock((filter: unknown, update: unknown) =>
		updateRows(state.jobs, filter, update)
	),
	findById: mock((id: string) =>
		fakeQuery(() => findOne(state.jobs, id) ?? null)
	),
};

export const UpdateRequest = {
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.updateRequests, filter))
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

export const User = {
	find: mock((filter: unknown) =>
		fakeQuery(() => findRows(state.users, filter))
	),
};

// What can keep an account from being deleted, by user id: a mail address of
// the site and a plan.
export const mailOwners = new Set<string>();
export const plans = new Map<string, TestDocument>();

export const AdminMailAddress = {
	exists: asyncMock(({ userId }: { userId: string }) =>
		mailOwners.has(userId) ? { _id: `mail-${userId}` } : null
	),
};

export const Subscription = {
	findOne: mock(({ userId }: { userId: string }) =>
		fakeQuery(() => plans.get(userId) ?? null)
	),
};

export const authOperations: Array<{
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

export const authApi = {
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
