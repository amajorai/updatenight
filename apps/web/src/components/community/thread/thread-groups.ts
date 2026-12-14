import type { CommunityPost, ThreadReply } from "@updatenight/types";

/**
 * A direct reply's group, as the thread shows it: every answer under the
 * reply at any depth, one step in, oldest first. The first two come with
 * the page, more open in place, and an answer the viewer sends here joins
 * the end of the group.
 */

/** Answers "View more" opens at a time. */
export const ANSWERS_STEP = 10;

/** The answers a group shows before "View more". */
export const FIRST_ANSWERS = 2;

export interface ShownGroup {
	/** The answers on screen, in order. */
	answers: CommunityPost[];
	/** Every answer is open, so the group can fold again: "Hide replies". */
	canHide: boolean;
	/** Answers still folded: "View N more replies". */
	left: number;
}

/**
 * The answers the viewer sent into this group that it does not hold yet:
 * those answering the reply or anything already in the group, in the order
 * they were sent (so an answer to a sent answer follows it).
 */
export function sentInto(
	replyId: string,
	loaded: CommunityPost[],
	sent: CommunityPost[]
): CommunityPost[] {
	const known = new Set([replyId, ...loaded.map((post) => post.id)]);
	const out: CommunityPost[] = [];
	for (const post of sent) {
		if (known.has(post.id) || !(post.replyToId && known.has(post.replyToId))) {
			continue;
		}
		known.add(post.id);
		out.push(post);
	}
	return out;
}

/**
 * What a group shows: the page's first answers, the ones opened in place
 * (when open), then the viewer's own new answers. `total` is the group's
 * size as the server last counted it, without the viewer's new ones.
 */
export function shownGroup({
	extra,
	open,
	reply,
	sent,
	total,
}: {
	extra: CommunityPost[];
	open: boolean;
	reply: ThreadReply;
	sent: CommunityPost[];
	total: number;
}): ShownGroup {
	const loaded = [...reply.preview, ...extra];
	const mine = sentInto(reply.post.id, loaded, sent);
	const served = open ? loaded : reply.preview;
	const left = Math.max(0, total - served.length);
	return {
		answers: [...served, ...mine],
		canHide: open && left === 0 && loaded.length > FIRST_ANSWERS,
		left,
	};
}

/**
 * Who an answer answers, when it is not the reply at the head of its group:
 * the handle of that answer, for "Replying to @handle". Undefined for a
 * direct answer, or when the answered post is gone.
 */
export function replyingToOf(
	answer: CommunityPost,
	replyId: string,
	group: CommunityPost[]
): string | undefined {
	if (!answer.replyToId || answer.replyToId === replyId) {
		return;
	}
	const answered = group.find((post) => post.id === answer.replyToId);
	if (!answered || answered.gone) {
		return;
	}
	return answered.author.handle || undefined;
}

/**
 * The posts a new reply sits under, nearest first, as far as `byId` knows
 * them: each of them counts it.
 */
export function postsAbove(
	post: CommunityPost,
	byId: ReadonlyMap<string, CommunityPost>
): CommunityPost[] {
	const out: CommunityPost[] = [];
	const seen = new Set<string>();
	let nextId = post.replyToId ?? null;
	while (nextId && !seen.has(nextId)) {
		seen.add(nextId);
		const above = byId.get(nextId);
		if (!above) {
			break;
		}
		out.push(above);
		nextId = above.replyToId ?? null;
	}
	return out;
}
