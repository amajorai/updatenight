import type { CommunityPostRecord, PostRevisionRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	HiddenVersionReason,
	PostHistory,
	PostVersion,
	PostVersionContent,
	StaffPostHistory,
	StaffPostVersion,
	VersionPhoto,
} from "@updatenight/types";
import { publicAttachment } from "../../routes/community-public-shapes.ts";
import { canOpen } from "../community-threads.ts";
import { hiddenPhotosOf } from "../hidden-photos.ts";

/**
 * The earlier versions of a post or reply. Everyone who can open the post can
 * read them, except what a moderator changed or removed: a history is no way
 * around the moderators. They see every version, also of a deleted post.
 *
 * A photo that no post shows any more is not public (hidden-photos.ts): the
 * public history only says that there was one, moderators still see it.
 */

type StoredVersion = Pick<
	PostRevisionRecord,
	| "at"
	| "attachments"
	| "body"
	| "by"
	| "byStaff"
	| "quick"
	| "removedAt"
	| "tags"
	| "type"
	| "version"
>;

const isoOf = (date: Date) => new Date(date).toISOString();

/** How the hidden photos of a history are shown, by their ids. */
type HiddenPhotos = ReadonlyMap<string, Pick<VersionPhoto, "gone" | "url">>;

/** Finds the hidden photos among those of earlier versions. */
async function hiddenPhotos(
	earlier: readonly StoredVersion[],
	show: (key: string) => Pick<VersionPhoto, "gone" | "url">
): Promise<HiddenPhotos> {
	const ids = new Set(
		earlier.flatMap(({ attachments }) =>
			(attachments ?? []).map(({ id }) => id).filter(isObjectId)
		)
	);
	const keys = await hiddenPhotosOf([...ids]);
	return new Map([...keys].map(([id, key]) => [id, show(key)]));
}

const withoutPicture = () => ({ gone: true as const, url: "" });

/** Where a moderator sees a hidden photo. */
function staffPicture(publicUrl: string | undefined) {
	return (key: string) =>
		publicUrl && key ? { url: `${publicUrl}/${key}` } : withoutPicture();
}

function contentOf(
	version: Pick<StoredVersion, "body" | "tags" | "type"> &
		Partial<Pick<StoredVersion, "attachments">>,
	hidden: HiddenPhotos
): PostVersionContent {
	return {
		attachments: (version.attachments ?? []).map((photo) => ({
			...publicAttachment(photo),
			...hidden.get(photo.id),
		})),
		body: version.body,
		tags: [...version.tags],
		type: version.type,
	};
}

/** The version a post shows now, in the shape of the saved ones. */
function currentVersion(post: CommunityPostRecord): StoredVersion {
	const { edit } = post;
	return {
		at: edit?.at ?? post.createdAt,
		attachments: (post.attachments ??
			[]) as unknown as StoredVersion["attachments"],
		body: post.body,
		by: edit?.by ?? post.authorId,
		byStaff: edit?.byStaff ?? false,
		quick: edit ? edit.version === edit.original : false,
		removedAt: null,
		tags: post.tags,
		type: post.type,
		version: edit?.version ?? 0,
	};
}

/** Versions are missing after `first`, the oldest there was; oldest first. */
function hasGap(
	versions: readonly { version: number }[],
	first: number
): boolean {
	return versions.some(({ version }, index) => version !== first + index);
}

/**
 * Finds the earlier versions everybody can read: none from before the version
 * that counts as the original or the last change by a moderator, and none a
 * moderator removed. Null when there are none.
 */
export function readableVersions(
	post: Pick<CommunityPostRecord, "_id" | "edit">
) {
	const { edit } = post;
	const from = Math.max(edit?.original ?? 0, edit?.moderated ?? 0);
	return edit && edit.version > from
		? {
				postId: post._id.toString(),
				removedAt: null,
				version: { $gte: from, $lt: edit.version },
			}
		: null;
}

/**
 * The history as the viewer may see it, or null when they can not open the
 * post: it is hidden, deleted, gone or of a private profile. Quick fixes are
 * left out, and versions only moderators may read come without their content.
 */
