import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import type { MentionSuggestions } from "@updatenight/types";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { escapeRegex, normalizeKeywordQuery } from "../lib/keyword-search.ts";
import {
	MENTION_LIMIT,
	type MentionRow,
	rankMentions,
	toMentionPerson,
	uniqueRows,
} from "../lib/mention-people.ts";
import {
	admitKeywordSearch,
	publicWriteIdentity,
	SearchLimitError,
} from "../lib/public-writes.ts";
import { searchLimited } from "../lib/search-limit-answer.ts";
import type { AppEnv } from "../types.ts";

// The @ list of the composer: public profiles for what is typed after an @.
// Mounted at "/" by community-quick-search.ts, whose limit per minute it
// shares. The card of a mention reads GET /people/:handle, as hover cards do.
const communityMentionRoutes = new Hono<AppEnv>();

const MENTION_QUERY_MAX_LENGTH = 40;
/** Each read takes a few more than are shown, so the best can be picked. */
const READ_LIMIT = MENTION_LIMIT * 3;
/** How many of the people a viewer follows are looked at, newest first. */
const FOLLOWED_LIMIT = 200;
const LEADING_AT = /^@/;

// Only these fields leave the database; the user id stays in this file.
const ROW_FIELDS = {
	_id: 0,
	accountType: 1,
	bio: 1,
	displayName: 1,
	handle: 1,
	headline: 1,
	userId: 1,
} as const;

const mentionsQuerySchema = z.object({
	q: z.string().trim().max(MENTION_QUERY_MAX_LENGTH).optional().default(""),
});

async function followedPeople(viewerId: string | undefined): Promise<string[]> {
	if (!viewerId) {
		return [];
	}
	const { Follow } = await connectedDb();
	const rows = await Follow.find(
		{ followerId: viewerId, targetKind: "person" },
		{ _id: 0, targetId: 1 }
	)
		.sort({ createdAt: -1 })
		.limit(FOLLOWED_LIMIT)
		.lean<{ targetId: string }[]>();
	return rows.map((row) => row.targetId);
}

async function publicRows(where: object): Promise<MentionRow[]> {
	const { BuilderProfile } = await connectedDb();
	return BuilderProfile.find({ ...where, isPublic: true }, ROW_FIELDS)
		.sort({ handle: 1 })
		.limit(READ_LIMIT)
		.lean<MentionRow[]>();
}

// Public profiles whose handle, or a word of whose name, starts with the
// query. The handles are read apart and in order, so the exact one is always
// among them, and so are the people the viewer follows.
async function matchingRows(
	q: string,
	followedIds: string[]
): Promise<MentionRow[]> {
	const followed = { userId: { $in: followedIds } };
	if (!q) {
		return followedIds.length > 0 ? publicRows(followed) : [];
	}
	const prefix = escapeRegex(q);
	const byHandle = { handle: { $regex: `^${prefix.toLowerCase()}` } };
	const byName = {
		displayName: { $regex: `(^|[\\s\\-_.])${prefix}`, $options: "i" },
	};
	return uniqueRows(
		...(await Promise.all([
			publicRows(byHandle),
			publicRows(byName),
			followedIds.length > 0
				? publicRows({ ...followed, $or: [byHandle, byName] })
				: [],
		]))
	);
}

async function imagesOf(rows: MentionRow[]): Promise<Map<string, string>> {
	const ids = rows.map((row) => row.userId).filter(isObjectId);
	if (ids.length === 0) {
		return new Map();
	}
	const { User } = await connectedDb();
	const users = await User.find({ _id: { $in: ids } }, { image: 1 }).lean<
		{ _id: { toString(): string }; image?: string | null }[]
	>();
	return new Map(
		users.flatMap((user) =>
			user.image ? [[user._id.toString(), user.image] as const] : []
		)
	);
}

communityMentionRoutes.get(
	"/mentions",
	zValidator("query", mentionsQuerySchema),
	async (c) => {
		const viewerId = c.get("user")?.id;
		try {
			await admitKeywordSearch(
				publicWriteIdentity(c.req.raw.headers, viewerId ?? null)
			);
		} catch (error) {
			if (error instanceof SearchLimitError) {
				return searchLimited(c, error.reason, error.retryAfterSeconds);
			}
			throw error;
		}
		const q = normalizeKeywordQuery(c.req.valid("query").q).replace(
			LEADING_AT,
			""
		);
		const followedIds = await followedPeople(viewerId);
		const followed = new Set(followedIds);
		const others = (await matchingRows(q, followedIds)).filter(
			(row) => row.userId !== viewerId
		);
		const rows = rankMentions(others, q, followed);
		const images = await imagesOf(rows);
		const result: MentionSuggestions = {
			people: rows.map((row) => toMentionPerson(row, followed, images)),
			q,
		};
		c.header("Cache-Control", "private, no-store");
		return c.json(result);
	}
);

export { communityMentionRoutes };
