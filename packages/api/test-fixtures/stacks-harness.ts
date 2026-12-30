import { mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { fakeBudgetDatabase } from "./public-write-budgets.ts";
import { appWithViewer, jsonInit, type Viewer } from "./test-app.ts";

// The stand-ins behind the shared stack route tests (src/routes/stacks*.test.ts):
// the catalog, the stored stacks, the owner's profile and account, and the
// write budgets. The test files share them and reset them before each test.

export const NOW = new Date("2026-06-01T10:00:00.000Z");
export const LATER = new Date("2026-06-02T10:00:00.000Z");

export const TOOL_ID = "64b000000000000000000001";
export const MCP_ID = "64b000000000000000000002";
export const COMPONENT_ID = "64b000000000000000000003";
export const DRAFT_ID = "64b000000000000000000004";
export const GONE_ID = "64b000000000000000000009";
export const LIBRARY_ID = "64b000000000000000000005";

export const ACME = {
	_id: "brand-acme",
	logo: "https://cdn.example.test/acme.png",
	name: "Acme",
	slug: "acme",
	verified: true,
};

export type Row = Record<string, unknown> & { _id: string; status: string };

// The catalog the stand-in of Entry answers from.
export const CATALOG: Row[] = [
	{
		_id: TOOL_ID,
		brandId: "brand-acme",
		kind: "tool",
		name: "Harbor",
		slug: "harbor",
		status: "published",
		tagline: "Ship from any agent",
	},
	{
		_id: MCP_ID,
		kind: "mcp",
		name: "Pier MCP",
		slug: "pier-mcp",
		status: "published",
		tagline: "Query your databases",
	},
	{
		_id: COMPONENT_ID,
		componentLibrarySlug: "dock-ui",
		componentSlug: "button",
		kind: "component",
		name: "Button",
		slug: "dock-ui-button",
		status: "published",
		tagline: "A button",
	},
	{
		_id: DRAFT_ID,
		kind: "tool",
		name: "Not out yet",
		slug: "not-out-yet",
		status: "draft",
		tagline: "",
	},
	{
		_id: LIBRARY_ID,
		kind: "component-library",
		name: "Dock UI",
		slug: "dock-ui",
		status: "published",
		tagline: "Components",
	},
];

const ADA_ID = "user-ada";

export interface Stored {
	createdAt: Date;
	description: string;
	items: Record<string, unknown>[];
	listed?: boolean;
	ownerId: string;
	publicId: string;
	title: string;
	updatedAt: Date;
}

// A query a stand-in was asked: its filter, and how the query was built.
export type FindLog = QueryLog & { filter: Record<string, unknown> };

// What the stand-ins hold and how they answer. The reset before each test
// puts every value back.
export const state = {
	catalog: CATALOG,
	account: { name: "Ada Account" } as { name?: string } | null,
	duplicateIds: 0,
	finds: [] as FindLog[],
	// The link ids a stack was looked up by.
	accountLookups: [] as string[],
	lookups: [] as string[],
	profile: {
		displayName: "Ada",
		handle: "ada-builds",
		isPublic: true,
	} as { displayName?: string; handle?: string; isPublic?: boolean } | null,
	stacks: [] as Stored[],
	viewer: null as Viewer,
};

export const idsOf = (filter: Record<string, unknown>) =>
	((filter._id as { $in?: unknown[] } | undefined)?.$in ?? []).map(String);

export const Entry = {
	aggregate: async () => [],
	find: (filter: Record<string, unknown>) => {
		const log: FindLog = { filter };
		state.finds.push(log);
		return fakeQuery(() => {
			// By id: the entries of a stack. By slug and kind: the libraries
			// of its single components. By slug alone: the tools of the known
			// stacks.
			if (filter._id) {
				const ids = idsOf(filter);
				return state.catalog.filter(
					(row) => ids.includes(row._id) && row.status === filter.status
				);
			}
			const slugs = (filter.slug as { $in: string[] }).$in;
			return state.catalog.filter(
				(row) =>
					(filter.kind === undefined || row.kind === filter.kind) &&
					(filter.status === undefined || row.status === filter.status) &&
					slugs.includes(row.slug as string)
			);
		}, log);
	},
};

export const SharedStack = {
	countDocuments: async (filter: { ownerId: string }) =>
		state.stacks.filter((stack) => stack.ownerId === filter.ownerId).length,
	create: async (doc: Omit<Stored, "createdAt" | "updatedAt">) => {
		await Promise.resolve();
		const refused = state.duplicateIds > 0;
		if (refused) {
			state.duplicateIds -= 1;
		}
		// The unique index on the link id.
		if (
			refused ||
			state.stacks.some((stack) => stack.publicId === doc.publicId)
		) {
			throw Object.assign(new Error("E11000 duplicate key error"), {
				code: 11_000,
			});
		}
		const stored = { ...doc, createdAt: NOW, updatedAt: NOW };
		state.stacks.push(stored);
		return { toObject: () => stored };
	},
	deleteOne: async (filter: { ownerId: string; publicId: string }) => {
		await Promise.resolve();
		state.stacks = state.stacks.filter(
			(stack) =>
				!(
					stack.publicId === filter.publicId && stack.ownerId === filter.ownerId
				)
		);
	},
	find: (filter: {
		listed?: boolean;
		ownerId?: string;
		updatedAt?: { $lt: Date };
	}) => {
		const log: FindLog = { filter };
		state.finds.push(log);
		// By owner: the owner's own list. By `listed`: the Stacks directory,
		// last changed first, as many as the query asks for.
		return fakeQuery((built) => {
			if (filter.listed === undefined) {
				return state.stacks.filter((stack) => stack.ownerId === filter.ownerId);
			}
			const before = filter.updatedAt?.$lt;
			return state.stacks
				.filter(
					(stack) =>
						stack.listed === filter.listed &&
						(!before || stack.updatedAt < before)
				)
				.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
				.slice(0, built.limit);
		}, log);
	},
	findOne: (filter: { ownerId?: string; publicId: string }) => {
		state.lookups.push(filter.publicId);
		return fakeQuery(
			() =>
				state.stacks.find(
					(stack) =>
						stack.publicId === filter.publicId &&
						(filter.ownerId === undefined || stack.ownerId === filter.ownerId)
				) ?? null
		);
	},
	findOneAndUpdate: (
		filter: { ownerId: string; publicId: string },
		update: { $set: Partial<Stored> }
	) =>
		fakeQuery(() => {
			const stack = state.stacks.find(
				(row) =>
					row.publicId === filter.publicId && row.ownerId === filter.ownerId
			);
			if (!stack) {
				return null;
			}
			Object.assign(stack, update.$set, { updatedAt: LATER });
			return stack;
		}),
};

export const budgets = fakeBudgetDatabase();

mock.module("@updatenight/db", () => ({
	Brand: {
		find: (filter: { _id: { $in: string[] } }) =>
			fakeQuery(() =>
				[ACME].filter((brand) => filter._id.$in.includes(brand._id))
			),
	},
	// The profile and the account in the state are Ada's.
	BuilderProfile: {
		find: (filter: { userId: { $in: string[] } }) =>
			fakeQuery(() =>
				state.profile && filter.userId.$in.includes(ADA_ID)
					? [{ ...state.profile, userId: ADA_ID }]
					: []
			),
		findOne: () => fakeQuery(() => state.profile),
	},
	connectMongo: budgets.connectMongo,
	Entry,
	SharedStack,
	User: {
		// Stands in for the check of an account id: only "legacy-" ids fail it.
		base: { isValidObjectId: (id: string) => !id.startsWith("legacy-") },
		find: (filter: { _id: { $in: string[] } }) => {
			state.accountLookups.push(...filter._id.$in);
			return fakeQuery(() =>
				state.account && filter._id.$in.includes(ADA_ID)
					? [{ ...state.account, _id: ADA_ID }]
					: []
			);
		},
		findById: (id: string) => {
			state.accountLookups.push(id);
			return fakeQuery(() => state.account);
		},
	},
	View: budgets.View,
}));

const { stacks } = await import("../src/routes/stacks.ts");

export const ADA: Viewer = {
	id: "user-ada",
	email: "ada@example.test",
	name: "Ada",
};
export const BOB: Viewer = {
	id: "user-bob",
	email: "bob@example.test",
	name: "Bob",
};

export const app = appWithViewer("/stacks", stacks, () => state.viewer);

export function send(method: string, path: string, body?: unknown) {
	return app.request(`/stacks${path}`, jsonInit(method, body));
}

export const item = (id: string, kind: string) => ({ id, kind });

export function storedStack(overrides: Partial<Stored> = {}): Stored {
	return {
		createdAt: NOW,
		description: "What I build with",
		items: [
			{
				entryId: TOOL_ID,
				href: "/tools/harbor",
				kind: "tool",
				name: "Harbor (old name)",
				slug: "harbor",
				tagline: "Ship from any agent",
			},
			{
				entryId: GONE_ID,
				href: "/tools/sunk",
				kind: "tool",
				name: "Sunk",
				slug: "sunk",
				tagline: "It was good",
			},
		],
		ownerId: "user-ada",
		publicId: "abcdefgh1234",
		title: "Ada's stack",
		updatedAt: NOW,
		...overrides,
	};
}

/** Puts every stand-in back. Each stacks test file runs it before every test. */
export function resetStacks() {
	state.catalog = CATALOG;
	state.account = { name: "Ada Account" };
	state.duplicateIds = 0;
	state.finds = [];
	state.accountLookups = [];
	state.lookups = [];
	state.profile = { displayName: "Ada", handle: "ada-builds", isPublic: true };
	state.stacks = [];
	state.viewer = null;
	budgets.reset();
}
