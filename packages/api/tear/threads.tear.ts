import "./stand-in.ts";
import { assert, choice, test } from "@anomaly/tear/mbt";
import { type MemoryDb, memoryHost } from "./memory-db.ts";

/** Replies in a thread, and the reply count of each post above them. */
const { createCommunityPost, deleteOwnPost, PostWriteError } = await import(
	"../src/lib/community-posts.ts"
);

const ROOT = "c00000000000000000000001";
const PEOPLE = ["ada", "ben"];
const MOST_POSTS = 5;

type Act =
	| { op: "delete"; postId: string; userId: string }
	| { op: "reply"; postId: string; userId: string };

interface Post {
	author: string;
	deleted: boolean;
	id: string;
	parentId: string | null;
	replies: number;
}

function seed(db: MemoryDb): void {
	for (const userId of PEOPLE) {
		db.rows("BuilderProfile").push({
			_id: db.newId(),
			displayName: userId,
			handle: userId,
			isPublic: true,
			userId,
		});
	}
	db.rows("CommunityPost").push({
		_id: ROOT,
		authorId: "ada",
		body: "First",
		deletedAt: null,
		likedBy: [],
		ownerPublic: true,
		replyCount: 0,
		replyToId: null,
		rootId: null,
		status: "published",
		tags: [],
		target: null,
		type: "discussion",
	});
}

const reply = (userId: string, postId: string) =>
	createCommunityPost(userId, {
		body: "A reply",
		replyToId: postId,
		tags: [],
	} as unknown as Parameters<typeof createCommunityPost>[1]);

// The write budgets build their indexes once per process.
{
	const { MemoryDb, putDb } = await import("./memory-db.ts");
	seed(putDb(new MemoryDb(false)));
	await reply("ada", ROOT);
}

const threads = memoryHost<Act, Post[]>({
	act: async ({ op, postId, userId }, bug, db) => {
		if (op === "delete") {
			return (await deleteOwnPost(userId, postId)) ? "deleted" : "not found";
		}
		try {
			await reply(userId, postId);
			if (bug === "lost-count") {
				const parent = db.rows("CommunityPost").find((p) => p._id === postId);
				if (parent) {
					parent.replyCount = 0;
				}
			}
			return "replied";
		} catch (error) {
			if (error instanceof PostWriteError) {
				return error.reason;
			}
			throw error;
		}
	},
	observe: (db) =>
		db.rows("CommunityPost").map((row) => ({
			author: String(row.authorId),
			deleted: row.deletedAt != null,
			id: String(row._id),
			parentId: row.replyToId ? String(row.replyToId) : null,
			replies: Number(row.replyCount ?? 0),
		})),
	seed,
});

/** The replies under a post, at any depth, without the deleted ones. */
function repliesUnder(posts: Post[], id: string): number {
	return posts
		.filter((post) => post.parentId === id)
		.reduce(
			(all, post) =>
				all + (post.deleted ? 0 : 1) + repliesUnder(posts, post.id),
			0
		);
}

export default test<Act, undefined, { threads: typeof threads }>({
	act: (w, action) => {
		w.hosts.threads.send(action);
	},
	bug: "lost-count",
	check: (w) => {
		const posts = w.snapshots.threads;
		const ids = new Set(posts.map((post) => post.id));
		for (const post of posts) {
			assert(
				post.parentId === null || ids.has(post.parentId),
				"a reply hangs from a post that is there"
			);
			const real = repliesUnder(posts, post.id);
			assert(
				post.replies === real,
				"the reply count is the number of replies",
				`the count is ${post.replies}, the thread has ${real}`
			);
		}
	},
	choices: (w) => {
		const posts = w.snapshots.threads;
		const open = posts.filter((post) => !post.deleted);
		return [
			...open.map((post) =>
				choice<Act>({ op: "delete", postId: post.id, userId: post.author }, 2)
			),
			...(posts.length < MOST_POSTS
				? open.flatMap((post) =>
						PEOPLE.map((userId) =>
							choice<Act>({ op: "reply", postId: post.id, userId })
						)
					)
				: []),
			choice<Act>({ op: "delete", postId: ROOT, userId: "ben" }),
		];
	},
	concurrency: 2,
	hosts: { threads },
	id: "threads",
	maxSteps: 6,
});
