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
	budgets,
	calls,
	comment,
	findLog,
	id,
	NOW,
	POST_ID,
	PROJECT_ID,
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

describe("community feed", () => {
	it("lists only published posts of public owners, newest first, paged", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 41;
		const response = await send("GET", "/feed?limit=20&page=3");
		const body = (await response.json()) as Record<string, unknown>;

		expect(response.status).toBe(200);
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
		});
		expect(findLog).toEqual({ limit: 20, skip: 40, sort: { createdAt: -1 } });
		expect(body).toMatchObject({ limit: 20, page: 3, total: 41 });
	});

	it("shows the last five replies and the counts, and no account ids", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 1;
		const response = await send("GET", "/feed");
		const text = await response.text();
		const [post] = (JSON.parse(text) as { items: Record<string, unknown>[] })
			.items;

		expect(post).toMatchObject({
			id: POST_ID,
			author: { handle: "ada-builds", name: "Ada" },
			commentCount: 7,
			likeCount: 2,
			liked: false,
		});
		expect(
			(post?.comments as { body: string }[]).map((reply) => reply.body)
		).toEqual(["reply 3", "reply 4", "reply 5", "reply 6", "reply 7"]);
		for (const privateValue of ["user-1", "user-2", "author-1", "author-7"]) {
			expect(text).not.toContain(privateValue);
		}
	});

	it("tells a signed-in viewer which posts they liked", async () => {
		session.viewer = signedIn;
		results["CommunityPost.find"] = [storedPost];
		const response = await send("GET", "/feed");
		const { items } = (await response.json()) as {
			items: { liked: boolean }[];
		};

		expect(items[0]?.liked).toBe(true);
	});

	it("ranks trending posts by likes and replies with the same visibility filter", async () => {
		results["CommunityPost.aggregate"] = [];
		results["CommunityPost.countDocuments"] = 0;
		await send("GET", "/feed?sort=trending&page=2&limit=10");
		const [pipeline] = calls["CommunityPost.aggregate"]?.[0] as [
			Record<string, unknown>[],
		];

		expect(pipeline[0]).toEqual({
			$match: { status: "published", ownerPublic: true },
		});
		expect(pipeline).toContainEqual({
			$sort: { engagement: -1, createdAt: -1 },
		});
		expect(pipeline).toContainEqual({ $skip: 10 });
		expect(pipeline).toContainEqual({ $limit: 10 });
		expect(calls["CommunityPost.find"]).toBeUndefined();
	});
});

describe("likes", () => {
	it("needs a signed-in user and a valid post id", async () => {
		expect((await send("POST", `/feed/${POST_ID}/like`)).status).toBe(401);
		session.viewer = signedIn;
		expect((await send("POST", "/feed/not-an-id/like")).status).toBe(400);
		expect(calls["CommunityPost.findOne"]).toBeUndefined();
	});

	it("answers 404 for a post that is not public", async () => {
		session.viewer = signedIn;
		const response = await send("POST", `/feed/${POST_ID}/like`);

		expect(response.status).toBe(404);
		expect(calls["CommunityPost.findOne"]?.[0]?.[0]).toEqual({
			_id: POST_ID,
			status: "published",
			ownerPublic: true,
		});
		expect(calls["CommunityPost.findByIdAndUpdate"]).toBeUndefined();
	});

	it("likes a post the user has not liked and unlikes one they have", async () => {
		session.viewer = signedIn;
		results["CommunityPost.findOne"] = { likedBy: ["user-2"] };
		results["CommunityPost.findByIdAndUpdate"] = {
			likedBy: ["user-2", "user-1"],
		};
		const liked = await send("POST", `/feed/${POST_ID}/like`);

		expect(await liked.json()).toEqual({ liked: true, likeCount: 2 });
		expect(calls["CommunityPost.findByIdAndUpdate"]?.[0]?.[1]).toEqual({
			$addToSet: { likedBy: "user-1" },
		});

		results["CommunityPost.findOne"] = { likedBy: ["user-2", "user-1"] };
		results["CommunityPost.findByIdAndUpdate"] = { likedBy: ["user-2"] };
		const unliked = await send("POST", `/feed/${POST_ID}/like`);

		expect(await unliked.json()).toEqual({ liked: false, likeCount: 1 });
		expect(calls["CommunityPost.findByIdAndUpdate"]?.[1]?.[1]).toEqual({
			$pull: { likedBy: "user-1" },
		});
	});
});

