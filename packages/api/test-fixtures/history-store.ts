import type { AppEnv } from "../src/types.ts";
import { fakeStorage } from "./fake-storage.ts";
import { memoryId, memoryModel } from "./memory-model.ts";
import { fakeBudgetDatabase } from "./public-write-budgets.ts";

// The in-memory store of the tests of the edit history: posts, their saved
// versions with the unique index of the real collection, photos, articles,
// profiles and the moderation log.

type Row = Record<string, unknown>;
export type Member = NonNullable<AppEnv["Variables"]["user"]>;

const member = (id: string, name: string, role = "user"): Member => ({
	email: `${name.toLowerCase()}@example.test`,
	id,
	name,
	role,
});

export const ADA = member("user-1", "Ada");
export const BEN = member("user-2", "Ben");
export const MODERATOR = member("66db0000000000000000aaaa", "Mia", "admin");

/** Well after the minutes in which a change is a quick fix. */
const EARLIER_MS = 60 * 60 * 1000;

const duplicateKey = () =>
	Object.assign(new Error("E11000 duplicate key error"), { code: 11_000 });

export function historyStore() {
	const budgets = fakeBudgetDatabase();
	const storage = fakeStorage();
	const posts = memoryModel([], {
		deletedAt: null,
		likedBy: [],
		replyCount: 0,
		replyToId: null,
		rootId: null,
		status: "published",
		tags: [],
		target: null,
	});
	const revisions = memoryModel([], {
		attachments: [],
		quick: false,
		removedAt: null,
		tags: [],
	});
	const articles = memoryModel([]);
	const auditLog = memoryModel([]);
	const profiles = memoryModel([]);
	const uploads = memoryModel([], { postId: null, removedAt: null });
	const users = memoryModel([]);
	const faults = {
		/** Runs once, right before the next change of a post is written. */
		beforeUpdate: null as (() => Promise<unknown>) | null,
		revisionFails: false,
		updateFails: false,
	};

	const CommunityPost = {
		...posts,
		findOneAndUpdate: (filter: unknown, update: unknown, options?: object) => {
			const query = () => posts.findOneAndUpdate(filter, update, options);
			const isEdit = Boolean((update as { $set?: Row }).$set?.edit);
			const meanwhile = faults.beforeUpdate;
			if (!isEdit) {
				return query();
			}
			if (faults.updateFails) {
				return { lean: () => Promise.reject(new Error("the store is away")) };
			}
			if (!meanwhile) {
				return query();
			}
			faults.beforeUpdate = null;
			return {
				lean: async () => {
					await meanwhile();
					return await query().lean();
				},
			};
		},
	};
	const PostRevision = {
		...revisions,
		create: (doc: Row) => {
			if (faults.revisionFails) {
				return Promise.reject(new Error("the store is away"));
			}
			const taken = revisions.rows.some(
				(row) => row.postId === doc.postId && row.version === doc.version
			);
			return taken ? Promise.reject(duplicateKey()) : revisions.create(doc);
		},
	};

	function reset() {
		for (const model of [
			articles,
			auditLog,
			posts,
			profiles,
			revisions,
			uploads,
			users,
		]) {
			model.rows.length = 0;
		}
		budgets.reset();
		storage.reset();
		storage.env.POST_PHOTOS_ENABLED = "true";
		Object.assign(faults, {
			beforeUpdate: null,
			revisionFails: false,
			updateFails: false,
		});
		users.rows.push({ _id: MODERATOR.id, name: MODERATOR.name });
		for (const { id, name } of [ADA, BEN]) {
			profiles.rows.push({
				_id: memoryId(),
				displayName: name,
				handle: name?.toLowerCase(),
				isPublic: true,
				userId: id,
			});
		}
	}

	/** A post of Ada from an hour ago, as posts were before there were edits. */
	function addPost(more: Row = {}): string {
		const id = memoryId();
		posts.rows.push({
			_id: id,
			authorHandle: "ada",
			authorId: ADA.id,
			authorName: "Ada",
			body: "First words",
			createdAt: new Date(Date.now() - EARLIER_MS),
			deletedAt: null,
			likedBy: [],
			ownerPublic: true,
			replyCount: 0,
			replyToId: null,
			rootId: null,
			status: "published",
			tags: ["ship"],
			target: null,
			type: "discussion",
			...more,
		});
		return id;
	}

	return {
		addPost,
		articles,
		auditLog,
		db: {
			Article: articles,
			AuditLog: auditLog,
			BuilderProfile: profiles,
			CommunityPost,
			connectMongo: budgets.connectMongo,
			PostDraft: memoryModel([], { photos: [] }),
			PostRevision,
			PostUpload: uploads,
			ShowcaseProject: memoryModel([]),
			User: users,
			View: budgets.View,
		},
		faults,
		postOf: (id: string) => posts.rows.find(({ _id }) => _id === id),
		posts,
		reset,
		revisions,
		storage,
		uploads,
	};
}
