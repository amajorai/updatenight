import { beforeEach, expect, mock, test } from "bun:test";
import { Hono } from "hono";

mock.module("@updatenight/auth", () => ({ auth: {} }));
const signedIn = () => ({
	requireRoleMiddleware: () => async (_: unknown, next: () => Promise<void>) =>
		next(),
	requireUserMiddleware:
		() =>
		async (
			c: { set: (key: string, value: unknown) => void },
			next: () => Promise<void>
		) => {
			c.set("user", { id: "user-1" });
			await next();
		},
});
mock.module("../middleware/auth.ts", signedIn);
mock.module("../middleware/guards.ts", signedIn);

let role: string | null = null;
mock.module("./organizations.ts", () => ({
	assertOrgMember: () => Promise.resolve(role ? { role } : null),
}));

const LEAD = /lead/i;
const NOW = Date.now();
const row = (over: Record<string, unknown> = {}) => ({
	_id: "j1",
	slug: "frontend-engineer-abc123",
	title: "Frontend engineer",
	role: "engineering",
	remote: "remote",
	location: "",
	stack: ["React"],
	description: "A real job description that is long enough to read well.",
	status: "open",
	orgId: "org-1",
	companyName: "Acme",
	companyDomain: "acme.com",
	applyUrl: "https://acme.com/jobs/1",
	expiresAt: new Date(NOW + 86_400_000),
	createdAt: new Date(NOW),
	...over,
});

let jobs: ReturnType<typeof row>[] = [];
let verified = ["org-1"];
let candidate: {
	location: string;
	projects: [];
	skills: string[];
	stack: [];
} | null = null;
const filters: Record<string, unknown>[] = [];

const Job = {
	find: (filter: Record<string, unknown>) => {
		filters.push(filter);
		const chain = {
			sort: () => chain,
			skip: () => chain,
			limit: () => chain,
			lean: () => Promise.resolve(jobs),
		};
		return chain;
	},
	countDocuments: () => Promise.resolve(jobs.length),
	findOne: (filter: { slug: string }) => ({
		lean: () =>
			Promise.resolve(jobs.find((j) => j.slug === filter.slug) ?? null),
	}),
};
const posters = new Set<string>();
mock.module("../lib/job-posters.ts", () => ({
	verifiedPosterJobs: (listed: { _id: string }[]) =>
		Promise.resolve(
			new Set(listed.map((job) => job._id).filter((id) => posters.has(id)))
		),
}));
mock.module("../lib/connected-db.ts", () => ({
	connectedDb: () => Promise.resolve({ Job }),
}));
let hasProfile = false;
const openToWorkSets: [string, boolean][] = [];
mock.module("../lib/jobs-store.ts", () => ({
	candidateState: () => Promise.resolve({ candidate, hasProfile }),
	setOpenToWork: (userId: string, open: boolean) => {
		openToWorkSets.push([userId, open]);
		return Promise.resolve(hasProfile);
	},
	listedFilter: (extra: Record<string, unknown>) =>
		Promise.resolve({ ...extra, status: "open", orgId: { $in: verified } }),
	verifiedOrgIds: () => Promise.resolve(verified),
	matchCandidate: () => Promise.resolve(candidate),
	matchesFor: () =>
		Promise.resolve([{ job: { slug: "x" }, score: 90, reasons: [] }]),
	postingTeams: () =>
		Promise.resolve([
			{
				id: "org-1",
				name: "Acme",
				slug: "acme",
				role: "owner",
				verified: true,
				canPost: true,
			},
		]),
}));

const { jobs: routes, jobListFilter } = await import("./jobs.ts");

let viewer: { id: string } | null = null;
const app = new Hono()
	.use(async (c, next) => {
		c.set("user" as never, viewer as never);
		await next();
	})
	.route("/jobs", routes);

beforeEach(() => {
	jobs = [row()];
	verified = ["org-1"];
	candidate = null;
	viewer = null;
	role = null;
	hasProfile = false;
	openToWorkSets.length = 0;
	filters.length = 0;
});

test("the list filter reads role, remote, place, tool and words, and drops junk", () => {
	expect(
		jobListFilter({
			role: "design",
			remote: "hybrid",
			location: "New York (NY)",
			stack: "Node.js",
			q: "lead",
			page: 1,
		})
	).toEqual({
		role: "design",
		remote: "hybrid",
		location: { $regex: "New York \\(NY\\)", $options: "i" },
		stackKeys: "nodejs",
		$or: [{ title: LEAD }, { companyName: LEAD }, { description: LEAD }],
	});
	expect(jobListFilter({ page: 1 })).toEqual({});
});

test("the list answers listed jobs only, and ignores an odd filter", async () => {
	const res = await app.request("/jobs?role=wizard&stack=React&page=abc");
	expect(res.status).toBe(200);
	const body = (await res.json()) as {
		items: { company: { domain: string }; slug: string }[];
		page: number;
		total: number;
	};
	expect(body.items.map((j) => j.slug)).toEqual(["frontend-engineer-abc123"]);
	expect(body.items[0]?.company.domain).toBe("acme.com");
	expect(body.page).toBe(1);
	expect(filters[0]).toEqual({
		stackKeys: "react",
		status: "open",
		orgId: { $in: ["org-1"] },
	});
});

