// Storage for linked accounts (#136): the accounts a member linked, Mastodon
// links in progress, and one job per post and account. Every step that must
// happen once is one atomic update, so two servers never both take it. The
// API tests run this same code over in-memory rows
// (packages/api/test-fixtures/social-links-memory.ts).

import type {
	CrossPostStatus,
	SocialLinkPlatform,
} from "@updatenight/types/social-links";
import { isDuplicateKeyError } from "./duplicate-key.ts";
import { isObjectId } from "./object-id.ts";

type Filter = Record<string, unknown>;
type Update = Record<string, Record<string, unknown>>;
type Sort = Record<string, 1 | -1>;

/** The few collection calls this store makes. */
export interface LinkRows {
	find(filter: Filter, sort: Sort, limit: number): Promise<unknown[]>;
	findOne(filter: Filter): Promise<unknown>;
	/** Deletes one row and answers it. */
	remove(filter: Filter): Promise<unknown>;
	/** Changes one row and answers it as changed. */
	take(
		filter: Filter,
		update: Update,
		options?: { sort?: Sort; upsert?: boolean }
	): Promise<unknown>;
	/** Changes every row that matches and answers how many matched. */
	update(filter: Filter, update: Update): Promise<number>;
}

export interface LinkCollections {
	accounts: LinkRows;
	apps: LinkRows;
	jobs: LinkRows;
	states: LinkRows;
}

export interface LinkedAccountRecord {
	accountKey: string;
	handle: string;
	id: string;
	needsRelink: boolean;
	origin: string;
	platform: SocialLinkPlatform;
	profileUrl: string;
	sealedSecret: string;
	selected: boolean;
	userId: string;
}

export type NewLinkedAccount = Omit<
	LinkedAccountRecord,
	"id" | "needsRelink" | "selected"
>;

export interface LinkStateRecord {
	expiresAt: Date;
	origin: string;
	sealedSecret: string;
	stateHash: string;
	userId: string;
}

export interface CrossPostJobRecord {
	accountKey: string;
	attempts: number;
	createdAt: Date;
	externalUrl: string | null;
	handle: string;
	id: string;
	leaseToken: string | null;
	maybeSent: boolean;
	platform: SocialLinkPlatform;
	postId: string;
	reason: string | null;
	status: CrossPostStatus;
	userId: string;
}

export type NewCrossPostJob = Pick<
	CrossPostJobRecord,
	"accountKey" | "handle" | "platform" | "postId" | "userId"
>;

/** How one attempt ended. */
export type CrossPostResult =
	| { status: "sent"; url: string | null }
	| { reason: string; status: "failed" }
	| { reason: string; status: "unknown" }
	| {
			nextAttemptAt: Date;
			reason: string;
			status: "queued";
			/** Nothing was tried yet, so this does not count as an attempt. */
			untried?: true;
	  };

export interface SocialLinksStore {
	/** Saves a job; false when the post has one for this account already. */
	addJob(job: NewCrossPostJob, now: Date): Promise<boolean>;
	/** Takes the next job that is due, for `leaseToken` until `leaseUntil`. */
	claimJob(
		leaseToken: string,
		now: Date,
		leaseUntil: Date
	): Promise<CrossPostJobRecord | null>;
	/** Ends the queued jobs of an account that is no longer linked. */
	failQueued(userId: string, accountKey: string, reason: string): Promise<void>;
	findAccount(
		userId: string,
		accountKey: string
	): Promise<LinkedAccountRecord | null>;
	/** Writes how an attempt ended; false when the job is no longer its. */
	finishJob(
		id: string,
		leaseToken: string,
		result: CrossPostResult
	): Promise<boolean>;
	/** The sealed credentials of our app there, when registered after `since`. */
	getMastodonApp(
		origin: string,
		redirectUri: string,
		since: Date
	): Promise<string | null>;
	listAccounts(userId: string): Promise<LinkedAccountRecord[]>;
	listJobs(userId: string, limit: number): Promise<CrossPostJobRecord[]>;
	/** Marks the sign-in as refused, unless it was replaced in between. */
	markNeedsRelink(account: LinkedAccountRecord): Promise<void>;
	/** Jobs whose server went away: queued again, or unknown once posting. */
	releaseExpired(now: Date, unknownReason: string): Promise<void>;
	/** Deletes the account with its sign-in and answers what it was. */
	removeAccount(
		userId: string,
		id: string
	): Promise<LinkedAccountRecord | null>;
	/** Queues a failed or unknown job of the member again. */
	retryJob(userId: string, id: string, now: Date): Promise<boolean>;
	/** Links an account, or gives a linked one its new sign-in. */
	saveAccount(account: NewLinkedAccount): Promise<LinkedAccountRecord>;
	saveLinkState(state: LinkStateRecord): Promise<void>;
	saveMastodonApp(
		origin: string,
		redirectUri: string,
		sealedSecret: string,
		now: Date
	): Promise<void>;
	/** Remembers which accounts the member picked. */
	setSelected(userId: string, ids: readonly string[]): Promise<void>;
	/** The member saw that an unknown one is there. */
	settleJob(userId: string, id: string): Promise<boolean>;
	/** Called right before the post request; false when the job is not its. */
	startPosting(id: string, leaseToken: string): Promise<boolean>;
	/** Takes a link in progress, once, and only for who started it. */
	takeLinkState(
		stateHash: string,
		userId: string,
		now: Date
	): Promise<LinkStateRecord | null>;
}

