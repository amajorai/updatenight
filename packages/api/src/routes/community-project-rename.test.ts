import { beforeEach, describe, expect, it } from "bun:test";

// "calls" and "results" are new objects after each reset, so read them from
// the module and never copy them.
const fixtures = await import("./community-public.fixtures.ts");
const {
	PROJECT_ID,
	resetCommunityFixtures,
	send,
	session,
	signedIn,
	storedProject,
} = fixtures;

const PATH = `/projects/${PROJECT_ID}`;
const WRITE = "ShowcaseProject.findOneAndUpdate";

beforeEach(() => {
	resetCommunityFixtures();
	session.viewer = signedIn;
});

describe("another name for a project", () => {
	it("is saved for its owner only, and changes nothing else", async () => {
		fixtures.results[WRITE] = { ...storedProject, title: "Night planner" };
		const response = await send("PATCH", PATH, { title: "  Night planner " });

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			id: PROJECT_ID,
			title: "Night planner",
		});
		expect(fixtures.calls[WRITE]?.[0]).toEqual([
			{ _id: PROJECT_ID, ownerId: "user-1", status: "published" },
			{ $set: { title: "Night planner" } },
			{ new: true },
		]);
	});

	it("answers 404 for a project of someone else and for a malformed id", async () => {
		expect((await send("PATCH", PATH, { title: "Mine" })).status).toBe(404);
		const malformed = await send("PATCH", "/projects/nope", { title: "Mine" });
		expect(malformed.status).toBe(404);
		expect(fixtures.calls[WRITE]).toHaveLength(1);
	});

	it("is refused when it is empty, too long or comes with other fields", async () => {
		for (const body of [
			{ title: "  " },
			{ title: "x".repeat(101) },
			{},
			{ ownerId: "user-2", title: "Mine" },
		]) {
			expect((await send("PATCH", PATH, body)).status).toBe(400);
		}
		expect(fixtures.calls[WRITE]).toBeUndefined();
	});

	it("needs an account", async () => {
		session.viewer = null;
		expect((await send("PATCH", PATH, { title: "Mine" })).status).toBe(401);
		expect(fixtures.calls[WRITE]).toBeUndefined();
	});

	it("is offered to the owner only", async () => {
		fixtures.results["ShowcaseProject.findOne"] = storedProject;
		const own = (await (await send("GET", PATH)).json()) as { mine?: boolean };
		expect(own.mine).toBe(true);
		session.viewer = null;
		const visitor = await (await send("GET", PATH)).json();
		expect(visitor).not.toHaveProperty("mine");
	});
});