test("a job page answers a closed job or a lapsed team as not open, and a missing one 404", async () => {
	const open = (await (
		await app.request("/jobs/frontend-engineer-abc123")
	).json()) as {
		canEdit: boolean;
		job: { open: boolean };
		match: null;
		teamId?: string;
	};
	expect(open.job.open).toBe(true);
	expect(open.canEdit).toBe(false);
	expect(open.teamId).toBeUndefined();
	verified = [];
	const lapsed = (await (
		await app.request("/jobs/frontend-engineer-abc123")
	).json()) as {
		job: { open: boolean };
	};
	expect(lapsed.job.open).toBe(false);
	expect((await app.request("/jobs/nope")).status).toBe(404);
});

test("a signed-in viewer gets why the job fits them", async () => {
	viewer = { id: "user-1" };
	candidate = { location: "", projects: [], skills: ["react"], stack: [] };
	const body = (await (
		await app.request("/jobs/frontend-engineer-abc123")
	).json()) as {
		canEdit: boolean;
		match: { reasons: { text: string }[]; score: number };
		teamId?: string;
	};
	expect(body.canEdit).toBe(false);
	expect(body.teamId).toBeUndefined();
	expect(body.match.score).toBe(95);
	expect(body.match.reasons.map((r) => r.text)).toEqual([
		"Your skills include React",
		"Fully remote",
	]);
});

test("owners may edit, and nobody in the team is matched with its job", async () => {
	viewer = { id: "user-1" };
	candidate = { location: "", projects: [], skills: ["react"], stack: [] };
	const read = async () =>
		(await (await app.request("/jobs/frontend-engineer-abc123")).json()) as {
			canEdit: boolean;
			match: unknown;
			teamId?: string;
		};
	role = "owner";
	const owner = await read();
	expect(owner.canEdit).toBe(true);
	expect(owner.teamId).toBe("org-1");
	expect(owner.match).toBeNull();
	role = "member";
	expect((await read()).match).toBeNull();
});

test("matches say whether the person is open to work", async () => {
	const closed = (await (await app.request("/jobs/matches")).json()) as {
		hasProfile: boolean;
		matches: unknown[];
		openToWork: boolean;
	};
	expect(closed).toEqual({ hasProfile: false, openToWork: false, matches: [] });
	hasProfile = true;
	const notOpen = (await (await app.request("/jobs/matches")).json()) as {
		hasProfile: boolean;
	};
	expect(notOpen.hasProfile).toBe(true);
	candidate = { location: "", projects: [], skills: ["react"], stack: [] };
	const open = (await (await app.request("/jobs/matches")).json()) as {
		matches: { score: number }[];
		openToWork: boolean;
	};
	expect(open.openToWork).toBe(true);
	expect(open.matches[0]?.score).toBe(90);
	const teams = (await (await app.request("/jobs/posting-teams")).json()) as {
		teams: { canPost: boolean }[];
	};
	expect(teams.teams[0]?.canPost).toBe(true);
});

test("a member who is not an owner or admin gets no team id", async () => {
	viewer = { id: "user-1" };
	role = "member";
	const body = (await (
		await app.request("/jobs/frontend-engineer-abc123")
	).json()) as { canEdit: boolean; teamId?: string };
	expect(body.canEdit).toBe(false);
	expect(body.teamId).toBeUndefined();
});

test("open to work turns on and off, and needs a profile", async () => {
	const put = (body: unknown) =>
		app.request("/jobs/open-to-work", {
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
			method: "PUT",
		});
	const none = await put({ openToWork: true });
	expect(none.status).toBe(409);
	expect(((await none.json()) as { hasProfile: boolean }).hasProfile).toBe(
		false
	);
	hasProfile = true;
	const on = await put({ openToWork: true });
	expect(on.status).toBe(200);
	expect(await on.json()).toEqual({ hasProfile: true, openToWork: true });
	expect((await put({ openToWork: false })).status).toBe(200);
	expect((await put({ openToWork: "yes" })).status).toBe(400);
	expect(openToWorkSets).toEqual([
		["user-1", true],
		["user-1", true],
		["user-1", false],
	]);
});

test("a job says whether its poster is verified, never who that is", async () => {
	jobs = [row({ createdBy: "64b7f0c2a1b2c3d4e5f60701" })];
	const read = async (path: string) => (await app.request(path)).text();
	expect(await read("/jobs")).toContain('"posterVerified":false');
	posters.add("j1");
	const answers = [
		await read("/jobs"),
		await read("/jobs/frontend-engineer-abc123"),
	];
	posters.clear();
	for (const text of answers) {
		expect(text).toContain('"posterVerified":true');
		expect(text).not.toContain("createdBy");
		expect(text).not.toContain("64b7f0c2a1b2c3d4e5f60701");
	}
});
