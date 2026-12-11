import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";

// Creating a post reserves from the community write budget.
const budgets = fakeBudgetDatabase();

const publicProfile = {
	handle: "ada-builds",
	displayName: "Ada",
	isPublic: true,
};
let activeProfile: typeof publicProfile | null = publicProfile;
const findProfile = mock(() => ({ lean: async () => activeProfile }));
const createPost = mock((post: Record<string, unknown>) => {
	const saved = {
		_id: { toString: () => "post-1" },
		createdAt: new Date("2026-06-01T12:00:00.000Z"),
		likedBy: [],
		replyCount: 0,
		...post,
	};
	return Promise.resolve({ ...saved, toObject: () => saved });
});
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
	const app = appWithViewer("/api/community", community, () => ({
		id: "user-1",
		email: "builder@example.com",
		name: "Ada",
	}));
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
		expect(await response.json()).toEqual({
			id: "post-1",
			post: {
				author: { handle: "ada-builds", name: "Ada" },
				body: "Shipped the first mobile preview.",
				createdAt: "2026-06-01T12:00:00.000Z",
				id: "post-1",
				liked: false,
				likeCount: 0,
				replyCount: 0,
				replyToId: null,
				rootId: null,
				tags: ["ai"],
				target: null,
				type: "build-update",
			},
		});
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
