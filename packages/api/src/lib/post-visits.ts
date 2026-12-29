import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { PostVisitKind } from "@updatenight/db/models/post-visit.model";
import { isObjectId } from "@updatenight/db/object-id";
import { connectedDb } from "./connected-db.ts";
import { openPost } from "./content-views.ts";
import { statsDayOf } from "./view-stats.ts";
import { admission, collections, hash } from "./write-budgets.ts";

/**
 * What a post brings its author: opens of their profile and new follows.
 * Who it was is only kept as a one-way key that expires, so the same person
 * is not counted twice; the counts themselves name nobody.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

interface PostOwner {
	authorHandle: string;
	authorId: string;
}

async function findOwner(postId: string): Promise<PostOwner | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost } = await connectedDb();
	return (await CommunityPost.findOne(openPost(postId))
		.select("authorHandle authorId")
		.lean()) as PostOwner | null;
}

/** Whether this key is new. It is forgotten after `keepMs`. */
async function firstTime(
	key: string,
	now: number,
	keepMs: number
): Promise<boolean> {
	const { connectMongo } = await import("@updatenight/db");
	await collections();
	const mongo = await connectMongo();
	try {
		const result = await mongo.connection
			.getClient()
			.db()
			.collection<{ _id: string; expiresAt: Date }>("public_view_uniqueness")
			.updateOne(
				{ _id: hash(key) },
				{ $setOnInsert: { expiresAt: new Date(now + keepMs) } },
				{ upsert: true }
			);
		return Boolean(result.upsertedCount);
	} catch (error) {
		// The same visit twice at once: the other one is counted.
		if (isDuplicateKeyError(error)) {
			return false;
		}
		throw error;
	}
}

async function count(postId: string, kind: PostVisitKind, now: number) {
	const { PostVisit } = await import("@updatenight/db/models/post-visit.model");
	const filter = {
		hour: new Date(Math.floor(now / HOUR_MS) * HOUR_MS),
		kind,
		postId,
	};
	const add = { $inc: { count: 1 } };
	try {
		await PostVisit.updateOne(filter, add, { upsert: true });
	} catch (error) {
		// Two first counts of an hour raced on the upsert; the row exists now.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		await PostVisit.updateOne(filter, add);
	}
}

/**
 * Counts one open of the author's profile from their post: once per viewer
 * per day, on the view budget. False for the author, for someone else's
 * profile and for a visit that is counted already.
 */
export async function recordProfileVisit(
	{
		handle,
		identity,
		postId,
		userId,
	}: {
		handle: string;
		identity: string;
		postId: string;
		userId?: string | null;
	},
	now = Date.now()
): Promise<boolean> {
	const post = await findOwner(postId);
	if (
		!post ||
		post.authorId === userId ||
		post.authorHandle.toLowerCase() !== handle.toLowerCase()
	) {
		return false;
	}
	await admission("view", identity);
	const id = postId.toLowerCase();
	const key = `post-profile:${id}:${identity}:${statsDayOf(now)}`;
	if (!(await firstTime(key, now, 2 * DAY_MS))) {
		return false;
	}
	await count(id, "profile", now);
	return true;
}

/**
 * Counts a new follow that came from a post: once per follower and post, and
 * only when the followed person wrote the post.
 */
export async function recordFollowFromPost(
	{
		authorId,
		followerId,
		postId,
	}: { authorId: string; followerId: string; postId: string },
	now = Date.now()
): Promise<boolean> {
	const post = await findOwner(postId);
	if (!post || post.authorId !== authorId || authorId === followerId) {
		return false;
	}
	const id = postId.toLowerCase();
	if (
		!(await firstTime(`post-follow:${id}:user:${followerId}`, now, 90 * DAY_MS))
	) {
		return false;
	}
	await count(id, "follow", now);
	return true;
}