describe("replies", () => {
	const reply = { body: "  Nice work  " };

	it("needs a public profile before replying, and spends no budget without one", async () => {
		session.viewer = signedIn;
		const response = await send("POST", `/feed/${POST_ID}/comments`, reply);

		expect(response.status).toBe(409);
		expect(budgets.counts.size).toBe(0);
		expect(calls["CommunityPost.findOneAndUpdate"]).toBeUndefined();
	});

	it("adds a trimmed reply under the profile name, with the cap in the write", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["CommunityPost.findOneAndUpdate"] = {
			comments: [
				{
					...comment(1),
					authorHandle: "ada-builds",
					authorName: "Ada",
					body: "Nice work",
				},
			],
		};
		const response = await send("POST", `/feed/${POST_ID}/comments`, reply);
		const [filter, update] = calls["CommunityPost.findOneAndUpdate"]?.[0] as [
			Record<string, unknown>,
			{ $push: { comments: Record<string, unknown> } },
		];

		expect(response.status).toBe(201);
		expect(await response.json()).toMatchObject({
			commentCount: 1,
			comment: { author: { handle: "ada-builds", name: "Ada" } },
		});
		expect(filter).toMatchObject({
			_id: POST_ID,
			ownerPublic: true,
			status: "published",
		});
		const capKey = Object.keys(filter).find((key) =>
			key.startsWith("comments.")
		);
		expect(capKey).toBeDefined();
		expect(filter[capKey as string]).toEqual({ $exists: false });
		expect(update.$push.comments).toEqual({
			authorHandle: "ada-builds",
			authorId: "user-1",
			authorName: "Ada",
			body: "Nice work",
		});
	});

	it("answers 409 at the reply limit and 404 for a post that is gone", async () => {
		session.viewer = signedIn;
		results["BuilderProfile.findOne"] = publicProfile;
		results["CommunityPost.exists"] = { _id: POST_ID };
		const full = await send("POST", `/feed/${POST_ID}/comments`, reply);
		expect(full.status).toBe(409);

		results["CommunityPost.exists"] = null;
		const gone = await send("POST", `/feed/${POST_ID}/comments`, reply);
		expect(gone.status).toBe(404);
	});
});

describe("reply likes and the author marks", () => {
	const COMMENT_ID = "66db00000000000000000009";
	const path = `/feed/${POST_ID}/comments/${COMMENT_ID}/like`;

	it("marks the replies of the post's author and the ones the author liked, without ids", async () => {
		session.viewer = { ...signedIn, id: "user-2" } as typeof signedIn;
		results["CommunityPost.find"] = [
			{
				...storedPost,
				comments: [
					{ ...comment(1), authorId: "user-1", likedBy: [] },
					{ ...comment(2), likedBy: ["user-1", "user-2"] },
					comment(3),
				],
			},
		];
		const response = await send("GET", "/feed");
		const text = await response.text();
		const [post] = (JSON.parse(text) as { items: Record<string, unknown>[] })
			.items;
		const replies = post?.comments as Record<string, unknown>[];

		expect(replies[0]).toMatchObject({
			byAuthor: true,
			authorLiked: false,
			likeCount: 0,
		});
		expect(replies[1]).toMatchObject({
			byAuthor: false,
			authorLiked: true,
			liked: true,
			likeCount: 2,
		});
		expect(replies[2]).toMatchObject({ authorLiked: false, likeCount: 0 });
		for (const privateValue of ["user-1", "user-2", "author-2"]) {
			expect(text).not.toContain(privateValue);
		}
	});

	it("needs a signed-in user and valid ids", async () => {
		expect((await send("POST", path)).status).toBe(401);
		session.viewer = signedIn;
		expect(
			(await send("POST", `/feed/${POST_ID}/comments/nope/like`)).status
		).toBe(400);
		expect(calls["CommunityPost.findOne"]).toBeUndefined();
	});

	it("answers 404 for a reply that is not on a public post", async () => {
		session.viewer = signedIn;
		const response = await send("POST", path);

		expect(response.status).toBe(404);
		expect(calls["CommunityPost.findOne"]?.[0]?.[0]).toEqual({
			_id: POST_ID,
			status: "published",
			ownerPublic: true,
			"comments._id": COMMENT_ID,
		});
		expect(calls["CommunityPost.updateOne"]).toBeUndefined();
	});

	it("likes and unlikes a reply, and says when the post's author liked it", async () => {
		session.viewer = signedIn;
		results["CommunityPost.findOne"] = sequence(
			{ authorId: "user-1", comments: [{ likedBy: ["user-2"] }] },
			{ comments: [{ likedBy: ["user-2", "user-1"] }] }
		);
		const liked = await send("POST", path);

		expect(await liked.json()).toEqual({
			authorLiked: true,
			liked: true,
			likeCount: 2,
		});
		const [filter, like] = calls["CommunityPost.updateOne"]?.[0] as [
			Record<string, unknown>,
			unknown,
		];
		expect(filter).toEqual({
			_id: POST_ID,
			status: "published",
			ownerPublic: true,
			"comments._id": COMMENT_ID,
		});
		expect(like).toEqual({ $addToSet: { "comments.$.likedBy": "user-1" } });

		resetCommunityFixtures();
		session.viewer = signedIn;
		results["CommunityPost.findOne"] = sequence(
			{ authorId: "user-1", comments: [{ likedBy: ["user-2", "user-1"] }] },
			{ comments: [{ likedBy: ["user-2"] }] }
		);
		const unliked = await send("POST", path);

		expect(await unliked.json()).toEqual({
			authorLiked: false,
			liked: false,
			likeCount: 1,
		});
		expect(calls["CommunityPost.updateOne"]?.[0]?.[1]).toEqual({
			$pull: { "comments.$.likedBy": "user-1" },
		});
	});
});

