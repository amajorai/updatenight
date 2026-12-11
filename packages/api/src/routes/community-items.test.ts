import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import { parseItemKeys } from "./community-item-routes.ts";
import {
	calls,
	comment,
	id,
	NOW,
	publicProfile,
	resetCommunityFixtures,
	results,
	send,
	sequence,
	session,
	signedIn,
} from "./community-public.fixtures.ts";

const STORY = "66db00000000000000000101";
const TOOL = "66db00000000000000000102";
const FIRST_REPLY = "66db00000000000000000110";

beforeAll(() => {
	setSystemTime(NOW);
});

afterAll(() => {
	setSystemTime();
});

beforeEach(resetCommunityFixtures);

describe("the rows a count request names", () => {
	it("keeps news and entries with real ids, once each, and drops the rest", () => {
		expect(
			parseItemKeys(
				`news:${STORY},entry:${TOOL},news:${STORY},post:${STORY},news:nope,${TOOL}`
			)
		).toEqual([
			{ id: STORY, key: `news:${STORY}`, type: "news" },
			{ id: TOOL, key: `entry:${TOOL}`, type: "entry" },
		]);
	});
});

describe("likes and replies on news and tools in the feed", () => {
	it("gives the counts of the rows on screen, with the viewer's like, and no ids", async () => {
		session.viewer = signedIn;
		results["ItemReaction.find"] = [
			{
				comments: [comment(1), comment(2)],
				itemId: STORY,
				itemType: "news",
				likedBy: ["user-1", "user-9"],
			},
		];
		const response = await send(
			"GET",
			`/items/reactions?ids=news:${STORY},entry:${TOOL}`
		);
		const text = await response.text();

		expect(response.status).toBe(200);
		expect(JSON.parse(text)).toEqual({
			items: {
				[`news:${STORY}`]: { commentCount: 2, liked: true, likeCount: 2 },
			},
		});
		expect(calls["ItemReaction.find"]?.[0]?.[0]).toEqual({
			$or: [
				{ itemId: STORY, itemType: "news" },
				{ itemId: TOOL, itemType: "entry" },
			],
		});
		expect(text).not.toContain("user-9");
	});

	it("likes a published story on the first tap, making its record", async () => {
		session.viewer = signedIn;
		results["News.exists"] = { _id: id(STORY) };
		results["ItemReaction.findOne"] = null;
		results["ItemReaction.findOneAndUpdate"] = { likedBy: ["user-1"] };
		const response = await send("POST", `/items/news/${STORY}/like`);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ liked: true, likeCount: 1 });
		expect(calls["News.exists"]?.[0]?.[0]).toEqual({
			_id: STORY,
			status: "published",
		});
		expect(calls["ItemReaction.findOneAndUpdate"]?.[0]).toEqual([
			{ itemId: STORY, itemType: "news" },
			{ $addToSet: { likedBy: "user-1" } },
			{ new: true, upsert: true },
		]);
	});

	it("takes a like on a tool back on the second tap", async () => {
		session.viewer = signedIn;
		results["Entry.exists"] = { _id: id(TOOL) };
		results["ItemReaction.findOne"] = { likedBy: ["user-1", "user-2"] };
		results["ItemReaction.findOneAndUpdate"] = { likedBy: ["user-2"] };
		const response = await send("POST", `/items/entry/${TOOL}/like`);

		expect(await response.json()).toEqual({ liked: false, likeCount: 1 });
		expect(calls["ItemReaction.findOneAndUpdate"]?.[0]?.[1]).toEqual({
			$pull: { likedBy: "user-1" },
		});
	});

	it("refuses a visitor, a wrong kind or id, and a row that is not published", async () => {
		expect((await send("POST", `/items/news/${STORY}/like`)).status).toBe(401);

		session.viewer = signedIn;
		expect((await send("POST", `/items/post/${STORY}/like`)).status).toBe(400);
		expect((await send("POST", "/items/news/nope/like")).status).toBe(400);
		results["Entry.exists"] = null;
		expect((await send("POST", `/items/entry/${TOOL}/like`)).status).toBe(404);
		expect(calls["ItemReaction.findOneAndUpdate"]).toBeUndefined();
	});

	it("lists the replies of a story, and none for a row nobody answered", async () => {
		session.viewer = signedIn;
		results["ItemReaction.findOne"] = sequence(
			{
				comments: [
					{ ...comment(1), _id: id(FIRST_REPLY), likedBy: ["user-1"] },
					comment(2),
				],
			},
			null
		);
		const answered = await send("GET", `/items/news/${STORY}/comments`);
		const body = (await answered.json()) as {
			commentCount: number;
			items: Record<string, unknown>[];
		};

		expect(body.commentCount).toBe(2);
		expect(body.items[0]).toMatchObject({
			authorLiked: false,
			byAuthor: false,
			id: FIRST_REPLY,
			liked: true,
			likeCount: 1,
		});
		expect(
			await (await send("GET", `/items/entry/${TOOL}/comments`)).json()
		).toEqual({ commentCount: 0, items: [] });
	});

	it("saves a reply to a tool under the replier's public profile", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["Entry.exists"] = { _id: id(TOOL) };
		results["ItemReaction.findOneAndUpdate"] = {
			comments: [
				comment(1),
				{
					_id: id("66db00000000000000000111"),
					authorHandle: "ada-builds",
					authorId: "user-1",
					authorName: "Ada",
					body: "Using it daily",
					createdAt: NOW,
				},
			],
		};
		const response = await send("POST", `/items/entry/${TOOL}/comments`, {
			body: "Using it daily",
		});
		const body = (await response.json()) as {
			comment: Record<string, unknown>;
			commentCount: number;
		};

		expect(response.status).toBe(201);
		expect(body.commentCount).toBe(2);
		expect(body.comment).toMatchObject({
			author: { handle: "ada-builds", name: "Ada" },
			body: "Using it daily",
		});
		expect(calls["ItemReaction.updateOne"]?.[0]).toEqual([
			{ itemId: TOOL, itemType: "entry" },
			{ $setOnInsert: { comments: [], likedBy: [] } },
			{ upsert: true },
		]);
		const [filter, update] = calls["ItemReaction.findOneAndUpdate"]?.[0] ?? [];
		expect(filter).toEqual({
			"comments.499": { $exists: false },
			itemId: TOOL,
			itemType: "entry",
		});
		expect(update).toEqual({
			$push: {
				comments: {
					authorHandle: "ada-builds",
					authorId: "user-1",
					authorName: "Ada",
					body: "Using it daily",
				},
			},
		});
	});

	it("asks for a public profile before a reply", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = null;
		const response = await send("POST", `/items/news/${STORY}/comments`, {
			body: "Hi",
		});

		expect(response.status).toBe(409);
		expect(calls["ItemReaction.findOneAndUpdate"]).toBeUndefined();
	});

	it("likes a reply under a story", async () => {
		session.viewer = signedIn;
		results["ItemReaction.findOne"] = sequence(
			{ comments: [{ ...comment(1), likedBy: [] }] },
			{ comments: [{ ...comment(1), likedBy: ["user-1"] }] }
		);
		const response = await send(
			"POST",
			`/items/news/${STORY}/comments/${FIRST_REPLY}/like`
		);

		expect(await response.json()).toEqual({
			authorLiked: false,
			liked: true,
			likeCount: 1,
		});
		expect(calls["ItemReaction.updateOne"]?.[0]).toEqual([
			{
				"comments._id": FIRST_REPLY,
				itemId: STORY,
				itemType: "news",
			},
			{ $addToSet: { "comments.$.likedBy": "user-1" } },
		]);
	});
});
