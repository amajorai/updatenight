import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import {
	type AllowReactionsAnswer,
	MAX_REACTIONS_EACH,
	MAX_REACTIONS_ON_POST,
	type PostReaction,
	type ReactionPeople,
	type ReactionPerson,
} from "@updatenight/types";
import { isPrivateTo, OPEN_POST } from "./community-reply-groups.ts";
import { forgetLiveCounts } from "./live-counts-cache.ts";
import { blocksBetween, loadPeople } from "./messages/people.ts";
import type { ReactionInput } from "./reaction-emoji.ts";
import {
	allowsReactions,
	reactionSummary,
	rootsWithReactions,
} from "./reaction-summary.ts";

/** The most people named under one reaction; the rest is a number. */
const MAX_NAMED = 50;

/** The post keeps its "changed" time: For You reads it for the likes. */
const QUIETLY = { timestamps: false };

type ReactedPost = Pick<
	CommunityPostRecord,
	| "allowReactions"
	| "article"
	| "authorId"
	| "body"
	| "ownerPublic"
	| "reactions"
	| "rootId"
	| "type"
>;

const openPost = (postId: string) => ({
	_id: postId,
	...OPEN_POST,
	deletedAt: null,
});

/** The post, while the viewer may open it. */
async function readablePost(
	postId: string,
	viewerId?: string
): Promise<ReactedPost | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOne(openPost(postId))
		.select(
			"allowReactions article authorId body ownerPublic reactions rootId type"
		)
		.lean<ReactedPost | null>();
	return post && !isPrivateTo(post, viewerId) ? post : null;
}

async function takesReactions(post: ReactedPost): Promise<boolean> {
	return post.type === "reply"
		? (await rootsWithReactions([post])).size > 0
		: allowsReactions(post);
}

export type ReactionResult =
	| {
			/** Set when the person added a reaction they did not have yet. */
			added?: { authorId: string; isReply: boolean; text: string };
			reactions: PostReaction[];
			state: "saved";
	  }
	| { state: "blocked" | "full" | "not_found" | "off" };

/** Why the person cannot add this reaction, or null when they can. */
async function refusalOf(
	post: ReactedPost,
	userId: string,
	emoji: string
): Promise<"blocked" | "full" | null> {
	const chips = reactionSummary(post.reactions, userId);
	const known = chips.some((chip) => chip.emoji === emoji);
	if (
		chips.filter((chip) => chip.mine).length >= MAX_REACTIONS_EACH ||
		(!known && chips.length >= MAX_REACTIONS_ON_POST)
	) {
		return "full";
	}
	return post.authorId !== userId &&
		(await blocksBetween(userId, post.authorId)).any
		? "blocked"
		: null;
}

/**
 * Adds the person's reaction or takes it back. The input names the state they
 * want, so sending it twice changes nothing. A reaction can always be taken
 * back while the author has them on.
 */
export async function setReaction(
	userId: string,
	postId: string,
	{ emoji, on }: ReactionInput
): Promise<ReactionResult> {
	const post = await readablePost(postId, userId);
	if (!post) {
		return { state: "not_found" };
	}
	if (!(await takesReactions(post))) {
		return { state: "off" };
	}
	const { CommunityPost } = await import("@updatenight/db");
	const mine = { by: userId, emoji };
	const has = Boolean(
		post.reactions?.some((one) => one.by === userId && one.emoji === emoji)
	);
	let added = false;
	if (on && !has) {
		const refusal = await refusalOf(post, userId, emoji);
		if (refusal) {
			return { state: refusal };
		}
		// Of two taps at once only one finds the reaction missing.
		const { matchedCount } = await CommunityPost.updateOne(
			{ ...openPost(postId), reactions: { $not: { $elemMatch: mine } } },
			{ $push: { reactions: { ...mine, at: new Date() } } },
			QUIETLY
		);
		added = matchedCount > 0;
	} else if (!on && has) {
		await CommunityPost.updateOne(
			openPost(postId),
			{ $pull: { reactions: mine } },
			QUIETLY
		);
	}
	if (on !== has) {
		forgetLiveCounts(`post:${postId}`);
	}
	const now = await readablePost(postId, userId);
	if (!now) {
		return { state: "not_found" };
	}
	return {
		...(added && {
			added: {
				authorId: post.authorId,
				isReply: post.type === "reply",
				text: post.body,
			},
		}),
		reactions: reactionSummary(now.reactions, userId),
		state: "saved",
	};
}

/**
 * Turns the reactions of the person's own post or article on or off, now that
 * it is out. Off hides them and keeps them. Null when the post is not theirs,
 * is gone or is a reply. The answer has the reactions that are shown again.
 */
export async function setAllowReactions(
	userId: string,
	postId: string,
	allow: boolean
): Promise<AllowReactionsAnswer | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { ArticleDraft, CommunityPost } = await import("@updatenight/db");
	const mine = {
		...openPost(postId),
		authorId: userId,
		type: { $ne: "reply" },
	};
	const { matchedCount } = await CommunityPost.updateOne(
		mine,
		{ $set: { allowReactions: allow } },
		QUIETLY
	);
	if (matchedCount === 0) {
		return null;
	}
	forgetLiveCounts(`post:${postId}`);
	// Changes to the article that are not out yet would turn it back.
	await ArticleDraft.updateOne(
		{ articleId: postId, userId },
		{ $set: { allowReactions: allow } }
	);
	if (!allow) {
		return { allow };
	}
	const post = await CommunityPost.findOne(mine)
		.select("reactions")
		.lean<Pick<CommunityPostRecord, "reactions"> | null>();
	return { allow, reactions: reactionSummary(post?.reactions, userId) };
}

/** Who reacted, for whoever may open the post. Null while they are off. */
export async function whoReacted(
	postId: string,
	viewerId?: string
): Promise<ReactionPeople[] | null> {
	const post = await readablePost(postId, viewerId);
	if (!(post && (await takesReactions(post)))) {
		return null;
	}
	const byEmoji = new Map<string, string[]>();
	// The last one to react stands first.
	for (const { by, emoji } of [...(post.reactions ?? [])].reverse()) {
		byEmoji.set(emoji, [...(byEmoji.get(emoji) ?? []), by]);
	}
	const people = await loadPeople([
		...new Set([...byEmoji.values()].flatMap((ids) => ids.slice(0, MAX_NAMED))),
	]);
	return reactionSummary(post.reactions).map(({ count, emoji }) => {
		const named = (byEmoji.get(emoji) ?? [])
			.slice(0, MAX_NAMED)
			.flatMap((id): ReactionPerson[] => {
				const person = people.get(id);
				return person?.handle ? [{ ...person, handle: person.handle }] : [];
			});
		return { count, emoji, others: count - named.length, people: named };
	});
}
