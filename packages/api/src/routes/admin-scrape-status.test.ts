import { describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

// The status of the admin Scrape page and the admin dashboard
// (GET /api/admin/scrape/status). The guard is the real one; the database
// is a stub with one group per collection.
mock.module("@updatenight/auth", () => ({ auth: {} }));

let reads = 0;
function aggregate(rows: unknown[]) {
	return () => {
		reads += 1;
		return Promise.resolve(rows);
	};
}
mock.module("@updatenight/db", () => ({
	RawSource: {
		aggregate: aggregate([
			{ _id: { kind: "github", processed: true }, count: 3 },
			{ _id: { kind: "github", processed: false }, count: 2 },
		]),
	},
	Candidate: { aggregate: aggregate([{ _id: "pending", count: 4 }]) },
	Entry: { aggregate: aggregate([{ _id: "published", count: 7 }]) },
	News: { aggregate: aggregate([{ _id: "published", count: 5 }]) },
	ScrapeJob: {
		find: () => ({
			sort: () => ({
				limit: () => ({
					lean: () => {
						reads += 1;
						return Promise.resolve([]);
					},
				}),
			}),
		}),
	},
}));
mock.module("@updatenight/scraper", () => ({
	pipelineCounts: () => Promise.resolve(null),
}));

const { admin } = await import("./admin.ts");

// The real API sets the user from the session; here a header picks the role.
const app = new Hono<AppEnv>();
app.use("*", async (c, next) => {
	const role = c.req.header("x-test-role");
	c.set(
		"user",
		role ? ({ id: "u1", email: "staff@example.com", role } as never) : null
	);
	c.set("twoStepCheck", async () => null);
	await next();
});
app.route("/api/admin", admin);

function status(role?: string) {
	return app.request("/api/admin/scrape/status", {
		headers: role === undefined ? {} : { "x-test-role": role },
	});
}

describe("GET /api/admin/scrape/status", () => {
	it("answers 401 to an anonymous caller and reads nothing", async () => {
		reads = 0;
		const response = await status();
		expect(response.status).toBe(401);
		expect(reads).toBe(0);
	});

	it("answers 403 to a signed-in account that is not an admin", async () => {
		reads = 0;
		for (const role of ["user", "editor"]) {
			expect((await status(role)).status).toBe(403);
		}
		expect(reads).toBe(0);
	});

	it("answers 200 with the counts to a signed-in admin", async () => {
		const response = await status("admin");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			pipeline: null,
			rawSources: { github: { processed: 3, unprocessed: 2 } },
			candidates: { pending: 4 },
			entries: { published: 7 },
			news: { published: 5 },
			recentJobs: [],
		});
	});
});
