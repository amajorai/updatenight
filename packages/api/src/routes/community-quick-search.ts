import { zValidator } from "@hono/zod-validator";
import type { QuickSearchResult } from "@updatenight/types";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import {
	escapeRegex,
	KEYWORD_QUERY_MAX_LENGTH,
	normalizeKeywordQuery,
	runKeywordSearch,
	TEXT_SCORE,
} from "../lib/keyword-search.ts";
import {
	admitKeywordSearch,
	publicWriteIdentity,
	SearchLimitError,
} from "../lib/public-writes.ts";
import {
	containsPattern,
	firstRows,
	QUICK_POST_FIELDS,
	QUICK_PROJECT_FIELDS,
	QUICK_SEARCH_LIMIT,
	type QuickPersonRow,
	type QuickPostRow,
	type QuickProjectRow,
	replyParentIds,
	titlesOf,
	toQuickPerson,
	toQuickPost,
	toQuickProject,
	toQuickReply,
} from "../lib/quick-search.ts";
import { notReported, reportedPostIds } from "../lib/reported-posts.ts";
import { searchLimited } from "../lib/search-limit-answer.ts";
import { logSearchFailure } from "../lib/search-mode.ts";
import type { AppEnv } from "../types.ts";
import { communityMentionRoutes } from "./community-mentions.ts";
import { LISTED } from "./community-visibility.ts";

// The search of the composer: a few posts, replies, people and projects for
// what a person types, by keywords only. Mounted at "/" by community.ts. It
// calls no provider and shares the keyword search limit per minute.
const communityQuickSearchRoutes = new Hono<AppEnv>();
// The composer's @ list, which shares this search's limit per minute.
communityQuickSearchRoutes.route("/", communityMentionRoutes);

const quickSearchQuerySchema = z.object({
	q: z.string().trim().min(2).max(KEYWORD_QUERY_MAX_LENGTH),
});

const LEADING_AT = /^@/;

type PostKind = "post" | "reply";

// Listed posts that start threads, or listed replies. Deleted ones and the
// ones the viewer reported are left out.
function postFilter(kind: PostKind, hiddenIds: string[]) {
	return {
		...LISTED,
		deletedAt: null,
		type: kind === "reply" ? "reply" : { $ne: "reply" },
		...notReported(hiddenIds),
	};
}

// Posts whose words match, best first. When the text index finds nothing,
// posts whose body holds the query, newest first.
async function matchingPosts(
	q: string,
	kind: PostKind,
	hiddenIds: string[],
	limit: number
): Promise<QuickPostRow[]> {
	const { CommunityPost } = await connectedDb();
	const where = postFilter(kind, hiddenIds);
	const { items } = await runKeywordSearch<QuickPostRow>(
		q,
		{
			byText: (textSearch) =>
				CommunityPost.find(
					{
						...where,
						body: { $nin: [null, ""] },
						$text: { $search: textSearch },
					},
					{ ...QUICK_POST_FIELDS, score: TEXT_SCORE }
				)
					.sort({ score: TEXT_SCORE, _id: 1 })
					.limit(limit)
					.lean<QuickPostRow[]>(),
			byPrefix: (prefixPattern) =>
				CommunityPost.find(
					{
						...where,
						body: { $regex: containsPattern(prefixPattern), $options: "i" },
					},
					QUICK_POST_FIELDS
				)
					.sort({ createdAt: -1, _id: -1 })
					.limit(limit)
					.lean<QuickPostRow[]>(),
		},
		(error) =>
			logSearchFailure(`quick search text match of ${kind}s failed`, error, q)
	);
	return items;
}

async function quickPosts(q: string, hiddenIds: string[]) {
	const rows = await matchingPosts(q, "post", hiddenIds, QUICK_SEARCH_LIMIT);
	return rows.slice(0, QUICK_SEARCH_LIMIT).map(toQuickPost);
}

