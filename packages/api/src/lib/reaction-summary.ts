import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type { PostReaction } from "@updatenight/types";

/**
 * Which posts show reactions, and what they show. The author of a thread
 * decides for the whole thread: its first post has the switch, and every
 * reply follows it. Threads under a news story or a tool have no author, so
 * they keep to the like.
 */

type SwitchFields = Pick<CommunityPostRecord, "type"> &
	Partial<Pick<CommunityPostRecord, "allowReactions" | "article">>;

type ReactionFields = SwitchFields &
	Partial<Pick<CommunityPostRecord, "reactions" | "rootId">>;

/** Whether the author of a thread's first post lets people react. */
export function allowsReactions(post: SwitchFields): boolean {
	return (
		post.type !== "reply" && (post.allowReactions ?? Boolean(post.article))
	);
}

/** Each reaction once, in the order they were first used. Names nobody. */
export function reactionSummary(
	reactions: CommunityPostRecord["reactions"],
	viewerId?: string
): PostReaction[] {
	const byEmoji = new Map<string, PostReaction>();
	for (const { by, emoji } of reactions ?? []) {
		const chip = byEmoji.get(emoji) ?? { count: 0, emoji, mine: false };
		chip.count += 1;
		chip.mine ||= by === viewerId;
		byEmoji.set(emoji, chip);
	}
	return [...byEmoji.values()];
}

/** The reactions of a post as it shows them; nothing while they are off. */
export function shownReactions(
	post: ReactionFields,
	viewerId?: string,
	openRoots?: ReadonlySet<string>
): { reactions?: PostReaction[] } {
	const open =
		post.type === "reply"
			? Boolean(post.rootId && openRoots?.has(post.rootId))
			: allowsReactions(post);
	return open ? { reactions: reactionSummary(post.reactions, viewerId) } : {};
}

/** The threads of these replies whose author has reactions on, by id. */
export async function rootsWithReactions(
	posts: Pick<ReactionFields, "rootId" | "type">[]
): Promise<ReadonlySet<string>> {
	const ids = new Set<string>();
	for (const { rootId, type } of posts) {
		if (type === "reply" && rootId && isObjectId(rootId)) {
			ids.add(rootId);
		}
	}
	if (ids.size === 0) {
		return ids;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const roots = await CommunityPost.find({ _id: { $in: [...ids] } })
		.select("_id allowReactions article type")
		.lean<(SwitchFields & Pick<CommunityPostRecord, "_id">)[]>();
	return new Set(
		roots.filter(allowsReactions).map((root) => root._id.toString())
	);
}
