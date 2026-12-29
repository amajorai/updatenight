import { beforeEach, expect, mock, test } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";

const ADA = "64b7f0c2a1b2c3d4e5f60701";
const BOB = "64b7f0c2a1b2c3d4e5f60702";

let users: Record<string, unknown>[] | Error = [];
let domains: Record<string, unknown>[] = [];
let reads = 0;

mock.module("./connected-db.ts", () => ({
	connectedDb: () =>
		Promise.resolve({
			User: {
				find: () => {
					reads += 1;
					return fakeQuery(() => {
						if (users instanceof Error) {
							throw users;
						}
						return users;
					});
				},
			},
			DomainVerification: { find: () => fakeQuery(() => domains) },
		}),
}));

const { verifiedPosterJobs, workMailDomain } = await import("./job-posters.ts");

const job = { _id: "j1", createdBy: ADA, orgId: "org-1" };
const verified = async (...jobs: (typeof job)[]) => [
	...(await verifiedPosterJobs(jobs)),
];

beforeEach(() => {
	reads = 0;
	users = [{ _id: ADA, email: "Ada@Acme.com", emailVerified: true }];
	domains = [{ orgId: "org-1", domain: "acme.com" }];
});

test("a confirmed address on the team's domain verifies the poster", async () => {
	expect(await verified(job)).toEqual(["j1"]);
	users = [{ _id: ADA, email: "ada@eu.acme.com", emailVerified: true }];
	expect(await verified(job)).toEqual(["j1"]);
});

test("an unconfirmed address, another domain or another team's domain does not", async () => {
	users = [{ _id: ADA, email: "ada@acme.com", emailVerified: false }];
	expect(await verified(job)).toEqual([]);
	users = [{ _id: ADA, email: "ada@notacme.com", emailVerified: true }];
	expect(await verified(job)).toEqual([]);
	users = [{ _id: ADA, email: "ada@acme.com", emailVerified: true }];
	domains = [{ orgId: "org-2", domain: "acme.com" }];
	expect(await verified(job)).toEqual([]);
});

test("free mail never counts, even on a team that verified it", async () => {
	users = [{ _id: ADA, email: "ada@gmail.com", emailVerified: true }];
	domains = [{ orgId: "org-1", domain: "gmail.com" }];
	expect(await verified(job)).toEqual([]);
	expect(
		workMailDomain({ email: "ada@yahoo.co.uk", emailVerified: true })
	).toBeNull();
});

test("each job is judged by its own poster", async () => {
	users = [
		{ _id: ADA, email: "ada@acme.com", emailVerified: true },
		{ _id: BOB, email: "bob@example.org", emailVerified: true },
	];
	expect(await verified(job, { ...job, _id: "j2", createdBy: BOB })).toEqual([
		"j1",
	]);
});

test("no poster means no read, and a failed read verifies nobody", async () => {
	expect((await verifiedPosterJobs([{ _id: "j1", orgId: "org-1" }])).size).toBe(
		0
	);
	expect(reads).toBe(0);
	users = new Error("database is away");
	expect(await verified(job)).toEqual([]);
});
