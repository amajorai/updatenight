import { serverStop } from "@updatenight/config/server-stop";
import type { ArchiveKind } from "@updatenight/types/newsletter";
import { publicProfileOf } from "../../routes/community-visibility.ts";
import { alertsOn, availableAlertTypes } from "./config.ts";
import { deliverAlert, outcomeOf } from "./deliver.ts";
import { digestAudience, unalertedDigests } from "./digest-audience.ts";
import { mailFollow, mailReply, mailsAlerts } from "./email.ts";
import { type AlertMessage, buildAlert } from "./messages.ts";
import { membersWithAlerts } from "./store.ts";

/**
 * The moments that make an alert. Each one returns at once while every
 * channel is off, so a server without the keys does no extra work, and
 * none of them ever throws into the action that called it. A reply and a new
 * follower are also mailed (email.ts), with or without Telegram and push.
 */

/** How many members one post alerts at most. */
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
		reached += results.filter((result) => outcomeOf(result) === "sent").length;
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
	const ownerId = input.parentAuthorId;
	const onChannels = enabled("reply");
	if (!(ownerId && (onChannels || mailsAlerts()))) {
		return;
	}
	if (ownerId === input.actorId) {
		return;
	}
	const message = buildAlert({
		actorName: input.actorName,
		postId: input.postId,
		text: input.text,
		type: "reply",
	});
	await Promise.all([
		onChannels ? deliverAlert(ownerId, message) : null,
		mailReply({
			actorName: input.actorName,
			ownerId,
			postId: input.postId,
			text: input.text,
		}),
	]);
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
	const onChannels = enabled("follow");
	if (!(onChannels || mailsAlerts())) {
		return;
	}
	if (input.followerId === input.ownerUserId) {
		return;
	}
	const key = `${input.followerId}:${input.ownerUserId}`;
	if (!firstInWindow(recentFollows, key, Date.now(), FOLLOW_REPEAT_MS)) {
		return;
	}
	try {
		const profile = await publicProfileOf(input.followerId);
		const actorHandle = profile?.handle ?? null;
		const actorName = profile?.displayName ?? "Someone";
		const message = buildAlert({
			actorHandle,
			actorName,
			ownHandle: input.ownHandle,
			type: "follow",
		});
		await Promise.all([
			onChannels ? deliverAlert(input.ownerUserId, message) : null,
			mailFollow({
				actorHandle,
				actorHeadline: profile?.headline ?? null,
				actorId: input.followerId,
				actorName,
				ownerId: input.ownerUserId,
				ownHandle: input.ownHandle,
			}),
		]);
	} catch (error) {
		logFailure("follow alert", error);
	}
}

/** Runs an alert without making the caller wait for it. */
export function fireAlert(work: Promise<void>): void {
	serverStop
		.hold("alert", () => work)
		.catch((error: unknown) => logFailure("alert", error));
}

/**
 * How long a server holds an issue without a new batch. Shorter than the
 * time between two looks, so the next look goes on after a stop.
 */
const DIGEST_LOCK_MS = 4 * 60 * 1000;

type Clock = () => Date;

interface DigestIssue {
	_id: unknown;
	alertsDoneUpTo?: string;
	content?: { subject?: string };
	kind: ArchiveKind;
	slug: string;
}

function digestLock(clock: Clock): Date {
	return new Date(clock().getTime() + DIGEST_LOCK_MS);
}

/**
 * Alerts the members that were not told about this issue yet. Each batch is
 * noted on the issue before it goes out: nobody is told twice, and a restart
 * costs at most the batch that was going out. When the server stops, the
 * issue is let go between two batches and the next server goes on at once.
 */
async function alertDigest(
	issue: DigestIssue,
	firstLock: Date,
	clock: Clock,
	stopping: () => boolean
): Promise<void> {
	const { NewsletterIssue } = await import("@updatenight/db");
	const doneUpTo = issue.alertsDoneUpTo ?? "";
	const waiting = (await membersWithAlerts())
		.filter((userId) => userId > doneUpTo)
		.sort();
	const members = await digestAudience(issue.kind, waiting, clock());
	const message = buildAlert({
		slug: issue.slug,
		subject: issue.content?.subject ?? "",
		type: "digest",
	});
	let lock = firstLock;
	for (let start = 0; start < members.length; start += FAN_OUT_BATCH) {
		if (stopping()) {
			await NewsletterIssue.updateOne(
				{ _id: issue._id, alertsLockUntil: lock },
				{ $unset: { alertsLockUntil: 1 } }
			);
			return;
		}
		const batch = members.slice(start, start + FAN_OUT_BATCH);
		const nextLock = digestLock(clock);
		const { matchedCount } = await NewsletterIssue.updateOne(
			{ _id: issue._id, alertsLockUntil: lock },
			{ $set: { alertsDoneUpTo: batch.at(-1), alertsLockUntil: nextLock } }
		);
		if (matchedCount === 0) {
			// Another server took the issue over.
			return;
		}
		lock = nextLock;
		await Promise.all(batch.map((userId) => deliverAlert(userId, message)));
	}
	await NewsletterIssue.updateOne(
		{ _id: issue._id, alertsLockUntil: lock },
		{
			$set: { alertsSentAt: clock() },
			$unset: { alertsDoneUpTo: 1, alertsLockUntil: 1 },
		}
	);
}

/**
 * Alerts the members with a channel about issues sent in the last day that
 * not everybody was told about yet, each issue to the members who can open it
 * (digest-audience.ts). Each issue is taken with one atomic update, so two
 * servers never alert it twice. Answers how many it took.
 */
export async function alertNewDigests(
	clock: Clock = () => new Date(),
	stopping: () => boolean = serverStop.stopping
): Promise<number> {
	if (!enabled("digest")) {
		return 0;
	}
	const { NewsletterIssue } = await import("@updatenight/db");
	let taken = 0;
	while (!stopping()) {
		const now = clock();
		const lock = digestLock(clock);
		const issue = (await NewsletterIssue.findOneAndUpdate(
			{
				...unalertedDigests(now),
				$or: [
					{ alertsLockUntil: { $exists: false } },
					{ alertsLockUntil: { $lte: now } },
				],
			},
			{ $set: { alertsLockUntil: lock } },
			{ sort: { sentAt: 1 } }
		)
			.select("alertsDoneUpTo kind slug content.subject")
			.lean()) as DigestIssue | null;
		if (!issue) {
			return taken;
		}
		taken += 1;
		await alertDigest(issue, lock, clock, stopping);
	}
	return taken;
}
