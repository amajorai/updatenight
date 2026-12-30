import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import {
	calls,
	NOW,
	publicProfile,
	resetCommunityFixtures,
	results,
	send,
	sequence,
	session,
	signedIn,
	storedPost,
	storedProject,
} from "./community-public.fixtures.ts";

beforeAll(() => {
	setSystemTime(NOW);
});

afterAll(() => {
	setSystemTime();
});

beforeEach(resetCommunityFixtures);

const hiddenProfile = { ...publicProfile, isPublic: false };
const otherUser = {
	...signedIn,
	id: "user-2",
	email: "grace@example.test",
} as typeof signedIn;

function countsOf(
	projects: number,
	posts: number,
	replies: number,
	articles = 0
) {
	results["ShowcaseProject.countDocuments"] = projects;
	results["CommunityPost.countDocuments"] = sequence(posts, replies, articles);
}

describe("public people pages", () => {
	it("finds a handle in any case and shows only public work", async () => {
		results["BuilderProfile.findOne"] = publicProfile;
		results["ShowcaseProject.find"] = [storedProject];
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.aggregate"] = [
			{ _id: "2026-05-31" },
			{ _id: "2026-06-01" },
		];
		countsOf(1, 1, 4, 2);
		const response = await send("GET", "/people/Ada-Builds");
		const text = await response.text();
		const body = JSON.parse(text);

		expect(response.status).toBe(200);
		// A visitor only ever loads a public profile.
		expect(calls["BuilderProfile.findOne"]?.[0]?.[0]).toEqual({
			handle: "ada-builds",
			isPublic: true,
		});
		expect(calls["ShowcaseProject.find"]?.[0]?.[0]).toEqual({
			ownerId: "user-1",
			ownerPublic: true,
			status: "published",
		});
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			authorId: "user-1",
			deletedAt: null,
			ownerPublic: true,
			status: "published",
			type: { $ne: "reply" },
		});
		// The person's replies come from a second read of their own.
		expect(calls["CommunityPost.find"]?.[1]?.[0]).toMatchObject({
			authorId: "user-1",
			status: "published",
			type: "reply",
		});
		// The tab counts read the same lists as the page.
		expect(calls["ShowcaseProject.countDocuments"]?.[0]?.[0]).toEqual({
			ownerId: "user-1",
			ownerPublic: true,
			status: "published",
		});
		expect(calls["CommunityPost.countDocuments"]?.[1]?.[0]).toEqual({
			authorId: "user-1",
			deletedAt: null,
			status: "published",
			type: "reply",
		});
		expect(body.counts).toEqual({
			articles: 2,
			posts: 1,
			projects: 1,
			replies: 4,
		});
		// The articles are the listed posts that carry one.
		expect(calls["CommunityPost.find"]?.[2]?.[0]).toEqual({
			...(calls["CommunityPost.find"]?.[0]?.[0] as object),
			article: { $ne: null },
		});
		// The streak counts the days of the posts the page lists.
		expect(calls["CommunityPost.aggregate"]?.[0]?.[0]).toContainEqual({
			$match: calls["CommunityPost.find"]?.[0]?.[0],
		});
		expect(body.streak).toEqual({ current: 2, longest: 2, postedToday: true });
		expect(body.own).toBe(false);
		expect(body.image).toBeNull();
		expect(response.headers.get("Cache-Control")).toBeNull();
		expect(text).not.toContain("ada@example.test");
		expect(text).not.toContain('"userId"');
	});

	it("answers 404 for a missing profile", async () => {
		const response = await send("GET", "/people/missing");

		expect(response.status).toBe(404);
		expect(calls["ShowcaseProject.find"]).toBeUndefined();
		// Nobody has it now, so whoever had it before is asked for. A visitor
		// is never led to a hidden profile.
		expect(calls["BuilderProfile.findOne"]).toEqual([
			[{ handle: "missing", isPublic: true }],
			[{ earlierHandles: "missing", isPublic: true }],
		]);
	});

	it("carries the account's picture", async () => {
		const userId = "66db000000000000000000aa";
		results["BuilderProfile.findOne"] = { ...publicProfile, userId };
		results["User.findById"] = { image: "https://img.example/ada.png" };
		results["ShowcaseProject.find"] = [];
		results["CommunityPost.find"] = [];
		countsOf(0, 0, 0);
		const response = await send("GET", "/people/ada-builds");

		expect(response.status).toBe(200);
		expect(calls["User.findById"]?.[0]?.[0]).toBe(userId);
		expect((await response.json()).image).toBe("https://img.example/ada.png");
	});
});

describe("a hidden profile", () => {
	it("is a 404 for a visitor, who never loads it", async () => {
		const response = await send("GET", "/people/ada-builds");

		expect(response.status).toBe(404);
		expect(calls["BuilderProfile.findOne"]?.[0]?.[0]).toEqual({
			handle: "ada-builds",
			isPublic: true,
		});
	});

	it("is only looked up as public or the viewer's own", async () => {
		session.viewer = otherUser;
		await send("GET", "/people/ada-builds");

		expect(calls["BuilderProfile.findOne"]?.[0]?.[0]).toEqual({
			handle: "ada-builds",
			$or: [{ isPublic: true }, { userId: "user-2" }],
		});
	});

	it("is a 404 for another signed-in user, even if the database hands it over", async () => {
		session.viewer = otherUser;
		results["BuilderProfile.findOne"] = hiddenProfile;
		const response = await send("GET", "/people/ada-builds");

		expect(response.status).toBe(404);
		expect(calls["ShowcaseProject.find"]).toBeUndefined();
		expect(calls["CommunityPost.find"]).toBeUndefined();
	});

	it("is shown to its owner, with all their published work", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = hiddenProfile;
		results["ShowcaseProject.find"] = [
			{ ...storedProject, ownerPublic: false },
		];
		results["CommunityPost.find"] = [];
		countsOf(1, 0, 0);
		const response = await send("GET", "/people/ada-builds");
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body.own).toBe(true);
		expect(body.profile.isPublic).toBe(false);
		expect(body.projects).toHaveLength(1);
		expect(body.counts).toEqual({
			articles: 0,
			posts: 0,
			projects: 1,
			replies: 0,
		});
		// Hiding a profile hides the work too, so the owner's list skips that.
		expect(calls["ShowcaseProject.find"]?.[0]?.[0]).toEqual({
			ownerId: "user-1",
			status: "published",
		});
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			authorId: "user-1",
			deletedAt: null,
			status: "published",
			type: { $ne: "reply" },
		});
		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	});

	it("marks the owner's own public page as theirs", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["ShowcaseProject.find"] = [];
		results["CommunityPost.find"] = [];
		countsOf(0, 0, 0);
		const response = await send("GET", "/people/ada-builds");

		expect(response.status).toBe(200);
		expect((await response.json()).own).toBe(true);
	});
});
