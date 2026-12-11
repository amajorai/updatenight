/**
 * Moves the replies that posts and item reactions kept in their `comments`
 * arrays into the community posts collection, where a reply is a post of its
 * own, and back. The work runs on a small collection interface that the
 * MongoDB driver's collections meet, so the unit tests can run it on memory.
 *
 * Up: every embedded reply becomes a post with the same _id, author, body,
 * likes and date, answering its parent reply, else its post (or, under a
 * news story or catalog entry, the item as `target`). The `comments` arrays
 * go, and every post's `replyCount` is counted again. A reply whose _id is
 * already a post is skipped, so a second run, or a run after a stop, only
 * finishes what is left.
 *
 * Down: the posts the migration made (`migratedFrom`) go back into the
 * arrays they came from and are deleted. Replies written after the
 * migration are left alone and counted in the report.
 */

export type Row = Record<string, unknown>;

export interface MigrationCollection {
	countDocuments(filter: Row): Promise<number>;
	deleteMany(filter: Row): Promise<{ deletedCount?: number }>;
	find(filter: Row): { toArray(): Promise<Row[]> };
	insertOne(row: Row): Promise<unknown>;
	updateOne(
		filter: Row,
		update: Row,
		options?: { upsert?: boolean }
	): Promise<{ matchedCount?: number; upsertedCount?: number }>;
}

export interface MigrationCollections {
	/** Community posts: the replies' new home and the post containers. */
	posts: MigrationCollection;
	/** Builder profiles: whether a reply's author is public. */
	profiles: MigrationCollection;
	/** Item reactions: the containers of replies to news and entries. */
	reactions: MigrationCollection;
	/** The stored _id of a post from its string form (an ObjectId in Mongo). */
	toId: (id: string) => unknown;
}

export interface MigrationOptions {
	/** False for a dry run: everything is read and counted, nothing written. */
	apply: boolean;
}

export interface UpReport {
	/**
	 * Containers whose `comments` changed while the run read them; they keep
	 * the array, and a second run moves the replies added since.
	 */
	changedSince: number;
	/** Replies made into posts (or that would be, in a dry run). */
	created: number;
	/** Item reactions whose `comments` were read. */
	itemContainers: number;
	/** Posts whose `comments` were read. */
	postContainers: number;
	/** Posts whose `replyCount` changed when counted again. */
	recounted: number;
	/** Replies already in the posts collection, from an earlier run. */
	skipped: number;
}

export interface DownReport {
	/** Post containers that are gone, whose replies could not go back. */
	lostContainers: number;
	/** Of those, the ones that answer a migrated reply and lose their parent. */
	orphanedAfterMigration: number;
	/** Posts whose `replyCount` changed when counted again. */
	recounted: number;
	/** Migrated posts deleted (hidden or deleted ones included). */
	removed: number;
	/** Replies written after the migration; left as they are. */
	repliesAfterMigration: number;
	/** Migrated posts put back into `comments` arrays. */
	restored: number;
}

type ContainerKind = "post" | "item";

const MIGRATED = { "migratedFrom.kind": { $in: ["post", "item"] } };

const text = (value: unknown): string =>
	typeof value === "string" ? value : "";

const dateOf = (value: unknown, fallback: Date): Date =>
	value instanceof Date ? value : fallback;

function commentsOf(container: Row): Row[] {
	return Array.isArray(container.comments) ? (container.comments as Row[]) : [];
}

/** Whether each author's profile is public; a missing profile is absent. */
async function profileVisibility(
	profiles: MigrationCollection,
	authorIds: string[]
): Promise<Map<string, boolean>> {
	if (authorIds.length === 0) {
		return new Map();
	}
	const rows = await profiles
		.find({ userId: { $in: [...new Set(authorIds)] } })
		.toArray();
	return new Map(
		rows.map((row) => [text(row.userId), row.isPublic !== false] as const)
	);
}

