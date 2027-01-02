import {
	LIKE_EMOJI,
	MAX_REACTIONS_EACH,
	MAX_REACTIONS_ON_POST,
	type PostReaction,
	type PostReactionsAnswer,
	type ReactionCount,
} from "@updatenight/types";
import { apiPost } from "./api";

/** Asks for the picture form of a sign; the heart comes with and without. */
const PICTURE_FORM = /\uFE0F/g;
const HEART = LIKE_EMOJI.replace(PICTURE_FORM, "");

/** The heart of the picker is the like, never a reaction. */
export function isLikeEmoji(emoji: string): boolean {
	return emoji.replace(PICTURE_FORM, "") === HEART;
}

/** The reactions once the viewer has `emoji` (`on`) or no longer has it. */
export function withReaction(
	reactions: readonly PostReaction[],
	emoji: string,
	on: boolean
): PostReaction[] {
	const known = reactions.find((one) => one.emoji === emoji);
	if (!known) {
		return on
			? [...reactions, { count: 1, emoji, mine: true }]
			: [...reactions];
	}
	if (known.mine === on) {
		return [...reactions];
	}
	const count = known.count + (on ? 1 : -1);
	return count > 0
		? reactions.map((one) => (one === known ? { count, emoji, mine: on } : one))
		: reactions.filter((one) => one !== known);
}

/** The newest counts, with the viewer's own still marked. */
export function withLiveCounts(
	reactions: PostReaction[],
	counts: readonly ReactionCount[] | null | undefined
): PostReaction[] {
	if (!counts) {
		return reactions;
	}
	const mine = new Set(
		reactions.filter((one) => one.mine).map(({ emoji }) => emoji)
	);
	return counts.map((one) => ({ ...one, mine: mine.has(one.emoji) }));
}

/** Why the viewer cannot add `emoji` now, or null when they can. */
export function whyNoRoom(
	reactions: readonly PostReaction[],
	emoji: string
): string | null {
	const known = reactions.some((one) => one.emoji === emoji);
	if (!known && reactions.length >= MAX_REACTIONS_ON_POST) {
		return "This post has no room for another reaction.";
	}
	const mine = reactions.filter((one) => one.mine);
	return mine.length >= MAX_REACTIONS_EACH
		? `You can add up to ${MAX_REACTIONS_EACH} reactions to a post.`
		: null;
}

/** The reactions on their way, by post: what is saved, and what is wanted. */
const onTheWay = new Map<
	string,
	{ saved: PostReaction[]; wishes: Map<string, boolean> }
>();

export interface ReactionPress {
	/** The reactions before the press. */
	before: PostReaction[];
	emoji: string;
	/** What the person wants, so sending it twice does no harm. */
	on: boolean;
	postId: string;
	/** Gets what the server holds, with the presses that still wait. */
	show: (reactions: PostReaction[]) => void;
}

async function sendNext(postId: string, show: ReactionPress["show"]) {
	const post = onTheWay.get(postId);
	const [wish] = post?.wishes ?? [];
	if (!(post && wish)) {
		return;
	}
	const [emoji, on] = wish;
	const { reactions } = await apiPost<PostReactionsAnswer>(
		`/api/community/feed/${postId}/reactions`,
		{ emoji, on }
	);
	post.saved = reactions;
	// Pressed again meanwhile: the last press is still to be sent.
	if (post.wishes.get(emoji) === on) {
		post.wishes.delete(emoji);
	}
	let shown = reactions;
	for (const [waiting, wanted] of post.wishes) {
		shown = withReaction(shown, waiting, wanted);
	}
	show(shown);
	await sendNext(postId, show);
}

/**
 * Saves a press of a reaction, one request at a time for each post: presses
 * while one is on its way wait, and of each emoji only the last one is sent.
 * When a request fails, what the server holds is shown again and the error is
 * thrown to whoever pressed first.
 */
export async function sendReaction({
	before,
	emoji,
	on,
	postId,
	show,
}: ReactionPress): Promise<void> {
	const open = onTheWay.get(postId);
	if (open) {
		open.wishes.set(emoji, on);
		return;
	}
	const post = { saved: before, wishes: new Map([[emoji, on]]) };
	onTheWay.set(postId, post);
	try {
		await sendNext(postId, show);
	} catch (error) {
		show(post.saved);
		throw error;
	} finally {
		onTheWay.delete(postId);
	}
}
