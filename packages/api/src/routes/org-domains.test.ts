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
	assertOrgMember: async () => (role ? { role } : null),
}));

const ID = "64b7f0c2a1b2c3d4e5f60718";
interface Row {
	_id: string;
	createdBy?: string;
	domain: string;
	lastCheckedAt?: Date;
	orgId: string;
	status: string;
	token: string;
}
let rows: Row[] = [];
// Domains that another request adds while this one is being stored.
let meanwhile: Row[] = [];
const checks: string[] = [];
const synced: string[] = [];

const DomainVerification = {
	find: (filter: { orgId: string }) => ({
		sort: () => ({
			lean: async () => rows.filter((row) => row.orgId === filter.orgId),
		}),
	}),
	countDocuments: async (filter: { orgId: string }) =>
		rows.filter((row) => row.orgId === filter.orgId).length,
	findOne: (filter: Partial<Row>) => ({
		lean: async () =>
			rows.find(
				(row) =>
					row.orgId === filter.orgId &&
					(filter.domain === undefined || row.domain === filter.domain) &&
					(filter._id === undefined || row._id === filter._id)
			) ?? null,
	}),
	findById: (id: string) => ({
		lean: async () => rows.find((row) => row._id === id) ?? null,
	}),
	create: (doc: Omit<Row, "_id" | "status">) => {
		const row = { ...doc, _id: ID, status: "pending" };
		rows.push(row, ...meanwhile);
		return Promise.resolve({ _id: ID, toObject: () => row });
	},
	deleteOne: (filter: { _id: string; orgId: string }) => {
		rows = rows.filter(
			(r) => !(r._id === filter._id && r.orgId === filter.orgId)
		);
		return Promise.resolve({ deletedCount: 1 });
	},
	findOneAndDelete: (filter: { _id: string; orgId: string }) => {
		const row = rows.find(
			(r) => r._id === filter._id && r.orgId === filter.orgId
		);
		rows = rows.filter((r) => r !== row);
		return Promise.resolve(row ?? null);
	},
};
mock.module("../lib/connected-db.ts", () => ({
	connectedDb: async () => ({ DomainVerification }),
}));
mock.module("../lib/domain-verify-store.ts", () => ({
	liveDomainReaders: () => ({}),
	runStoredCheck: (row: Row) => {
		checks.push(row.domain);
		row.status = "verified";
		row.lastCheckedAt = new Date();
		return Promise.resolve({ ok: true, method: "dns", status: "verified" });
	},
	syncOrgBadges: (orgId: string) => {
		synced.push(orgId);
		return Promise.resolve(0);
	},
}));

const { orgDomains } = await import("./org-domains.ts");
const app = new Hono().route("/organizations", orgDomains);

const add = (domain: string) =>
	app.request("/organizations/org-1/domains", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ domain }),
	});

beforeEach(() => {
	role = "owner";
	rows = [];
	meanwhile = [];
	checks.length = 0;
	synced.length = 0;
});

test("only members see the list, and only owners and admins add or remove", async () => {
	role = null;
	expect((await app.request("/organizations/org-1/domains")).status).toBe(403);
	role = "member";
	expect((await app.request("/organizations/org-1/domains")).status).toBe(200);
	expect((await add("acme.com")).status).toBe(403);
	expect(rows).toHaveLength(0);
	role = "admin";
	expect((await add("acme.com")).status).toBe(201);
	role = "member";
	const removed = await app.request(`/organizations/org-1/domains/${ID}`, {
		method: "DELETE",
	});
	expect(removed.status).toBe(403);
	expect(rows).toHaveLength(1);
});

test("adding normalizes the domain, hands back what to publish, and refuses repeats and junk", async () => {
	const created = await add("https://www.Acme.com/about");
	expect(created.status).toBe(201);
	const body = (await created.json()) as {
		domain: string;
		proof: { dnsNames: string[]; value: string; fileUrl: string };
		status: string;
	};
	expect(body.domain).toBe("acme.com");
	expect(body.status).toBe("pending");
	expect(body.proof.value).toBe(
		`updatenight-verification=${rows[0]?.token ?? ""}`
	);
	expect(body.proof.dnsNames).toEqual(["acme.com", "_updatenight.acme.com"]);
	expect(body.proof.fileUrl).toBe(
		"https://acme.com/.well-known/updatenight-verification.txt"
	);
	expect((await add("acme.com")).status).toBe(409);
	expect((await add("localhost")).status).toBe(400);
});

test("a team keeps to 10 domains, also when two are added at the same moment", async () => {
	const other = (i: number): Row => ({
		_id: `other-${i}`,
		domain: `d${i}.com`,
		orgId: "org-1",
		status: "pending",
		token: "t",
	});
	rows = Array.from({ length: 9 }, (_, i) => other(i));
	meanwhile = [other(9)];
	expect((await add("acme.com")).status).toBe(409);
	expect(rows).toHaveLength(10);
	expect(rows.some((row) => row.domain === "acme.com")).toBe(false);
	// Full before the request.
	expect((await add("acme.com")).status).toBe(409);
	rows = rows.slice(1);
	meanwhile = [];
	expect((await add("acme.com")).status).toBe(201);
});

test("check now runs the check once, then asks to wait", async () => {
	await add("acme.com");
	const first = await app.request(`/organizations/org-1/domains/${ID}/check`, {
		method: "POST",
	});
	expect(first.status).toBe(200);
	const body = (await first.json()) as {
		domain: { status: string };
		found: boolean;
	};
	expect(body.found).toBe(true);
	expect(body.domain.status).toBe("verified");
	const again = await app.request(`/organizations/org-1/domains/${ID}/check`, {
		method: "POST",
	});
	expect(again.status).toBe(429);
	expect(checks).toEqual(["acme.com"]);
});

test("another team's domain or a bad id is not found; removing syncs the badges", async () => {
	await add("acme.com");
	expect(
		(
			await app.request(`/organizations/org-2/domains/${ID}/check`, {
				method: "POST",
			})
		).status
	).toBe(404);
	expect(
		(
			await app.request("/organizations/org-1/domains/nope/check", {
				method: "POST",
			})
		).status
	).toBe(404);
	const removed = await app.request(`/organizations/org-1/domains/${ID}`, {
		method: "DELETE",
	});
	expect(removed.status).toBe(200);
	expect(rows).toHaveLength(0);
	expect(synced).toEqual(["org-1"]);
});