/** The posts the replies of one container become. */
export function repliesAsPosts(
	container: Row,
	kind: ContainerKind,
	publicAuthors: Map<string, boolean>
): Row[] {
	const comments = commentsOf(container);
	const containerId = String(container._id);
	const ids = new Set(comments.map((comment) => String(comment._id)));
	const fallbackDate = dateOf(container.createdAt, new Date(0));
	const target =
		kind === "item"
			? { itemType: text(container.itemType), itemId: text(container.itemId) }
			: null;
	return comments.map((comment) => {
		const id = String(comment._id);
		// An answer names the reply it answers; one whose reply is gone, or
		// that names itself, answers the post (or the item) instead.
		const parent = text(comment.parentId);
		const parentId = parent && parent !== id && ids.has(parent) ? parent : null;
		const createdAt = dateOf(comment.createdAt, fallbackDate);
		const authorId = text(comment.authorId);
		const ownerPublic =
			publicAuthors.get(authorId) ??
			(kind === "post" ? container.ownerPublic !== false : true);
		return {
			_id: comment._id,
			authorHandle: text(comment.authorHandle),
			authorId,
			authorName: text(comment.authorName),
			body: text(comment.body),
			createdAt,
			deletedAt: null,
			likedBy: Array.isArray(comment.likedBy) ? comment.likedBy : [],
			migratedFrom: { containerId, kind },
			ownerPublic,
			replyCount: 0,
			replyToId: kind === "post" ? (parentId ?? containerId) : parentId,
			rootId: kind === "post" ? containerId : null,
			status: "published",
			tags: [],
			target,
			type: "reply",
			updatedAt: createdAt,
		};
	});
}

/**
 * Sets every post's `replyCount` to its published, undeleted direct
 * replies. `extra` rows count as stored and `gone` ids as deleted, so a dry
 * run sees the counts the writes would leave.
 */
async function recountReplies(
	posts: MigrationCollection,
	options: MigrationOptions & { extra?: Row[]; gone?: Set<string> }
): Promise<number> {
	const gone = options.gone ?? new Set<string>();
	const stored = (await posts.find({}).toArray()).filter(
		(row) => !gone.has(String(row._id))
	);
	const all = [...stored, ...(options.extra ?? [])];
	const counts = new Map<string, number>();
	for (const row of all) {
		const parent = row.replyToId;
		if (parent && row.status === "published" && row.deletedAt == null) {
			counts.set(String(parent), (counts.get(String(parent)) ?? 0) + 1);
		}
	}
	let changed = 0;
	for (const row of all) {
		const want = counts.get(String(row._id)) ?? 0;
		if (row.replyCount === want) {
			continue;
		}
		changed += 1;
		if (options.apply) {
			// Only over the count that was read; a reply written meanwhile
			// moved it already, and a second run counts again.
			await posts.updateOne(
				{ _id: row._id, replyCount: row.replyCount ?? null },
				{ $set: { replyCount: want } }
			);
		}
	}
	return changed;
}

export async function migrateUp(
	collections: MigrationCollections,
	options: MigrationOptions
): Promise<UpReport> {
	const { posts, profiles, reactions } = collections;
	const withComments = { comments: { $exists: true } };
	const containers = [
		...(await posts.find(withComments).toArray()).map((row) => ({
			kind: "post" as const,
			row,
		})),
		...(await reactions.find(withComments).toArray()).map((row) => ({
			kind: "item" as const,
			row,
		})),
	];
	const comments = containers.flatMap(({ row }) => commentsOf(row));
	const publicAuthors = await profileVisibility(
		profiles,
		comments.map((comment) => text(comment.authorId))
	);
	const existing = new Set(
		comments.length === 0
			? []
			: (
					await posts
						.find({ _id: { $in: comments.map((comment) => comment._id) } })
						.toArray()
				).map((row) => String(row._id))
	);

	const report: UpReport = {
		changedSince: 0,
		created: 0,
		itemContainers: containers.filter(({ kind }) => kind === "item").length,
		postContainers: containers.filter(({ kind }) => kind === "post").length,
		recounted: 0,
		skipped: 0,
	};
	const planned: Row[] = [];
	for (const { kind, row } of containers) {
		for (const reply of repliesAsPosts(row, kind, publicAuthors)) {
			if (existing.has(String(reply._id))) {
				report.skipped += 1;
				continue;
			}
			if (!options.apply) {
				report.created += 1;
				planned.push(reply);
				continue;
			}
			// Written only where no post has the id yet, so two runs at once
			// cannot write a reply twice or over a post.
			const { _id, ...fields } = reply;
			const written = await posts.updateOne(
				{ _id },
				{ $setOnInsert: fields },
				{ upsert: true }
			);
			if (written.upsertedCount) {
				report.created += 1;
			} else {
				report.skipped += 1;
			}
		}
		// The array goes only once every reply in it is a post, and only while
		// it is the array that was read: a reply added since keeps it, for the
		// next run to move.
		if (options.apply) {
			const from = kind === "post" ? posts : reactions;
			const cleared = await from.updateOne(
				{ _id: row._id, comments: row.comments },
				{ $unset: { comments: "" } }
			);
			if (!cleared.matchedCount) {
				report.changedSince += 1;
			}
		}
	}
	report.recounted = await recountReplies(posts, {
		apply: options.apply,
		extra: planned,
	});
	return report;
}

