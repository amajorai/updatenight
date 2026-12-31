import { serverStop } from "@updatenight/config/server-stop";
import type { CommunityPostRecord } from "@updatenight/db";
import { isPrivateTo } from "../community-reply-groups.ts";
import { connectedDb } from "../connected-db.ts";
import { postCheckConfig } from "../post-check/config.ts";
import { plainPostText } from "../social-links/text.ts";
import { alertNewPost, alertReply, fireAlert } from "./events.ts";

/**
 * While the automatic check of new posts is on, the alerts about a new post
 * wait until the check has read it, so none leads to a post that is held.
 * That they wait is stored on the post itself: a restart loses none of them.
 */

/** The longest wait, also when the model does not answer: then they go out. */
export const LONGEST_WAIT_MS = 5 * 60 * 1000;
export const WAITING_ALERTS_TICK_MS = 10 * 1000;
/** Most waiting posts looked at in one turn, the longest wait first. */
const POSTS_PER_TURN = 500;

export interface AlertedPost {
	actorId: string;
	actorName: string;
	postId: string;
	text: string;
}

type WaitingPost = Pick<
	CommunityPostRecord,
	| "_id"
	| "alertsWaitSince"
	| "authorId"
	| "authorName"
	| "body"
	| "deletedAt"
	| "ownerPublic"
	| "replyToId"
	| "status"
	| "type"
>;

/** The field a new post starts with: set only while the check is on. */
export function alertsWait(): { alertsWaitSince?: Date } {
	return postCheckConfig() ? { alertsWaitSince: new Date() } : {};
}

/** Alerts about a new post: a reply its parent's author, others the followers. */
export function alertAboutPost(
	alert: AlertedPost,
	reply: { parentAuthorId: string | null } | null
): void {
	fireAlert(
		reply
			? alertReply({ ...alert, parentAuthorId: reply.parentAuthorId })
			: alertNewPost(alert)
	);
}

/** Who wrote the post this reply answers; null for any other post. */
async function answeredBy(post: Pick<WaitingPost, "replyToId" | "type">) {
	if (post.type !== "reply") {
		return null;
	}
	if (!post.replyToId) {
		return { parentAuthorId: null };
	}
	const { CommunityPost } = await import("@updatenight/db");
	const parent = await CommunityPost.findById(post.replyToId)
		.select("authorId")
		.lean<Pick<CommunityPostRecord, "authorId"> | null>();
	return { parentAuthorId: parent?.authorId ?? null };
}

/** Those of the posts that the check has read, whatever it made of them. */
async function readByTheCheck(postIds: string[]): Promise<Set<string>> {
	const { PostCheck } = await import("@updatenight/db");
	const checks = await PostCheck.find({
		postId: { $in: postIds },
		result: { $in: ["held", "ok"] },
	})
		.select("postId")
		.lean<{ postId: string }[]>();
	return new Set(checks.map(({ postId }) => postId));
}

/**
 * Sends the alerts that waited long enough and drops those of a post that is
 * held or deleted, or whose author went private meanwhile. Each post is taken
 * with one atomic update that also reads whether it still shows, so two
 * servers never send an alert twice. What the alert needs is read before that,
 * so a failed read costs no alert: the post keeps waiting for the next turn.
 * Answers how many posts it alerted about.
 */
export async function sendWaitingAlerts(
	now: Date = new Date(),
	checkIsOn: boolean = postCheckConfig() !== null,
	stopping: () => boolean = serverStop.stopping
): Promise<number> {
	const { CommunityPost } = await import("@updatenight/db");
	const waiting = await CommunityPost.find({ alertsWaitSince: { $lte: now } })
		.sort({ alertsWaitSince: 1 })
		.limit(POSTS_PER_TURN)
		.select("alertsWaitSince replyToId type")
		.lean<
			Pick<WaitingPost, "_id" | "alertsWaitSince" | "replyToId" | "type">[]
		>();
	if (waiting.length === 0) {
		return 0;
	}
	const read = await readByTheCheck(waiting.map(({ _id }) => _id.toString()));
	const longAgo = now.getTime() - LONGEST_WAIT_MS;
	const ready = waiting.filter(
		({ _id, alertsWaitSince }) =>
			!checkIsOn ||
			read.has(_id.toString()) ||
			(alertsWaitSince?.getTime() ?? 0) <= longAgo
	);
	let sent = 0;
	for (const post of ready) {
		if (stopping()) {
			// The posts still wait, so the next server alerts about them.
			break;
		}
		try {
			sent += (await sendAlertOf(post, now)) ? 1 : 0;
		} catch (error) {
			// The posts after it do not wait for this one.
			logFailure(error);
		}
	}
	return sent;
}

/** Takes one waiting post and alerts about it; false when it no longer shows. */
async function sendAlertOf(
	waiting: Pick<WaitingPost, "_id" | "replyToId" | "type">,
	now: Date
): Promise<boolean> {
	const { CommunityPost } = await import("@updatenight/db");
	const reply = await answeredBy(waiting);
	// Without a new `updatedAt`: the post itself did not change.
	const post = await CommunityPost.findOneAndUpdate(
		{ _id: waiting._id, alertsWaitSince: { $lte: now } },
		{ $unset: { alertsWaitSince: 1 } },
		{ timestamps: false }
	).lean<WaitingPost | null>();
	if (
		!post ||
		post.status !== "published" ||
		post.deletedAt ||
		isPrivateTo(post)
	) {
		return false;
	}
	alertAboutPost(
		{
			actorId: post.authorId,
			actorName: post.authorName,
			postId: post._id.toString(),
			text: plainPostText(post.body),
		},
		reply
	);
	return true;
}

function logFailure(error: unknown): void {
	const name = error instanceof Error ? error.name : "error";
	console.error(`[alerts] waiting alerts failed: ${name}`);
}

/**
 * Looks for waiting alerts every few seconds, also while the check is off:
 * it may have been on until the last restart.
 */
export function startWaitingAlerts(): void {
	let busy = false;
	const turn = async () => {
		if (busy || serverStop.stopping()) {
			return;
		}
		busy = true;
		try {
			await connectedDb();
			await serverStop.hold("waiting alerts", () => sendWaitingAlerts());
		} catch (error) {
			logFailure(error);
		} finally {
			busy = false;
		}
	};
	const timer = setInterval(turn, WAITING_ALERTS_TICK_MS);
	timer.unref?.();
	turn();
}