// Replies with the first line of the post they answer, read in one query.
// A reply whose post and thread are both gone is left out, so a few more
// are read than shown.
async function quickReplies(q: string, hiddenIds: string[]) {
	const rows = await matchingPosts(
		q,
		"reply",
		hiddenIds,
		QUICK_SEARCH_LIMIT * 2
	);
	const ids = replyParentIds(rows);
	if (ids.length === 0) {
		return [];
	}
	const { CommunityPost } = await connectedDb();
	const parents = await CommunityPost.find(
		{ _id: { $in: ids }, ...LISTED, deletedAt: null },
		{ _id: 1, body: 1 }
	).lean<{ _id: unknown; body?: string | null }[]>();
	const titles = titlesOf(parents);
	return firstRows(rows.map((row) => toQuickReply(row, titles)));
}

// Public profiles whose handle starts with the query (an "@" in front is
// fine) or whose name holds it. Only the handle and the name are read.
async function quickPeople(q: string) {
	const { BuilderProfile } = await connectedDb();
	const query = normalizeKeywordQuery(q);
	const handle = query.replace(LEADING_AT, "").toLowerCase();
	const rows = await BuilderProfile.find(
		{
			isPublic: true,
			$or: [
				{ handle: { $regex: `^${escapeRegex(handle)}`, $options: "i" } },
				{ displayName: { $regex: escapeRegex(query), $options: "i" } },
			],
		},
		{ _id: 0, displayName: 1, handle: 1 }
	)
		.sort({ handle: 1 })
		.limit(QUICK_SEARCH_LIMIT)
		.lean<QuickPersonRow[]>();
	return rows.map(toQuickPerson);
}

// Published catalog entries, found like the keyword search of /api/search.
// An entry without a page is left out, so a few more are read than shown.
async function quickProjects(q: string) {
	const { Entry } = await connectedDb();
	const base = { status: "published" };
	const limit = QUICK_SEARCH_LIMIT * 2;
	const { items } = await runKeywordSearch<QuickProjectRow>(
		q,
		{
			byText: (textSearch) =>
				Entry.find(
					{ ...base, $text: { $search: textSearch } },
					{ ...QUICK_PROJECT_FIELDS, score: TEXT_SCORE }
				)
					.sort({ score: TEXT_SCORE, _id: 1 })
					.limit(limit)
					.lean<QuickProjectRow[]>(),
			byPrefix: (prefixPattern) =>
				Entry.find(
					{ ...base, name: { $regex: prefixPattern, $options: "i" } },
					QUICK_PROJECT_FIELDS
				)
					.sort({ name: 1, _id: 1 })
					.limit(limit)
					.lean<QuickProjectRow[]>(),
		},
		(error) =>
			logSearchFailure("quick search text match of projects failed", error, q)
	);
	return firstRows(items.map(toQuickProject));
}

// A group that fails is logged without the query and answered empty, so the
// other groups still show.
async function orEmpty<T>(
	group: string,
	q: string,
	run: () => Promise<T[]>
): Promise<T[]> {
	try {
		return await run();
	} catch (error) {
		logSearchFailure(`quick search of ${group} failed`, error, q);
		return [];
	}
}

communityQuickSearchRoutes.get(
	"/quick-search",
	zValidator("query", quickSearchQuerySchema),
	async (c) => {
		const { q } = c.req.valid("query");
		const user = c.get("user");
		try {
			await admitKeywordSearch(
				publicWriteIdentity(c.req.raw.headers, user?.id ?? null)
			);
		} catch (error) {
			if (error instanceof SearchLimitError) {
				return searchLimited(c, error.reason, error.retryAfterSeconds);
			}
			throw error;
		}
		const hiddenIds = await reportedPostIds(user?.id);
		const [posts, replies, people, projects] = await Promise.all([
			orEmpty("posts", q, () => quickPosts(q, hiddenIds)),
			orEmpty("replies", q, () => quickReplies(q, hiddenIds)),
			orEmpty("people", q, () => quickPeople(q)),
			orEmpty("projects", q, () => quickProjects(q)),
		]);
		const result: QuickSearchResult = { people, posts, projects, q, replies };
		return c.json(result);
	}
);

export { communityQuickSearchRoutes };
