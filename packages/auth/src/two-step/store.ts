import {
	MAX_WRONG_CODES,
	WRONG_CODE_PAUSE_MS,
} from "@updatenight/config/two-step";
import { AuditLog } from "@updatenight/db/models/audit-log.model";
import {
	TwoStepAccount,
	TwoStepPolicy,
	TwoStepProof,
} from "@updatenight/db/models/two-step.model";

export interface PolicyRecord {
	enforceAt: Date;
	noticeUserIds: string[];
}

export interface ProofRecord {
	confirmedAt: Date;
	expiresAt: Date;
}

export interface NewProof extends ProofRecord {
	pass: { action: string; expiresAt: Date } | null;
	sessionId: string;
	userId: string;
}

/** Everything the two-step rules read and write. */
export interface TwoStepStore {
	audit: (entry: {
		action: string;
		actorId: string;
		meta?: Record<string, unknown>;
		targetId?: string;
	}) => Promise<void>;
	countPasskeys: (userId: string) => Promise<number>;
	countRecoveryCodes: (userId: string) => Promise<number>;
	/** Forgets every method and proof of an account; its sessions stay. */
	forgetMethods: (userId: string) => Promise<void>;
	/** Gives a confirmed session the pass for one more action. */
	grantPass: (
		sessionId: string,
		pass: { action: string; expiresAt: Date }
	) => Promise<void>;
	/**
	 * Settles a right answer: the count of wrong codes starts over. False
	 * when `codeHash` was used before.
	 */
	passTry: (userId: string, codeHash: string | null) => Promise<boolean>;
	policy: () => Promise<PolicyRecord | null>;
	proof: (sessionId: string) => Promise<ProofRecord | null>;
	/** Removes the policy, so nothing is asked any more. */
	removePolicy: () => Promise<void>;
	/** Forgets every method, proof and session of an account. */
	reset: (userId: string) => Promise<void>;
	savePolicy: (policy: PolicyRecord, now: Date) => Promise<void>;
	saveProof: (proof: NewProof) => Promise<void>;
	saveRecoveryCodes: (userId: string, hashes: string[]) => Promise<void>;
	/**
	 * Remembers a code that was right at a sign-in or a set-up, so it does not
	 * work again, and starts the count of wrong codes over.
	 */
	spendCode: (userId: string, codeHash: string) => Promise<void>;
	/** Spends the pass for one action. False when there is none. */
	spendPass: (sessionId: string, action: string, now: Date) => Promise<boolean>;
	/** Spends one recovery code. False when it is not one of them. */
	spendRecoveryCode: (userId: string, hash: string) => Promise<boolean>;
	/**
	 * Counts a try before it is checked, so tries at the same moment cannot
	 * pass the limit. Answers until when checks are paused, or null.
	 */
	takeTry: (userId: string, now: Date) => Promise<Date | null>;
}

type Where = { field: string; value: string }[];

/** The database of the auth server, as far as the store needs it. */
export interface TwoStepAuthDatabase {
	count: (input: { model: string; where: Where }) => Promise<number>;
	deleteMany: (input: { model: string; where: Where }) => Promise<number>;
	update: (input: {
		model: string;
		update: Record<string, unknown>;
		where: Where;
	}) => Promise<unknown>;
}

const POLICY_ID = "admins";
const USED_CODES_KEPT = 5;
const DUPLICATE_KEY = 11_000;

function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: unknown } | null)?.code === DUPLICATE_KEY;
}

