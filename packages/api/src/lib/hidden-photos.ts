import type { CommunityPostRecord, PostUploadRecord } from "@updatenight/db";
import { connectedDb } from "./connected-db.ts";
import {
	copyR2Object,
	deleteR2Object,
	openPublicR2Bucket,
	type PublicR2Bucket,
} from "./r2-storage.ts";

/**
 * Photos that no post shows any more. Everything in the bucket can be opened
 * by who knows its address, and the address of a photo was on its post. So
 * once the post is deleted, or an edit takes the photo out, its file moves to
 * a new random name that only the record knows, and the old address answers
 * "not found". Nothing is deleted: moderators still see the photo, and it
 * comes back when its post shows it again.
 *
 * `checkSince` marks a photo whose place still has to be looked at. It is set
 * before the post changes and goes last, so a step that failed or a server
 * that stopped is made up for by the next look (`checkWaitingPhotos`).
 */

/** Photos one look takes. */
const PER_LOOK = 50;
/** How often a photo is moved when its post changes at the same moment. */
const MAX_MOVES = 4;
/** A photo this new may be on a post that is being written. */
const BEING_WRITTEN_MS = 60 * 60 * 1000;
const PATTERN_MARKS = /[.*+?^${}()|[\]\\]/g;

type Upload = Pick<
	PostUploadRecord,
	"_id" | "hiddenKey" | "key" | "postId" | "url" | "userId"
>;
const UPLOAD_FIELDS = "_id hiddenKey key postId url userId";

/** Who shows a photo: its own post, something else of the member, nobody. */
type Shown = "own" | "other" | null;

/**
 * Finds what still shows the photo. Only what the same member wrote counts:
 * an article can name any address as its cover or in its text, and nobody
 * else may keep a photo public that its owner deleted.
 */
async function shownBy(upload: Upload): Promise<Shown> {
	const { Article, CommunityPost } = await import("@updatenight/db");
	const { postId, url, userId } = upload;
	const posts = await CommunityPost.find({
		$or: [
			{ attachments: { $elemMatch: { id: upload._id.toString() } } },
			{ "article.cover": url },
		],
		authorId: userId,
		deletedAt: null,
	})
		.select("_id")
		.lean<{ _id: { toString: () => string } }[]>();
	if (posts.some(({ _id }) => _id.toString() === postId)) {
		return "own";
	}
	const named =
		posts.length > 0 ||
		(await Article.exists({
			authorId: userId,
			markdown: { $regex: url.replace(PATTERN_MARKS, "\\$&") },
		}));
	return named ? "other" : null;
}

/** Moves the file to its hidden name. Safe to do again. */
async function hide(bucket: PublicR2Bucket, upload: Upload): Promise<void> {
	const { PostUpload } = await import("@updatenight/db");
	const ending = upload.key.slice(upload.key.lastIndexOf("."));
	// Of two at once the first gives the name, and both use it.
	await PostUpload.updateOne(
		{ _id: upload._id, hiddenKey: null },
		{ $set: { hiddenKey: `hidden/${crypto.randomUUID()}${ending}` } }
	);
	const named = await PostUpload.findById(upload._id)
		.select("hiddenKey")
		.lean<Pick<Upload, "hiddenKey"> | null>();
	if (!named?.hiddenKey) {
		return;
	}
	upload.hiddenKey = named.hiddenKey;
	// False when an earlier try moved the file: nothing is public any more.
	const copied = await copyR2Object(bucket, upload.key, named.hiddenKey);
	await PostUpload.updateOne(
		{ _id: upload._id },
		{ $set: { hiddenAt: new Date() } }
	);
	if (copied) {
		await deleteR2Object(bucket, upload.key);
	}
}

/**
 * Gives a photo that was hidden its old address back. The hidden copy stays:
 * with two moves at once, one may be about to take the other copy away.
 */
async function unhide(bucket: PublicR2Bucket, upload: Upload): Promise<void> {
	if (!upload.hiddenKey) {
		return;
	}
	const { PostUpload } = await import("@updatenight/db");
	await copyR2Object(bucket, upload.hiddenKey, upload.key);
	await PostUpload.updateOne({ _id: upload._id }, { $set: { hiddenAt: null } });
}

/** Puts the file of one photo where it belongs now. */
async function settle(bucket: PublicR2Bucket, upload: Upload): Promise<void> {
	const { PostUpload } = await import("@updatenight/db");
	let shown = await shownBy(upload);
	for (let moves = 0; moves < MAX_MOVES; moves += 1) {
		await (shown ? unhide(bucket, upload) : hide(bucket, upload));
		// Its post may have changed while the file moved.
		const now = await shownBy(upload);
		const same = Boolean(now) === Boolean(shown);
		shown = now;
		if (same) {
			break;
		}
	}
	// What only an article shows is looked at again: the article can go too.
	await PostUpload.updateOne(
		{ _id: upload._id },
		shown === "other"
			? { $set: { checkSince: new Date() } }
			: { $unset: { checkSince: 1 } }
	);
}

