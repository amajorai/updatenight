import { beforeEach, expect, mock, test } from "bun:test";
import mongoose from "mongoose";

/**
 * The store against an in-memory stand-in for MongoDB that compares like
 * the database does: a string never equals an ObjectId.
 */

type Doc = Record<string, unknown>;

const same = (a: unknown, b: unknown) => {
	if (a instanceof mongoose.Types.ObjectId) {
		return b instanceof mongoose.Types.ObjectId && a.equals(b);
	}
	return a === b;
};

function fits(doc: Doc, filter: Doc): boolean {
	return Object.entries(filter).every(([key, want]) => {
		if (key === "$or") {
			return (want as Doc[]).some((part) => fits(doc, part));
		}
		const have = doc[key];
		if (want && typeof want === "object" && "$in" in want) {
			return (want.$in as unknown[]).some((v) => same(have, v));
		}
		if (want && typeof want === "object" && "$gt" in want) {
			return (have as Date) > (want.$gt as Date);
		}
		return same(have, want);
	});
}

let tables: Record<string, Doc[]> = {};
const query = (rows: Doc[]) => {
	const chain = {
		sort: () => chain,
		select: () => chain,
		limit: () => chain,
		lean: () => Promise.resolve(rows),
	};
	return chain;
};
const model = (name: string) => ({
	distinct: (field: string, filter: Doc) =>
		Promise.resolve([
			...new Set(
				(tables[name] ?? []).filter((d) => fits(d, filter)).map((d) => d[field])
			),
		]),
	find: (filter: Doc) =>
		query((tables[name] ?? []).filter((d) => fits(d, filter))),
	updateOne: (filter: Doc, update: { $set: Doc }) => {
		const doc = (tables[name] ?? []).find((d) => fits(d, filter));
		if (doc) {
			Object.assign(doc, update.$set);
		}
		return Promise.resolve({ matchedCount: doc ? 1 : 0 });
	},
	findOne: (filter: Doc) => {
		const chain = {
			sort: () => chain,
			select: () => chain,
			lean: () =>
				Promise.resolve(
					(tables[name] ?? []).find((d) => fits(d, filter)) ?? null
				),
		};
		return chain;
	},
});
const client = {
	db: () => ({
		collection: (name: string) => ({
			find: (filter: Doc) => ({
				toArray: () =>
					Promise.resolve((tables[name] ?? []).filter((d) => fits(d, filter))),
			}),
			findOne: (filter: Doc) =>
				Promise.resolve(
					(tables[name] ?? []).find((d) => fits(d, filter)) ?? null
				),
		}),
	}),
};

mock.module("./connected-db.ts", () => ({
	connectedDb: () =>
		Promise.resolve({
			client,
			Brand: model("brands"),
			BuilderProfile: model("builderprofiles"),
			DomainVerification: model("domainverifications"),
			Job: model("jobs"),
			SharedStack: model("sharedstacks"),
			ShowcaseProject: model("showcaseprojects"),
		}),
}));

const {
	candidateState,
	matchCandidate,
	matchesFor,
	postingTeams,
	setOpenToWork,
	teamIdentity,
	teamIdsOf,
	verifiedOrgIds,
} = await import("./jobs-store.ts");

const TEAM = "64b7f0c2a1b2c3d4e5f60718";
const USER = "64b7f0c2a1b2c3d4e5f60799";
const OTHER = "64b7f0c2a1b2c3d4e5f60711";
const oid = (id: string) => new mongoose.Types.ObjectId(id);

beforeEach(() => {
	tables = {
		// A team as better-auth writes it, and a personal workspace as the
		// sign-up hook writes it.
		organization: [
			{ _id: oid(TEAM), name: "Acme", slug: "acme" },
			{
				_id: oid("64b7f0c2a1b2c3d4e5f60700"),
				id: "personal-1",
				isPersonal: true,
				name: "Me",
				slug: "personal-1",
			},
		],
		member: [
			{ organizationId: oid(TEAM), userId: oid(USER), role: "admin" },
			{ organizationId: "personal-1", userId: USER, role: "owner" },
		],
		domainverifications: [
			{ orgId: TEAM, domain: "acme.com", status: "verified" },
			{ orgId: "gone-team", domain: "gone.com", status: "verified" },
			{ orgId: "personal-1", domain: "me.dev", status: "pending" },
		],
		brands: [],
	};
});

test("only teams that still exist and have a verified domain count", async () => {
	expect(await verifiedOrgIds()).toEqual([TEAM]);
	tables.domainverifications = [];
	expect(await verifiedOrgIds()).toEqual([]);
});