describe("projects", () => {
	it("searches the text of the user literally, not as a pattern", async () => {
		results["ShowcaseProject.find"] = [];
		results["ShowcaseProject.countDocuments"] = 0;
		await send("GET", "/projects?q=a.b(c&category=tools&type=tool");
		const [filter] = calls["ShowcaseProject.find"]?.[0] as [
			{ $or: { title: RegExp }[] } & Record<string, unknown>,
		];

		expect(filter).toMatchObject({
			category: "tools",
			ownerPublic: true,
			status: "published",
			type: "tool",
		});
		const pattern = filter.$or[0]?.title as RegExp;
		expect(pattern.test("xa.b(cx")).toBe(true);
		expect(pattern.test("aXb(c")).toBe(false);
		expect(pattern.flags).toBe("i");
	});

	it("shows a public project without the owner account id", async () => {
		results["ShowcaseProject.findOne"] = storedProject;
		const response = await send("GET", `/projects/${PROJECT_ID}`);
		const text = await response.text();

		expect(response.status).toBe(200);
		expect(JSON.parse(text)).toMatchObject({
			id: PROJECT_ID,
			owner: { handle: "ada-builds", name: "Ada" },
		});
		expect(text).not.toContain("user-1");
		expect(calls["ShowcaseProject.findOne"]?.[0]?.[0]).toEqual({
			_id: PROJECT_ID,
			status: "published",
			ownerPublic: true,
		});
	});

	it("answers 404 for a malformed id without asking the database, and for a hidden project", async () => {
		expect((await send("GET", "/projects/nope")).status).toBe(404);
		expect(calls["ShowcaseProject.findOne"]).toBeUndefined();
		expect((await send("GET", `/projects/${PROJECT_ID}`)).status).toBe(404);
	});
});

describe("talent directory", () => {
	it("lists public builders with their public project counts and no account data", async () => {
		results["BuilderProfile.find"] = [
			publicProfile,
			{ ...publicProfile, _id: id("profile-2"), userId: "user-9" },
		];
		results["BuilderProfile.countDocuments"] = 2;
		results["ShowcaseProject.aggregate"] = [{ _id: "user-1", count: 3 }];
		const response = await send(
			"GET",
			"/talent?skill=RUST&openToWork=true&q=a+b"
		);
		const text = await response.text();
		const { items } = JSON.parse(text) as {
			items: { projectCount: number }[];
		};

		expect(items.map((item) => item.projectCount)).toEqual([3, 0]);
		expect(calls["BuilderProfile.find"]?.[0]?.[0]).toMatchObject({
			accountType: "builder",
			isPublic: true,
			openToWork: true,
			skills: "rust",
		});
		const [pipeline] = calls["ShowcaseProject.aggregate"]?.[0] as [
			{ $match?: Record<string, unknown> }[],
		];
		expect(pipeline[0]?.$match).toEqual({
			ownerId: { $in: ["user-1", "user-9"] },
			ownerPublic: true,
			status: "published",
		});
		for (const privateValue of ["user-1", "user-9", "ada@example.test"]) {
			expect(text).not.toContain(privateValue);
		}
	});
});
