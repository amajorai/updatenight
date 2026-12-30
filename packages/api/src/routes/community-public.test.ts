import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	setSystemTime,
} from "bun:test";
import { sameText } from "../lib/keyword-search.ts";
import {
	calls,
	findLog,
	id,
	NOW,
	POST_ID,
	PROJECT_ID,
	publicProfile,
	resetCommunityFixtures,
	results,
	send,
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

const THREAD_STARTS = { type: { $ne: "reply" }, deletedAt: null };

describe("community feed", () => {
	it("lists only published posts of public owners that start threads, newest first, paged", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 41;
		const response = await send("GET", "/feed?limit=20&page=3");
		const body = (await response.json()) as Record<string, unknown>;

		expect(response.status).toBe(200);
		expect(calls["CommunityPost.find"]?.[0]?.[0]).toEqual({
			status: "published",
			ownerPublic: true,
			...THREAD_STARTS,
		});
		expect(findLog).toEqual({ limit: 20, skip: 40, sort: { createdAt: -1 } });
		expect(body).toMatchObject({ limit: 20, page: 3, total: 41 });
	});

	it("shows the reply and like counts, no replies, and no account ids", async () => {
		results["CommunityPost.find"] = [storedPost];
		results["CommunityPost.countDocuments"] = 1;
		const response = await send("GET", "/feed");
		const text = await response.text();
		const [post] = (JSON.parse(text) as { items: Record<string, unknown>[] })
			.items;

		expect(post).toMatchObject({
			id: POST_ID,
			author: { handle: "ada-builds", name: "Ada" },
			likeCount: 2,
			liked: false,
			replyCount: 7,
			replyToId: null,
			rootId: null,
			target: null,
		});
		expect(post).not.toHaveProperty("comments");
		for (const privateValue of ["user-1", "user-2"]) {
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
			$match: { status: "published", ownerPublic: true, ...THREAD_STARTS },
		});
		expect(pipeline).toContainEqual({
			$addFields: {
				engagement: {
					$add: [{ $size: "$likedBy" }, { $ifNull: ["$replyCount", 0] }],
				},
			},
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
	const open = { _id: POST_ID, status: "published", deletedAt: null };

	it("needs a signed-in user and a valid post id", async () => {
		expect((await send("POST", `/feed/${POST_ID}/like`)).status).toBe(401);
		session.viewer = signedIn;
		expect((await send("POST", "/feed/not-an-id/like")).status).toBe(400);
		expect(calls["CommunityPost.findOne"]).toBeUndefined();
	});

	it("answers 404 for a post or reply that is not published or was deleted", async () => {
		session.viewer = signedIn;
		const response = await send("POST", `/feed/${POST_ID}/like`);

		expect(response.status).toBe(404);
		expect(calls["CommunityPost.findOne"]?.[0]?.[0]).toEqual(open);
		expect(calls["CommunityPost.findOneAndUpdate"]).toBeUndefined();
	});

	it("likes a post the user has not liked and unlikes one they have", async () => {
		session.viewer = signedIn;
		results["CommunityPost.findOne"] = { likedBy: ["user-2"] };
		results["CommunityPost.findOneAndUpdate"] = {
			likedBy: ["user-2", "user-1"],
		};
		const liked = await send("POST", `/feed/${POST_ID}/like`);

		expect(await liked.json()).toEqual({ liked: true, likeCount: 2 });
		expect(calls["CommunityPost.findOneAndUpdate"]?.[0]?.slice(0, 2)).toEqual([
			open,
			{ $addToSet: { likedBy: "user-1" } },
		]);

		results["CommunityPost.findOne"] = { likedBy: ["user-2", "user-1"] };
		results["CommunityPost.findOneAndUpdate"] = { likedBy: ["user-2"] };
		const unliked = await send("POST", `/feed/${POST_ID}/like`);

		expect(await unliked.json()).toEqual({ liked: false, likeCount: 1 });
		expect(calls["CommunityPost.findOneAndUpdate"]?.[1]?.[1]).toEqual({
			$pull: { likedBy: "user-1" },
		});
	});

	it("keeps a like that is asked for twice, and one taken back twice", async () => {
		session.viewer = signedIn;
		const path = `/feed/${POST_ID}/like`;
		for (const [liked, likedBy] of [
			[true, ["user-1"]],
			[false, []],
		] as const) {
			results["CommunityPost.findOne"] = { likedBy };
			results["CommunityPost.findOneAndUpdate"] = { likedBy };
			const again = await send("POST", path, { liked });
			expect(await again.json()).toEqual({ liked, likeCount: likedBy.length });
		}
		expect(
			calls["CommunityPost.findOneAndUpdate"]?.map(([, update]) => update)
		).toEqual([
			{ $addToSet: { likedBy: "user-1" } },
			{ $pull: { likedBy: "user-1" } },
		]);
	});
});

/** The filter GET /projects hands to the database for a query string. */
async function projectFilter(query: string) {
	results["ShowcaseProject.find"] = [];
	results["ShowcaseProject.countDocuments"] = 0;
	const response = await send("GET", `/projects?${query}`);
	expect(response.status).toBe(200);
	const [filter] = calls["ShowcaseProject.find"]?.at(-1) as [
		{ $or: Record<string, RegExp>[]; category: RegExp },
	];
	return filter;
}

describe("projects", () => {
	it("searches the text of the user literally, not as a pattern", async () => {
		results["ShowcaseProject.find"] = [];
		results["ShowcaseProject.countDocuments"] = 0;
		await send("GET", "/projects?q=a.b(c&category=tools&type=tool");
		const [filter] = calls["ShowcaseProject.find"]?.[0] as [
			{ $or: { title: RegExp }[] } & Record<string, unknown>,
		];

		expect(filter).toMatchObject({
			ownerPublic: true,
			status: "published",
			type: "tool",
		});
		expect(filter.category).toEqual(sameText("tools"));
		const pattern = filter.$or[0]?.title as RegExp;
		expect(pattern.test("xa.b(cx")).toBe(true);
		expect(pattern.test("aXb(c")).toBe(false);
		expect(pattern.flags).toBe("i");
	});

	it("takes a category in any case, as a whole and literally", async () => {
		const lower = (await projectFilter("category=productivity")).category;
		expect(lower.test("Productivity")).toBe(true);
		expect(lower.test("Productivity tools")).toBe(false);
		expect(lower.test("My productivity")).toBe(false);

		const odd = encodeURIComponent("C++ (beta)");
		const literal = (await projectFilter(`category=${odd}`)).category;
		expect(literal.test("c++ (Beta)")).toBe(true);
		const any = (await projectFilter("category=.*")).category;
		expect(any.test("Productivity")).toBe(false);
	});

	it("finds the projects of a builder by name and by handle", async () => {
		const project = { ownerHandle: "ada-builds", ownerName: "Ada Lovelace" };
		const finds = async (q: string) => {
			const { $or } = await projectFilter(`q=${encodeURIComponent(q)}`);
			return $or.some((clause) =>
				Object.entries(clause).some(([field, pattern]) =>
					pattern.test(project[field as keyof typeof project] ?? "")
				)
			);
		};

		expect(await finds("lovelace")).toBe(true);
		expect(await finds("ADA-b")).toBe(true);
		expect(await finds("@ada-builds")).toBe(true);
		expect(await finds("@lovelace")).toBe(false);
		expect(await finds("@")).toBe(false);
		expect(await finds("grace")).toBe(false);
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

	it("lets the owner open their own project while their profile is hidden", async () => {
		session.viewer = signedIn;
		results["ShowcaseProject.findOne"] = {
			...storedProject,
			ownerPublic: false,
		};
		const response = await send("GET", `/projects/${PROJECT_ID}`);

		expect(response.status).toBe(200);
		expect(calls["ShowcaseProject.findOne"]?.[0]?.[0]).toEqual({
			_id: PROJECT_ID,
			$or: [
				{ status: "published", ownerPublic: true },
				{ ownerId: "user-1", status: "published" },
			],
		});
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

	it("finds a builder by the handle as their card shows it", async () => {
		const builder = { displayName: "Ada Lovelace", handle: "ada-builds" };
		const finds = async (q: string) => {
			results["BuilderProfile.find"] = [];
			results["BuilderProfile.countDocuments"] = 0;
			await send("GET", `/talent?q=${encodeURIComponent(q)}`);
			const [{ $or }] = calls["BuilderProfile.find"]?.at(-1) as [
				{ $or: Record<string, RegExp>[] },
			];
			return $or.some((clause) =>
				Object.entries(clause).some(([field, pattern]) =>
					pattern.test(builder[field as keyof typeof builder] ?? "")
				)
			);
		};

		expect(await finds("@ada-builds")).toBe(true);
		expect(await finds("ada-builds")).toBe(true);
		expect(await finds("@lovelace")).toBe(false);
		expect(await finds("@")).toBe(false);
	});
});