test("a person's teams, whichever way they are stored, and who may post", async () => {
	const teams = await postingTeams(USER);
	expect(teams).toEqual([
		{
			id: TEAM,
			name: "Acme",
			slug: "acme",
			role: "admin",
			verified: true,
			canPost: true,
		},
	]);
	(tables.member as Doc[])[0] = {
		...(tables.member as Doc[])[0],
		role: "member",
	};
	expect((await postingTeams(USER))[0]?.canPost).toBe(false);
	expect(await teamIdsOf(USER)).toEqual([TEAM, "personal-1"]);
	expect(await teamIdsOf(OTHER)).toEqual([]);
	expect(await postingTeams(OTHER)).toEqual([]);
});

test("a team made without better-auth's ids counts, a personal workspace never does", async () => {
	const [, personal] = tables.organization as Doc[];
	tables.member = [
		{ organizationId: "personal-1", userId: USER, role: "owner" },
	];
	expect(await postingTeams(USER)).toEqual([]);
	// Not even with a domain of its own: it has no settings page.
	tables.domainverifications = [
		{ orgId: "personal-1", domain: "me.dev", status: "verified" },
	];
	expect(await postingTeams(USER)).toEqual([]);
	(personal as Doc).isPersonal = false;
	expect(await postingTeams(USER)).toMatchObject([
		{ id: "personal-1", canPost: true },
	]);
});

test("a job shows the team's publisher page when it has one, else the team", async () => {
	expect(await teamIdentity(TEAM)).toEqual({
		companyName: "Acme",
		companyDomain: "acme.com",
	});
	tables.brands = [
		{
			orgId: TEAM,
			name: "Acme Labs",
			slug: "acme-labs",
			logo: "https://acme.com/l.png",
		},
	];
	expect(await teamIdentity(TEAM)).toEqual({
		companyName: "Acme Labs",
		companyDomain: "acme.com",
		companyLogo: "https://acme.com/l.png",
		brandSlug: "acme-labs",
	});
	expect(await teamIdentity("personal-1")).toBeNull();
});

test("a match reads only people open to work, and ranks the jobs that fit", async () => {
	tables.builderprofiles = [
		{ userId: USER, skills: ["React"], location: "Berlin", openToWork: false },
	];
	expect(await matchCandidate(USER)).toBeNull();
	(tables.builderprofiles as Doc[])[0] = {
		...(tables.builderprofiles as Doc[])[0],
		openToWork: true,
	};
	tables.sharedstacks = [{ ownerId: USER, items: [{ name: "Postgres" }] }];
	tables.showcaseprojects = [
		{
			ownerId: USER,
			status: "published",
			title: "Ledger",
			tags: ["go"],
			category: "Fintech",
		},
	];
	const who = await matchCandidate(USER);
	expect(who).toEqual({
		skills: ["React"],
		location: "Berlin",
		stack: ["Postgres"],
		projects: [{ title: "Ledger", tags: ["go", "Fintech"] }],
	});
	const job = (slug: string, stack: string[]) => ({
		_id: slug,
		slug,
		title: slug,
		role: "engineering",
		remote: "onsite",
		stack,
		description: "x".repeat(80),
		status: "open",
		orgId: TEAM,
		companyName: "Acme",
		companyDomain: "acme.com",
		expiresAt: new Date(Date.now() + 86_400_000),
	});
	tables.jobs = [
		job("rust", ["Rust"]),
		job("pg", ["Postgres"]),
		job("react", ["React"]),
	];
	const found = async (userId: string) =>
		(await matchesFor(who as NonNullable<typeof who>, userId)).map((m) => [
			m.job.slug,
			m.score,
		]);
	expect(await found(OTHER)).toEqual([
		["react", 85],
		["pg", 68],
	]);
	// USER is in the team that posted them, and nobody is matched with that.
	expect(await found(USER)).toEqual([]);
	// Nor with a job they posted before they left the team.
	(tables.jobs as Doc[])[2] = { ...job("react", ["React"]), createdBy: OTHER };
	expect(await found(OTHER)).toEqual([["pg", 68]]);
});

test("open to work needs a profile, and the state tells the two apart", async () => {
	tables.builderprofiles = [];
	expect(await candidateState(USER)).toEqual({
		candidate: null,
		hasProfile: false,
	});
	expect(await setOpenToWork(USER, true)).toBe(false);
	tables.builderprofiles = [
		{ userId: USER, skills: ["React"], location: "", openToWork: false },
	];
	expect(await candidateState(USER)).toEqual({
		candidate: null,
		hasProfile: true,
	});
	expect(await setOpenToWork(USER, true)).toBe(true);
	const state = await candidateState(USER);
	expect(state.hasProfile).toBe(true);
	expect(state.candidate?.skills).toEqual(["React"]);
	expect(await setOpenToWork(USER, false)).toBe(true);
	expect(await matchCandidate(USER)).toBeNull();
});