/** A migrated post as the embedded reply it was. */
function asComment(row: Row, parentId: string | null): Row {
	return {
		_id: row._id,
		authorHandle: row.authorHandle,
		authorId: row.authorId,
		authorName: row.authorName,
		body: row.body,
		createdAt: row.createdAt,
		likedBy: Array.isArray(row.likedBy) ? row.likedBy : [],
		...(parentId ? { parentId } : {}),
	};
}

const byDate = (left: Row, right: Row) =>
	dateOf(left.createdAt, new Date(0)).getTime() -
		dateOf(right.createdAt, new Date(0)).getTime() ||
	String(left._id).localeCompare(String(right._id));

/** The `comments` array of one container, from its migrated posts. */
function commentsFrom(rows: Row[], kind: ContainerKind): Row[] {
	// A reply hidden by a moderator or deleted by its author since the
	// migration would have left the array, so it does not go back.
	const kept = rows
		.filter((row) => row.status === "published" && row.deletedAt == null)
		.sort(byDate);
	const keptIds = new Set(kept.map((row) => String(row._id)));
	return kept.map((row) => {
		const containerId = text(
			(row.migratedFrom as Row | undefined)?.containerId
		);
		const parent = text(row.replyToId);
		const isAnswer =
			parent !== "" &&
			keptIds.has(parent) &&
			!(kind === "post" && parent === containerId);
		return asComment(row, isAnswer ? parent : null);
	});
}

export async function migrateDown(
	collections: MigrationCollections,
	options: MigrationOptions
): Promise<DownReport> {
	const { posts, reactions, toId } = collections;
	const migrated = await posts.find(MIGRATED).toArray();
	const groups = new Map<string, Row[]>();
	for (const row of migrated) {
		const from = row.migratedFrom as Row;
		const key = `${text(from.kind)}:${text(from.containerId)}`;
		groups.set(key, [...(groups.get(key) ?? []), row]);
	}

	const report: DownReport = {
		lostContainers: 0,
		orphanedAfterMigration: 0,
		recounted: 0,
		removed: migrated.length,
		repliesAfterMigration: 0,
		restored: 0,
	};
	for (const [key, rows] of groups) {
		const [kind, containerId] = key.split(":") as [ContainerKind, string];
		const comments = commentsFrom(rows, kind);
		report.restored += comments.length;
		if (kind === "post") {
			const found = options.apply
				? (
						await posts.updateOne(
							{ _id: toId(containerId) },
							{ $set: { comments } }
						)
					).matchedCount
				: await posts.countDocuments({ _id: toId(containerId) });
			if (!found) {
				report.lostContainers += 1;
				report.restored -= comments.length;
			}
			continue;
		}
		const target = rows[0]?.target as Row | undefined;
		if (options.apply && target) {
			// Keyed by the item, so a reaction removed since comes back.
			await reactions.updateOne(
				{ itemId: target.itemId, itemType: target.itemType },
				{ $set: { comments }, $setOnInsert: { likedBy: [] } },
				{ upsert: true }
			);
		}
	}

	const migratedIds = new Set(migrated.map((row) => String(row._id)));
	const later = await posts
		.find({ type: "reply", migratedFrom: null })
		.toArray();
	report.repliesAfterMigration = later.length;
	report.orphanedAfterMigration = later.filter((row) =>
		migratedIds.has(text(row.replyToId))
	).length;
	if (options.apply) {
		await posts.deleteMany(MIGRATED);
	}
	report.recounted = await recountReplies(posts, {
		apply: options.apply,
		gone: options.apply ? undefined : migratedIds,
	});
	return report;
}
