import type {
	CommunityPost,
	ReplyAnswersPage,
	ThreadReply,
} from "@updatenight/types";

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

/** What the viewer deleted or reported here, by post id. */
export type GonePosts = ReadonlyMap<string, "deleted" | "unavailable">;

const NONE_GONE: GonePosts = new Map();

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
 * A direct reply as the server sent it, without the viewer's own answers it
 * counts but does not show: the group adds those itself. `sent` are the ones
 * the server had when it read the reply.
 */
export function groupWithoutSent(
	reply: ThreadReply,
	sent: CommunityPost[],
	gone: GonePosts
): ThreadReply {
	const mine = keptAnswers(sentInto(reply.post.id, reply.preview, sent), gone);
	if (mine.length === 0) {
		return reply;
	}
	return {
		...reply,
		moreReplies: Math.max(0, reply.moreReplies - mine.length),
	};
}

/**
 * The answers of a group without the ones the viewer deleted or reported
 * here, by the API's own rules (community-reply-groups.ts): a reported
 * answer goes with everything under it, and a deleted one keeps its place
 * only while something under it still shows. With `more` answers still to
 * open, a deleted one that was answered keeps its place too.
 */
export function keptAnswers(
	answers: CommunityPost[],
	gone: GonePosts,
	more = false
): CommunityPost[] {
	const reported = new Set<string>();
	const standing = answers.filter((post) => {
		const out =
			gone.get(post.id) === "unavailable" || reported.has(post.replyToId ?? "");
		if (out) {
			reported.add(post.id);
		}
		return !out;
	});
	const answered = new Set<string>();
	const kept: CommunityPost[] = [];
	for (const post of standing.toReversed()) {
		const deleted = Boolean(gone.get(post.id) ?? post.gone);
		const needed = answered.has(post.id) || (more && post.replyCount > 0);
		if (deleted && !needed) {
			continue;
		}
		kept.push(post);
		if (post.replyToId) {
			answered.add(post.replyToId);
		}
	}
	return kept.reverse();
}

/**
 * What a group shows: the page's first answers, the ones opened in place
 * (when open), then the viewer's own new answers. `total` is the group's
 * size as the server last counted it, without the viewer's new ones, and
 * `gone` is what the viewer deleted or reported since.
 */
export function shownGroup({
	extra,
	gone = NONE_GONE,
	open,
	reply,
	sent,
	total,
}: {
	extra: CommunityPost[];
	gone?: GonePosts;
	open: boolean;
	reply: ThreadReply;
	sent: CommunityPost[];
	total: number;
}): ShownGroup {
	const loaded = [...reply.preview, ...extra];
	const mine = sentInto(reply.post.id, loaded, sent);
	const unopened = Math.max(0, total - loaded.length);
	const kept = keptAnswers([...loaded, ...mine], gone, unopened > 0);
	const folded = new Set(open ? [] : extra.map((post) => post.id));
	const answers = kept.filter((post) => !folded.has(post.id));
	const left = unopened + kept.length - answers.length;
	return {
		answers,
		canHide: open && left === 0 && kept.length - mine.length > FIRST_ANSWERS,
		left,
	};
}

/**
 * Whether a direct reply still has a place in the list: not once the viewer
 * reported it, and once it is deleted only while its group shows something.
 */
export function replyShown(
	reply: ThreadReply,
	sent: CommunityPost[],
	gone: GonePosts
): boolean {
	const why = gone.get(reply.post.id) ?? reply.post.gone;
	if (!why) {
		return true;
	}
	if (why === "unavailable") {
		return false;
	}
	const { answers, left } = shownGroup({
		extra: [],
		gone,
		open: false,
		reply,
		sent,
		total: reply.preview.length + reply.moreReplies,
	});
	return answers.length > 0 || left > 0;
}

/** Where the next answers of a group start: after the ones it still has. */
export function answersOffset(
	loaded: CommunityPost[],
	gone: GonePosts
): number {
	return keptAnswers(loaded, gone).length;
}

/**
 * A group's size after more of it came: `next` is the server's answer and
 * `loaded` every answer the group holds with it. The server no longer counts
 * what the viewer deleted or reported, and does count what they sent.
 */
export function groupTotal({
	gone,
	loaded,
	next,
	replyId,
	sent,
}: {
	gone: GonePosts;
	loaded: CommunityPost[];
	next: ReplyAnswersPage;
	replyId: string;
	sent: CommunityPost[];
}): number {
	if (next.items.length < next.limit) {
		return loaded.length;
	}
	const dropped = loaded.length - keptAnswers(loaded, gone).length;
	const mine = keptAnswers(sentInto(replyId, loaded, sent), gone);
	return Math.max(loaded.length, next.total + dropped - mine.length);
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
