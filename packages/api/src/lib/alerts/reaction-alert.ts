import { publicProfileOf } from "../../routes/community-visibility.ts";
import { plainPostText } from "../social-links/text.ts";
import { alertsOn, availableAlertTypes } from "./config.ts";
import { deliverAlert } from "./deliver.ts";
import { buildAlert } from "./messages.ts";

/** One alert per person and post a day, however often they react. */
const REPEAT_MS = 24 * 60 * 60 * 1000;

/**
 * Notes on the post that its author hears about this person now. False when
 * they already did in the last day. The note is on the post, so it also holds
 * after a restart and with more than one server.
 */
async function firstToday(
	postId: string,
	by: string,
	now: Date
): Promise<boolean> {
	const { CommunityPost } = await import("@updatenight/db");
	const quietly = { timestamps: false };
	const dayAgo = new Date(now.getTime() - REPEAT_MS);
	await CommunityPost.updateOne(
		{ _id: postId },
		{ $pull: { reactionAlerts: { at: { $lte: dayAgo }, by } } },
		quietly
	);
	const { matchedCount } = await CommunityPost.updateOne(
		{ _id: postId, reactionAlerts: { $not: { $elemMatch: { by } } } },
		{ $push: { reactionAlerts: { at: now, by } } },
		quietly
	);
	return matchedCount > 0;
}

/** Someone reacted to a member's post, article or reply. */
export async function alertReaction(input: {
	actorId: string;
	emoji: string;
	isReply: boolean;
	ownerId: string;
	postId: string;
	text: string;
}): Promise<void> {
	const { actorId, emoji, isReply, ownerId, postId } = input;
	if (
		ownerId === actorId ||
		!(alertsOn() && availableAlertTypes().includes("reaction")) ||
		!(await firstToday(postId, actorId, new Date()))
	) {
		return;
	}
	const profile = await publicProfileOf(actorId);
	await deliverAlert(
		ownerId,
		buildAlert({
			actorName: profile?.displayName ?? "Someone",
			emoji,
			on: isReply ? "reply" : "post",
			postId,
			text: plainPostText(input.text),
			type: "reaction",
		})
	);
}