const ACCOUNT_LIMIT = 50;
const FREE = { leaseToken: null, leaseUntil: null, posting: false } as const;

function toAccount(row: unknown): LinkedAccountRecord | null {
	if (!row) {
		return null;
	}
	const account = row as LinkedAccountRecord & { _id: unknown };
	return {
		accountKey: account.accountKey,
		handle: account.handle,
		id: String(account._id),
		needsRelink: account.needsRelink === true,
		origin: account.origin,
		platform: account.platform,
		profileUrl: account.profileUrl,
		sealedSecret: account.sealedSecret,
		selected: account.selected !== false,
		userId: account.userId,
	};
}

function toJob(row: unknown): CrossPostJobRecord | null {
	if (!row) {
		return null;
	}
	const job = row as CrossPostJobRecord & { _id: unknown };
	return {
		accountKey: job.accountKey,
		attempts: job.attempts ?? 0,
		createdAt: new Date(job.createdAt),
		externalUrl: job.externalUrl ?? null,
		handle: job.handle,
		id: String(job._id),
		leaseToken: job.leaseToken ?? null,
		maybeSent: job.maybeSent === true,
		platform: job.platform,
		postId: job.postId,
		reason: job.reason ?? null,
		status: job.status,
		userId: job.userId,
	};
}

function present<T>(items: (T | null)[]): T[] {
	return items.filter((item): item is T => item !== null);
}

function resultFields(result: CrossPostResult): Record<string, unknown> {
	const base = { ...FREE, status: result.status };
	if (result.status === "sent") {
		return { ...base, externalUrl: result.url, reason: null };
	}
	if (result.status === "queued") {
		return {
			...base,
			nextAttemptAt: result.nextAttemptAt,
			reason: result.reason,
		};
	}
	return {
		...base,
		reason: result.reason,
		...(result.status === "unknown" && { maybeSent: true }),
	};
}

