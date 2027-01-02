import { afterAll, beforeAll, expect, test } from "bun:test";
import mongoose from "mongoose";

const uri = process.env.PUBLIC_WRITE_TEST_MONGO_URL;
process.env.DATABASE_URL = uri
	? `${uri}public_write_security_${crypto.randomUUID().replaceAll("-", "")}`
	: "mongodb://127.0.0.1:1/unused";
process.env.BETTER_AUTH_SECRET ??=
	"test-only-secret-long-enough-for-public-fixture";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
const { Entry, View, UpdateRequest, ToolRequest, connectMongo } = await import(
	"@updatenight/db"
);
const {
	recordPublicView,
	submitPublicUpdate,
	submitPublicTool,
	admitCommunityWrite,
	admitAnonymousSearch,
	admitKeywordSearch,
	KEYWORD_SEARCH_PER_MINUTE,
	reserveAnonymousEmbedding,
	PublicWriteLimitError,
	SearchLimitError,
} = await import("./public-writes");
const integration = uri ? test : test.skip;
beforeAll(async () => {
	if (uri) {
		await connectMongo();
		await Promise.all([Entry.init(), View.init()]);
	}
});
afterAll(async () => {
	if (uri) {
		await mongoose.connection.dropDatabase();
		await mongoose.disconnect();
	}
});
integration(
	"concurrent refreshes create one view and count, legitimate new viewers work, drafts and missing entries do not write",
	async () => {
		const entry = await Entry.create({
			kind: "tool",
			slug: "valid",
			name: "Valid",
			homepageUrl: "https://example.com",
			status: "published",
		});
		const id = String(entry._id);
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, () => recordPublicView(id, "same-viewer"))
		);
		expect(
			results.filter((result) => result.status === "fulfilled")
		).toHaveLength(30);
		expect(await View.countDocuments({ entryId: id })).toBe(1);
		expect((await Entry.findById(id)).viewCount).toBe(1);
		expect(await recordPublicView(id, "different-viewer")).toBe(true);
		const viewed = await Entry.findById(id);
		expect(viewed.viewCount).toBe(2);
		// A look is not an update of the entry.
		expect(viewed.updatedAt).toEqual(entry.updatedAt);
		await Entry.updateOne({ _id: id }, { $set: { status: "draft" } });
		expect(await recordPublicView(id, "draft-viewer")).toBe(false);
		expect(
			await recordPublicView(
				new mongoose.Types.ObjectId().toString(),
				"missing-viewer"
			)
		).toBe(false);
		expect(await View.countDocuments({ entryId: id })).toBe(2);
	},
	30_000
);
integration(
	"public submissions enforce an atomic identity budget and bounded fields before writes",
	async () => {
		const entry = await Entry.create({
			kind: "tool",
			slug: "requests",
			name: "Requests",
			homepageUrl: "https://requests.example.com",
			status: "published",
		});
		const body = {
			entryId: String(entry._id),
			reasons: ["broken-links" as const],
			comment: "The docs link is broken",
		};
		const results = await Promise.allSettled(
			Array.from({ length: 40 }, () => submitPublicUpdate(body, "reporter"))
		);
		expect(
			results.filter((result) => result.status === "fulfilled")
		).toHaveLength(10);
		expect(
			results.filter(
				(result) =>
					result.status === "rejected" &&
					result.reason instanceof PublicWriteLimitError
			)
		).toHaveLength(30);
		expect(await UpdateRequest.countDocuments()).toBe(10);
		const day = Math.floor(Date.now() / 86_400_000);
		const budget = await mongoose.connection
			.getClient()
			.db()
			.collection<{ _id: string; count: number }>("public_write_budgets")
			.findOne({ _id: `request:global:${day}` });
		expect(budget?.count).toBe(10);

		await expect(
			submitPublicUpdate({ ...body, comment: "x".repeat(2001) }, "new-reporter")
		).rejects.toThrow();
		await expect(
			submitPublicTool(
				{ url: "https://example.com", ogDescription: "x".repeat(2001) },
				"user"
			)
		).rejects.toThrow();
		await expect(
			submitPublicTool({ url: "javascript:alert(1)" }, "user")
		).rejects.toThrow();
		await expect(
			submitPublicTool({ url: "https://example.com" }, "")
		).rejects.toThrow();
		await submitPublicTool(
			{ url: "https://example.com", ogTitle: "A legitimate suggestion" },
			"user"
		);
		expect(await ToolRequest.countDocuments()).toBe(1);
	},
	30_000
);
integration(
	"rotating identities cannot bypass the global cap or allocate budget documents after exhaustion",
	async () => {
		const db = mongoose.connection.getClient().db();
		const day = Math.floor(Date.now() / 86_400_000);
		await db
			.collection<{ _id: string; count: number; expiresAt: Date }>(
				"public_write_budgets"
			)
			.updateOne(
				{ _id: `request:global:${day}` },
				{ $set: { count: 499, expiresAt: new Date(Date.now() + 86_400_000) } }
			);
		const results = await Promise.allSettled(
			Array.from({ length: 30 }, (_, index) =>
				submitPublicTool({ url: "https://example.com" }, `rotated-${index}`)
			)
		);
		expect(
			results.filter((result) => result.status === "fulfilled")
		).toHaveLength(1);
		expect(await ToolRequest.countDocuments()).toBe(2);
		expect(
			await db
				.collection<{ _id: string; count: number; expiresAt: Date }>(
					"public_write_budgets"
				)
				.countDocuments({ _id: { $regex: "^request:identity:" } })
		).toBe(3);
	},
	30_000
);
integration(
	"community writes hold their hourly user budget under concurrency and keep kinds apart",
	async () => {
		const settle = async (kind: "post" | "comment", userId: string) => {
			const results = await Promise.allSettled(
				Array.from({ length: 45 }, () => admitCommunityWrite(kind, userId))
			);
			return {
				admitted: results.filter((result) => result.status === "fulfilled")
					.length,
				limited: results.filter(
					(result) =>
						result.status === "rejected" &&
						result.reason instanceof PublicWriteLimitError
				).length,
			};
		};
		expect(await settle("post", "community-user")).toEqual({
			admitted: 10,
			limited: 35,
		});
		expect(await settle("comment", "community-user")).toEqual({
			admitted: 30,
			limited: 15,
		});
		expect(await settle("post", "another-user")).toEqual({
			admitted: 10,
			limited: 35,
		});
		const day = Math.floor(Date.now() / 86_400_000);
		const budgets = mongoose.connection
			.getClient()
			.db()
			.collection<{ _id: string; count: number }>("public_write_budgets");
		// Refused callers gave their global reservation back.
		expect(
			(await budgets.findOne({ _id: `community-post:global:${day}` }))?.count
		).toBe(20);
		expect(
			(await budgets.findOne({ _id: `community-comment:global:${day}` }))?.count
		).toBe(30);
		await expect(admitCommunityWrite("post", "")).rejects.toThrow();
	},
	30_000
);
integration(
	"anonymous search is held to the hourly limit per address and to the shared daily embedding budget under concurrency",
	async () => {
		const results = await Promise.allSettled(
			Array.from({ length: 100 }, () => admitAnonymousSearch("one-address"))
		);
		expect(
			results.filter((result) => result.status === "fulfilled")
		).toHaveLength(60);
		const refused = results.filter(
			(result): result is PromiseRejectedResult => result.status === "rejected"
		);
		expect(refused).toHaveLength(40);
		for (const result of refused) {
			expect(result.reason).toBeInstanceOf(SearchLimitError);
			expect(result.reason.reason).toBe("anonymous_limit");
			expect(result.reason.retryAfterSeconds).toBeGreaterThan(0);
			expect(result.reason.retryAfterSeconds).toBeLessThanOrEqual(3600);
		}
		await admitAnonymousSearch("another-address");

		const db = mongoose.connection.getClient().db();
		const day = Math.floor(Date.now() / 86_400_000);
		const budgets = db.collection<{
			_id: string;
			count: number;
			expiresAt: Date;
		}>("public_write_budgets");
		await budgets.updateOne(
			{ _id: `search:global:${day}` },
			{
				$set: { count: 19_990, expiresAt: new Date(Date.now() + 86_400_000) },
			},
			{ upsert: true }
		);
		const embeddings = await Promise.allSettled(
			Array.from({ length: 40 }, () => reserveAnonymousEmbedding())
		);
		expect(
			embeddings.filter((result) => result.status === "fulfilled")
		).toHaveLength(10);
		const overBudget = embeddings.filter(
			(result): result is PromiseRejectedResult => result.status === "rejected"
		);
		expect(overBudget).toHaveLength(30);
		for (const result of overBudget) {
			expect(result.reason).toBeInstanceOf(SearchLimitError);
			expect(result.reason.reason).toBe("global_budget");
		}
		expect(
			(await budgets.findOne({ _id: `search:global:${day}` }))?.count
		).toBe(20_000);
	},
	60_000
);
integration(
	"keyword search is held to the limit of the minute per caller under concurrency and charges no other budget",
	async () => {
		// The count is kept per minute, so the calls must not cross into the
		// next one.
		const msIntoMinute = Date.now() % 60_000;
		if (msIntoMinute > 45_000) {
			await new Promise((resolve) =>
				setTimeout(resolve, 60_500 - msIntoMinute)
			);
		}
		const results = await Promise.allSettled(
			Array.from({ length: KEYWORD_SEARCH_PER_MINUTE + 40 }, () =>
				admitKeywordSearch("one-keyword-caller")
			)
		);
		expect(
			results.filter((result) => result.status === "fulfilled")
		).toHaveLength(KEYWORD_SEARCH_PER_MINUTE);
		const refused = results.filter(
			(result): result is PromiseRejectedResult => result.status === "rejected"
		);
		expect(refused).toHaveLength(40);
		for (const result of refused) {
			expect(result.reason).toBeInstanceOf(SearchLimitError);
			expect(result.reason.reason).toBe("rate_limit");
			expect(result.reason.retryAfterSeconds).toBeGreaterThan(0);
			expect(result.reason.retryAfterSeconds).toBeLessThanOrEqual(60);
		}
		await admitKeywordSearch("another-keyword-caller");

		const budgets = mongoose.connection
			.getClient()
			.db()
			.collection<{ _id: string; count: number; expiresAt: Date }>(
				"public_write_budgets"
			);
		const rows = await budgets
			.find({ _id: { $regex: "^keyword-search:" } })
			.toArray();
		// One counter per caller and minute, none across all callers, and each
		// one is removed by the expiry index within minutes.
		expect(rows.map((row) => row.count).sort((a, b) => a - b)).toEqual([
			1,
			KEYWORD_SEARCH_PER_MINUTE,
		]);
		for (const row of rows) {
			expect(row._id).toContain(":identity:");
			expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(120_000);
		}
	},
	60_000
);
