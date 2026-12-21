import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import type { MentionSuggestions } from "@updatenight/types";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";
import { escapeRegex } from "../lib/keyword-search.ts";
import {
	MENTION_LIMIT,
	type MentionRow,
	rankMentions,
} from "../lib/mention-people.ts";
import type { AppEnv } from "../types.ts";

// The @ list of the composer. Mounted at "/" by community.ts. It reads
// public profiles only. The popover of a mention reuses /people/:handle.
const communityMentionRoutes = new Hono<AppEnv>();

/** Read a few more than shown, so ranking can pick the best ones. */
const MENTION_READ = MENTION_LIMIT * 3;
const LEADING_AT = /^@/;
const ROW_FIELDS = {
	_id: 0,
	accountType: 1,
	bio: 1,
	displayName: 1,
	handle: 1,
	headline: 1,
	userId: 1,
} as const;

const suggestionsQuerySchema = z.object({
	q: z.string().trim().max(40).optional().default(""),
});

async function imagesOf(
	userIds: string[]
): Promise<Map<string, string | null>> {
	const ids = userIds.filter(isObjectId);
	if (ids.length === 0) {
		return new Map();
	}
	const { User } = await connectedDb();
	const users = await User.find({ _id: { $in: ids } })
		.select("image")
		.lean<{ _id: { toString(): string }; image?: string | null }[]>();
	return new Map(
		users.map((user) => [user._id.toString(), user.image || null])
	);
}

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
		.limit(200)
		.lean<{ targetId: string }[]>();
	return rows.map((row) => row.targetId);
}

/**
 * People for the @ list. With nothing typed yet, the people the viewer
 * follows; else public profiles whose handle or name starts with the words.
 */
communityMentionRoutes.get(
	"/mentions",
	zValidator("query", suggestionsQuerySchema),
	async (c) => {
		const q = c.req.valid("query").q.replace(LEADING_AT, "");
		const viewerId = c.get("user")?.id;
		const { BuilderProfile } = await connectedDb();
		const followedIds = await followedPeople(viewerId);
		const followed = new Set(followedIds);
		let rows: MentionRow[];
		if (q) {
			const prefix = escapeRegex(q);
			rows = await BuilderProfile.find(
				{
					isPublic: true,
					$or: [
						{ handle: { $regex: `^${prefix.toLowerCase()}` } },
						{
							displayName: {
								$regex: `(^|[\\s\\-_.])${prefix}`,
								$options: "i",
							},
						},
					],
				},
				ROW_FIELDS
			)
				.limit(MENTION_READ)
				.lean<MentionRow[]>();
		} else {
			rows = followedIds.length
				? await BuilderProfile.find(
						{
							isPublic: true,
							userId: { $in: followedIds.slice(0, MENTION_READ) },
						},
						ROW_FIELDS
					).lean<MentionRow[]>()
				: [];
		}
		if (viewerId) {
			rows = rows.filter((row) => row.userId !== viewerId);
		}
		const images = await imagesOf(rows.map((row) => row.userId));
		const result: MentionSuggestions = {
			people: rankMentions(rows, q, followed, images),
			q,
		};
		c.header("Cache-Control", "private, no-store");
		return c.json(result);
	}
);

export { communityMentionRoutes };