export function socialLinksStoreOf(rows: LinkCollections): SocialLinksStore {
	const { accounts, apps, jobs, states } = rows;
	return {
		async addJob(job, now) {
			try {
				// The new row says it is new: attempts and the token are untouched.
				const token = crypto.randomUUID();
				const saved = toJob(
					await jobs.take(
						{ accountKey: job.accountKey, postId: job.postId },
						{
							$setOnInsert: {
								attempts: 0,
								externalUrl: null,
								handle: job.handle,
								leaseToken: token,
								leaseUntil: null,
								maybeSent: false,
								nextAttemptAt: now,
								platform: job.platform,
								posting: false,
								reason: null,
								status: "queued",
								userId: job.userId,
							},
						},
						{ upsert: true }
					)
				);
				return saved?.leaseToken === token;
			} catch (error) {
				// Two requests at once: the other one saved it.
				if (isDuplicateKeyError(error)) {
					return false;
				}
				throw error;
			}
		},
		async claimJob(leaseToken, now, leaseUntil) {
			return toJob(
				await jobs.take(
					{ nextAttemptAt: { $lte: now }, status: "queued" },
					{
						$inc: { attempts: 1 },
						$set: { leaseToken, leaseUntil, posting: false, status: "sending" },
					},
					{ sort: { nextAttemptAt: 1 } }
				)
			);
		},
		async failQueued(userId, accountKey, reason) {
			await jobs.update(
				{ accountKey, status: "queued", userId },
				{ $set: { ...FREE, reason, status: "failed" } }
			);
		},
		async findAccount(userId, accountKey) {
			return toAccount(await accounts.findOne({ accountKey, userId }));
		},
		async finishJob(id, leaseToken, result) {
			// A slow attempt that was given up as unknown still knows better.
			const matched = await jobs.update(
				{ _id: id, leaseToken, status: { $in: ["sending", "unknown"] } },
				{
					$set: resultFields(result),
					...(result.status === "queued" &&
						result.untried && { $inc: { attempts: -1 } }),
				}
			);
			return matched > 0;
		},
		async getMastodonApp(origin, redirectUri, since) {
			const app = (await apps.findOne({
				origin,
				redirectUri,
				registeredAt: { $gt: since },
			})) as { sealedSecret: string } | null;
			return app?.sealedSecret ?? null;
		},
		async listAccounts(userId) {
			const found = await accounts.find(
				{ userId },
				{ createdAt: 1 },
				ACCOUNT_LIMIT
			);
			return present(found.map(toAccount));
		},
		async listJobs(userId, limit) {
			const found = await jobs.find({ userId }, { createdAt: -1 }, limit);
			return present(found.map(toJob));
		},
		async markNeedsRelink(account) {
			await accounts.update(
				{ _id: account.id, sealedSecret: account.sealedSecret },
				{ $set: { needsRelink: true } }
			);
		},
		async releaseExpired(now, unknownReason) {
			const expired = { leaseUntil: { $lt: now }, status: "sending" };
			await jobs.update(
				{ ...expired, posting: true },
				// Keeps the token: the attempt may still come back with an answer.
				{
					$set: { maybeSent: true, reason: unknownReason, status: "unknown" },
				}
			);
			await jobs.update(
				{ ...expired, posting: false },
				{ $set: { ...FREE, nextAttemptAt: now, status: "queued" } }
			);
		},
		async removeAccount(userId, id) {
			if (!isObjectId(id)) {
				return null;
			}
			return toAccount(await accounts.remove({ _id: id, userId }));
		},
		async retryJob(userId, id, now) {
			if (!isObjectId(id)) {
				return false;
			}
			const matched = await jobs.update(
				{ _id: id, status: { $in: ["failed", "unknown"] }, userId },
				{
					$set: {
						...FREE,
						attempts: 0,
						nextAttemptAt: now,
						reason: null,
						status: "queued",
					},
				}
			);
			return matched > 0;
		},
		async saveAccount(account) {
			const { accountKey, userId, ...fields } = account;
			const saved = toAccount(
				await accounts.take(
					{ accountKey, userId },
					{
						$set: { ...fields, needsRelink: false },
						$setOnInsert: { selected: true },
					},
					{ upsert: true }
				)
			);
			if (!saved) {
				throw new Error("The linked account was not saved");
			}
			return saved;
		},
		async saveLinkState({ stateHash, ...fields }) {
			await states.take({ stateHash }, { $set: fields }, { upsert: true });
		},
		async saveMastodonApp(origin, redirectUri, sealedSecret, now) {
			await apps.take(
				{ origin, redirectUri },
				{ $set: { registeredAt: now, sealedSecret } },
				{ upsert: true }
			);
		},
		async setSelected(userId, ids) {
			const picked = ids.filter(isObjectId);
			await accounts.update(
				{ _id: { $in: picked }, userId },
				{ $set: { selected: true } }
			);
			await accounts.update(
				{ _id: { $nin: picked }, userId },
				{ $set: { selected: false } }
			);
		},
		async settleJob(userId, id) {
			if (!isObjectId(id)) {
				return false;
			}
			const matched = await jobs.update(
				{ _id: id, status: "unknown", userId },
				{ $set: { ...FREE, reason: null, status: "sent" } }
			);
			return matched > 0;
		},
		async startPosting(id, leaseToken) {
			const matched = await jobs.update(
				{ _id: id, leaseToken, status: "sending" },
				{ $set: { posting: true } }
			);
			return matched > 0;
		},
		async takeLinkState(stateHash, userId, now) {
			return (await states.remove({
				expiresAt: { $gt: now },
				stateHash,
				userId,
			})) as LinkStateRecord | null;
		},
	};
}

/** The part of a mongoose model the rows use. */
interface ModelLike {
	find(filter: Filter): {
		sort(sort: Sort): { limit(count: number): { lean(): Promise<unknown[]> } };
	};
	findOne(filter: Filter): { lean(): Promise<unknown> };
	findOneAndDelete(filter: Filter): { lean(): Promise<unknown> };
	findOneAndUpdate(
		filter: Filter,
		update: Update,
		options: Record<string, unknown>
	): { lean(): Promise<unknown> };
	updateMany(filter: Filter, update: Update): Promise<{ matchedCount: number }>;
}

function modelRows(source: unknown): LinkRows {
	const model = source as ModelLike;
	return {
		find: (filter, sort, limit) =>
			model.find(filter).sort(sort).limit(limit).lean(),
		findOne: (filter) => model.findOne(filter).lean(),
		remove: (filter) => model.findOneAndDelete(filter).lean(),
		take: (filter, update, options) =>
			model
				.findOneAndUpdate(filter, update, {
					...options,
					returnDocument: "after",
				})
				.lean(),
		update: async (filter, update) =>
			(await model.updateMany(filter, update)).matchedCount,
	};
}

/** The store over MongoDB. Loads the models on first use. */
export async function socialLinksStore(): Promise<SocialLinksStore> {
	const db = await import("./index.ts");
	await db.connectMongo();
	return socialLinksStoreOf({
		accounts: modelRows(db.LinkedSocialAccount),
		apps: modelRows(db.MastodonApp),
		jobs: modelRows(db.CrossPostJob),
		states: modelRows(db.SocialLinkState),
	});
}
