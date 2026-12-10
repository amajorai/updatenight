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
	comment,
	id,
	NOW,
	POST_ID,
	publicProfile,
	resetCommunityFixtures,
	results,
	send,
	session,
	signedIn,
} from "./community-public.fixtures.ts";

const FIRST_REPLY = "66db00000000000000000010";
const ANSWER = "66db00000000000000000011";

beforeAll(() => {
	setSystemTime(NOW);
});

afterAll(() => {
	setSystemTime();
});

beforeEach(resetCommunityFixtures);

describe("the whole reply thread", () => {
	it("lists every reply of a public post, oldest first, with thread links and no ids", async () => {
		session.viewer = signedIn;
		results["CommunityPost.findOne"] = {
			authorId: "user-1",
			comments: [
				{ ...comment(1), _id: id(FIRST_REPLY), likedBy: ["user-1"] },
				{ ...comment(2), _id: id(ANSWER), parentId: FIRST_REPLY },
				...[3, 4, 5, 6, 7].map(comment),
			],
		};
		const response = await send("GET", `/feed/${POST_ID}/comments`);
		const text = await response.text();
		const body = JSON.parse(text) as {
			commentCount: number;
			items: Record<string, unknown>[];
		};

		expect(response.status).toBe(200);
		expect(calls["CommunityPost.findOne"]?.[0]?.[0]).toEqual({
			_id: POST_ID,
			status: "published",
			ownerPublic: true,
		});
		expect(body.commentCount).toBe(7);
		expect(body.items.map((reply) => reply.body)).toEqual([
			"reply 1",
			"reply 2",
			"reply 3",
			"reply 4",
			"reply 5",
			"reply 6",
			"reply 7",
		]);
		expect(body.items[0]).toMatchObject({
			id: FIRST_REPLY,
			authorLiked: true,
			liked: true,
		});
		expect(body.items[0]?.parentId).toBeUndefined();
		expect(body.items[1]).toMatchObject({ id: ANSWER, parentId: FIRST_REPLY });
		for (const privateValue of ["user-1", "author-1", "author-7"]) {
			expect(text).not.toContain(privateValue);
		}
	});

	it("answers 400 for a malformed id and 404 for a post that is not public", async () => {
		expect((await send("GET", "/feed/nope/comments")).status).toBe(400);
		expect(calls["CommunityPost.findOne"]).toBeUndefined();
		expect((await send("GET", `/feed/${POST_ID}/comments`)).status).toBe(404);
	});
});

describe("answers to replies", () => {
	function signedInWithProfile() {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["CommunityPost.findOneAndUpdate"] = {
			authorId: "user-9",
			comments: [{ ...comment(8), _id: id(ANSWER), parentId: FIRST_REPLY }],
		};
	}

	it("links an answer to the reply it answers, on the same public post", async () => {
		signedInWithProfile();
		results["CommunityPost.findOne"] = {
			comments: [{ ...comment(1), _id: id(FIRST_REPLY) }],
		};
		const response = await send("POST", `/feed/${POST_ID}/comments`, {
			body: "@h1 agreed",
			parentId: FIRST_REPLY,
		});
		const [, update] = calls["CommunityPost.findOneAndUpdate"]?.[0] as [
			unknown,
			{ $push: { comments: Record<string, unknown> } },
		];

		expect(response.status).toBe(201);
		expect(calls["CommunityPost.findOne"]?.[0]?.[0]).toEqual({
			_id: POST_ID,
			status: "published",
			ownerPublic: true,
			"comments._id": FIRST_REPLY,
		});
		expect(update.$push.comments).toMatchObject({
			body: "@h1 agreed",
			parentId: FIRST_REPLY,
		});
		expect(await response.json()).toMatchObject({
			comment: { id: ANSWER, parentId: FIRST_REPLY },
		});
	});

	it("files an answer to an answer under the first reply, so threads stay one level deep", async () => {
		signedInWithProfile();
		results["CommunityPost.findOne"] = {
			comments: [{ ...comment(2), _id: id(ANSWER), parentId: FIRST_REPLY }],
		};
		await send("POST", `/feed/${POST_ID}/comments`, {
			body: "me too",
			parentId: ANSWER,
		});
		const [, update] = calls["CommunityPost.findOneAndUpdate"]?.[0] as [
			unknown,
			{ $push: { comments: Record<string, unknown> } },
		];

		expect(update.$push.comments.parentId).toBe(FIRST_REPLY);
	});

	it("refuses an answer to a reply that is not on the post, and a malformed reply id", async () => {
		signedInWithProfile();
		const missing = await send("POST", `/feed/${POST_ID}/comments`, {
			body: "hello",
			parentId: FIRST_REPLY,
		});
		expect(missing.status).toBe(404);
		expect(calls["CommunityPost.findOneAndUpdate"]).toBeUndefined();

		const malformed = await send("POST", `/feed/${POST_ID}/comments`, {
			body: "hello",
			parentId: "comment-1",
		});
		expect(malformed.status).toBe(400);
	});
});
