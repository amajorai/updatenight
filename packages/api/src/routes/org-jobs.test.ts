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

let role: string | null = "owner";
mock.module("./organizations.ts", () => ({
	assertOrgMember: () => Promise.resolve(role ? { role } : null),
}));

const POSTED_SLUG = /^platform-engineer-[0-9a-f]{6}$/;
const ID = "64b7f0c2a1b2c3d4e5f60718";
type Row = Record<string, unknown> & { _id: string; orgId: string };
let rows: Row[] = [];
let identity: Record<string, string> | null = null;
let forgotten = 0;
// Runs once, after the next write: what another request did meanwhile.
let meanwhile: () => void = () => undefined;
const wrote = () => {
	const step = meanwhile;
	meanwhile = () => undefined;
	step();
};

const Job = {
	find: (filter: { orgId: string }) => ({
		sort: () => ({
			limit: () => ({
				lean: () =>
					Promise.resolve(rows.filter((r) => r.orgId === filter.orgId)),
			}),
		}),
	}),
	countDocuments: (filter: { orgId: string; status: string }) =>
		Promise.resolve(
			rows.filter((r) => r.orgId === filter.orgId && r.status === filter.status)
				.length
		),
	create: (doc: Record<string, unknown>) => {
		const row = { ...doc, _id: ID } as Row;
		rows.push(row);
		wrote();
		return Promise.resolve({ _id: ID, toObject: () => row });
	},
	deleteOne: (filter: { _id: string; orgId: string }) => {
		rows = rows.filter(
			(r) => !(r._id === filter._id && r.orgId === filter.orgId)
		);
		return Promise.resolve({ deletedCount: 1 });
	},
	updateOne: (
		filter: { _id: string; orgId: string },
		update: { $set: Record<string, unknown> }
	) => {
		const row = rows.find(
			(r) => r._id === filter._id && r.orgId === filter.orgId
		);
		Object.assign(row ?? {}, update.$set);
		wrote();
		return Promise.resolve({ matchedCount: row ? 1 : 0 });
	},
	findOne: (filter: { _id: string; orgId: string }) => ({
		// A copy, as the database gives: a later write does not change it.
		lean: () => {
			const row = rows.find(
				(r) => r._id === filter._id && r.orgId === filter.orgId
			);
			return Promise.resolve(row ? { ...row } : null);
		},
	}),
	findOneAndUpdate: (
		filter: { _id: string; orgId: string },
		update: { $set: Record<string, unknown>; $unset?: Record<string, 1> }
	) => ({
		lean: () => {
			const row = rows.find(
				(r) => r._id === filter._id && r.orgId === filter.orgId
			);
			if (row) {
				Object.assign(row, update.$set);
				for (const key of Object.keys(update.$unset ?? {})) {
					delete row[key];
				}
			}
			return Promise.resolve(row ?? null);
		},
	}),
	findOneAndDelete: (filter: { _id: string; orgId: string }) => {
		const row = rows.find(
			(r) => r._id === filter._id && r.orgId === filter.orgId
		);
		rows = rows.filter((r) => r !== row);
		return Promise.resolve(row ?? null);
	},
};
const posters = new Set<string>();
mock.module("../lib/job-posters.ts", () => ({
	verifiedPosterJobs: () => Promise.resolve(posters),
}));
mock.module("../lib/connected-db.ts", () => ({
	connectedDb: () => Promise.resolve({ Job }),
}));
mock.module("../lib/jobs-store.ts", () => ({
	teamIdentity: () => Promise.resolve(identity),
	forgetJobCount: () => {
		forgotten += 1;
	},
}));

let noticed = 0;
mock.module("../lib/alerts/job-alerts.ts", () => ({
	alertNewJobs: () => {
		noticed += 1;
	},
}));

const { orgJobs } = await import("./org-jobs.ts");
const app = new Hono().route("/organizations", orgJobs);

const POST = {
	title: "Platform engineer",
	role: "engineering",
	remote: "hybrid",
	location: "Singapore",
	stack: "Go, Postgres, k8s",
	description:
		"Run the systems that keep our product fast and up, with a small team that owns its work end to end.",
	applyEmail: "jobs@acme.com",
};

