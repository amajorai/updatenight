import {
	type FollowListItem,
	type FollowState,
	type FollowTargetKind,
	type FollowTopicKind,
	type FollowTopicRef,
	isFollowTopicKind,
} from "@updatenight/types";
import type { AlertTypeChoice } from "@updatenight/types/alerts";
import { categoryFromSlug } from "@updatenight/types/landings";
import { canonicalTag, toTag } from "@updatenight/types/tags";
import { alertsOn } from "./alerts/config.ts";
import { saveTypeChoice, type TypesField } from "./alerts/type-store.ts";
import { connectedDb } from "./connected-db.ts";
import type { FollowTarget } from "./follows.ts";

/**
 * The topics among the follows: tags and categories. They are follows like
 * any other (follows.ts). A tag is kept in its one form and a category by its
 * slug, so the target id is the key itself. Nobody owns a topic.
 */

/** A followed target as it is stored. */
export interface StoredFollow {
	createdAt: Date;
	dailySince?: Date | null;
	targetId: string;
	targetKind: FollowTargetKind;
}

const TOPIC_KEY_MAX = 200;

/** Any spelling of a tag or a slug; the target itself is looked up later. */
export function isTopicKey(key: string): boolean {
	return key.length <= TOPIC_KEY_MAX && toTag(key) !== "";
}

/** The topic of a kind and a key in any spelling; null when it is none. */
export function topicOf(
	kind: FollowTopicKind,
	key: string
): FollowTopicRef | null {
	if (kind === "category") {
		const category = categoryFromSlug(key);
		return category ? { key: category.slug, kind, name: category.name } : null;
	}
	const tag = canonicalTag(key);
	return tag ? { key: tag, kind, name: `#${tag}` } : null;
}

/** The topics of a list of follows, in its order. */
export function topicsOf(
	follows: readonly Pick<StoredFollow, "targetId" | "targetKind">[]
): FollowTopicRef[] {
	return follows.flatMap(({ targetId, targetKind }) => {
		const topic = isFollowTopicKind(targetKind)
			? topicOf(targetKind, targetId)
			: null;
		return topic ? [topic] : [];
	});
}

/**
 * A tag can be followed while something published carries it. One that
 * somebody follows already stays, so it can always be unfollowed.
 */
async function tagExists(tag: string): Promise<boolean> {
	const { Entry, Follow, News } = await connectedDb();
	return Boolean(
		(await Entry.exists({ status: "published", tags: tag })) ||
			(await News.exists({ status: "published", topics: tag })) ||
			(await Follow.exists({ targetId: tag, targetKind: "tag" }))
	);
}

/** The topic as something to follow; null when there is none. */
export async function findTopicTarget(
	kind: FollowTopicKind,
	key: string
): Promise<FollowTarget | null> {
	const topic = topicOf(kind, key);
	if (!topic || (kind === "tag" && !(await tagExists(topic.key)))) {
		return null;
	}
	return {
		brandId: null,
		key: topic.key,
		kind,
		name: topic.name,
		orgId: null,
		ownerUserId: null,
		targetId: topic.key,
	};
}

/** The topics of a person's follows, as the rows of their Following list. */
export function topicItems(follows: readonly StoredFollow[]): FollowListItem[] {
	return follows.flatMap((follow) =>
		topicsOf([follow]).map((topic) => ({
			...topic,
			since: new Date(follow.createdAt).toISOString(),
			summary: "",
		}))
	);
}

/**
 * Whether the follower gets a daily summary of the topic. Undefined, so left
 * out of the answer, without a follow or while the server sends no alerts.
 */
export async function topicDaily(
	target: FollowTarget,
	userId: string
): Promise<FollowState["daily"]> {
	if (!alertsOn()) {
		return;
	}
	const { Follow } = await connectedDb();
	const follow = (await Follow.findOne({
		followerId: userId,
		targetId: target.targetId,
		targetKind: target.kind,
	})
		.select("dailySince")
		.lean()) as Pick<StoredFollow, "dailySince"> | null;
	return follow ? Boolean(follow.dailySince) : undefined;
}

/**
 * The topics a person gets daily summaries of, as "kind:key". Null while the
 * server sends no alerts.
 */
export async function dailyTopics(userId: string): Promise<Set<string> | null> {
	if (!alertsOn()) {
		return null;
	}
	const { Follow } = await connectedDb();
	const rows = (await Follow.find({
		dailySince: { $exists: true },
		followerId: userId,
	})
		.select("targetKind targetId")
		.lean()) as unknown as StoredFollow[];
	return new Set(rows.map((row) => `${row.targetKind}:${row.targetId}`));
}

const SUMMARY_ON: Partial<AlertTypeChoice> = { topic: true };
const TYPE_FIELDS: TypesField[] = ["phoneTypes", "pushTypes", "telegramTypes"];

/**
 * Turns the daily summary of a followed topic on or off. False when the
 * person does not follow it. A member who picked their alerts before there
 * were summaries has them off in that list, so turning one on adds them.
 */
export async function setTopicDaily(
	target: FollowTarget,
	userId: string,
	on: boolean,
	now: Date = new Date()
): Promise<boolean> {
	const { Follow } = await connectedDb();
	const follow = {
		followerId: userId,
		targetId: target.targetId,
		targetKind: target.kind,
	};
	if (!(await Follow.exists(follow))) {
		return false;
	}
	if (!on) {
		await Follow.updateOne(follow, { $unset: { dailySince: 1 } });
		return true;
	}
	await Follow.updateOne(
		{ ...follow, dailySince: { $exists: false } },
		{ $set: { dailySince: now } }
	);
	await Promise.all(
		TYPE_FIELDS.map((field) => saveTypeChoice(userId, field, SUMMARY_ON))
	);
	return true;
}
