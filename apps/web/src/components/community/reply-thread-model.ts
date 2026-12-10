import type { CommunityComment } from "@updatenight/types";

/** A reply as the thread draws it: one still on its way is marked. */
export type ThreadReply = CommunityComment & { pending?: boolean };

/** A reply to the post and the answers to it, oldest first. */
export interface ReplyGroup {
	answers: ThreadReply[];
	root: ThreadReply;
}

/**
 * The replies grouped by thread, as Instagram draws them: each reply to the
 * post, then the answers to it. An answer whose first reply is not loaded
 * stands on its own, so nothing is ever hidden.
 */
export function groupThreads(replies: readonly ThreadReply[]): ReplyGroup[] {
	const groups = new Map<string, ReplyGroup>();
	const ordered: ReplyGroup[] = [];
	for (const reply of replies) {
		const thread = reply.parentId ? groups.get(reply.parentId) : undefined;
		if (thread) {
			thread.answers.push(reply);
			continue;
		}
		const group = { answers: [], root: reply };
		groups.set(reply.id, group);
		ordered.push(group);
	}
	return ordered;
}

/**
 * The thread an answer to this reply joins. Threads are one level deep: an
 * answer to an answer joins the first reply's thread, as the API files it.
 */
export function threadOf(reply: Pick<CommunityComment, "id" | "parentId">) {
	return reply.parentId ?? reply.id;
}

/** "View 1 reply", "View 3 more replies": the button that opens a thread. */
export function viewRepliesLabel(count: number, shown = 0): string {
	const left = count - shown;
	const noun = left === 1 ? "reply" : "replies";
	return shown > 0 ? `View ${left} more ${noun}` : `View ${left} ${noun}`;
}

const LEADING_MENTION = /^@[a-z0-9_-]+\s+/i;

/**
 * The draft with "@handle " in front, as Threads and Instagram fill the box
 * when you answer someone. A mention left there by an earlier answer goes.
 */
export function withMention(draft: string, handle: string): string {
	const prefix = `@${handle} `;
	if (draft.startsWith(prefix)) {
		return draft;
	}
	return prefix + draft.replace(LEADING_MENTION, "");
}

/** The draft without the "@handle " that answering put in front. */
export function withoutMention(draft: string, handle: string): string {
	const prefix = `@${handle} `;
	return draft.startsWith(prefix) ? draft.slice(prefix.length) : draft;
}

export type BodyPart =
	| { kind: "text"; text: string }
	| { handle: string; kind: "mention"; text: string };

// A handle as profiles allow it: 3 to 24 letters, digits, "-" or "_", not
// starting or ending with "-" or "_". Not inside an email address.
const MENTION = /(?<![\w@.])@([a-z0-9][a-z0-9_-]{1,22}[a-z0-9])(?![\w-])/gi;

/**
 * The words of a reply, with each "@handle" of someone in the thread marked
 * so it can link to their page. Other "@" words stay text: a link to a page
 * that may not exist is worse than none.
 */
export function mentionParts(
	body: string,
	known: ReadonlySet<string>
): BodyPart[] {
	const parts: BodyPart[] = [];
	let from = 0;
	for (const match of body.matchAll(MENTION)) {
		const handle = match[1]?.toLowerCase() ?? "";
		if (!known.has(handle)) {
			continue;
		}
		if (match.index > from) {
			parts.push({ kind: "text", text: body.slice(from, match.index) });
		}
		parts.push({ handle, kind: "mention", text: match[0] });
		from = match.index + match[0].length;
	}
	if (from < body.length) {
		parts.push({ kind: "text", text: body.slice(from) });
	}
	return parts;
}

// --- The bottom sheet -------------------------------------------------------

export type SheetSnap = "full" | "half";

/** The two heights the sheet rests at, for a visible screen this tall. */
export function sheetHeights(
	viewportHeight: number
): Record<SheetSnap, number> {
	// A 40px strip of the page stays in sight above it, as on titan.tf.
	const full = Math.max(0, Math.round(viewportHeight - 40));
	return { full, half: Math.min(full, Math.round(viewportHeight * 0.6)) };
}

/** The sheet's height while a finger drags it; past full it gives way slowly. */
export function dragHeight(start: number, dy: number, full: number): number {
	const height = start - dy;
	if (height > full) {
		return full + (height - full) * 0.2;
	}
	return Math.max(0, height);
}

/** How far ahead, in ms, a flick carries the sheet. */
const FLICK_MS = 180;

/**
 * Where the sheet goes when the finger lifts: to the nearer rest, counting
 * how fast it moved, or away when it ends well below half.
 * `velocity` is in px per ms, positive downwards.
 */
export function settleSheet({
	full,
	half,
	height,
	velocity,
}: {
	full: number;
	half: number;
	height: number;
	velocity: number;
}): SheetSnap | "closed" {
	const projected = height - velocity * FLICK_MS;
	if (projected < half * 0.6) {
		return "closed";
	}
	return Math.abs(projected - half) <= Math.abs(projected - full)
		? "half"
		: "full";
}

// --- Gestures on a reply and a post ----------------------------------------

/** How far a reply slides right before letting go answers it. */
export const SWIPE_REPLY = 56;
const SWIPE_MAX = 80;

/** How far the reply follows a finger that slides it right. */
export function swipeOffset(dx: number): number {
	if (dx <= 0) {
		return 0;
	}
	if (dx <= SWIPE_MAX) {
		return dx;
	}
	return SWIPE_MAX + (dx - SWIPE_MAX) * 0.15;
}

interface Tap {
	time: number;
	x: number;
	y: number;
}

/** Two taps this close in time and place are a double tap. */
export function isDoubleTap(first: Tap | null, second: Tap): boolean {
	if (!first) {
		return false;
	}
	return (
		second.time - first.time <= 300 &&
		Math.hypot(second.x - first.x, second.y - first.y) <= 32
	);
}