const send = (method: string, path: string, body?: unknown) =>
	app.request(`/organizations/org-1/jobs${path}`, {
		method,
		headers: { "Content-Type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});

beforeEach(() => {
	role = "owner";
	rows = [];
	identity = {
		companyName: "Acme",
		companyDomain: "acme.com",
		brandSlug: "acme",
	};
	forgotten = 0;
	noticed = 0;
	meanwhile = () => undefined;
});

test("posting needs an owner or admin of a team with a verified domain", async () => {
	role = "member";
	expect((await send("POST", "", POST)).status).toBe(403);
	role = "admin";
	identity = null;
	const unverified = await send("POST", "", POST);
	expect(unverified.status).toBe(403);
	expect(((await unverified.json()) as { code: string }).code).toBe(
		"verify_domain"
	);
	expect(rows).toHaveLength(0);
});

test("a post carries the team, the tool keys, a slug and 60 days", async () => {
	const res = await send("POST", "", POST);
	expect(res.status).toBe(201);
	const saved = rows[0] as Row;
	expect(saved.companyName).toBe("Acme");
	expect(saved.companyDomain).toBe("acme.com");
	expect(saved.stack).toEqual(["Go", "Postgres", "k8s"]);
	expect(saved.stackKeys).toEqual(["go", "postgresql", "kubernetes"]);
	expect(saved.applyUrl).toBeUndefined();
	expect(String(saved.slug)).toMatch(POSTED_SLUG);
	const days = ((saved.expiresAt as Date).getTime() - Date.now()) / 86_400_000;
	expect(Math.round(days)).toBe(60);
	expect(saved.createdBy).toBe("user-1");
	expect(forgotten).toBe(1);
	expect(noticed).toBe(1);
	const listed = (await (await send("GET", "")).json()) as {
		jobs: { company: { slug: string }; status: string }[];
	};
	expect(listed.jobs[0]?.status).toBe("open");
	expect(listed.jobs[0]?.company.slug).toBe("acme");
});

test("a bad post says what to fix, by field", async () => {
	const res = await send("POST", "", { ...POST, applyEmail: "" });
	expect(res.status).toBe(400);
	expect(await res.json()).toEqual({
		error: "Add a link or an email to apply.",
		field: "applyUrl",
	});
});

test("close and reopen; reopening needs the domain and restarts the 60 days", async () => {
	await send("POST", "", POST);
	const saved = rows[0] as Row;
	saved.expiresAt = new Date(Date.now() - 1000);
	expect((await send("PATCH", `/${ID}`, { status: "closed" })).status).toBe(
		200
	);
	expect(saved.status).toBe("closed");
	identity = null;
	expect((await send("PATCH", `/${ID}`, { status: "open" })).status).toBe(403);
	identity = { companyName: "Acme Inc", companyDomain: "acme.com" };
	expect((await send("PATCH", `/${ID}`, { status: "open" })).status).toBe(200);
	expect(saved.status).toBe("open");
	expect(saved.companyName).toBe("Acme Inc");
	expect((saved.expiresAt as Date).getTime()).toBeGreaterThan(Date.now());
});

test("an edit may swap the way to apply, never drop both", async () => {
	await send("POST", "", POST);
	const saved = rows[0] as Row;
	expect((await send("PATCH", `/${ID}`, { applyEmail: "" })).status).toBe(400);
	const swapped = await send("PATCH", `/${ID}`, {
		applyEmail: "",
		applyUrl: "https://acme.com/apply",
		stack: ["Rust"],
	});
	expect(swapped.status).toBe(200);
	expect(saved.applyEmail).toBeUndefined();
	expect(saved.applyUrl).toBe("https://acme.com/apply");
	expect(saved.stackKeys).toEqual(["rust"]);
	expect((await send("PATCH", `/${ID}`, { orgId: "org-2" })).status).toBe(400);
});

test("only owners and admins delete, and another team's job is not found", async () => {
	await send("POST", "", POST);
	role = "member";
	expect((await send("DELETE", `/${ID}`)).status).toBe(403);
	expect((await send("GET", "")).status).toBe(200);
	role = "owner";
	const other = await app.request(`/organizations/org-2/jobs/${ID}`, {
		method: "DELETE",
	});
	expect(other.status).toBe(404);
	expect((await send("DELETE", "/nope")).status).toBe(404);
	expect((await send("DELETE", `/${ID}`)).status).toBe(200);
	expect(rows).toHaveLength(0);
	role = null;
	expect((await send("GET", "")).status).toBe(403);
});

test("reopening a closed job keeps to the open job cap", async () => {
	await send("POST", "", POST);
	const saved = rows[0] as Row;
	saved.status = "closed";
	for (let i = 0; i < 50; i += 1) {
		rows.push({ _id: `other-${i}`, orgId: "org-1", status: "open" });
	}
	const full = await send("PATCH", `/${ID}`, { status: "open" });
	expect(full.status).toBe(409);
	expect(saved.status).toBe("closed");
	expect((await send("POST", "", POST)).status).toBe(409);
	rows = rows.filter((r) => !String(r._id).startsWith("other-"));
	expect((await send("PATCH", `/${ID}`, { status: "open" })).status).toBe(200);
});

test("a job that another request left no room for is not opened", async () => {
	const other = (i: number) => ({
		_id: `other-${i}`,
		orgId: "org-1",
		status: "open",
	});
	const nearlyFull = Array.from({ length: 49 }, (_, i) => other(i));
	const takeLastPlace = () => {
		rows.push(other(49));
	};
	rows = [...nearlyFull];
	meanwhile = takeLastPlace;
	expect((await send("POST", "", POST)).status).toBe(409);
	expect(rows.some((r) => r._id === ID)).toBe(false);
	expect(rows).toHaveLength(50);
	expect([forgotten, noticed]).toEqual([0, 0]);

	const expiresAt = new Date(0);
	const closed = { _id: ID, expiresAt, orgId: "org-1", status: "closed" };
	const stored = { ...closed, applyEmail: "jobs@acme.com", title: "Old" };
	rows = [...nearlyFull, stored];
	meanwhile = takeLastPlace;
	const refused = await send("PATCH", `/${ID}`, {
		status: "open",
		title: "New title",
	});
	expect(refused.status).toBe(409);
	expect(stored).toMatchObject({ ...closed, title: "Old" });
});

test("a team sees whether the poster of each job is verified", async () => {
	await send("POST", "", POST);
	const read = async () => (await send("GET", "")).text();
	expect(await read()).toContain('"posterVerified":false');
	posters.add(ID);
	const text = await read();
	posters.clear();
	expect(text).toContain('"posterVerified":true');
	expect(text).not.toContain("createdBy");
});
