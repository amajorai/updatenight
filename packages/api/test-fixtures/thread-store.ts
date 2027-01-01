import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "./memory-model.ts";
import { fakeBudgetDatabase } from "./public-write-budgets.ts";

// The in-memory store of the thread tests: two people with a public page, a
// news story and a tool.

export const NEWS_ID = "aa0000000000000000000001";
export const ENTRY_ID = "aa0000000000000000000002";

const POST_DEFAULTS: Doc = {
	deletedAt: null,
	likedBy: [],
	ownerPublic: true,
	replyCount: 0,
	replyToId: null,
	rootId: null,
	status: "published",
	tags: [],
	target: null,
};

export function threadStore() {
	const budgets = fakeBudgetDatabase();
	const posts = memoryModel([], POST_DEFAULTS);
	const profiles = memoryModel([]);
	const news = memoryModel([]);
	const entries = memoryModel([]);
	const reactions = memoryModel([], { likedBy: [] });
	const reports = memoryModel([]);
	const follows = memoryModel([]);

	function reset() {
		for (const model of [
			posts,
			profiles,
			news,
			entries,
			reactions,
			reports,
			follows,
		]) {
			model.rows.length = 0;
		}
		budgets.reset();
		profiles.rows.push(
			{
				_id: "cc0000000000000000000001",
				handle: "ada",
				displayName: "Ada",
				isPublic: true,
				userId: "user-1",
			},
			{
				_id: "cc0000000000000000000002",
				handle: "ben",
				displayName: "Ben",
				isPublic: true,
				userId: "user-2",
			}
		);
		news.rows.push({
			_id: NEWS_ID,
			postedAt: new Date("2026-06-01T00:00:00.000Z"),
			sourceName: "Example News",
			sourceUrl: "https://news.example/story",
			status: "published",
			summary: "A model shipped.",
			title: "A model shipped",
		});
		entries.rows.push({
			_id: ENTRY_ID,
			kind: "tool",
			name: "Bun",
			slug: "bun",
			status: "published",
			tagline: "A fast runtime",
		});
	}

	/** What the routes import from `@updatenight/db`. */
	const database = {
		BuildEvent: memoryModel([]),
		BuilderProfile: profiles,
		CommunityPost: posts,
		connectMongo: budgets.connectMongo,
		Entry: entries,
		Follow: follows,
		ItemReaction: reactions,
		News: news,
		Report: reports,
		ShowcaseProject: memoryModel([]),
		View: budgets.View,
	};
	return { database, follows, posts, reports, reset };
}
