import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { isObjectId } from "@updatenight/db/object-id";
import type { InsightSource } from "@updatenight/types/account-insights";
import { connectedDb } from "./connected-db.ts";
import { openPost } from "./content-views.ts";
import { countForDay, firstInsight } from "./insight-store.ts";
import { statsDayOf } from "./view-stats.ts";
import { hash, reserve } from "./write-budgets.ts";

/**
 * What Insights counts as it happens: where a visit of a post or profile
 * came from, opens of a profile, clicks on its website, and likes. The daily
 * counts name nobody. A profile open is kept like the view of a post
 * (ContentView, gone after 90 days), so the same person counts once.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** A visit counts once a day, so its key may go after two. */
const VISIT_KEY_MS = 2 * DAY_MS;
const LIKE_KEY_MS = 90 * DAY_MS;

export const VISITS_PER_HOUR = 120;
export const VISITS_PER_DAY = 20_000;

export type InsightVisit =
	| { id: string; kind: "post"; source: InsightSource }
	| { handle: string; kind: "link" }
	| { handle: string; kind: "profile"; source: InsightSource };

export interface InsightVisitor {
	/** Two letters, where the visitor is; null while not known. */
	country?: string | null;
	/** The hashed identity of the caller (publicWriteIdentity). */
	identity: string;
	userId?: string | null;
}

/** A budget of its own, so these visits never use up the one of views. */
async function admitVisit(identity: string, now: number) {
	const hour = Math.floor(now / HOUR_MS);
	const day = Math.floor(now / DAY_MS);
	await reserve(
		`insight:identity:${identity}:${hour}`,
		VISITS_PER_HOUR,
		new Date((hour + 2) * HOUR_MS)
	);
	await reserve(
		`insight:global:${day}`,
		VISITS_PER_DAY,
		new Date((day + 2) * DAY_MS)
	);
}

async function authorOf(postId: string): Promise<string | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost } = await connectedDb();
	const post = (await CommunityPost.findOne(openPost(postId))
		.select("authorId")
		.lean()) as { authorId?: string } | null;
	return post?.authorId ?? null;
}

async function publicProfile(handle: string) {
	const { BuilderProfile } = await connectedDb();
	return (await BuilderProfile.findOne({
		handle: handle.toLowerCase(),
		isPublic: true,
	})
		.select("userId websiteUrl")
		.lean()) as { _id: unknown; userId: string; websiteUrl?: string } | null;
}

/** Keeps the open of a profile, as an open of a post is kept. */
async function storeProfileView(
	profileId: unknown,
	{ country, identity, userId }: InsightVisitor,
	key: string
): Promise<boolean> {
	const { ContentView } = await connectedDb();
	try {
		await ContentView.create({
			country: country ?? null,
			dedupKey: hash(key),
			ipHash: identity,
			kind: "profile",
			targetId: profileId,
			userId: userId ?? null,
		});
		return true;
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}

/**
 * Counts one visit: once per visitor, day and page, never the owner's own
 * and never one of a profile that is not public. False when nothing counted.
 */
export async function recordInsightVisit(
	visit: InsightVisit,
	visitor: InsightVisitor,
	now = Date.now()
): Promise<boolean> {
	const today = statsDayOf(now);
	if (visit.kind === "post") {
		const authorId = await authorOf(visit.id);
		if (!authorId || authorId === visitor.userId) {
			return false;
		}
		await admitVisit(visitor.identity, now);
		const key = `insight-post:${visit.id.toLowerCase()}:${visitor.identity}:${today}`;
		if (!(await firstInsight(key, now, VISIT_KEY_MS))) {
			return false;
		}
		await countForDay(authorId, `sources.${visit.source}`, now);
		return true;
	}
	const profile = await publicProfile(visit.handle);
	if (!profile || profile.userId === visitor.userId) {
		return false;
	}
	if (visit.kind === "link" && !profile.websiteUrl) {
		return false;
	}
	await admitVisit(visitor.identity, now);
	const key = `insight-${visit.kind}:${profile.userId}:${visitor.identity}:${today}`;
	if (!(await firstInsight(key, now, VISIT_KEY_MS))) {
		return false;
	}
	if (visit.kind === "link") {
		await countForDay(profile.userId, "linkClicks", now);
		return true;
	}
	if (!(await storeProfileView(profile._id, visitor, key))) {
		return false;
	}
	await countForDay(profile.userId, `sources.${visit.source}`, now);
	return true;
}

/**
 * Counts a like for the author's day: once per person and post, however
 * often they like and unlike it, and never the author's own.
 */
export async function countPostLike(
	{ postId, userId }: { postId: string; userId: string },
	now = Date.now()
): Promise<boolean> {
	const authorId = await authorOf(postId);
	if (!authorId || authorId === userId) {
		return false;
	}
	const key = `insight-like:${postId.toLowerCase()}:user:${userId}`;
	if (!(await firstInsight(key, now, LIKE_KEY_MS))) {
		return false;
	}
	await countForDay(authorId, "likes", now);
	return true;
}

/** For a new like: counts in the background and never fails the like. */
export function noteFreshLike(like: { postId: string; userId: string }): void {
	countPostLike(like).catch((error) => {
		console.error("insights: a like was not counted", error);
	});
}