export async function publicPostHistory(
	postId: string,
	viewerId?: string
): Promise<PostHistory | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost, PostRevision } = await import("@updatenight/db");
	const post = await CommunityPost.findById(
		postId
	).lean<CommunityPostRecord | null>();
	// An article has a page and an edited date of its own.
	if (!post || post.deletedAt || post.article || !canOpen(post, viewerId)) {
		return null;
	}
	const now = currentVersion(post);
	const original = post.edit?.original ?? 0;
	const moderated = post.edit?.moderated ?? 0;
	const earlier =
		now.version > original
			? await PostRevision.find({
					postId: post._id.toString(),
					version: { $gte: original, $lt: now.version },
				})
					.sort({ version: 1 })
					.lean<StoredVersion[]>()
			: [];
	const versions = [...earlier, now];
	const hidden = await hiddenPhotos(earlier, withoutPicture);
	return {
		dropped: hasGap(versions, original),
		versions: versions
			.map((row): PostVersion => {
				const first = row.version === original;
				const secret = row.version < moderated || Boolean(row.removedAt);
				return {
					// Nobody hears of the quick fixes, so the first one was posted then.
					at: isoOf(first ? post.createdAt : row.at),
					...(row.byStaff && { byModerator: true as const }),
					content: secret ? null : contentOf(row, hidden),
					version: row.version,
				};
			})
			.reverse(),
	};
}

/** The names of the moderators who wrote a version, by account id. */
async function moderatorNames(
	versions: readonly StoredVersion[]
): Promise<Map<string, string>> {
	const ids = [
		...new Set(
			versions
				.filter(({ by, byStaff }) => byStaff && isObjectId(by))
				.map(({ by }) => by)
		),
	];
	if (ids.length === 0) {
		return new Map();
	}
	const { User } = await import("@updatenight/db");
	const users = await User.find({ _id: { $in: ids } })
		.select("name")
		.lean<{ _id: { toString: () => string }; name: string }[]>();
	return new Map(users.map(({ _id, name }) => [_id.toString(), name]));
}

/** Which versions the public can not read, from the marks on the post. */
function hiddenReasons(
	edit: CommunityPostRecord["edit"],
	versions: readonly StoredVersion[]
) {
	// A post that is gone took its marks along; its versions tell the same.
	const original =
		edit?.original ?? versions.findLast(({ quick }) => quick)?.version ?? 0;
	const moderated =
		edit?.moderated ??
		versions.findLast(({ byStaff }) => byStaff)?.version ??
		0;
	return (row: StoredVersion): HiddenVersionReason | undefined => {
		if (row.removedAt) {
			return "removed";
		}
		if (row.version < original) {
			return "quick";
		}
		return row.version < moderated ? "moderated" : undefined;
	};
}

function stateOf(post: CommunityPostRecord | null): StaffPostHistory["state"] {
	if (!post || post.deletedAt) {
		return "deleted";
	}
	return post.status === "hidden" ? "hidden" : "published";
}

/**
 * Every version, for moderators: also of a hidden or deleted post, also after
 * nothing of the post itself is left. Null when there is nothing to show.
 */
export async function staffPostHistory(
	postId: string
): Promise<StaffPostHistory | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost, PostRevision } = await import("@updatenight/db");
	const [post, saved] = await Promise.all([
		CommunityPost.findById(postId).lean<CommunityPostRecord | null>(),
		PostRevision.find({ postId: postId.toLowerCase() })
			.sort({ version: 1 })
			.lean<PostRevisionRecord[]>(),
	]);
	if (post?.article) {
		return null;
	}
	const state = stateOf(post);
	const now = post && state !== "deleted" ? currentVersion(post) : undefined;
	// A change that failed half way may have saved the version still shown.
	const versions: StoredVersion[] = now
		? [...saved.filter(({ version }) => version < now.version), now]
		: saved;
	const author = post?.authorName ? post : saved[0];
	if (!author || versions.length === 0) {
		return null;
	}
	const { env } = await import("@updatenight/env/server");
	const [names, hidden] = await Promise.all([
		moderatorNames(versions),
		hiddenPhotos(saved, staffPicture(env.R2_PUBLIC_URL)),
	]);
	const reasonOf = hiddenReasons(post?.edit, versions);
	return {
		author: { handle: author.authorHandle, name: author.authorName },
		dropped: hasGap(versions, 0),
		state,
		versions: versions
			.map((row): StaffPostVersion => {
				const hiddenFromPublic = reasonOf(row);
				return {
					at: isoOf(row.at),
					...(row.byStaff && { byModerator: true as const }),
					content: contentOf(row, hidden),
					current: row === now,
					editor: row.byStaff
						? (names.get(row.by) ?? "Moderator")
						: author.authorName,
					...(hiddenFromPublic && { hiddenFromPublic }),
					version: row.version,
				};
			})
			.reverse(),
	};
}