export function mongoTwoStepStore(
	authDatabase: () => Promise<TwoStepAuthDatabase>
): TwoStepStore {
	const byUser = (value: string): Where => [{ field: "userId", value }];

	const countTry = async (userId: string, now: Date): Promise<Date | null> => {
		const until = new Date(now.getTime() + WRONG_CODE_PAUSE_MS);
		// The row is missed only while checks are paused; the insert that
		// then follows meets the same _id.
		await TwoStepAccount.findOneAndUpdate(
			{
				_id: userId,
				$or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
			},
			[
				{
					$set: {
						failures: {
							$cond: [
								{ $eq: [{ $ifNull: ["$lockedUntil", null] }, null] },
								{ $add: [{ $ifNull: ["$failures", 0] }, 1] },
								1,
							],
						},
						recoveryCodes: { $ifNull: ["$recoveryCodes", []] },
						usedCodes: { $ifNull: ["$usedCodes", []] },
					},
				},
				{
					$set: {
						lockedUntil: {
							$cond: [{ $gte: ["$failures", MAX_WRONG_CODES] }, until, null],
						},
					},
				},
			],
			{ updatePipeline: true, upsert: true }
		);
		return null;
	};

	const forgetMethods = async (userId: string): Promise<void> => {
		const database = await authDatabase();
		// The notice goes first: an account that is reset must set up a new
		// method before it gets back in.
		await TwoStepPolicy.updateOne(
			{ _id: POLICY_ID },
			{ $pull: { noticeUserIds: userId } }
		);
		await database.update({
			model: "user",
			update: { twoFactorEnabled: false, updatedAt: new Date() },
			where: [{ field: "id", value: userId }],
		});
		for (const model of ["twoFactor", "passkey"]) {
			await database.deleteMany({ model, where: byUser(userId) });
		}
		await TwoStepAccount.deleteOne({ _id: userId });
		await TwoStepProof.deleteMany({ userId });
	};

	return {
		audit: async (entry) => {
			await AuditLog.create(entry);
		},
		countPasskeys: async (userId) => {
			const database = await authDatabase();
			return database.count({ model: "passkey", where: byUser(userId) });
		},
		countRecoveryCodes: async (userId) => {
			const row = (await TwoStepAccount.findById(userId).lean()) as {
				recoveryCodes?: string[];
			} | null;
			return row?.recoveryCodes?.length ?? 0;
		},
		forgetMethods,
		grantPass: async (sessionId, pass) => {
			await TwoStepProof.updateOne({ _id: sessionId }, { $set: { pass } });
		},
		passTry: async (userId, codeHash) => {
			const cleared = { failures: 0, lockedUntil: null };
			const result = await TwoStepAccount.updateOne(
				codeHash
					? { _id: userId, usedCodes: { $ne: codeHash } }
					: { _id: userId },
				codeHash
					? {
							$push: {
								usedCodes: { $each: [codeHash], $slice: -USED_CODES_KEPT },
							},
							$set: cleared,
						}
					: { $set: cleared }
			);
			return result.matchedCount === 1;
		},
		policy: async () =>
			(await TwoStepPolicy.findById(POLICY_ID).lean()) as PolicyRecord | null,
		proof: async (sessionId) =>
			(await TwoStepProof.findById(sessionId).lean()) as ProofRecord | null,
		removePolicy: async () => {
			await TwoStepPolicy.deleteOne({ _id: POLICY_ID });
		},
		reset: async (userId) => {
			await forgetMethods(userId);
			const database = await authDatabase();
			await database.deleteMany({ model: "session", where: byUser(userId) });
		},
		savePolicy: async ({ enforceAt, noticeUserIds }, now) => {
			await TwoStepPolicy.updateOne(
				{ _id: POLICY_ID },
				{
					$set: { enforceAt, noticeUserIds },
					$setOnInsert: { startedAt: now },
				},
				{ upsert: true }
			);
		},
		saveProof: async ({ sessionId, ...proof }) => {
			await TwoStepProof.updateOne(
				{ _id: sessionId },
				{ $set: proof },
				{ upsert: true }
			);
		},
		saveRecoveryCodes: async (userId, recoveryCodes) => {
			await TwoStepAccount.updateOne(
				{ _id: userId },
				{ $set: { recoveryCodes } },
				{ upsert: true }
			);
		},
		takeTry: async (userId, now) => {
			try {
				return await countTry(userId, now);
			} catch (error) {
				if (!isDuplicateKey(error)) {
					throw error;
				}
			}
			const row = (await TwoStepAccount.findById(userId).lean()) as {
				lockedUntil?: Date | null;
			} | null;
			if (row?.lockedUntil && row.lockedUntil > now) {
				return row.lockedUntil;
			}
			// Two first tries at the same moment: the row exists now.
			return countTry(userId, now);
		},
		spendPass: async (sessionId, action, now) => {
			const result = await TwoStepProof.updateOne(
				{
					_id: sessionId,
					"pass.action": action,
					"pass.expiresAt": { $gt: now },
				},
				{ $set: { pass: null } }
			);
			return result.modifiedCount === 1;
		},
		spendRecoveryCode: async (userId, hash) => {
			const result = await TwoStepAccount.updateOne(
				{ _id: userId, recoveryCodes: hash },
				{ $pull: { recoveryCodes: hash } }
			);
			return result.modifiedCount === 1;
		},
		spendCode: async (userId, codeHash) => {
			const save = () =>
				TwoStepAccount.updateOne(
					{ _id: userId },
					{
						$push: {
							usedCodes: { $each: [codeHash], $slice: -USED_CODES_KEPT },
						},
						$set: { failures: 0, lockedUntil: null },
					},
					{ upsert: true }
				);
			try {
				await save();
			} catch (error) {
				if (!isDuplicateKey(error)) {
					throw error;
				}
				// Another request made the row at the same moment.
				await save();
			}
		},
	};
}
