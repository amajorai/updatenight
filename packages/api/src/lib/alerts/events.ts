import { publicProfileOf } from "../../routes/community-visibility.ts";
import { alertsOn, availableAlertTypes } from "./config.ts";
import { deliverAlert } from "./deliver.ts";
import { type AlertMessage, buildAlert } from "./messages.ts";
import { membersWithAlerts } from "./store.ts";

/**
 * The moments that make an alert. Each one returns at once while both
 * channels are off, so a server without the keys does no extra work, and
 * none of them ever throws into the action that called it.
 */

/** How many members one post or digest alerts at most. */
const FAN_OUT_MAX = 2000;
const FAN_OUT_BATCH = 20;
/** One follow alert per follower and member a day, so a follow, unfollow, follow loop does not repeat it. */
const FOLLOW_REPEAT_MS = 24 * 60 * 60 * 1000;
const RECENT_MAX = 5000;
const recentFollows = new Map<string, number>();

function enabled(type: AlertMessage["type"]): boolean {
	return alertsOn() && availableAlertTypes().includes(type);
}

function logFailure(what: string, error: unknown): void {
	const name = error instanceof Error ? error.name : "error";
	console.error(`[alerts] ${what} failed: ${name}`);
}

async function deliverToMany(
	userIds: readonly string[],
	message: AlertMessage
): Promise<number> {
	const targets = userIds.slice(0, FAN_OUT_MAX);
	let reached = 0;
	for (let start = 0; start < targets.length; start += FAN_OUT_BATCH) {
		const batch = targets.slice(start, start + FAN_OUT_BATCH);
		const results = await Promise.all(
			batch.map((userId) => deliverAlert(userId, message))
		);
		reached += results.filter((r) => r.telegram || r.push > 0).length;
	}
	return reached;
}

/** Someone replied to a member's post. */
export async function alertReply(input: {
	actorId: string;
	actorName: string;
	parentAuthorId: string | null;
	postId: string;
	text: string;
}): Promise<void> {
	if (!(input.parentAuthorId && enabled("reply"))) {
		return;
	}
	if (input.parentAuthorId === input.actorId) {
		return;
	}
	const message = buildAlert({
		actorName: input.actorName,
		postId: input.postId,
		text: input.text,
		type: "reply",
	});
	await deliverAlert(input.parentAuthorId, message);
}

/** A member someone follows started a new thread. */
export async function alertNewPost(input: {
	actorId: string;
	actorName: string;
	postId: string;
	text: string;
}): Promise<void> {
	if (!enabled("following")) {
		return;
	}
	try {
		const { Follow } = await import("@updatenight/db");
		const [followers, withAlerts] = await Promise.all([
			Follow.distinct("followerId", {
				targetId: input.actorId,
				targetKind: "person",
			}),
			membersWithAlerts(),
		]);
		const reachable = new Set(withAlerts);
		const targets = followers
			.map(String)
			.filter((id) => id !== input.actorId && reachable.has(id));
		if (targets.length === 0) {
			return;
		}
		const message = buildAlert({
			actorName: input.actorName,
			postId: input.postId,
			text: input.text,
			type: "following",
		});
		await deliverToMany(targets, message);
	} catch (error) {
		logFailure("new post alert", error);
	}
}

/** Answers true the first time a key is seen within `windowMs`. */
export function firstInWindow(
	seen: Map<string, number>,
	key: string,
	now: number,
	windowMs: number
): boolean {
	const last = seen.get(key);
	if (last !== undefined && now - last < windowMs) {
		return false;
	}
	if (seen.size >= RECENT_MAX) {
		seen.clear();
	}
	seen.set(key, now);
	return true;
}

/** Someone followed a member's profile. */
export async function alertNewFollower(input: {
	followerId: string;
	ownHandle: string;
	ownerUserId: string;
}): Promise<void> {
	if (!enabled("follow") || input.followerId === input.ownerUserId) {
		return;
	}
	const key = `${input.followerId}:${input.ownerUserId}`;
	if (!firstInWindow(recentFollows, key, Date.now(), FOLLOW_REPEAT_MS)) {
		return;
	}
	try {
		const profile = await publicProfileOf(input.followerId);
		const message = buildAlert({
			actorHandle: profile?.handle ?? null,
			actorName: profile?.displayName ?? "Someone",
			ownHandle: input.ownHandle,
			type: "follow",
		});
		await deliverAlert(input.ownerUserId, message);
	} catch (error) {
		logFailure("follow alert", error);
	}
}

/** Runs an alert without making the caller wait for it. */
export function fireAlert(work: Promise<void>): void {
	work.catch((error: unknown) => logFailure("alert", error));
}

const DIGEST_LOOKBACK_MS = 24 * 60 * 60 * 1000;

/**
 * Alerts every member with a channel about issues sent in the last day that
 * no alert went out for yet. Each issue is claimed with one atomic update,
 * so two servers never alert it twice. Answers how many issues it took.
 */
export async function alertNewDigests(now: Date = new Date()): Promise<number> {
	if (!enabled("digest")) {
		return 0;
	}
	const { NewsletterIssue } = await import("@updatenight/db");
	let taken = 0;
	for (;;) {
		const issue = (await NewsletterIssue.findOneAndUpdate(
			{
				alertsSentAt: { $exists: false },
				sentAt: { $gte: new Date(now.getTime() - DIGEST_LOOKBACK_MS) },
				status: "sent",
			},
			{ $set: { alertsSentAt: now } },
			{ sort: { sentAt: 1 } }
		)
			.select("slug content.subject")
			.lean()) as { content?: { subject?: string }; slug: string } | null;
		if (!issue) {
			return taken;
		}
		taken += 1;
		const message = buildAlert({
			slug: issue.slug,
			subject: issue.content?.subject ?? "",
			type: "digest",
		});
		await deliverToMany(await membersWithAlerts(), message);
	}
}
