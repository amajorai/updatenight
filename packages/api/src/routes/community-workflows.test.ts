import { beforeEach, describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import type { AppEnv } from "../types.ts";

// Creating a post reserves from the community write budget.
const budgets = fakeBudgetDatabase();

const publicProfile = {
	handle: "ada-builds",
	displayName: "Ada",
	isPublic: true,
};
let activeProfile: typeof publicProfile | null = publicProfile;
const findProfile = mock(() => ({ lean: async () => activeProfile }));
const createPost = mock(async (_post: Record<string, unknown>) => ({
	_id: { toString: () => "post-1" },
}));
const eventResult = { participantIds: ["user-1", "user-2"] };
const selectEventResult = mock(() => ({ lean: async () => eventResult }));
const findAndUpdateEvent = mock(() => ({ select: selectEventResult }));

mock.module("@updatenight/db", () => ({
	BuildEvent: { findOneAndUpdate: findAndUpdateEvent },
	BuilderProfile: { findOne: findProfile },
	CommunityPost: { create: createPost },
	connectMongo: budgets.connectMongo,
	ShowcaseProject: {},
	View: budgets.View,
}));

const { community } = await import("./community.ts");

function authenticatedCommunityApi() {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", {
			id: "user-1",
			email: "builder@example.com",
			name: "Ada",
		});
		await next();
	});
	app.route("/api/community", community);
	return app;
}

beforeEach(() => {
	activeProfile = publicProfile;
	budgets.reset();
	findProfile.mockClear();
	createPost.mockClear();
	findAndUpdateEvent.mockClear();
	selectEventResult.mockClear();
});

describe("community publishing workflows", () => {
	it("publishes a build update with normalized tags and the signed-in author", async () => {
		const response = await authenticatedCommunityApi().request(
			"/api/community/feed",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					body: "  Shipped the first mobile preview.  ",
					tags: [" AI ", "ai"],
					type: "build-update",
				}),
			}
		);

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual({ id: "post-1" });
		expect(createPost).toHaveBeenCalledWith({
			authorId: "user-1",
			authorHandle: "ada-builds",
			authorName: "Ada",
			ownerPublic: true,
			body: "Shipped the first mobile preview.",
			tags: ["ai"],
			type: "build-update",
		});
	});

	it("requires a public profile before allowing a build update", async () => {
		activeProfile = null;
		const response = await authenticatedCommunityApi().request(
			"/api/community/feed",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ body: "A public update", type: "build-update" }),
			}
		);

		expect(response.status).toBe(409);
		expect(createPost).not.toHaveBeenCalled();
	});

	it("joins only a published event that is still open", async () => {
		const response = await authenticatedCommunityApi().request(
			"/api/community/events/66db00000000000000000000/join",
			{ method: "POST" }
		);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			participantCount: 2,
			joined: true,
		});
		expect(findAndUpdateEvent).toHaveBeenCalledWith(
			{
				_id: "66db00000000000000000000",
				status: "published",
				ownerPublic: true,
				endsAt: { $gte: expect.any(Date) },
			},
			{ $addToSet: { participantIds: "user-1" } },
			{ new: true }
		);
	});
});
