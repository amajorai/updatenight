// Mock view counts: the admin Stats API with fixed numbers for each range, a
// community post and a news story with views, their story page and the view
// endpoints the post and story pages call on open.

import { mockSession, sendJson } from "./admin-workflows.mock-core.mjs";
import { state } from "./admin-workflows.state.mjs";

export const STATS_POST_ID = "5eed00000000000000000001";
export const STATS_STORY_ID = "5eed00000000000000000002";
export const STATS_POST_VIEWS = 1234;
export const STATS_STORY_VIEWS = 56;
export const STATS_POST_BODY = "Shipped view counts on posts and news today.";
export const STATS_STORY_TITLE = "Stats story with view counts";

const NEWS_ITEM_PATH = /^\/api\/news\/([a-f\d]{24})$/i;
const VIEW_PATH = /^\/api\/(?:community\/posts|news)\/([a-f\d]{24})\/view$/i;
const DAY_MS = 86_400_000;
// The last day of every range, a day in Singapore.
const LAST_DAY = Date.UTC(2030, 0, 1);

/** The view endpoint calls, as "post <id>" or "news <id>". */
export const viewCalls = [];

/** Puts the post with views in the feed and the story in the news. */
export function seedStatsContent() {
	viewCalls.length = 0;
	state.communityPosts.unshift({
		author: { handle: "stats-builder", name: "Stats Builder" },
		body: STATS_POST_BODY,
		createdAt: "2030-01-01T02:00:00.000Z",
		id: STATS_POST_ID,
		likeCount: 3,
		liked: false,
		replyCount: 2,
		replyToId: null,
		rootId: null,
		tags: ["stats"],
		target: null,
		type: "build-update",
		viewCount: STATS_POST_VIEWS,
	});
	state.publicNews.unshift({
		_id: STATS_STORY_ID,
		createdAt: "2030-01-01T01:00:00.000Z",
		postedAt: "2030-01-01T01:00:00.000Z",
		sourceName: "Stats Source",
		sourceUrl: "https://example.test/stats-story",
		status: "published",
		summary: "A story whose page counts its views.",
		title: STATS_STORY_TITLE,
		topics: ["tools"],
		viewCount: STATS_STORY_VIEWS,
	});
}

const KINDS = ["entry", "post", "news"];

/** The numbers of one day, the same on every run. */
function day(index, days) {
	const date = new Date(LAST_DAY - (days - 1 - index) * DAY_MS)
		.toISOString()
		.slice(0, 10);
	const entry = 30 + ((index * 7) % 17);
	const post = 6 + ((index * 5) % 9);
	// No news views in the last 7 days, so that list shows its empty state.
	const news = days === 7 ? 0 : (index * 3) % 6;
	const views = entry + post + news;
	return {
		date,
		entry,
		news,
		post,
		uniqueViewers: Math.round(views * 0.6),
		views,
	};
}

const scaled = (base, days) => Math.round((base * days) / 7);

function topOf(days) {
	const story =
		days === 7
			? []
			: [
					{
						allTimeViews: STATS_STORY_VIEWS,
						id: STATS_STORY_ID,
						path: `/news/${STATS_STORY_ID}`,
						title: STATS_STORY_TITLE,
						uniqueViewers: scaled(2, days),
						views: scaled(3, days),
					},
				];
	return {
		entry: [
			["entry-1", "Example tool", "/tools/example-tool", 96, 41, 2480],
			["entry-2", "Example MCP", "/mcp/example-mcp", 54, 30, 1310],
			[
				"entry-3",
				"A component library with a rather long name that wraps on a phone",
				"/libraries/example-library",
				21,
				17,
				402,
			],
		].map(([id, title, path, views, unique, all]) => ({
			allTimeViews: all,
			id,
			path,
			title,
			uniqueViewers: scaled(unique, days),
			views: scaled(views, days),
		})),
		news: story,
		post: [
			{
				allTimeViews: STATS_POST_VIEWS,
				id: STATS_POST_ID,
				path: `/posts/${STATS_POST_ID}`,
				title: STATS_POST_BODY,
				uniqueViewers: scaled(19, days),
				views: scaled(33, days),
			},
		],
	};
}

/** Eight weeks from Monday to Sunday; the last one holds the last day. */
const SIGN_UPS = [0, 1, 0, 2, 3, 0, 5, 4];
const LAST_MONDAY = Date.UTC(2029, 11, 31);

function signUpsOf(days) {
	const signedUp = { 7: 4, 30: 12, 90: 15 }[days];
	return {
		steps: {
			acted: Math.floor(signedUp / 2),
			confirmed: signedUp - 1,
			signedUp,
		},
		total: 23,
		weeks: SIGN_UPS.map((signUps, index) => {
			const monday = LAST_MONDAY - (SIGN_UPS.length - 1 - index) * 7 * DAY_MS;
			const dayOf = (time) => new Date(time).toISOString().slice(0, 10);
			return { from: dayOf(monday), signUps, to: dayOf(monday + 6 * DAY_MS) };
		}),
	};
}

/** What GET /api/admin/stats?days=N answers in the mock. */
export function statsFor(days) {
	const daily = Array.from({ length: days }, (_, index) => day(index, days));
	const byKind = Object.fromEntries(
		KINDS.map((kind) => {
			const views = daily.reduce((sum, item) => sum + item[kind], 0);
			return [kind, { uniqueViewers: Math.round(views * 0.35), views }];
		})
	);
	const views = daily.reduce((sum, item) => sum + item.views, 0);
	return {
		daily,
		days,
		from: new Date(
			LAST_DAY - (days - 1) * DAY_MS - 8 * 3_600_000
		).toISOString(),
		signUps: signUpsOf(days),
		timeZone: "Asia/Singapore",
		to: new Date(LAST_DAY + 4 * 3_600_000).toISOString(),
		top: topOf(days),
		totals: { byKind, uniqueViewers: Math.round(views * 0.3), views },
	};
}

export function handleStatsMockApi(request, response, url) {
	if (request.method === "GET" && url.pathname === "/api/admin/stats") {
		const session = mockSession(request);
		if (!session) {
			sendJson(request, response, { error: "Unauthorized" }, 401);
			return true;
		}
		if (session.user.role !== "admin") {
			sendJson(request, response, { error: "Forbidden" }, 403);
			return true;
		}
		const days = Number(url.searchParams.get("days") ?? "7");
		if (![7, 30, 90].includes(days)) {
			sendJson(request, response, { error: "Invalid range" }, 400);
			return true;
		}
		sendJson(request, response, statsFor(days));
		return true;
	}
	// Only the seeded story; every other story stays with the public mock.
	const storyMatch = url.pathname.match(NEWS_ITEM_PATH);
	if (request.method === "GET" && storyMatch?.[1] === STATS_STORY_ID) {
		const story = state.publicNews.find((item) => item._id === STATS_STORY_ID);
		if (story) {
			sendJson(request, response, story);
			return true;
		}
	}
	const viewMatch = url.pathname.match(VIEW_PATH);
	if (request.method === "POST" && viewMatch) {
		const kind = url.pathname.startsWith("/api/news/") ? "news" : "post";
		viewCalls.push(`${kind} ${viewMatch[1]}`);
		sendJson(request, response, { counted: true, ok: true });
		return true;
	}
	return false;
}