/** Settles the marked photos the filter finds, the longest waiting first. */
async function settleMarked(
	filter: Record<string, unknown>
): Promise<{ failed: number; settled: number }> {
	const { env } = await import("@updatenight/env/server");
	const bucket = openPublicR2Bucket(env);
	const done = { failed: 0, settled: 0 };
	if (!bucket) {
		return done;
	}
	const { PostUpload } = await import("@updatenight/db");
	const uploads = await PostUpload.find({
		...filter,
		checkSince: { $ne: null },
	})
		.sort({ checkSince: 1 })
		.limit(PER_LOOK)
		.select(UPLOAD_FIELDS)
		.lean<Upload[]>();
	for (const upload of uploads) {
		try {
			await settle(bucket, upload);
			done.settled += 1;
		} catch (error) {
			done.failed += 1;
			// The provider's text can name the account or the bucket.
			console.error(
				`[post-photos] ${upload._id} waits for the next look:`,
				error instanceof Error ? error.name : "unknown"
			);
		}
	}
	return done;
}

/**
 * Marks the photos of a post that change places with it: the ones it will not
 * show any more, and hidden ones that come back. `kept` are the ids of the
 * photos it will show. Goes before the change of the post.
 */
export async function markPostPhotos(
	userId: string,
	postId: string,
	kept: readonly string[]
): Promise<void> {
	const { PostUpload } = await import("@updatenight/db");
	await PostUpload.updateMany(
		{
			$or: [
				{ _id: { $nin: kept }, hiddenAt: null },
				{ _id: { $in: kept }, hiddenAt: { $ne: null } },
			],
			postId,
			userId,
		},
		{ $set: { checkSince: new Date() } }
	);
}

/**
 * Marks every photo of a post that is about to be deleted. False when it
 * never had one, before an edit either.
 */
export async function markDeletedPhotos(
	userId: string,
	post: Pick<CommunityPostRecord, "_id" | "attachments" | "edit">
): Promise<boolean> {
	if (!(post.attachments?.length || post.edit)) {
		return false;
	}
	await markPostPhotos(userId, post._id.toString(), []);
	return true;
}

/**
 * Moves the marked photos of a post once it has changed. Never throws: the
 * post is changed already, and what fails here is done by the next look.
 */
export async function settlePostPhotos(
	userId: string,
	postId: string
): Promise<void> {
	try {
		await settleMarked({ postId, userId });
	} catch (error) {
		console.error(
			"[post-photos] the photos of a post wait for the next look:",
			error instanceof Error ? error.name : "unknown"
		);
	}
}

/** One look at the photos that wait, of everybody. */
export async function checkWaitingPhotos() {
	await connectedDb();
	return await settleMarked({});
}

/**
 * Photos that stayed public although no post shows them: of posts deleted,
 * and of edits made, before photos were hidden. Only counts them, unless
 * `apply` is set; then it marks them for the next looks.
 */
export async function findLeftPhotos(apply: boolean) {
	const { PostUpload } = await connectedDb();
	const uploads = await PostUpload.find({
		createdAt: { $lt: new Date(Date.now() - BEING_WRITTEN_MS) },
		hiddenAt: null,
		postId: { $ne: null },
	})
		.select(UPLOAD_FIELDS)
		.lean<Upload[]>();
	const left: string[] = [];
	for (const upload of uploads) {
		if (!(await shownBy(upload))) {
			left.push(upload._id.toString());
		}
	}
	if (apply && left.length > 0) {
		await PostUpload.updateMany(
			{ _id: { $in: left } },
			{ $set: { checkSince: new Date() } }
		);
	}
	return { checked: uploads.length, ids: left, left: left.length };
}

/** Where the hidden photos among these are; the others are left out. */
export async function hiddenPhotosOf(
	ids: readonly string[]
): Promise<Map<string, string>> {
	if (ids.length === 0) {
		return new Map();
	}
	const { PostUpload } = await import("@updatenight/db");
	const hidden = await PostUpload.find({
		_id: { $in: ids },
		hiddenAt: { $ne: null },
	})
		.select("_id hiddenKey")
		.lean<Pick<Upload, "_id" | "hiddenKey">[]>();
	return new Map(
		hidden.map(({ _id, hiddenKey }) => [_id.toString(), hiddenKey ?? ""])
	);
}
