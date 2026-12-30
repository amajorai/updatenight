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
	id,
	NOW,
	resetCommunityFixtures,
	results,
	send,
	session,
	signedIn,
} from "./community-public.fixtures.ts";

const STORY = "66db00000000000000000101";
const TOOL = "66db00000000000000000102";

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
		results["CommunityPost.aggregate"] = [
			{ _id: { itemId: STORY, itemType: "news" }, count: 2 },
			{ _id: { itemId: TOOL, itemType: "entry" }, count: 1 },
		];
		results["ItemReaction.find"] = [
			{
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
				[`news:${STORY}`]: { liked: true, likeCount: 2, replyCount: 2 },
				[`entry:${TOOL}`]: { liked: false, likeCount: 0, replyCount: 1 },
			},
		});
		const [pipeline] = calls["CommunityPost.aggregate"]?.[0] as [
			Record<string, unknown>[],
		];
		expect(pipeline[0]).toEqual({
			$match: {
				$or: [
					{
						"target.itemId": STORY,
						"target.itemType": "news",
					},
					{
						"target.itemId": TOOL,
						"target.itemType": "entry",
					},
				],
				// A direct reply brings the answers under it along in its count.
				replyToId: null,
				status: "published",
				type: "reply",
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

	it("keeps a like that is asked for twice, and one taken back twice", async () => {
		session.viewer = signedIn;
		results["News.exists"] = { _id: id(STORY) };
		const path = `/items/news/${STORY}/like`;
		results["ItemReaction.findOne"] = { likedBy: ["user-1"] };
		results["ItemReaction.findOneAndUpdate"] = { likedBy: ["user-1"] };
		const again = await send("POST", path, { liked: true });
		expect(await again.json()).toEqual({ liked: true, likeCount: 1 });

		// Never liked by anybody, so there is no record, and none is made.
		results["ItemReaction.findOne"] = null;
		results["ItemReaction.findOneAndUpdate"] = null;
		const gone = await send("POST", path, { liked: false });
		expect(await gone.json()).toEqual({ liked: false, likeCount: 0 });

		expect(
			calls["ItemReaction.findOneAndUpdate"]?.map((call) => call.slice(1))
		).toEqual([
			[{ $addToSet: { likedBy: "user-1" } }, { new: true, upsert: true }],
			[{ $pull: { likedBy: "user-1" } }, { new: true, upsert: false }],
		]);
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

	it("refuses replies of a wrong kind or id, and of a row that is not published", async () => {
		expect((await send("GET", `/items/post/${STORY}/replies`)).status).toBe(
			400
		);
		expect((await send("GET", "/items/news/nope/replies")).status).toBe(400);
		results["News.findOne"] = null;
		expect((await send("GET", `/items/news/${STORY}/replies`)).status).toBe(
			404
		);
		expect(calls["CommunityPost.find"]).toBeUndefined();
	});
});
